# Misiones Siguientes para Colaborador (`T0M0CAFESIT0`) — Frente B y Salida a Campo Edomex

**Estado previo verificado e integrado en `main`:**
- Tu **PR #1 (`feat/frente-a`)** fue auditado, aprobado e integrado en `main` (CI/CD GitHub Actions, MFA TOTP RFC 6238, adaptador `PostgreSQL 17 + PostGIS 3.5 + RLS`, pasarelas certificadas Stripe/Conekta con webhooks `HMAC-SHA256` y despliegue HTTPS con Caddy).
- Además, `main` ya incluye soporte estatal completo para las **modalidades reales del Estado de México (`Mexibús`, `Camiones`, `Microbuses`, `Combis` y `Trolebús`)** con **22 corredores** y **renderizado WebGL *top-down* rotatorio a 60 FPS estilo DiDi con cámara de seguimiento 3D** en los tres mapas.

Antes de comenzar cualquier misión, sincroniza tu repositorio local:
```bash
git checkout main
git pull origin main
npm install
npm run typecheck && npm test
```

---

## Reglas para todas las Misiones (Recordatorio Rápido)
1. **Una rama y un Pull Request por misión** (ej. `git checkout -b feat/frente-b-expo-android`).
2. **Respetar las 6 Invariantes Intocables de `AGENTS.md`** (separación ERP vs. Municipio `403`, SOS oculto de mapas públicos y sin paro remoto `403`, Trust & Safety sin sanciones automáticas, PCI-DSS `422` sin PAN/CVV crudos, cero marcas de agua de IA / cero `Inter`/`Roboto` / cero emojis en UI, y honestidad de telemetría GPS).
3. **Soportar explícitamente todas las modalidades de Edomex:** `Mexibús`, `Camión`, `Microbús`, `Combi` y `Trolebús` (`resolveFleetVisualKind` en `@eden/contracts`).
4. **Puerta obligatoria antes de `git push`:** `npm run typecheck && npm test && npm run build` con `0` errores.

---

## Misión 1 (Prioridad Máxima) — App Nativa Android/iOS de Cabina con Expo CNG
- **Rama sugerida:** `feat/frente-b-expo-android-cabin`
- **Directorio exclusivo de escritura:** `apps/driver-mobile-expo/**` y `docs/mobile-native-expo/**` (sin romper `apps/driver-app` web).
- **Objetivo:** Empaquetar la cabina de operadores de **camiones, combis, microbuses y mexibuses** en una app nativa real con **Expo Continuous Native Generation (CNG)** lista para compilar `.apk` Android de prueba en ruta.
- **Entregables requeridos:**
  1. `apps/driver-mobile-expo/` configurado con `expo-location` (*Android Foreground Service* con notificación persistente solo durante turno activo), `expo-task-manager`, `expo-sqlite` (cola `WAL` *Store-and-Forward* para >100,000 coordenadas sin señal) y `expo-secure-store` (tokens `Ed25519`).
  2. Envío mediante el protocolo compacto existente (`POST /api/v1/telemetry/compact`) y muestreo adaptativo en 3 estados (`APPROACH_OR_TURN`, `CRUISE`, `STATIONARY_DWELL`).
  3. Cierre estricto de servicio (`Location.stopLocationUpdatesAsync`) al finalizar jornada, HUD de cero distracciones en movimiento (`> 5 km/h`), selector de unidad (`Camión`, `Combi`, `Microbús`, `Mexibús`), botón **SOS Discreto Silencioso** y lector nativo de cámara (`expo-camera`) para validar boletos `EDENQR1.*`.
  4. Pruebas unitarias de la cola nativa/sincronización en `tests/` y guía paso a paso `eas.json` / Gradle local para generar el `.apk`.

---

