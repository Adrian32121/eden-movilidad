# Registro de Decisiones de Arquitectura (ADR) — Eden Movilidad

**Estado:** Propuesto para aprobación ejecutiva (Fin de Fase 0–1 / Inicio Fase 2)

---

## ADR-001: Selección de `.NET 10 LTS` (ASP.NET Core / C# 14) en Backend

- **Contexto:** La estación de desarrollo cuenta con los SDKs `.NET 9.0.314` y `.NET 10.0.300`. El sistema está destinado a operación crítica gubernamental y concesionada multianual.
- **Decisión:** Estandarizar todos los proyectos de `services/` sobre **`net10.0` (`.NET 10 LTS`)**.
- **Justificación:** `.NET 9` es una versión *Standard Term Support (STS)* cuyo ciclo de soporte oficial concluyó en noviembre de 2026, lo que inhabilita su uso en auditorías de seguridad del sector público. `.NET 10` es versión **Long Term Support (LTS)** con soporte de parches de seguridad hasta noviembre de 2028, soporte nativo de **OpenAPI 3.1**, mejoras sustanciales de rendimiento en Kestrel/JIT, `HybridCache` integrado y compatibilidad óptima con `Npgsql 10` y `NetTopologySuite`.
- **Consecuencias:** Se fijará `global.json` en `10.0.300` con `rollForward: latestPatch` y `TreatWarningsAsErrors: true` en `Directory.Build.props`.

---

## ADR-002: PostgreSQL 17 + PostGIS 3.5 con `ltree`, Particionamiento Semanal y `NpgsqlBinaryImporter`

- **Contexto:** Una flota estatal de miles de unidades reportando posición cada 3–10 segundos genera decenas de millones de registros semanales y exige consultas espaciales sub-milisegundo (proximidad a paradas, proyección sobre derroteros, geocercas municipales) junto con aislamiento estricto entre empresas concesionarias.
- **Decisión:**
  1. Utilizar **PostgreSQL 17 + PostGIS 3.5** como almacén transaccional y geoespacial canónico.
  2. Almacenar coordenadas en `GEOGRAPHY(Point/LineString, 4326)` para exactitud métrica esferoidal y mantener columna generada `GEOMETRY(LineString, 32614)` (UTM Zona 14N — Centro de México) en trazos de rutas para proyecciones lineales `ST_LineLocatePoint` de ultra baja latencia.
  3. Utilizar la extensión nativa `ltree` para modelar la jerarquía territorial (`edomex.valle_toluca.toluca`, `edomex.zmvm.ecatepec`) y evaluar permisos jurisdiccionales en tiempo constante mediante índices GiST.
  4. Desacoplar la ingesta HTTP con `System.Threading.Channels` y persistir lotes históricos mediante `COPY BINARY` (`NpgsqlBinaryImporter`) sobre particiones semanales `PARTITION BY RANGE (recorded_at)`.
- **Consecuencias:** Se evita la saturación del pool de conexiones ante ráfagas de reconexión celular y se mantiene el costo operativo en infraestructura open-source estándar sin licencias propietarias.

---

## ADR-003: Soberanía Cartográfica con MapLibre GL JS + Protomaps PMTiles (Costo Cero por Vista)

- **Contexto:** Los proveedores propietarios de mapas (Google Maps Platform, Mapbox comercial) cobran por carga individual de mapa y por llamada de matriz de tráfico. En una plataforma pública ciudadana y de monitoreo continuo 24/7, un pico de adopción ciudadana o una contingencia vial puede provocar sobrecostos severos (*Denial of Wallet*) y dependencia contractual.
- **Decisión:** Adoptar **MapLibre GL JS** en web (con capa WebGL **Deck.gl** intercalada para vistas estatales de más de 500 unidades simultáneas) sirviendo cartografía vectorial OpenStreetMap empaquetada en formato **Protomaps PMTiles** desde Object Storage/CDN mediante peticiones HTTP `Range` (`206 Partial Content`).
- **Justificación:** Costo marginal cercano a cero por apertura de mapa, control total del estilo cartográfico institucional, funcionamiento incluso en redes gubernamentales aisladas (on-premise) y rendimiento fluido a 60 FPS en GPU.
- **Consecuencias:** Se incluirá en `infrastructure/maps/` el pipeline reproducible para generar y actualizar el recorte cartográfico `.pmtiles` del Estado de México, Zona Metropolitana del Valle de México y estados colindantes.

---

## ADR-004: React Native con Expo (CNG / Development Builds) y Cola Offline SQLite WAL

