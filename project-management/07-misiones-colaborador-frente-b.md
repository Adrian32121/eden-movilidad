# Misión Prioritaria Activa para Colaborador (`T0M0CAFESIT0`) — Rediseño UI/UX Glassmorfismo Óptico Real (Mapa Borroso a través del Vidrio y Cuadros de Texto), Ergonomía Minimalista sin Exceso de Texto y App Nativa Android/iOS

> **CAMBIO DE PRIORIDAD INMEDIATA (Dirección de Arte y Producto):**  
> Ya están integrados en `main` el PR #2 (`70ed3ef`) y todo el Frente A de Fase 7 (`a53cde1`: Hardware AVL Teltonika/Queclink `DIN1` SOS, Redis Pub/Sub RESP2, GTFS-RT v2.0 `.pb` Protobuf y motor SAT CFDI 4.0 con `26/26` pruebas en verde).  
> **Tu prioridad #1 ahora es perfeccionar radicalmente la UI/UX (Web + App Móvil Android y iOS)** siguiendo **la imagen de referencia obligatoria incluida en el repositorio**, pero haciéndola **aún más limpia, intuitiva y ergonómica (con mucho menos texto)**.

---

## 0. PASO CERO OBLIGATORIO: Inspeccionar la Imagen de Referencia Visual

Antes de escribir una sola línea de código:
1. Sincroniza `main`:
   ```bash
   git checkout main
   git pull origin main
   npm install
   git checkout -b feat/ui-real-glass-ergonomia-mobile
   ```
2. **ABRE Y ANALIZA CON `read_file` LA IMAGEN DE REFERENCIA OFICIAL:**
   - Ruta exacta en el repositorio: **`docs/design-reference/ui-glass-reference-target.jpg`**
   - Lee y aplica tus skills de diseño (`impeccable`, `ui-ux-pro-max`, `vercel-react-best-practices`, `expo-overview`, `vercel-react-native-skills`, y si las tienes instaladas: `antigravity-design-expert`, `design-taste-frontend`).

---

## 1. Diagnóstico Exacto: Qué Tomar de la Imagen de Referencia y Qué Mejorar

### A. Lo que SÍ queremos exactamente como en `docs/design-reference/ui-glass-reference-target.jpg` (La Materialidad Física del Vidrio)
1. **El mapa vivo DEBE verse desenfocado y luminoso detrás del vidrio — INCLUYENDO dentro de los cuadros de texto (`<input>`, `<select>`, buscadores) y tarjetas internas:**
   - **Por qué hoy todavía no se ve así:** En los CSS actuales (`apps/web-console/src/styles/app.css`, `apps/citizen-app/src/styles.css`, `apps/driver-app/src/styles.css`), `--glass-bg` usa opacidades demasiado altas (`0.78`–`0.82`) y encima apila tarjetas/inputs internos con `0.52`–`0.56` (`> 91%` opaco). Eso convierte los paneles en **cajas sólidas grises/oscuras** que tapan por completo el mapa.
   - **Cómo corregirlo físicamente:**
     - **Translucidez real en paneles flotantes:** Bajar el alfa de fondo a **`rgba(12, 19, 34, 0.30)` – `0.40`** en cristal oscuro (estética principal protagonista, como en la imagen de referencia) y **`rgba(255, 255, 255, 0.36)` – `0.48`** en cristal claro, aplicando `backdrop-filter: blur(20px) saturate(215%) contrast(1.06)` (`-webkit-backdrop-filter` incluido).
     - **Vidrio real en TODOS los cuadros de texto, inputs y selectores:** Prohibido usar fondos sólidos opacos en `<input>`, `<select>` o `<textarea>`. Deben ser cápsulas/campos de **cristal esmerilado translúcido** (`background: rgba(255, 255, 255, 0.06)` a `0.10` en tema oscuro / `rgba(255, 255, 255, 0.28)` en claro, `backdrop-filter: blur(16px) saturate(190%)`, borde fino `1px solid rgba(255, 255, 255, 0.22)` y halo sutil cian/esmeralda al enfocar `0 0 0 1px rgba(45, 212, 191, 0.55), 0 0 20px rgba(20, 184, 154, 0.16)`), garantizando que **el mapa borroso se perciba detrás de los cuadros de texto** sin perder contraste **WCAG AA (`>= 4.5:1`)** en la letra.
     - **Luminancia del mapa 3D debajo del vidrio (`ConsoleMap`, `CitizenMap`, `DriverMap`):** El mapa 3D debe ocupar siempre el **`100%` del fondo (`100vw × 100vh`)** por detrás de toda la UI, realzando la luminosidad de las arterias viales principales y un sutil *glow* en los corredores OSRM para que, al pasar por debajo de los paneles e inputs, las luces de las calles y líneas de transporte se refracten con riqueza a través del vidrio (tal como se aprecia en `ui-glass-reference-target.jpg`).
     - **Bisel especular iluminado y pestañas con luz activa:** Bordes finos de `1px` con reflejo superior blanco (`inset 0 1px 0 rgba(255, 255, 255, 0.30)`) + sutil refracción cian/esmeralda en tarjetas activas y pestañas limpias con línea inferior luminosa (`2px` con *glow* suave, estilo `Comprobante | Auditoría` de la imagen).

