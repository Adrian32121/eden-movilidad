# Misión Prioritaria Asignada al Colaborador (`T0M0CAFESIT0`) — Precisión Vial OSRM, Flota 3D Volumétrica a 60 FPS Reales y Rediseño Glassmorfista (ISO 9241 + ISO 9001)

> **CAMBIO DE PRIORIDAD INMEDIATA (Instrucción de Dirección de Producto / CTO):**  
> Antes de pasar a las integraciones externas de campo (Expo APK, WhatsApp, AVL, CFDI), **esta Misión Prioritaria 0 es ahora tu tarea principal**.  
> Avanza todo lo que logres con máxima calidad técnica y visual, súbelo en Pull Request (`feat/rediseno-glass-3d-60fps-osrm`) marcando la lista de verificación ISO 9001 al final de este documento, y cualquier punto que quede pendiente lo continuaremos e integraremos en equipo desde el frente CTO.

---

## 0. Preparación Obligatoria y Skills de Nivel Estudio

1. Sincroniza tu repositorio local antes de crear tu rama:
   ```bash
   git checkout main
   git pull origin main
   npm install
   npm run typecheck && npm test
   git checkout -b feat/rediseno-glass-3d-60fps-osrm
   ```
2. **Asegúrate de tener instaladas y leer estas skills antes de tocar UI, 3D o mapas:**
   ```bash
   npx skills add pbakaus/impeccable -y
   npx skills add nextlevelbuilder/ui-ux-pro-max-skill -y
   npx skills add vercel-labs/agent-skills --skill vercel-react-best-practices -y
   ```
   Además, combina las skills locales del repositorio en `.agents/skills/` (`eden-geospatial-mobility`, `eden-frontend-civic-ui`, `eden-qa-regression-gates`) y, si dispones de ellas en tu instalación de Antigravity, `antigravity-design-expert`, `3d-web-experience` y `design-taste-frontend` (`taste-skill`).
3. **Invariantes Intocables (`AGENTS.md`):** Está estrictamente prohibido romper cualquiera de las 6 invariantes de seguridad y negocio (`403` entre ERP Concesionario y Gobierno Municipal, SOS prioritario oculto de mapas públicos y prohibición `403` de paro remoto, Trust & Safety de 6 estados sin sanciones automáticas, PCI-DSS `422` sin tarjetas crudas, cero marcas de agua de IA / cero `Inter` o `Roboto` / cero emojis en UI, y honestidad de frescura GPS).

---

## MISIÓN PRIORITARIA 0 — Las 5 Correcciones Críticas de Producto

### Bloque 1 — Trazos de Ruta 100% Pegados a las Calles Reales del Mapa (Precisión Vial Absoluta)

- **Problema detectado en auditoría visual (evidencia en `Parque Pantitlán / Avenida Xochimilco / Calle 6`):**
  Algunas líneas de recorrido cortan manzanas en diagonal en lugar de seguir el trazo real de las calles y avenidas del mapa.
- **Causa raíz exacta en el código:**
  1. En `packages/edomex-catalog/src/index.ts` (líneas `231–233`), `createCatalogRoute` hace:
     ```ts
     const streetGeometry = EDOMEX_STREET_GEOMETRIES[seed.id];
     const forwardCoords = densifyPolylineFromStops(seed.stops, seed.waypoints ?? streetGeometry);
     const reverseCoords = [...forwardCoords].reverse() as [number, number][];
     ```
  2. Las 4 rutas agregadas con `waypoints` manuales dispersos (`route-cmb-e1`, `route-mic-n2`, `route-cmb-t3`, `route-mic-p4`) tienen solo `7–9` puntos y no existen en `EDOMEX_STREET_GEOMETRIES`; en particular, `route-mic-n2` traza una línea recta desde `[-99.0722, 19.4153]` hasta `[-99.0585, 19.4122]` atravesando manzanas enteras al sur de `Avenida Xochimilco`.
  3. Además, invertir un arreglo (`[...forwardCoords].reverse()`) para el sentido de **Vuelta (`directionId: 1`)** provoca que en vialidades de un solo sentido, retornos, glorietas o avenidas divididas el trazo quede fuera del carril real.
