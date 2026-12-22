import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  CommercialSubscriptionPlan,
  ComplianceDocumentRecord,
  ImmutableAuditEvent,
  Incident,
  LedgerTransactionEntry,
  LocalCommercialPromotion,
  MaintenanceOrderRecord,
  OrganizationLicenseState,
  SosEmergencyRecord,
  TransitRoute,
  TrustSafetyCase,
  UserRole,
} from '@eden/contracts';
import {
  ALL_EDOMEX_JURISDICTIONS,
  EDOMEX_ORGANIZATIONS,
  EDOMEX_ROUTES_CATALOG,
  EDOMEX_SEED_OPERATORS,
  EDOMEX_SEED_VEHICLES,
} from '@eden/edomex-catalog';
import { computeImeiWithLuhn } from './avl-ingestor.ts';
import { hashPasswordScrypt, sha256Hex } from './crypto-auth.ts';

export const DEFAULT_SEED_AVL_DEVICE_TOKEN = 'avl_eden_edomex_2026_verified_key';

export interface SeedAccountProfile {
  id: string;
  username: string;
  passwordPlainHint: string;
  fullName: string;
  role: UserRole;
  organizationId: string | null;
  organizationName: string | null;
  jurisdictionId: string;
  jurisdictionSlug: string;
  hierarchyPrefix: string;
  operatorId: string | null;
  assignedVehicleId: string | null;
  regionLabel: string;
}

export const DEMO_PROFILES: readonly SeedAccountProfile[] = [
  {
    id: 'usr-semov-admin',
    username: 'semov.admin',
    passwordPlainHint: 'EdenEdomex2026!',
    fullName: 'Dirección General de Supervisión SEMOV',
    role: 'StateAuthority',
    organizationId: 'org-semov-edomex',
    organizationName: 'SEMOV Estado de México',
    jurisdictionId: 'jur-edomex',
    jurisdictionSlug: 'edomex',
    hierarchyPrefix: 'edomex',
    operatorId: null,
    assignedVehicleId: null,
    regionLabel: 'Estatal (125 Municipios)',
  },
  {
    id: 'usr-monitoreo-c5',
    username: 'monitoreo.c5',
    passwordPlainHint: 'Monitoreo2026!',
    fullName: 'Centro de Monitoreo de Emergencias y SOS',
    role: 'ControlCenterOperator',
    organizationId: 'org-semov-edomex',
    organizationName: 'Centro Estatal de Monitoreo',
    jurisdictionId: 'jur-edomex',
    jurisdictionSlug: 'edomex',
    hierarchyPrefix: 'edomex',
    operatorId: null,
    assignedVehicleId: null,
    regionLabel: 'Centro SOS / Trust & Safety',
  },
  {
    id: 'usr-toluca-mun',
    username: 'toluca.movilidad',
    passwordPlainHint: 'Toluca2026!',
    fullName: 'Dirección de Movilidad Municipal de Toluca',
    role: 'MunicipalAuthority',
    organizationId: null,
    organizationName: 'H. Ayuntamiento de Toluca',
    jurisdictionId: 'reg-valle-toluca',
    jurisdictionSlug: 'valle-toluca',
    hierarchyPrefix: 'edomex.valle_toluca',
    operatorId: null,
    assignedVehicleId: null,
    regionLabel: 'Valle de Toluca (Municipal)',
  },
  {
    id: 'usr-ecatepec-mun',
    username: 'ecatepec.movilidad',
    passwordPlainHint: 'Ecatepec2026!',
    fullName: 'Dirección de Movilidad y Transporte Ecatepec',
    role: 'MunicipalAuthority',
    organizationId: null,
    organizationName: 'H. Ayuntamiento de Ecatepec',
    jurisdictionId: 'reg-zmvm-oriente',
    jurisdictionSlug: 'zmvm-oriente',
    hierarchyPrefix: 'edomex.zmvm_oriente',
    operatorId: null,
    assignedVehicleId: null,
    regionLabel: 'ZMVM Oriente (Municipal)',
  },
  {
    id: 'usr-xinantecatl-erp',
    username: 'xinantecatl.despacho',
    passwordPlainHint: 'Xinantecatl2026!',
    fullName: 'Gerencia Operativa Grupo Xinantécatl',
    role: 'ConcessionaireAdmin',
    organizationId: 'org-xinantecatl-toluca',
    organizationName: 'Grupo Xinantécatl Valle de Toluca',
    jurisdictionId: 'reg-valle-toluca',
    jurisdictionSlug: 'valle-toluca',
    hierarchyPrefix: 'edomex.valle_toluca',
    operatorId: null,
    assignedVehicleId: null,
    regionLabel: 'Concesionario Valle de Toluca',
  },
  {
    id: 'usr-norponiente-erp',
    username: 'norponiente.despacho',
    passwordPlainHint: 'Norponiente2026!',
    fullName: 'Despacho Central Corredor Norponiente',
    role: 'ConcessionaireAdmin',
    organizationId: 'org-periferico-norponiente',
    organizationName: 'Corredor Norponiente Toreo – Izcalli',
    jurisdictionId: 'reg-zmvm-norponiente',
    jurisdictionSlug: 'zmvm-norponiente',
    hierarchyPrefix: 'edomex.zmvm_norponiente',
    operatorId: null,
    assignedVehicleId: null,
    regionLabel: 'Concesionario Periférico Norte',
  },
  {
    id: 'usr-driver-toluca',
    username: 'operador.toluca',
    passwordPlainHint: 'Operador2026!',
    fullName: 'Ricardo Morales Hernández',
    role: 'Driver',
    organizationId: 'org-xinantecatl-toluca',
    organizationName: 'Grupo Xinantécatl Valle de Toluca',
    jurisdictionId: 'mun-toluca',
    jurisdictionSlug: 'toluca',
    hierarchyPrefix: 'edomex.valle_toluca.toluca',
    operatorId: 'op-tol-01',
    assignedVehicleId: 'veh-tol-247',
    regionLabel: 'Valle de Toluca · XIN-247',
  },
  {
    id: 'usr-driver-mexibus',
    username: 'operador.mexibus',
    passwordPlainHint: 'Operador2026!',
    fullName: 'Claudia Reyes Mendoza',
    role: 'Driver',
    organizationId: 'org-sitramytem',
    organizationName: 'SITRAMYTEM (Mexibús / Mexicable)',
    jurisdictionId: 'reg-zmvm-norte',
    jurisdictionSlug: 'zmvm-norte',
    hierarchyPrefix: 'edomex.zmvm_norte',
    operatorId: 'op-mxb-01',
    assignedVehicleId: 'veh-mxb-101',
    regionLabel: 'Mexibús L1 AIFA · MXB-101',
  },
  {
    id: 'usr-driver-norponiente',
    username: 'operador.norponiente',
    passwordPlainHint: 'Operador2026!',
    fullName: 'Jorge Alberto Sánchez Cruz',
    role: 'Driver',
    organizationId: 'org-periferico-norponiente',
    organizationName: 'Corredor Norponiente Toreo – Izcalli',
    jurisdictionId: 'mun-naucalpan',
    jurisdictionSlug: 'naucalpan',
    hierarchyPrefix: 'edomex.zmvm_norponiente.naucalpan',
    operatorId: 'op-per-01',
    assignedVehicleId: 'veh-per-812',
    regionLabel: 'Periférico Norte · CNP-812',
  },
  {
    id: 'usr-driver-oriente',
    username: 'operador.oriente',
    passwordPlainHint: 'Operador2026!',
    fullName: 'Miguel Ángel Domínguez Vega',
    role: 'Driver',
    organizationId: 'org-corredor-volcanes',
    organizationName: 'Corredores Oriente – Chalco – Texcoco',
    jurisdictionId: 'reg-zmvm-oriente',
    jurisdictionSlug: 'zmvm-oriente',
    hierarchyPrefix: 'edomex.zmvm_oriente',
    operatorId: 'op-ori-01',
    assignedVehicleId: 'veh-trl-018',
    regionLabel: 'Trolebús Chalco · TRL-018',
  },
  {
    id: 'usr-driver-regional',
    username: 'operador.regional',
    passwordPlainHint: 'Operador2026!',
    fullName: 'Fernando Estrada Mondragón',
    role: 'Driver',
    organizationId: 'org-regional-norte-sur',
    organizationName: 'Enlace Regional Atlacomulco – Valle – Sur',
    jurisdictionId: 'mun-atlacomulco',
    jurisdictionSlug: 'atlacomulco',
    hierarchyPrefix: 'edomex.norte_atlacomulco.atlacomulco',
    operatorId: 'op-reg-01',
    assignedVehicleId: 'veh-reg-901',
    regionLabel: 'Norte Atlacomulco · REG-901',
  },
];

