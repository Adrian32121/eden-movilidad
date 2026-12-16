import { randomUUID } from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';
import type { LiveVehicleState, SosEmergencyRecord, WsServerEvent } from '@eden/contracts';

export type DistributedMobilityMessage =
  | {
      originInstanceId: string;
      publishedAt: string;
      kind: 'VEHICLE_STATE_SYNC';
      vehicle: LiveVehicleState;
      inActiveSos: boolean;
    }
  | {
      originInstanceId: string;
      publishedAt: string;
      kind: 'WS_SERVER_EVENT';
      event: WsServerEvent;
      targetOrgId: string | null;
      publicAllowed: boolean;
    }
  | {
      originInstanceId: string;
      publishedAt: string;
      kind: 'SOS_EMERGENCY_SYNC';
      vehicleId: string | null;
      active: boolean;
      sos: SosEmergencyRecord;
    };

export type DistributedPublishPayload =
  | {
      kind: 'VEHICLE_STATE_SYNC';
      vehicle: LiveVehicleState;
      inActiveSos: boolean;
    }
  | {
      kind: 'WS_SERVER_EVENT';
      event: WsServerEvent;
      targetOrgId: string | null;
      publicAllowed: boolean;
    }
  | {
      kind: 'SOS_EMERGENCY_SYNC';
      vehicleId: string | null;
      active: boolean;
      sos: SosEmergencyRecord;
    };

export type DistributedMessageHandler = (message: DistributedMobilityMessage) => void;

/**
 * Hub en memoria compartible entre múltiples instancias locales (desarrollo y pruebas multi-réplica sin demonio externo).
 */
export class InMemoryPubSubBroker {
  private readonly subscribers = new Map<string, Set<(rawPayload: string) => void>>();

  public subscribe(channel: string, listener: (rawPayload: string) => void): () => void {
    let set = this.subscribers.get(channel);
    if (!set) {
      set = new Set();
      this.subscribers.set(channel, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
    };
  }

  public publish(channel: string, rawPayload: string): number {
    const set = this.subscribers.get(channel);
    if (!set) return 0;
    let delivered = 0;
    for (const fn of set) {
      delivered++;
      queueMicrotask(() => {
        try {
          fn(rawPayload);
        } catch {
          // Aísla fallos de suscriptores individuales
        }
      });
    }
    return delivered;
  }
}

const DEFAULT_LOCAL_BROKER = new InMemoryPubSubBroker();

export type RespValue = string | number | null | RespValue[];

/**
 * Codifica un comando Redis RESP2 estándar (*N\r\n$L\r\n...\r\n).
 */
export function encodeRespCommand(args: readonly string[]): Buffer {
  const chunks: Buffer[] = [Buffer.from(`*${args.length}\r\n`, 'utf8')];
  for (const arg of args) {
    const buf = Buffer.from(arg, 'utf8');
    chunks.push(Buffer.from(`$${buf.byteLength}\r\n`, 'utf8'), buf, Buffer.from('\r\n', 'utf8'));
  }
  return Buffer.concat(chunks);
}

/**
 * Decodificador incremental de tramas RESP2 capaz de procesar paquetes TCP fragmentados o concatenados.
 */
export function parseRespFrames(buffer: Buffer): { frames: RespValue[]; remainder: Buffer } {
  const frames: RespValue[] = [];
  let offset = 0;

  const parseAt = (pos: number): { value: RespValue; nextPos: number } | null => {
    if (pos >= buffer.length) return null;
    const prefix = buffer[pos];
    const lineEnd = buffer.indexOf('\r\n', pos);
    if (lineEnd === -1) return null;

    const headerStr = buffer.subarray(pos + 1, lineEnd).toString('utf8');

    // Simple String (+) o Error (-)
    if (prefix === 0x2b || prefix === 0x2d) {
      return { value: headerStr, nextPos: lineEnd + 2 };
    }

    // Integer (:)
    if (prefix === 0x3a) {
      return { value: Number.parseInt(headerStr, 10), nextPos: lineEnd + 2 };
    }

    // Bulk String ($)
    if (prefix === 0x24) {
      const len = Number.parseInt(headerStr, 10);
      if (len < 0) {
        return { value: null, nextPos: lineEnd + 2 };
      }
      const start = lineEnd + 2;
      const end = start + len;
      if (end + 2 > buffer.length) return null;
      const str = buffer.subarray(start, end).toString('utf8');
      return { value: str, nextPos: end + 2 };
    }

    // Array (*)
    if (prefix === 0x2a) {
      const count = Number.parseInt(headerStr, 10);
      if (count < 0) {
        return { value: null, nextPos: lineEnd + 2 };
      }
      const items: RespValue[] = [];
      let cursor = lineEnd + 2;
      for (let i = 0; i < count; i++) {
        const parsedItem = parseAt(cursor);
        if (!parsedItem) return null;
        items.push(parsedItem.value);
        cursor = parsedItem.nextPos;
      }
      return { value: items, nextPos: cursor };
    }

    return { value: headerStr, nextPos: lineEnd + 2 };
  };

  while (offset < buffer.length) {
    const res = parseAt(offset);
    if (!res) break;
    frames.push(res.value);
    offset = res.nextPos;
  }

  return {
    frames,
    remainder: offset === 0 ? buffer : buffer.subarray(offset),
  };
}

export interface RedisPubSubAdapterOptions {
  redisUrl?: string | null;
  instanceId?: string;
  channelName?: string;
  inMemoryBroker?: InMemoryPubSubBroker;
  connectTimeoutMs?: number;
}

/**
 * Bus distribuido Redis Pub/Sub con protocolo nativo RESP2 sobre TCP/TLS
 * y fallback transparente en memoria cuando REDIS_URL no está configurado o pierde conectividad.
 */
export class RedisPubSubAdapter {
  public readonly instanceId: string;
  public readonly channelName: string;
  private readonly redisUrl: string | null;
  private readonly localBroker: InMemoryPubSubBroker;
  private readonly connectTimeoutMs: number;