- **Solución de ingeniería requerida:**
  1. **Generar geometrías viales completas de alta resolución (`OSRM / OpenStreetMap`, `overview=full&geometries=geojson`)** para **las 20 rutas terrestres** del catálogo (`Mexibús`, `Camiones`, `Microbuses`, `Combis` y `Trolebús`) en `packages/edomex-catalog/src/street-geometries.ts`, guardando geometría vial real **tanto para `Ida` (`directionId: 0`) como para `Vuelta` (`directionId: 1`)**.
  2. **Eliminar cualquier `waypoints` manual que corte cuadras** en `packages/edomex-catalog/src/index.ts` y asegurarse de que cada estación/parada (`stops`) esté anclada sobre la acera/vialidad real del corredor (`< 20 m` de distancia perpendicular al eje vial), verificando especialmente la zona **`Pantitlán – Av. Xochimilco – Av. Chimalhuacán – Nezahualcóyotl`** (`route-mic-n2`), Ecatepec (`route-cmb-e1`), Toluca (`route-cmb-t3`) y Periférico Norte (`route-mic-p4`), así como los otros 16 corredores terrestres.
  3. **Diferenciación visual honesta para Teleférico (`TELEFERICO_MEXICABLE`: `route-mxc-l1` y `route-mxc-l2`):** Como el Mexicable viaja por cable aéreo sobre los cerros de Ecatepec/Tlalnepantla (no por calles), renderizar su línea en los mapas con estilo visual explícito de **línea aérea de teleférico** (trazo de cable con marcadores de pilonas/estaciones y etiqueta *"Vía Aérea Mexicable"*) para que jamás se confunda con una ruta terrestre mal trazada.
  4. **Prueba automatizada obligatoria (`tests/street-geometry-precision.test.ts`):** Verificar en Vitest que las 20 rutas terrestres tengan alta densidad de vértices viales en `Ida` y `Vuelta`, que ninguna ruta terrestre tenga segmentos rectos artificiales largos en zona urbana que ignoren la malla vial, y que `100%` de sus paradas hagan *snap* limpio sobre la polilínea.

---

### Bloque 2 — Vehículos 3D Volumétricos Reales Estilo DiDi Diferenciados por Modalidad (`Combi`, `Microbús`, `Camión`, `Mexibús`, `Trolebús`)

- **Problema detectado:**
  Los vehículos actuales (`vehicleSprites.ts`) son íconos planos 2D dibujados en canvas sobre un `symbol` layer y no se perciben como vehículos 3D reales estilo DiDi, ni distinguen con suficiente claridad volumétrica cada tipo de transporte del Estado de México.
