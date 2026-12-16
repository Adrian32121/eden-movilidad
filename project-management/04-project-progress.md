# Estado y Progreso del Proyecto — Eden Movilidad

**Última actualización:** 15 de diciembre de 2026  
**Fase Actual:** Fase 6.5 (`PR #2` Misión Prioritaria 0) y Fase 7 Frente A (`AVL + Redis Pub/Sub + GTFS-RT Protobuf + CFDI 4.0`) al `100%`; turno activo cedido a Frente B (`T0M0CAFESIT0`) para Notificaciones VAPID/WhatsApp, Watchdog SOS 60s y Expo Android.

---

## Resumen de Avance por Fase

| Fase | Nombre | Estado | Avance | Resultado Verificable |
| :--- | :--- | :---: | :---: | :--- |
| **FASE 0-2** | Arquitectura, Skills y Catálogo Estatal Edomex | **Completada** | `100%` | 125 municipios, 6 macro-regiones, **22 corredores viales reales OSM** cubriendo **Mexibús, Camiones, Microbuses, Combis y Trolebús** (21 unidades semilla). |
| **FASE 3-4** | Mapas con Movimiento 60 FPS Tipo DiDi 3D | **Completada** | `100%` | Paquete `@eden/ui-3d-fleet` con `Three.js` + `CustomLayerInterface` (`renderingMode: '3d'`), 5 modelos volumétricos procedurales y cinemática `IndexedPolyline` a 60 FPS sin `setData` por frame. |
| **FASE 5** | Seguridad Física SOS, MFA TOTP y Trust & Safety | **Completada** | `100%` | MFA TOTP RFC 6238 con códigos de recuperación, SOS prioritario que oculta unidades del mapa público/GTFS-RT/PostGIS `ST_DWithin`, prohibición de paro remoto (`403`) y moderación humana de 6 estados. |
| **FASE 6** | PostGIS RLS, Pagos Stripe/Conekta, QR Ed25519 y CI/CD | **Completada** | `100%` | Adaptador `PostgreSQL 17 + PostGIS 3.5 + RLS` (`SET LOCAL`), sesiones Stripe/Conekta con webhooks `HMAC-SHA256`, HTTPS Caddy y GitHub Actions CI. |
| **FASE 6.5** | Misión Prioritaria 0: Calles OSRM, Flota 3D, 60 FPS y UI Glass ISO 9241/9001 (`PR #2`) | **Completada** | `100%` | 20 rutas terrestres con geometría OSRM `Ida` y `Vuelta` independiente (`< 20 m`), Mexicable aéreo, vidrio óptico multicapa, tipografía `Outfit` / `Plus Jakarta Sans` / `JetBrains Mono` y `0` enums crudos. |
| **FASE 7A** | Frente A: Hardware AVL + Redis Pub/Sub + GTFS-RT `.pb` + CFDI 4.0 SAT | **Completada** | `100%` | Ingestor Teltonika Codec 8E y Queclink `@Track` con SOS silencioso `DIN1` y cuarentena anti-spoofing, bus Redis Pub/Sub RESP2 con fallback en memoria, feeds binarios `application/x-protobuf` y timbrado CFDI 4.0 Anexo 20 con bóveda glassmorfista (`26/26` pruebas Vitest). |
| **FASE 7B** | Frente B Prioritario: Vidrio Real Translúcido (Mapa Borroso en Paneles e Inputs) + Ergonomía sin Exceso de Texto + App Android/iOS | **Turno Activo (`T0M0CAFESIT0`)** | `0%` | Referencia oficial en `docs/design-reference/ui-glass-reference-target.jpg` y misión en `project-management/07-misiones-colaborador-frente-b.md` (`feat/ui-real-glass-ergonomia-mobile`). |
| **FASE 7C** | Notificaciones Web Push VAPID + WhatsApp/SMS + Watchdog SOS 60s | **En cola tras Fase 7B** | `0%` | Documentado en sección 3 de `project-management/07-misiones-colaborador-frente-b.md`. |
