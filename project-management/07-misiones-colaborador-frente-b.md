# Misión Activa para Colaborador (`T0M0CAFESIT0`) — Fase 8B: Service Worker Web Push VAPID + UI Bento Glass de Liquidaciones ERP + Suite E2E Playwright

## Historial Verificado e Integrado en `main` (`100%`)
1. **PR #1 (`feat/frente-a`):** CI/CD GitHub Actions, MFA TOTP RFC 6238, `PostgreSQL 17 + PostGIS 3.5 + RLS`, Stripe/Conekta `HMAC-SHA256` y Caddy HTTPS.
2. **PR #2 (`feat/rediseno-glass-3d-60fps-osrm`):** 20 rutas terrestres con geometría OSRM real `Ida` y `Vuelta` (`< 20 m`), Mexicable aéreo y `@eden/ui-3d-fleet` (`Three.js` 3D volumétrico a 60 FPS).
3. **Fase 7A (`feat/frente-a-avl-redis-gtfsrt-cfdi40`):** Hardware AVL Teltonika Codec 8E / Queclink (`DIN1` SOS), Redis Pub/Sub RESP2, GTFS-Realtime v2.0 `.pb` Protobuf y motor SAT CFDI 4.0.
4. **PR #3 (`feat/ui-real-glass-ergonomia-mobile` — Fase 7B al 100%):** Vidrio óptico translúcido real (`0.28–0.38` + `blur(20px) saturate(215%)`) en paneles y cuadros de texto, riel izquierdo de `60px`, bitácora SHA-256 humanizada y Super-App Nativa Android/iOS Expo CNG (`apps/driver-mobile-expo` + `.apk` con 22 líneas OSRM y 8 pestañas Bento).
5. **Fase 7C + Fase 8A (`feat/frente-a-fase7c-vapid-whatsapp-watchdog-settlements` — Integrado en `main` con `38/38` pruebas Vitest):**
   - **Web Push RFC 8292 VAPID + RFC 8291 (`aes128gcm`)** en `services/mobility-api/src/notifications-gateway.ts`: `GET /api/v1/notifications/vapid-public-key`, `POST /api/v1/notifications/push/subscribe`, `DELETE /api/v1/notifications/push/subscribe/:subscriptionId` y disparo automático cuando una unidad entra a `<= 3 min` (suprimido estrictamente durante SOS activo).
   - **WhatsApp Cloud API / SMS OTP y Viaje Compartido:** `POST /api/v1/notifications/otp/send`, `POST /api/v1/notifications/otp/verify` (entrega `phoneVerificationToken` `pv1.*` integrable en `/api/v1/trust/reports`), `POST /api/v1/notifications/whatsapp/share-trip` (y despacho automático en `/api/v1/trips/share` con `trustedContactPhone`) + webhook `POST /api/v1/notifications/webhooks/whatsapp` con firma `HMAC-SHA256`.
   - **Watchdog SOS 60s:** `services/mobility-api/src/sos-escalation-watchdog.ts` escala automáticamente `PRIORITY_OPEN -> ESCALATED` tras `60 s` sin acuse humano, sellando `SOS_AUTO_ESCALATED_60S` en `SHA-256` y emitiendo `WsServerEvent` `{ type: 'SOS_ALERT_ESCALATED', ... }` solo a monitoreo/autoridad.
   - **Motor de Liquidaciones Diarias ERP + Cloud APK:** `services/mobility-api/src/erp-settlements.ts` (`GET /api/v1/erp/settlements/preview`, `GET /api/v1/erp/settlements`, `GET /api/v1/erp/settlements/:settlementId`, `POST /api/v1/erp/settlements/cutoff`) con cuadre exacto de partida doble y bloqueo `403` ante `MunicipalAuthority`, más `infrastructure/docker/Dockerfile.prod`, `docker-compose.prod.yml` y `Caddyfile.prod`.

---

## TU TURNO ACTIVO (Fase 8B — Frente B)

Sincroniza `main` antes de abrir tu rama:
```bash
git checkout main
git pull origin main
npm install
npm run typecheck && npm test
git checkout -b feat/frente-b-fase8b-sw-push-settlements-e2e
```

Respeta las **6 Invariantes Intocables de `AGENTS.md`**, el vidrio óptico translúcido real (`0.28–0.38` + inputs esmerilados `.glass-input`), la ergonomía minimalista sin exceso de texto y `0` códigos crudos en UI (agrega en `packages/ui-3d-fleet/src/humanLabels.ts` etiquetas explícitas si muestras nuevos tipos contables como `CONCESSIONAIRE_SETTLEMENT_PAYOUT`).

