# Contratos de Interfaz, Datos y Tiempo Real — Eden Movilidad

**Versión:** `1.0.0-draft` (Base para congelamiento en Fase 2)  
**Especificación detallada:** Véase [01-architecture-and-contracts.md](./01-architecture-and-contracts.md) para DDL completo y esquemas JSON exhaustivos.

---

## 1. Principios de Diseño de Contratos

1. **Versionado explícito:** Todas las rutas HTTP públicas y operativas residen bajo `/api/v1/`.
2. **Estándar de errores:** Respuestas de error uniformes bajo **RFC 9457 (`application/problem+json`)** sin exposición de trazas internas de servidor.
3. **Identificadores ordenables:** Todas las entidades utilizan **`UUIDv7`** (`Guid.CreateVersion7()` en `.NET 10`) para preservar localidad temporal en índices B-Tree sin exponer secuencias enteras predecibles (defensa anti-BOLA).
4. **Aislamiento implícito por Token:** Ningún endpoint de concesionario recibe `organizationId` como parámetro confiable del cliente; el alcance se resuelve exclusivamente desde los claims firmados del JWT y se refuerza con `FORCE ROW LEVEL SECURITY` en PostgreSQL.
5. **Coordenadas y Tiempo:** Todas las coordenadas se expresan en grados decimales **WGS84 (`EPSG:4326`)** `[latitude, longitude]` en JSON y `[longitude, latitude]` en objetos GeoJSON estándar; todas las marcas temporales viajan en **ISO-8601 UTC (`Z`)**.

---

## 2. Resumen de Superficies REST (`/api/v1`)

| Dominio | Prefijo | Endpoints Clave | Autenticación y Alcance |
| :--- | :--- | :--- | :--- |
| **Autenticación y Dispositivos** | `/api/v1/auth` | `POST /login`, `POST /refresh`, `POST /device-bind`, `POST /logout` | JWT asimétrico (5–15 min) + Refresh Token rotativo con revocación de familia + MFA obligatorio en roles gubernamentales/admin. |
| **Gobernanza Territorial** | `/api/v1/jurisdictions` | `GET /`, `POST /` | Lectura pública de catálogo territorial; escritura exclusiva `GOV_STATE_ADMIN`. |
| **Concesionarios y Empresas** | `/api/v1/organizations` | `GET /`, `POST /`, `PATCH /{orgId}/status` | Autoridad estatal audita su territorio; concesionario solo visualiza su propia organización. |
| **Rutas y Derroteros** | `/api/v1/routes` | `GET /`, `GET /{routeId}/shapes`, `POST /`, `PUT /{routeId}/shapes/{shapeId}` | Lectura pública cacheable (`ETag`); edición exclusiva de autoridad reguladora. |
| **Paradas y Terminales** | `/api/v1/stops` | `GET /nearby`, `POST /` | Búsqueda espacial pública `ST_DWithin`; alta de paradas públicas (`GOV`) o bases propias (`ORG`). |
| **Flota y Operadores** | `/api/v1/vehicles`, `/api/v1/operators` | `GET /`, `POST /`, `GET /vehicles/live` | Aislado por RLS según `organization_id` o `jurisdiction_path` (`ltree`). |
| **Jornadas / Despacho** | `/api/v1/shifts` | `POST /start`, `POST /{shiftId}/end` | Garantiza unicidad (`1 vehículo = 1 turno activo`, `1 operador = 1 turno activo`). |
| **Ingesta y Auditoría GPS** | `/api/v1/telemetry` | `POST /batch`, `GET /replay` | Ingesta GZIP idempotente (`X-Idempotency-Key`, lotes de 1–200 puntos, soporte offline `wasBufferedOffline`); replay forense paginado. |
| **Arribos Ciudadanos (ETA)** | `/api/v1/public/stops` | `GET /{stopId}/arrivals` | Acceso ciudadano 100% anónimo, caché de corta vida (3–5 s) en Redis. |
| **Incidentes y Alertas** | `/api/v1/incidents` | `POST /`, `PATCH /{incidentId}/resolve` | Botón de pánico, desvíos, bloqueos viales y anomalías de integridad GPS. |
| **Interoperabilidad Abierta** | `/api/v1/gtfs/{slug}` | `GET /static.zip`, `GET /realtime/{feedType}.pb` | Estándar oficial GTFS Estático y GTFS-Realtime v2.0 (`vehicle-positions`, `trip-updates`, `service-alerts`). |

---

## 3. Contrato WebSocket en Tiempo Real (SignalR `/hubs/mobility`)

### Suscripción Segmentada
- `jur:{jurisdictionId}` — Monitoreo estatal o municipal autorizado.
- `org:{organizationId}` — Centro de despacho de empresa concesionaria.
- `route:{routeId}:{directionId}` — Seguimiento ciudadano y operativo de un derrotero específico.
- `stop:{stopId}` — Tableros de próximos arribos por parada.
- `geo:{geohash6}` — Unidades visibles en el cuadrante cartográfico activo (máximo 16 celdas por cliente público).

### Eventos Emitidos por Servidor
1. **`VehiclePositionUpdated`**: Posición cruda y proyectada sobre ruta (`snappedLatitude`, `snappedLongitude`), velocidad, rumbo, progreso lineal y frescura de señal (`LIVE` / `SIGNAL_DELAYED`). Sin PII del conductor en canales públicos.
2. **`EtaUpdated`**: Vector de predicciones por parada futura con `etaSeconds`, `uncertaintySeconds` y nivel de confianza (`HIGH_LIVE_TRAFFIC` / `HISTORICAL_PROFILE`), filtrado con histéresis para evitar oscilaciones erráticas.
3. **`IncidentAlert`**: Alertas operativas (`visibilityScope: "OPERATIONAL_ONLY"` para pánico, desvío o fraude GPS; `visibilityScope: "PUBLIC_SERVICE"` para contingencias viales ciudadanas).

---

## 4. Contrato de Sincronización Offline-First (`POST /api/v1/telemetry/batch`)

- **Persistencia local obligatoria:** La app del operador escribe cada lectura en SQLite (`WAL`) antes de intentar red.
- **Tolerancia a fallos parciales:** El servidor devuelve `200 OK` confirmando `highestAckedClientSeq` y detallando en `rejectedPoints[]` cualquier punto individual corrupto (`dropFromClientQueue: true`) para jamás bloquear la cola FIFO del dispositivo.
- **Separación temporal:** Muestras con antigüedad `> 45 s` respecto al reloj del servidor se etiquetan `is_backfill = true`, insertándose directamente en el historial particionado de PostGIS sin sobrescribir la posición viva más reciente en Redis.
