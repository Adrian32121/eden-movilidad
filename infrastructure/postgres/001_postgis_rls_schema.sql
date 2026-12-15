-- ============================================================================
-- EDEN MOVILIDAD — ESQUEMA PRODUCTIVO POSTGRESQL 17 + POSTGIS 3.5 + RLS
-- Despliegue objetivo: Regiones en territorio mexicano (AWS mx-central-1 / Azure mexicocentral)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS ltree;

-- Rol aplicativo sin privilegio BYPASSRLS para garantizar aislamiento multiempresa
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eden_app_runtime') THEN
    CREATE ROLE eden_app_runtime LOGIN NOINHERIT NOBYPASSRLS;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS jurisdictions (
    id                  TEXT PRIMARY KEY,
    parent_id           TEXT REFERENCES jurisdictions(id),
    slug                VARCHAR(64) NOT NULL UNIQUE,
    name                VARCHAR(160) NOT NULL,
    inegi_code          VARCHAR(16) NOT NULL,
    level               VARCHAR(24) NOT NULL CHECK (level IN ('STATE', 'REGION', 'MUNICIPALITY')),
    region_code         VARCHAR(40) NOT NULL,
    hierarchy_path      ltree NOT NULL,
    boundary            GEOGRAPHY(MultiPolygon, 4326),
    center_point        GEOGRAPHY(Point, 4326) NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_jurisdictions_path ON jurisdictions USING GIST (hierarchy_path);
CREATE INDEX IF NOT EXISTS ix_jurisdictions_center ON jurisdictions USING GIST (center_point);

CREATE TABLE IF NOT EXISTS organizations (
    id                  TEXT PRIMARY KEY,
    jurisdiction_id     TEXT NOT NULL REFERENCES jurisdictions(id),
    hierarchy_path      ltree NOT NULL,
    legal_name          VARCHAR(220) NOT NULL,
    trade_name          VARCHAR(140) NOT NULL,
    rfc                 VARCHAR(13) NOT NULL UNIQUE,
    concession_code     VARCHAR(64) NOT NULL UNIQUE,
    org_type            VARCHAR(40) NOT NULL,
    status              VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_organizations_path ON organizations USING GIST (hierarchy_path);

CREATE TABLE IF NOT EXISTS vehicles (
    id                  TEXT PRIMARY KEY,
    organization_id     TEXT NOT NULL REFERENCES organizations(id),
    jurisdiction_id     TEXT NOT NULL REFERENCES jurisdictions(id),
    hierarchy_path      ltree NOT NULL,
    economic_number     VARCHAR(32) NOT NULL,
    license_plate       VARCHAR(20) NOT NULL UNIQUE,
    vehicle_type        VARCHAR(40) NOT NULL,
    passenger_capacity  SMALLINT NOT NULL,
    is_accessible       BOOLEAN NOT NULL DEFAULT FALSE,
    has_c5_panic_kit    BOOLEAN NOT NULL DEFAULT TRUE,
    year_model          SMALLINT NOT NULL,
    status              VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
    UNIQUE (organization_id, economic_number)
);

ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicles FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_vehicles ON vehicles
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

CREATE SCHEMA IF NOT EXISTS audit;

CREATE TABLE IF NOT EXISTS audit.immutable_events (
    event_id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at_utc     TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    actor_user_id       TEXT NOT NULL,
    actor_role          VARCHAR(40) NOT NULL,
    organization_id     TEXT NULL,
    action_code         VARCHAR(80) NOT NULL,
    target_entity_type  VARCHAR(60) NOT NULL,
    target_entity_id    VARCHAR(100) NOT NULL,
    summary_json        JSONB NOT NULL,
    prev_entry_hash     CHAR(64) NOT NULL,
    entry_hash          CHAR(64) NOT NULL
);

CREATE OR REPLACE FUNCTION audit.prevent_audit_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Operación prohibida: audit.immutable_events es estrictamente append-only.';
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_audit_guard ON audit.immutable_events;
CREATE TRIGGER trg_immutable_audit_guard
BEFORE UPDATE OR DELETE OR TRUNCATE ON audit.immutable_events
FOR EACH STATEMENT EXECUTE FUNCTION audit.prevent_audit_mutation();