### B. Lo que debemos hacer MEJOR y MÁS ERGONÓMICO que el mockup (Menos Texto, Cero Saturación, ISO 9241)
1. **Recorte drástico de texto (`-55%` a `-65%` menos palabras en pantalla):**
   - La app debe ser **intuitiva al primer vistazo sin obligar a leer párrafos**.
   - Elimina descripciones largas, subtítulos redundantes, explicaciones técnicas de 2–3 renglones y etiquetas repetidas en `web-console`, `citizen-app` y `driver-app`.
   - Reemplaza bloques de texto por: **ícono claro + etiqueta corta de 1 a 3 palabras + valor numérico protagonista + indicador luminoso de color (`●`)**. Si un detalle secundario es útil, muéstralo solo bajo demanda (*tooltip* o al expandir).
2. **NO duplicar barras ni encabezados:**
   - En la imagen de referencia aparece `EDEN MOVILIDAD` arriba y otra tarjeta `EDENMOVILIDAD` repetida justo debajo: **NO repitas el encabezado**. Deja **una sola barra superior flotante de vidrio** ultra-limpia, aireada y elegante (monograma `EM`, píldora de cobertura/estado `● En línea · 17 uds`, selector limpio de perfil y acceso rápido).
3. **Riel lateral izquierdo 100% iconográfico de vidrio (`56px–64px` de ancho):**
   - Tal como en `ui-glass-reference-target.jpg`, el riel izquierdo en `web-console` debe ser **compacto de solo iconos** con botón activo iluminado en cristal cian/esmeralda y etiqueta flotante al pasar el cursor (*tooltip* accesible), liberando ancho horizontal para que el mapa 3D y las tarjetas respiren.
   - *(Regla legal del proyecto: NO pongas escudos oficiales de gobierno en la esquina inferior del riel; usa exclusivamente iconografía limpia de `@phosphor-icons/react`).*
4. **Tarjetas Bento de Cristal con Pestañas (Cero Scroll Infinito y Cero Códigos Crudos):**
   - Agrupa la información de cada módulo en **1 o 2 tarjetas flotantes de vidrio** compactas con pestañas internas (ej. `Flota | Detalle`, `Pagos | Factura CFDI | Bitácora`) dejando siempre una sección amplia y despejada del mapa 3D vivo con los vehículos volumétricos (`@eden/ui-3d-fleet`: **Combi, Microbús, Camión, Mexibús, Trolebús**) moviéndose a 60 FPS.
   - **Cero códigos técnicos incluso en la Bitácora de Eventos:** Traduce también `actionCode` en la vista de auditoría (`AUTH_LOGIN_SUCCESS` -> *"Acceso verificado"*, `SHIFT_STARTED` -> *"Turno iniciado"*, `CFDI40_INVOICE_STAMPED` -> *"CFDI 4.0 timbrado"*, `SOS_ALERT_TRIGGERED` -> *"Alerta SOS activada"*) con punto luminoso de estado y botón de copiar folio.

---

## 2. Aplicaciones Nativas Android y iOS con el Mismo Diseño de Vidrio Real (`apps/driver-mobile-expo` / Móvil)

Construye la experiencia móvil nativa multiplataforma (**Android y iOS**) con **Expo Continuous Native Generation (CNG)** en `apps/driver-mobile-expo/` (y guía de compilación en `docs/mobile-native-expo/BUILD_APK_GUIDE.md`) respetando **exactamente la misma estética de cristal translúcido sobre mapa borroso y mínima carga de texto**:

