# Eden Movilidad

Plataforma tecnológica integral de movilidad pública, telemetría geoespacial y supervisión operativa multiempresa para México, diseñada inicialmente para las condiciones regulatorias, geográficas y operativas del **Estado de México**.

---

## 1. Componentes de la Plataforma

1. **Consola Gubernamental y Centro de Despacho (`apps/web-console`)**  
   Monitoreo cartográfico WebGL en vivo a 60 FPS, supervisión multijurisdiccional (Estado, Región, Municipio) y operación aislada por empresa concesionaria, gestión de rutas, derroteros, unidades, operadores, turnos, reproducción histórica forense, alertas operativas y auditoría inmutable.
2. **Aplicación de Operadores (`apps/mobile-operator`)**  
   Identificación vinculada a dispositivo, apertura y cierre de jornada por unidad y ruta, rastreo GPS continuo en segundo plano con ahorro cinemático de batería, almacenamiento local resiliente ante falta de señal celular (`SQLite Store-and-Forward`) y botón de emergencia/incidencia.
3. **Aplicación y Portal Ciudadano (`apps/mobile-citizen`, `apps/web-citizen`)**  
   Consulta pública sin registro obligatorio: mapa en tiempo real, paradas cercanas, buscador de destinos, tiempos estimados de llegada (ETA) con nivel de certidumbre, rutas favoritas y avisos oficiales de servicio.
4. **Plataforma de Datos e Interoperabilidad (`services/*`)**  
   Ingesta GPS asíncrona de alta frecuencia, motor geoespacial sobre PostgreSQL/PostGIS y Redis, aislamiento multiempresa `Row-Level Security (RLS)` y publicación nativa de estándares abiertos **GTFS Estático** y **GTFS-Realtime v2.0**.

---

## 2. Arquitectura Tecnológica Base

| Capa | Tecnología Seleccionada | Propósito |
| :--- | :--- | :--- |
| **Backend y Tiempo Real** | C# 14 · ASP.NET Core (`.NET 10 LTS`) · SignalR | APIs REST OpenAPI 3.1, canales asíncronos de ingesta y difusión WebSocket horizontal. |
| **Datos y Geoespacial** | PostgreSQL 17 · PostGIS 3.5 · `ltree` · Redis 7.4+ | Persistencia espacial `GEOGRAPHY`/`UTM 14N`, particiones semanales, RLS multiempresa y estado caliente en memoria. |
| **Frontend Web y Mapas** | React 19 · TypeScript · Vite · Tailwind CSS · MapLibre GL JS · Deck.gl · Protomaps PMTiles | Interfaces institucionales accesibles (WCAG 2.1 AA) y cartografía vectorial soberana sin cobro por vista. |
| **Aplicaciones Móviles** | React Native · Expo (CNG / Development Builds) · SQLite WAL | Servicios nativos de ubicación en segundo plano y sincronización offline-first. |
| **Infraestructura y QA** | Docker · Linux · OpenTelemetry · Testcontainers · k6 · Playwright | Despliegue reproducible, observabilidad estructurada y verificación automatizada sobre contenedores reales. |

---

## 3. Estructura del Repositorio

```text
EdenMovilidad/
├── apps/                   # Aplicaciones cliente (web-console, web-citizen, mobile-operator, mobile-citizen)
├── services/               # Servicios backend .NET 10 LTS (mobility-api, telemetry-worker, gtfs-service, db-migrator)
├── packages/               # Contratos canónicos (OpenAPI 3.1, SignalR), SDK TypeScript, núcleo geo y sistema UI
├── infrastructure/         # Docker Compose, inicialización PostGIS/RLS, pipeline PMTiles y observabilidad
├── docs/                   # Arquitectura, contratos, ADRs, sistema de diseño, seguridad e investigación de mercado
├── tests/                  # Suites independientes de contrato, aislamiento RLS, carga k6 y E2E Playwright
├── project-management/     # Asignaciones del equipo, registro de riesgos, roadmap y progreso del proyecto
└── AGENTS.md               # Gobernanza de ingeniería, roles, reglas de aislamiento y puertas de calidad
```

---

## 4. Índice de Documentación Estratégica y Técnica

### Gobernanza y Gestión del Proyecto
- [Organización de Ingeniería y Gobernanza (`AGENTS.md`)](./AGENTS.md)
- [Asignación de Especialistas y Dependencias](./project-management/01-agent-assignments.md)
- [Registro Maestro de Riesgos](./project-management/02-risk-register.md)
- [Roadmap Maestro y Plan de Implementación](./project-management/03-roadmap-and-implementation-plan.md)
- [Estado y Progreso del Proyecto](./project-management/04-project-progress.md)

### Investigación de Mercado y Contratación Pública (Fase 1)
- [Mercado de Movilidad en el Estado de México y Análisis Competitivo](./docs/market-research/01-edomex-mobility-and-competitors.md)
- [Contratación Pública (COMPRAMEX / LCPEMyM), Estrategia B2G/B2B2G y Estructura de Costos](./docs/market-research/02-public-procurement-and-commercial-model.md)

### Arquitectura, Contratos, Diseño y Seguridad (Fase 2 Preliminar)
- [Arquitectura del Sistema, Modelo Multiempresa, DDL y Contratos Completos](./docs/architecture/01-architecture-and-contracts.md)
- [Resumen Ejecutivo de Contratos REST, SignalR y Sincronización Offline](./docs/architecture/02-api-contracts-summary.md)
- [Registro de Decisiones Técnicas (ADR-001 a ADR-006)](./docs/architecture/03-technical-decisions-adr.md)
- [Identidad Visual y Sistema de Diseño Cívico](./docs/design-system/01-visual-identity-and-civic-ui.md)
- [Seguridad Zero Trust, Cumplimiento LGPDPPSO/LFPDPPP y Estrategia de QA](./docs/security/01-security-compliance-and-qa.md)

---

## 5. Estado Actual

El repositorio ha completado la **Fase 0 (Descubrimiento)**, la **Fase 1 (Investigación)** y el diseño preliminar de **Fase 2 (Arquitectura y Contratos)**. No se ha iniciado la escritura de código aplicativo en espera de la aprobación ejecutiva de la arquitectura, la estructura definitiva y las decisiones técnicas propuestas.
