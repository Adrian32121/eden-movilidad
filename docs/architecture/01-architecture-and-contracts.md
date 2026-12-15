# EDEN MOVILIDAD — Documento de Arquitectura Preliminar y Contratos Técnicos (FASE 2)

**Clasificación:** Especificación de Arquitectura e Interoperabilidad (Contracts-First)  
**Alcance Territorial Inicial:** Estado de México (ZMVM, Valle de Toluca, corredores intermunicipales), extensible a múltiples entidades federativas y municipios.  
**Versión:** `2.0.0-preliminar`

---

## Panorama Arquitectónico de Alto Nivel

```mermaid
flowchart LR
    subgraph Edge["Borde Operativo y Ciudadano"]
        OpApp["App Operador (Expo CNG + SQLite WAL)"]
        AvlHw["Hardware AVL Opcional (Gateway TCP/HTTP)"]
        CitApp["App Ciudadana (Expo CNG)"]
        WebConsole["Centro de Control y Despacho (React 19 + MapLibre + Deck.gl)"]
        ExtGov["Sistemas Externos / Mapas Públicos (Consumidores GTFS-RT)"]
    end

    subgraph ApiTier["Capa de Servicios (.NET 10 LTS)"]
        Gateway["ASP.NET Core 10 REST API (OpenAPI 3.1 + RateLimiter)"]
        Channel["BoundedChannel<TelemetryEnvelope> (Buffer en Memoria)"]
        BatchWorker["TelemetryBatchProcessor (BackgroundService)"]
        EtaEngine["Motor de ETA y Geocercas (BackgroundService)"]
        SignalRHub["SignalR MobilityHub (/hubs/mobility)"]
        GtfsPub["Publicador GTFS Estático y GTFS-RT (.pb)"]
    end

    subgraph DataTier["Capa de Datos y Mensajería"]
        Redis["Redis 7.4+ (GEO, Hot State, Idempotencia, Backplane Pub/Sub)"]
        PostGIS["PostgreSQL 17 + PostGIS 3.5 (RLS Multi-Tenant + Particiones Temporales)"]
        ObjStore["Object Storage / CDN (Protomaps .pmtiles + Archivos GTFS .zip)"]
    end

    OpApp -->|"POST /api/v1/telemetry/batch (GZIP)"| Gateway
    AvlHw -->|"POST /api/v1/telemetry/batch"| Gateway
    Gateway -->|"Validación JWT + Idempotencia (<2 ms)"| Channel
    Channel -->|"Drenado por micro-lotes (250 ms / 500 pts)"| BatchWorker
    BatchWorker -->|"Pipeline: GEOADD + HSET Hot State"| Redis
    BatchWorker -->|"NpgsqlBinaryImporter (COPY binario)"| PostGIS
    BatchWorker -->|"Eventos de posición filtrados"| EtaEngine
    EtaEngine -->|"ST_LineLocatePoint + EWMA + Histéresis"| PostGIS
    EtaEngine -->|"Publicación tiempo real"| Redis
    Redis <-->|"Backplane Pub/Sub"| SignalRHub
    SignalRHub ==>|"WebSockets (VehiclePosition, ETA, Alerts)"| WebConsole
    SignalRHub ==>|"WebSockets"| CitApp
    PostGIS --> GtfsPub
    Redis --> GtfsPub
    GtfsPub -->|"Feeds Protobuf cada 5-10s"| ExtGov
    ObjStore -->|"HTTP Range Requests (Vector Tiles)"| WebConsole
    ObjStore -->|"HTTP Range Requests"| CitApp
```

---

## 1. Evaluación y Justificación Tecnológica

### 1.1 Backend: C# 14 con ASP.NET Core sobre `.NET 10.0 (LTS)`

#### Decisión de Runtime: `.NET SDK 10.0.300 (LTS)` frente a `.NET SDK 9.0.314 (STS)`
En la estación de construcción coexisten `.NET 9.0.314` y `.NET 10.0.300`. **Se establece obligatoriamente `net10.0` (`.NET 10 LTS`) como Target Framework de producción** por razones normativas, de seguridad institucional y técnicas:

| Criterio | `.NET 9.0 (9.0.314)` | `.NET 10.0 (10.0.300)` — **SELECCIONADO** |
| :--- | :--- | :--- |
| **Política de Ciclo de Vida** | **STS** (Standard Term Support). Fin de soporte oficial: **noviembre de 2026**. | **LTS** (Long Term Support). Soporte oficial y parches CVE hasta **noviembre de 2028**. |
| **Cumplimiento Gubernamental** | No elegible para operación pública continua al carecer de ventana vigente de parches de seguridad críticos. | Cumple auditorías de infraestructura pública estatal, licitaciones multianuales y políticas de gestión de vulnerabilidades. |
| **Contratos OpenAPI** | Soporte inicial OpenAPI 3.0. | Soporte nativo de **OpenAPI 3.1** (compatible con JSON Schema Draft 2020-12) en `Microsoft.AspNetCore.OpenApi`. |
| **Rendimiento y Memoria** | Base sólida de Kestrel/JIT. | Mejoras en escape analysis/stack allocation en JIT, `System.Text.Json` de cero asignaciones adicionales, `HybridCache` maduro y `Npgsql 10` con soporte nativo optimizado para `NetTopologySuite`. |

#### Arquitectura de Ingesta Asíncrona por Lotes (`System.Threading.Channels` + `BackgroundService`)
Con una flota objetivo de **5,000 a 30,000 unidades de transporte público** reportando cada `3–10 segundos` (más ráfagas de reconexión tras salir de zonas sin cobertura celular), abrir una transacción de base de datos por petición HTTP agotaría el pool de conexiones de PostgreSQL y degradaría los índices espaciales.

Se adopta un pipeline **Productor-Consumidor desacoplado en memoria**:
1. **Recepción Rápida (Productor HTTP)**: El controlador/endpoint minimalista autentica el JWT del dispositivo/turno, verifica la clave de idempotencia del lote en Redis (`SET telemetry:idem:{key} 1 NX EX 86400`), valida invariantes geométricas básicas y escribe el sobre (`TelemetryBatchEnvelope`) en un `Channel.CreateBounded<TelemetryBatchEnvelope>` (capacidad configurada p. ej. en `50,000` lotes, `SingleReader = false`, `SingleWriter = false`). Si el canal alcanza el 95% de contrapresión, responde `429 Too Many Requests` con cabecera `Retry-After: 5`, activando el backoff de la cola SQLite móvil sin perder un solo punto. Tiempo de respuesta HTTP: **`< 3 ms`**.
2. **Drenado Vectorizado (Consumidor `BackgroundService`)**: Un grupo de workers drenan el canal agrupando hasta **`500` posiciones** o al cumplirse una ventana máxima de **`250 ms`** (lo que ocurra primero):
   - **Ruta Caliente (Redis Pipeline)**: Ejecuta un script Lua atómico por unidad que compara `deviceTimestamp` contra el último timestamp conocido. Solo si el punto es más reciente (`LIVE`), actualiza `GEOADD`, el hash `vehicle:state:{vehicleId}` y dispara la notificación hacia el motor de ETA y SignalR. Si es un punto rezagado (`BACKFILL` de zona sin señal), omite sobrescribir el estado vivo en Redis.
   - **Ruta Fría/Histórica (PostgreSQL Binary COPY)**: Inserta el micro-lote completo en la tabla particionada `telemetry_positions` usando **`NpgsqlBinaryImporter` (`COPY ... FROM STDIN (FORMAT BINARY)`)**, logrando tasas sostenidas superiores a `80,000 filas/segundo` en una sola instancia primaria sin overhead de seguimiento de entidades de EF Core.

#### Tiempo Real Escalable: SignalR + Redis Backplane
- Los nodos de ASP.NET Core se despliegan **100% sin estado (stateless)**.
- `Microsoft.AspNetCore.SignalR.StackExchangeRedis` sincroniza los grupos de suscripción entre réplicas de API.
- Los clientes conectan mediante WebSockets puros (`skipNegotiation: true`) con compresión de payload y *throttling* de difusión por canal (máximo 1 actualización cada `2 s` por vehículo para clientes ciudadanos, y tiempo real íntegro para consolas de despacho y emergencia).

---

### 1.2 Capa de Datos: PostgreSQL 17 + PostGIS 3.5 y Redis 7.4+

#### PostgreSQL 17 + PostGIS 3.5 (Verdad Operativa, Geoespacial e Histórica)
- **Modelo Espacial Dual (`GEOGRAPHY` + Proyección Métrica Local)**:
  - Todas las coordenadas canónicas se almacenan en **`GEOGRAPHY(Point, 4326)`** y **`GEOGRAPHY(LineString, 4326)`** (elipsoide WGS84). Esto garantiza distancias métricas exactas en todo el territorio nacional sin distorsión por latitud o altitud (crucial entre el Valle de Toluca a ~2,660 msnm y el Valle de México a ~2,240 msnm).
  - En la tabla `route_shapes`, se mantiene una columna generada `path_utm GEOMETRY(LineString, 32614)` (UTM Zona 14N, que cubre el Estado de México) indexada con **GiST**, permitiendo ejecutar proyecciones lineales `ST_LineLocatePoint` y `ST_Azimuth` en microsegundos con precisión centimétrica.