---

### Bloque 1 — Conexión Web Push Service Worker + OTP/WhatsApp en `apps/citizen-app`
- **Archivos objetivo:** `apps/citizen-app/public/sw-push.js`, `apps/citizen-app/src/**`.
- **Entregables:**
  1. **Service Worker Real (`public/sw-push.js`):** Escucha eventos `push` (decodificando el JSON de `WebPushArrivalNotificationPayload` descifrado por el navegador desde `aes128gcm`) y `notificationclick` para enfocar o abrir la parada/unidad en el mapa 3D.
  2. **Suscripción VAPID en 1 clic al activar *"Avisarme"* en una estación:** Consulta `GET /api/v1/notifications/vapid-public-key`, convierte `publicKey` Base64URL a `Uint8Array` para `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` y registra en `POST /api/v1/notifications/push/subscribe` (con *fallback* elegante a notificación local cuando el navegador corra sin permiso Push o en entorno sin Push Service).
  3. **Verificación rápida OTP y envío WhatsApp en Viaje Compartido (`TRK-*`):** Permite capturar teléfono opcional del contacto en *Compartir Viaje* para despachar por `/api/v1/trips/share` y verificación opcional OTP de 6 dígitos en reportes ciudadanos (`/api/v1/notifications/otp/send` y `/verify` -> `phoneVerificationToken`) con micro-copy ultra limpio en cristal esmerilado.

---

### Bloque 2 — Pestaña Bento de Liquidaciones Financieras ERP + Banner de Escalamiento SOS 60s en `apps/web-console`
- **Archivos objetivo:** `apps/web-console/src/**` y `packages/ui-3d-fleet/src/humanLabels.ts`.
- **Entregables:**
  1. **Sub-pestaña Bento *"Liquidaciones"* dentro del módulo ERP Concesionario (o Fiscal/Pagos, oculta para `MunicipalAuthority`):**
     - Consume `GET /api/v1/erp/settlements/preview` y `GET /api/v1/erp/settlements`.
     - Muestra con diseño de vidrio óptico real y mínimo texto: **Ingresos Brutos QR/NFC**, **Reembolsos**, **Comisión PSP (`1.85%`)**, **Reserva Tecnológica (`0.65%`)**, **Neto SPEI a Dispersar** (cifra protagonista `Outfit`), indicador luminoso `● Partida doble cuadrada` y desglose compacto por línea.
     - Botón **"Ejecutar Corte SPEI"** (`POST /api/v1/erp/settlements/cutoff` con CLABE enmascarada en `.glass-input`) e historial de actas `SETL-*` con descarga de comprobante de liquidación.
  2. **Reacción en vivo a `SOS_ALERT_ESCALATED` (Watchdog 60s):** Cuando llegue por WebSocket el evento `SOS_ALERT_ESCALATED` en sesiones `ControlCenterOperator` o `StateAuthority`, actualizar de inmediato el estado de la alerta SOS en pantalla a *"Escalada a supervisión estatal"* con pulso visual prioritario sin recargar la página.

---

### Bloque 3 — Suite E2E Automatizada con Playwright (`tests/e2e/` o `playwright.config.ts`)
- **Archivos objetivo:** `playwright.config.ts`, `tests/e2e/**`, script `test:e2e` en `package.json` (manteniendo `npm test` de Vitest rápido y determinista).
- **Entregables:**
  1. Configurar **Playwright** verificando de extremo a extremo contra el stack real (`mobility-api`, `web-console`, `citizen-app`, `driver-app`):
     - Flujo 1: Consola Web carga mapa 3D WebGL, cambia entre `SEMOV` / `Concesionario` / `Municipio` (comprobando que Municipio no ve finanzas ERP), ejecuta un corte de Liquidación ERP y timbra un CFDI 4.0 con inputs de vidrio translúcido y `0` enums crudos (`SNAKE_CASE`).
     - Flujo 2: App Ciudadana planifica ruta puerta a puerta sobre trazos OSRM, emite pase dinámico QR `Ed25519` (`EDENQR1.*`), la Cabina del Conductor inicia turno y valida ese pase QR sin doble cobro.
     - Flujo 3: Activación de alerta SOS oculta de inmediato la unidad en la vista pública ciudadana mientras permanece visible en el Centro de Monitoreo C5.

---

## Puerta de Calidad Obligatoria antes de abrir PR

```bash
npm run typecheck
npm test
npm run build
```
Todos los comandos deben finalizar con **`0` errores** y `100%` de pruebas aprobadas, actualizando `project-management/04-project-progress.md` con Fase 8B al `100%`.