- **Solución de ingeniería requerida:**
  1. Instalar **`three` y `@types/three`** (licencia MIT, gratuita y estándar industrial) e implementar una capa WebGL 3D compartida reutilizable (p. ej. `packages/ui-3d-fleet` o módulo compartido consumido por `apps/citizen-app`, `apps/web-console` y `apps/driver-app`) mediante **`maplibregl.CustomLayerInterface` con `renderingMode: '3d'`**, proyectando cada unidad con `maplibregl.MercatorCoordinate.fromLngLat([lon, lat], altitude)` y `meterInMercatorCoordinateUnits()`.
  2. Construir **5 modelos 3D volumétricos procedurales/ensamblados con `Three.js`** (limpios, estilizados tipo DiDi / Apple Maps, *low-poly* de alta precisión estética con materiales PBR suaves / `MeshStandardMaterial`, iluminación hemisférica + sol direccional con especularidad en parabrisas y **sombra suave de contacto sobre el asfalto**):
     - **`COMBI` (Van Urvan / Hiace Edomex):** Volumen compacto de van (`proporción ~5.0 m × 1.9 m × 2.0 m`), nariz frontal corta inclinada, carrocería blanca perlada con **franja cromática lateral y diagonal típica de combi Edomex**, tira de ventanillas oscuras polarizadas, faros frontales cálidos, calaveras rojas traseras y 4 ruedas 3D.
     - **`MICROBUS` (Microbús clásico Edomex):** Volumen mediano cuadrado/semi-trompudo (`proporción ~7.6 m × 2.3 m × 2.7 m`), cofre corto frontal inclinado, **carrocería bicolor blanco superior + verde menta/esmeralda inferior**, parabrisas dividido, ventanillas laterales rítmicas, escotilla de ventilación elevada en el techo y 4 ruedas 3D.
     - **`CAMION` (Autobús Urbano / Corredor):** Autobús moderno de piso alto/bajo (`proporción ~11.5 m × 2.55 m × 3.1 m`), máscara frontal panorámica oscura con **letrero LED frontal luminoso** del color de la línea, carrocería institucional limpia, 4 ventanales amplios y módulo volumétrico de aire acondicionado en el techo.
     - **`MEXIBUS` (BRT Articulado):** Autobús **articulado de doble cuerpo 3D (`proporción ~18.0 m × 2.6 m × 3.25 m`)** en librea **rojo carmesí y blanco**, unido al centro por un **fuelle acordeón 3D gris oscuro** (idealmente el remolque trasero sigue la tangente retrasada unos metros sobre la polilínea para articularse de forma realista en las curvas) y 3 domos de aire acondicionado en el toldo.
     - **`TROLEBUS` (Eléctrico Metropolitano):** Autobús 3D de `~12.5 m` en librea azul celeste/blanco con **doble pértiga colectora 3D elevada en el techo** y carenado superior de baterías.
  3. **Calibración de escala inteligente por nivel de zoom:** Aplicar un factor de escala suave dependiente del `zoom` (`clamp` entre zoom `11` y `18`) para que a escala callejera (`zoom 15.5–17.5`) tengan proporción realista respecto a las avenidas, y a escala municipal (`zoom 11.5–14`) sigan siendo perfectamente legibles y clicables/seleccionables (*raycasting* o *hit-test* preciso al hacer clic sobre la unidad).
  4. **Contexto Urbano 3D (`fill-extrusion`):** Cuando el estilo vectorial de MapLibre incluya geometría de edificios (`building`), activar extrusión 3D sutil y translúcida a partir de `zoom >= 14.8` con transición suave de opacidad, dando la sensación espacial auténtica de navegación 3D tipo DiDi.

---

### Bloque 3 — Movimiento a 60 FPS Reales de Seda (Eliminar por Completo el Movimiento "Trabado")

- **Causa raíz exacta de por qué el movimiento actual se traba:**
  1. **Cuantización a saltos de ~4.5 metros:** En `packages/geo-engine/src/index.ts` (línea `237`), `snapPointToPolyline` redondea `progressRatio` a 4 decimales (`Math.round(progressRatio * 10000) / 10000`). En un corredor de `45 km`, cada paso mínimo de `0.0001` equivale a un **brinco discreto de `4.5 metros`**.
  2. **Costo `O(N)` repetido en el hilo principal:** `samplePointAlongPolyline` recalcula `polylineLengthMeters(coordinates)` completo con Haversine en cada llamada por vehículo por frame.
  3. **Cuello de botella de `GeoJSONSource.setData(...)` a 60 Hz:** Llamar `source.setData(...)` dentro de `requestAnimationFrame` serializa JSON hacia el Web Worker de MapLibre, el cual reconstruye *tiles* a solo `~10–15 Hz`, generando tirones visibles (*stutter*). Además, llamar `map.easeTo({ duration: 130 })` cada `120 ms` cancela y reinicia la curva de cámara constantemente.
