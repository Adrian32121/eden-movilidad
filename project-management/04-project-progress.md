# Estado y Progreso del Proyecto — Eden Movilidad

**Última actualización:** 22 de diciembre de 2026  
**Fase Actual:** Fases 0 a 8B completadas al `100%` (`PR #1`, `PR #2`, `PR #3` App Nativa Expo Android/iOS + Vidrio Óptico Real, `Fase 7C` VAPID/WhatsApp/Watchdog SOS 60s, `Fase 8A` Liquidaciones ERP + Cloud HTTPS/WSS y `Fase 8B` Réplica exacta 1:1 con color dinámico por ruta, Web Push Service Worker, UI Bento de Liquidaciones ERP y E2E Playwright `3/3`); listo para revisión y fusión del `PR #4`.

---

## Resumen de Avance por Fase

| Fase | Nombre | Estado | Avance | Resultado Verificable |
| :--- | :--- | :---: | :---: | :--- |
| **FASE 0-2** | Arquitectura, Skills y Catálogo Estatal Edomex | **Completada** | `100%` | 125 municipios, 6 macro-regiones, **22 corredores viales reales OSM** cubriendo **Mexibús, Camiones, Microbuses, Combis y Trolebús** (117 estaciones y 21 unidades semilla). |
| **FASE 3-4** | Mapas con Movimiento 60 FPS Tipo DiDi 3D | **Completada** | `100%` | Paquete `@eden/ui-3d-fleet` con `Three.js` + `CustomLayerInterface` (`renderingMode: '3d'`), 5 modelos volumétricos procedurales y cinemática `IndexedPolyline` a 60 FPS sin `setData` por frame. |
| **FASE 5** | Seguridad Física SOS, MFA TOTP y Trust & Safety | **Completada** | `100%` | MFA TOTP RFC 6238, SOS prioritario que oculta unidades del mapa público/GTFS-RT/PostGIS `ST_DWithin`, prohibición de paro remoto (`403`) y moderación humana de 6 estados. |
| **FASE 6** | PostGIS RLS, Pagos Stripe/Conekta, QR Ed25519 y CI/CD | **Completada** | `100%` | Adaptador `PostgreSQL 17 + PostGIS 3.5 + RLS`, sesiones Stripe/Conekta `HMAC-SHA256`, HTTPS Caddy y GitHub Actions CI. |
| **FASE 6.5** | Misión Prioritaria 0: Calles OSRM, Flota 3D y 60 FPS (`PR #2`) | **Completada** | `100%` | 20 rutas terrestres con geometría OSRM `Ida` y `Vuelta` independiente (`< 20 m`), Mexicable aéreo y tipografía editorial. |
| **FASE 7A** | Frente A: Hardware AVL + Redis Pub/Sub + GTFS-RT `.pb` + CFDI 4.0 SAT | **Completada** | `100%` | Ingestor Teltonika Codec 8E y Queclink `@Track` (`DIN1` SOS), bus Redis Pub/Sub RESP2, feeds binarios `application/x-protobuf` y timbrado CFDI 4.0 Anexo 20. |
| **FASE 7B** | Frente B: Vidrio Real Translúcido + Ergonomía Bento + Super-App Nativa Android/iOS (`PR #3`) | **Completada** | `100%` | Vidrio óptico real (`0.28–0.38` + `blur(20px)`) en paneles e inputs, riel iconográfico de `60px`, bitácora humanizada y Super-App Expo CNG (`apps/driver-mobile-expo` + `.apk`). |
| **FASE 7C** | Frente A: Web Push RFC 8292/8291 VAPID + WhatsApp/SMS HMAC + Watchdog SOS 60s | **Completada** | `100%` | VAPID ECDSA P-256 + cifrado `aes128gcm` nativo en `node:crypto` (`<= 3 min`), OTP ciudadano y despacho `TRK-*` por WhatsApp/SMS, y escalamiento automático SOS a los `60 s` sellado en `SHA-256`. |
| **FASE 8A** | Frente A: Motor de Liquidaciones Diarias ERP + Perfil Cloud HTTPS/WSS para APK | **Completada** | `100%` | Endpoints `/api/v1/erp/settlements` con cuadre exacto de partida doble y bloqueo `403` ante `MunicipalAuthority`, más `Dockerfile.prod`, `docker-compose.prod.yml` y `Caddyfile.prod` (`38/38` pruebas Vitest). |
| **FASE 8B** | Frente B: Clonar Interfaz `mobile-citizen-ui-exact-target.jpg` con Color Dinámico por Ruta + Service Worker Web Push + UI Liquidaciones ERP + E2E Playwright | **Completada (`PR #4`)** | `100%` | Réplica exacta 1:1 en `apps/citizen-app` y `apps/driver-mobile-expo` (`APK v1.2.0`) con acento dinámico `--route-accent` (`280ms`, contraste WCAG), `sw-push.js` VAPID, WhatsApp/SMS `TRK-*`, OTP ciudadano, pestaña Bento `Liquidaciones` ERP (oculta a `MunicipalAuthority`), alerta en vivo `SOS_ALERT_ESCALATED`, `41/41` Vitest, `3/3` Playwright E2E y evidencia en `docs/evidence/fase-8b/`. |
