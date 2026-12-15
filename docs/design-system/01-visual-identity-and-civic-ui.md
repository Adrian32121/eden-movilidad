# Identidad Visual y Sistema de Diseño Cívico — Eden Movilidad

**Versión:** 1.0  
**Alcance:** Panel Gubernamental y de Despacho (`web-console`), Portal Ciudadano (`web-citizen`), Aplicación de Operadores (`mobile-operator`) y Aplicación Ciudadana (`mobile-citizen`).

---

## 1. Posicionamiento de Marca e Independencia Institucional

**Eden Movilidad** se presenta como una plataforma tecnológica de infraestructura cívica con identidad propia, sobria, precisa y atemporal.

### Reglas Estrictas de Marca
1. **Independencia gráfica:** No utilizar escudos, logotipos, cromática partidista ni emblemas oficiales del Gobierno del Estado de México o ayuntamientos sin convenio o autorización escrita expresa. El sistema soporta un contenedor de *co-branding* parametrizable por jurisdicción únicamente cuando el cliente institucional autorizado lo habilite.
2. **Cero apariencia genérica o promocional:** Prohibidos los degradados morados/neón típicos de plantillas SaaS, las cuadrículas simétricas de tres tarjetas con iconos decorativos, las tipografías por defecto (`Inter`, `Roboto`, `Arial`) y cualquier crédito o marca de herramientas de software.
3. **Concepto rector ("Cartografía Operativa de Alta Precisión"):** La interfaz toma su lenguaje visual de los centros contemporáneos de control ferroviario y aeronáutico y de la señalética de sistemas de transporte masivo estructurado: contraste nítido, geometría limpia, lectura instantánea a distancia y el mapa vivo como protagonista absoluto.

---

## 2. Sistema Cromático (Teoría de Color Aplicada a Cartografía y Operación 24/7)

El color en una plataforma de tránsito no es adorno: codifica estado operativo, jerarquía vial y alertas críticas. El mapa base debe permanecer cromáticamente silencioso (baja saturación) para que las trazas de rutas, unidades activas e incidentes destaquen sin ambigüedad y cumplan contraste **WCAG 2.1 Nivel AA (`>= 4.5:1`)**.

### Modo Centro de Control (Oscuro Operativo — Fatiga Visual Reducida en Turnos 24/7)
| Token CSS | Valor Hex | Uso Funcional |
| :--- | :--- | :--- |
| `--surface-canvas` | `#090D12` | Fondo base cartográfico nocturno (obsidiana fría profunda, no negro puro). |
| `--surface-panel` | `#111720` | Paneles flotantes de despacho, telemetría e inspector de unidad. |
| `--surface-elevated` | `#18212E` | Filas activas, selectores y tarjetas anidadas de doble bisel sutil. |
| `--border-subtle` | `rgba(226, 234, 242, 0.09)` | Divisiones estructurales de 1px de baja interferencia visual. |
| `--ink-primary` | `#F1F5F9` | Texto primario, matrículas, números económicos y ETAs. |
| `--ink-secondary` | `#94A3B8` | Metadatos secundarios, coordenadas y marcas temporales. |

### Modo Ciudadano y Despacho Diurno (Claro Solar — Alta Legibilidad en Exteriores)
| Token CSS | Valor Hex | Uso Funcional |
| :--- | :--- | :--- |
| `--surface-canvas` | `#F4F5F2` | Base cartográfica piedra cálida mate (evita deslumbramiento bajo sol directo). |
| `--surface-panel` | `#FFFFFF` | Láminas informativas de paradas, buscador de destinos y hojas inferiores móviles. |
| `--surface-elevated` | `#EAECE8` | Contenedores secundarios y cápsulas de ruta. |
| `--border-subtle` | `rgba(15, 23, 32, 0.10)` | Líneas divisorias limpias de precisión editorial. |
| `--ink-primary` | `#0F1720` | Texto principal de máximo contraste (`17.4:1` sobre blanco). |
| `--ink-secondary` | `#475569` | Subtítulos, nombres de corredor y tiempos programados (`7.5:1`). |

