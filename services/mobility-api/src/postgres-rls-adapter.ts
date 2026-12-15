import pg, { type PoolConfig } from 'pg';
import type { AuthenticatedUser, ImmutableAuditEvent, UserRole, Vehicle } from '@eden/contracts';
import { sha256Hex } from './crypto-auth.ts';
import { ApiProblemError } from './errors.ts';

export interface PgQueryResult<TRow = Record<string, unknown>> {
  rows: TRow[];
  rowCount: number | null;
}

export interface PgClientLike {
  query<TRow = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<PgQueryResult<TRow>>;
  release(): void;
}

export interface PgPoolLike {
  connect(): Promise<PgClientLike>;
  query<TRow = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<PgQueryResult<TRow>>;
  end(): Promise<void>;
}

export interface RlsTenantActor {
  userId: string;
  role: UserRole;
  organizationId: string | null;
  hierarchyPrefix: string;
}

export interface PostgisTelemetryRowInput {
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
  isOffRoute: boolean;
  isBackfill: boolean;
  sourceMode: string;
  recordedAt: string;
}

export function sanitizeLtreePath(hierarchyPrefix: string): string {
  const normalized = hierarchyPrefix
    .trim()
    .toLowerCase()
    .replace(/-/g, '_')
    .replace(/[^a-z0-9_.]/g, '');
  if (!normalized || normalized.startsWith('.') || normalized.endsWith('.') || normalized.includes('..')) {
    throw new Error(`Prefijo jerárquico ltree inválido: ${hierarchyPrefix}`);
  }
  return normalized;
}

export function assertErpDomainAllowedForActor(actor: RlsTenantActor, domainLabel: string): void {
  if (actor.role === 'MunicipalAuthority' || actor.role === 'Citizen') {
    throw new ApiProblemError({
      status: 403,
      code: 'MUNICIPAL_ERP_BOUNDARY_FORBIDDEN',
      title: 'Frontera de privacidad empresarial bloqueada (Invariante 1)',
      detail: `El rol ${actor.role} tiene estrictamente prohibido consultar ${domainLabel}.`,
    });
  }
}

export class PostgresPostgisRlsAdapter {
  private readonly pool: PgPoolLike;
  public readonly connectionLabel: string;

  constructor(options?: { connectionString?: string; poolConfig?: PoolConfig; customPool?: PgPoolLike }) {
    if (options?.customPool) {
      this.pool = options.customPool;
      this.connectionLabel = 'custom-pg-pool';
      return;
    }

    const connectionString = options?.connectionString ?? process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL es obligatorio para inicializar PostgresPostgisRlsAdapter.');
    }

    const parsedUrl = new URL(connectionString);
    this.connectionLabel = `${parsedUrl.hostname}:${parsedUrl.port || '5432'}${parsedUrl.pathname}`;