export const COMMERCIAL_PLANS: readonly CommercialSubscriptionPlan[] = [
  {
    id: 'plan-concessionaire-core',
    code: 'CONCESSIONAIRE_ESSENTIAL',
    name: 'Plan Concesionario Esencial (Por Unidad)',
    targetSegment: 'CONCESSIONAIRE_SMB',
    billingModel: 'PER_MONITORED_UNIT',
    includedUnitsLimit: 25,
    trialDaysConfigurable: 14,
    entitlements: ['core_gps', 'route_catalog', 'driver_cabin', 'basic_reports', 'sos_safety'],
  },
  {
    id: 'plan-fleet-enterprise',
    code: 'FLEET_ENTERPRISE_PRO',
    name: 'Plan Flota Empresarial Pro + ERP & Pagos QR',
    targetSegment: 'FLEET_ENTERPRISE',
    billingModel: 'HYBRID_BASE_PLUS_UNIT',
    includedUnitsLimit: 250,
    trialDaysConfigurable: 30,
    entitlements: [
      'core_gps',
      'route_catalog',
      'driver_cabin',
      'fleet_erp_documents',
      'fleet_maintenance',
      'advanced_bi',
      'transit_qr_payments',
      'sos_safety',
      'trust_safety_portal',
    ],
  },
  {
    id: 'plan-municipal-gov',
    code: 'MUNICIPAL_INSTITUTIONAL_LICENSE',
    name: 'Licencia Institucional Municipal de Movilidad Inteligente',
    targetSegment: 'MUNICIPAL_GOVERNMENT',
    billingModel: 'ANNUAL_MUNICIPAL_LICENSE',
    includedUnitsLimit: 5000,
    trialDaysConfigurable: 30,
    entitlements: [
      'municipal_live_map',
      'municipal_heatmaps',
      'underserved_zones_ai',
      'civil_servant_assistant',
      'gtfs_open_feeds',
      'sos_monitoring_center',
    ],
  },
];

export class EdenDatabase {
  public readonly sqlite: DatabaseSync;

