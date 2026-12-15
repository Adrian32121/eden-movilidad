# Roadmap Maestro y Plan de Implementación — Eden Movilidad

**Estado Actual:** Fase 0 y Fase 1/2 Preliminar completadas — **En espera de autorización ejecutiva para iniciar implementación de código.**

---

## Panorama de Fases y Dependencias

```mermaid
flowchart LR
    F0["FASE 0: Descubrimiento y Workspace (COMPLETADA)"] --> F1["FASE 1: Investigación de Mercado y Regulación (COMPLETADA)"]
    F1 --> F2["FASE 2: Contratos Definitivos y Semilla Monorepo"]
    F2 --> F3["FASE 3: MVP Operativo (Backend + Conductor + Consola En Vivo)"]
    F3 --> F4["FASE 4: Plataforma Ciudadana y Motor ETA Avanzado"]
    F4 --> F5["FASE 5: Validación Controlada y Piloto de Campo"]
    F5 --> F6["FASE 6: Producto Comercial Multiempresa y GTFS-RT"]
    F6 --> F7["FASE 7: Comercialización Institucional y Licitaciones"]
```

---

## Detalle de Fases, Entregables y Puertas de Aceptación

### FASE 0 — Descubrimiento y Preparación del Entorno *(Completada)*
- **Objetivo:** Auditar capacidades reales de la estación y preparar el directorio exclusivo `Documentos\EdenMovilidad`.
- **Entregables verificados:**
  - Auditoría de SO (Windows 11), SDKs (`.NET 10.0.300 LTS`, `Node v26.13.0`, `Git 2.56.0`, `Docker 29.5.3`) y herramientas multiagente.
  - Repositorio Git inicializado en `C:\Users\gonzo\Documents\EdenMovilidad` con estructura base e instalación local aislada de 21 skills técnicas verificadas (`.agents/skills/`).

### FASE 1 — Investigación Estratégica y Regulatoria *(Completada)*
- **Objetivo:** Sustentar decisiones técnicas y comerciales sobre la realidad jurídica, operativa y presupuestal del Estado de México.
- **Entregables:**
  - Estudio de mercado y competencia del transporte público en el Estado de México (`docs/market-research/01-edomex-mobility-and-competitors.md`).
  - Guía de contratación pública estatal/municipal (COMPRAMEX, Ley de Contratación Pública del Edomex y estrategia comercial B2G/B2B2G) (`docs/market-research/02-public-procurement-and-commercial-model.md`).

### FASE 2 — Cierre de Arquitectura y Contratos Ejecutables *(Duración estimada: Semana 1)*
- **Responsables:** Software Architect + Security & QA (revisión) + CTO (aprobación).
- **Tareas:**
  1. Formalizar archivo canónico `packages/contracts-openapi/openapi-v1.yaml` (OpenAPI 3.1) y esquemas JSON de eventos SignalR en `packages/contracts-realtime/`.
  2. Configurar generación automática de SDK TypeScript (`packages/ts-sdk`), `global.json` (`.NET 10.0.300`), `Directory.Build.props`, `package.json` (`npm workspaces`) y `infrastructure/docker/docker-compose.base.yml` (PostgreSQL 17 + PostGIS 3.5 + Redis 7.4).
  3. Generar recorte cartográfico vectorial `.pmtiles` del Estado de México y ZMVM para desarrollo local sin dependencias externas de pago.
  4. Crear los 4 `git worktrees` aislados (`backend`, `frontend`, `mobile`, `secqa`).
- **Puerta de Calidad (Gate 2):** `docker compose up` saludable, `openapi-v1.yaml` validado sin errores y SDK TypeScript compilando en modo estricto.

### FASE 3 — Construcción del MVP Operativo *(Duración estimada: Semanas 2 a 5)*
Ejecución paralela en 4 worktrees aislados sobre los contratos congelados de Fase 2:
- **Backend (`eden-backend-engineer`):**
  - Migraciones SQL con PostGIS, `ltree`, particiones semanales `telemetry_positions` y políticas `FORCE ROW LEVEL SECURITY`.
  - Autenticación JWT asimétrica + Refresh Tokens rotativos con detección de reutilización + RBAC/ABAC.
  - Endpoints de jurisdicciones, concesionarios, rutas/derroteros, paradas, unidades, operadores y apertura/cierre de turnos (`shifts`).
  - Pipeline de ingesta `POST /api/v1/telemetry/batch` (`BoundedChannel` + Redis Pipeline + `NpgsqlBinaryImporter`) y `MobilityHub` en SignalR.
- **Mobile Conductor (`eden-mobile-engineer`):**
  - App `mobile-operator` (Expo CNG): autenticación vinculada a dispositivo, selección de unidad/ruta, inicio y cierre de jornada.
  - Rastreo GPS continuo en segundo plano (`Foreground Service` Android / `Background Location` iOS), máquina cinemática de ahorro de batería, cola offline `expo-sqlite` (`WAL`) Store-and-Forward y botón de incidente/pánico.
