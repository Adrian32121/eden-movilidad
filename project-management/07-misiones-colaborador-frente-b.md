# Misión Activa para Colaborador (`T0M0CAFESIT0`) — Fase 9B: Mapa de Calles Reales 60 FPS en el APK + Lenguaje 100% Cotidiano Cero Jerga + Modo Claro/Oscuro Persistente + Centro de Ajustes Universal + APK v1.3.0

## 0. Sincronización Inicial Obligatoria

`PR #4` (Fase 8B) y **Fase 9A** ya están fusionados y verificados en `main` (`GET /api/v1/health/ready`, `POST /api/v1/notifications/mobile/register`, `POST /api/v1/payments/validate/batch`, `npm run smoke:apk`, CI con Playwright E2E + Invariante 5, corrección de `PanResponder` multitáctil con *pinch-to-zoom* de 2 dedos y primer Centro de Ajustes con Modo Claro/Oscuro en `citizen-app` y `driver-mobile-expo`).

```bash
git checkout main
git pull origin main
npm install
npm run typecheck && npm test
git checkout -b feat/frente-b-fase9b-mapa-libre-cero-jerga-ajustes-apk130
```

Antes de codificar, revisa `docs/design-reference/mobile-citizen-ui-exact-target.jpg`, `apps/driver-mobile-expo/src/components/MobileSettingsModal.tsx` y `apps/citizen-app/src/components/CitizenSettingsModal.tsx`.

---

## Bloque 0 (PRIORIDAD MÁXIMA DE PRODUCTO EN EL APK Y WEB) — Mapa Libre Tipo DiDi, Cero Palabras Técnicas y Mundo de Ajustes (Modo Claro y Oscuro)

### A. Movimiento de Mapa 100% Libre, Suave y con Calles Reales en el APK (`apps/driver-mobile-expo`)
1. En `main` ya corregimos el bug donde `PanResponder` se recreaba en cada frame, habilitamos pellizco con 2 dedos (*pinch-to-zoom* `0.48x–4.8x`), doble toque, arrastre libre sin el bloqueo de `KeyboardAvoidingView` y tarjeta superior plegable.
2. **Siguiente salto en Fase 9B para el `.apk v1.3.0`:**
   - Integra un **mapa interactivo de calles reales a 60 FPS** dentro de `apps/driver-mobile-expo` (p. ej. `react-native-webview` ligero con MapLibre GL / Carto `dark-matter` en Modo Oscuro y `positron` en Modo Claro dibujando las 22 líneas OSRM con doble capa neón, paradas blancas y las unidades moviéndose suavemente sobre las avenidas reales, **con *fallback* automático instantáneo a `EdomexLuminousMapCanvas` cuando no haya internet**).
   - Garantiza que el usuario pueda **mover el mapa con 1 dedo hacia cualquier municipio, hacer zoom con 2 dedos (*pinch*), rotar/inclinar y tocar cualquier parada o ruta directamente sobre el mapa** sin ningún tirón ni bloqueo de tarjetas flotantes.

### B. Textos Ultra-Intuitivos Cero Jerga ("Para que cualquier persona lo entienda en 1 segundo")
- Haz un barrido completo en `apps/driver-mobile-expo`, `apps/citizen-app`, `apps/driver-app` y las vistas operativas de `apps/web-console` para que **JAMÁS aparezcan tecnicismos frente a pasajeros ni choferes**.
- **Lista negra de palabras prohibidas en pantalla para usuarios finales:**
  `multimodal`, `nodo` / `nodos`, `API`, `SQLite`, `WAL`, `OTP`, `Ed25519`, `VAPID`, `PSP`, `token` / `tokenizada`, `endpoint`, `payload`, `telemetría`, `latencia`, `corredor` (usar *ruta* o *avenida*), `HUD`, `PAX-ANON`, `EDENQR1`, `NONCE` y símbolos matemáticos como `<= 3 min`.
