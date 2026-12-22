import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type {
  AuthenticatedUser,
  CompactTelemetryBatch,
  Incident,
  LiveVehicleState,
  RejectedTelemetryPoint,
  Shift,
  SignalFreshness,
  SosEmergencyRecord,
  TelemetryBatchRequest,
  TelemetryBatchResponse,
  TelemetryPointInput,
  TransitRoute,
  Vehicle,
  WsClientMessage,
  WsServerEvent,
} from '@eden/contracts';
import {
  computeUpcomingStopEtas,
  encodeGeohash,
  samplePointAlongPolyline,
  snapPointToPolyline,
  validateKinematics,
} from '@eden/geo-engine';
import { WebSocket, WebSocketServer } from 'ws';
import { type Ed25519SecurityProvider, isWithinHierarchy } from './crypto-auth.ts';
import type { EdenDatabase } from './db.ts';
import { ApiProblemError } from './errors.ts';
import type { RedisPubSubAdapter } from './redis-pubsub-adapter.ts';

interface PendingTelemetryRow {
  id: string;
  shiftId: string;
  vehicleId: string;
  organizationId: string;
  routeId: string;
  latitude: number;
  longitude: number;
  snappedLat: number;
  snappedLon: number;
  speedKmh: number;
  headingDeg: number;
  offRouteM: number;
  isOffRoute: number;
  isBackfill: number;
  sourceMode: string;
  recordedAt: string;
}

interface WsClientSession {
  ws: WebSocket;
  user: AuthenticatedUser | null;
  channels: Set<string>;
}

export class TelemetryAndRealtimeEngine {
  private readonly db: EdenDatabase;
  private readonly security: Ed25519SecurityProvider;
  private readonly liveVehicles = new Map<string, LiveVehicleState>();
  private readonly offRouteStreak = new Map<string, number>();
  private readonly stationarySinceMs = new Map<string, number>();
  private readonly previousEtas = new Map<
    string,
    Map<string, { etaSeconds: number; emittedAtMs: number }>
  >();

  // Cola en memoria para escritura SQLite en micro-lotes (alta concurrencia)
  private writeQueue: PendingTelemetryRow[] = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private broadcastTimer: NodeJS.Timeout | null = null;
  private dirtyVehicleIds = new Set<string>();
  private tickerTimer: NodeJS.Timeout | null = null;
  private readonly tickerProgress = new Map<string, { shiftId: string; ratio: number }>();

  // Métricas de alto rendimiento y ahorro de datos
  public ingestedPointsTotal = 0;
  public batchesProcessedTotal = 0;
  public compactBytesSavedTotal = 0;
  public lastFlushDurationMs = 0;
  public avgIngestLatencyMs = 0.25;

  // Caché rápida en memoria de llaves de idempotencia recientes
  private readonly idempotencyCache = new Map<string, TelemetryBatchResponse>();
  private readonly wss = new WebSocketServer({ noServer: true });
  private readonly clients = new Set<WsClientSession>();
  public readonly pubSub: RedisPubSubAdapter | null;
  private readonly remoteActiveSosVehicles = new Set<string>();
  private unsubscribePubSub: (() => void) | null = null;
  private liveVehicleUpdateListeners: Array<
    (vehicle: LiveVehicleState, inActiveSos: boolean) => void
  > = [];

  constructor(
    db: EdenDatabase,
    security: Ed25519SecurityProvider,
    pubSub: RedisPubSubAdapter | null = null,
  ) {
    this.db = db;
    this.security = security;
    this.pubSub = pubSub;

    if (this.pubSub) {
      this.unsubscribePubSub = this.pubSub.onMessage((msg) => {
        if (msg.kind === 'VEHICLE_STATE_SYNC') {
          if (msg.inActiveSos) {
            this.remoteActiveSosVehicles.add(msg.vehicle.vehicleId);
          }
          const prev = this.liveVehicles.get(msg.vehicle.vehicleId);
          const prevMs = prev ? Date.parse(prev.recordedAt) : 0;
          const incomingMs = Date.parse(msg.vehicle.recordedAt);
          if (!prev || incomingMs >= prevMs) {
            this.liveVehicles.set(msg.vehicle.vehicleId, msg.vehicle);
            this.dirtyVehicleIds.add(msg.vehicle.vehicleId);
            this.flushCoalescedVehicleBroadcasts();
          }
        } else if (msg.kind === 'SOS_EMERGENCY_SYNC') {
          if (msg.vehicleId) {
            if (msg.active) {
              this.remoteActiveSosVehicles.add(msg.vehicleId);
            } else {
              this.remoteActiveSosVehicles.delete(msg.vehicleId);
            }
          }
          for (const session of this.clients) {
            this.sendSnapshotToClient(session);
          }
        } else if (msg.kind === 'WS_SERVER_EVENT') {
          if (msg.event.type === 'SHIFT_ENDED') {
            this.liveVehicles.delete(msg.event.vehicleId);
          }
          this.broadcastLocalClients(msg.event, msg.targetOrgId, msg.publicAllowed);
        }
      });
    }

    this.flushTimer = setInterval(() => {
      this.flushPendingWritesSync();
    }, 220);
    this.flushTimer.unref();

    // Coalescencia de mensajes WebSocket cada 250ms para soportar miles de coordenadas por segundo
    this.broadcastTimer = setInterval(() => {
      this.flushCoalescedVehicleBroadcasts();
    }, 250);
    this.broadcastTimer.unref();
  }