- **Solución de ingeniería obligatoria para 60 FPS clavados:**
  1. **Precisión `Float64` completa e `IndexedPolyline` `O(log N)` en `packages/geo-engine`:**
     - Eliminar el redondeo de 4 decimales en `progressRatio` (mantener punto flotante completo o mínimo `8` decimales) y conservar precisión sub-centimétrica en `distanceAlongRouteM`.
     - Crear un índice precomputado por variante (`IndexedPolyline` con `Float64Array` de distancias acumuladas y rumbos por segmento) para muestrear `(latitude, longitude, headingDeg)` en **`O(log N)` mediante búsqueda binaria (`< 0.002 ms`)** con cero asignaciones de memoria basura por frame.
  2. **Cero `GeoJSONSource.setData` en el bucle de animación:**
     - La posición y rotación (`headingDeg`) de los vehículos 3D debe actualizarse **directamente en las matrices de `Three.js` dentro de `CustomLayerInterface.render()`** en GPU, llamando `map.triggerRepaint()` únicamente mientras existan unidades animándose en pantalla (y pausando cuando la pestaña esté oculta o `prefers-reduced-motion` lo indique).
  3. **Integrador Cinemático *Dead-Reckoning* + Corrección Críticamente Amortiguada:**
     - Entre paquetes WebSocket (`~1 Hz`), avanzar cada unidad de manera continua a lo largo de su `IndexedPolyline` según su velocidad física (`distanceM += effectiveSpeedMps * dt`, limitando `dt <= 0.05 s`).
     - Cuando llega un nuevo paquete WebSocket del servidor, **nunca teletransportar ni retroceder** la unidad: aplicar convergencia suave de velocidad/fase (*critically damped phase-lock* durante `0.8–1.2 s`) hacia la nueva distancia real sobre la ruta, e interpolar el ángulo de giro siempre por el arco mínimo (`shortestAngleDelta` en `[-180°, +180°]`) con suavizado exponencial en curvas.
  4. **Seguimiento de Cámara 60 FPS sin tirones:**
     - Cuando el usuario active *"Seguir unidad"*, interpolar `(lng, lat, bearing)` por frame con amortiguamiento exponencial (`1 - Math.exp(-lambda * dt)`) aplicando actualización directa de cámara sin reiniciar transiciones `easeTo` superpuestas.

---

### Bloque 4 — Rediseño UI Glassmorfista Real, Tipografía Premium, Ergonomía ISO 9241 y Calidad ISO 9001

- **Problema detectado:**
  La interfaz actual tiene rasgos de "dashboard genérico hecho por IA": paneles laterales opacos y pesados, demasiadas tarjetas cuadradas apiladas al mismo tiempo que saturan al usuario, poca jerarquía tipográfica, falta de juego visual con imágenes de las unidades y filtración de códigos internos (`WALLET_TOPUP_PSP`, `SETTLED`, etc.).

#### 4.1 Ergonomía Cognitiva bajo **ISO 9241-110** (Principios de Diálogo) e **ISO 9241-210** (Diseño Centrado en el Humano)
Aplica estos requisitos ergonómicos verificables en `apps/citizen-app`, `apps/driver-app` y `apps/web-console`:
1. **Adecuación a la tarea y Cero Saturación Visual (*Progressive Disclosure*):**
   - **El mapa 3D vivo debe ocupar el `100%` de la ventana (`100vw × 100vh`)** de borde a borde como escenario espacial principal.
   - **Regla de carga cognitiva máxima:** Nunca mostrar más de **1 tarea primaria** ni más de **3–4 grupos visuales** al mismo tiempo.
   - En **`apps/citizen-app`**:
     - Vista inicial limpia y respirada: barra/cápsula superior flotante de vidrio (*"¿A dónde vas?"*), píldoras táctiles elegantes para filtrar modalidad (`Todo`, `Combi`, `Micro`, `Camión`, `Mexibús`) con miniatura visual, botón discreto pero siempre accesible de **SOS**, y una lámina inferior flotante de vidrio (*glass bottom sheet* / panel flotante retráctil) que solo despliega detalles adicionales cuando el usuario elige una ruta, toca una unidad 3D o planifica un viaje.
     - **Pase QR / Billetera, Reportes Ciudadanos y Perfil** viven en *drawers* o modales de vidrio que se abren desde una barra de navegación flotante (*floating glass dock*) de 4 iconos claros — **nunca apilados todos juntos en la misma pantalla**.
   - En **`apps/driver-app`**:
     - En conducción activa, **HUD de cristal de cero distracciones** (lectura completa en `< 1.2 s`): velocidad/estado de enlace GPS, próxima parada con tiempo/distancia en tipografía gigante, alerta discreta de frecuencia y botón SOS silencioso protegido contra toques accidentales.
   - En **`apps/web-console`**:
     - Lienzo cartográfico 3D a pantalla completa con una **barra lateral flotante compacta de cristal** (*floating glass rail*) y paneles contextuales de vidrio para cambiar limpiamente entre `Monitoreo en Vivo`, `ERP Flota`, `Observatorio Municipal`, `Centro SOS`, `Trust & Safety` y `Comercial/SaaS` sin saturar la pantalla con tablas simultáneas.
