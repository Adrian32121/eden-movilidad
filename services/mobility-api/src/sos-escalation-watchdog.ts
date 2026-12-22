import type { SosEmergencyRecord } from '@eden/contracts';
import type { EdenDatabase } from './db.ts';
import type { TelemetryAndRealtimeEngine } from './telemetry-hub.ts';

export interface SosEscalationWatchdogOptions {
  escalationThresholdMs?: number;
  pollIntervalMs?: number;
  autoStartTimer?: boolean;
}

/**
 * Watchdog automático de escalamiento de emergencias SOS (Fase 7C):
 * Toda alerta SOS que permanezca en estado abierto (`PRIORITY_OPEN`) durante >= 60 segundos
 * sin acuse humano (`acknowledgedAt === null`) escala automáticamente a `ESCALATED`,
 * sella el evento en la cadena criptográfica inmutable SHA-256 y lo difunde por
 * Redis Pub/Sub y WebSocket exclusivamente a roles de monitoreo y autoridad (jamás público).
 */
export class SosEscalationWatchdog {
  private readonly db: EdenDatabase;
  private readonly engine: TelemetryAndRealtimeEngine;
  public readonly escalationThresholdMs: number;
  private readonly pollIntervalMs: number;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    db: EdenDatabase,
    engine: TelemetryAndRealtimeEngine,
    opts: SosEscalationWatchdogOptions = {},
  ) {
    this.db = db;
    this.engine = engine;
    const envThreshold = Number(process.env.EDEN_SOS_ESCALATION_MS || '');
    this.escalationThresholdMs =
      opts.escalationThresholdMs ??
      (Number.isFinite(envThreshold) && envThreshold >= 50 ? envThreshold : 60_000);
    this.pollIntervalMs = opts.pollIntervalMs ?? Math.min(5_000, Math.max(250, Math.floor(this.escalationThresholdMs / 4)));

    if (opts.autoStartTimer ?? true) {
      this.start();
    }
  }

  public get isRunning(): boolean {
    return this.timer !== null;
  }

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.evaluatePendingEscalations();
    }, this.pollIntervalMs);
    this.timer.unref();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Evalúa de forma determinista todas las alertas SOS abiertas sin acuse y escala las que cumplan el umbral.
   */
  public evaluatePendingEscalations(nowMs = Date.now()): SosEmergencyRecord[] {
    const openRows = this.db.sqlite
      .prepare("SELECT payload_json FROM sos_alerts WHERE status = 'PRIORITY_OPEN'")
      .all() as Array<{ payload_json: string }>;

    if (openRows.length === 0) return [];

    const escalatedRecords: SosEmergencyRecord[] = [];
    const nowIso = new Date(nowMs).toISOString();

    for (const row of openRows) {
      const sos = JSON.parse(row.payload_json) as SosEmergencyRecord;
      if (sos.acknowledgedAt !== null) continue;

      const createdMs = Date.parse(sos.createdAt);
      if (!Number.isFinite(createdMs)) continue;

      const elapsedMs = nowMs - createdMs;
      if (elapsedMs < this.escalationThresholdMs) continue;

      const elapsedSeconds = Math.max(1, Math.round(elapsedMs / 1000));
      sos.status = 'ESCALATED';
      sos.escalationLevel = Math.max(2, sos.escalationLevel + 1);
      sos.timeline.push({
        at: nowIso,
        actor: 'SYSTEM_SOS_WATCHDOG',
        action: 'SOS_AUTO_ESCALATED_60S',
        note: `Escalamiento prioritario automático tras ${elapsedSeconds}s sin acuse humano en Centro de Monitoreo.`,
      });

      this.db.sqlite
        .prepare('UPDATE sos_alerts SET status = ?, payload_json = ? WHERE id = ?')
        .run(sos.status, JSON.stringify(sos), sos.id);

      this.db.appendAuditEvent({
        actorUserId: 'SYSTEM_SOS_WATCHDOG',
        actorRole: 'SECURITY_SYSTEM',
        organizationId: sos.organizationId,
        actionCode: 'SOS_AUTO_ESCALATED_60S',
        targetEntityType: 'SOS_ALERT',
        targetEntityId: sos.id,
        summary: {
          folio: sos.folio,
          vehicleId: sos.vehicleId,
          escalationLevel: sos.escalationLevel,
          elapsedSecondsWithoutAck: elapsedSeconds,
        },
      });

      // Sincroniza ocultamiento multi-réplica en Redis Pub/Sub
      this.engine.notifySosStateChanged(sos.vehicleId, true, sos);

      // Difunde evento WebSocket + Redis Pub/Sub ESTRICTAMENTE restringido (publicAllowed = false)
      this.engine.broadcastEvent(
        {
          type: 'SOS_ALERT_ESCALATED',
          sosId: sos.id,
          folio: sos.folio,
          vehicleId: sos.vehicleId,
          organizationId: sos.organizationId,
          escalationLevel: sos.escalationLevel,
          elapsedSecondsWithoutAck: elapsedSeconds,
          serverTime: nowIso,
        },
        sos.organizationId,
        false,
      );

      escalatedRecords.push(sos);
    }

    return escalatedRecords;
  }
}
