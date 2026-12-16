# Misiones Activas para Colaborador (`T0M0CAFESIT0`) — Fase 7 Frente B (Push VAPID + WhatsApp/SMS + Watchdog SOS 60s + Expo Android)

## Historial Verificado e Integrado en `main` (`100%`)
1. **PR #1 (`feat/frente-a`):** CI/CD GitHub Actions, MFA TOTP RFC 6238, `PostgreSQL 17 + PostGIS 3.5 + RLS`, pasarelas Stripe/Conekta con webhooks `HMAC-SHA256` y despliegue HTTPS con Caddy.
2. **PR #2 (`feat/rediseno-glass-3d-60fps-osrm` — Misión Prioritaria 0 `Q1–Q6` al 100%):** 20 rutas terrestres con trazado OSRM real independiente en `Ida` y `Vuelta` (`< 20 m`), Mexicable aéreo, paquete `@eden/ui-3d-fleet` (`Three.js` 3D volumétrico por modalidad a 60 FPS con `IndexedPolyline` sin `setData` por frame) y rediseño de vidrio óptico multicapa bajo ISO 9241 e ISO 9001.
3. **Fase 7 Frente A (`feat/frente-a-avl-redis-gtfsrt-cfdi40` — Integrado en `main`):**
   - Ingestor físico **AVL Teltonika (Codec 8 / 8 Extended con CRC-16/IBM) y Queclink (`@GTFRI` / `@GTSOS`)** en `services/mobility-api/src/avl-ingestor.ts` con autenticación Luhn de IMEI, SOS silencioso prioritario en `DIN1` y cuarentena anti-spoofing.
   - Bus distribuido **Redis Pub/Sub (`REDIS_URL` con protocolo nativo RESP2 TCP/TLS y fallback transparente en memoria)** en `services/mobility-api/src/redis-pubsub-adapter.ts`.
   - Interoperabilidad abierta **GTFS-Realtime v2.0 Binario (`application/x-protobuf`)** en `services/mobility-api/src/gtfs-rt-protobuf.ts` (`vehicle-positions.pb`, `trip-updates.pb`, `service-alerts.pb`) con garantía de cero filtrado de unidades en SOS.
   - Motor fiscal **CFDI 4.0 (SAT Anexo 20)** en `services/mobility-api/src/cfdi-invoicing.ts` ligado al libro mayor (`SETTLED`) con bóvedas flotantes de vidrio óptico humanizadas en `apps/web-console` y `apps/citizen-app`.

---

## TU TURNO ACTIVO (Frente B) — Preparación

Sincroniza `main` antes de abrir tu rama:
```bash
git checkout main
git pull origin main
npm install
npm run typecheck && npm test
git checkout -b feat/frente-b-push-whatsapp-sos-expo
```
*(Puedes entregar los dos bloques juntos en `feat/frente-b-push-whatsapp-sos-expo` o en dos PRs consecutivos: primero Notificaciones/Watchdog SOS y después Expo Android).*

Mantén intactas las **6 Invariantes Intocables de `AGENTS.md`**, el paquete `@eden/ui-3d-fleet` y el sistema visual de vidrio óptico (cero enums crudos en la interfaz).

---

## Bloque 1 — Web Push VAPID (`node:crypto`), WhatsApp/SMS y Watchdog SOS 60s

- **Archivos objetivo:**
  - `services/mobility-api/src/notifications-gateway.ts`
  - `services/mobility-api/src/sos-escalation-watchdog.ts`
  - Endpoints aditivos en `services/mobility-api/src/app.ts` y tablas aditivas en `services/mobility-api/src/db.ts`
  - Suscripción Push humanizada en `apps/citizen-app/**` y alerta visual de escalamiento en `apps/web-console/**`
  - Pruebas Vitest en `tests/frente-b-notifications-and-sos-watchdog.test.ts`
