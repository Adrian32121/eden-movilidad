-- ============================================================================
-- EDEN MOVILIDAD — TABLAS OPERATIVAS, TELEMETRÍA POSTGIS E INVARIANTES RLS
-- Complementa 001_postgis_rls_schema.sql con aislamiento estricto LFPDPPP / LGPDPPSO
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
    id                  TEXT PRIMARY KEY,
    username            VARCHAR(80) NOT NULL UNIQUE,
    password_hash       TEXT NOT NULL,
    full_name           VARCHAR(160) NOT NULL,
    role                VARCHAR(40) NOT NULL,
    organization_id     TEXT REFERENCES organizations(id),
    organization_name   VARCHAR(180),
    jurisdiction_id     TEXT NOT NULL REFERENCES jurisdictions(id),
    jurisdiction_slug   VARCHAR(64) NOT NULL,
    hierarchy_prefix    ltree NOT NULL,
    operator_id         TEXT,
    assigned_vehicle_id TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_users_org ON users(organization_id) WHERE organization_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS user_mfa_factors (
    user_id               TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    secret_base32         TEXT NOT NULL,
    enabled               BOOLEAN NOT NULL DEFAULT FALSE,
    recovery_hashes_json  JSONB NOT NULL DEFAULT '[]'::jsonb,
    last_used_step        BIGINT,
    enrolled_at           TIMESTAMPTZ,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS routes (
    id                  TEXT PRIMARY KEY,
    code                VARCHAR(32) NOT NULL UNIQUE,
    region_code         VARCHAR(40) NOT NULL,
    mode                VARCHAR(48) NOT NULL,
    status              VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
    corridor_geog       GEOGRAPHY(MultiLineString, 4326),
    payload_json        JSONB NOT NULL,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_routes_corridor_gist ON routes USING GIST (corridor_geog);
CREATE INDEX IF NOT EXISTS ix_routes_region ON routes(region_code);

-- INVARIANTE 1: Padrón laboral de operadores — PROHIBIDO para MunicipalAuthority incluso a nivel SQL RLS
CREATE TABLE IF NOT EXISTS operators (
    id                  TEXT PRIMARY KEY,
    organization_id     TEXT NOT NULL REFERENCES organizations(id),
    hierarchy_path      ltree NOT NULL,
    payload_json        JSONB NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_operators_org ON operators(organization_id);

ALTER TABLE operators ENABLE ROW LEVEL SECURITY;
ALTER TABLE operators FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS erp_private_operators_rls ON operators;
CREATE POLICY erp_private_operators_rls ON operators
    USING (
        current_setting('app.current_role', true) = 'StateAuthority'
        OR (
            current_setting('app.current_role', true) IN ('ConcessionaireAdmin', 'FleetSupervisor', 'Driver')
            AND NULLIF(current_setting('app.organization_id', true), '') IS NOT NULL
            AND organization_id = current_setting('app.organization_id', true)
        )
    );

-- INVARIANTE 1: Documentos ERP y Órdenes de Mantenimiento — PROHIBIDO para MunicipalAuthority
CREATE TABLE IF NOT EXISTS compliance_documents (
    id                  TEXT PRIMARY KEY,
    organization_id     TEXT NOT NULL REFERENCES organizations(id),
    payload_json        JSONB NOT NULL,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_compliance_docs_org ON compliance_documents(organization_id);

ALTER TABLE compliance_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE compliance_documents FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS erp_private_docs_rls ON compliance_documents;
CREATE POLICY erp_private_docs_rls ON compliance_documents
    USING (
        current_setting('app.current_role', true) = 'StateAuthority'
        OR (
            current_setting('app.current_role', true) IN ('ConcessionaireAdmin', 'FleetSupervisor')
            AND NULLIF(current_setting('app.organization_id', true), '') IS NOT NULL
            AND organization_id = current_setting('app.organization_id', true)
        )
    );

CREATE TABLE IF NOT EXISTS maintenance_orders (
    id                  TEXT PRIMARY KEY,
    organization_id     TEXT NOT NULL REFERENCES organizations(id),
    vehicle_id          TEXT NOT NULL REFERENCES vehicles(id),
    payload_json        JSONB NOT NULL,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_maintenance_orders_org ON maintenance_orders(organization_id);

ALTER TABLE maintenance_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE maintenance_orders FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS erp_private_maintenance_rls ON maintenance_orders;
CREATE POLICY erp_private_maintenance_rls ON maintenance_orders
    USING (
        current_setting('app.current_role', true) = 'StateAuthority'
        OR (
            current_setting('app.current_role', true) IN ('ConcessionaireAdmin', 'FleetSupervisor')
            AND NULLIF(current_setting('app.organization_id', true), '') IS NOT NULL
            AND organization_id = current_setting('app.organization_id', true)
        )
    );

-- Turnos operativos y telemetría geoespacial de alta frecuencia (GiST + BRIN)
CREATE TABLE IF NOT EXISTS shifts (
    id                  TEXT PRIMARY KEY,
    organization_id     TEXT NOT NULL REFERENCES organizations(id),
    hierarchy_path      ltree NOT NULL,
    vehicle_id          TEXT NOT NULL REFERENCES vehicles(id),
    operator_id         TEXT NOT NULL REFERENCES operators(id),
    route_id            TEXT NOT NULL REFERENCES routes(id),
    route_variant_id    TEXT NOT NULL,
    status              VARCHAR(24) NOT NULL,
    started_at          TIMESTAMPTZ NOT NULL,
    ended_at            TIMESTAMPTZ,
    points_ingested     INTEGER NOT NULL DEFAULT 0,
    payload_json        JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_shifts_active_org ON shifts(organization_id) WHERE status = 'ACTIVE';

ALTER TABLE shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE shifts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_shifts ON shifts;
CREATE POLICY tenant_isolation_shifts ON shifts
    USING (
        current_setting('app.current_role', true) IN ('StateAuthority', 'ControlCenterOperator')
        OR (
            current_setting('app.current_role', true) = 'MunicipalAuthority'
            AND hierarchy_path <@ current_setting('app.hierarchy_prefix', true)::ltree
        )
        OR (
            NULLIF(current_setting('app.organization_id', true), '') IS NOT NULL
            AND organization_id = current_setting('app.organization_id', true)
        )
    );

CREATE TABLE IF NOT EXISTS telemetry_positions (
    id                  TEXT PRIMARY KEY,
    shift_id            TEXT NOT NULL REFERENCES shifts(id),
    vehicle_id          TEXT NOT NULL REFERENCES vehicles(id),
    organization_id     TEXT NOT NULL REFERENCES organizations(id),
    route_id            TEXT NOT NULL REFERENCES routes(id),
    raw_position        GEOGRAPHY(Point, 4326) NOT NULL,
    snapped_position    GEOGRAPHY(Point, 4326) NOT NULL,
    speed_kmh           REAL NOT NULL,
    heading_deg         REAL NOT NULL,
    off_route_m         REAL NOT NULL,
    is_off_route        BOOLEAN NOT NULL DEFAULT FALSE,
    is_backfill         BOOLEAN NOT NULL DEFAULT FALSE,
    source_mode         VARCHAR(40) NOT NULL,
    recorded_at         TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_telemetry_snapped_gist ON telemetry_positions USING GIST (snapped_position);
CREATE INDEX IF NOT EXISTS ix_telemetry_recorded_brin ON telemetry_positions USING BRIN (recorded_at);
CREATE INDEX IF NOT EXISTS ix_telemetry_shift_time ON telemetry_positions (shift_id, recorded_at DESC);

ALTER TABLE telemetry_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE telemetry_positions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_telemetry ON telemetry_positions;
CREATE POLICY tenant_isolation_telemetry ON telemetry_positions
    USING (
        current_setting('app.current_role', true) IN ('StateAuthority', 'ControlCenterOperator')
        OR (
            NULLIF(current_setting('app.organization_id', true), '') IS NOT NULL
            AND organization_id = current_setting('app.organization_id', true)
        )
    );

-- SOS Prioritario, Trust & Safety y Libro Mayor de Pagos PCI-DSS
CREATE TABLE IF NOT EXISTS sos_alerts (
    id                  TEXT PRIMARY KEY,
    folio               VARCHAR(48) NOT NULL UNIQUE,
    vehicle_id          TEXT,
    organization_id     TEXT,
    status              VARCHAR(24) NOT NULL,
    location_geog       GEOGRAPHY(Point, 4326),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload_json        JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_sos_active ON sos_alerts(status) WHERE status <> 'RESOLVED';

CREATE TABLE IF NOT EXISTS trust_cases (
    id                    TEXT PRIMARY KEY,
    folio                 VARCHAR(48) NOT NULL UNIQUE,
    organization_id       TEXT,
    operator_id           TEXT,
    reporter_fingerprint  TEXT,
    evidence_hash         TEXT,
    status                VARCHAR(32) NOT NULL,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload_json          JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS wallets (
    wallet_id           TEXT PRIMARY KEY,
    owner_label         VARCHAR(140) NOT NULL,
    balance_minor_mxn   BIGINT NOT NULL CHECK (balance_minor_mxn >= 0),
    offline_trips_used  SMALLINT NOT NULL DEFAULT 0,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ledger_transactions (
    id                  TEXT PRIMARY KEY,
    idempotency_key     VARCHAR(140) NOT NULL UNIQUE,
    organization_id     TEXT,
    amount_minor_mxn    BIGINT NOT NULL CHECK (amount_minor_mxn > 0),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload_json        JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS psp_webhook_events (
    provider_event_id   VARCHAR(140) PRIMARY KEY,
    provider            VARCHAR(32) NOT NULL,
    event_type          VARCHAR(80) NOT NULL,
    processed_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload_hash        CHAR(64) NOT NULL
);

-- Fase 7A: Dispositivos físicos AVL (Teltonika / Queclink) y Comprobantes Fiscales CFDI 4.0 con RLS
CREATE TABLE IF NOT EXISTS avl_devices (
    imei                VARCHAR(16) PRIMARY KEY,
    vehicle_id          TEXT NOT NULL REFERENCES vehicles(id),
    organization_id     TEXT NOT NULL REFERENCES organizations(id),
    default_route_id    TEXT NOT NULL REFERENCES routes(id),
    vendor              VARCHAR(32) NOT NULL,
    model               VARCHAR(64) NOT NULL,
    protocol            VARCHAR(40) NOT NULL,
    device_token_hash   CHAR(64) NOT NULL,
    status              VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
    last_seen_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_avl_devices_org ON avl_devices(organization_id);

ALTER TABLE avl_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE avl_devices FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS erp_private_avl_devices_rls ON avl_devices;
CREATE POLICY erp_private_avl_devices_rls ON avl_devices
    USING (
        current_setting('app.current_role', true) IN ('StateAuthority', 'ControlCenterOperator')
        OR (
            current_setting('app.current_role', true) IN ('ConcessionaireAdmin', 'FleetSupervisor')
            AND NULLIF(current_setting('app.organization_id', true), '') IS NOT NULL
            AND organization_id = current_setting('app.organization_id', true)
        )
    );

CREATE TABLE IF NOT EXISTS cfdi_invoices (
    id                  TEXT PRIMARY KEY,
    uuid_fiscal         VARCHAR(40) NOT NULL UNIQUE,
    ledger_tx_id        TEXT NOT NULL UNIQUE REFERENCES ledger_transactions(id),
    organization_id     TEXT REFERENCES organizations(id),
    wallet_id           TEXT REFERENCES wallets(wallet_id),
    receptor_rfc        VARCHAR(13) NOT NULL,
    total_minor_mxn     BIGINT NOT NULL CHECK (total_minor_mxn > 0),
    status              VARCHAR(24) NOT NULL DEFAULT 'STAMPED',
    stamped_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload_json        JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_cfdi_invoices_org ON cfdi_invoices(organization_id) WHERE organization_id IS NOT NULL;

ALTER TABLE cfdi_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE cfdi_invoices FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_cfdi_rls ON cfdi_invoices;
CREATE POLICY tenant_isolation_cfdi_rls ON cfdi_invoices
    USING (
        current_setting('app.current_role', true) = 'StateAuthority'
        OR (
            current_setting('app.current_role', true) IN ('ConcessionaireAdmin', 'FleetSupervisor')
            AND NULLIF(current_setting('app.organization_id', true), '') IS NOT NULL
            AND organization_id = current_setting('app.organization_id', true)
        )
        OR (
            organization_id IS NULL
            AND wallet_id IS NOT NULL
        )
    );

-- Fase 7C y Fase 8A: Suscripciones Web Push VAPID y Liquidaciones Financieras ERP con RLS Estricto
CREATE TABLE IF NOT EXISTS web_push_subscriptions (
    id                  TEXT PRIMARY KEY,
    endpoint            TEXT NOT NULL,
    p256dh              TEXT NOT NULL,
    auth_secret         TEXT NOT NULL,
    stop_id             VARCHAR(80) NOT NULL,
    route_id            TEXT NOT NULL REFERENCES routes(id),
    threshold_seconds   INTEGER NOT NULL DEFAULT 180,
    citizen_alias       VARCHAR(80),
    active              BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_web_push_route_active ON web_push_subscriptions(route_id) WHERE active = TRUE;

CREATE TABLE IF NOT EXISTS mobile_push_registrations (
    id                    TEXT PRIMARY KEY,
    device_id             VARCHAR(128) NOT NULL,
    platform              VARCHAR(16) NOT NULL CHECK (platform IN ('EXPO', 'FCM', 'APNS')),
    push_token            TEXT NOT NULL,
    stop_id               VARCHAR(80) NOT NULL,
    route_id              TEXT NOT NULL REFERENCES routes(id),
    threshold_seconds     INTEGER NOT NULL DEFAULT 180,
    citizen_alias         VARCHAR(80),
    voice_alerts_enabled  BOOLEAN NOT NULL DEFAULT FALSE,
    active                BOOLEAN NOT NULL DEFAULT TRUE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_mobile_push_route_active ON mobile_push_registrations(route_id) WHERE active = TRUE;

CREATE TABLE IF NOT EXISTS concessionaire_settlements (
    id                      TEXT PRIMARY KEY,
    folio                   VARCHAR(48) NOT NULL UNIQUE,
    idempotency_key         VARCHAR(140) NOT NULL UNIQUE,
    organization_id         TEXT NOT NULL REFERENCES organizations(id),
    period_date             DATE NOT NULL,
    net_payable_minor_mxn   BIGINT NOT NULL CHECK (net_payable_minor_mxn > 0),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload_json            JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_settlements_org_date ON concessionaire_settlements(organization_id, period_date DESC);

ALTER TABLE concessionaire_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE concessionaire_settlements FORCE ROW LEVEL SECURITY;

-- INVARIANTE 1: Bloqueo SQL RLS total ante MunicipalAuthority para liquidaciones financieras privadas
DROP POLICY IF EXISTS erp_private_settlements_rls ON concessionaire_settlements;
CREATE POLICY erp_private_settlements_rls ON concessionaire_settlements
    USING (
        current_setting('app.current_role', true) = 'StateAuthority'
        OR (
            current_setting('app.current_role', true) IN ('ConcessionaireAdmin', 'FleetSupervisor')
            AND NULLIF(current_setting('app.organization_id', true), '') IS NOT NULL
            AND organization_id = current_setting('app.organization_id', true)
        )
    );

CREATE TABLE IF NOT EXISTS erp_settled_tx_links (
    ledger_tx_id        TEXT PRIMARY KEY REFERENCES ledger_transactions(id),
    settlement_id       TEXT NOT NULL REFERENCES concessionaire_settlements(id),
    settled_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Privilegios mínimos para el rol aplicativo NOBYPASSRLS
GRANT USAGE ON SCHEMA public, audit TO eden_app_runtime;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO eden_app_runtime;
GRANT SELECT, INSERT ON audit.immutable_events TO eden_app_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA audit TO eden_app_runtime;