## Misión 2 — Notificaciones Push VAPID, WhatsApp/SMS y Escalamiento SOS
- **Rama sugerida:** `feat/frente-b-notificaciones-whatsapp-push`
- **Archivos objetivo:** `services/mobility-api/src/notifications-gateway.ts`, endpoints aditivos en `services/mobility-api/src/app.ts`, suscripción Push en `apps/citizen-app/**` y pruebas en `tests/notifications-and-sos-escalation.test.ts`.
- **Objetivo:** Conectar canales reales de alerta para pasajeros, contactos de confianza y operadores del Centro de Monitoreo (con modo `SANDBOX_LOCAL` determinista cuando no haya llaves externas configuradas, igual que hiciste en `psp-gateways.ts`).
- **Entregables requeridos:**
  1. **Web Push (RFC 8292 VAPID con `node:crypto`):** Suscripción ciudadana para recibir notificación cuando su Combi, Microbús, Camión o Mexibús esté a `<= 3 min` de su parada, incluso con la pestaña en segundo plano.
  2. **Adaptador WhatsApp Cloud API / Twilio SMS:**
     - Envío de código OTP para verificar teléfono ciudadano (`reporterPhoneVerified: true`) en reportes Trust & Safety.
     - Envío directo al contacto de confianza del enlace de **Compartir Viaje (`TRK-*`)** con placa/económico y línea.
  3. **Watchdog de Escalamiento SOS:** Si una alerta SOS en estado `PRIORITY_OPEN` supera `60 segundos` sin pasar a `ACKNOWLEDGED`, incrementar automáticamente `escalationLevel`, registrar evento en `immutable_audit_events` y emitir evento WebSocket prioritario a `ControlCenterOperator` y `StateAuthority`.

---

## Misión 3 — Pasarela Hardware GPS AVL (Combís/Camiones) + Redis Pub/Sub + GTFS-RT Protobuf
- **Rama sugerida:** `feat/frente-b-avl-redis-gtfsrt`
- **Archivos objetivo:** `services/mobility-api/src/avl-ingestor.ts`, `services/mobility-api/src/redis-pubsub-adapter.ts`, `services/mobility-api/src/gtfs-rt-protobuf.ts` y `tests/avl-redis-gtfsrt.test.ts`.
- **Objetivo:** Permitir que concesionarios de Edomex que ya tienen GPS físicos instalados en sus combis, microbuses o camiones (Teltonika / Queclink) se conecten sin depender solo del celular, y escalar el WebSocket horizontalmente entre varios contenedores.
- **Entregables requeridos:**
  1. **Ingestor AVL:** Decodificador de tramas de hardware GPS vehicular (formato JSON/HTTP Gateway y parser binario ligero Teltonika Codec 8E) que normalice hacia `engine.ingestBatch(...)` con `sourceMode: 'AVL_GATEWAY'` y soporte botón físico de pánico cableado en la unidad (`input DIN1 -> SOS silentDiscrete`).
  2. **Adaptador Redis Pub/Sub opcional (`REDIS_URL`):** Igual que `PostgresPostgisRlsAdapter.fromEnvIfConfigured()`, si `REDIS_URL` está presente, publicar y recibir actualizaciones de vehículos/incidentes entre múltiples réplicas de `mobility-api` sin perder el modo en memoria local cuando Redis no esté activo.
  3. **GTFS-Realtime Binario (`application/x-protobuf`):** Agregar soporte `?format=pb` en `/api/v1/gtfs/edomex/realtime/:feedType` codificando `FeedMessage` oficial v2.0 en Protobuf ligero sin exponer jamás unidades en SOS activo (Invariante 2).

---

## Misión 4 — Facturación Electrónica Mexicana CFDI 4.0 (Concesionarios y Pasajeros)
- **Rama sugerida:** `feat/frente-b-facturacion-cfdi40`
- **Archivos objetivo:** `services/mobility-api/src/cfdi-invoicing.ts`, panel de facturación fiscal en `apps/web-console/**` / `apps/citizen-app/**` y `tests/cfdi-invoicing.test.ts`.
- **Objetivo:** Cerrar el ciclo administrativo fiscal en México para empresas transportistas y usuarios.
- **Entregables requeridos:**
  1. Validación estricta de RFC mexicano (persona moral y física), Código Postal fiscal, Régimen Fiscal SAT (`601`, `612`, `626`, `616`) y Uso de CFDI (`G03`, `D10`, `S01`).
  2. Adaptador PAC certificado (Facturapi / SW Sapien con modo `SANDBOX_LOCAL` cuando no haya `FACTURAPI_SECRET_KEY`), vinculado de forma idempotente a transacciones `SETTLED` del libro mayor (`SAAS_SUBSCRIPTION_INVOICE` y `WALLET_TOPUP_PSP`), registrando UUID fiscal y timbre en la bitácora inmutable `SHA-256`.