  public onLiveVehicleUpdated(
    listener: (vehicle: LiveVehicleState, inActiveSos: boolean) => void,
  ): () => void {
    this.liveVehicleUpdateListeners.push(listener);
    return () => {
      this.liveVehicleUpdateListeners = this.liveVehicleUpdateListeners.filter(
        (fn) => fn !== listener,
      );
    };
  }

  public getEffectiveActiveSosVehicleIds(): Set<string> {
    const combined = this.db.getActiveSosVehicleIds();
    for (const vid of this.remoteActiveSosVehicles) {
      combined.add(vid);
    }
    return combined;
  }

  public notifySosStateChanged(
    vehicleId: string | null,
    active: boolean,
    sos: SosEmergencyRecord,
  ): void {
    if (vehicleId) {
      if (active) {
        this.remoteActiveSosVehicles.add(vehicleId);
      } else {
        this.remoteActiveSosVehicles.delete(vehicleId);
      }
    }
    this.pubSub?.publish({
      kind: 'SOS_EMERGENCY_SYNC',
      vehicleId,
      active,
      sos,
    });
    for (const session of this.clients) {
      this.sendSnapshotToClient(session);
    }
  }

  public attachWebSocketUpgrade(server: {
    on: (event: 'upgrade', listener: (req: IncomingMessage, socket: any, head: Buffer) => void) => void;
  }): void {
    server.on('upgrade', (req, socket, head) => {
      const urlObj = new URL(req.url ?? '/', 'http://localhost');
      if (urlObj.pathname !== '/ws/mobility') {
        socket.destroy();
        return;
      }

      const tokenParam = urlObj.searchParams.get('token');
      const initialUser = tokenParam ? (this.security.verifyAccessToken(tokenParam)?.user ?? null) : null;

      this.wss.handleUpgrade(req, socket, head, (ws) => {
        const session: WsClientSession = {
          ws,
          user: initialUser,
          channels: new Set(['all']),
        };
        this.clients.add(session);
        this.sendSnapshotToClient(session);

        ws.on('message', (raw) => {
          try {
            const msg = JSON.parse(raw.toString('utf8')) as WsClientMessage;
            if (msg.type === 'PING') {
              this.sendWs(ws, { type: 'PONG', serverTime: new Date().toISOString() });
              return;
            }
            if (msg.type === 'SUBSCRIBE') {
              if (msg.token) {
                const verified = this.security.verifyAccessToken(msg.token);
                if (verified) session.user = verified.user;
              }
              session.channels = new Set(msg.channels.length > 0 ? msg.channels : ['all']);
              this.sendWs(ws, {
                type: 'SUBSCRIBED',
                acceptedChannels: Array.from(session.channels),
                serverTime: new Date().toISOString(),
              });
              this.sendSnapshotToClient(session);
            } else if (msg.type === 'UNSUBSCRIBE') {
              for (const c of msg.channels) session.channels.delete(c);
            }
          } catch {
            // Ignora tramas malformadas sin tirar el socket
          }
        });

        ws.on('close', () => {
          this.clients.delete(session);
        });
      });
    });
  }

  public get activeWsConnections(): number {
    return this.clients.size;
  }