    const { Pool } = pg;
    this.pool = new Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX || 20),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 10_000,
      application_name: 'eden-mobility-api',
      ...options?.poolConfig,
    });
  }

  public static fromEnvIfConfigured(): PostgresPostgisRlsAdapter | null {
    const driver = (process.env.STORAGE_DRIVER ?? 'sqlite').toLowerCase();
    if (driver !== 'postgres' && !process.env.DATABASE_URL) {
      return null;
    }
    if (!process.env.DATABASE_URL) {
      return null;
    }
    return new PostgresPostgisRlsAdapter({ connectionString: process.env.DATABASE_URL });
  }

  /**
   * Ejecuta una transacción con aislamiento RLS estricto usando set_config(..., true) (SET LOCAL),
   * garantizando que las variables de sesión multi-tenant jamás se filtren a otras conexiones del pool.
   */
  public async withTenantRlsTransaction<T>(
    actor: RlsTenantActor | AuthenticatedUser,
    fn: (client: PgClientLike) => Promise<T>,
  ): Promise<T> {
    const role = actor.role;
    const orgId = actor.organizationId ?? '';
    const ltreePrefix = sanitizeLtreePath(actor.hierarchyPrefix);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT
           set_config('app.current_role', $1, true),
           set_config('app.organization_id', $2, true),
           set_config('app.hierarchy_prefix', $3, true)`,
        [role, orgId, ltreePrefix],
      );

      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  public async checkPostgisAndRlsHealth(): Promise<{
    reachable: boolean;
    postgisVersion: string | null;
    currentDbUser: string | null;
    bypassRlsEnabled: boolean | null;
  }> {
    const res = await this.pool.query<{
      postgis_version: string;
      current_user: string;
      rolbypassrls: boolean;
    }>(
      `SELECT
         PostGIS_Version() AS postgis_version,
         current_user AS current_user,
         r.rolbypassrls AS rolbypassrls
       FROM pg_roles r
       WHERE r.rolname = current_user`,
    );
    const row = res.rows[0];
    return {
      reachable: Boolean(row),
      postgisVersion: row?.postgis_version ?? null,
      currentDbUser: row?.current_user ?? null,
      bypassRlsEnabled: row?.rolbypassrls ?? null,
    };
  }

  public async listScopedVehicles(actor: RlsTenantActor | AuthenticatedUser): Promise<Vehicle[]> {
    return this.withTenantRlsTransaction(actor, async (client) => {
      const res = await client.query<{
        id: string;
        organization_id: string;
        jurisdiction_id: string;
        hierarchy_path: string;
        economic_number: string;
        license_plate: string;
        vehicle_type: Vehicle['vehicleType'];
        passenger_capacity: number;
        is_accessible: boolean;
        has_c5_panic_kit: boolean;
        year_model: number;
        status: Vehicle['status'];
      }>(
        `SELECT
           id, organization_id, jurisdiction_id, hierarchy_path::text AS hierarchy_path,
           economic_number, license_plate, vehicle_type, passenger_capacity,
           is_accessible, has_c5_panic_kit, year_model, status
         FROM vehicles
         ORDER BY economic_number ASC`,
      );

      return res.rows.map((r) => ({
        id: r.id,
        organizationId: r.organization_id,
        organizationName: r.organization_id,
        jurisdictionId: r.jurisdiction_id,
        hierarchyPath: r.hierarchy_path,
        economicNumber: r.economic_number,
        licensePlate: r.license_plate,
        vehicleType: r.vehicle_type,
        passengerCapacity: r.passenger_capacity,
        isAccessible: r.is_accessible,
        hasC5PanicKit: r.has_c5_panic_kit,
        yearModel: r.year_model,
        status: r.status,
      }));
    });
  }

  public async listErpPrivateCollection<TPayload>(
    actor: RlsTenantActor,
    table: 'operators' | 'compliance_documents' | 'maintenance_orders',
  ): Promise<TPayload[]> {
    assertErpDomainAllowedForActor(actor, table);
    return this.withTenantRlsTransaction(actor, async (client) => {
      const res = await client.query<{ payload_json: TPayload }>(
        `SELECT payload_json FROM ${table} ORDER BY id ASC`,
      );
      return res.rows.map((r) => r.payload_json);
    });
  }

  /**
   * Ingesta espacial por lote en una sola sentencia UNNEST con geometrías GEOGRAPHY(Point, 4326)
   * aprovechando índices GiST y BRIN en PostgreSQL 17 + PostGIS 3.5.
   */
  public async insertTelemetryBatchPostgis(
    actor: RlsTenantActor | AuthenticatedUser,
    points: readonly PostgisTelemetryRowInput[],
  ): Promise<number> {
    if (points.length === 0) return 0;

    return this.withTenantRlsTransaction(actor, async (client) => {
      const ids = points.map((p) => p.id);
      const shiftIds = points.map((p) => p.shiftId);
      const vehicleIds = points.map((p) => p.vehicleId);
      const orgIds = points.map((p) => p.organizationId);
      const routeIds = points.map((p) => p.routeId);
      const rawLons = points.map((p) => p.longitude);
      const rawLats = points.map((p) => p.latitude);
      const snapLons = points.map((p) => p.snappedLon);
      const snapLats = points.map((p) => p.snappedLat);
      const speeds = points.map((p) => p.speedKmh);
      const headings = points.map((p) => p.headingDeg);
      const offRoutesM = points.map((p) => p.offRouteM);
      const isOffRoutes = points.map((p) => p.isOffRoute);
      const isBackfills = points.map((p) => p.isBackfill);
      const sourceModes = points.map((p) => p.sourceMode);
      const recordedAts = points.map((p) => p.recordedAt);

      const res = await client.query(
        `INSERT INTO telemetry_positions (
           id, shift_id, vehicle_id, organization_id, route_id,
           raw_position, snapped_position, speed_kmh, heading_deg,
           off_route_m, is_off_route, is_backfill, source_mode, recorded_at
         )
         SELECT
           u.id,
           u.shift_id,
           u.vehicle_id,
           u.organization_id,
           u.route_id,
           ST_SetSRID(ST_MakePoint(u.raw_lon, u.raw_lat), 4326)::geography,
           ST_SetSRID(ST_MakePoint(u.snap_lon, u.snap_lat), 4326)::geography,
           u.speed_kmh,
           u.heading_deg,
           u.off_route_m,
           u.is_off_route,
           u.is_backfill,
           u.source_mode,
           u.recorded_at::timestamptz
         FROM UNNEST(
           $1::text[], $2::text[], $3::text[], $4::text[], $5::text[],
           $6::float8[], $7::float8[], $8::float8[], $9::float8[],
           $10::real[], $11::real[], $12::real[],
           $13::bool[], $14::bool[], $15::text[], $16::text[]
         ) AS u(
           id, shift_id, vehicle_id, organization_id, route_id,
           raw_lon, raw_lat, snap_lon, snap_lat,
           speed_kmh, heading_deg, off_route_m,
           is_off_route, is_backfill, source_mode, recorded_at
         )
         ON CONFLICT (id) DO NOTHING`,
        [
          ids,
          shiftIds,
          vehicleIds,
          orgIds,
          routeIds,
          rawLons,
          rawLats,
          snapLons,
          snapLats,
          speeds,
          headings,
          offRoutesM,
          isOffRoutes,
          isBackfills,
          sourceModes,
          recordedAts,
        ],
      );

      return res.rowCount ?? points.length;
    });
  }

  /**
   * Búsqueda espacial indexada por GiST (ST_DWithin en metros geodésicos WGS84)
   * excluyendo automáticamente cualquier unidad con emergencia SOS activa (Invariante 2).
   */
  public async findNearbyTelemetryWithinMeters(
    actor: RlsTenantActor | AuthenticatedUser,
    params: { longitude: number; latitude: number; radiusMeters: number; limit?: number },
  ): Promise<
    Array<{
      vehicleId: string;
      routeId: string;
      distanceMeters: number;
      speedKmh: number;
      recordedAt: string;
    }>
  > {
    const limit = Math.min(Math.max(params.limit ?? 25, 1), 200);
    const excludeActiveSos =
      actor.role !== 'StateAuthority' && actor.role !== 'ControlCenterOperator';

    return this.withTenantRlsTransaction(actor, async (client) => {
      const res = await client.query<{
        vehicle_id: string;
        route_id: string;
        distance_m: number;
        speed_kmh: number;
        recorded_at: string;
      }>(
        `SELECT DISTINCT ON (tp.vehicle_id)
           tp.vehicle_id,
           tp.route_id,
           ROUND(
             ST_Distance(
               tp.snapped_position,
               ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
             )::numeric,
             1
           )::float8 AS distance_m,
           tp.speed_kmh,
           tp.recorded_at::text AS recorded_at
         FROM telemetry_positions tp
         WHERE ST_DWithin(
           tp.snapped_position,
           ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
           $3
         )
         AND (
           $4::boolean = FALSE
           OR NOT EXISTS (
             SELECT 1 FROM sos_alerts sa
             WHERE sa.vehicle_id = tp.vehicle_id AND sa.status <> 'RESOLVED'
           )
         )
         ORDER BY tp.vehicle_id, tp.recorded_at DESC
         LIMIT $5`,
        [params.longitude, params.latitude, params.radiusMeters, excludeActiveSos, limit],
      );

      return res.rows.map((r) => ({
        vehicleId: r.vehicle_id,
        routeId: r.route_id,
        distanceMeters: r.distance_m,
        speedKmh: r.speed_kmh,
        recordedAt: r.recorded_at,
      }));
    });
  }

  public async appendImmutableAuditEventPg(params: {
    actorUserId: string;
    actorRole: string;
    organizationId: string | null;
    actionCode: string;
    targetEntityType: string;
    targetEntityId: string;
    summary: Record<string, unknown>;
  }): Promise<ImmutableAuditEvent> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const lastRes = await client.query<{ entry_hash: string }>(
        'SELECT entry_hash FROM audit.immutable_events ORDER BY event_id DESC LIMIT 1 FOR UPDATE',
      );
      const prevHash = lastRes.rows[0]?.entry_hash ?? '0'.repeat(64);
      const occurredAtUtc = new Date().toISOString();
      const summaryJson = JSON.stringify(params.summary);
      const canonical = [
        prevHash,
        occurredAtUtc,
        params.actorUserId,
        params.actorRole,
        params.organizationId ?? '',
        params.actionCode,
        params.targetEntityType,
        params.targetEntityId,
        summaryJson,
      ].join('|');
      const entryHash = sha256Hex(canonical);

      const ins = await client.query<{ event_id: string }>(
        `INSERT INTO audit.immutable_events (
           occurred_at_utc, actor_user_id, actor_role, organization_id,
           action_code, target_entity_type, target_entity_id,
           summary_json, prev_entry_hash, entry_hash
         )
         VALUES ($1::timestamptz, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10)
         RETURNING event_id::text AS event_id`,
        [
          occurredAtUtc,
          params.actorUserId,
          params.actorRole,
          params.organizationId,
          params.actionCode,
          params.targetEntityType,
          params.targetEntityId,
          summaryJson,
          prevHash,
          entryHash,
        ],
      );
      await client.query('COMMIT');

      return {
        eventId: Number(ins.rows[0]?.event_id ?? 1),
        occurredAtUtc,
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        organizationId: params.organizationId,
        actionCode: params.actionCode,
        targetEntityType: params.targetEntityType,
        targetEntityId: params.targetEntityId,
        summaryJson,
        prevEntryHash: prevHash,
        entryHash,
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  public async close(): Promise<void> {
    await this.pool.end();
  }
}
