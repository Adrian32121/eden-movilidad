import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type {
  Incident,
  Shift,
  SosEmergencyRecord,
  TelemetryBatchResponse,
  TelemetryPointInput,
  TransitRoute,
  Vehicle,
} from '@eden/contracts';
import { sha256Hex } from './crypto-auth.ts';
import type { EdenDatabase } from './db.ts';
import { ApiProblemError } from './errors.ts';
import type { TelemetryAndRealtimeEngine } from './telemetry-hub.ts';

export type AvlVendorProtocol = 'TELTONIKA_CODEC8E' | 'QUECLINK_ASCII';

export interface AvlDeviceRegistration {
  imei: string;
  vehicleId: string;
  economicNumber: string;
  organizationId: string;
  defaultRouteId: string;
  vendor: 'TELTONIKA' | 'QUECLINK';
  model: string;
  protocol: AvlVendorProtocol;
  status: 'ACTIVE' | 'REVOKED';
  lastSeenAt: string | null;
  createdAt: string;
}

export interface DecodedAvlRecord {
  timestampMs: number;
  latitude: number;
  longitude: number;
  altitudeM: number;
  headingDeg: number;
  speedKmh: number;
  satellites: number | null;
  hdopOrAccuracyM: number;
  priority: number;
  din1Panic: boolean;
  ignitionOn: boolean;
  externalVoltageMv: number | null;
  ioSnapshot: Record<string, number>;
}

export interface TeltonikaEncodeRecordInput {
  timestampMs: number;
  latitude: number;
  longitude: number;
  altitudeM?: number;
  headingDeg?: number;
  satellites?: number;
  speedKmh?: number;
  priority?: 0 | 1 | 2;
  eventIoId?: number;
  din1?: 0 | 1;
  ignition?: 0 | 1;
  externalVoltageMv?: number;
  extraIo1Byte?: Array<{ id: number; value: number }>;
  extraIo2Byte?: Array<{ id: number; value: number }>;
}

export interface AvlIngestionResult {
  imei: string;
  vehicleId: string;
  economicNumber: string;
  protocol: AvlVendorProtocol;
  recordsDecoded: number;
  acceptedCount: number;
  quarantinedCount: number;
  rejectedCount: number;
  din1SosTriggered: boolean;
  sosFolio: string | null;
  teltonikaAckHex?: string;
  quarantineReasons: string[];
  batchStatus: TelemetryBatchResponse['status'] | 'QUARANTINED_ALL';
}

/**
 * Calcula el dígito verificador Luhn estándar GSMA para un prefijo IMEI de 14 dígitos.
 */
