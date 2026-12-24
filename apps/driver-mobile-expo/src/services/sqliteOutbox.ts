import type { MobileTelemetrySample } from './compactTelemetry.ts';

export interface SqliteOutboxDriver {
  execSync(sql: string): void;
  runSync(sql: string, params?: unknown[]): void;
  getAllSync<T>(sql: string, params?: unknown[]): T[];
  getFirstSync<T>(sql: string, params?: unknown[]): T | null;
}

export interface QueuedMobileRecord {
  id: number;
  shiftId: string;
  vehicleId: string;
  sample: MobileTelemetrySample;
}

export interface PendingOfflineFareRecord {
  idempotencyKey: string;
  qrPayload: string;
  nonce: string;
  routeId: string;
  vehicleId: string;
  shiftId: string | null;
  fareMinorMxn: number;
  capturedAtIso: string;
}

/**
 * Cola persistente Store-and-Forward sobre SQLite en modo WAL (expo-sqlite compatible).
 * Garantiza cero pérdida de telemetría ni cobros QR durante tramos serranos sin cobertura celular.
 */
export class MobileSqliteWalOutbox {
  private readonly db: SqliteOutboxDriver;

  constructor(db: SqliteOutboxDriver) {
    this.db = db;
    this.migrate();
  }

  private migrate(): void {
    this.db.execSync(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;

      CREATE TABLE IF NOT EXISTS telemetry_outbox (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        shift_id TEXT NOT NULL,
        vehicle_id TEXT NOT NULL,
        client_seq INTEGER NOT NULL,
        payload_json TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS ix_outbox_shift_seq
        ON telemetry_outbox (shift_id, client_seq);

      CREATE TABLE IF NOT EXISTS consumed_offline_qr_nonces (
        nonce TEXT PRIMARY KEY,
        consumed_at_iso TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS offline_fare_outbox (
        idempotency_key TEXT PRIMARY KEY,
        nonce TEXT NOT NULL UNIQUE,
        payload_json TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_user_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at_ms INTEGER NOT NULL
      );
    `);
  }

  public enqueueTelemetry(
    shiftId: string,
    vehicleId: string,
    sample: MobileTelemetrySample,
  ): number {
    this.db.runSync(
      `INSERT INTO telemetry_outbox (shift_id, vehicle_id, client_seq, payload_json, created_at_ms)
       VALUES (?, ?, ?, ?, ?)`,
      [shiftId, vehicleId, sample.clientSeq, JSON.stringify(sample), Date.now()],
    );
    return this.getTelemetryDepth();
  }

  public peekTelemetryBatch(limit = 60): QueuedMobileRecord[] {
    const first = this.db.getFirstSync<{ shift_id: string }>(
      `SELECT shift_id FROM telemetry_outbox ORDER BY id ASC LIMIT 1`,
    );
    if (!first) return [];

    const rows = this.db.getAllSync<{
      id: number;
      shift_id: string;
      vehicle_id: string;
      payload_json: string;
    }>(
      `SELECT id, shift_id, vehicle_id, payload_json
       FROM telemetry_outbox
       WHERE shift_id = ?
       ORDER BY id ASC
       LIMIT ?`,
      [first.shift_id, limit],
    );

    return rows.map((r) => ({
      id: r.id,
      shiftId: r.shift_id,
      vehicleId: r.vehicle_id,
      sample: JSON.parse(r.payload_json) as MobileTelemetrySample,
    }));
  }

  public ackTelemetryIds(ids: readonly number[]): number {
    if (ids.length === 0) return this.getTelemetryDepth();
    const placeholders = ids.map(() => '?').join(', ');
    this.db.runSync(
      `DELETE FROM telemetry_outbox WHERE id IN (${placeholders})`,
      [...ids],
    );
    return this.getTelemetryDepth();
  }

  public getTelemetryDepth(): number {
    const row = this.db.getFirstSync<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM telemetry_outbox`,
    );
    return Number(row?.cnt ?? 0);
  }

  public isQrNonceConsumed(nonce: string): boolean {
    const found = this.db.getFirstSync<{ nonce: string }>(
      `SELECT nonce FROM consumed_offline_qr_nonces WHERE nonce = ?`,
      [nonce],
    );
    return Boolean(found);
  }

  public enqueueOfflineFare(record: PendingOfflineFareRecord): {
    accepted: boolean;
    reason?: string;
  } {
    if (record.fareMinorMxn > 2500) {
      return { accepted: false, reason: 'Importe excede el tope offline autorizado ($25.00 MXN).' };
    }
    if (this.isQrNonceConsumed(record.nonce)) {
      return { accepted: false, reason: 'Pase QR ya presentado previamente (antifraude offline).' };
    }

    this.db.runSync(
      `INSERT INTO consumed_offline_qr_nonces (nonce, consumed_at_iso) VALUES (?, ?)`,
      [record.nonce, record.capturedAtIso],
    );
    this.db.runSync(
      `INSERT INTO offline_fare_outbox (idempotency_key, nonce, payload_json, created_at_ms)
       VALUES (?, ?, ?, ?)`,
      [record.idempotencyKey, record.nonce, JSON.stringify(record), Date.now()],
    );
    return { accepted: true };
  }

  public listPendingOfflineFares(): PendingOfflineFareRecord[] {
    const rows = this.db.getAllSync<{ payload_json: string }>(
      `SELECT payload_json FROM offline_fare_outbox ORDER BY created_at_ms ASC`,
    );
    return rows.map((r) => JSON.parse(r.payload_json) as PendingOfflineFareRecord);
  }

  public ackOfflineFare(idempotencyKey: string): void {
    this.db.runSync(`DELETE FROM offline_fare_outbox WHERE idempotency_key = ?`, [
      idempotencyKey,
    ]);
  }

  public saveSettings<T>(settings: T): void {
    this.db.runSync(
      `INSERT INTO app_user_settings (key, value_json, updated_at_ms)
       VALUES ('__mobile_app_settings__', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at_ms = excluded.updated_at_ms`,
      [JSON.stringify(settings), Date.now()],
    );
  }

  public loadSettings<T>(): T | null {
    const row = this.db.getFirstSync<{ value_json: string }>(
      `SELECT value_json FROM app_user_settings WHERE key = '__mobile_app_settings__'`,
    );
    if (!row) return null;
    try {
      return JSON.parse(row.value_json) as T;
    } catch {
      return null;
    }
  }

  public savePrefValue(key: string, value: string): void {
    this.db.runSync(
      `INSERT INTO app_user_settings (key, value_json, updated_at_ms)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at_ms = excluded.updated_at_ms`,
      [key, JSON.stringify(value), Date.now()],
    );
  }

  public loadPrefValue(key: string): string | null {
    const row = this.db.getFirstSync<{ value_json: string }>(
      `SELECT value_json FROM app_user_settings WHERE key = ?`,
      [key],
    );
    if (!row) return null;
    try {
      const parsed = JSON.parse(row.value_json);
      return typeof parsed === 'string' ? parsed : null;
    } catch {
      return null;
    }
  }
}

export async function openExpoSqliteOutbox(): Promise<MobileSqliteWalOutbox> {
  const SQLite = await import('expo-sqlite');
  const nativeDb = SQLite.openDatabaseSync('eden-driver-cabin-wal.db');
  return new MobileSqliteWalOutbox({
    execSync: (sql) => nativeDb.execSync(sql),
    runSync: (sql, params = []) => {
      nativeDb.runSync(sql, ...(params as never[]));
    },
    getAllSync: <T>(sql: string, params: unknown[] = []) =>
      nativeDb.getAllSync<T>(sql, ...(params as never[])),
    getFirstSync: <T>(sql: string, params: unknown[] = []) =>
      nativeDb.getFirstSync<T>(sql, ...(params as never[])),
  });
}