- **Frontend Gubernamental/Despacho (`eden-frontend-engineer`):**
  - Consola `web-console` (React 19 + Vite + Tailwind + MapLibre GL JS): mapa operativo a 60 FPS con interpolación cinemática, selector jerárquico jurisdicción/concesionario/ruta, monitoreo en vivo de unidades, gestión de catálogos e inspector de alertas.
- **Security & QA (`eden-security-qa`):**
  - Suite `Testcontainers` probando aislamiento RLS cross-tenant y consultas espaciales reales en PostGIS, pruebas unitarias (`>= 85%` en dominio/seguridad), pruebas E2E Playwright y puerta automatizada de higiene/secretos.
- **Puerta de Calidad (Gate 3 — MVP Funcional):** Flujo completo verificado de punta a punta con contenedores reales: inicio de turno -> envío de lotes GPS (en línea y tras desconexión simulada) -> persistencia PostGIS -> visualización fluida en mapa gubernamental -> cierre de turno -> 100% tests verdes.

### FASE 4 — Plataforma Ciudadana y Motor de ETA *(Duración estimada: Semanas 6 a 8)*
- **Tareas paralelas:**
  1. Motor híbrido de ETA en `telemetry-worker` (`ST_LineLocatePoint` en UTM 14N + velocidad media móvil exponencial `EWMA` por micro-tramo de 250 m + perfil histórico de 15 min + filtro de histéresis anti-saltos).
  2. Portal web ciudadano PWA (`apps/web-citizen`) y aplicación móvil ciudadana (`apps/mobile-citizen`) 100% funcionales sin registro obligatorio: paradas cercanas (`ST_DWithin`), buscador de destinos/rutas, seguimiento en vivo de unidades, rutas favoritas locales y avisos públicos de servicio.
  3. Auditoría de accesibilidad `WCAG 2.1 AA` (`@axe-core/playwright`) incluyendo tabla accesible sincronizada con el mapa.
- **Puerta de Calidad (Gate 4):** Latencia p95 de consulta pública de arribos `< 150 ms`, cero permisos de ubicación en segundo plano en app ciudadana y cero violaciones críticas/serias de accesibilidad.

### FASE 5 — Validación Técnica, Estrés y Piloto Controlado *(Duración estimada: Semanas 9 a 10)*
- **Tareas:**
  1. Pruebas de carga `k6`: simulación de 1,000 a 5,000 unidades concurrentes reportando cada 5 s + tormenta de reconexión (*backfill storm*) + miles de clientes SignalR.
  2. Pruebas en campo controlado con dispositivos Android/iOS físicos autorizados sobre derroteros reales del Estado de México (validando consumo real de batería en jornada completa, transición por zonas sin cobertura celular y precisión de ETA).
  3. Ajuste fino de umbrales espaciales (`corridor_buffer_m`) e histéresis para eliminar falsos positivos.
- **Puerta de Calidad (Gate 5):** Tasa de pérdida de paquetes GPS `0%` ante cortes de red celular, consumo de batería documentado y cumplimiento de SLAs de latencia bajo carga.

### FASE 6 — Producto Comercial Multiempresa e Interoperabilidad Institucional *(Duración estimada: Semanas 11 a 13)*
- **Tareas:**
  1. Publicador e importador nativo **GTFS Estático (`.zip`)** y **GTFS-Realtime (`.pb` Protobuf: `VehiclePositions`, `TripUpdates`, `ServiceAlerts`)**.
  2. Módulo forense de reproducción histórica de recorridos (`replay`), analítica ejecutiva de cumplimiento de frecuencias/kilómetros recorridos por concesionario y exportación firmada de reportes regulatorios (PDF/CSV/GeoParquet).
  3. Endurecimiento final: MFA WebAuthn/FIDO2 obligatorio para roles gubernamentales, bitácora inmutable `SHA-256` con verificación diaria, observabilidad OpenTelemetry + Prometheus/Grafana, respaldos automatizados cifrados y manuales de operación (`docs/runbooks/`).
- **Puerta de Calidad (Gate 6):** Auditoría integral de seguridad OWASP API Top 10 superada, cumplimiento LGPDPPSO / LFPDPPP verificado y feeds GTFS validados con el validador oficial de MobilityData.

### FASE 7 — Empaquetamiento Comercial y Despliegue de Pilotos Institucionales *(Duración estimada: Semana 14+)*
- **Tareas:**
  1. Entorno de demostración institucional aislado con datos reales de rutas públicas autorizadas (nunca telemetría ficticia engañosa; modo demostración explícitamente etiquetado cuando se reproduzcan trazas históricas grabadas).
  2. Dossier técnico-comercial para **Municipios**, **Empresas Concesionarias / Corredores** y **SEMOV / Gobierno Estatal**, anexos técnicos para licitación/adjudicación conforme a la Ley de Contratación Pública del Estado de México y Municipios, matriz de SLA y esquema de licenciamiento SaaS / On-Premise.