- **Estrategia de Índices**:
  - **GiST (`USING GIST`)** sobre columnas espaciales de paradas, trazos de rutas, polígonos jurisdiccionales y particiones activas de telemetría.
  - **BRIN (`Block Range Index`)** sobre `recorded_at` en las particiones históricas de `telemetry_positions` (un índice BRIN ocupa `< 1%` del tamaño de un B-Tree en series temporales ordenadas por inserción).
  - **B-Tree compuesto** sobre `(vehicle_id, recorded_at DESC)` y `(shift_id, recorded_at DESC)` para reconstrucción instantánea de recorridos por unidad o turno.
- **Particionamiento Declarativo por Rango Temporal**:
  - `telemetry_positions` se declara como `PARTITION BY RANGE (recorded_at)` con particiones **semanales** gestionadas automáticamente por `pg_partman` (pre-creación con 4 semanas de anticipación).
  - Ciclo de retención: **0–30 días** en almacenamiento NVMe primario; **31–365 días** desacoplados (`DETACH PARTITION CONCURRENTLY`) y comprimidos en Parquet/GeoParquet sobre Object Storage para auditorías forenses de movilidad sin encarecer la base transaccional.

#### Redis 7.4+ (Estado Caliente y Coordinación Distribuida)
1. **Índice Geoespacial Vivo**: `GEOADD geo:live:{jurisdictionId} <lon> <lat> <vehicleId>` y `GEOSEARCH ... BYBOX / BYRADIUS` para responder consultas de unidades cercanas en `< 1 ms` sin tocar PostgreSQL.
2. **Estado Caliente de Flota**: Hash `vehicle:state:{vehicleId}` (posición, rumbo, velocidad, turno, ruta, batería, timestamp) con `EXPIRE 300s` + conjunto ordenado `vehicles:heartbeat` (`ZADD` con epoch timestamp) para detectar unidades desconectadas.
3. **Control de Idempotencia y Deduplicación**: Claves `telemetry:idem:{idempotencyKey}` con TTL de 24 horas.
4. **Rate Limiting Distribuido**: Ventanas deslizantes para APIs públicas ciudadanas y protección por `deviceId` en ingesta.
5. **Backplane Pub/Sub**: Distribución horizontal de mensajes de `MobilityHub`.

---

### 1.3 Frontend Web: React 19 + TypeScript + Vite + Tailwind CSS + MapLibre GL JS

- **Soberanía Cartográfica y Costo Cero por Vista (`MapLibre GL JS` + `Protomaps PMTiles` + `OpenStreetMap`)**:
  - Las plataformas comerciales (Google Maps Platform, Mapbox GL comercial) penalizan con tarifas por carga de mapa y por llamada de matriz de distancia, volviéndose financieramente inviables cuando cientos de operadores de monitoreo y cientos de miles de ciudadanos abren el mapa diariamente.
  - Con **Protomaps PMTiles**, el recorte cartográfico vectorial de OpenStreetMap (Estado de México + CDMX + estados colindantes) se compila en un archivo único `.pmtiles` (~450 MB) alojado en Object Storage institucional con CDN. **MapLibre GL JS** consume únicamente las teselas necesarias mediante **HTTP Range Requests (`206 Partial Content`)**, sin servidor de teselas dinámico y con costo marginal prácticamente nulo.
- **Renderizado Masivo a 60 FPS (`Deck.gl` Interleaved)**:
  - Para pantallas normales (< 300 unidades por ruta), las capas nativas GeoJSON/Symbol de MapLibre son suficientes.
  - Para el **Centro Estatal de Supervisión** (5,000+ unidades activas simultáneas, mapas de calor de saturación y vectores de velocidad), se monta `MapboxOverlay` (`@deck.gl/mapbox`) en modo `interleaved: true` sobre el contexto WebGL2 de MapLibre. Los buffers de posiciones se actualizan fuera del ciclo de reconciliación de React mediante interpolación lineal entre timestamps (`requestAnimationFrame`), sosteniendo **60 FPS constantes**.

---

### 1.4 Mobile (Conductores y Ciudadanos): Evaluación Arquitectónica y Diseño Resiliente

#### Matriz Comparativa de Stack Móvil

| Dimensión Técnica | **React Native + Expo (CNG / Development Builds)** — **SELECCIONADO** | React Native Bare (CLI Tradicional) | Flutter (Dart) |
| :--- | :--- | :--- | :--- |
| **Unificación con Web y Contratos** | **Total**: Comparte paquetes TypeScript, esquemas Zod, clientes OpenAPI y lógica geoespacial (`packages/*`) en el monorepo. | Total a nivel TS, pero aislado en configuración nativa. | **Nula**: Obliga a duplicar modelos, validadores y SDKs en Dart, dividiendo al equipo de ingeniería. |
| **Acceso Nativo (Foreground Service / SQLite)** | **Completo**: *Continuous Native Generation (`expo prebuild`)* + *Expo Config Plugins* + *Expo Modules API* (Kotlin/Swift puro sin puentes lentos). | Completo, pero manteniendo manualmente archivos `build.gradle`, `AndroidManifest.xml` y `Podfile`. | Completo vía Platform Channels / FFI. |
| **Mantenibilidad a Largo Plazo** | **Alta**: Las carpetas `android/` e `ios/` son artefactos efímeros regenerables; actualizaciones de SDK limpias y deterministas. | **Baja**: Dolor crónico de *merge conflicts* en proyectos Xcode/Gradle en cada actualización anual de Android/iOS. | **Media-Alta**: Buen tooling, pero curva y ecosistema separado del frontend web. |
| **Actualizaciones Operativas** | Soporte nativo para builds firmados reproducibles y parches OTA autohospedados (protocolo abierto Expo Updates) para correcciones de UI no nativas. | Requiere integración manual de terceros. | Sin parches OTA de lógica Dart estándar sin herramientas propietarias externas. |

#### Solución Técnica para Rastreo GPS Ininterrumpido en Segundo Plano (App Conductor)
El rastreo móvil en transporte público falla si se depende de APIs de geolocalización de primer plano, ya que Android (especialmente capas OEM como Xiaomi HyperOS/MIUI, Samsung OneUI y Motorola comunes en el Edomex) suspende procesos en minutos. Se diseña de la siguiente manera:

1. **Android (`Foreground Service` dedicado)**:
   - Declaración explícita de permisos `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE` y `FOREGROUND_SERVICE_LOCATION` (obligatorio en Android 14/15+).
   - Al iniciar turno (`POST /api/v1/shifts/start`), se levanta un servicio en primer plano con `foregroundServiceType="location"` acompañado de una **notificación persistente no descartable** (`setOngoing(true)`) que muestra ruta activa, estado de enlace ("En línea" / "Guardando sin red: N pts") y botón rápido de alerta de emergencia.
   - Integración de `FusedLocationProviderClient` nativo (o `LocationManager` GNSS puro en dispositivos sin GMS) más asistente de onboarding en el primer inicio de turno que verifica y solicita `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`.
2. **iOS (`Background Location` Automotriz)**:
   - Configuración mediante Config Plugin de `UIBackgroundModes: ["location", "fetch"]`.
   - `CLLocationManager` configurado con `activityType = .automotiveNavigation`, `allowsBackgroundLocationUpdates = true`, `pausesLocationUpdatesAutomatically = false` (evita que iOS apague el GPS en congestionamientos severos de Periférico Norte o Vía Morelos) y `showsBackgroundLocationIndicator = true`.

#### Muestreo Adaptativo Cinemático (Velocidad + Acelerómetro)
Para que una jornada de `10 a 14 horas` no agote teléfonos de gama media-baja ni sature el plan de datos móviles, el recolector local ejecuta una máquina de estados de 3 niveles:

| Estado Cinemático | Condición de Entrada | Frecuencia GPS | Intervalo de Envío | Justificación |
| :--- | :--- | :--- | :--- | :--- |
| **`APPROACH_OR_TURN`** | Distancia a próxima parada `< 150 m` **O** cambio de rumbo `Δθ > 15°` | `2–3 s` (`High Accuracy`) | `5 s` | Captura exacta de llegada/salida de parada (*dwell time*) y giros de intersección para *snap-to-route*. |
| **`CRUISE`** | Velocidad `> 12 km/h` en tramo recto | `5 s` (`Balanced/High`) | `10 s` (lote de 2 pts) | Resolución espacial de ~35–70 m entre muestras, óptima para ETA con mitad de consumo de radio celular. |
| **`STATIONARY_DWELL`** | Velocidad `< 2.5 km/h` **Y** varianza RMS de acelerómetro `< 0.04 g` durante `≥ 60 s` (base, encierro o bloqueo total) | `30 s` (degrada receptor GNSS) | `30 s` (heartbeat ligero) | Ahorra hasta 70% de batería en bases/terminales. El acelerómetro permanece escuchando a bajo consumo (`20 Hz`) y **despierta el GPS a modo `CRUISE` en `< 300 ms`** al detectar arranque del vehículo. |

