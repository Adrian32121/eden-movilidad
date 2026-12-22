# Misión Activa para Colaborador (`T0M0CAFESIT0`) — Fase 8B: Réplica Exacta 1:1 de Interfaz `mobile-citizen-ui-exact-target.jpg` con Acento Cromático Dinámico por Ruta + Service Worker Web Push + UI Liquidaciones ERP + E2E Playwright

## 0. PASO CERO OBLIGATORIO: Inspeccionar con `read_file` la Nueva Referencia Visual Exacta 1:1

1. Sincroniza `main`:
   ```bash
   git checkout main
   git pull origin main
   npm install
   npm run typecheck && npm test
   git checkout -b feat/frente-b-fase8b-ui-exacta-dinamica-push-e2e
   ```
2. **ABRE Y ANALIZA PÍXEL POR PÍXEL CON `read_file` LA IMAGEN OBLIGATORIA:**
   - **`docs/design-reference/mobile-citizen-ui-exact-target.jpg`**
   - *(Y conserva también `docs/design-reference/ui-glass-reference-target.jpg` para la consola de escritorio).*

---

## Bloque 0 (PRIORIDAD VISUAL MÁXIMA) — Clonar Exactamente la Interfaz de `mobile-citizen-ui-exact-target.jpg` con Color de Acento Dinámico según la Ruta Activa

- **Dónde aplicarlo:** En la **App Nativa Android/iOS (`apps/driver-mobile-expo` + regenerar `.apk`)** Y en la **App Ciudadana Web (`apps/citizen-app`)** para que ambas luzcan **idénticas** al diseño de `docs/design-reference/mobile-citizen-ui-exact-target.jpg`.
- **Anatomía visual exacta que debe quedar igualita a `mobile-citizen-ui-exact-target.jpg`:**
  1. **Cápsula Superior Flotante de Cristal Oscuro (`border-radius: 26px`):**
     - Izquierda: emblema cuadrado redondeado `EM` con icono de tren/unidad y halo luminoso + título **`EDEN MOVILIDAD`** en blanco bold + subtítulo compacto `● 22 Líneas Edomex · <CÓDIGO_RUTA>`.
     - Derecha: interruptor segmentado en cápsula de cristal **`Pasajero | Cabina`**, con la opción activa iluminada por relleno translúcido, borde especular brillante y luz inferior.
  2. **Tarjeta Flotante Superior de Ruta Activa y Origen–Destino (`border-radius: 24px`):**
     - Franja superior de la tarjeta: icono de autobús + **`RUTA ACTIVA • <CÓDIGO_RUTA>`** a la izquierda y badge cuadrado redondeado **`[22]`** a la derecha.
     - Cuerpo con línea de tiempo vertical a la izquierda: **nodo circular luminoso superior (`ORIGEN`)** unido por línea punteada vertical al **nodo circular luminoso coral/rojo inferior (`DESTINO`)**.
     - `ORIGEN` en micro-etiqueta mayúscula + nombre de estación en blanco bold grande; justo debajo, dos píldoras de vidrio compactas en fila: **`[↑↓ Invertir]`** y **`[♿ Accesible]`**; debajo, `DESTINO` + nombre de estación destino en blanco bold grande.
  3. **Mapa Urbano Nocturno Azul-Pizarra Profundo (`#08101C` / `#131E2E`) a Pantalla Completa con Trazo Neón y Controles Flotantes:**
     - El trazo OSRM de la ruta activa brilla con doble capa (*glow* exterior difuminado + núcleo intenso del color real de la línea), paradas con círculo blanco de centro oscuro y etiqueta limpia al costado (`Loma Bonita / Ozumbilla`, `Terminal Ojo de Agua`, etc.), y marcador circular luminoso de la unidad en vivo con su etiqueta flotante arriba (`[MXB-101]`).
     - A la derecha sobre el mapa: columna flotante de 3 botones cuadrados redondeados de vidrio (`[22]`, `[+]`, `[Capas]`).
  4. **Lámina Inferior Flotante de Cristal (`border-radius: 30px` con tirador superior):**
     - Barra de 4 pestañas tipo cápsula: **`Viajar | 22 Líneas | Pase QR | Seguridad`**, donde la pestaña activa tiene cápsula de vidrio elevada y **barra luminosa brillante debajo**.
     - Sub-tarjeta destacada del viaje: badge superior en píldora (`Viaje directo • <CÓDIGO>`), título **`<CÓDIGO> · <Nombre corto>`**, subtítulo `$<Tarifa> MXN · Caminata <X> km`, a la derecha **minutos gigantes protagonistas (`35` + `min`)**, divisor fino e instrucción con punto y línea punteada (`Aborda <CÓDIGO> (...) · <N> min`).
     - Fila horizontal de viajes rápidos en píldoras de vidrio (`Toluca -> Metepec`, `Azteca -> AIFA`, `Toreo -> Amecameca`).
     - **Fila inferior de 2 botones grandes lado a lado:**
       - Izquierda: botón de vidrio oscuro **`[Campana] Avisar arribo / <= 3 min`**.
       - Derecha: botón CTA principal con gradiente luminoso y halo exterior **`[Icono QR] Abrir Pase QR`**.