  constructor(dbPath = process.env.SQLITE_DB_PATH || './data/eden-movilidad.sqlite') {
    if (dbPath !== ':memory:') {
      const resolved = path.resolve(dbPath);
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      this.sqlite = new DatabaseSync(resolved);
    } else {
      this.sqlite = new DatabaseSync(':memory:');
    }

    this.sqlite.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
    `);

    this.migrate();
    this.seedIfNeeded();
  }

  private migrate(): void {
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        full_name TEXT NOT NULL,
        role TEXT NOT NULL,
        organization_id TEXT,
        organization_name TEXT,
        jurisdiction_id TEXT NOT NULL,
        jurisdiction_slug TEXT NOT NULL,
        hierarchy_prefix TEXT NOT NULL,
        operator_id TEXT,
        assigned_vehicle_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS refresh_tokens (
        token_hash TEXT PRIMARY KEY,
        family_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        consumed INTEGER NOT NULL DEFAULT 0,
        revoked INTEGER NOT NULL DEFAULT 0,
        expires_at_sec INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ix_refresh_family ON refresh_tokens(family_id);

      CREATE TABLE IF NOT EXISTS user_mfa_factors (
        user_id TEXT PRIMARY KEY,
        secret_base32 TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 0,
        recovery_hashes_json TEXT NOT NULL DEFAULT '[]',
        last_used_step INTEGER,
        enrolled_at TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS mfa_login_challenges (
        challenge_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        consumed INTEGER NOT NULL DEFAULT 0,
        attempts INTEGER NOT NULL DEFAULT 0,
        expires_at_sec INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS psp_webhook_events (
        provider_event_id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        event_type TEXT NOT NULL,
        processed_at TEXT NOT NULL,
        payload_hash TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS routes (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        region_code TEXT NOT NULL,
        mode TEXT NOT NULL,
        status TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS vehicles (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL,
        hierarchy_path TEXT NOT NULL,
        economic_number TEXT NOT NULL,
        license_plate TEXT NOT NULL UNIQUE,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ix_vehicles_org ON vehicles(organization_id);

      CREATE TABLE IF NOT EXISTS operators (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL,
        hierarchy_path TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS shifts (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL,
        hierarchy_path TEXT NOT NULL,
        vehicle_id TEXT NOT NULL,
        operator_id TEXT NOT NULL,
        route_id TEXT NOT NULL,
        route_variant_id TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        points_ingested INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ix_shifts_status ON shifts(status);
      CREATE INDEX IF NOT EXISTS ix_shifts_org ON shifts(organization_id);

      CREATE TABLE IF NOT EXISTS telemetry_idempotency (
        idempotency_key TEXT PRIMARY KEY,
        response_json TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS telemetry_positions (
        id TEXT PRIMARY KEY,
        shift_id TEXT NOT NULL,
        vehicle_id TEXT NOT NULL,
        organization_id TEXT NOT NULL,
        route_id TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        snapped_lat REAL NOT NULL,
        snapped_lon REAL NOT NULL,
        speed_kmh REAL NOT NULL,
        heading_deg REAL NOT NULL,
        off_route_m REAL NOT NULL,
        is_off_route INTEGER NOT NULL,
        is_backfill INTEGER NOT NULL,
        source_mode TEXT NOT NULL,
        recorded_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ix_telemetry_shift ON telemetry_positions(shift_id, recorded_at);

      CREATE TABLE IF NOT EXISTS telemetry_quarantine (
        id TEXT PRIMARY KEY,
        shift_id TEXT NOT NULL,
        vehicle_id TEXT NOT NULL,
        reason_code TEXT NOT NULL,
        detail TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS incidents (
        id TEXT PRIMARY KEY,
        organization_id TEXT,
        jurisdiction_id TEXT NOT NULL,
        visibility_scope TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sos_alerts (
        id TEXT PRIMARY KEY,
        folio TEXT NOT NULL UNIQUE,
        vehicle_id TEXT,
        organization_id TEXT,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ix_sos_status ON sos_alerts(status);

      CREATE TABLE IF NOT EXISTS shared_trips (
        share_token TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS trust_cases (
        id TEXT PRIMARY KEY,
        folio TEXT NOT NULL UNIQUE,
        organization_id TEXT,
        operator_id TEXT,
        reporter_fingerprint TEXT,
        evidence_hash TEXT,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS compliance_documents (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS maintenance_orders (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL,
        vehicle_id TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS wallets (
        wallet_id TEXT PRIMARY KEY,
        owner_label TEXT NOT NULL,
        balance_minor_mxn INTEGER NOT NULL,
        offline_trips_used INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS consumed_qr_nonces (
        nonce TEXT PRIMARY KEY,
        wallet_id TEXT NOT NULL,
        consumed_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ledger_transactions (
        id TEXT PRIMARY KEY,
        idempotency_key TEXT NOT NULL UNIQUE,
        organization_id TEXT,
        amount_minor_mxn INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS organization_licenses (
        organization_id TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS local_promotions (
        id TEXT PRIMARY KEY,
        municipality_slug TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS avl_devices (
        imei TEXT PRIMARY KEY,
        vehicle_id TEXT NOT NULL,
        organization_id TEXT NOT NULL,
        default_route_id TEXT NOT NULL,
        vendor TEXT NOT NULL,
        model TEXT NOT NULL,
        protocol TEXT NOT NULL,
        device_token_hash TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        last_seen_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ix_avl_devices_vehicle ON avl_devices(vehicle_id);
      CREATE INDEX IF NOT EXISTS ix_avl_devices_org ON avl_devices(organization_id);

      CREATE TABLE IF NOT EXISTS cfdi_invoices (
        id TEXT PRIMARY KEY,
        uuid_fiscal TEXT NOT NULL UNIQUE,
        ledger_tx_id TEXT NOT NULL UNIQUE,
        organization_id TEXT,
        wallet_id TEXT,
        receptor_rfc TEXT NOT NULL,
        total_minor_mxn INTEGER NOT NULL,
        status TEXT NOT NULL,
        stamped_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ix_cfdi_org ON cfdi_invoices(organization_id);
      CREATE INDEX IF NOT EXISTS ix_cfdi_wallet ON cfdi_invoices(wallet_id);

      CREATE TABLE IF NOT EXISTS web_push_subscriptions (
        id TEXT PRIMARY KEY,
        endpoint TEXT NOT NULL,
        p256dh TEXT NOT NULL,
        auth_secret TEXT NOT NULL,
        stop_id TEXT NOT NULL,
        route_id TEXT NOT NULL,
        threshold_seconds INTEGER NOT NULL DEFAULT 180,
        citizen_alias TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ix_webpush_route_active ON web_push_subscriptions(route_id, active);

      CREATE TABLE IF NOT EXISTS mobile_push_registrations (
        id TEXT PRIMARY KEY,
        device_id TEXT NOT NULL,
        platform TEXT NOT NULL,
        push_token TEXT NOT NULL,
        stop_id TEXT NOT NULL,
        route_id TEXT NOT NULL,
        threshold_seconds INTEGER NOT NULL DEFAULT 180,
        citizen_alias TEXT,
        voice_alerts_enabled INTEGER NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ix_mobilepush_route_active ON mobile_push_registrations(route_id, active);

      CREATE TABLE IF NOT EXISTS citizen_phone_otps (
        phone_e164 TEXT PRIMARY KEY,
        code_hash TEXT NOT NULL,
        channel TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        verified INTEGER NOT NULL DEFAULT 0,
        expires_at_sec INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS verified_citizen_phones (
        phone_hash TEXT PRIMARY KEY,
        verified_at TEXT NOT NULL,
        expires_at_sec INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notification_outbox (
        id TEXT PRIMARY KEY,
        channel TEXT NOT NULL,
        recipient_ref TEXT NOT NULL,
        created_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS concessionaire_settlements (
        id TEXT PRIMARY KEY,
        folio TEXT NOT NULL UNIQUE,
        idempotency_key TEXT NOT NULL UNIQUE,
        organization_id TEXT NOT NULL,
        period_date TEXT NOT NULL,
        net_payable_minor_mxn INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ix_settlements_org ON concessionaire_settlements(organization_id, period_date);

      CREATE TABLE IF NOT EXISTS erp_settled_tx_links (
        ledger_tx_id TEXT PRIMARY KEY,
        settlement_id TEXT NOT NULL,
        settled_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS immutable_audit_events (
        event_id INTEGER PRIMARY KEY AUTOINCREMENT,
        occurred_at_utc TEXT NOT NULL,
        actor_user_id TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        organization_id TEXT,
        action_code TEXT NOT NULL,
        target_entity_type TEXT NOT NULL,
        target_entity_id TEXT NOT NULL,
        summary_json TEXT NOT NULL,
        prev_entry_hash TEXT NOT NULL,
        entry_hash TEXT NOT NULL
      );

      CREATE TRIGGER IF NOT EXISTS trg_audit_no_update
      BEFORE UPDATE ON immutable_audit_events
      BEGIN
        SELECT RAISE(ABORT, 'Operacion prohibida: immutable_audit_events es estrictamente append-only');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_audit_no_delete
      BEFORE DELETE ON immutable_audit_events
      BEGIN
        SELECT RAISE(ABORT, 'Operacion prohibida: immutable_audit_events es estrictamente append-only');
      END;
    `);
  }

  public appendAuditEvent(params: {
    actorUserId: string;
    actorRole: string;
    organizationId: string | null;
    actionCode: string;
    targetEntityType: string;
    targetEntityId: string;
    summary: Record<string, unknown>;
  }): ImmutableAuditEvent {
    const lastRow = this.sqlite
      .prepare('SELECT entry_hash FROM immutable_audit_events ORDER BY event_id DESC LIMIT 1')
      .get() as { entry_hash: string } | undefined;

    const prevHash = lastRow?.entry_hash ?? '0'.repeat(64);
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

    const res = this.sqlite
      .prepare(
        `INSERT INTO immutable_audit_events
         (occurred_at_utc, actor_user_id, actor_role, organization_id, action_code, target_entity_type, target_entity_id, summary_json, prev_entry_hash, entry_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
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
      );

    return {
      eventId: Number(res.lastInsertRowid),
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
  }

  public verifyAuditChain(): { valid: boolean; checkedCount: number; headHash: string } {
    const rows = this.sqlite
      .prepare('SELECT * FROM immutable_audit_events ORDER BY event_id ASC')
      .all() as Array<{
      occurred_at_utc: string;
      actor_user_id: string;
      actor_role: string;
      organization_id: string | null;
      action_code: string;
      target_entity_type: string;
      target_entity_id: string;
      summary_json: string;
      prev_entry_hash: string;
      entry_hash: string;
    }>;

    let expectedPrev = '0'.repeat(64);
    for (const r of rows) {
      if (r.prev_entry_hash !== expectedPrev) {
        return { valid: false, checkedCount: rows.length, headHash: expectedPrev };
      }
      const canonical = [
        r.prev_entry_hash,
        r.occurred_at_utc,
        r.actor_user_id,
        r.actor_role,
        r.organization_id ?? '',
        r.action_code,
        r.target_entity_type,
        r.target_entity_id,
        r.summary_json,
      ].join('|');
      if (sha256Hex(canonical) !== r.entry_hash) {
        return { valid: false, checkedCount: rows.length, headHash: r.entry_hash };
      }
      expectedPrev = r.entry_hash;
    }
    return { valid: true, checkedCount: rows.length, headHash: expectedPrev };
  }

  private seedIfNeeded(): void {
    const countRow = this.sqlite.prepare('SELECT COUNT(*) AS cnt FROM users').get() as {
      cnt: number;
    };
    if (countRow.cnt > 0) {
      // Sincronización idempotente de geometrías OSRM reales (Ida y Vuelta) y unidades del catálogo estatal
      const upsertRoute = this.sqlite.prepare(
        `INSERT INTO routes (id, code, region_code, mode, status, payload_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           code = excluded.code,
           region_code = excluded.region_code,
           mode = excluded.mode,
           status = excluded.status,
           payload_json = excluded.payload_json`,
      );
      for (const r of EDOMEX_ROUTES_CATALOG) {
        upsertRoute.run(r.id, r.code, r.regionCode, r.mode, r.status, JSON.stringify(r));
      }
      const upsertVeh = this.sqlite.prepare(
        'INSERT OR IGNORE INTO vehicles (id, organization_id, hierarchy_path, economic_number, license_plate, payload_json) VALUES (?, ?, ?, ?, ?, ?)',
      );
      for (const v of EDOMEX_SEED_VEHICLES) {
        upsertVeh.run(
          v.id,
          v.organizationId,
          v.hierarchyPath,
          v.economicNumber,
          v.licensePlate,
          JSON.stringify(v),
        );
      }
      this.seedAvlAndSaasLedgerIdempotent(new Date().toISOString());
      return;
    }

    const now = new Date().toISOString();
    this.sqlite.exec('BEGIN IMMEDIATE');
    try {
      const insertUser = this.sqlite.prepare(`
        INSERT INTO users (id, username, password_hash, full_name, role, organization_id, organization_name, jurisdiction_id, jurisdiction_slug, hierarchy_prefix, operator_id, assigned_vehicle_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const p of DEMO_PROFILES) {
        insertUser.run(
          p.id,
          p.username,
          hashPasswordScrypt(p.passwordPlainHint, 'a1b2c3d4e5f60718293a4b5c6d7e8f90'),
          p.fullName,
          p.role,
          p.organizationId,
          p.organizationName,
          p.jurisdictionId,
          p.jurisdictionSlug,
          p.hierarchyPrefix,
          p.operatorId,
          p.assignedVehicleId,
          now,
        );
      }

      const insertRoute = this.sqlite.prepare(
        'INSERT INTO routes (id, code, region_code, mode, status, payload_json) VALUES (?, ?, ?, ?, ?, ?)',
      );
      for (const r of EDOMEX_ROUTES_CATALOG) {
        insertRoute.run(r.id, r.code, r.regionCode, r.mode, r.status, JSON.stringify(r));
      }

      const insertVeh = this.sqlite.prepare(
        'INSERT INTO vehicles (id, organization_id, hierarchy_path, economic_number, license_plate, payload_json) VALUES (?, ?, ?, ?, ?, ?)',
      );
      for (const v of EDOMEX_SEED_VEHICLES) {
        insertVeh.run(
          v.id,
          v.organizationId,
          v.hierarchyPath,
          v.economicNumber,
          v.licensePlate,
          JSON.stringify(v),
        );
      }

      const insertOp = this.sqlite.prepare(
        'INSERT INTO operators (id, organization_id, hierarchy_path, payload_json) VALUES (?, ?, ?, ?)',
      );
      for (const op of EDOMEX_SEED_OPERATORS) {
        insertOp.run(op.id, op.organizationId, op.hierarchyPath, JSON.stringify(op));
      }

      // Avisos públicos reales de movilidad
      const advisories: Incident[] = [
        {
          id: 'inc-adv-01',
          jurisdictionId: 'reg-valle-toluca',
          organizationId: 'org-xinantecatl-toluca',
          organizationName: 'Grupo Xinantécatl Valle de Toluca',
          routeId: 'route-tol-01',
          routeCode: 'TOL-01',
          shiftId: null,
          vehicleId: null,
          economicNumber: null,
          incidentType: 'SERVICE_ADVISORY',
          severity: 'INFO',
          visibilityScope: 'PUBLIC_SERVICE',
          title: 'Reducción de carril lateral en Paseo Tollocan (Pilares Metepec)',
          description: 'Mantenimiento vial nocturno/diurno; intervalos ajustados +3 min con operación continua.',
          latitude: 19.2782,
          longitude: -99.6042,
          status: 'OPEN',
          reportedByRole: 'StateAuthority',
          createdAt: now,
          resolvedAt: null,
          resolutionNotes: null,
        },
        {
          id: 'inc-adv-02',
          jurisdictionId: 'reg-zmvm-norponiente',
          organizationId: 'org-sitramytem',
          organizationName: 'SITRAMYTEM (Mexibús / Mexicable)',
          routeId: 'route-mxb-l2',
          routeCode: 'MXB-L2',
          shiftId: null,
          vehicleId: null,
          economicNumber: null,
          incidentType: 'SERVICE_ADVISORY',
          severity: 'WARNING',
          visibilityScope: 'PUBLIC_SERVICE',
          title: 'Alta afluencia en conexión Lechería Suburbano – Mexibús L2',
          description: 'Despacho de unidades articuladas expresas habilitado hacia Las Américas.',
          latitude: 19.6132,
          longitude: -99.1842,
          status: 'OPEN',
          reportedByRole: 'ControlCenterOperator',
          createdAt: now,
          resolvedAt: null,
          resolutionNotes: null,
        },
      ];
      const insertInc = this.sqlite.prepare(
        'INSERT INTO incidents (id, organization_id, jurisdiction_id, visibility_scope, status, created_at, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
      );
      for (const inc of advisories) {
        insertInc.run(
          inc.id,
          inc.organizationId,
          inc.jurisdictionId,
          inc.visibilityScope,
          inc.status,
          inc.createdAt,
          JSON.stringify(inc),
        );
      }

      // Documentos ERP de concesionarios con alertas de vencimiento
      const docs: ComplianceDocumentRecord[] = [
        {
          id: 'doc-xin-ins-247',
          organizationId: 'org-xinantecatl-toluca',
          entityType: 'VEHICLE',
          entityId: 'veh-tol-247',
          entityLabel: 'Unidad XIN-247 (718-TL-42)',
          docType: 'INSURANCE_POLICY',
          documentNumber: 'POL-QUALITAS-992814',
          expiresAt: '2027-08-15',
          daysUntilExpiry: 243,
          complianceStatus: 'VALID',
        },
        {
          id: 'doc-xin-mech-259',
          organizationId: 'org-xinantecatl-toluca',
          entityType: 'VEHICLE',
          entityId: 'veh-tol-259',
          entityLabel: 'Unidad XIN-259 (718-TL-89)',
          docType: 'MECHANICAL_INSPECTION',
          documentNumber: 'REV-SEMOV-2026-1182',
          expiresAt: '2026-12-28',
          daysUntilExpiry: 14,
          complianceStatus: 'EXPIRING_SOON',
        },
        {
          id: 'doc-per-ins-812',
          organizationId: 'org-periferico-norponiente',
          entityType: 'VEHICLE',
          entityId: 'veh-per-812',
          entityLabel: 'Unidad CNP-812 (742-NP-19)',
          docType: 'INSURANCE_POLICY',
          documentNumber: 'POL-AXA-771034',
          expiresAt: '2027-05-20',
          daysUntilExpiry: 156,
          complianceStatus: 'VALID',
        },
        {
          id: 'doc-per-tar-01',
          organizationId: 'org-periferico-norponiente',
          entityType: 'OPERATOR',
          entityId: 'op-per-01',
          entityLabel: 'Operador Jorge A. Sánchez Cruz',
          docType: 'DRIVER_TARJETON',
          documentNumber: 'EDOMEX-TP-773910',
          expiresAt: '2026-12-26',
          daysUntilExpiry: 12,
          complianceStatus: 'EXPIRING_SOON',
        },
      ];
      const insertDoc = this.sqlite.prepare(
        'INSERT INTO compliance_documents (id, organization_id, payload_json) VALUES (?, ?, ?)',
      );
      for (const d of docs) {
        insertDoc.run(d.id, d.organizationId, JSON.stringify(d));
      }

      // Órdenes de mantenimiento ERP
      const maint: MaintenanceOrderRecord[] = [
        {
          id: 'mnt-xin-01',
          organizationId: 'org-xinantecatl-toluca',
          vehicleId: 'veh-tol-247',
          economicNumber: 'XIN-247',
          maintenanceType: 'PREVENTIVE',
          description: 'Afinación mayor, calibración de sensores GNSS/AVL y revisión de frenos ABS.',
          odometerKm: 84_320,
          costMxn: 6850,
          status: 'COMPLETED',
          scheduledAt: '2026-12-05T08:00:00Z',
          completedAt: '2026-12-05T15:30:00Z',
        },
        {
          id: 'mnt-per-01',
          organizationId: 'org-periferico-norponiente',
          vehicleId: 'veh-per-830',
          economicNumber: 'CNP-830',
          maintenanceType: 'BRAKES_TIRES',
          description: 'Reemplazo de balatas delanteras y rotación de neumáticos para corredor urbano.',
          odometerKm: 112_400,
          costMxn: 4900,
          status: 'SCHEDULED',
          scheduledAt: '2026-12-18T09:00:00Z',
          completedAt: null,
        },
      ];
      const insertMaint = this.sqlite.prepare(
        'INSERT INTO maintenance_orders (id, organization_id, vehicle_id, payload_json) VALUES (?, ?, ?, ?)',
      );
      for (const m of maint) {
        insertMaint.run(m.id, m.organizationId, m.vehicleId, JSON.stringify(m));
      }

      // Licencias comerciales activas por organización
      const insertLic = this.sqlite.prepare(
        'INSERT INTO organization_licenses (organization_id, payload_json) VALUES (?, ?)',
      );
      for (const org of EDOMEX_ORGANIZATIONS) {
        const isGov = org.orgType === 'PUBLIC_AGENCY';
        const plan = isGov ? COMMERCIAL_PLANS[2]! : COMMERCIAL_PLANS[1]!;
        const regCount = EDOMEX_SEED_VEHICLES.filter((v) => v.organizationId === org.id).length;
        const lic: OrganizationLicenseState = {
          organizationId: org.id,
          organizationName: org.tradeName,
          planCode: plan.code,
          planName: plan.name,
          subscriptionStatus: 'ACTIVE',
          contractedUnitsLimit: isGov ? 5000 : 50,
          registeredUnitsCount: regCount,
          trialEndsAt: null,
          renewalAt: '2027-12-14T00:00:00Z',
          activeEntitlements: plan.entitlements,
        };
        insertLic.run(org.id, JSON.stringify(lic));
      }

      // Promociones comerciales locales no intrusivas
      const promos: LocalCommercialPromotion[] = [
        {
          id: 'prm-tol-01',
          municipalitySlug: 'toluca',
          nearStopName: 'Terminal de Autobuses Toluca',
          merchantName: 'Café Portal Toluca',
          offerTitle: '15% de descuento presentando boleto digital QR del día',
          active: true,
        },
        {
          id: 'prm-eca-01',
          municipalitySlug: 'ecatepec',
          nearStopName: 'Las Américas',
          merchantName: 'Farmacia Comunitaria Las Américas',
          offerTitle: 'Consulta médica general preferencial a usuarios de Mexibús',
          active: true,
        },
      ];
      const insertPromo = this.sqlite.prepare(
        'INSERT INTO local_promotions (id, municipality_slug, payload_json) VALUES (?, ?, ?)',
      );
      for (const pr of promos) {
        insertPromo.run(pr.id, pr.municipalitySlug, JSON.stringify(pr));
      }

      // Billetera ciudadana inicial con asiento de partida doble
      this.sqlite
        .prepare(
          'INSERT INTO wallets (wallet_id, owner_label, balance_minor_mxn, offline_trips_used, updated_at) VALUES (?, ?, ?, 0, ?)',
        )
        .run('wallet-citizen-demo', 'Pasajero Movilidad Edomex', 15_000, now);

      const seedTx: LedgerTransactionEntry = {
        id: `tx-${randomUUID().slice(0, 12)}`,
        idempotencyKey: 'seed-initial-wallet-funding',
        txType: 'WALLET_TOPUP_PSP',
        debitAccount: 'PSP_SETTLEMENT_CLEARING_MXN',
        creditAccount: 'CITIZEN_WALLET:wallet-citizen-demo',
        amountMinorMxn: 15_000,
        currency: 'MXN',
        organizationId: null,
        routeCode: null,
        vehicleEconomic: null,
        pspReference: 'psp_tok_verified_init_001',
        status: 'SETTLED',
        createdAt: now,
      };
      this.sqlite
        .prepare(
          'INSERT INTO ledger_transactions (id, idempotency_key, organization_id, amount_minor_mxn, created_at, payload_json) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(
          seedTx.id,
          seedTx.idempotencyKey,
          null,
          seedTx.amountMinorMxn,
          seedTx.createdAt,
          JSON.stringify(seedTx),
        );

      this.seedAvlAndSaasLedgerIdempotent(now);

      // Caso Trust & Safety inicial para probar derecho de réplica del conductor
      const seedTrust: TrustSafetyCase = {
        id: 'tsc-init-001',
        folio: 'TS-EDOMEX-0001',
        status: 'PENDING_REVIEW',
        category: 'STOP_SKIPPED',
        organizationId: 'org-xinantecatl-toluca',
        jurisdictionId: 'reg-valle-toluca',
        routeId: 'route-tol-01',
        routeCode: 'TOL-01',
        vehicleId: 'veh-tol-247',
        economicNumber: 'XIN-247',
        operatorId: 'op-tol-01',
        description:
          'El usuario señala que la unidad no realizó parada en Paseo Tollocan / Pilares por obras laterales.',
        ratingStars: 3,
        corroborationScore: 68,
        gpsContextMatched: true,
        duplicateEvidenceDetected: false,
        coordinatedClusterDetected: false,
        independentWitnessWeight: 1,
        antiFraudFlags: ['UBICACION_CORROBORADA_CON_OBRA_VIAL_ACTIVA'],
        automaticPenaltyApplied: false,
        reporterAnonymizedRef: 'PAX-ANON-8F3A',
        driverClarifications: [],
        humanResolution: null,
        createdAt: now,
        updatedAt: now,
      };
      this.sqlite
        .prepare(
          'INSERT INTO trust_cases (id, folio, organization_id, operator_id, reporter_fingerprint, evidence_hash, status, created_at, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          seedTrust.id,
          seedTrust.folio,
          seedTrust.organizationId,
          seedTrust.operatorId,
          'fp-seed-pax-1',
          null,
          seedTrust.status,
          seedTrust.createdAt,
          JSON.stringify(seedTrust),
        );

      this.sqlite.exec('COMMIT');
    } catch (err) {
      this.sqlite.exec('ROLLBACK');
      throw err;
    }

    this.appendAuditEvent({
      actorUserId: 'SYSTEM_BOOTSTRAP',
      actorRole: 'StateAuthority',
      organizationId: 'org-semov-edomex',
      actionCode: 'CATALOG_INITIALIZED',
      targetEntityType: 'JURISDICTION',
      targetEntityId: 'jur-edomex',
      summary: {
        jurisdictions: ALL_EDOMEX_JURISDICTIONS.length,
        routes: EDOMEX_ROUTES_CATALOG.length,
        vehicles: EDOMEX_SEED_VEHICLES.length,
      },
    });
  }

  public getAllRoutes(): TransitRoute[] {
    const rows = this.sqlite
      .prepare('SELECT payload_json FROM routes ORDER BY code ASC')
      .all() as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as TransitRoute);
  }

  public getActiveSosVehicleIds(): Set<string> {
    const rows = this.sqlite
      .prepare("SELECT vehicle_id FROM sos_alerts WHERE status != 'RESOLVED' AND vehicle_id IS NOT NULL")
      .all() as Array<{ vehicle_id: string }>;
    return new Set(rows.map((r) => r.vehicle_id));
  }

  private seedAvlAndSaasLedgerIdempotent(now: string): void {
    const tokenHash = sha256Hex(DEFAULT_SEED_AVL_DEVICE_TOKEN);
    const seedAvlDevices: Array<{
      prefix14: string;
      vehicleId: string;
      organizationId: string;
      defaultRouteId: string;
      vendor: 'TELTONIKA' | 'QUECLINK';
      model: string;
      protocol: 'TELTONIKA_CODEC8E' | 'QUECLINK_ASCII';
    }> = [
      {
        prefix14: '35630704244101',
        vehicleId: 'veh-mxb-101',
        organizationId: 'org-sitramytem',
        defaultRouteId: 'route-mxb-l1',
        vendor: 'TELTONIKA',
        model: 'FMC130',
        protocol: 'TELTONIKA_CODEC8E',
      },
      {
        prefix14: '35209308174521',
        vehicleId: 'veh-tol-247',
        organizationId: 'org-xinantecatl-toluca',
        defaultRouteId: 'route-tol-01',
        vendor: 'TELTONIKA',
        model: 'FMB920',
        protocol: 'TELTONIKA_CODEC8E',
      },
      {
        prefix14: '86425104091234',
        vehicleId: 'veh-per-812',
        organizationId: 'org-periferico-norponiente',
        defaultRouteId: 'route-per-n1',
        vendor: 'QUECLINK',
        model: 'GV300W',
        protocol: 'QUECLINK_ASCII',
      },
      {
        prefix14: '86832405112049',
        vehicleId: 'veh-mic-301',
        organizationId: 'org-corredor-volcanes',
        defaultRouteId: 'route-mic-n2',
        vendor: 'QUECLINK',
        model: 'GV55W',
        protocol: 'QUECLINK_ASCII',
      },
      {
        prefix14: '35963210450812',
        vehicleId: 'veh-cmb-108',
        organizationId: 'org-corredor-volcanes',
        defaultRouteId: 'route-cmb-e1',
        vendor: 'TELTONIKA',
        model: 'FMB920',
        protocol: 'TELTONIKA_CODEC8E',
      },
    ];

    const upsertAvl = this.sqlite.prepare(
      `INSERT OR IGNORE INTO avl_devices
       (imei, vehicle_id, organization_id, default_route_id, vendor, model, protocol, device_token_hash, status, last_seen_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', NULL, ?)`,
    );
    for (const d of seedAvlDevices) {
      const imei = computeImeiWithLuhn(d.prefix14);
      upsertAvl.run(
        imei,
        d.vehicleId,
        d.organizationId,
        d.defaultRouteId,
        d.vendor,
        d.model,
        d.protocol,
        tokenHash,
        now,
      );
    }

    const seedB2bInvoices: LedgerTransactionEntry[] = [
      {
        id: 'tx-saas-xin-202612',
        idempotencyKey: 'seed-saas-license-xinantecatl-202612',
        txType: 'SAAS_SUBSCRIPTION_INVOICE',
        debitAccount: 'PSP_SETTLEMENT_CLEARING_STRIPE_MXN',
        creditAccount: 'PLATFORM_SAAS_REVENUE:org-xinantecatl-toluca',
        amountMinorMxn: 580_000,
        currency: 'MXN',
        organizationId: 'org-xinantecatl-toluca',
        routeCode: null,
        vehicleEconomic: null,
        pspReference: 'cs_verified_xinantecatl_202612',
        status: 'SETTLED',
        createdAt: now,
      },
      {
        id: 'tx-saas-nor-202612',
        idempotencyKey: 'seed-saas-license-norponiente-202612',
        txType: 'SAAS_SUBSCRIPTION_INVOICE',
        debitAccount: 'PSP_SETTLEMENT_CLEARING_CONEKTA_MXN',
        creditAccount: 'PLATFORM_SAAS_REVENUE:org-periferico-norponiente',
        amountMinorMxn: 870_000,
        currency: 'MXN',
        organizationId: 'org-periferico-norponiente',
        routeCode: null,
        vehicleEconomic: null,
        pspReference: 'ord_verified_norponiente_202612',
        status: 'SETTLED',
        createdAt: now,
      },
      {
        id: 'tx-fare-xin-qr-001',
        idempotencyKey: 'seed-transit-fare-xinantecatl-qr-001',
        txType: 'TRANSIT_FARE_QR',
        debitAccount: 'CITIZEN_WALLET:wallet-citizen-demo',
        creditAccount: 'CONCESSIONAIRE_CLEARING:org-xinantecatl-toluca',
        amountMinorMxn: 1400,
        currency: 'MXN',
        organizationId: 'org-xinantecatl-toluca',
        routeCode: 'TOL-01',
        vehicleEconomic: 'XIN-247',
        pspReference: null,
        status: 'SETTLED',
        createdAt: now,
      },
      {
        id: 'tx-fare-xin-nfc-002',
        idempotencyKey: 'seed-transit-fare-xinantecatl-nfc-002',
        txType: 'TRANSIT_FARE_NFC',
        debitAccount: 'CITIZEN_WALLET:wallet-citizen-demo',
        creditAccount: 'CONCESSIONAIRE_CLEARING:org-xinantecatl-toluca',
        amountMinorMxn: 1400,
        currency: 'MXN',
        organizationId: 'org-xinantecatl-toluca',
        routeCode: 'INS-C1',
        vehicleEconomic: 'XIN-259',
        pspReference: null,
        status: 'SETTLED',
        createdAt: now,
      },
    ];

    const upsertLedger = this.sqlite.prepare(
      'INSERT OR IGNORE INTO ledger_transactions (id, idempotency_key, organization_id, amount_minor_mxn, created_at, payload_json) VALUES (?, ?, ?, ?, ?, ?)',
    );
    for (const tx of seedB2bInvoices) {
      upsertLedger.run(
        tx.id,
        tx.idempotencyKey,
        tx.organizationId,
        tx.amountMinorMxn,
        tx.createdAt,
        JSON.stringify(tx),
      );
    }
  }

  public getAllSosAlerts(): SosEmergencyRecord[] {
    const rows = this.sqlite
      .prepare('SELECT payload_json FROM sos_alerts ORDER BY created_at DESC')
      .all() as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as SosEmergencyRecord);
  }
}