#### Cola Local SQLite (`Store-and-Forward`) para Zonas sin Cobertura en el Estado de México
Tramos reales del Estado de México (Sierra de Guadalupe, Huixquilucan–La Marquesa, Nicolás Romero, zonas periféricas de Chalco, Zumpango o pasos deprimidos) presentan pérdida intermitente o total de red celular:
- **Escritura Primero en Disco (`Disk-First Outbox`)**: Ninguna lectura GPS se envía directamente por HTTP desde el callback del sensor. Cada lectura se inserta síncronamente en `expo-sqlite` configurado con `PRAGMA journal_mode = WAL;` y `PRAGMA synchronous = NORMAL;`.
- **Esquema Local `telemetry_outbox`**: `(local_seq INTEGER PRIMARY KEY AUTOINCREMENT, point_uuid TEXT UNIQUE, shift_id TEXT, payload_json TEXT, recorded_at_ms INTEGER, sync_state INTEGER DEFAULT 0, retry_count INTEGER DEFAULT 0)`.
- **Sincronizador Resiliente**: Un worker local observa el estado de red. Cuando hay conectividad, toma bloques `FIFO` de hasta **`100` registros** (`sync_state = 0`), los marca en vuelo (`sync_state = 1`), genera un `idempotencyKey = sha256(shiftId + firstSeq + lastSeq)` determinista, comprime el cuerpo en GZIP y lo envía a `POST /api/v1/telemetry/batch`.
- Solo al recibir `200 OK` del servidor elimina (`DELETE WHERE local_seq BETWEEN ...`) los puntos confirmados. Ante corte de red o timeout, revierte `sync_state = 0` y aplica *exponential backoff con full jitter* (`1s, 2s, 4s ... máx 30s`). Capacidad local: **> 100,000 puntos (< 25 MB en SQLite)**, equivalente a varios días continuos sin red sin pérdida de trazabilidad.

---

### 1.5 Estándares Abiertos: GTFS Estático y GTFS-Realtime v2.0

Eden Movilidad incorpora interoperabilidad nativa desde su núcleo de datos (no como parche posterior):
- **GTFS Estático (`application/zip`)**: Generador e importador transaccional por jurisdicción o corredor (`agency.txt`, `stops.txt`, `routes.txt`, `trips.txt`, `stop_times.txt`, `calendar.txt`, `calendar_dates.txt`, `shapes.txt`, `feed_info.txt`), publicado con cabecera `ETag` / `Last-Modified` en `/api/v1/gtfs/{jurisdictionSlug}/static.zip`.
- **GTFS-Realtime v2.0 (`application/x-protobuf` + vista `?format=json` para diagnóstico)**:
  - **`VehiclePositions`**: Posición filtrada, `trip_id` / `route_id`, `bearing`, `speed` (m/s), `current_stop_sequence`, `current_status` (`IN_TRANSIT_TO`, `STOPPED_AT`) y `occupancy_status`.
  - **`TripUpdates`**: Predicciones `StopTimeUpdate` con `arrival.time`, `arrival.delay` y `uncertainty` alimentadas directamente por el motor de ETA.
  - **`ServiceAlerts`**: Bloqueos viales, desvíos autorizados, contingencias meteorológicas o cierres de estaciones mapeados desde el dominio `Incidents`.

---

## 2. Modelo Multiempresa Jerárquico (Multi-Tenant)

### 2.1 Jerarquía Institucional y Operativa

El transporte público mexicano opera bajo un esquema de **regulación pública territorial** y **operación concesionada privada o paraestatal**. Un modelo SaaS plano de `tenant_id` único sería insuficiente porque una empresa concesionaria no debe ver a otra, pero el Municipio debe auditar su territorio y la Secretaría de Movilidad Estatal debe auditar todos los municipios y corredores.

```mermaid
flowchart TD
    State["Jurisdiction (STATE): Estado de México (SEMOV)"]
    Zone1["Jurisdiction (REGION): Zona Movilidad Valle de Toluca"]
    Zone2["Jurisdiction (REGION): Zona Movilidad Valle de México"]
    Mun1["Jurisdiction (MUNICIPALITY): Toluca"]
    Mun2["Jurisdiction (MUNICIPALITY): Ecatepec de Morelos"]

    OrgA["Organization (CONCESSIONAIRE): Autotransportes Xinantécatl S.A."]
    OrgB["Organization (BRT_CORRIDOR): Corredor Mexibús Línea II"]
    OrgC["Organization (CONCESSIONAIRE): Transportes Urbanos Ecatepec S.A."]

    State --> Zone1
    State --> Zone2
    Zone1 --> Mun1
    Zone2 --> Mun2

    Mun1 --> OrgA
    Zone2 --> OrgB
    Mun2 --> OrgC

    OrgA --> AssetsA["Flota A: Routes, Vehicles, Operators, Shifts"]
    OrgB --> AssetsB["Flota B: Routes, Vehicles, Operators, Shifts"]
    OrgC --> AssetsC["Flota C: Routes, Vehicles, Operators, Shifts"]
```

#### Reglas de Propiedad y Visibilidad por Dominio
1. **`Jurisdiction` (Árbol Jerárquico Territorial con `ltree`)**:
   - Modela niveles `STATE` -> `REGION` -> `MUNICIPALITY` mediante una ruta materializada `hierarchy_path` (ej. `edomex`, `edomex.zmvm`, `edomex.zmvm.ecatepec`) y su polígono geográfico oficial `boundary GEOGRAPHY(MultiPolygon, 4326)`.
2. **`Organization` (Concesionario / Operador de Corredor)**:
   - Adscrita a una `primary_jurisdiction_id` reguladora, con título de concesión, RFC, estado administrativo (`ACTIVE`, `SUSPENDED`, `UNDER_AUDIT`).
3. **Activos Compartidos vs. Activos Privados del Concesionario**:
   - **`Stops` (Paradas / Estaciones)**: Pueden ser infraestructura pública (`jurisdiction_id` definido, `owner_organization_id IS NULL`, utilizables por múltiples rutas/empresas) o bases/terminales privadas de una empresa (`owner_organization_id = UUID`).
   - **`Routes` (Rutas y Derroteros)**: Autorizadas por una `Jurisdiction`. Una ruta se vincula a una o más `Organizations` mediante `route_concessions` (en corredores compartidos) o directamente por `organization_id` en concesiones exclusivas.
   - **`Vehicles`, `Operators`, `Shifts`, `Telemetry`**: Pertenecen **estrictamente** a una `Organization` (`organization_id NOT NULL`) y heredan el `jurisdiction_id` del ámbito de operación para indexación rápida.

### 2.2 Aislamiento Defense-in-Depth (JWT + EF Core Filters + PostgreSQL RLS)

| Rol / Perfil | `scope_type` | Qué puede **Leer (Auditar)** | Qué puede **Escribir / Administrar** |
| :--- | :--- | :--- | :--- |
| **`GOV_STATE_ADMIN` / `GOV_AUDITOR`** | `JURISDICTION` (`edomex`) | Todas las jurisdicciones hijas (`edomex.*`), todos los concesionarios, rutas, turnos, telemetría e incidentes del estado. | Catálogo de jurisdicciones, alta/suspensión de concesiones, rutas oficiales, paradas públicas y alertas oficiales (`ServiceAlerts`). |
| **`GOV_MUNICIPAL_MONITOR`** | `JURISDICTION` (`edomex.zmvm.toluca`) | Concesionarios, rutas, paradas y unidades adscritas a su municipio o cuyas rutas intersectan su polígono municipal. | Alertas viales municipales y reportes de inspección local. |
| **`ORG_ADMIN` / `ORG_DISPATCHER`** | `ORGANIZATION` (`org_uuid`) | **Exclusivamente** sus propios vehículos, operadores, turnos, telemetría y las rutas/paradas donde tiene concesión activa. | Sus vehículos, asignación de operadores, apertura/cierre de despachos (`Shifts`) y atención de incidentes de su flota. |
| **`VEHICLE_OPERATOR`** | `OPERATOR` (`op_uuid` + `org_uuid`) | Sus turnos asignados, su trazo de ruta activo y alertas en su corredor. | Inicio/fin de su propio turno, envío de telemetría de su turno activo y botón de pánico/incidente. |
| **`CITIZEN_PUBLIC`** | `PUBLIC` | Rutas públicas activas, paradas, posiciones suavizadas de vehículos en servicio activo (sin datos personales del operador) y ETAs. | Reportes ciudadanos opcionales (calidad de servicio / saturación). |

**Aplicación en PostgreSQL (Row-Level Security — RLS)**:  
Cada conexión extraída del pool por ASP.NET Core ejecuta al abrir la unidad de trabajo:
```sql
SELECT set_config('app.scope_type', @scopeType, true),
       set_config('app.jurisdiction_path', @jurisdictionPath, true),
       set_config('app.organization_id', @organizationId, true);
```
Y las tablas operativas aplican políticas forzadas (`ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`):
```sql
CREATE POLICY tenant_isolation_vehicles ON vehicles
    USING (
        (current_setting('app.scope_type', true) = 'ORGANIZATION'
         AND organization_id = current_setting('app.organization_id', true)::uuid)
        OR
        (current_setting('app.scope_type', true) = 'JURISDICTION'
         AND jurisdiction_path <@ current_setting('app.jurisdiction_path', true)::ltree)
    );
```
Esto garantiza por diseño criptográfico y relacional que **ningún concesionario pueda jamás consultar ni modificar unidades de otro concesionario**, incluso ante un error humano en código C#.

---

## 3. Contratos Técnicos Preliminares (Contracts-First)

### 3.1 Esquema de Base de Datos Principal (PostgreSQL 17 + PostGIS 3.5)

#### Diagrama Entidad-Relación

```mermaid
erDiagram
    JURISDICTIONS ||--o{ JURISDICTIONS : "parent"
    JURISDICTIONS ||--o{ ORGANIZATIONS : "regulates"
    JURISDICTIONS ||--o{ ROUTES : "authorizes"
    JURISDICTIONS ||--o{ STOPS : "hosts"
    ORGANIZATIONS ||--o{ ROUTE_CONCESSIONS : "holds"
    ROUTES ||--o{ ROUTE_CONCESSIONS : "granted_via"
    ROUTES ||--|{ ROUTE_SHAPES : "has_variants"
    ROUTE_SHAPES ||--|{ ROUTE_STOPS : "orders"
    STOPS ||--o{ ROUTE_STOPS : "included_in"
    ORGANIZATIONS ||--o{ VEHICLES : "owns"
    ORGANIZATIONS ||--o{ OPERATORS : "employs"
    VEHICLES ||--o{ SHIFTS : "operates_in"
    OPERATORS ||--o{ SHIFTS : "drives"
    ROUTE_SHAPES ||--o{ SHIFTS : "follows"
    SHIFTS ||--o{ TELEMETRY_POSITIONS : "generates"
    SHIFTS ||--o{ INCIDENTS : "reports"
```