- **REGLA OBLIGATORIA DE COLOR DINÁMICO POR RUTA (`--route-accent`):**
  - Todo lo que en `mobile-citizen-ui-exact-target.jpg` aparece iluminado en verde/turquesa (**el halo del emblema `EM`, la píldora activa `Pasajero`/`Cabina`, el badge `[22]`, el halo de la unidad `[MXB-101]`, la luz inferior de la pestaña activa `Viajar`, la píldora `Viaje directo • ...`, el número gigante `35` de minutos y el botón luminoso `Abrir Pase QR`**) **DEBE CAMBIAR DINÁMICAMENTE DE COLOR** usando el color oficial de la ruta o modalidad seleccionada (`#${route.colorHex}` del catálogo de las 22 líneas: p. ej. rojo carmesí en `MXB-L1`/`MXB-L2`, azul celeste en `MXB-L3`/`Trolebús`, ámbar/naranja en `MXB-L4`, esmeralda en `TOL-01`/Microbús, violeta/magenta en `Mexicable`, etc., con transición suave `280ms` y contraste legible garantizado en el texto del botón principal). Cuando no haya ninguna ruta específica enfocada ("Toda la red"), usa el verde turquesa institucional de la captura (`#14B89A`).

---

## Bloque 1 — Conectar el Botón *"Avisar arribo <= 3 min"* al Web Push Service Worker VAPID + OTP/WhatsApp

- **Archivos objetivo:** `apps/citizen-app/public/sw-push.js`, `apps/citizen-app/src/**` (y conexión equivalente al endpoint en `apps/driver-mobile-expo`).
- **Entregables (el backend Fase 7C YA está listo en `main` con `38/38` tests):**
  1. **Service Worker Real (`public/sw-push.js`):** Escucha `push` (mostrando la notificación `WebPushArrivalNotificationPayload` descifrada de `aes128gcm`) y `notificationclick` para enfocar la parada/unidad.
  2. **Conectar el botón `[Campana] Avisar arribo <= 3 min`** de la interfaz clonada con `GET /api/v1/notifications/vapid-public-key` + `POST /api/v1/notifications/push/subscribe` (con fallback local limpio si el navegador no tiene permiso Push activo).
  3. **WhatsApp/SMS en pestaña `Seguridad`:** Teléfono opcional del contacto de confianza en *Compartir Viaje* (`POST /api/v1/trips/share` con `trustedContactPhone` -> `TRK-*`) y verificación OTP opcional de 6 dígitos (`/api/v1/notifications/otp/send` y `/verify` -> `phoneVerificationToken`) en reportes ciudadanos.

---

## Bloque 2 — Pestaña Bento de Liquidaciones Financieras ERP + Escalamiento SOS 60s en `apps/web-console`

- **Archivos objetivo:** `apps/web-console/src/**` y `packages/ui-3d-fleet/src/humanLabels.ts`.
- **Entregables:**
  1. Sub-pestaña Bento **"Liquidaciones"** (oculta para `MunicipalAuthority`) conectada a `GET /api/v1/erp/settlements/preview`, `GET /api/v1/erp/settlements` y `POST /api/v1/erp/settlements/cutoff` (mostrando Bruto QR/NFC, Reembolsos, Comisión PSP `1.85%`, Reserva `0.65%`, Neto SPEI, estado `● Partida doble cuadrada` y descarga de acta `SETL-*`, agregando `CONCESSIONAIRE_SETTLEMENT_PAYOUT` en `humanLabels.ts`).
  2. Reacción reactiva en vivo cuando llega `SOS_ALERT_ESCALATED` por WebSocket en sesiones `ControlCenterOperator` / `StateAuthority`.

---

## Bloque 3 — Suite E2E Automatizada con Playwright (`playwright.config.ts` + `tests/e2e/`)

- Configurar Playwright (`npm run test:e2e`) verificando contra el stack real:
  1. Réplica visual y cambio dinámico de color `--route-accent` al cambiar entre distintas líneas (`MXB-L1`, `TOL-01`, `TRL-C1`, etc.) sin códigos crudos (`SNAKE_CASE`).
  2. Aislamiento Municipal vs. Concesionario + corte de Liquidación ERP + timbrado CFDI 4.0.
  3. Emisión de pase QR `Ed25519` (`EDENQR1.*`) en `citizen-app` y validación en `driver-app`, más ocultamiento público inmediato de unidad en SOS mientras sigue visible en C5.

---

## Puerta de Calidad Obligatoria antes de abrir PR

```bash
npm run typecheck
npm test
npm run build
```
Adjunta capturas en `docs/evidence/fase-8b/` mostrando cómo la interfaz idéntica a `mobile-citizen-ui-exact-target.jpg` cambia dinámicamente sus acentos luminosos según el color de cada ruta, y si actualizas `apps/driver-mobile-expo`, deja listo también el `.apk` actualizado.