  private sendWs(ws: WebSocket, event: WsServerEvent): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(event));
    }
  }

  public computeFreshness(recordedAtIso: string): SignalFreshness {
    const ageMs = Math.max(0, Date.now() - Date.parse(recordedAtIso));
    if (ageMs <= 30_000) return 'LIVE';
    if (ageMs <= 120_000) return 'SIGNAL_DELAYED';
    return 'OFFLINE_DARK';
  }

  public filterLiveVehiclesForViewer(
    user: AuthenticatedUser | null,
    filters?: { regionCode?: string; routeId?: string },
  ): LiveVehicleState[] {
    const activeSosVehicles = this.getEffectiveActiveSosVehicleIds();
    const isEmergencyAuthorized =
      user !== null &&
      (user.role === 'StateAuthority' ||
        user.role === 'ControlCenterOperator' ||
        user.role === 'ConcessionaireAdmin' ||
        user.role === 'FleetSupervisor');

    const result: LiveVehicleState[] = [];
    for (const rawState of this.liveVehicles.values()) {
      if (filters?.regionCode && rawState.regionCode !== filters.regionCode) continue;
      if (filters?.routeId && rawState.routeId !== filters.routeId) continue;

      // Regla crítica SOS: nunca publicar ubicación exacta de unidad en emergencia a público/terceros
      const inActiveSos = activeSosVehicles.has(rawState.vehicleId);
      if (inActiveSos) {
        if (!isEmergencyAuthorized) continue;
        if (
          (user?.role === 'ConcessionaireAdmin' || user?.role === 'FleetSupervisor') &&
          user.organizationId !== rawState.organizationId
        ) {
          continue;
        }
      }

      // Aislamiento multiempresa y jurisdiccional
      if (user) {
        if (
          (user.role === 'ConcessionaireAdmin' || user.role === 'FleetSupervisor') &&
          user.organizationId !== rawState.organizationId
        ) {
          continue;
        }
        if (
          user.role === 'MunicipalAuthority' &&
          !isWithinHierarchy(user.hierarchyPrefix, rawState.hierarchyPath)
        ) {
          continue;
        }
      }

      const signalFreshness = this.computeFreshness(rawState.recordedAt);
      const isPublicOrMunicipal =
        !user || user.role === 'Citizen' || user.role === 'MunicipalAuthority';

      result.push({
        ...rawState,
        signalFreshness,
        // Privacidad: gobierno municipal y público general no reciben identidad laboral privada del operador
        operatorName: isPublicOrMunicipal ? undefined : rawState.operatorName,
        licensePlate: !user || user.role === 'Citizen' ? undefined : rawState.licensePlate,
      });
    }
    return result;
  }

  private matchesChannel(channels: Set<string>, vehicle: LiveVehicleState): boolean {
    if (channels.has('all')) return true;
    if (channels.has(`region:${vehicle.regionCode}`)) return true;
    if (channels.has(`route:${vehicle.routeId}`) || channels.has(`route:${vehicle.routeCode}`)) {
      return true;
    }
    if (channels.has(`org:${vehicle.organizationId}`)) return true;
    return false;
  }

  private sendSnapshotToClient(session: WsClientSession): void {
    const vehicles = this.filterLiveVehiclesForViewer(session.user).filter((v) =>
      this.matchesChannel(session.channels, v),
    );
    const allIncRows = this.db.sqlite
      .prepare("SELECT payload_json FROM incidents WHERE status != 'RESOLVED' ORDER BY created_at DESC LIMIT 40")
      .all() as Array<{ payload_json: string }>;
    const activeIncidents = allIncRows
      .map((r) => JSON.parse(r.payload_json) as Incident)
      .filter((inc) => {
        if (!session.user || session.user.role === 'Citizen') {
          return inc.visibilityScope === 'PUBLIC_SERVICE';
        }
        if (
          session.user.role === 'ConcessionaireAdmin' ||
          session.user.role === 'FleetSupervisor'
        ) {
          return (
            inc.visibilityScope === 'PUBLIC_SERVICE' ||
            inc.organizationId === session.user.organizationId
          );
        }
        return true;
      });

    this.sendWs(session.ws, {
      type: 'FLEET_SNAPSHOT',
      vehicles,
      activeIncidents,
      serverTime: new Date().toISOString(),
    });
  }

  private flushCoalescedVehicleBroadcasts(): void {
    if (this.dirtyVehicleIds.size === 0 || this.clients.size === 0) {
      this.dirtyVehicleIds.clear();
      return;
    }
    const changedIds = Array.from(this.dirtyVehicleIds);
    this.dirtyVehicleIds.clear();
    const activeSosVehicles = this.getEffectiveActiveSosVehicleIds();
    const serverTime = new Date().toISOString();

    for (const vehicleId of changedIds) {
      const raw = this.liveVehicles.get(vehicleId);
      if (!raw) continue;
      const freshness = this.computeFreshness(raw.recordedAt);
      const inSos = activeSosVehicles.has(vehicleId);

      for (const session of this.clients) {
        if (!this.matchesChannel(session.channels, raw)) continue;
        const u = session.user;
        if (inSos) {
          if (!u) continue;
          const canSeeSos =
            u.role === 'StateAuthority' ||
            u.role === 'ControlCenterOperator' ||
            ((u.role === 'ConcessionaireAdmin' || u.role === 'FleetSupervisor') &&
              u.organizationId === raw.organizationId);
          if (!canSeeSos) continue;
        }
        if (
          u &&
          (u.role === 'ConcessionaireAdmin' || u.role === 'FleetSupervisor') &&
          u.organizationId !== raw.organizationId
        ) {
          continue;
        }
        if (
          u &&
          u.role === 'MunicipalAuthority' &&
          !isWithinHierarchy(u.hierarchyPrefix, raw.hierarchyPath)
        ) {
          continue;
        }

        const hidePrivate = !u || u.role === 'Citizen' || u.role === 'MunicipalAuthority';
        this.sendWs(session.ws, {
          type: 'VEHICLE_POSITION_UPDATED',
          vehicle: {
            ...raw,
            signalFreshness: freshness,
            operatorName: hidePrivate ? undefined : raw.operatorName,
            licensePlate: !u || u.role === 'Citizen' ? undefined : raw.licensePlate,
          },
          serverTime,
        });
      }
    }
  }

  private broadcastLocalClients(
    event: WsServerEvent,
    targetOrgId?: string | null,
    publicAllowed = true,
  ): void {
    for (const session of this.clients) {
      const u = session.user;
      if (!publicAllowed && (!u || u.role === 'Citizen')) continue;
      if (
        targetOrgId &&
        u &&
        (u.role === 'ConcessionaireAdmin' || u.role === 'FleetSupervisor') &&
        u.organizationId !== targetOrgId
      ) {
        continue;
      }
      this.sendWs(session.ws, event);
    }
  }

  public broadcastEvent(event: WsServerEvent, targetOrgId?: string | null, publicAllowed = true): void {
    this.broadcastLocalClients(event, targetOrgId, publicAllowed);
    this.pubSub?.publish({
      kind: 'WS_SERVER_EVENT',
      event,
      targetOrgId: targetOrgId ?? null,
      publicAllowed,
    });
  }

  public removeLiveVehicleOnShiftEnd(shiftId: string, vehicleId: string): void {
    this.liveVehicles.delete(vehicleId);
    this.offRouteStreak.delete(vehicleId);
    this.stationarySinceMs.delete(vehicleId);
    this.broadcastEvent(
      {
        type: 'SHIFT_ENDED',
        shiftId,
        vehicleId,
        serverTime: new Date().toISOString(),
      },
      null,
      true,
    );
  }

  /**
   * Decodifica el protocolo compacto de tuplas enteras (ahorro ~72% de ancho de banda móvil)
   * hacia el contrato estándar TelemetryBatchRequest.
   */
  public expandCompactBatch(compact: CompactTelemetryBatch): TelemetryBatchRequest {
    const points: TelemetryPointInput[] = compact.p.map((tuple) => {
      const [seq, tsOffsetSec, latE6, lonE6, speedDeci, heading, accM, battPct, flags] = tuple;
      const isCharging = (flags & 1) !== 0;
      const wasBufferedOffline = (flags & 2) !== 0;
      const isMockLocation = (flags & 4) !== 0;
      const isControlledTest = (flags & 8) !== 0;
      const epochMs = (compact.t0 + tsOffsetSec) * 1000;

      return {
        clientSeq: seq,
        pointId: `${compact.s}-${seq}`,
        deviceTimestamp: new Date(epochMs).toISOString(),
        latitude: latE6 / 1_000_000,
        longitude: lonE6 / 1_000_000,
        accuracyM: accM,
        speedKmh: speedDeci / 10,
        headingDeg: heading % 360,
        batteryLevel: Math.max(0, Math.min(1, battPct / 100)),
        isCharging,
        isMockLocation,
        motionState: speedDeci < 25 ? 'STATIONARY_DWELL' : 'CRUISE',
        wasBufferedOffline,
        sourceMode: isControlledTest ? 'CONTROLLED_ROUTE_TEST' : 'HARDWARE_GNSS',
      };
    });

    const verboseApproxBytes = points.length * 295;
    const compactApproxBytes = JSON.stringify(compact).length;
    this.compactBytesSavedTotal += Math.max(0, verboseApproxBytes - compactApproxBytes);

    return {
      idempotencyKey: compact.k,
      shiftId: compact.s,
      vehicleId: compact.v,
      device: {
        deviceId: compact.d,
        platform: 'ANDROID',
        appVersion: '1.0.0',
        queueDepthRemaining: compact.q,
      },
      points,
    };
  }

  public ingestBatch(
    batch: TelemetryBatchRequest,
    actor: AuthenticatedUser | null,
  ): TelemetryBatchResponse {
    const tStart = performance.now();

    // 1. Idempotencia O(1) en memoria + respaldo SQLite
    const cached = this.idempotencyCache.get(batch.idempotencyKey);
    if (cached) {
      return {
        ...cached,
        status: 'DUPLICATE_BATCH_ACKED',
        serverTimestamp: new Date().toISOString(),
      };
    }
    const dbIdem = this.db.sqlite
      .prepare('SELECT response_json FROM telemetry_idempotency WHERE idempotency_key = ?')
      .get(batch.idempotencyKey) as { response_json: string } | undefined;
    if (dbIdem) {
      const parsed = JSON.parse(dbIdem.response_json) as TelemetryBatchResponse;
      return {
        ...parsed,
        status: 'DUPLICATE_BATCH_ACKED',
        serverTimestamp: new Date().toISOString(),
      };
    }

    // 2. Verificar turno activo y aislamiento multiempresa
    const shiftRow = this.db.sqlite
      .prepare('SELECT payload_json FROM shifts WHERE id = ?')
      .get(batch.shiftId) as { payload_json: string } | undefined;
    if (!shiftRow) {
      throw new ApiProblemError({
        status: 404,
        code: 'SHIFT_NOT_FOUND',
        title: 'Jornada no encontrada',
        detail: `No existe el turno ${batch.shiftId}.`,
      });
    }
    const shift = JSON.parse(shiftRow.payload_json) as Shift;
    if (shift.status !== 'ACTIVE') {
      throw new ApiProblemError({
        status: 409,
        code: 'SHIFT_CLOSED',
        title: 'Jornada cerrada — rastreo bloqueado por privacidad laboral',
        detail: 'No se aceptan coordenadas GPS de un conductor fuera de servicio activo.',
      });
    }
    if (
      actor &&
      actor.organizationId &&
      actor.role !== 'StateAuthority' &&
      actor.organizationId !== shift.organizationId
    ) {
      throw new ApiProblemError({
        status: 403,
        code: 'CROSS_TENANT_TELEMETRY_FORBIDDEN',
        title: 'Violación de aislamiento multiempresa',
        detail: 'El turno pertenece a otra organización concesionaria.',
      });
    }

    const vehRow = this.db.sqlite
      .prepare('SELECT payload_json FROM vehicles WHERE id = ?')
      .get(shift.vehicleId) as { payload_json: string } | undefined;
    const routeRow = this.db.sqlite
      .prepare('SELECT payload_json FROM routes WHERE id = ?')
      .get(shift.routeId) as { payload_json: string } | undefined;

    if (!vehRow || !routeRow) {
      throw new ApiProblemError({
        status: 422,
        code: 'INVALID_SHIFT_REFERENCES',
        title: 'Referencias de unidad o ruta no válidas',
        detail: 'No fue posible resolver la unidad o la ruta asignada al turno.',
      });
    }

    const vehicle = JSON.parse(vehRow.payload_json) as Vehicle;
    const route = JSON.parse(routeRow.payload_json) as TransitRoute;
    const variant =
      route.variants.find((v) => v.id === shift.routeVariantId) ?? route.variants[0]!;

    const rejectedPoints: RejectedTelemetryPoint[] = [];
    let acceptedCount = 0;
    let quarantinedCount = 0;
    let highestAckedClientSeq = -1;
    let latestLiveGuidance: TelemetryBatchResponse['liveGuidance'];

    const sortedPoints = [...batch.points].sort((a, b) => a.clientSeq - b.clientSeq);
    let prevValidState = this.liveVehicles.get(vehicle.id);

    for (const pt of sortedPoints) {
      const ptEpochMs = Date.parse(pt.deviceTimestamp);
      const validTsMs = Number.isFinite(ptEpochMs) ? ptEpochMs : Date.now();

      const kin = validateKinematics({
        prev: prevValidState
          ? {
              latitude: prevValidState.latitude,
              longitude: prevValidState.longitude,
              timestampMs: Date.parse(prevValidState.recordedAt),
              speedKmh: prevValidState.speedKmh,
            }
          : undefined,
        curr: {
          latitude: pt.latitude,
          longitude: pt.longitude,
          timestampMs: validTsMs,
          speedKmh: pt.speedKmh,
          accuracyM: pt.accuracyM,
          isMockLocation: pt.isMockLocation,
          imuMotionEnergy: pt.imuMotionEnergy,
        },
      });

      highestAckedClientSeq = Math.max(highestAckedClientSeq, pt.clientSeq);

      if (!kin.valid) {
        if (kin.quarantine) {
          quarantinedCount++;
          this.db.sqlite
            .prepare(
              'INSERT INTO telemetry_quarantine (id, shift_id, vehicle_id, reason_code, detail, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            )
            .run(
              `q-${randomUUID()}`,
              shift.id,
              vehicle.id,
              kin.reasonCode ?? 'MOCK_LOCATION_QUARANTINED',
              kin.detail ?? 'Anomalía cinemática',
              JSON.stringify(pt),
              new Date().toISOString(),
            );

          this.emitOperationalAnomalyIncident({
            route,
            vehicle,
            shift,
            incidentType:
              kin.reasonCode === 'MOCK_LOCATION_QUARANTINED'
                ? 'MOCK_GPS_DETECTED'
                : 'KINEMATIC_ANOMALY',
            severity: 'CRITICAL',
            title:
              kin.reasonCode === 'MOCK_LOCATION_QUARANTINED'
                ? `Ubicación simulada detectada en unidad ${vehicle.economicNumber}`
                : `Salto cinemático imposible en unidad ${vehicle.economicNumber}`,
            description: kin.detail ?? 'Punto aislado en cuarentena forense.',
            lat: pt.latitude,
            lon: pt.longitude,
          });
        }

        rejectedPoints.push({
          clientSeq: pt.clientSeq,
          reasonCode: kin.reasonCode ?? 'EXCESSIVE_INACCURACY',
          detail: kin.detail ?? 'Muestra descartada por validación.',
          dropFromClientQueue: true,
        });
        continue;
      }

      acceptedCount++;
      const snap = snapPointToPolyline(pt.latitude, pt.longitude, variant.coordinates);
      const isOffRouteNow =
        pt.accuracyM <= 40 && snap.perpendicularDistanceM > route.corridorBufferM;

      const prevStreak = this.offRouteStreak.get(vehicle.id) ?? 0;
      const newStreak = isOffRouteNow ? prevStreak + 1 : 0;
      this.offRouteStreak.set(vehicle.id, newStreak);

      if (newStreak === 3) {
        this.emitOperationalAnomalyIncident({
          route,
          vehicle,
          shift,
          incidentType: 'OFF_ROUTE',
          severity: 'WARNING',
          title: `Desvío de derrotero (${Math.round(snap.perpendicularDistanceM)} m) — ${vehicle.economicNumber}`,
          description: `La unidad ${vehicle.economicNumber} en línea ${route.code} acumula 3 muestras fuera del corredor autorizado (${route.corridorBufferM} m).`,
          lat: pt.latitude,
          lon: pt.longitude,
        });
      }

      // Detección de detención anormal fuera de terminal
      if (pt.speedKmh < 2.0 && snap.progressRatio > 0.05 && snap.progressRatio < 0.95) {
        const since = this.stationarySinceMs.get(vehicle.id) ?? validTsMs;
        this.stationarySinceMs.set(vehicle.id, since);
      } else {
        this.stationarySinceMs.delete(vehicle.id);
      }

      const isBackfill = Date.now() - validTsMs > 45_000 || pt.wasBufferedOffline;

      // Encolar escritura histórica en micro-lote
      this.writeQueue.push({
        id: pt.pointId || `tp-${randomUUID()}`,
        shiftId: shift.id,
        vehicleId: vehicle.id,
        organizationId: shift.organizationId,
        routeId: route.id,
        latitude: pt.latitude,
        longitude: pt.longitude,
        snappedLat: snap.snappedLat,
        snappedLon: snap.snappedLon,
        speedKmh: pt.speedKmh,
        headingDeg: pt.headingDeg,
        offRouteM: snap.perpendicularDistanceM,
        isOffRoute: newStreak >= 2 || isOffRouteNow ? 1 : 0,
        isBackfill: isBackfill ? 1 : 0,
        sourceMode: pt.sourceMode,
        recordedAt: new Date(validTsMs).toISOString(),
      });

      // Solo actualizar estado caliente vivo si la coordenada es más reciente que la última conocida
      const currentPrevMs = prevValidState ? Date.parse(prevValidState.recordedAt) : 0;
      if (validTsMs >= currentPrevMs) {
        const prevEtaMap = this.previousEtas.get(vehicle.id);
        const upcomingStops = computeUpcomingStopEtas({
          vehicleDistanceAlongRouteM: snap.distanceAlongRouteM,
          observedSpeedKmh: pt.speedKmh,
          historicalCorridorSpeedKmh: route.mode === 'RUTA_INTERMUNICIPAL' ? 46 : 24,
          stops: variant.stops,
          nowMs: Date.now(),
          previousEtasByStopId: prevEtaMap,
        });

        const nextEtaCache = new Map<string, { etaSeconds: number; emittedAtMs: number }>();
        for (const s of upcomingStops) {
          nextEtaCache.set(s.stopId, { etaSeconds: s.etaSeconds, emittedAtMs: Date.now() });
        }
        this.previousEtas.set(vehicle.id, nextEtaCache);

        const nextStop = upcomingStops[0] ?? null;
        const liveState: LiveVehicleState = {
          vehicleId: vehicle.id,
          economicNumber: vehicle.economicNumber,
          licensePlate: vehicle.licensePlate,
          vehicleType: vehicle.vehicleType,
          isAccessible: vehicle.isAccessible,
          organizationId: vehicle.organizationId,
          organizationName: vehicle.organizationName,
          jurisdictionId: vehicle.jurisdictionId,
          hierarchyPath: vehicle.hierarchyPath,
          regionCode: route.regionCode,
          shiftId: shift.id,
          operatorName: shift.operatorName,
          routeId: route.id,
          routeCode: route.code,
          routeShortName: route.shortName,
          routeColorHex: route.colorHex,
          routeTextColorHex: route.textColorHex,
          routeVariantId: variant.id,
          directionId: variant.directionId,
          headsign: variant.headsign,
          mode: route.mode,
          latitude: pt.latitude,
          longitude: pt.longitude,
          snappedLatitude: snap.snappedLat,
          snappedLongitude: snap.snappedLon,
          speedKmh: Math.round(pt.speedKmh * 10) / 10,
          headingDeg: Math.round((pt.headingDeg || snap.segmentBearingDeg) * 10) / 10,
          accuracyM: pt.accuracyM,
          distanceAlongRouteM: snap.distanceAlongRouteM,
          routeProgressRatio: snap.progressRatio,
          offRouteDistanceM: snap.perpendicularDistanceM,
          isOffRoute: isOffRouteNow,
          geohash6: encodeGeohash(pt.latitude, pt.longitude, 6),
          batteryLevel: pt.batteryLevel,
          nextStopId: nextStop?.stopId ?? null,
          nextStopName: nextStop?.stopName ?? null,
          etaNextStopSeconds: nextStop?.etaSeconds ?? null,
          occupancyLevel: 'MODERATE',
          signalFreshness: 'LIVE',
          sourceMode: pt.sourceMode,
          recordedAt: new Date(validTsMs).toISOString(),
          updatedAt: new Date().toISOString(),
          upcomingStops,
        };

        const inSosNow = this.getEffectiveActiveSosVehicleIds().has(vehicle.id);
        this.liveVehicles.set(vehicle.id, liveState);
        prevValidState = liveState;
        this.dirtyVehicleIds.add(vehicle.id);
        this.pubSub?.publish({
          kind: 'VEHICLE_STATE_SYNC',
          vehicle: liveState,
          inActiveSos: inSosNow,
        });
        for (const listener of this.liveVehicleUpdateListeners) {
          try {
            listener(liveState, inSosNow);
          } catch {
            // Aísla observadores externos sin afectar latencia de ingesta GPS
          }
        }

        latestLiveGuidance = {
          isOnCorridor: !isOffRouteNow,
          offRouteDistanceM: snap.perpendicularDistanceM,
          routeProgressRatio: snap.progressRatio,
          nextStopId: nextStop?.stopId ?? null,
          nextStopName: nextStop?.stopName ?? null,
          distanceToNextStopM: nextStop?.remainingDistanceM ?? null,
          etaNextStopSeconds: nextStop?.etaSeconds ?? null,
        };
      }
    }

    if (acceptedCount > 0) {
      const updatedPoints = shift.pointsIngested + acceptedCount;
      const updatedShift: Shift = { ...shift, pointsIngested: updatedPoints };
      this.db.sqlite
        .prepare('UPDATE shifts SET points_ingested = ?, payload_json = ? WHERE id = ?')
        .run(updatedPoints, JSON.stringify(updatedShift), shift.id);
    }

    if (this.writeQueue.length >= 450) {
      this.flushPendingWritesSync();
    }

    this.ingestedPointsTotal += acceptedCount;
    this.batchesProcessedTotal += 1;

    const response: TelemetryBatchResponse = {
      idempotencyKey: batch.idempotencyKey,
      status: rejectedPoints.length > 0 ? 'PARTIAL_ACCEPT' : 'ACCEPTED',
      serverTimestamp: new Date().toISOString(),
      summary: {
        receivedCount: batch.points.length,
        acceptedCount,
        quarantinedCount,
        rejectedCount: rejectedPoints.length - quarantinedCount,
        highestAckedClientSeq,
      },
      rejectedPoints,
      liveGuidance: latestLiveGuidance,
    };

    if (this.idempotencyCache.size > 8000) {
      const firstKey = this.idempotencyCache.keys().next().value;
      if (firstKey) this.idempotencyCache.delete(firstKey);
    }
    this.idempotencyCache.set(batch.idempotencyKey, response);
    this.db.sqlite
      .prepare(
        'INSERT OR REPLACE INTO telemetry_idempotency (idempotency_key, response_json, created_at_ms) VALUES (?, ?, ?)',
      )
      .run(batch.idempotencyKey, JSON.stringify(response), Date.now());

    const elapsed = performance.now() - tStart;
    this.avgIngestLatencyMs = Number((0.85 * this.avgIngestLatencyMs + 0.15 * elapsed).toFixed(3));

    return response;
  }

  private emitOperationalAnomalyIncident(params: {
    route: TransitRoute;
    vehicle: Vehicle;
    shift: Shift;
    incidentType: Incident['incidentType'];
    severity: Incident['severity'];
    title: string;
    description: string;
    lat: number;
    lon: number;
  }): void {
    const inc: Incident = {
      id: `inc-${randomUUID().slice(0, 12)}`,
      jurisdictionId: params.route.jurisdictionId,
      organizationId: params.vehicle.organizationId,
      organizationName: params.vehicle.organizationName,
      routeId: params.route.id,
      routeCode: params.route.code,
      shiftId: params.shift.id,
      vehicleId: params.vehicle.id,
      economicNumber: params.vehicle.economicNumber,
      incidentType: params.incidentType,
      severity: params.severity,
      visibilityScope: 'OPERATIONAL_ONLY',
      title: params.title,
      description: params.description,
      latitude: params.lat,
      longitude: params.lon,
      status: 'OPEN',
      reportedByRole: 'SYSTEM_WATCHDOG',
      createdAt: new Date().toISOString(),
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

    this.broadcastEvent(
      { type: 'INCIDENT_UPSERTED', incident: inc, serverTime: new Date().toISOString() },
      inc.organizationId,
      false,
    );
  }

  public flushPendingWritesSync(): void {
    if (this.writeQueue.length === 0) return;
    const batch = this.writeQueue;
    this.writeQueue = [];
    const t0 = performance.now();

    const stmt = this.db.sqlite.prepare(`
      INSERT OR IGNORE INTO telemetry_positions
      (id, shift_id, vehicle_id, organization_id, route_id, latitude, longitude, snapped_lat, snapped_lon, speed_kmh, heading_deg, off_route_m, is_off_route, is_backfill, source_mode, recorded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    this.db.sqlite.exec('BEGIN IMMEDIATE');
    try {
      for (const r of batch) {
        stmt.run(
          r.id,
          r.shiftId,
          r.vehicleId,
          r.organizationId,
          r.routeId,
          r.latitude,
          r.longitude,
          r.snappedLat,
          r.snappedLon,
          r.speedKmh,
          r.headingDeg,
          r.offRouteM,
          r.isOffRoute,
          r.isBackfill,
          r.sourceMode,
          r.recordedAt,
        );
      }
      this.db.sqlite.exec('COMMIT');
    } catch {
      this.db.sqlite.exec('ROLLBACK');
    }
    this.lastFlushDurationMs = Number((performance.now() - t0).toFixed(2));
  }

  /**
   * Inicia recorridos de referencia etiquetados explícitamente como CONTROLLED_ROUTE_TEST
   * en las unidades secundarias para mantener tráfico multi-región verificable en tiempo real,
   * dejando libres las unidades principales de los 5 operadores de cabina.
   */
  public startReferenceCorridorTicker(): void {
    const TICK_INTERVAL_MS = 1300;
    const referenceAssignments: Array<{
      vehicleId: string;
      routeId: string;
      directionId: 0 | 1;
      initialRatio: number;
      speedKmh: number;
    }> = [
      // Mexibuses Articulados (ZMVM Norte, Norponiente y Oriente)
      { vehicleId: 'veh-mxb-204', routeId: 'route-mxb-l2', directionId: 0, initialRatio: 0.18, speedKmh: 38 },
      { vehicleId: 'veh-mxb-312', routeId: 'route-mxb-l3', directionId: 0, initialRatio: 0.42, speedKmh: 35 },
      { vehicleId: 'veh-mxb-408', routeId: 'route-mxb-l4', directionId: 1, initialRatio: 0.31, speedKmh: 37 },
      // Camiones Urbanos, Eléctricos e Intermunicipales (Toluca, Oriente, Norte y Sur Edomex)
      { vehicleId: 'veh-ori-405', routeId: 'route-tex-12', directionId: 0, initialRatio: 0.27, speedKmh: 36 },
      { vehicleId: 'veh-tol-259', routeId: 'route-ins-c1', directionId: 0, initialRatio: 0.35, speedKmh: 34 },
      { vehicleId: 'veh-ptb-007', routeId: 'route-ptb-u1', directionId: 0, initialRatio: 0.52, speedKmh: 30 },
      { vehicleId: 'veh-reg-915', routeId: 'route-vbr-s1', directionId: 0, initialRatio: 0.48, speedKmh: 54 },
      { vehicleId: 'veh-reg-922', routeId: 'route-tej-s2', directionId: 1, initialRatio: 0.36, speedKmh: 52 },
      // Microbuses Concesionados (Nezahualcóyotl, Naucalpan, Huixquilucan y Toluca-Metepec)
      { vehicleId: 'veh-mic-301', routeId: 'route-mic-n2', directionId: 0, initialRatio: 0.24, speedKmh: 28 },
      { vehicleId: 'veh-mic-514', routeId: 'route-mic-p4', directionId: 0, initialRatio: 0.41, speedKmh: 27 },
      { vehicleId: 'veh-mic-608', routeId: 'route-hui-07', directionId: 1, initialRatio: 0.55, speedKmh: 29 },
      { vehicleId: 'veh-mic-211', routeId: 'route-tol-01', directionId: 1, initialRatio: 0.62, speedKmh: 31 },
      // Combis / Vans Concesionadas (Ecatepec, Chalco-La Paz, Atizapán y Valle de Toluca)
      { vehicleId: 'veh-cmb-108', routeId: 'route-cmb-e1', directionId: 0, initialRatio: 0.29, speedKmh: 32 },
      { vehicleId: 'veh-cmb-419', routeId: 'route-nez-09', directionId: 1, initialRatio: 0.47, speedKmh: 30 },
      { vehicleId: 'veh-per-830', routeId: 'route-gbz-04', directionId: 0, initialRatio: 0.22, speedKmh: 31 },
      { vehicleId: 'veh-cmb-704', routeId: 'route-cmb-t3', directionId: 0, initialRatio: 0.38, speedKmh: 29 },
    ];

    const routes = this.db.getAllRoutes();
    let seqCounter = 1;

    for (const item of referenceAssignments) {
      const vehRow = this.db.sqlite
        .prepare('SELECT payload_json FROM vehicles WHERE id = ?')
        .get(item.vehicleId) as { payload_json: string } | undefined;
      const route = routes.find((r) => r.id === item.routeId);
      if (!vehRow || !route) continue;
      const veh = JSON.parse(vehRow.payload_json) as Vehicle;
      const variant =
        route.variants.find((v) => v.directionId === item.directionId) ?? route.variants[0]!;

      const existingActive = this.db.sqlite
        .prepare("SELECT id FROM shifts WHERE vehicle_id = ? AND status = 'ACTIVE'")
        .get(veh.id) as { id: string } | undefined;

      const shiftId = existingActive?.id ?? `shf-ref-${veh.id}`;
      if (!existingActive) {
        const shiftObj: Shift = {
          id: shiftId,
          organizationId: veh.organizationId,
          hierarchyPath: veh.hierarchyPath,
          vehicleId: veh.id,
          economicNumber: veh.economicNumber,
          licensePlate: veh.licensePlate,
          operatorId: 'op-ref-auto',
          operatorName: 'Recorrido Controlado de Referencia',
          routeId: route.id,
          routeCode: route.code,
          routeShortName: route.shortName,
          routeColorHex: route.colorHex,
          routeVariantId: variant.id,
          headsign: variant.headsign,
          deviceId: `avl-ref-${veh.economicNumber.toLowerCase()}`,
          status: 'ACTIVE',
          startedAt: new Date().toISOString(),
          endedAt: null,
          pointsIngested: 0,
        };
        this.db.sqlite
          .prepare(
            'INSERT INTO shifts (id, organization_id, hierarchy_path, vehicle_id, operator_id, route_id, route_variant_id, status, started_at, ended_at, points_ingested, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)',
          )
          .run(
            shiftObj.id,
            shiftObj.organizationId,
            shiftObj.hierarchyPath,
            shiftObj.vehicleId,
            shiftObj.operatorId,
            shiftObj.routeId,
            shiftObj.routeVariantId,
            shiftObj.status,
            shiftObj.startedAt,
            null,
            JSON.stringify(shiftObj),
          );
      }
      this.tickerProgress.set(veh.id, { shiftId, ratio: item.initialRatio });
    }

    const tickOnce = () => {
      const currentRoutes = this.db.getAllRoutes();
      for (const item of referenceAssignments) {
        const state = this.tickerProgress.get(item.vehicleId);
        if (!state) continue;
        // Verificar que el turno de referencia siga activo (si un operador real tomó la unidad, cederla)
        const activeRow = this.db.sqlite
          .prepare("SELECT id FROM shifts WHERE id = ? AND status = 'ACTIVE'")
          .get(state.shiftId) as { id: string } | undefined;
        if (!activeRow) {
          this.tickerProgress.delete(item.vehicleId);
          continue;
        }
        const route = currentRoutes.find((r) => r.id === item.routeId);
        if (!route) continue;
        const variant =
          route.variants.find((v) => v.directionId === item.directionId) ?? route.variants[0]!;

        // Avance cinemático físico real: distancia recorrida en TICK_INTERVAL_MS sobre la longitud real de la calle
        const metersAdvanced = (item.speedKmh / 3.6) * (TICK_INTERVAL_MS / 1000);
        const stepRatio = metersAdvanced / Math.max(1200, variant.totalLengthM);
        const nextRatio = (state.ratio + stepRatio) % 0.985;
        state.ratio = nextRatio < 0.015 ? 0.02 : nextRatio;

        const pt = samplePointAlongPolyline(variant.coordinates, state.ratio);
        const seq = seqCounter++;
        try {
          this.ingestBatch(
            {
              idempotencyKey: `ref-tick-${item.vehicleId}-${Date.now()}-${seq}`,
              shiftId: state.shiftId,
              vehicleId: item.vehicleId,
              device: {
                deviceId: `avl-ref-${item.vehicleId}`,
                platform: 'AVL_GATEWAY',
                appVersion: '1.0.0',
                queueDepthRemaining: 0,
              },
              points: [
                {
                  clientSeq: seq,
                  pointId: `ref-pt-${item.vehicleId}-${Date.now()}-${seq}`,
                  deviceTimestamp: new Date().toISOString(),
                  latitude: pt.latitude,
                  longitude: pt.longitude,
                  accuracyM: 5,
                  speedKmh: item.speedKmh,
                  headingDeg: pt.headingDeg,
                  batteryLevel: 0.96,
                  isCharging: true,
                  isMockLocation: false,
                  motionState: 'CRUISE',
                  wasBufferedOffline: false,
                  sourceMode: 'CONTROLLED_ROUTE_TEST',
                },
              ],
            },
            null,
          );
        } catch {
          // Si el turno cerró entre lecturas, continúa limpiamente
        }
      }
      this.flushCoalescedVehicleBroadcasts();
    };

    tickOnce();
    this.tickerTimer = setInterval(tickOnce, TICK_INTERVAL_MS);
    this.tickerTimer.unref();
  }

  public shutdown(): void {
    if (this.unsubscribePubSub) {
      this.unsubscribePubSub();
      this.unsubscribePubSub = null;
    }
    if (this.tickerTimer) clearInterval(this.tickerTimer);
    if (this.flushTimer) clearInterval(this.flushTimer);
    if (this.broadcastTimer) clearInterval(this.broadcastTimer);
    this.flushPendingWritesSync();
    for (const c of this.clients) {
      try {
        c.ws.close();
      } catch {
        // ignore
      }
    }
    this.wss.close();
  }
}
