# Biblioteca de Agent Skills Especializadas y Guía Multiagente — Eden Movilidad

**Ubicación de instalación:** `C:\Users\gonzo\Documents\EdenMovilidad\.agents\skills\` *(100% local al proyecto; cero modificación de configuraciones globales del sistema y aislada en `.gitignore` de entregables externos).*  
**Total de skills activas y verificadas:** **25 skills** (`15` oficiales/confiables reutilizadas + `10` skills de dominio creadas específicamente para Eden Movilidad).

---

## 1. Investigación, Criterios de Selección y Depuración Realizada

Antes de estructurar la biblioteca definitiva se auditaron todas las skills locales, globales y del registro público `skills.sh` bajo cuatro filtros de ingeniería:
1. **Compatibilidad real con el stack vigente (`ADR-007`):** TypeScript 5.8 estricto, Node.js 26 (`node:sqlite` WAL + PostgreSQL 17/PostGIS 3.5), Fastify 5, WebSockets (`ws`), React 19, Vite 6, Tailwind CSS v4, MapLibre GL JS 5, React Native / Expo CNG, Vitest 3 y Playwright.
2. **Procedencia y auditoría de seguridad:** Se priorizaron repositorios oficiales (`vercel-labs`, `supabase`, `expo`, `stripe/ai`, `getsentry`, `antfu`, `mcollina`, `mattpocock`, `currents-dev`) revisando su evaluación en Socket/Snyk e inspeccionando directamente el contenido de sus archivos `SKILL.md`.
3. **Eliminación de contradicciones y duplicidades:**
   - **Depuradas por cambio de lenguaje (`ADR-007`):** Se eliminaron `analyzing-dotnet-performance`, `dotnet-best-practices`, `dotnet-webapi` y `optimizing-ef-core-queries` para evitar instrucciones contradictorias de C#/EF Core frente al monorepo unificado TypeScript.
   - **Depuradas por riesgo o redundancia:** Se eliminó `design-system` (marcada con riesgo crítico en Snyk) y se consolidaron sub-skills repetitivas (`expo-data-fetching`, `expo-design-system`, `expo-dev-client`, `expo-native-ui`, `expo-router`, `vercel-composition-patterns`, `web-design-guidelines`) y borradores previos (`eden-maplibre-civic-ui`, `eden-offline-telemetry`, `eden-postgis-gtfs`) para mantener una ventana de contexto limpia, coherente y sin solapamientos.

---

## 2. Catálogo Completo por los 10 Dominios Especializados

| # | Dominio Requerido | Skills Oficiales / Confiables Instaladas | Skill Propia Creada en el Proyecto | Propósito Operativo Combinado |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Geospatial & Mobility** | *(Integrada con `@eden/geo-engine`)* | `eden-geospatial-mobility` | Snap-to-route geodésico, geocercas con histéresis, ETA híbrido EWMA, regla obligatoria de frescura de señal GPS, ruteo origen-destino, GTFS/GTFS-RT y límites éticos de analítica espacial. |
| **2** | **Backend Architecture** | `node` · `improve-codebase-architecture` · `antfu` | `eden-backend-architecture` | Diseño de módulos profundos en Node.js 26 / Fastify 5, validación Zod contra `@eden/contracts`, separación estricta Ciudadano / Concesionario ERP / Gobierno Municipal, idempotencia y difusión WebSocket por canales. |
| **3** | **Frontend Design** | `ui-ux-pro-max` · `impeccable` · `vercel-react-best-practices` | `eden-frontend-civic-ui` | Interfaces comerciales maduras sin estética genérica ni marcas de agua, MapLibre WebGL a 60 FPS, modo claro solar y oscuro 24/7, modo offline/ahorro de datos ciudadano, estados completos de carga/error y accesibilidad WCAG 2.1 AA. |
| **4** | **Mobile Engineering** | `expo-overview` · `vercel-react-native-skills` | `eden-mobile-telemetry` | Cabina de conductor con cero distracciones en marcha (`speed > 5 km/h`), Foreground GPS en segundo plano, corte estricto fuera de turno, ahorro cinemático de batería en 3 niveles, cola Store-and-Forward y botón SOS discreto. |
| **5** | **Security Auditing** | `security-and-hardening` · `security-review` | `eden-security-privacy-mx` | Modelo STRIDE/OWASP, JWT asimétrico Ed25519 + rotación de Refresh Tokens, MFA en cuentas privilegiadas, frontera de privacidad municipal (LGPDPPSO/LFPDPPP), reglas críticas SOS (ocultamiento público y cero paro remoto en marcha) y auditoría `SHA-256`. |
| **6** | **QA & Testing** | `vitest` · `playwright-best-practices` · `code-review` | `eden-qa-regression-gates` | Protocolo anti-regresión para preservar funcionalidades existentes, pruebas de integración reales sin mocks falsos, verificación E2E de cada botón/flujo, pruebas de reconexión en ráfaga y puerta cero secretos/marcas. |
| **7** | **Database Performance** | `supabase-postgres-best-practices` | `eden-database-geoperformance` | Separación estado vivo vs. historial masivo, afinación `node:sqlite` (`WAL`, lotes transaccionales) y `PostgreSQL 17 + PostGIS 3.5` (`GiST`, `BRIN`, `ltree`, particiones temporales, RLS `NOBYPASSRLS`) y respaldos obligatorios previos a migración. |
| **8** | **Trust & Safety** | *(Dominio especializado propio)* | `eden-trust-and-safety` | Ciclo obligatorio de 6 estados de reportes, prioridad inmediata de SOS sin filtro bloqueante, detección de evidencias duplicadas y ataques coordinados (*brigading*), prohibición de sanciones automáticas a conductores, derecho de réplica/apelación y anonimato del denunciante. |
| **9** | **Payment Engineering** | `stripe-best-practices` *(auditada)* | `eden-transit-payments` | Pagos de transporte QR dinámico firmado Ed25519 y validación abstracta NFC, operación offline acotada con topes antifraude, libro mayor contable de doble partida en centavos enteros, conciliación, reembolsos y suscripciones SaaS sin almacenar PAN/CVV. |
| **10** | **Product Strategy** | *(Complementa estrategia comercial local)* | `eden-product-strategy` | Arquitectura multi-cliente en un solo código base con `entitlements`, soberanía de propiedad intelectual, modelos flexibles (suscripción, cobro por unidad, licencia municipal, módulos premium) sin bloquear información básica al pasajero y filtro de priorización MRR. |

---

## 3. Detalle de Uso por Skill

### A. Skills Creadas para Eden Movilidad (`10`)
1. **[eden-geospatial-mobility](../../.agents/skills/eden-geospatial-mobility/SKILL.md)**  
   *Cuándo activarla:* Cálculo de distancias, proyecciones sobre polilíneas, geocercas de desvío o parada anormal, predicción ETA, buscador de viajes origen-destino, mapas de calor municipales o feeds GTFS/GTFS-RT.
2. **[eden-backend-architecture](../../.agents/skills/eden-backend-architecture/SKILL.md)**  
   *Cuándo activarla:* Creación o evolución de rutas HTTP en Fastify, contratos en `@eden/contracts`, canales WebSocket, separación de vistas empresa/gobierno o control modular de planes comerciales.
3. **[eden-frontend-civic-ui](../../.agents/skills/eden-frontend-civic-ui/SKILL.md)**  
   *Cuándo activarla:* Construcción o pulido de pantallas en `citizen-app`, panel empresarial de concesionarios o consola municipal, capas WebGL de MapLibre, accesibilidad AA y modo sin conexión ciudadano.
4. **[eden-mobile-telemetry](../../.agents/skills/eden-mobile-telemetry/SKILL.md)**  
   *Cuándo activarla:* Desarrollo en `driver-app` o paquete nativo Expo: bloqueo de distracciones durante conducción, GPS en segundo plano, ahorro de batería, cola local sin red y bandeja de aclaraciones del operador.
5. **[eden-security-privacy-mx](../../.agents/skills/eden-security-privacy-mx/SKILL.md)**  
   *Cuándo activarla:* Diseño o revisión de login, MFA, políticas RBAC/ABAC, aislamiento entre concesionarias, límites de acceso gubernamental, flujos de emergencia SOS, cumplimiento LFPDPPP/LGPDPPSO y respaldos cifrados.
6. **[eden-qa-regression-gates](../../.agents/skills/eden-qa-regression-gates/SKILL.md)**  
   *Cuándo activarla:* Antes de modificar cualquier módulo existente (línea base anti-regresión) y antes de dar por terminada una fase (suites Vitest, Playwright, carga e higiene).
7. **[eden-database-geoperformance](../../.agents/skills/eden-database-geoperformance/SKILL.md)**  
   *Cuándo activarla:* Definición de tablas SQL, índices espaciales `GiST`/`BRIN`, transacciones de lotes GPS, políticas `ROW LEVEL SECURITY` y creación de respaldos previos a migraciones.
8. **[eden-trust-and-safety](../../.agents/skills/eden-trust-and-safety/SKILL.md)**  
   *Cuándo activarla:* Reportes ciudadanos, calificaciones de servicio, centro de moderación, verificación anti-bots, detección de reportes coordinados y flujo de aclaración/apelación humana de conductores.
9. **[eden-transit-payments](../../.agents/skills/eden-transit-payments/SKILL.md)**  
   *Cuándo activarla:* Generación/validación de boletos QR o NFC, billetera de recargas, validación offline limitada, pasarelas bancarias tokenizadas, libro contable de partida doble, conciliación y suscripciones empresariales.
10. **[eden-product-strategy](../../.agents/skills/eden-product-strategy/SKILL.md)**  
    *Cuándo activarla:* Definición de alcance por fase, diseño de planes comerciales/licencias municipales, límites por unidad monitoreada, promociones locales y protección de propiedad intelectual.

### B. Skills Oficiales y de Comunidad Verificada Reutilizadas (`15`)
- **Backend & Arquitectura TS:** `node` (`mcollina/skills`), `improve-codebase-architecture` (`mattpocock/skills`), `antfu` (`antfu/skills`).
- **Frontend & UI/UX:** `ui-ux-pro-max` (`nextlevelbuilder`), `impeccable` (`pbakaus/impeccable`), `vercel-react-best-practices` (`vercel-labs/agent-skills`).
- **Mobile / React Native:** `expo-overview` (`expo/skills`), `vercel-react-native-skills` (`vercel-labs/agent-skills`).
- **Base de Datos:** `supabase-postgres-best-practices` (`supabase/agent-skills`).
- **Seguridad:** `security-and-hardening` (`addyosmani/agent-skills`), `security-review` (`getsentry/skills`).
- **QA, Testing & Revisión:** `vitest` (`antfu/skills`), `playwright-best-practices` (`currents-dev`), `code-review` (`mattpocock/skills`).
- **Pagos Certificados:** `stripe-best-practices` (`stripe/ai`, inspeccionada manualmente línea por línea).

### Cómo se Activan en el Entorno Multiagente
1. **Descubrimiento progresivo automático:** Al tener `C:\Users\gonzo\Documents\EdenMovilidad` abierto como workspace, el motor inyecta únicamente los metadatos (`name` + `description`) de `.agents/skills/*/SKILL.md` y cada agente carga el cuerpo completo solo cuando su tarea coincide con el dominio.
2. **Asignación explícita en delegación (`invoke_subagent`):** Al lanzar un subagente especialista, el CTO incluye en las primeras líneas de su instrucción la lectura obligatoria de las 2 a 4 skills asignadas a su rol (ver matriz siguiente), evitando que un agente de UI cargue reglas contables o que un agente de pagos cargue reglas de animación WebGL.

---

## 4. Matriz de Asignación Multiagente (Roles, Fronteras y Skills)

| Agente Especialista | Responsabilidad en la Evolución | Directorios Asignados | Skills Titulares Obligatorias |
| :--- | :--- | :--- | :--- |
| **CTO / Orchestrator** | Diagnóstico previo, preservación de funcionalidades, control de fases, aprobación de contratos e integración final. | Raíz, `AGENTS.md`, `project-management/**`, `docs/**` | `eden-product-strategy`, `improve-codebase-architecture`, `eden-qa-regression-gates` |
| **Agente 1 — Product & Commercial Strategist** | Empaquetado comercial multi-cliente, estructura de planes/licencias, viabilidad municipal y blindaje de PI. | `docs/market-research/**`, `project-management/**` | `eden-product-strategy` |
| **Agente 2 — Principal Systems & Data Architect** | Evolución aditiva de `@eden/contracts`, `@eden/geo-engine`, esquemas SQLite/PostGIS, RLS y migraciones con respaldo. | `packages/contracts/**`, `packages/geo-engine/**`, `infrastructure/**` | `eden-geospatial-mobility`, `eden-database-geoperformance`, `supabase-postgres-best-practices`, `improve-codebase-architecture` |
| **Agente 3 — Backend, Trust & Payments Engineer** | APIs Fastify, WebSockets, ERP de concesionarios, Centro SOS, motor Trust & Safety de 6 estados y libro contable QR/NFC/SaaS. | `services/mobility-api/**` | `eden-backend-architecture`, `node`, `eden-trust-and-safety`, `eden-transit-payments`, `stripe-best-practices`, `eden-database-geoperformance` |
| **Agente 4 — Frontend Civic, ERP & Municipal UX Engineer** | Aplicación web ciudadana, Panel Empresarial de Concesionarios y Panel Institucional Municipal (permisos separados). | `apps/web-console/**`, `apps/citizen-app/**` | `eden-frontend-civic-ui`, `ui-ux-pro-max`, `impeccable`, `vercel-react-best-practices`, `eden-geospatial-mobility` |
| **Agente 5 — Mobile & Driver Cabin Engineer** | Cabina de conductor cero distracciones, GPS en segundo plano, ahorro de batería, cola offline, SOS discreto y aclaraciones. | `apps/driver-app/**`, `docs/mobile-native-expo/**` | `eden-mobile-telemetry`, `expo-overview`, `vercel-react-native-skills`, `eden-transit-payments` |
| **Agente 6 — Security, Privacy & QA Auditor** | Revisión cruzada independiente, pruebas anti-regresión, aislamiento multiempresa/municipal, cumplimiento LFPDPPP/LGPDPPSO y E2E. | `tests/**`, `docs/security/**` | `eden-security-privacy-mx`, `security-and-hardening`, `security-review`, `eden-qa-regression-gates`, `vitest`, `playwright-best-practices`, `code-review`, `eden-trust-and-safety` |