- **Contexto:** Se requieren aplicaciones móviles para Conductores y Ciudadanos. La aplicación del conductor debe operar jornadas de 10–14 horas en teléfonos Android de gama media/baja con cobertura celular intermitente en distintos municipios del Estado de México, sin perder trazabilidad ni agotar la batería prematuramente.
- **Decisión:** Adoptar **React Native con Expo bajo arquitectura Continuous Native Generation (CNG / Development Builds)** — descartando *Expo Go* para producción — junto con `expo-sqlite` en modo `WAL` como cola local *Store-and-Forward*.
- **Justificación:**
  - Permite compartir el 100% de los contratos TypeScript (`packages/ts-sdk`) y utilidades geoespaciales (`packages/geo-core`) con el frontend web.
  - Mediante *Config Plugins* y *Expo Modules API* habilita `Foreground Service` de ubicación con notificación persistente en Android 14/15+, `UIBackgroundModes: ["location"]` en iOS, lectura de acelerómetro para ahorro adaptativo de batería y detección nativa de ubicaciones simuladas (`isMockLocation`).
- **Consecuencias:** Las compilaciones de desarrollo y producción utilizarán builds nativos firmados (`Development Client` / APK / AAB / IPA), nunca el cliente genérico Expo Go.

---

## ADR-005: Defensa en Profundidad Multi-Tenant de Tres Capas + Bitácora Inmutable SHA-256

- **Contexto:** En la plataforma conviven empresas concesionarias competidoras, ayuntamientos y autoridades estatales. Una fuga de datos entre concesionarias o la alteración de evidencias de infracción destruiría la confianza institucional y legal del sistema.
- **Decisión:**
  1. Imponer aislamiento en tres capas independientes: Claims inmutables en JWT asimétrico (EdDSA/RS256) + Filtros globales e interceptor de escritura en EF Core + **`FORCE ROW LEVEL SECURITY` (RLS)** directamente en PostgreSQL.
  2. Registrar todo acto administrativo, consulta de datos sensibles y alerta crítica en una tabla `append-only` (`audit.immutable_events`) protegida por revocación de `UPDATE/DELETE` y encadenamiento criptográfico `SHA-256`.
- **Consecuencias:** Toda prueba de integración de repositorios deberá ejecutarse contra PostgreSQL/PostGIS real mediante `Testcontainers`, verificando explícitamente que el rol de base de datos de la aplicación no posea privilegio `BYPASSRLS`.

---

## ADR-006: Gestión de Monorepo TypeScript Compatible con la Estación Actual

- **Contexto:** La auditoría del entorno confirmó `Node.js v26.13.0` y `npm 11.20.0` instalados, mientras que `pnpm` no está instalado globalmente y Python no se encuentra instalado en `PATH`.
- **Decisión:** Utilizar **`npm workspaces`** nativo (incluido en `npm 11.20.0`) como gestor base sin requerir instalaciones globales externas. Para la orquestación multiagente en Fase 3+, utilizar subagentes nativos paralelos con fronteras estrictas de directorios.
- **Consecuencias:** Arranque inmediato en la estación Windows actual con cero dependencias globales no autorizadas.

---

## ADR-007: Unificación Full-Stack en TypeScript Estricto sobre Node.js 26 + Persistencia Dual (SQLite WAL Local / PostgreSQL 17 + PostGIS Producción)

- **Contexto:** Tras la autorización ejecutiva para elegir libremente los lenguajes óptimos sin obligación de usar C#, y al verificar que el demonio de Docker Desktop no se encuentra activo en la estación local mientras `Node.js v26.13.0` incluye soporte nativo compilado de `node:sqlite` (`DatabaseSync` en modo `WAL`) y criptografía `Ed25519` (`node:crypto`), se reevaluó la fricción de mantener dos ecosistemas compilados separados (`.NET` + `TypeScript`).
- **Decisión:** Unificar el 100% de la plataforma en **TypeScript 5.8 estricto** de extremo a extremo:
  1. **Contratos y Motor Geoespacial Isomórficos (`@eden/contracts`, `@eden/geo-engine`, `@eden/edomex-catalog`):** Un único código fuente validado con `Zod` comparte esquemas REST, eventos WebSocket, proyecciones geodésicas WGS84 (*snap-to-route*, distancia perpendicular en metros, detección de desvío, filtro cinemático anti-spoofing y algoritmo EWMA + histéresis de ETA) entre el servidor, la consola gubernamental, la cabina del conductor y la app ciudadana.
  2. **Backend de Alta Velocidad (`@eden/mobility-api`):** Construido sobre **Fastify 5** + **WebSockets RFC 6455 (`ws`)** + firma asimétrica **Ed25519** para JWT y rotación de familias de Refresh Tokens.
  3. **Motor de Persistencia Dual sin Fricción:** En desarrollo local y pilotos autónomos opera instantáneamente sobre **`node:sqlite` en modo `WAL`** con integridad referencial, triggers de inmutabilidad `append-only` para la cadena `SHA-256` de auditoría y filtros estrictos de aislamiento multiempresa; para despliegue cloud gubernamental de alta concurrencia incluye el esquema completo y adaptador de producción para **PostgreSQL 17 + PostGIS 3.5 + `FORCE ROW LEVEL SECURITY` (`infrastructure/postgres/`)**.
- **Consecuencias:** Cero desincronización de contratos entre backend y clientes, arranque local inmediato en `< 1 segundo` sin depender de contenedores externos activos, compilación verificable de punta a punta y portabilidad total a Linux/Cloud en México (`mx-central-1` / `mexicocentral`).