  private pubSocket: net.Socket | tls.TLSSocket | null = null;
  private subSocket: net.Socket | tls.TLSSocket | null = null;
  private subBuffer: Buffer = Buffer.alloc(0);
  private unsubscribeLocal: (() => void) | null = null;
  private readonly handlers = new Set<DistributedMessageHandler>();

  private redisConnected = false;
  public publishedMessagesTotal = 0;
  public receivedRemoteMessagesTotal = 0;
  public ignoredSelfEchoTotal = 0;

  constructor(options: RedisPubSubAdapterOptions = {}) {
    const envUrl = process.env.REDIS_URL?.trim() || null;
    this.redisUrl = options.redisUrl !== undefined ? options.redisUrl : envUrl;
    this.instanceId = options.instanceId ?? `eden-node-${randomUUID().slice(0, 8)}`;
    this.channelName = options.channelName ?? 'eden:mobility:fanout:v1';
    this.localBroker = options.inMemoryBroker ?? DEFAULT_LOCAL_BROKER;
    this.connectTimeoutMs = options.connectTimeoutMs ?? 2000;

    // Suscripción local de respaldo siempre lista
    this.unsubscribeLocal = this.localBroker.subscribe(this.channelName, (raw) => {
      if (!this.redisConnected) {
        this.handleIncomingRawPayload(raw);
      }
    });
  }

  public static createFromEnv(options: RedisPubSubAdapterOptions = {}): RedisPubSubAdapter {
    return new RedisPubSubAdapter(options);
  }

  public get mode(): 'REDIS_RESP_TCP' | 'IN_MEMORY_FALLBACK' {
    return this.redisConnected ? 'REDIS_RESP_TCP' : 'IN_MEMORY_FALLBACK';
  }

  public get isRedisConnected(): boolean {
    return this.redisConnected;
  }

  public get endpointLabel(): string | null {
    if (!this.redisUrl) return null;
    try {
      const parsed = new URL(this.redisUrl);
      return `${parsed.protocol}//${parsed.hostname}:${parsed.port || '6379'}`;
    } catch {
      return 'redis://configured';
    }
  }

  public onMessage(handler: DistributedMessageHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  public async connectIfConfigured(): Promise<boolean> {
    if (!this.redisUrl) {
      this.redisConnected = false;
      return false;
    }

    try {
      const parsed = new URL(this.redisUrl);
      const isTls = parsed.protocol === 'rediss:';
      const host = parsed.hostname || '127.0.0.1';
      const port = Number.parseInt(parsed.port || '6379', 10);
      const username = parsed.username ? decodeURIComponent(parsed.username) : '';
      const password = parsed.password ? decodeURIComponent(parsed.password) : '';
      const dbIndex = parsed.pathname && parsed.pathname.length > 1 ? parsed.pathname.slice(1) : '';

      const openSocket = (): Promise<net.Socket | tls.TLSSocket> =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            sock.destroy();
            reject(new Error('REDIS_CONNECT_TIMEOUT'));
          }, this.connectTimeoutMs);

          const onConnect = () => {
            clearTimeout(timer);
            sock.removeListener('error', onError);
            resolve(sock);
          };
          const onError = (err: Error) => {
            clearTimeout(timer);
            reject(err);
          };

          const sock = isTls
            ? tls.connect({ host, port, servername: host }, onConnect)
            : net.createConnection({ host, port }, onConnect);

          sock.setNoDelay(true);
          sock.once('error', onError);
        });