#### Definición DDL Preliminar de Tablas Nucleares

> **Nota sobre Identificadores:** Todos los `UUID` primarios utilizan **`UUIDv7`** (ordenados lexicográficamente por milisegundo Unix, generados con `Guid.CreateVersion7()` en .NET 10) para eliminar la fragmentación aleatoria de páginas en índices B-Tree.

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS ltree;

-- 1. JURISDICCIONES (Estado -> Región -> Municipio)
CREATE TABLE jurisdictions (
    id                  UUID PRIMARY KEY,
    parent_id           UUID REFERENCES jurisdictions(id),
    slug                VARCHAR(64) NOT NULL UNIQUE,          -- ej. 'edomex', 'edomex-toluca'
    name                VARCHAR(160) NOT NULL,
    level               VARCHAR(24) NOT NULL CHECK (level IN ('STATE', 'REGION', 'MUNICIPALITY')),
    hierarchy_path      ltree NOT NULL,                       -- ej. 'edomex.valle_toluca.toluca'
    timezone            VARCHAR(48) NOT NULL DEFAULT 'America/Mexico_City',
    boundary            GEOGRAPHY(MultiPolygon, 4326) NOT NULL,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX ix_jurisdictions_path ON jurisdictions USING GIST (hierarchy_path);
CREATE INDEX ix_jurisdictions_boundary ON jurisdictions USING GIST (boundary);

-- 2. ORGANIZACIONES / CONCESIONARIOS
CREATE TABLE organizations (
    id                      UUID PRIMARY KEY,
    jurisdiction_id         UUID NOT NULL REFERENCES jurisdictions(id),
    jurisdiction_path       ltree NOT NULL,                   -- Desnormalizado para RLS O(1)
    legal_name              VARCHAR(200) NOT NULL,
    trade_name              VARCHAR(120) NOT NULL,
    tax_id_rfc              VARCHAR(13) NOT NULL UNIQUE,
    concession_code         VARCHAR(64) NOT NULL UNIQUE,      -- Número de título SEMOV
    org_type                VARCHAR(24) NOT NULL CHECK (org_type IN ('CONCESSIONAIRE', 'BRT_CORRIDOR', 'PUBLIC_AGENCY')),
    concession_expires_at   DATE,
    status                  VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX ix_organizations_jur_path ON organizations USING GIST (jurisdiction_path);

-- 3. RUTAS Y TRAZOS GEOMÉTRICOS (GTFS routes + shapes)
CREATE TABLE routes (
    id                  UUID PRIMARY KEY,
    jurisdiction_id     UUID NOT NULL REFERENCES jurisdictions(id),
    short_name          VARCHAR(32) NOT NULL,                 -- ej. 'R-14', 'MXB-L2'
    long_name           VARCHAR(200) NOT NULL,                -- ej. 'Las Américas - La Quebrada'
    gtfs_route_type     SMALLINT NOT NULL DEFAULT 3,          -- 3 = Bus, 11 = Trolleybus, etc.
    color_hex           CHAR(6) NOT NULL DEFAULT '0F766E',
    text_color_hex      CHAR(6) NOT NULL DEFAULT 'FFFFFF',
    is_public           BOOLEAN NOT NULL DEFAULT TRUE,
    status              VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE route_concessions (
    route_id            UUID NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
    organization_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    granted_at          DATE NOT NULL,
    expires_at          DATE,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    PRIMARY KEY (route_id, organization_id)
);

CREATE TABLE route_shapes (
    id                  UUID PRIMARY KEY,
    route_id            UUID NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
    direction_id        SMALLINT NOT NULL CHECK (direction_id IN (0, 1)), -- 0 = Ida, 1 = Vuelta
    variant_code        VARCHAR(32) NOT NULL,                 -- ej. 'ORD-IDA', 'EXPR-IDA'
    headsign            VARCHAR(120) NOT NULL,
    path_geog           GEOGRAPHY(LineString, 4326) NOT NULL,
    -- Proyección UTM Zona 14N precalculada para ST_LineLocatePoint y ST_Distance ultrarrápidos
    path_utm            GEOMETRY(LineString, 32614) GENERATED ALWAYS AS (
                            ST_Transform(path_geog::geometry, 32614)
                        ) STORED,
    total_length_m      DOUBLE PRECISION GENERATED ALWAYS AS (
                            ST_Length(path_geog)
                        ) STORED,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX ix_route_shapes_geog ON route_shapes USING GIST (path_geog);
CREATE INDEX ix_route_shapes_utm  ON route_shapes USING GIST (path_utm);

-- 4. PARADAS Y SECUENCIA POR RUTA (GTFS stops + stop_times template)
CREATE TABLE stops (
    id                      UUID PRIMARY KEY,
    jurisdiction_id         UUID NOT NULL REFERENCES jurisdictions(id),
    owner_organization_id   UUID REFERENCES organizations(id), -- NULL = Parada pública compartida
    code                    VARCHAR(32) UNIQUE,
    name                    VARCHAR(160) NOT NULL,
    location                GEOGRAPHY(Point, 4326) NOT NULL,
    wheelchair_boarding     SMALLINT NOT NULL DEFAULT 0,       -- Estándar GTFS (0, 1, 2)
    is_terminal             BOOLEAN NOT NULL DEFAULT FALSE,
    is_active               BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX ix_stops_location ON stops USING GIST (location);

CREATE TABLE route_stops (
    route_shape_id          UUID NOT NULL REFERENCES route_shapes(id) ON DELETE CASCADE,
    stop_id                 UUID NOT NULL REFERENCES stops(id),
    sequence_order          INTEGER NOT NULL,
    distance_along_route_m  DOUBLE PRECISION NOT NULL,         -- Precalculado con ST_LineLocatePoint * total_length_m
    default_dwell_seconds   SMALLINT NOT NULL DEFAULT 20,
    PRIMARY KEY (route_shape_id, sequence_order),
    UNIQUE (route_shape_id, stop_id)
);

-- 5. VEHÍCULOS, OPERADORES Y TURNOS (SHIFTS)
CREATE TABLE vehicles (
    id                  UUID PRIMARY KEY,
    organization_id     UUID NOT NULL REFERENCES organizations(id),
    jurisdiction_path   ltree NOT NULL,
    economic_number     VARCHAR(32) NOT NULL,                  -- Número económico visible
    license_plate       VARCHAR(16) NOT NULL UNIQUE,
    vin                 VARCHAR(24) UNIQUE,
    vehicle_type        VARCHAR(24) NOT NULL CHECK (vehicle_type IN ('VAN_URVAN', 'MICROBUS', 'MIDIBUS', 'BUS_STANDARD', 'BRT_ARTICULATED')),
    passenger_capacity  SMALLINT NOT NULL,
    is_accessible       BOOLEAN NOT NULL DEFAULT FALSE,
    bound_device_id     VARCHAR(128),                          -- Hardware AVL o huella criptográfica móvil
    status              VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MAINTENANCE', 'DECOMMISSIONED')),
    UNIQUE (organization_id, economic_number)
);
CREATE INDEX ix_vehicles_org ON vehicles (organization_id);
CREATE INDEX ix_vehicles_jur_path ON vehicles USING GIST (jurisdiction_path);

CREATE TABLE operators (
    id                      UUID PRIMARY KEY,
    organization_id         UUID NOT NULL REFERENCES organizations(id),
    jurisdiction_path       ltree NOT NULL,
    user_account_id         UUID UNIQUE,                       -- Vínculo con tabla de identidad
    full_name               VARCHAR(160) NOT NULL,
    license_number          VARCHAR(48) NOT NULL,              -- Tarjetón / Licencia Transporte Público
    license_expires_at      DATE NOT NULL,
    status                  VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
);

CREATE TABLE shifts (
    id                  UUID PRIMARY KEY,
    organization_id     UUID NOT NULL REFERENCES organizations(id),
    jurisdiction_path   ltree NOT NULL,
    vehicle_id          UUID NOT NULL REFERENCES vehicles(id),
    operator_id         UUID NOT NULL REFERENCES operators(id),
    route_shape_id      UUID NOT NULL REFERENCES route_shapes(id),
    device_id           VARCHAR(128) NOT NULL,
    status              VARCHAR(24) NOT NULL CHECK (status IN ('ACTIVE', 'PAUSED', 'COMPLETED', 'ABORTED')),
    started_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at            TIMESTAMPTZ,
    start_odometer_km   DOUBLE PRECISION
);
-- Evita que un vehículo o un operador tengan dos turnos activos al mismo tiempo
CREATE UNIQUE INDEX ux_shifts_active_vehicle  ON shifts (vehicle_id)  WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX ux_shifts_active_operator ON shifts (operator_id) WHERE status = 'ACTIVE';

-- 6. HISTORIAL DE TELEMETRÍA GPS (PARTICIONADA POR RANGO TEMPORAL)
CREATE TABLE telemetry_positions (
    id                      UUID NOT NULL,
    recorded_at             TIMESTAMPTZ NOT NULL,              -- Clave de partición (timestamp del dispositivo validado)
    ingested_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    organization_id         UUID NOT NULL,
    jurisdiction_path       ltree NOT NULL,
    shift_id                UUID NOT NULL,
    vehicle_id              UUID NOT NULL,
    route_shape_id          UUID NOT NULL,
    position                GEOGRAPHY(Point, 4326) NOT NULL,
    speed_kmh               REAL NOT NULL,
    heading_deg             REAL NOT NULL,
    accuracy_m              REAL NOT NULL,
    hdop                    REAL,
    altitude_m              REAL,
    distance_along_route_m  DOUBLE PRECISION,                  -- Resultado del snap-to-route
    off_route_distance_m    REAL,                              -- Distancia perpendicular al trazo
    battery_level           REAL,
    is_mock_location        BOOLEAN NOT NULL DEFAULT FALSE,
    is_backfill             BOOLEAN NOT NULL DEFAULT FALSE,    -- TRUE si llegó diferido desde SQLite offline
    PRIMARY KEY (recorded_at, id)
) PARTITION BY RANGE (recorded_at);

-- Ejemplo de partición semanal gestionada por pg_partman:
CREATE TABLE telemetry_positions_2026_w50
    PARTITION OF telemetry_positions
    FOR VALUES FROM ('2026-12-07 00:00:00+00') TO ('2026-12-14 00:00:00+00');

CREATE INDEX ix_telemetry_2026_w50_brin_time ON telemetry_positions_2026_w50 USING BRIN (recorded_at);
CREATE INDEX ix_telemetry_2026_w50_veh_time  ON telemetry_positions_2026_w50 (vehicle_id, recorded_at DESC);
CREATE INDEX ix_telemetry_2026_w50_shift     ON telemetry_positions_2026_w50 (shift_id, recorded_at ASC);
CREATE INDEX ix_telemetry_2026_w50_geog      ON telemetry_positions_2026_w50 USING GIST (position);

-- 7. PERFIL DE VELOCIDAD POR SEGMENTO PARA ETA (Baseline histórico)
CREATE TABLE route_segment_speeds (
    route_shape_id      UUID NOT NULL REFERENCES route_shapes(id) ON DELETE CASCADE,
    segment_index       INTEGER NOT NULL,                      -- Tramos de 250m (0, 1, 2...)
    day_type            SMALLINT NOT NULL,                     -- 0=L-V, 1=Sábado, 2=Domingo/Festivo
    quarter_hour_slot   SMALLINT NOT NULL CHECK (quarter_hour_slot BETWEEN 0 AND 95),
    hist_speed_kmh      REAL NOT NULL,
    sample_count        INTEGER NOT NULL DEFAULT 0,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (route_shape_id, segment_index, day_type, quarter_hour_slot)
);

-- 8. INCIDENTES Y ALERTAS (Mapeable a GTFS-RT ServiceAlerts + Auditoría)
CREATE TABLE incidents (
    id                  UUID PRIMARY KEY,
    jurisdiction_id     UUID NOT NULL REFERENCES jurisdictions(id),
    organization_id     UUID REFERENCES organizations(id),
    shift_id            UUID REFERENCES shifts(id),
    route_id            UUID REFERENCES routes(id),
    incident_type       VARCHAR(32) NOT NULL CHECK (incident_type IN (
                            'PANIC_BUTTON', 'OFF_ROUTE', 'MECHANICAL_FAILURE',
                            'ROAD_BLOCKADE', 'MOCK_GPS_DETECTED', 'OVERSPEED'
                        )),
    severity            VARCHAR(16) NOT NULL CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
    is_public_gtfs      BOOLEAN NOT NULL DEFAULT FALSE,        -- Si TRUE, se publica en GTFS-RT ServiceAlerts
    title               VARCHAR(160) NOT NULL,
    description         TEXT,
    location            GEOGRAPHY(Point, 4326),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at         TIMESTAMPTZ
);
```

---

### 3.2 Catálogo de Endpoints REST (`/api/v1/...` — OpenAPI 3.1)

Todos los errores cumplen **RFC 9457 (`application/problem+json`)**. Las listas paginadas utilizan **cursor pagination** (`?cursor=...&limit=50`) y soportan `ETag` en catálogos.

#### A. Identidad y Sesiones (`/api/v1/auth`)
| Método | Ruta | Rol Requerido | Propósito |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login` | Público | Autentica credenciales web/móvil; emite `accessToken` JWT (15 min) con claims multi-tenant y `refreshToken` rotativo. |
| `POST` | `/api/v1/auth/refresh` | Público (Refresh Token) | Rota par de tokens verificando revocación de sesión o suspensión de operador/concesión. |
| `POST` | `/api/v1/auth/device-bind` | `ORG_ADMIN`, `VEHICLE_OPERATOR` | Vincula criptográficamente un dispositivo móvil/AVL autorizado con una organización. |
| `POST` | `/api/v1/auth/logout` | Autenticado | Revoca la familia del `refreshToken` actual. |

#### B. Gobernanza Territorial y Concesionarios (`/api/v1/jurisdictions`, `/api/v1/organizations`)
| Método | Ruta | Rol Requerido | Propósito |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/jurisdictions` | Autenticado / Público | Lista árbol de jurisdicciones activas y sus cajas delimitadoras (`bbox`). |
| `POST` | `/api/v1/jurisdictions` | `GOV_STATE_ADMIN` | Registra nueva región o municipio con su polígono oficial GeoJSON. |
| `GET` | `/api/v1/organizations` | `GOV_*`, `ORG_ADMIN` | Lista concesionarios (autoridad ve todo su territorio; concesionario ve solo su ficha). |
| `POST` | `/api/v1/organizations` | `GOV_STATE_ADMIN` | Da de alta una empresa transportista / corredor y su título de concesión. |
| `PATCH` | `/api/v1/organizations/{orgId}/status` | `GOV_STATE_ADMIN` | Suspende o reactiva una concesión (invalida ingesta y despacho si pasa a `SUSPENDED`). |

#### C. Red de Transporte: Rutas, Trazos y Paradas (`/api/v1/routes`, `/api/v1/stops`)
| Método | Ruta | Rol Requerido | Propósito |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/routes` | Público | Catálogo de rutas filtrable por `jurisdictionId`, `organizationId` o cercanía `?lat=&lon=&radiusM=`. |
| `GET` | `/api/v1/routes/{routeId}/shapes` | Público | Devuelve variantes Ida/Vuelta en GeoJSON (`LineString`) + lista ordenada de paradas y distancias. |
| `POST` | `/api/v1/routes` | `GOV_STATE_ADMIN` | Crea ruta oficial y asigna organizaciones concesionarias autorizadas. |
| `PUT` | `/api/v1/routes/{routeId}/shapes/{shapeId}` | `GOV_STATE_ADMIN` | Actualiza geometría del derrotero y recalcula automáticamente `distance_along_route_m` de sus paradas. |
| `GET` | `/api/v1/stops/nearby` | Público | Consulta espacial (`ST_DWithin`) de paradas cercanas a una coordenada con rutas que hacen ascenso/descenso ahí. |
| `POST` | `/api/v1/stops` | `GOV_STATE_ADMIN`, `ORG_ADMIN` | Registra parada pública (`GOV`) o base/terminal propia (`ORG`). |

#### D. Flota, Operadores y Turnos (`/api/v1/vehicles`, `/api/v1/operators`, `/api/v1/shifts`)
| Método | Ruta | Rol Requerido | Propósito |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/vehicles` | `GOV_*`, `ORG_*` | Inventario de unidades filtrado automáticamente por RLS según rol. |
| `POST` | `/api/v1/vehicles` | `ORG_ADMIN`, `GOV_STATE_ADMIN` | Registra unidad (placa, número económico, capacidad, accesibilidad). |
| `GET` | `/api/v1/vehicles/live` | `GOV_*`, `ORG_*` | Snapshot instantáneo desde Redis de todas las unidades activas autorizadas para poblar el mapa inicial antes del stream SignalR. |
| `GET` | `/api/v1/operators` | `GOV_*`, `ORG_*` | Padrón de operadores y estado de vigencia de su licencia/tarjetón. |
| `POST` | `/api/v1/operators` | `ORG_ADMIN` | Registra operador en la nómina del concesionario. |
| `POST` | `/api/v1/shifts/start` | `VEHICLE_OPERATOR`, `ORG_DISPATCHER` | Abre turno vinculando `(vehicleId, operatorId, routeShapeId, deviceId)`, verifica que la licencia y concesión estén vigentes y devuelve configuración de muestreo GPS. |
| `POST` | `/api/v1/shifts/{shiftId}/end` | `VEHICLE_OPERATOR`, `ORG_DISPATCHER` | Cierra turno tras recibir el último lote pendiente de telemetría. |

#### E. Ingesta de Telemetría e Historial Forense (`/api/v1/telemetry`)
| Método | Ruta | Rol Requerido | Propósito |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/telemetry/batch` | `VEHICLE_OPERATOR`, `AVL_GATEWAY` | Ingesta de alta frecuencia e idempotente de lotes GPS (vivos o diferidos offline desde SQLite). |
| `GET` | `/api/v1/telemetry/replay` | `GOV_*`, `ORG_*` | Reconstrucción histórica paginada del recorrido de un `shiftId` o `vehicleId` en rango `[from, to]` para auditoría. |

#### F. Consulta Ciudadana, Incidentes e Interoperabilidad GTFS
| Método | Ruta | Rol Requerido | Propósito |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/public/stops/{stopId}/arrivals` | Público | Próximos arribos estimados (ETAs) a una parada específica, con indicador de confiabilidad (`REALTIME` vs `SCHEDULED`). |
| `POST` | `/api/v1/incidents` | `VEHICLE_OPERATOR`, `ORG_*`, `GOV_*` | Dispara alerta operativa (botón de pánico, bloqueo vial, falla mecánica) y difunde inmediatamente por SignalR. |
| `PATCH` | `/api/v1/incidents/{incidentId}/resolve` | `ORG_DISPATCHER`, `GOV_*` | Cierra incidente con bitácora de resolución. |
| `GET` | `/api/v1/gtfs/{jurisdictionSlug}/static.zip` | Público / Institucional | Descarga feed GTFS Estático oficial validado. |
| `GET` | `/api/v1/gtfs/{jurisdictionSlug}/realtime/{feedType}.pb` | Público / Institucional | Feed Protobuf GTFS-Realtime (`vehicle-positions`, `trip-updates`, `service-alerts`). |

---

### 3.3 Contrato de Tiempo Real en SignalR (`/hubs/mobility`)

- **Transporte**: WebSockets (`wss://.../hubs/mobility`), autenticación Bearer JWT.
- **Métodos Cliente -> Servidor**:
  - `SubscribeChannels(string[] channels)` -> Devuelve `ChannelSubscriptionAck` (acepta canales permitidos por el JWT y rechaza canales fuera del tenant; máximo `16` celdas `geo:*` simultáneas por cliente ciudadano).
  - `UnsubscribeChannels(string[] channels)`

#### Taxonomía de Canales / Grupos de Suscripción
| Patrón de Canal | Ejemplo | Quién puede suscribirse | Eventos emitidos en el canal |
| :--- | :--- | :--- | :--- |
| `jur:{jurisdictionId}` | `jur:0193b8a0-...` | Solo `GOV_*` con alcance sobre esa jurisdicción. | `VehiclePositionUpdated`, `IncidentAlert` de todo el territorio. |
| `org:{organizationId}` | `org:0193b8b2-...` | `ORG_*` de esa empresa o `GOV_*` supervisor. | `VehiclePositionUpdated`, `EtaUpdated` (despacho), `IncidentAlert` (incl. pánico/fraude GPS). |
| `route:{routeId}:{dir}` | `route:0193b8c4-...:0` | Público, `ORG_*` concesionario, `GOV_*`. | `VehiclePositionUpdated` (sanitizado), `EtaUpdated`, `IncidentAlert` públicos de la ruta. |
| `stop:{stopId}` | `stop:0193b8d9-...` | Público, pantallas PID en parabuses. | `EtaUpdated`, `IncidentAlert` que afecten a esa parada. |
| `geo:{geohash6}` | `geo:9g3qrk` | Público (viewport móvil/web), `GOV_*`. | `VehiclePositionUpdated` de unidades transitando dentro del cuadrante (~1.2 km × 0.61 km). |

#### Estructura JSON Exacta — `VehiclePositionUpdated`
```json
{
  "eventType": "VehiclePositionUpdated",
  "eventId": "0193b910-4f2a-7c10-9a11-83b21940e101",
  "emittedAt": "2026-12-12T14:25:10.312Z",
  "data": {
    "vehicleId": "0193b801-12ab-7000-8100-001a2b3c4d5e",
    "economicNumber": "ECO-247",
    "organizationId": "0193b700-9911-7000-8000-aa11bb22cc33",
    "jurisdictionId": "0193b600-0001-7000-8000-000000000001",
    "shiftId": "0193b8f0-5500-7100-8200-ff11ee22dd33",
    "route": {
      "routeId": "0193b750-3322-7000-8000-112233445566",
      "routeShapeId": "0193b755-4433-7000-8000-665544332211",
      "shortName": "MXB-L2",
      "directionId": 0,
      "headsign": "Las Américas -> La Quebrada"
    },
    "telemetry": {
      "deviceTimestamp": "2026-12-12T14:25:09.850Z",
      "latitude": 19.601428,
      "longitude": -99.048712,
      "snappedLatitude": 19.601441,
      "snappedLongitude": -99.048695,
      "speedKmh": 34.6,
      "headingDeg": 248.5,
      "accuracyM": 4.8,
      "distanceAlongRouteM": 8420.5,
      "routeProgressRatio": 0.376,
      "geohash6": "9g3qx8",
      "isOffRoute": false
    },
    "operationalStatus": {
      "currentStatus": "IN_TRANSIT_TO",
      "nextStopId": "0193b780-0014-7000-8000-abcdef012345",
      "nextStopSequence": 14,
      "signalFreshness": "LIVE"
    }
  }
}
```

#### Estructura JSON Exacta — `EtaUpdated`
```json
{
  "eventType": "EtaUpdated",
  "eventId": "0193b910-5011-7c10-9a11-94c82011a440",
  "emittedAt": "2026-12-12T14:25:10.405Z",
  "data": {
    "routeId": "0193b750-3322-7000-8000-112233445566",
    "routeShapeId": "0193b755-4433-7000-8000-665544332211",
    "directionId": 0,
    "vehicleId": "0193b801-12ab-7000-8100-001a2b3c4d5e",
    "economicNumber": "ECO-247",
    "shiftId": "0193b8f0-5500-7100-8200-ff11ee22dd33",
    "predictions": [
      {
        "stopId": "0193b780-0014-7000-8000-abcdef012345",
        "stopName": "Primero de Mayo",
        "stopSequence": 14,
        "remainingDistanceM": 640.0,
        "etaSeconds": 85,
        "estimatedArrivalAt": "2026-12-12T14:26:35Z",
        "uncertaintySeconds": 20,
        "confidence": "HIGH_LIVE_TRAFFIC"
      },
      {
        "stopId": "0193b780-0015-7000-8000-abcdef012346",
        "stopName": "Puente de Fierro",
        "stopSequence": 15,
        "remainingDistanceM": 1890.0,
        "etaSeconds": 245,
        "estimatedArrivalAt": "2026-12-12T14:29:15Z",
        "uncertaintySeconds": 35,
        "confidence": "HIGH_LIVE_TRAFFIC"
      }
    ]
  }
}
```

#### Estructura JSON Exacta — `IncidentAlert`
```json
{
  "eventType": "IncidentAlert",
  "eventId": "0193b912-88a0-7d00-b100-771122334455",
  "emittedAt": "2026-12-12T14:26:02.118Z",
  "data": {
    "incidentId": "0193b912-8890-7d00-b100-665544332211",
    "jurisdictionId": "0193b600-0001-7000-8000-000000000001",
    "organizationId": "0193b700-9911-7000-8000-aa11bb22cc33",
    "routeId": "0193b750-3322-7000-8000-112233445566",
    "shiftId": "0193b8f0-5500-7100-8200-ff11ee22dd33",
    "vehicleId": "0193b801-12ab-7000-8100-001a2b3c4d5e",
    "economicNumber": "ECO-247",
    "incidentType": "OFF_ROUTE",
    "severity": "WARNING",
    "visibilityScope": "OPERATIONAL_ONLY",
    "title": "Desvío de derrotero detectado (> 120 m)",
    "description": "La unidad ECO-247 acumula 4 muestras consecutivas fuera del corredor autorizado en Vía José López Portillo.",
    "location": {
      "latitude": 19.603910,
      "longitude": -99.051220
    },
    "occurredAt": "2026-12-12T14:26:01.000Z",
    "requiresAck": true
  }
}
```
*(Nota de seguridad: los incidentes `PANIC_BUTTON` o `MOCK_GPS_DETECTED` llevan `visibilityScope: "OPERATIONAL_ONLY"` y jamás se emiten a los canales públicos `route:*`, `stop:*` ni `geo:*`; únicamente a `org:{orgId}` y `jur:{jurId}`).*

---

### 3.4 Contrato de Ingesta de Telemetría Móvil por Lotes (`POST /api/v1/telemetry/batch`)

#### Cabeceras HTTP
- `Authorization: Bearer <operator_or_device_jwt>`
- `Content-Type: application/json`
- `Content-Encoding: gzip` *(recomendado para lotes > 10 puntos)*
- `X-Idempotency-Key: <uuid_o_sha256_del_lote>`

#### Payload de Petición (Request Body)
Límite por lote: **`1` a `200` puntos**, ordenados ascendentemente por `deviceTimestamp`.

```json
{
  "idempotencyKey": "b7f92c1e-64a1-4f88-9a21-3d9102e7c441",
  "shiftId": "0193b8f0-5500-7100-8200-ff11ee22dd33",
  "vehicleId": "0193b801-12ab-7000-8100-001a2b3c4d5e",
  "device": {
    "deviceId": "and-9f81c2e40a11b732",
    "platform": "ANDROID",
    "osVersion": "15",
    "appVersion": "1.2.0",
    "queueDepthRemaining": 0
  },
  "points": [
    {
      "clientSeq": 1041,
      "deviceTimestamp": "2026-12-12T14:24:55.120Z",
      "latitude": 19.601105,
      "longitude": -99.048102,
      "altitudeM": 2243.5,
      "accuracyM": 6.2,
      "hdop": 0.9,
      "speedKmh": 31.4,
      "headingDeg": 247.0,
      "batteryLevel": 0.74,
      "isCharging": true,
      "isMockLocation": false,
      "motionState": "CRUISE",
      "wasBufferedOffline": true
    },
    {
      "clientSeq": 1042,
      "deviceTimestamp": "2026-12-12T14:25:00.125Z",
      "latitude": 19.601268,
      "longitude": -99.048410,
      "altitudeM": 2243.8,
      "accuracyM": 5.1,
      "hdop": 0.8,
      "speedKmh": 33.8,
      "headingDeg": 248.2,
      "batteryLevel": 0.74,
      "isCharging": true,
      "isMockLocation": false,
      "motionState": "CRUISE",
      "wasBufferedOffline": false
    }
  ]
}
```

#### Reglas de Validación e Integridad en Ingesta
1. **Idempotencia Total de Lote**: Si `idempotencyKey` ya existe en Redis, el servidor devuelve inmediatamente `200 OK` con `status: "DUPLICATE_BATCH_ACKED"`, permitiendo que la app móvil purgue su SQLite local cuando una respuesta previa se perdió por corte de señal.
2. **Confirmación Parcial (Tolerancia a Puntos Corruptos)**: Un punto individual con coordenadas inválidas (`lat ∉ [-90, 90]`, `accuracyM > 250`, o `deviceTimestamp` > `serverNow + 60s` por reloj desfasado) **no aborta el lote entero**. Se rechaza individualmente informando su `clientSeq`, evitando bloquear la cola `FIFO` del teléfono.
3. **Antifraude (`isMockLocation: true`)**: El punto **sí se almacena** en `telemetry_positions` con `is_mock_location = true` como evidencia forense para el concesionario y SEMOV, genera una `IncidentAlert` tipo `MOCK_GPS_DETECTED`, pero **se excluye** del estado público ciudadano y del cálculo de velocidades de tramo.
4. **Separación `LIVE` vs `BACKFILL`**: Todo punto con `serverNow - deviceTimestamp > 45s` se marca `is_backfill = true` y va directo al historial `COPY` de PostGIS sin pisar la posición más reciente en Redis ni disparar eventos obsoletos en SignalR.

#### Respuesta de Confirmación Total o Parcial (`200 OK`)
```json
{
  "idempotencyKey": "b7f92c1e-64a1-4f88-9a21-3d9102e7c441",
  "status": "PARTIAL_ACCEPT",
  "serverTimestamp": "2026-12-12T14:25:00.640Z",
  "summary": {
    "receivedCount": 2,
    "acceptedCount": 2,
    "duplicateCount": 0,
    "rejectedCount": 0,
    "highestAckedClientSeq": 1042
  },
  "rejectedPoints": [],
  "directives": {
    "clockSkewSeconds": 0.51,
    "targetCruiseIntervalSec": 5,
    "shiftStatus": "ACTIVE"
  }
}
```
*(Ejemplo de elemento en `rejectedPoints` cuando ocurre rechazo parcial: `{"clientSeq": 1039, "reasonCode": "EXCESSIVE_INACCURACY", "detail": "accuracyM 412.0 exceeds threshold 250.0", "dropFromClientQueue": true}`). `dropFromClientQueue: true` instruye a SQLite a eliminar ese registro defectuoso para no reintentarlo infinitamente.*

---

### 3.5 Algoritmo Preliminar de Cálculo de ETA

El motor de ETA combina **proyección geométrica sobre ruta (`PostGIS`)**, **velocidad media móvil exponencial por micro-tramo y bloque horario (`EWMA`)** y **filtro de histéresis** para estabilidad visual.

#### Paso 1: Filtrado Espacial y *Snap-to-Route* (`PostGIS`)
Dado un punto válido $P(\text{lon}, \text{lat})$ con rumbo $\theta_{\text{veh}}$ perteneciente a un turno con trazo `route_shape_id` ($L_{\text{total}} = \text{total\_length\_m}$):

1. Transformamos el punto a UTM Zona 14N (`EPSG:32614`): $P_{\text{utm}} = \text{ST\_Transform}(\text{ST\_SetSRID}(\text{ST\_MakePoint}(\text{lon}, \text{lat}), 4326), 32614)$.
2. Calculamos fracción lineal y distancia perpendicular sobre `path_utm`:
   ```sql
   SELECT
       ST_Distance(rs.path_utm, p.pt_utm) AS d_perp_m,
       ST_LineLocatePoint(rs.path_utm, p.pt_utm) AS f_loc,
       ST_LineLocatePoint(rs.path_utm, p.pt_utm) * rs.total_length_m AS s_veh_m,
       degrees(ST_Azimuth(
           ST_LineInterpolatePoint(rs.path_utm, GREATEST(0, ST_LineLocatePoint(rs.path_utm, p.pt_utm) - 0.001)),
           ST_LineInterpolatePoint(rs.path_utm, LEAST(1, ST_LineLocatePoint(rs.path_utm, p.pt_utm) + 0.001))
       )) AS route_azimuth_deg
   FROM route_shapes rs
   CROSS JOIN (SELECT ST_Transform(ST_SetSRID(ST_MakePoint(@lon, @lat), 4326), 32614) AS pt_utm) p
   WHERE rs.id = @routeShapeId;
   ```
3. **Validación Direccional y Corredor**:
   - Si $d_{\text{perp}} > 75\text{ m}$ durante $3$ lecturas consecutivas $\implies$ unidad marcada `isOffRoute = true`, emite alerta `OFF_ROUTE` y congela publicación de nuevos ETAs públicos.
   - Si $v_{\text{veh}} > 8\text{ km/h}$ y la diferencia angular mínima $|\Delta \theta(\theta_{\text{veh}}, \text{route\_azimuth\_deg})| > 110^\circ$ $\implies$ el vehículo circula en contrasentido respecto a la variante (ej. ya dio vuelta en terminal sin cambiar dirección de turno); se descarta la actualización de ETA y se notifica al despacho.
   - Restricción de progreso monótono suave: si $s_{\text{veh}}^{(t)} < s_{\text{veh}}^{(t-1)} - 35\text{ m}$ (ruido GPS en intersección), se acota a $s_{\text{veh}}^{(t-1)}$.

#### Paso 2: Velocidad Efectiva por Micro-Tramo y Ventana Horaria
Cada `route_shape` se divide virtualmente en segmentos $k = 0, 1, \dots, K-1$ de longitud fija $\Delta L = 250\text{ m}$.
- Cuando cualquier vehículo concesionado cruza del segmento $k-1$ al $k$, actualiza en Redis la media móvil exponencial en vivo del tramo (`eta:seg:{routeShapeId}:{k}`):
  $$v_{\text{live}}^{(n)}(k) = \beta \cdot v_{\text{obs}}(k) + (1 - \beta) \cdot v_{\text{live}}^{(n-1)}(k), \quad \beta = 0.30$$
- Al calcular el ETA en el instante $t$, la velocidad efectiva del tramo $k$ fusiona el tráfico real reciente con el perfil histórico del día y bloque de 15 minutos (`route_segment_speeds.hist_speed_kmh`):
  $$w_k = \exp\!\left(-\frac{t - t_{\text{last}}(k)}{\tau_{\text{decay}}}\right), \quad \tau_{\text{decay}} = 600\text{ s (10 min)}$$
  $$v_{\text{eff}}(k, t) = \text{clamp}\Big(w_k \cdot v_{\text{live}}(k) + (1 - w_k) \cdot v_{\text{hist}}(k, \text{dayType}, \text{slot}_{15\text{m}}),\; 4.0\text{ km/h},\; 70.0\text{ km/h}\Big)$$
  Si hace más de 20 minutos ningún autobús pasó por el tramo $k$ ($w_k \to 0$), el cálculo converge limpiamente a la velocidad histórica de esa hora y día de la semana.

#### Paso 3: Integración de Tiempo por Parada + *Dwell Time*
Para cada parada futura $j$ con posición métrica $s_{\text{stop}, j} > s_{\text{veh}}$:
$$\text{ETA}_{\text{raw}}(j) = \sum_{k = k_{\text{actual}}}^{k(s_{\text{stop}, j})} \frac{\Delta s_k(s_{\text{veh}}, s_{\text{stop}, j})}{v_{\text{eff}}(k, t) / 3.6} + \sum_{m = j_{\text{next}}}^{j - 1} \tau_{\text{dwell}}(m)$$
donde $\Delta s_k$ es la fracción en metros por recorrer dentro del segmento $k$ y $\tau_{\text{dwell}}(m)$ es el tiempo medio de ascenso/descenso en las paradas intermedias previas a $j$.

#### Paso 4: Filtro de Histéresis y Banda Muerta (Anti-Saltos Erráticos)
Sea $E_{\text{prev}}$ el último ETA (en segundos) publicado a los clientes hace $\Delta t$ segundos. La expectativa natural del usuario en pantalla es $\hat{E} = \max(0, E_{\text{prev}} - \Delta t)$.
1. **Amortiguación Asimétrica** (absorbe frenadas momentáneas de semáforo sin inflar bruscamente el reloj, pero reacciona rápido si el autobús avanza más veloz de lo previsto):
   $$E_{\text{smooth}} = \begin{cases} 0.35 \cdot \text{ETA}_{\text{raw}} + 0.65 \cdot \hat{E} & \text{si } \text{ETA}_{\text{raw}} > \hat{E} \text{ (retraso transitorio)} \\ 0.60 \cdot \text{ETA}_{\text{raw}} + 0.40 \cdot \hat{E} & \text{si } \text{ETA}_{\text{raw}} \le \hat{E} \text{ (avance fluido)} \end{cases}$$
2. **Condición de Disparo con Histéresis (Deadband)**:
   Solo se publica un nuevo evento `EtaUpdated` si se cumple al menos una condición:
   - $|E_{\text{smooth}} - \hat{E}| \ge \max\!\big(20\text{ s},\; 0.10 \cdot \hat{E}\big)$, **o**
   - $E_{\text{smooth}} \le 90\text{ s}$ (modo arribo inminente: actualiza cada cambio $\ge 10\text{ s}$), **o**
   - Han transcurrido $\ge 30\text{ s}$ desde la última emisión (heartbeat de frescura).

---

## 4. Estructura del Monorepo y Aislamiento para Trabajo Paralelo (`git worktree`)

### 4.1 Árbol Detallado del Monorepo (`eden-movilidad`)

```text
eden-movilidad/
├── apps/
│   ├── web-console/                    # [FRONTEND] Centro de Control Estatal y Despacho Concesionarios (React 19 + Vite + MapLibre + Deck.gl)
│   ├── web-citizen/                    # [FRONTEND] Portal Ciudadano ligero PWA de consulta de rutas, paradas y ETAs (React 19 + Vite + MapLibre)
│   ├── mobile-operator/                # [MOBILE] App Conductor: Turnos, Foreground GPS, Acelerómetro, SQLite Store-and-Forward, Botón Pánico (Expo CNG)
│   └── mobile-citizen/                 # [MOBILE] App Ciudadana Android/iOS: Paradas cercanas, seguimiento de unidades y alertas (Expo CNG)
│
├── services/
│   ├── EdenMovilidad.sln               # Solución raíz .NET 10.0 LTS
│   ├── Directory.Build.props           # TargetFramework net10.0, Nullable enable, TreatWarningsAsErrors, versiones centralizadas
│   ├── shared/
│   │   ├── Eden.Domain/                # Entidades de dominio, Value Objects geoespaciales, invariantes multi-tenant
│   │   ├── Eden.Infrastructure/        # Npgsql 10 + PostGIS, Interceptores RLS, Repositorios, Binary COPY, StackExchange.Redis
│   │   └── Eden.ServiceDefaults/       # OpenTelemetry, HealthChecks, Serilog estructurado, ProblemDetails RFC 9457
│   ├── mobility-api/                   # [BACKEND] ASP.NET Core 10 REST API + SignalR MobilityHub + Canales de Ingesta
│   ├── telemetry-worker/               # [BACKEND] BackgroundService / Worker dedicado: Drenado de lotes, Motor ETA y Detección Off-Route
│   ├── gtfs-service/                   # [BACKEND] Importador/Exportador GTFS Estático (.zip) y Publicador GTFS-Realtime (.pb)
│   └── db-migrator/                    # [BACKEND] Migraciones SQL versionadas (DbUp/FluentMigrator), políticas RLS y particiones pg_partman
│
├── packages/
│   ├── contracts-openapi/              # [CONTRACTS] Especificación maestra openapi-v1.yaml (OpenAPI 3.1) — Fuente de verdad REST
│   ├── contracts-realtime/             # [CONTRACTS] AsyncAPI / JSON Schemas de SignalR (VehiclePositionUpdated, EtaUpdated, IncidentAlert)
│   ├── ts-sdk/                         # [SHARED-TS] Cliente TypeScript + tipos generados automáticamente desde contracts-openapi y contracts-realtime
│   ├── geo-core/                       # [SHARED-TS] Utilidades isomórficas (Geohash, Haversine, interpolación de marcadores, estilos MapLibre)
│   └── ui-system/                      # [FRONTEND] Design System compartido Tailwind + componentes accesibles AA para web-console y web-citizen
│
├── infrastructure/
│   ├── docker/
│   │   ├── docker-compose.base.yml     # PostgreSQL 17 + PostGIS 3.5, Redis 7.4, MinIO (PMTiles/GTFS)
│   │   └── docker-compose.override.yml # Variables parametrizadas por puerto para coexistencia de worktrees
│   ├── postgres/
│   │   ├── init-extensions.sql         # postgis, ltree, pg_partman, roles de aplicación sin BYPASSRLS
│   │   └── rls-policies.sql            # Referencia auditada de políticas Row-Level Security
│   ├── maps/
│   │   └── pmtiles-pipeline/           # Scripts reproducibles para extraer recorte OSM Edomex/ZMVM a .pmtiles
│   ├── observability/                  # Configuración OpenTelemetry Collector, Prometheus, Grafana dashboards, Loki
│   └── k8s/                            # Manifiestos Helm / Kustomize para despliegue gubernamental HA (HPA sobre CPU/latencia de canal)
│
├── docs/
│   ├── architecture/                   # Diagramas C4, modelo multi-tenant, especificación matemática de ETA
│   ├── adr/                            # Architecture Decision Records (ADR-001 .NET 10 LTS, ADR-002 PMTiles, ADR-003 Expo CNG, ADR-004 RLS)
│   ├── compliance/                     # Cumplimiento GTFS/GTFS-RT, lineamientos de privacidad y auditoría gubernamental
│   └── runbooks/                       # Procedimientos operativos (rotación de particiones, contingencia sin red, escalado Redis)
│
├── tests/
│   ├── contract/                       # [SEC/QA] Validación automática Schemathesis / OpenAPI & JSON Schema contra mobility-api
│   ├── isolation-rls/                  # [SEC/QA] Suite de pruebas de penetración multi-tenant (verifica imposibilidad de fuga entre concesionarios)
│   ├── load-k6/                        # [SEC/QA] Simulador k6 de 10,000 autobuses concurrentes (telemetría batch + suscriptores WebSocket SignalR)
│   └── e2e-playwright/                 # [SEC/QA] Flujos integrales: Alta ruta -> Inicio turno -> Ingesta GPS -> Visualización en Mapa
│
├── project-management/
│   ├── workstream-ownership.yaml       # Matriz estricta de propiedad de carpetas por agente/equipo
│   ├── phase-gates.md                  # Criterios de aceptación por fase y checklists de integración
│   └── changelogs/                     # Bitácora técnica por subsistema (archivos separados por agente para cero conflictos de merge)
│
├── package.json                        # Orquestación npm workspaces TypeScript (apps/* y packages/*)
├── turbo.json                          # Pipeline de compilación incremental y caché de tareas TS
└── global.json                         # Fija explícitamente .NET SDK 10.0.300 (rollForward: latestPatch)
```

---

### 4.2 Protocolo de Aislamiento con `git worktree` para Ejecución Paralela sin Colisiones

Para que los cuatro frentes de ingeniería trabajen **simultáneamente al 100% de velocidad** sin bloqueos ni conflictos de fusión (`merge conflicts`):

#### 1. Topología Física de Worktrees en Disco
Desde la rama troncal `main` (con la estructura base y `packages/contracts-*` aprobados), se instancian cuatro árboles de trabajo independientes compartiendo el mismo almacén `.git`:

```powershell
git worktree add ../eden-wt-backend   -b feat/backend-core
git worktree add ../eden-wt-frontend  -b feat/frontend-maps
git worktree add ../eden-wt-mobile    -b feat/mobile-exo-avl
git worktree add ../eden-wt-secqa     -b feat/secqa-harness
```

#### 2. Fronteras Estrictas de Escritura (Cero Archivos Compartidos en Edición Simultánea)
| Agente / Frente | Worktree Asignado | Rutas de Escritura Exclusiva (`RW`) | Rutas de Solo Lectura (`RO`) |
| :--- | :--- | :--- | :--- |
| **Agente Backend** | `../eden-wt-backend` | `services/**`, `infrastructure/postgres/**`, `project-management/changelogs/backend.md` | `packages/contracts-openapi/**`, `packages/contracts-realtime/**` |
| **Agente Frontend** | `../eden-wt-frontend` | `apps/web-console/**`, `apps/web-citizen/**`, `packages/ui-system/**`, `packages/geo-core/**`, `infrastructure/maps/**`, `project-management/changelogs/frontend.md` | `packages/ts-sdk/**`, `packages/contracts-*/**` |
| **Agente Mobile** | `../eden-wt-mobile` | `apps/mobile-operator/**`, `apps/mobile-citizen/**`, `project-management/changelogs/mobile.md` | `packages/ts-sdk/**`, `packages/geo-core/**`, `packages/contracts-*/**` |
| **Agente Security / QA** | `../eden-wt-secqa` | `tests/**`, `infrastructure/observability/**`, `infrastructure/k8s/**`, `docs/compliance/**`, `project-management/changelogs/secqa.md` | Todo el repositorio para auditoría e instrumentación de pruebas |

#### 3. Reglas Operativas Anti-Colisión
1. **Gobernanza Contracts-First**: Ningún agente de implementación modifica `packages/contracts-openapi/` o `packages/contracts-realtime/` dentro de su rama de feature. Cualquier ajuste de contrato se propone como micro-PR atómico del Arquitecto sobre `main`, regenera `packages/ts-sdk/` y los worktrees hacen `git rebase origin/main` limpio sin conflictos.
2. **Aislamiento de Lockfiles y Soluciones**:
   - `.NET` (`EdenMovilidad.sln`, `Directory.Build.props`) vive íntegramente dentro de `services/`, por lo que Frontend y Mobile jamás tocan archivos `.csproj` ni `.sln`.
   - Para evitar conflictos en `package-lock.json` entre Frontend y Mobile al añadir dependencias nuevas, las dependencias base (`maplibre-gl`, `@deck.gl/*`, `expo-*`, `expo-sqlite`, `@microsoft/signalr`) se predeclaran en el commit semilla de la Fase 2 antes de ramificar los worktrees.
3. **Aislamiento de Entornos Docker Locales**: `docker-compose` utiliza variables con prefijo por worktree (`COMPOSE_PROJECT_NAME=eden_backend`, puertos parametrizados `PG_PORT`, `REDIS_PORT`, `API_PORT`), permitiendo levantar y probar servicios en paralelo en la misma estación Windows sin colisión de puertos TCP.


