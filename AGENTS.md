# Organización de Ingeniería, Gobernanza Multiagente y Asignación de Skills — Eden Movilidad

Este documento define la estructura del equipo multiagente, las responsabilidades por especialidad, las skills obligatorias que cada agente debe cargar desde `.agents/skills/`, las fronteras de escritura en el monorepo TypeScript y las puertas de calidad para la evolución comercial de **Eden Movilidad**.

---

## 1. Roles Especializados y Skills Asignadas

### Dirección de Ingeniería (CTO / Orchestrator)
- **Responsabilidades:** Auditar el estado previo antes de cada fase, preservar las funcionalidades existentes, custodiar la arquitectura unificada (`ADR-007`), aprobar contratos, coordinar subagentes sin colisiones e integrar cambios verificados.
- **Skills asignadas:** `eden-product-strategy`, `improve-codebase-architecture`, `eden-qa-regression-gates`.

### Especialidad 1 — Estrategia de Producto, Mercado y Monetización (`Product & Market Strategist`)
- **Responsabilidades:** Empaquetado comercial multi-cliente (Ciudadanos, Concesionarios, Gobiernos Municipales) en un solo código base, diseño flexible de planes/suscripciones/licencias municipales, soberanía de propiedad intelectual y priorización orientada a ingresos recurrentes.
- **Skills asignadas:** `eden-product-strategy`.

### Especialidad 2 — Arquitectura de Sistemas, Geoespacial y Datos (`Principal Systems & Data Architect`)
- **Responsabilidades:** Evolución aditiva y compatible de `@eden/contracts` y `@eden/geo-engine`, modelado espacial, algoritmos de ETA/ruteo O-D, indexación y migraciones con respaldo previo sobre `node:sqlite` (`WAL`) y `PostgreSQL 17 + PostGIS 3.5` (`RLS`).
- **Skills asignadas:** `eden-geospatial-mobility`, `eden-database-geoperformance`, `supabase-postgres-best-practices`, `improve-codebase-architecture`.

### Especialidad 3 — Ingeniería Backend, Trust & Safety y Pagos (`Backend, Trust & Payments Engineer`)
- **Responsabilidades:** Servicios TypeScript / Node.js 26 / Fastify 5 en `services/mobility-api`, difusión WebSocket por canales, separación estricta entre ERP de Concesionarios y Panel Municipal, Centro de Monitoreo SOS, motor **Trust & Safety** de 6 estados y libro contable de pagos QR/NFC y suscripciones SaaS con procesadores certificados.
- **Skills asignadas:** `eden-backend-architecture`, `node`, `antfu`, `eden-trust-and-safety`, `eden-transit-payments`, `stripe-best-practices`, `eden-database-geoperformance`.

### Especialidad 4 — Ingeniería Frontend, Cartografía y UX Comercial (`Frontend Civic, ERP & Municipal Engineer`)
- **Responsabilidades:** Interfaces React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + MapLibre GL JS 5 en `apps/citizen-app` y `apps/web-console` (vistas separadas Empresarial y Gubernamental), visualización a 60 FPS con frescura real de señal GPS, modo ahorro de datos/offline ciudadano y accesibilidad WCAG 2.1 AA.
- **Skills asignadas:** `eden-frontend-civic-ui`, `ui-ux-pro-max`, `impeccable`, `vercel-react-best-practices`, `eden-geospatial-mobility`.

### Especialidad 5 — Ingeniería Móvil y Telemetría de Cabina (`Mobile & Driver Cabin Engineer`)
- **Responsabilidades:** Aplicación de conductores (`apps/driver-app` y empaquetado nativo Expo React Native CNG): ergonomía de cero distracciones durante la conducción, GPS automático en segundo plano, ahorro cinemático de batería, cola local Store-and-Forward, detección de paradas anormales/desconexión, botón SOS discreto y módulo de aclaraciones del conductor.
- **Skills asignadas:** `eden-mobile-telemetry`, `expo-overview`, `vercel-react-native-skills`, `eden-transit-payments`.

### Especialidad 6 — Auditoría de Seguridad, Privacidad y QA (`Security, Privacy & QA Auditor`)
- **Responsabilidades:** Revisión cruzada independiente, pruebas anti-regresión, verificación de aislamiento multiempresa y límite de privacidad gubernamental (LFPDPPP / LGPDPPSO), validación de invariantes críticas SOS y Trust & Safety, suites `Vitest` y `Playwright`, pruebas de carga e higiene de secretos y marcas.
- **Skills asignadas:** `eden-security-privacy-mx`, `security-and-hardening`, `security-review`, `eden-qa-regression-gates`, `vitest`, `playwright-best-practices`, `code-review`, `eden-trust-and-safety`.

---

## 2. Reglas Operativas Innegociables

1. **Auditar y Preservar Primero:** Ningún agente modifica o elimina funcionalidades existentes sin auditar sus dependencias, justificar el cambio y ejecutar la línea base de pruebas (`npm run build:packages` y `npm test`).
2. **Contratos y Seguridad Primero:** Todo nuevo módulo define primero sus esquemas `Zod` y matriz de permisos RBAC/ABAC en `@eden/contracts` antes de implementar UI o endpoints.
3. **Aislamiento Estricto por Directorio:** Cada subagente escribe únicamente dentro de sus carpetas asignadas para impedir colisiones en trabajo paralelo.
4. **Revisión Cruzada Independiente:** Ningún especialista aprueba su propio entregable; `Security, Privacy & QA` audita cada fase.
5. **Honestidad Operativa Total:** Prohibidos los botones sin funcionamiento, los datos de prueba presentados como reales, las unidades sin marca temporal de última recepción GPS, las promesas de respuesta policial automática sin convenio y cualquier marca de agua o referencia decorativa a herramientas generativas.

---

## 3. Matriz de Propiedad de Directorios

| Frente / Especialidad | Escritura Exclusiva (`RW`) | Solo Lectura (`RO`) |
| :--- | :--- | :--- |
| **CTO / Arquitectura** | `packages/contracts/**`, `packages/geo-engine/**`, `packages/edomex-catalog/**`, `infrastructure/**`, `docs/**`, `project-management/**`, `AGENTS.md`, `README.md` | Todo el repositorio |
| **Backend, Trust & Payments** | `services/mobility-api/**` | `packages/**`, `docs/**` |
| **Frontend Civic, ERP & Municipal** | `apps/web-console/**`, `apps/citizen-app/**` | `packages/**`, `docs/**` |
| **Mobile & Driver Cabin** | `apps/driver-app/**`, `docs/mobile-native-expo/**` | `packages/**`, `docs/**` |
| **Security, Privacy & QA** | `tests/**`, `docs/security/**` | Todo el repositorio (auditoría) |