export function computeImeiWithLuhn(prefix14: string): string {
  const clean = prefix14.replace(/\D/g, '');
  if (clean.length !== 14) {
    throw new Error(`El prefijo IMEI debe tener exactamente 14 dígitos (recibido: ${clean.length})`);
  }
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let digit = Number(clean[i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${clean}${checkDigit}`;
}

/**
 * Verifica que un IMEI tenga 15 dígitos numéricos y cumpla la suma de control Luhn GSMA.
 */
export function isValidImeiLuhn(imei: string): boolean {
  const trimmed = imei.trim();
  if (!/^\d{15}$/.test(trimmed)) return false;
  const expected = computeImeiWithLuhn(trimmed.slice(0, 14));
  return expected === trimmed;
}

/**
 * CRC-16/IBM (polinomio reflejado 0xA001, semilla 0x0000) exigido por Teltonika Codec 8 / 8 Extended.
 */
export function crc16IbmTeltonika(data: Uint8Array): number {
  let crc = 0x0000;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i]!;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x0001) !== 0) {
        crc = (crc >>> 1) ^ 0xa001;
      } else {
        crc >>>= 1;
      }
    }
  }
  return crc & 0xffff;
}

/**
 * Construye una trama binaria oficial Teltonika Codec 8 Extended (0x8E) con preámbulo TCP y CRC-16/IBM.
 */
export function encodeTeltonikaCodec8ExtendedPacket(
  records: readonly TeltonikaEncodeRecordInput[],
  options: { includeTcpFraming?: boolean } = {},
): Buffer {
  if (records.length === 0 || records.length > 255) {
    throw new Error('Teltonika Codec 8E requiere entre 1 y 255 registros por paquete.');
  }
  const includeTcp = options.includeTcpFraming ?? true;
  const recordBuffers: Buffer[] = [];

  for (const rec of records) {
    const io1: Array<{ id: number; value: number }> = [];
    const io2: Array<{ id: number; value: number }> = [];

    if (rec.din1 !== undefined) {
      io1.push({ id: 1, value: rec.din1 });
    }
    if (rec.ignition !== undefined) {
      io1.push({ id: 239, value: rec.ignition });
    }
    if (rec.extraIo1Byte) {
      io1.push(...rec.extraIo1Byte);
    }
    if (rec.externalVoltageMv !== undefined) {
      io2.push({ id: 66, value: Math.max(0, Math.min(65535, Math.round(rec.externalVoltageMv))) });
    }
    if (rec.extraIo2Byte) {
      io2.push(...rec.extraIo2Byte);
    }

    const nTotalIo = io1.length + io2.length;
    // 8 ts + 1 prio + 15 gps + 2 eventIo + 2 nTotal + 2+3*n1 + 2+4*n2 + 2(n4=0) + 2(n8=0) + 2(nX=0)
    const byteLen = 8 + 1 + 15 + 2 + 2 + 2 + io1.length * 3 + 2 + io2.length * 4 + 2 + 2 + 2;
    const buf = Buffer.alloc(byteLen);
    let pos = 0;

    buf.writeBigUInt64BE(BigInt(Math.round(rec.timestampMs)), pos);
    pos += 8;
    buf.writeUInt8(rec.priority ?? 0, pos);
    pos += 1;

    // GPS Element (15 bytes): Lon (Int32BE * 1e7), Lat (Int32BE * 1e7), Alt (Int16BE), Angle (UInt16BE), Sats (UInt8), Speed (UInt16BE)
    buf.writeInt32BE(Math.round(rec.longitude * 10_000_000), pos);
    pos += 4;
    buf.writeInt32BE(Math.round(rec.latitude * 10_000_000), pos);
    pos += 4;
    buf.writeInt16BE(Math.round(rec.altitudeM ?? 2240), pos);
    pos += 2;
    buf.writeUInt16BE(((Math.round(rec.headingDeg ?? 0) % 360) + 360) % 360, pos);
    pos += 2;
    buf.writeUInt8(Math.max(0, Math.min(32, Math.round(rec.satellites ?? 11))), pos);
    pos += 1;
    buf.writeUInt16BE(Math.max(0, Math.min(300, Math.round(rec.speedKmh ?? 0))), pos);
    pos += 2;

    // IO Element Codec 8 Extended (2-byte IDs y conteos)
    const eventIoId = rec.eventIoId ?? (rec.din1 === 1 ? 1 : 0);
    buf.writeUInt16BE(eventIoId, pos);
    pos += 2;
    buf.writeUInt16BE(nTotalIo, pos);
    pos += 2;

    // 1-byte IO values
    buf.writeUInt16BE(io1.length, pos);
    pos += 2;
    for (const item of io1) {
      buf.writeUInt16BE(item.id, pos);
      pos += 2;
      buf.writeUInt8(item.value & 0xff, pos);
      pos += 1;
    }

    // 2-byte IO values
    buf.writeUInt16BE(io2.length, pos);
    pos += 2;
    for (const item of io2) {
      buf.writeUInt16BE(item.id, pos);
      pos += 2;
      buf.writeUInt16BE(item.value & 0xffff, pos);
      pos += 2;
    }

    // 4-byte, 8-byte y NX IO counts = 0
    buf.writeUInt16BE(0, pos);
    pos += 2;
    buf.writeUInt16BE(0, pos);
    pos += 2;
    buf.writeUInt16BE(0, pos);

    recordBuffers.push(buf);
  }

  const dataField = Buffer.concat([
    Buffer.from([0x8e, records.length]),
    ...recordBuffers,
    Buffer.from([records.length]),
  ]);

  if (!includeTcp) {
    return dataField;
  }

  const header = Buffer.alloc(8);
  header.writeUInt32BE(0x00000000, 0);
  header.writeUInt32BE(dataField.byteLength, 4);

  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc16IbmTeltonika(dataField), 0);

  return Buffer.concat([header, dataField, crcBuf]);
}

/**
 * Decodifica paquetes binarios Teltonika Codec 8 (0x08) y Codec 8 Extended (0x8E),
 * soportando tanto trama TCP completa (con preámbulo y verificación CRC-16/IBM) como Data Field puro.
 */
export function decodeTeltonikaAvlPacket(input: Buffer | string): {
  codecId: 0x08 | 0x8e;
  records: DecodedAvlRecord[];
} {
  const buf =
    typeof input === 'string'
      ? Buffer.from(input.trim().replace(/^0x/i, '').replace(/\s+/g, ''), 'hex')
      : input;

  if (buf.byteLength < 10) {
    throw new ApiProblemError({
      status: 422,
      code: 'AVL_TELTONIKA_PACKET_TOO_SHORT',
      title: 'Trama Teltonika truncada o inválida',
      detail: `Longitud insuficiente (${buf.byteLength} bytes) para decodificar Codec 8/8E.`,
    });
  }

  let dataField: Buffer;
  // Detecta preámbulo TCP de 4 bytes cero (0x00000000)
  if (buf.readUInt32BE(0) === 0x00000000 && (buf[8] === 0x8e || buf[8] === 0x08)) {
    const declaredLen = buf.readUInt32BE(4);
    if (8 + declaredLen + 4 > buf.byteLength) {
      throw new ApiProblemError({
        status: 422,
        code: 'AVL_TELTONIKA_LENGTH_MISMATCH',
        title: 'Longitud de trama TCP Teltonika inconsistente',
        detail: `Se declararon ${declaredLen} bytes de datos, pero el paquete contiene ${buf.byteLength} bytes totales.`,
      });
    }
    dataField = buf.subarray(8, 8 + declaredLen);
    const expectedCrc = buf.readUInt32BE(8 + declaredLen) & 0xffff;
    const computedCrc = crc16IbmTeltonika(dataField);
    if (expectedCrc !== computedCrc) {
      throw new ApiProblemError({
        status: 422,
        code: 'AVL_TELTONIKA_CRC_MISMATCH',
        title: 'Fallo de integridad CRC-16/IBM en trama Teltonika',
        detail: `CRC esperado 0x${expectedCrc.toString(16)}, calculado 0x${computedCrc.toString(16)}.`,
      });
    }
  } else {
    dataField = buf;
  }

  const codecId = dataField[0];
  if (codecId !== 0x08 && codecId !== 0x8e) {
    throw new ApiProblemError({
      status: 422,
      code: 'AVL_UNSUPPORTED_TELTONIKA_CODEC',
      title: 'Codec Teltonika no soportado',
      detail: `Se recibió codec 0x${(codecId ?? 0).toString(16)}; se esperaba Codec 8 (0x08) o Codec 8 Extended (0x8E).`,
    });
  }

  const isExtended = codecId === 0x8e;
  const numberOfData1 = dataField[1]!;
  let pos = 2;
  const records: DecodedAvlRecord[] = [];

  const ensureBytes = (needed: number) => {
    if (pos + needed > dataField.byteLength) {
      throw new ApiProblemError({
        status: 422,
        code: 'AVL_TELTONIKA_MALFORMED_RECORD',
        title: 'Registro binario Teltonika malformado',
        detail: 'Desbordamiento de lectura al decodificar elementos GPS/IO.',
      });
    }
  };

  const readIoIdOrCount = (): number => {
    if (isExtended) {
      ensureBytes(2);
      const v = dataField.readUInt16BE(pos);
      pos += 2;
      return v;
    }
    ensureBytes(1);
    const v = dataField.readUInt8(pos);
    pos += 1;
    return v;
  };

  for (let r = 0; r < numberOfData1; r++) {
    ensureBytes(24);
    const timestampMs = Number(dataField.readBigUInt64BE(pos));
    pos += 8;
    const priority = dataField.readUInt8(pos);
    pos += 1;

    const lonRaw = dataField.readInt32BE(pos);
    pos += 4;
    const latRaw = dataField.readInt32BE(pos);
    pos += 4;
    const altitudeM = dataField.readInt16BE(pos);
    pos += 2;
    const headingDeg = dataField.readUInt16BE(pos);
    pos += 2;
    const satellites = dataField.readUInt8(pos);
    pos += 1;
    const speedKmh = dataField.readUInt16BE(pos);
    pos += 2;

    const eventIoId = readIoIdOrCount();
    const _nTotalIo = readIoIdOrCount();
    const ioMap = new Map<number, bigint>();

    // n1 (1-byte values)
    const n1 = readIoIdOrCount();
    for (let i = 0; i < n1; i++) {
      const id = readIoIdOrCount();
      ensureBytes(1);
      ioMap.set(id, BigInt(dataField.readUInt8(pos)));
      pos += 1;
    }

    // n2 (2-byte values)
    const n2 = readIoIdOrCount();
    for (let i = 0; i < n2; i++) {
      const id = readIoIdOrCount();
      ensureBytes(2);
      ioMap.set(id, BigInt(dataField.readUInt16BE(pos)));
      pos += 2;
    }

    // n4 (4-byte values)
    const n4 = readIoIdOrCount();
    for (let i = 0; i < n4; i++) {
      const id = readIoIdOrCount();
      ensureBytes(4);
      ioMap.set(id, BigInt(dataField.readUInt32BE(pos)));
      pos += 4;
    }

    // n8 (8-byte values)
    const n8 = readIoIdOrCount();
    for (let i = 0; i < n8; i++) {
      const id = readIoIdOrCount();
      ensureBytes(8);
      ioMap.set(id, dataField.readBigUInt64BE(pos));
      pos += 8;
    }

    // nX (variable-length values exclusive to Codec 8 Extended 0x8E)
    if (isExtended) {
      const nX = readIoIdOrCount();
      for (let i = 0; i < nX; i++) {
        const _id = readIoIdOrCount();
        const byteLength = readIoIdOrCount();
        ensureBytes(byteLength);
        pos += byteLength;
      }
    }

    const din1Val = ioMap.get(1);
    const din1Panic =
      din1Val === 1n || (eventIoId === 1 && din1Val !== 0n) || priority === 2;
    const ignitionVal = ioMap.get(239);
    const ignitionOn = ignitionVal === undefined ? true : ignitionVal !== 0n;
    const extVolt = ioMap.get(66);

    const ioSnapshot: Record<string, number> = {};
    for (const [k, v] of ioMap.entries()) {
      ioSnapshot[String(k)] = Number(v);
    }

    records.push({
      timestampMs,
      latitude: latRaw / 10_000_000,
      longitude: lonRaw / 10_000_000,
      altitudeM,
      headingDeg: ((headingDeg % 360) + 360) % 360,
      speedKmh,
      satellites,
      hdopOrAccuracyM: satellites >= 8 ? 5 : satellites >= 4 ? 12 : 65,
      priority,
      din1Panic,
      ignitionOn,
      externalVoltageMv: extVolt !== undefined ? Number(extVolt) : null,
      ioSnapshot,
    });
  }

  ensureBytes(1);
  const numberOfData2 = dataField.readUInt8(pos);
  if (numberOfData2 !== numberOfData1) {
    throw new ApiProblemError({
      status: 422,
      code: 'AVL_TELTONIKA_COUNT_TRAILER_MISMATCH',
      title: 'Conteo final de registros Teltonika inválido',
      detail: `Header=${numberOfData1}, Trailer=${numberOfData2}.`,
    });
  }

  return {
    codecId,
    records,
  };
}

function parseQueclinkUtcTimestamp(ts14: string): number {
  const clean = ts14.trim();
  if (!/^\d{14}$/.test(clean)) return Date.now();
  const year = Number(clean.slice(0, 4));
  const month = Number(clean.slice(4, 6)) - 1;
  const day = Number(clean.slice(6, 8));
  const hour = Number(clean.slice(8, 10));
  const min = Number(clean.slice(10, 12));
  const sec = Number(clean.slice(12, 14));
  return Date.UTC(year, month, day, hour, min, sec);
}

export function formatQueclinkUtcTimestamp(epochMs: number): string {
  const d = new Date(epochMs);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(d.getUTCFullYear(), 4)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}

/**
 * Construye una trama ASCII oficial Queclink @Track (+RESP:GTFRI o +RESP:GTSOS) para pruebas y simuladores.
 */
export function buildQueclinkAsciiFrame(params: {
  messageType?: 'GTFRI' | 'GTSOS';
  imei: string;
  deviceName?: string;
  latitude: number;
  longitude: number;
  speedKmh?: number;
  headingDeg?: number;
  altitudeM?: number;
  hdop?: number;
  timestampMs?: number;
  din1Active?: boolean;
  ignitionOn?: boolean;
  countHex?: string;
}): string {
  const msgType = params.messageType ?? (params.din1Active ? 'GTSOS' : 'GTFRI');
  const tsStr = formatQueclinkUtcTimestamp(params.timestampMs ?? Date.now());
  const dinMaskHex = ((params.din1Active ? 0x01 : 0x00) | (params.ignitionOn !== false ? 0x02 : 0x00))
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
  // Estructura Queclink GV300W / GV55W @Track:
  // +RESP:GTxxx,protoVer,imei,devName,,reportId,numPts,gnssAcc,speed,azimuth,alt,lon,lat,utcTime,mcc,mnc,lac,cellId,reserved,mileage,dinHex,doutHex,sentTime,countNum$
  return [
    `+RESP:${msgType}`,
    '500401',
    params.imei,
    params.deviceName ?? 'GV300W',
    '',
    params.din1Active || msgType === 'GTSOS' ? '11' : '10',
    '1',
    String(Math.max(1, Math.round(params.hdop ?? 1))),
    (params.speedKmh ?? 0).toFixed(1),
    String(Math.round(((params.headingDeg ?? 0) % 360 + 360) % 360)),
    (params.altitudeM ?? 2240).toFixed(1),
    params.longitude.toFixed(6),
    params.latitude.toFixed(6),
    tsStr,
    '0334',
    '0020',
    '1A2B',
    '3C4D',
    '00',
    '14820.5',
    dinMaskHex,
    '00',
    tsStr,
    `${params.countHex ?? '01A4'}$`,
  ].join(',');
}

/**
 * Decodifica tramas ASCII Queclink @Track (+RESP:GTFRI, +RESP:GTSOS, +BUFF:GTFRI, +BUFF:GTSOS).
 */
export function decodeQueclinkAsciiFrame(rawFrame: string): {
  messageType: string;
  imei: string;
  records: DecodedAvlRecord[];
} {
  const trimmed = rawFrame.trim();
  if (!trimmed.startsWith('+') || !trimmed.endsWith('$')) {
    throw new ApiProblemError({
      status: 422,
      code: 'AVL_QUECLINK_INVALID_FRAMING',
      title: 'Trama Queclink malformada',
      detail: 'Toda trama Queclink @Track debe iniciar con +RESP:/+BUFF: y finalizar con el delimitador $.',
    });
  }

  const withoutDollar = trimmed.slice(0, -1);
  const parts = withoutDollar.split(',');
  if (parts.length < 15) {
    throw new ApiProblemError({
      status: 422,
      code: 'AVL_QUECLINK_INSUFFICIENT_FIELDS',
      title: 'Campos insuficientes en trama Queclink',
      detail: `Se recibieron ${parts.length} campos separados por coma; mínimo requerido: 15.`,
    });
  }

  const headerParts = parts[0]!.split(':');
  const messageType = (headerParts[1] ?? '').toUpperCase();
  const imei = (parts[2] ?? '').trim();

  const numPoints = Math.max(1, Math.min(20, Number.parseInt(parts[6] || '1', 10) || 1));
  const records: DecodedAvlRecord[] = [];

  // Cada bloque GNSS de Queclink ocupa 12 campos a partir del índice 7:
  // [7]=gnssAcc, [8]=speed, [9]=heading, [10]=alt, [11]=lon, [12]=lat, [13]=utcTime, [14..18]=cell/reserved
  const POINT_STRIDE = 12;
  const tailStartIdx = 7 + numPoints * POINT_STRIDE;
  const dinHexField = parts[tailStartIdx + 1] ?? parts[20] ?? '00';
  const dinBitmask = /^[0-9A-Fa-f]{1,4}$/.test(dinHexField)
    ? Number.parseInt(dinHexField, 16)
    : 0;
  const din1Panic = messageType === 'GTSOS' || (dinBitmask & 0x01) !== 0;
  const ignitionOn = (dinBitmask & 0x02) !== 0 || messageType === 'GTFRI';

  for (let idx = 0; idx < numPoints; idx++) {
    const base = 7 + idx * POINT_STRIDE;
    if (base + 6 >= parts.length) break;

    const hdopRaw = Number.parseFloat(parts[base] || '1');
    const speedKmh = Number.parseFloat(parts[base + 1] || '0');
    const headingDeg = Number.parseFloat(parts[base + 2] || '0');
    const altitudeM = Number.parseFloat(parts[base + 3] || '2240');
    const longitude = Number.parseFloat(parts[base + 4] || '0');
    const latitude = Number.parseFloat(parts[base + 5] || '0');
    const timestampMs = parseQueclinkUtcTimestamp(parts[base + 6] || '');

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new ApiProblemError({
        status: 422,
        code: 'AVL_QUECLINK_INVALID_COORDINATES',
        title: 'Coordenadas no numéricas en trama Queclink',
        detail: 'No fue posible interpretar latitud o longitud de la unidad.',
      });
    }

    // En Queclink gnssAccuracy=0 indica pérdida de fix satelital
    const satellites = hdopRaw === 0 ? 0 : hdopRaw <= 2 ? 10 : 6;
    const accuracyM = hdopRaw === 0 ? 500 : Math.max(4, Math.min(80, hdopRaw * 5));

    records.push({
      timestampMs,
      latitude,
      longitude,
      altitudeM: Number.isFinite(altitudeM) ? altitudeM : 2240,
      headingDeg: Number.isFinite(headingDeg) ? ((headingDeg % 360) + 360) % 360 : 0,
      speedKmh: Number.isFinite(speedKmh) ? Math.max(0, speedKmh) : 0,
      satellites,
      hdopOrAccuracyM: accuracyM,
      priority: din1Panic ? 2 : 0,
      din1Panic,
      ignitionOn,
      externalVoltageMv: 13800,
      ioSnapshot: { dinBitmask },
    });
  }

  return {
    messageType,
    imei,
    records,
  };
}

function safeCompareHexHashes(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex, 'utf8');
  const bBuf = Buffer.from(bHex, 'utf8');
  if (aBuf.byteLength !== bBuf.byteLength) return false;
  return timingSafeEqual(aBuf, bBuf);
}

/**
 * Ingestor de hardware GPS vehicular AVL (Teltonika Codec 8E y Queclink @Track)
 * con autenticación criptográfica de IMEI, SOS silencioso prioritario por DIN1
 * y cuarentena anti-spoofing.
 */
export class AvlHardwareIngestor {
  private readonly db: EdenDatabase;
  private readonly engine: TelemetryAndRealtimeEngine;
  private avlSeqCounter = 1;

  constructor(db: EdenDatabase, engine: TelemetryAndRealtimeEngine) {
    this.db = db;
    this.engine = engine;
  }

  public listDevices(organizationIdFilter?: string | null): AvlDeviceRegistration[] {
    const rows = this.db.sqlite
      .prepare(
        `SELECT d.*, v.economic_number
         FROM avl_devices d
         LEFT JOIN vehicles v ON v.id = d.vehicle_id
         ORDER BY d.created_at DESC`,
      )
      .all() as Array<{
      imei: string;
      vehicle_id: string;
      economic_number: string | null;
      organization_id: string;
      default_route_id: string;
      vendor: 'TELTONIKA' | 'QUECLINK';
      model: string;
      protocol: AvlVendorProtocol;
      status: 'ACTIVE' | 'REVOKED';
      last_seen_at: string | null;
      created_at: string;
    }>;

    return rows
      .filter((r) => !organizationIdFilter || r.organization_id === organizationIdFilter)
      .map((r) => ({
        imei: r.imei,
        vehicleId: r.vehicle_id,
        economicNumber: r.economic_number ?? r.vehicle_id,
        organizationId: r.organization_id,
        defaultRouteId: r.default_route_id,
        vendor: r.vendor,
        model: r.model,
        protocol: r.protocol,
        status: r.status,
        lastSeenAt: r.last_seen_at,
        createdAt: r.created_at,
      }));
  }

  public registerOrRotateDevice(params: {
    imei: string;
    vehicleId: string;
    defaultRouteId: string;
    vendor: 'TELTONIKA' | 'QUECLINK';
    model: string;
    customDeviceToken?: string;
    actorUserId: string;
    actorRole: string;
  }): { device: AvlDeviceRegistration; issuedDeviceToken: string } {
    const imei = params.imei.trim();
    if (!isValidImeiLuhn(imei)) {
      throw new ApiProblemError({
        status: 422,
        code: 'AVL_INVALID_IMEI_LUHN',
        title: 'IMEI vehicular inválido',
        detail: 'El IMEI debe tener 15 dígitos numéricos y aprobar la suma de control Luhn GSMA.',
      });
    }

    const vehRow = this.db.sqlite
      .prepare('SELECT payload_json FROM vehicles WHERE id = ?')
      .get(params.vehicleId) as { payload_json: string } | undefined;
    if (!vehRow) {
      throw new ApiProblemError({
        status: 404,
        code: 'VEHICLE_NOT_FOUND',
        title: 'Unidad no encontrada',
        detail: `No existe la unidad ${params.vehicleId} para vincular el equipo AVL.`,
      });
    }
    const vehicle = JSON.parse(vehRow.payload_json) as Vehicle;

    const routeRow = this.db.sqlite
      .prepare('SELECT id FROM routes WHERE id = ?')
      .get(params.defaultRouteId) as { id: string } | undefined;
    if (!routeRow) {
      throw new ApiProblemError({
        status: 404,
        code: 'ROUTE_NOT_FOUND',
        title: 'Ruta predeterminada no encontrada',
        detail: `No existe la ruta ${params.defaultRouteId}.`,
      });
    }

    const rawToken =
      params.customDeviceToken ?? `avl_tok_${randomBytes(18).toString('base64url')}`;
    const tokenHash = sha256Hex(rawToken);
    const protocol: AvlVendorProtocol =
      params.vendor === 'TELTONIKA' ? 'TELTONIKA_CODEC8E' : 'QUECLINK_ASCII';
    const now = new Date().toISOString();

    this.db.sqlite
      .prepare(
        `INSERT INTO avl_devices
         (imei, vehicle_id, organization_id, default_route_id, vendor, model, protocol, device_token_hash, status, last_seen_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', NULL, ?)
         ON CONFLICT(imei) DO UPDATE SET
           vehicle_id = excluded.vehicle_id,
           organization_id = excluded.organization_id,
           default_route_id = excluded.default_route_id,
           vendor = excluded.vendor,
           model = excluded.model,
           protocol = excluded.protocol,
           device_token_hash = excluded.device_token_hash,
           status = 'ACTIVE'`,
      )
      .run(
        imei,
        vehicle.id,
        vehicle.organizationId,
        params.defaultRouteId,
        params.vendor,
        params.model,
        protocol,
        tokenHash,
        now,
      );

    this.db.appendAuditEvent({
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      organizationId: vehicle.organizationId,
      actionCode: 'AVL_DEVICE_BOUND_TO_VEHICLE',
      targetEntityType: 'AVL_DEVICE',
      targetEntityId: imei,
      summary: {
        vehicleId: vehicle.id,
        economicNumber: vehicle.economicNumber,
        vendor: params.vendor,
        model: params.model,
      },
    });

    return {
      device: {
        imei,
        vehicleId: vehicle.id,
        economicNumber: vehicle.economicNumber,
        organizationId: vehicle.organizationId,
        defaultRouteId: params.defaultRouteId,
        vendor: params.vendor,
        model: params.model,
        protocol,
        status: 'ACTIVE',
        lastSeenAt: null,
        createdAt: now,
      },
      issuedDeviceToken: rawToken,
    };
  }

  public ingestTeltonikaPacket(params: {
    imei: string;
    payload: Buffer | string;
    deviceToken?: string | null;
  }): AvlIngestionResult {
    const device = this.authenticateBoundImei(params.imei, params.deviceToken);
    const decoded = decodeTeltonikaAvlPacket(params.payload);
    const res = this.processDecodedAvlRecords(device, 'TELTONIKA_CODEC8E', decoded.records);
    // Respuesta estándar Teltonika: entero UInt32BE de 4 bytes con la cantidad de registros recibidos
    const ackBuf = Buffer.alloc(4);
    ackBuf.writeUInt32BE(decoded.records.length, 0);
    return {
      ...res,
      teltonikaAckHex: ackBuf.toString('hex'),
    };
  }

  public ingestQueclinkFrame(params: {
    asciiFrame: string;
    deviceToken?: string | null;
  }): AvlIngestionResult {
    const decoded = decodeQueclinkAsciiFrame(params.asciiFrame);
    const device = this.authenticateBoundImei(decoded.imei, params.deviceToken);
    return this.processDecodedAvlRecords(device, 'QUECLINK_ASCII', decoded.records);
  }

  private authenticateBoundImei(
    rawImei: string,
    providedToken?: string | null,
  ): {
    imei: string;
    vehicle: Vehicle;
    defaultRouteId: string;
  } {
    const imei = rawImei.trim();
    if (!isValidImeiLuhn(imei)) {
      throw new ApiProblemError({
        status: 401,
        code: 'AVL_IMEI_INVALID_FORMAT',
        title: 'IMEI rechazado por validación Luhn',
        detail: 'El identificador IMEI enviado por la trama AVL no es válido.',
      });
    }

    const row = this.db.sqlite
      .prepare('SELECT * FROM avl_devices WHERE imei = ?')
      .get(imei) as
      | {
          imei: string;
          vehicle_id: string;
          organization_id: string;
          default_route_id: string;
          device_token_hash: string;
          status: string;
        }
      | undefined;

    if (!row || row.status !== 'ACTIVE') {
      this.db.appendAuditEvent({
        actorUserId: `IMEI:${imei}`,
        actorRole: 'SECURITY_SYSTEM',
        organizationId: row?.organization_id ?? null,
        actionCode: 'SEC_AVL_UNAUTHORIZED_IMEI_REJECTED',
        targetEntityType: 'AVL_DEVICE',
        targetEntityId: imei,
        summary: { status: row?.status ?? 'UNREGISTERED' },
      });
      throw new ApiProblemError({
        status: 401,
        code: 'AVL_IMEI_UNAUTHORIZED',
        title: 'Equipo AVL no autorizado o revocado',
        detail: `El IMEI ${imei} no cuenta con vinculación activa a ninguna unidad del padrón.`,
      });
    }

    const candidateSecret = (providedToken ?? '').trim();
    if (!candidateSecret) {
      throw new ApiProblemError({
        status: 401,
        code: 'AVL_TOKEN_MISSING',
        title: 'Credencial de autenticación AVL ausente',
        detail: 'Incluya el encabezado X-AVL-Token o deviceToken vinculado al IMEI.',
      });
    }

    const candidateHash = sha256Hex(candidateSecret);
    const envGatewaySecret = process.env.EDEN_AVL_GATEWAY_SECRET?.trim();
    const envHash = envGatewaySecret ? sha256Hex(envGatewaySecret) : null;

    const validDeviceToken = safeCompareHexHashes(candidateHash, row.device_token_hash);
    const validGatewaySecret = envHash ? safeCompareHexHashes(candidateHash, envHash) : false;

    if (!validDeviceToken && !validGatewaySecret) {
      this.db.appendAuditEvent({
        actorUserId: `IMEI:${imei}`,
        actorRole: 'SECURITY_SYSTEM',
        organizationId: row.organization_id,
        actionCode: 'SEC_AVL_INVALID_TOKEN',
        targetEntityType: 'AVL_DEVICE',
        targetEntityId: imei,
        summary: { vehicleId: row.vehicle_id },
      });
      throw new ApiProblemError({
        status: 401,
        code: 'AVL_INVALID_DEVICE_TOKEN',
        title: 'Firma o token de dispositivo AVL inválido',
        detail: 'La llave de pasarela AVL no coincide con el dispositivo vinculado.',
      });
    }

    const vehRow = this.db.sqlite
      .prepare('SELECT payload_json FROM vehicles WHERE id = ?')
      .get(row.vehicle_id) as { payload_json: string } | undefined;
    if (!vehRow) {
      throw new ApiProblemError({
        status: 422,
        code: 'AVL_BOUND_VEHICLE_MISSING',
        title: 'Unidad vinculada inexistente',
        detail: `La unidad ${row.vehicle_id} asociada al IMEI ${imei} no existe.`,
      });
    }

    return {
      imei,
      vehicle: JSON.parse(vehRow.payload_json) as Vehicle,
      defaultRouteId: row.default_route_id,
    };
  }

  private resolveOrOpenHardwareShift(vehicle: Vehicle, defaultRouteId: string, imei: string): Shift {
    const activeRow = this.db.sqlite
      .prepare("SELECT payload_json FROM shifts WHERE vehicle_id = ? AND status = 'ACTIVE' ORDER BY started_at DESC LIMIT 1")
      .get(vehicle.id) as { payload_json: string } | undefined;

    if (activeRow) {
      return JSON.parse(activeRow.payload_json) as Shift;
    }

    const routeRow = this.db.sqlite
      .prepare('SELECT payload_json FROM routes WHERE id = ?')
      .get(defaultRouteId) as { payload_json: string } | undefined;
    const fallbackRoute = routeRow
      ? (JSON.parse(routeRow.payload_json) as TransitRoute)
      : this.db.getAllRoutes()[0]!;
    const variant = fallbackRoute.variants[0]!;

    const now = new Date().toISOString();
    const autoShift: Shift = {
      id: `shf-avl-${vehicle.id}-${Date.now().toString(36)}`,
      organizationId: vehicle.organizationId,
      hierarchyPath: vehicle.hierarchyPath,
      vehicleId: vehicle.id,
      economicNumber: vehicle.economicNumber,
      licensePlate: vehicle.licensePlate,
      operatorId: 'op-avl-hardware',
      operatorName: 'Telemetría Directa Hardware AVL',
      routeId: fallbackRoute.id,
      routeCode: fallbackRoute.code,
      routeShortName: fallbackRoute.shortName,
      routeColorHex: fallbackRoute.colorHex,
      routeVariantId: variant.id,
      headsign: variant.headsign,
      deviceId: `avl-${imei}`,
      status: 'ACTIVE',
      startedAt: now,
      endedAt: null,
      pointsIngested: 0,
    };

    this.db.sqlite
      .prepare(
        `INSERT INTO shifts
         (id, organization_id, hierarchy_path, vehicle_id, operator_id, route_id, route_variant_id, status, started_at, ended_at, points_ingested, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?)`,
      )
      .run(
        autoShift.id,
        autoShift.organizationId,
        autoShift.hierarchyPath,
        autoShift.vehicleId,
        autoShift.operatorId,
        autoShift.routeId,
        autoShift.routeVariantId,
        autoShift.status,
        autoShift.startedAt,
        JSON.stringify(autoShift),
      );

    return autoShift;
  }

  private triggerHardwareDin1SilentSos(params: {
    imei: string;
    protocol: AvlVendorProtocol;
    vehicle: Vehicle;
    shift: Shift;
    record: DecodedAvlRecord;
  }): SosEmergencyRecord {
    const existingOpenRow = this.db.sqlite
      .prepare(
        "SELECT payload_json FROM sos_alerts WHERE vehicle_id = ? AND status != 'RESOLVED' ORDER BY created_at DESC LIMIT 1",
      )
      .get(params.vehicle.id) as { payload_json: string } | undefined;

    const now = new Date().toISOString();
    const hasPlausibleCoords =
      params.record.latitude >= 14 &&
      params.record.latitude <= 33.5 &&
      params.record.longitude >= -118.5 &&
      params.record.longitude <= -86;

    if (existingOpenRow) {
      const existing = JSON.parse(existingOpenRow.payload_json) as SosEmergencyRecord;
      if (hasPlausibleCoords) {
        existing.restrictedLat = params.record.latitude;
        existing.restrictedLon = params.record.longitude;
      }
      existing.timeline.push({
        at: now,
        actor: `AVL_DIN1 (${params.imei})`,
        action: 'DIN1_HARDWARE_RECONFIRMED',
        note: `Pulso físico DIN1 confirmado vía ${params.protocol}.`,
      });
      this.db.sqlite
        .prepare('UPDATE sos_alerts SET payload_json = ? WHERE id = ?')
        .run(JSON.stringify(existing), existing.id);
      this.engine.notifySosStateChanged(params.vehicle.id, true, existing);
      return existing;
    }

    const folio = `SOS-AVL-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`;
    const sosRecord: SosEmergencyRecord = {
      id: `sos-${randomUUID().slice(0, 12)}`,
      folio,
      originRole: 'DRIVER',
      category: 'DISCRETE_CABIN_PANIC',
      silentDiscrete: true,
      status: 'PRIORITY_OPEN',
      jurisdictionId: params.vehicle.jurisdictionId,
      organizationId: params.vehicle.organizationId,
      routeId: params.shift.routeId,
      routeCode: params.shift.routeCode,
      vehicleId: params.vehicle.id,
      economicNumber: params.vehicle.economicNumber,
      shiftId: params.shift.id,
      restrictedLat: hasPlausibleCoords ? params.record.latitude : null,
      restrictedLon: hasPlausibleCoords ? params.record.longitude : null,
      message: `Botón físico cableado DIN1 activado en unidad ${params.vehicle.economicNumber} (IMEI ${params.imei} · ${params.protocol}).`,
      assignedMonitorUserId: null,
      assignedMonitorName: null,
      escalationLevel: 1,
      disclaimerShown:
        'Alerta física silenciosa DIN1 recibida con prioridad máxima en el Centro de Monitoreo. Unidad oculta inmediatamente del mapa público y feeds GTFS-RT.',
      createdAt: now,
      acknowledgedAt: null,
      resolvedAt: null,
      timeline: [
        {
          at: now,
          actor: `HARDWARE_AVL_DIN1:${params.imei}`,
          action: 'SOS_PRIORITY_OPENED_BY_DIN1',
          note: 'Activación física de entrada digital DIN1 sin bloqueo antifraude; unidad oculta al público.',
        },
      ],
    };

    this.db.sqlite
      .prepare(
        'INSERT INTO sos_alerts (id, folio, vehicle_id, organization_id, status, created_at, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        sosRecord.id,
        sosRecord.folio,
        sosRecord.vehicleId,
        sosRecord.organizationId,
        sosRecord.status,
        sosRecord.createdAt,
        JSON.stringify(sosRecord),
      );

    this.db.appendAuditEvent({
      actorUserId: `AVL_DIN1:${params.imei}`,
      actorRole: 'Driver',
      organizationId: params.vehicle.organizationId,
      actionCode: 'SOS_AVL_DIN1_SILENT_TRIGGERED',
      targetEntityType: 'SOS_ALERT',
      targetEntityId: sosRecord.id,
      summary: {
        folio: sosRecord.folio,
        imei: params.imei,
        protocol: params.protocol,
        vehicleId: params.vehicle.id,
        economicNumber: params.vehicle.economicNumber,
        vehicleHiddenPublicly: true,
      },
    });

    this.engine.notifySosStateChanged(params.vehicle.id, true, sosRecord);
    return sosRecord;
  }

  private quarantineSpoofedAvlRecord(params: {
    shift: Shift;
    vehicle: Vehicle;
    imei: string;
    reasonCode: string;
    detail: string;
    record: DecodedAvlRecord;
  }): void {
    const now = new Date().toISOString();
    this.db.sqlite
      .prepare(
        'INSERT INTO telemetry_quarantine (id, shift_id, vehicle_id, reason_code, detail, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        `q-avl-${randomUUID()}`,
        params.shift.id,
        params.vehicle.id,
        params.reasonCode,
        params.detail,
        JSON.stringify({ imei: params.imei, record: params.record }),
        now,
      );

    const inc: Incident = {
      id: `inc-${randomUUID().slice(0, 12)}`,
      jurisdictionId: params.vehicle.jurisdictionId,
      organizationId: params.vehicle.organizationId,
      organizationName: params.vehicle.organizationName,
      routeId: params.shift.routeId,
      routeCode: params.shift.routeCode,
      shiftId: params.shift.id,
      vehicleId: params.vehicle.id,
      economicNumber: params.vehicle.economicNumber,
      incidentType: 'MOCK_GPS_DETECTED',
      severity: 'CRITICAL',
      visibilityScope: 'OPERATIONAL_ONLY',
      title: `Cuarentena anti-spoofing AVL en ${params.vehicle.economicNumber}`,
      description: `${params.reasonCode}: ${params.detail} (IMEI ${params.imei}).`,
      latitude:
        params.record.latitude >= -90 && params.record.latitude <= 90
          ? params.record.latitude
          : null,
      longitude:
        params.record.longitude >= -180 && params.record.longitude <= 180
          ? params.record.longitude
          : null,
      status: 'OPEN',
      reportedByRole: 'SYSTEM_WATCHDOG',
      createdAt: now,
      resolvedAt: null,
      resolutionNotes: null,
    };

    this.db.sqlite
      .prepare(
        'INSERT INTO incidents (id, organization_id, jurisdiction_id, visibility_scope, status, created_at, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        inc.id,
        inc.organizationId,
        inc.jurisdictionId,
        inc.visibilityScope,
        inc.status,
        inc.createdAt,
        JSON.stringify(inc),
      );

    this.engine.broadcastEvent(
      { type: 'INCIDENT_UPSERTED', incident: inc, serverTime: now },
      inc.organizationId,
      false,
    );
  }

  private processDecodedAvlRecords(
    bound: { imei: string; vehicle: Vehicle; defaultRouteId: string },
    protocol: AvlVendorProtocol,
    records: DecodedAvlRecord[],
  ): AvlIngestionResult {
    const nowIso = new Date().toISOString();
    this.db.sqlite
      .prepare('UPDATE avl_devices SET last_seen_at = ? WHERE imei = ?')
      .run(nowIso, bound.imei);

    const shift = this.resolveOrOpenHardwareShift(
      bound.vehicle,
      bound.defaultRouteId,
      bound.imei,
    );

    // 1. Invariante 2: Evaluación prioritaria e incondicional de botón físico DIN1 (nunca bloqueada por filtros antifraude)
    let din1SosTriggered = false;
    let sosFolio: string | null = null;
    const panicRecord = records.find((r) => r.din1Panic);
    if (panicRecord) {
      const sos = this.triggerHardwareDin1SilentSos({
        imei: bound.imei,
        protocol,
        vehicle: bound.vehicle,
        shift,
        record: panicRecord,
      });
      din1SosTriggered = true;
      sosFolio = sos.folio;
    }

    // 2. Filtro físico anti-spoofing previo a ingesta en mapa vivo
    const validPoints: TelemetryPointInput[] = [];
    let preQuarantined = 0;
    const quarantineReasons: string[] = [];
    const nowMs = Date.now();

    for (const rec of records) {
      const seq = this.avlSeqCounter++;

      if (rec.timestampMs > nowMs + 120_000) {
        preQuarantined++;
        quarantineReasons.push('AVL_FUTURE_TIMESTAMP_SPOOF');
        this.quarantineSpoofedAvlRecord({
          shift,
          vehicle: bound.vehicle,
          imei: bound.imei,
          reasonCode: 'AVL_FUTURE_TIMESTAMP_SPOOF',
          detail: `Estampa de tiempo futura manipulada (+${Math.round((rec.timestampMs - nowMs) / 1000)}s).`,
          record: rec,
        });
        continue;
      }

      if (
        (rec.satellites !== null && rec.satellites < 3) ||
        (Math.abs(rec.latitude) < 0.001 && Math.abs(rec.longitude) < 0.001)
      ) {
        preQuarantined++;
        quarantineReasons.push('AVL_NO_GNSS_SATELLITE_FIX');
        this.quarantineSpoofedAvlRecord({
          shift,
          vehicle: bound.vehicle,
          imei: bound.imei,
          reasonCode: 'AVL_NO_GNSS_SATELLITE_FIX',
          detail: `Trama sin fijación satelital confiable (satélites=${rec.satellites ?? 0}).`,
          record: rec,
        });
        continue;
      }

      if (
        rec.latitude < 14.0 ||
        rec.latitude > 33.5 ||
        rec.longitude < -118.5 ||
        rec.longitude > -86.0
      ) {
        preQuarantined++;
        quarantineReasons.push('OUT_OF_MEXICO_BOUNDS');
        this.quarantineSpoofedAvlRecord({
          shift,
          vehicle: bound.vehicle,
          imei: bound.imei,
          reasonCode: 'OUT_OF_MEXICO_BOUNDS',
          detail: `Coordenadas fuera de territorio nacional (${rec.latitude.toFixed(4)}, ${rec.longitude.toFixed(4)}).`,
          record: rec,
        });
        continue;
      }

      const batteryPct =
        rec.externalVoltageMv !== null
          ? Math.max(0.15, Math.min(1, rec.externalVoltageMv / 13800))
          : 0.98;

      validPoints.push({
        clientSeq: seq,
        pointId: `avl-${bound.imei}-${rec.timestampMs}-${seq}`,
        deviceTimestamp: new Date(rec.timestampMs).toISOString(),
        latitude: rec.latitude,
        longitude: rec.longitude,
        accuracyM: rec.hdopOrAccuracyM,
        speedKmh: Math.min(220, Math.max(0, rec.speedKmh)),
        headingDeg: rec.headingDeg,
        batteryLevel: batteryPct,
        isCharging: rec.ignitionOn,
        isMockLocation: false,
        motionState: rec.speedKmh < 2.5 ? 'STATIONARY_DWELL' : 'CRUISE',
        wasBufferedOffline: nowMs - rec.timestampMs > 45_000,
        sourceMode: 'AVL_GATEWAY',
      });
    }

    if (validPoints.length === 0) {
      return {
        imei: bound.imei,
        vehicleId: bound.vehicle.id,
        economicNumber: bound.vehicle.economicNumber,
        protocol,
        recordsDecoded: records.length,
        acceptedCount: 0,
        quarantinedCount: preQuarantined,
        rejectedCount: 0,
        din1SosTriggered,
        sosFolio,
        quarantineReasons,
        batchStatus: 'QUARANTINED_ALL',
      };
    }

    const fingerprint = sha256Hex(
      `${bound.imei}:${protocol}:${validPoints.map((p) => `${p.deviceTimestamp}:${p.latitude.toFixed(6)}:${p.longitude.toFixed(6)}`).join('|')}`,
    ).slice(0, 24);

    const batchRes = this.engine.ingestBatch(
      {
        idempotencyKey: `avl-batch-${bound.imei}-${fingerprint}`,
        shiftId: shift.id,
        vehicleId: bound.vehicle.id,
        device: {
          deviceId: `avl-${bound.imei}`,
          platform: 'AVL_GATEWAY',
          appVersion: '2.0.0',
          queueDepthRemaining: 0,
        },
        points: validPoints,
      },
      null,
    );

    for (const r of batchRes.rejectedPoints) {
      quarantineReasons.push(r.reasonCode);
    }

    return {
      imei: bound.imei,
      vehicleId: bound.vehicle.id,
      economicNumber: bound.vehicle.economicNumber,
      protocol,
      recordsDecoded: records.length,
      acceptedCount: batchRes.summary.acceptedCount,
      quarantinedCount: preQuarantined + batchRes.summary.quarantinedCount,
      rejectedCount: batchRes.summary.rejectedCount,
      din1SosTriggered,
      sosFolio,
      quarantineReasons,
      batchStatus: batchRes.status,
    };
  }
}