2. **Autodescriptividad y Conformidad con las Expectativas del Usuario (ISO 9241-110):**
   - **Cero códigos internos o enums de base de datos en pantalla:** Traducir el `100%` de estados a español humano, natural e intuitivo (ej. `WALLET_TOPUP_PSP` -> *"Recarga con tarjeta"*, `SETTLED` -> *"Confirmado"*, `SIGNAL_DELAYED` -> *"Señal con retraso"*, `CONTROLLED_ROUTE_TEST` -> *"Recorrido verificado en ruta"*).
3. **Tolerancia al error, Accesibilidad y Controlabilidad:**
   - Objetivos táctiles mínimos de **`48 × 48 px`**, navegación completa por teclado (`focus-visible` nítido sobre vidrio), contraste de texto **WCAG 2.1 AA (`>= 4.5:1`)** garantizado incluso cuando el mapa debajo sea muy claro o muy oscuro, y soporte real para `prefers-reduced-motion`.

#### 4.2 Glassmorfismo Óptico Real (Estética de Vidrio Físico de Nivel Estudio)
Construye un sistema de tokens CSS / Tailwind v4 de **vidrio óptico multicapa** (inspirado en *visionOS / Apple Maps / DiDi Premium*, **cero gradientes morados/neón genéricos de IA**):
1. **Materialidad física del vidrio:**
   - Desenfoque óptico con saturación viva del mapa subyacente: `backdrop-filter: blur(28px) saturate(185%)` (`-webkit-backdrop-filter` incluido).
   - Translucidez calibrada en capas:
     - Superficie primaria de cristal luminoso: `background: linear-gradient(145deg, rgba(255, 255, 255, 0.76) 0%, rgba(248, 250, 252, 0.56) 100%)`.
     - Tarjetas internas sobre cristal (*nested glass*): `rgba(255, 255, 255, 0.46)` con contraste sutil de elevación.
     - Cristal ahumado oscuro para cabina nocturna / centro SOS: `linear-gradient(145deg, rgba(15, 23, 42, 0.76) 0%, rgba(15, 23, 42, 0.58) 100%)`.
   - **Bisel especular de refracción (lo que hace que se vea como vidrio real y no solo una caja semitransparente):**
     - Borde refractivo `1px solid rgba(255, 255, 255, 0.62)` (o `rgba(255, 255, 255, 0.16)` en vidrio oscuro).
     - Luz interna superior y sombra espacial suave:
       `box-shadow: inset 0 1px 0 0 rgba(255, 255, 255, 0.9), inset 0 -1px 0 0 rgba(255, 255, 255, 0.2), 0 20px 50px -12px rgba(15, 23, 42, 0.16)`.
   - Radios geométricos armónicos (tarjetas exteriores `24px–28px`, controles internos `14px–18px`, cápsulas `9999px`) y transiciones físicas suaves (`cubic-bezier(0.22, 1, 0.36, 1)`).

#### 4.3 Tipografía Premium, Juego Editorial de Tamaños e Imágenes/Renders de Vehículos
1. **Sistema Tipográfico Editorial y Técnico (Prohibido `Inter`, `Roboto`, `Arial` o `system-ui` desnudo):**
   - **Display / Números Heroicos y Titulares:** `Outfit` o `Plus Jakarta Sans` (pesos `600–800`, `letter-spacing: -0.03em`, `font-variant-numeric: tabular-nums`).
   - **Cuerpo de Interfaz:** `Plus Jakarta Sans` (pesos `400–600`, lectura limpia y cálida).
   - **Datos Técnicos (Placas, Económicos, Folios Criptográficos, Coordenadas):** `JetBrains Mono`.
2. **Juego Dramático con Escalas Tipográficas:**
   - Rompe la monotonía donde todo mide `13px–15px`: utiliza **cifras protagonistas (`42px–54px` para el ETA `"4 min"` o tarifa/saldo)** junto a subtítulos limpios (`18px–22px`) y metadatos precisos (`11px–12px`), creando ritmo visual de revista/producto de movilidad de clase mundial.