### Semántica Operativa Invariante
| Estado | Token | Hex | Significado Único en Toda la Plataforma |
| :--- | :--- | :--- | :--- |
| **Acento Institucional Eden** | `--accent-eden` | `#0B6E5F` (Jade Profundo) / `#14B89A` (Modo Oscuro) | Acción primaria, unidad en servicio regular y selección activa. |
| **Señal Demorada / Precaución** | `--status-warning` | `#D97706` / `#F59E0B` | Latido GPS entre 31–120 s, congestión severa o desvío en evaluación. |
| **Incidente Crítico / Pánico** | `--status-critical` | `#DC2626` / `#EF4444` | Botón de pánico, unidad fuera de corredor confirmada o fraude GPS. |
| **Corredor / Ruta** | Dinámico GTFS | `route.color_hex` | Reservado exclusivamente al trazo y pastilla identificadora de cada ruta. |

---

## 3. Sistema Tipográfico y Disciplina Numérica

1. **Encabezados e Identificadores Viales (`--font-display`):** `Plus Jakarta Sans` o `Outfit` (geométrica humanista con excelente apertura en números de ruta como `R-14`, `MXB-L2`, `ECO-247`).
2. **Interfaz Operativa y Tablas Densas (`--font-sans`):** `Geist` (lectura cristalina en tamaños `12px–15px` sin ambigüedad entre `1`, `l`, `I` y `0`, `O`).
3. **Telemetría, Coordenadas, Placas y Cronómetros (`--font-mono`):** `Geist Mono` o `JetBrains Mono`, aplicando obligatoriamente `font-variant-numeric: tabular-nums` en velocidades, conteos de unidades, contadores regresivos de ETA y marcas UTC para eliminar saltos horizontales de layout en tiempo real.

---

## 4. Arquitectura Espacial por Superficie

### A. Panel Gubernamental y de Concesionarios (`web-console`)
- **Composición Map-First:** Lienzo MapLibre/Deck.gl a pantalla completa (`100dvh`) con barra lateral izquierda colapsable de navegación jurisdiccional (`Estado -> Región -> Municipio -> Concesionario -> Ruta`) y gaveta contextual derecha que solo emerge al inspeccionar una unidad, parada o alerta.
- **Cinta Superior de Pulso Operativo:** Indicadores sobrios en vivo con datos reales verificados (Unidades en turno activo, % de flota en línea < 30s, Alertas abiertas sin acuse, Latencia del stream SignalR). Prohibidos los gráficos circulares decorativos o cifras simuladas.
- **Accesibilidad:** Tabla sincronizada accesible por teclado (`Alt+T`) que refleja en DOM semántico el estado de las unidades filtradas en el lienzo WebGL.

### B. Experiencia Ciudadana (`web-citizen` y `mobile-citizen`)
- **Cero fricción de entrada:** Apertura directa sobre las paradas cercanas y buscador `"¿A dónde vas?"` sin muros de registro.
- **Hoja Inferior Progresiva (Bottom Sheet de 3 niveles en móvil):**
  1. *Colapsada:* Buscador + rutas favoritas a un toque (`tap target >= 48x48 px`).
  2. *Media:* Próximos arribos reales a la parada seleccionada con indicador honesto de confianza (`En vivo · a 3 min (640 m)` vs `Estimado por horario`).
  3. *Expandida:* Secuencia completa de paradas del derrotero, avisos viales oficiales y reporte rápido de incidencia.

### C. Aplicación de Conductores (`mobile-operator`)
- **Ergonomía de Cabina (Cero Distracción en Conducción):**
  - En movimiento (`speed > 5 km/h`), la pantalla reduce su interfaz a tres bloques de alto contraste legibles de un vistazo: estado de enlace (`EN LÍNEA · RUTA ACTIVA`), próxima parada/tiempo de paso y **Botón de Emergencia / Incidente** con pulsación sostenida de confirmación (`1.5 s`) para evitar disparos accidentales.
  - Indicador transparente de cola offline (`Sincronizado` / `Guardado local: 24 registros · esperando red`) que brinda certeza al operador de que su jornada está respaldada.

---

## 5. Lenguaje de Movimiento y Rendimiento

- **Interpolación Cartográfica:** Movimiento continuo a `60 FPS` interpolando latitud, longitud y ángulo de rumbo (`headingDeg`) en WebGL entre paquetes de SignalR, sin re-renderizar el árbol de componentes React.
- **Transiciones de Interfaz:** Curva física con desaceleración suave (`cubic-bezier(0.22, 1, 0.36, 1)`, `220ms–320ms`) animando exclusivamente `transform` y `opacity`.
- **Respeto Estricto a `prefers-reduced-motion: reduce`:** Sustitución automática de vuelos de cámara (`flyTo`) por saltos instantáneos (`jumpTo`) y supresión de pulsos animados no críticos.