1. **Vidrio Óptico Real sobre el Mapa en iOS Y en Android:**
   - Utiliza `expo-blur` (`<BlurView intensity={68} tint="dark" experimentalBlurMethod="dimezisBlurView" />`) sobre el mapa a pantalla completa para que **tanto en Android como en iOS** las tarjetas flotantes, los selectores de unidad/ruta y los cuadros de texto muestren el **mapa desenfocado real detrás del vidrio** (evitando el fallback gris opaco en Android), con borde especular `borderWidth: 1, borderColor: 'rgba(255,255,255,0.24)'` y radios suaves (`22–26`).
2. **Ergonomía Móvil Intuitiva (Cero Saturación de Texto):**
   - Tipografía `Outfit` + `Plus Jakarta Sans` + `JetBrains Mono`, controles táctiles amplios (`>= 52dp`), selector visual por tipo de unidad (**Combi, Microbús, Camión, Mexibús, Trolebús**), HUD de conducción limpia en `< 1 segundo` de lectura (`Velocidad`, `Próxima parada`, indicador luminoso de enlace GPS y botón **SOS Discreto Silencioso**).
   - Incluye también modo/vista rápida de **Pasajero Móvil** o navegación clara entre Cabina Operador y Vista Ciudadana dentro del cliente móvil si lo deseas, manteniendo siempre el vidrio real sobre el mapa.
3. **Ingeniería Móvil Completa de Campo:**
   - `expo-location` (*Foreground Service* solo durante jornada `ACTIVE` y detención estricta `stopLocationUpdatesAsync` al finalizar turno), `expo-task-manager`, `expo-sqlite` (cola `WAL` *Store-and-Forward* offline), `expo-secure-store` (`Ed25519`), envío por protocolo compacto (`POST /api/v1/telemetry/compact`), muestreo adaptativo de 3 estados y lector `expo-camera` para pases QR `EDENQR1.*`.
   - Mantén las dependencias de React Native aisladas dentro de `apps/driver-mobile-expo` para no colisionar con React 19 DOM de los workspaces web, garantizando que `npm run typecheck`, `npm test` y `npm run build` en la raíz pasen con `0` errores.

---

## 3. Backlog Siguiente (Fase 7B Complementaria — Si te alcanza en este turno o en el siguiente PR)

Una vez verificados el rediseño de vidrio real (Web + Android/iOS):
- **Web Push RFC 8292 VAPID (`node:crypto`)** para alertas de arribo `<= 3 min` + **WhatsApp/SMS (`SANDBOX_LOCAL` + prod)** para OTP ciudadano y enlace `TRK-*` + **Watchdog automático de escalamiento SOS a los `60 s`** sin acuse (`PRIORITY_OPEN -> ESCALATED`).

---

## 4. Lista de Verificación de Entrega (Puertas de Calidad en el PR)

- [x] **V1 — Vidrio Real en Paneles y Cuadros de Texto:** Capturas verificadas en `web-console`, `citizen-app` y `driver-app` demostrando que **las calles y rutas del mapa se ven desenfocadas detrás de las tarjetas y de los cuadros de texto (`<input>`/`<select>`)**, con biseles especulares como en `docs/design-reference/ui-glass-reference-target.jpg`.
- [x] **V2 — Ergonomía Minimalista (Menos Texto, Más Intuición):** Riel izquierdo solo de iconos, barra superior única sin duplicados, micro-copy conciso (`-55%` texto), pestañas limpias sin scroll saturado y `0` enums crudos (incluyendo bitácora de eventos humanizada).
- [x] **V3 — App Android y iOS con Vidrio Real (`apps/driver-mobile-expo`):** `BlurView` real (`dimezisBlurView` en Android + blur nativo iOS) sobre el mapa, HUD ergonómico, GPS background + cola offline SQLite + protocolo compacto + SOS silencioso + QR `EDENQR1.*`.
- [x] **V4 — Cero Regresiones e Invariantes Intactas:** Las **26+ pruebas de Vitest**, `npm run typecheck` y `npm run build` pasan con **`0` errores**, preservando `@eden/ui-3d-fleet` a 60 FPS y las 6 invariantes de seguridad, privacidad, SOS, Trust & Safety y PCI-DSS.
