# Asignación del Equipo de Ingeniería y Dependencias — Eden Movilidad

**Coordinación General:** CTO / Director de Ingeniería  
**Modelo de Operación:** Desarrollo paralelo guiado por contratos (*Contracts-First*) con aislamiento por árboles de trabajo (`git worktree`) y verificación cruzada independiente.

---

## 1. Plantilla de Especialistas Asignados

| ID | Especialidad | Identificador Técnico | Responsabilidad Primaria | Entregables Clave por Fase |
| :--- | :--- | :--- | :--- | :--- |
| **CTO** | Dirección de Ingeniería e Integración | `orchestrator` | Gobernanza técnica, aprobación de contratos, control de dependencias, integración en `main` y relación ejecutiva. | `AGENTS.md`, `README.md`, ADRs, aprobación de Gate 0–7, integración continua. |
| **AGENTE 1** | Inteligencia de Mercado y Regulación | `eden-market-research` | Análisis del transporte en Edomex, competencia, estándares GTFS, COMPRAMEX y modelo comercial B2G/B2B2G. | Estudios en `docs/market-research/`, matriz regulatoria SEMOV/LCPEMyM, anexos técnico-comerciales (Fase 7). |
| **AGENTE 2** | Arquitectura de Software | `eden-software-architect` | Diseño distribuido, modelo multiempresa jerárquico (`ltree` + RLS), contratos OpenAPI/SignalR y motor matemático de ETA. | `docs/architecture/*`, `packages/contracts-openapi/*`, `packages/contracts-realtime/*`, generación de `packages/ts-sdk`. |
| **AGENTE 3** | Ingeniería Backend | `eden-backend-engineer` | Servicios en C# / ASP.NET Core (`.NET 10 LTS`), PostgreSQL 17 + PostGIS 3.5, Redis 7.4, SignalR, ingesta GPS y feeds GTFS-RT. | Solución `services/EdenMovilidad.sln`, `mobility-api`, `telemetry-worker`, `gtfs-service`, `db-migrator`, `infrastructure/docker/*`. |
| **AGENTE 4** | Ingeniería Frontend y Cartografía | `eden-frontend-engineer` |Interfaces React 19 + TypeScript + Vite + Tailwind CSS, mapas WebGL MapLibre + Deck.gl + PMTiles, accesibilidad AA. | `apps/web-console` (Panel Gubernamental/Concesionario), `apps/web-citizen` (Portal Ciudadano), `packages/ui-system`, `packages/geo-core`. |
| **AGENTE 5** | Ingeniería Móvil | `eden-mobile-engineer` | Aplicaciones Android/iOS en React Native + Expo (CNG), Foreground GPS, ahorro adaptativo de batería y cola SQLite offline. | `apps/mobile-operator` (App Conductores) y `apps/mobile-citizen` (App Ciudadana). |
| **AGENTE 6** | Seguridad, Cumplimiento y QA | `eden-security-qa` | Auditoría Zero Trust, validación anti-spoofing GPS, privacidad LGPDPPSO/LFPDPPP, pruebas con Testcontainers, k6 y Playwright. | `docs/security/*`, `tests/isolation-rls`, `tests/contract`, `tests/load-k6`, `tests/e2e-playwright`, puertas de higiene y secretos. |

---

## 2. Grafo de Dependencias Operativas

```mermaid
flowchart TD
    MKT["AGENTE 1: Investigación Regulatoria y GTFS"] --> ARCH["AGENTE 2: Contratos OpenAPI 3.1 + SignalR + DDL PostGIS"]
    CTO_APP["CTO: Congelamiento de Contratos y Semilla Monorepo"]
    ARCH --> CTO_APP
    CTO_APP --> BE["AGENTE 3: Backend .NET 10 + PostGIS + Redis (wt-backend)"]
    CTO_APP --> FE["AGENTE 4: Web Console + Web Citizen + MapLibre (wt-frontend)"]
    CTO_APP --> MOB["AGENTE 5: Mobile Operator + Mobile Citizen (wt-mobile)"]
    CTO_APP --> QA["AGENTE 6: Harness Testcontainers + k6 + Playwright (wt-secqa)"]
    BE --> REV["AGENTE 6: Auditoría Cruzada Independiente"]
    FE --> REV
    MOB --> REV
    REV --> INT["CTO: Integración Verificada en main"]
```

---

## 3. Reglas de Interacción y Resolución de Bloqueos

1. **Desacoplamiento por SDK Generado:** Una vez que `AGENTE 2` publica `openapi-v1.yaml` y genera `packages/ts-sdk`, `AGENTE 3` (Backend), `AGENTE 4` (Frontend) y `AGENTE 5` (Mobile) avanzan en paralelo sin esperarse mutuamente.
2. **Prohibición de Edición Cruzada:** Si Frontend o Mobile detectan la necesidad de un campo adicional en un endpoint o evento SignalR, no editan `services/` ni `packages/contracts-*/`: escalan la solicitud al CTO y `AGENTE 2` para emitir una actualización controlada de contrato.
3. **Veto de Calidad:** `AGENTE 6` (Security & QA) posee facultad de bloqueo técnico sobre cualquier entregable que carezca de pruebas reales en contenedor, viole el aislamiento multiempresa RLS, exponga datos personales o incluya plantillas genéricas / marcas no autorizadas.