3. **Imágenes / Renders Visuales por Tipo de Unidad:**
   - Diseña e integra **ilustraciones vectoriales detalladas con volumen/sombreado tipo render 3/4 (o capturas *offscreen* limpias de los modelos 3D)** para cada modalidad (**Combi Edomex**, **Microbús Edomex**, **Camión Urbano**, **Mexibús Articulado**, **Trolebús**).
   - Úsalas en las tarjetas de unidad en vivo, en el selector de rutas y en el planificador de viaje (con composición espacial donde el vehículo destaque con presencia visual y tamaño asimétrico elegante, tal como DiDi muestra el modelo de auto al seleccionarlo).

---

### Bloque 5 — Sistema de Gestión de Calidad **ISO 9001** (Puertas de Verificación Basadas en Evidencia)

Bajo el enfoque de control de calidad y entrega verificable de **ISO 9001:2015**, marca en la descripción de tu Pull Request cada criterio cumplido con su evidencia objetiva:

- [ ] **Q1 — Precisión Vial OSRM (`< 20 m`):** Las 20 rutas terrestres (`Ida` y `Vuelta`) siguen fielmente las calles reales de OpenStreetMap (corregido el cruce diagonal en `Av. Xochimilco / Parque Pantitlán` de `route-mic-n2` y demás rutas), el `Mexicable` se distingue como línea aérea, y `tests/street-geometry-precision.test.ts` pasa al `100%`.
- [ ] **Q2 — Modelos 3D Volumétricos por Modalidad:** `CustomLayerInterface` (`renderingMode: '3d'`) con `Three.js` renderiza geometrías 3D distintas y reconocibles para `Combi`, `Microbús`, `Camión`, `Mexibús Articulado` y `Trolebús`.
- [ ] **Q3 — Rendimiento Real a 60 FPS:** `IndexedPolyline` en `@eden/geo-engine` sin truncamiento de 4 decimales, **`0` llamadas a `GeoJSONSource.setData` por frame de animación**, movimiento continuo por *dead-reckoning* + corrección suave sin saltos.
- [ ] **Q4 — Ergonomía ISO 9241 + Glassmorfismo Real + Tipografía Premium:** Mapa 3D `100vw × 100vh` a pantalla completa, paneles flotantes de vidrio óptico con divulgación progresiva (cero saturación), tipografía premium con contraste de escalas, renders visuales por unidad y `0` enums crudos en la interfaz.
- [ ] **Q5 — Cero Regresiones e Invariantes Intactas:** `npm run typecheck`, `npm test` y `npm run build` pasan con `0` errores, preservando las 6 invariantes de seguridad, privacidad, SOS, Trust & Safety y PCI-DSS.
- [ ] **Q6 — Evidencia Visual Adjunta en el PR:** Capturas del trazo corregido en `Av. Xochimilco / Pantitlán`, acercamiento 3D de las distintas unidades (`Combi`, `Microbús`, `Camión`, `Mexibús`) y vistas generales del nuevo diseño glassmorfista.

---

## Backlog Fase Siguiente (SOLO después de cerrar la Misión Prioritaria 0)

Una vez integrada la **Misión Prioritaria 0** en `main`, retomaremos en equipo estas misiones de expansión a campo:

1. **Misión Campo 1 (`feat/frente-b-expo-android-cabin`):** App nativa Android/iOS con **Expo CNG** en `apps/driver-mobile-expo/` (`expo-location` Foreground Service, `expo-sqlite` WAL *Store-and-Forward*, protocolo compacto, HUD cero distracciones, SOS silencioso y cámara QR `EDENQR1.*`).
2. **Misión Campo 2 (`feat/frente-b-notificaciones-whatsapp-push`):** Web Push VAPID (`node:crypto`) para alertas de arribo `<= 3 min`, adaptador WhatsApp/SMS (OTP ciudadano + enlace `TRK-*`) y *watchdog* de escalamiento SOS a los `60 s`.
3. **Misión Campo 3 (`feat/frente-b-avl-redis-gtfsrt`):** Ingestor de GPS físico vehicular AVL (Teltonika / Queclink con botón de pánico físico `DIN1`), adaptador opcional `Redis Pub/Sub` (`REDIS_URL`) y feed `GTFS-Realtime` en `application/x-protobuf`.
4. **Misión Campo 4 (`feat/frente-b-facturacion-cfdi40`):** Facturación electrónica mexicana **CFDI 4.0** validada ante catálogos SAT con adaptador PAC (`SANDBOX_LOCAL` / producción) ligada al libro mayor de partida doble.