- Sustitúyelos siempre por español cotidiano, cálido y directo:
  - *"¿De dónde sales?"* / *"¿A dónde vas?"*
  - *"Aquí conectan varias rutas"* (en vez de *Nodo de transbordo*)
  - *"Te avisamos 3 min antes"* (en vez de *<= 3 min*)
  - *"Confirmar mi celular"* / *"Enviar código por mensaje"* (en vez de *Verificación OTP*)
  - *"Muéstralo al chofer al subir"* (en vez de *Pase dinámico Ed25519*)
  - *"Funciona aunque no tengas internet"* (en vez de *Modo autónomo SQLite WAL*)

### C. Centro de Ajustes Completo + Modo Claro y Oscuro Persistente en Todas las Apps
- **En `apps/driver-mobile-expo`:**
  - Persiste `MobileAppSettings` en una tabla local `app_user_settings` dentro de `MobileSqliteWalOutbox` (`sqliteOutbox.ts`) para que al cerrar y abrir el `.apk` recuerde **Modo Claro (Día bajo el sol) / Modo Oscuro (Noche) / Automático**, **Tamaño de letra (`Normal`, `Grande`, `Muy grande`)**, **Mi Casa / Mi Trabajo / Escuela**, **Preferencia de viaje (`Más rápido`, `Caminar menos`, `Más barato`, `Solo con rampa`)**, **Avisos (`3, 5 o 10 min antes`, `Voz que anuncia paradas`, `Vibración`)**, **Ahorro de datos**, y **Contacto de confianza**.
  - Conecta los avisos hablados por voz en el celular (p. ej. `expo-speech` o motor ligero compatible) con botón *"Probar voz"*.
- **En `apps/driver-app` (Cabina Web) y `apps/web-console`:**
  - Lleva el mismo estándar de **Modo Claro (Cristal Solar) y Modo Oscuro (Cristal Nocturno)** + panel de **Ajustes Rápidos** (tamaño de letra, sonido/voz, contraste bajo el sol y ahorro de datos) manteniendo el vidrio translúcido real (`0.28–0.46` + `blur(20px)`) que deja ver el mapa desenfocado detrás.

---

## Bloque 1 — Conectar Cabina Web (`apps/driver-app`) y Consola (`apps/web-console`) a los Endpoints de Fase 9A

1. **Drenado en lote de cobros QR sin señal en `apps/driver-app`:**
   - Conecta la cola local de pasajes cobrados sin conexión a `POST /api/v1/payments/validate/batch` (igual que en `apps/driver-mobile-expo`), mostrando con lenguaje sencillo: *"Se enviaron X pasajes cobrados sin señal"*.
2. **Estado del sistema humanizado en `apps/web-console`:**
   - Conecta un indicador limpio de estado operativo a `GET /api/v1/health/ready` mostrando en español claro que base de datos, avisos en vivo, pases seguros y protección de emergencias están listos.

---

## Bloque 2 — Suite E2E Playwright Ampliada + Recompilación `APK v1.3.0`

1. Extiende `tests/e2e/` para validar automáticamente:
   - Apertura del **Centro de Ajustes**, cambio fluido entre **Modo Claro** y **Modo Oscuro**, cambio de tamaño de letra (`Grande` / `Muy grande`) y guardado de **Mi Casa** como acceso rápido de 1 toque.
   - Verificación automática de **0 palabras de jerga técnica** (`multimodal`, `nodo`, `SQLite`, `Ed25519`, `VAPID`, `OTP`, `tokenizada`) en el texto visible de `citizen-app` y `driver-app`.
   - Flujo completo de cobro QR offline en lote (`POST /api/v1/payments/validate/batch`) reflejado en la pestaña Bento **Liquidaciones** de `web-console`.
2. Guarda capturas de evidencia en `docs/evidence/fase-9b/` (mostrando **Modo Claro** y **Modo Oscuro**, el **Centro de Ajustes** abierto y el mapa móvil), recompila el nuevo **`EdenMovilidad-Edomex-Completa-v1.3.0.apk`** y verifica antes de abrir PR:

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```