      const [pubSock, subSock] = await Promise.all([openSocket(), openSocket()]);

      const authenticateAndSelect = (sock: net.Socket | tls.TLSSocket) => {
        if (password) {
          if (username && username !== 'default') {
            sock.write(encodeRespCommand(['AUTH', username, password]));
          } else {
            sock.write(encodeRespCommand(['AUTH', password]));
          }
        }
        if (dbIndex && /^\d+$/.test(dbIndex) && dbIndex !== '0') {
          sock.write(encodeRespCommand(['SELECT', dbIndex]));
        }
      };

      authenticateAndSelect(pubSock);
      authenticateAndSelect(subSock);

      pubSock.on('error', () => {
        this.redisConnected = false;
      });
      pubSock.on('close', () => {
        this.redisConnected = false;
      });

      subSock.on('error', () => {
        this.redisConnected = false;
      });
      subSock.on('close', () => {
        this.redisConnected = false;
      });

      subSock.on('data', (chunk: Buffer) => {
        const incoming = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        this.subBuffer =
          this.subBuffer.length === 0 ? incoming : Buffer.concat([this.subBuffer, incoming]);
        const { frames, remainder } = parseRespFrames(this.subBuffer);
        this.subBuffer = remainder;

        for (const frame of frames) {
          if (
            Array.isArray(frame) &&
            frame.length >= 3 &&
            String(frame[0]).toLowerCase() === 'message' &&
            typeof frame[2] === 'string'
          ) {
            this.handleIncomingRawPayload(frame[2]);
          }
        }
      });

      // Espera confirmación de SUBSCRIBE para garantizar cero pérdida de eventos iniciales
      await new Promise<void>((resolve) => {
        const ackTimeout = setTimeout(() => resolve(), 250);
        const onceData = (chunk: Buffer) => {
          const text = chunk.toString('utf8').toLowerCase();
          if (text.includes('subscribe')) {
            clearTimeout(ackTimeout);
            subSock.removeListener('data', onceData);
            resolve();
          }
        };
        subSock.on('data', onceData);
        subSock.write(encodeRespCommand(['SUBSCRIBE', this.channelName]));
      });

      this.pubSocket = pubSock;
      this.subSocket = subSock;
      this.redisConnected = true;
      return true;
    } catch {
      this.redisConnected = false;
      this.closeSocketsOnly();
      return false;
    }
  }

  public publish(payload: DistributedPublishPayload): void {
    const fullMessage = {
      ...payload,
      originInstanceId: this.instanceId,
      publishedAt: new Date().toISOString(),
    } as DistributedMobilityMessage;

    const serialized = JSON.stringify(fullMessage);
    this.publishedMessagesTotal += 1;

    if (this.redisConnected && this.pubSocket && !this.pubSocket.destroyed) {
      try {
        this.pubSocket.write(encodeRespCommand(['PUBLISH', this.channelName, serialized]));
        return;
      } catch {
        this.redisConnected = false;
      }
    }

    // Fallback transparente en memoria sin pérdida de evento
    this.localBroker.publish(this.channelName, serialized);
  }

  private handleIncomingRawPayload(raw: string): void {
    try {
      const parsed = JSON.parse(raw) as DistributedMobilityMessage;
      if (!parsed || typeof parsed !== 'object' || !parsed.originInstanceId) return;

      if (parsed.originInstanceId === this.instanceId) {
        this.ignoredSelfEchoTotal += 1;
        return;
      }

      this.receivedRemoteMessagesTotal += 1;
      for (const handler of this.handlers) {
        handler(parsed);
      }
    } catch {
      // Ignora tramas no pertenecientes al contrato
    }
  }

  private closeSocketsOnly(): void {
    if (this.pubSocket) {
      try {
        this.pubSocket.destroy();
      } catch {
        // ignore
      }
      this.pubSocket = null;
    }
    if (this.subSocket) {
      try {
        this.subSocket.destroy();
      } catch {
        // ignore
      }
      this.subSocket = null;
    }
  }

  public async close(): Promise<void> {
    this.redisConnected = false;
    if (this.unsubscribeLocal) {
      this.unsubscribeLocal();
      this.unsubscribeLocal = null;
    }
    this.handlers.clear();
    this.closeSocketsOnly();
  }
}