- **Entregables requeridos:**
  1. **Web Push (RFC 8292 VAPID con `node:crypto` P-256 ES256 + cifrado payload / modo `SANDBOX_LOCAL` determinista):**
     - Endpoints `GET /api/v1/notifications/vapid-public-key`, `POST /api/v1/notifications/push/subscribe` y evaluación automática al actualizar ETAs para notificar al pasajero cuando su **Combi, Microbús, Camión, Mexibús o Trolebús** esté a `<= 3 minutos` de su parada vigilada.
  2. **Adaptador WhatsApp Cloud API / Twilio SMS (con modo `SANDBOX_LOCAL` verificable cuando no existan credenciales externas):**
     - Envío y verificación de código OTP telefónico (`POST /api/v1/notifications/otp/send` y `/verify`) para acreditar `reporterPhoneVerified: true` en reportes ciudadanos Trust & Safety.
     - Despacho directo al contacto de confianza del enlace de **Compartir Viaje (`TRK-*`)** con económico, línea y vigencia.
  3. **Watchdog Automático de Escalamiento SOS (`60 segundos`):**
     - Si cualquier alerta SOS (de pasajero, cabina web o botón físico `DIN1` AVL) permanece en estado `PRIORITY_OPEN` por más de `60 segundos` (configurable en `sosEscalationThresholdMs` para pruebas deterministas rápidas en Vitest) sin pasar a `ACKNOWLEDGED`:
       - Transicionar a `ESCALATED` (o incrementar `escalationLevel` a `>= 2`), agregar entrada en `timeline`, registrar `SOS_AUTO_ESCALATED_60S` en `immutable_audit_events` (`SHA-256`) y difundir evento prioritario por WebSocket + `RedisPubSubAdapter` a `ControlCenterOperator` y `StateAuthority` (jamás a canales públicos).

---

## Bloque 2 — App Nativa Android/iOS de Cabina con Expo CNG (`apps/driver-mobile-expo`)

- **Directorio exclusivo de escritura:** `apps/driver-mobile-expo/**` y `docs/mobile-native-expo/**` (sin romper `apps/driver-app` web; si agregas workspace o lo mantienes con su propio `package.json` aislado para no mezclar versiones de React Native con React 19 DOM, asegúrate de que `npm run typecheck`, `npm test` y `npm run build` en la raíz sigan pasando con `0` errores).
- **Entregables requeridos:**
  1. Proyecto **Expo Continuous Native Generation (CNG)** configurado para operadores de **Combi, Microbús, Camión, Mexibús y Trolebús** con:
     - `expo-location` (*Android Foreground Service* con notificación persistente exclusivamente mientras la jornada esté `ACTIVE` y detención inmediata `stopLocationUpdatesAsync` al cerrar turno — privacidad laboral).
     - `expo-task-manager` + `expo-sqlite` (cola local `WAL` *Store-and-Forward* resistente a zonas sin cobertura celular en carretera/periferia) + `expo-secure-store` (sesión `Ed25519`).
  2. Transmisión mediante el protocolo compacto de tuplas enteras (`POST /api/v1/telemetry/compact`), muestreo cinemático adaptativo en 3 estados (`APPROACH_OR_TURN`, `CRUISE`, `STATIONARY_DWELL`), HUD nocturno glassmorfista de cero distracciones en marcha (`> 5 km/h`), **botón SOS discreto silencioso** y lector nativo `expo-camera` para validar pases dinámicos `EDENQR1.*`.
  3. Pruebas unitarias del motor de cola offline / muestreo adaptativo móvil en `tests/` y guía `docs/mobile-native-expo/BUILD_APK_GUIDE.md` + `eas.json` lista para generar `.apk` de ruta.

---

## Puerta de Calidad Obligatoria antes de abrir PR

```bash
npm run typecheck
npm test
npm run build
```
Todos los comandos deben finalizar con **`0` errores** y `100%` de pruebas aprobadas, actualizando `project-management/04-project-progress.md` con Fase 7B al `100%`.
