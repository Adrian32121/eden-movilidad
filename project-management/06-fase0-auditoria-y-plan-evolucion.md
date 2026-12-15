# FASE 0 — Auditoría Integral del Proyecto Existente y Plan Priorizado de Evolución Comercial

**Fecha de auditoría:** 14 de diciembre de 2026  
**Alcance:** Inspección exhaustiva de código, paquetes, infraestructura, documentación, seguridad y brechas funcionales de `C:\Users\gonzo\Documents\EdenMovilidad` frente al [Prompt Maestro de Evolución Integral](./05-prompt-maestro-evolucion-integral.md).  
**Garantía de preservación:** Durante esta auditoría **no se alteró ni eliminó ninguna línea del código fuente ni de los paquetes existentes**.

---

## 1. Diagnóstico del Estado Actual del Proyecto

### 1.1 Activos Implementados y Verificados (A Preservar Íntegramente)

La verificación automatizada (`npm run build:packages` -> `tsc --noEmit` con **0 errores**) confirma que el proyecto cuenta con una base sólida de contratos, matemáticas espaciales, catálogo territorial e infraestructura declarativa:

1. **Núcleo de Contratos Tipados (`packages/contracts` — `@eden/contracts`):**
   - Esquemas `Zod` e interfaces TypeScript para jerarquía territorial de 3 niveles (`STATE`, `REGION`, `MUNICIPALITY`), organizaciones multiempresa, 7 roles RBAC, catálogo de rutas/variantes/paradas, flota, operadores, turnos, lotes de telemetría GPS con idempotencia y banderas offline, predicciones ETA, incidentes, eventos de auditoría inmutable y protocolo WebSocket (`/ws/mobility`).
2. **Motor Geoespacial Determinista (`packages/geo-engine` — `@eden/geo-engine`):**
   - Implementación pura sin dependencias externas de distancia geodésica Haversine, cálculo e interpolación corta de rumbo (`bearing`), codificación `Geohash`, proyección métrica local punto-a-polilínea (`snapPointToPolyline`), muestreo sobre trazo (`samplePointAlongPolyline`), validador cinemático anti-spoofing (`validateKinematics` con cruce GPS vs. energía IMU) y motor híbrido de ETA con media móvil exponencial, tiempos de parada (*dwell*) e histéresis asimétrica (`computeUpcomingStopEtas`).
3. **Catálogo Territorial y Operativo Real (`packages/edomex-catalog` — `@eden/edomex-catalog`):**
   - Directorio oficial completo de los **125 municipios del Estado de México**, 43 cabeceras/nodos geocodificados distribuidos en **6 Macro-Regiones**, 7 organizaciones reales (organismos públicos, concesionarios y transporte universitario), **18 corredores y líneas reales** con trazos `Ida` y `Vuelta` y distancias precalculadas, 12 unidades semilla y 5 operadores.
4. **Infraestructura Productiva y Documentación Estratégica (`infrastructure/`, `docs/`, `project-management/`):**
   - `docker-compose.yml` para PostgreSQL 17 + PostGIS 3.5 y Redis 7.4.
   - Esquema SQL productivo `001_postgis_rls_schema.sql` con rol `NOBYPASSRLS`, políticas `FORCE ROW LEVEL SECURITY` basadas en `ltree` y tabla `audit.immutable_events` protegida por trigger `append-only`.
   - Estudios verificados de mercado, competencia, contratación institucional (COMPRAMEX/LCPEMyM), ADRs `001`–`007`, sistema de diseño cívico y biblioteca local de **25 Agent Skills** verificadas en `.agents/skills/`.

---

### 1.2 Problemas, Brechas y Riesgos Técnicos Detectados en la Auditoría

| # | Hallazgo de Auditoría | Severidad | Diagnóstico Detallado y Acción de Preservación/Corrección |
| :-: | :--- | :---: | :--- |
| **H-01** | **Servicios y aplicaciones cliente en estado cascarón (`package.json` sin carpeta `src/`)** | **Alta** | `services/mobility-api`, `apps/web-console`, `apps/driver-app`, `apps/citizen-app` y `tests/` tienen sus manifiestos de paquete listos y dependencias instaladas en `node_modules`, pero su código ejecutable (`src/`) quedó pendiente de escritura cuando la sesión previa alcanzó límite de cuota. **Oportunidad:** Permite implementar la Fase 1 integrando desde el primer commit la separación limpia de permisos empresariales/municipales sobre los contratos ya probados. |
| **H-02** | **Falta de separación funcional y de privacidad entre Panel de Concesionario (ERP) y Panel Gubernamental** | **Crítica** | En `@eden/contracts` existen los roles `StateAuthority`, `MunicipalAuthority` y `ConcessionaireAdmin`, pero falta delimitar explícitamente: (a) que el gobierno municipal **no tenga acceso ilimitado a datos privados de pasajeros o expedientes internos de conductores**, y (b) los módulos administrativos empresariales del concesionario (documentos y vencimientos, mantenimiento vehicular, horarios/ramales y reportes comparativos por unidad/conductor). |
| **H-03** | **Ausencia de invariantes críticas del Módulo SOS y Centro de Monitoreo** | **Crítica** | `IncidentTypeSchema` actual mezcla `PANIC_BUTTON` con avisos informativos (`SERVICE_ADVISORY`) bajo un estado simple (`OPEN | ACKNOWLEDGED | RESOLVED`). Falta separar **emergencias prioritarias SOS** de reportes informativos, ocultar inmediatamente del mapa público las unidades en emergencia activa, implementar escalamiento por falta de acuse, prohibir textos que prometan respuesta policial automática sin convenio y bloquear cualquier capacidad de inmovilización remota en marcha. |
| **H-04** | **Ausencia del Módulo Obligatorio Trust & Safety (Antifraude y Debido Proceso)** | **Crítica** | No existen aún contratos ni tablas para el ciclo obligatorio de **6 estados** (`RECEIVED -> PENDING_REVIEW -> CORROBORATED -> VERIFIED -> DISMISSED -> CLOSED`), detección de cuentas vinculadas/evidencias duplicadas, protección de identidad del denunciante frente al conductor ni el flujo de aclaración, apelación y revisión humana sin sanciones automáticas. |
| **H-05** | **Ausencia de Contratos de Pagos QR/NFC, Libro Contable y Planes Comerciales SaaS** | **Media-Alta** | Para comercializar la plataforma mediante suscripciones recurrentes, cobro por unidad monitoreada, licencias municipales y boletaje QR/NFC sin bifurcar aplicaciones por cliente, se requiere incorporar una capa de `entitlements` por organización/municipio y un libro mayor de partida doble compatible con procesadores certificados PCI-DSS. |
| **H-06** | **Avisos de seguridad en dependencias transitivas (`npm audit`) y `allowScripts` en `npm 11`** | **Media** | `npm install` reportó 4 vulnerabilidades transitivas en paquetes del ecosistema frontend/build y 4 avisos de scripts `postinstall` de `esbuild`. Deben auditarse por alcanzabilidad (`npm audit`) y fijarse mediante `overrides` seguros al abrir la Fase 1, previa copia de respaldo de `package-lock.json`. |
| **H-07** | **Skills obsoletas de `.NET/C#` en `.agents/skills/`** | **Resuelto en Fase 0** | Se detectaron y depuraron 4 skills de `.NET/EF Core` que contradecían `ADR-007`, además de 1 skill secundaria marcada por Snyk, consolidando la biblioteca verificada de 25 skills en los 10 dominios requeridos. |

---

## 2. Estrategia Técnica para Preservar lo Existente y Evolucionar sin Regresiones

1. **Inmutabilidad de contratos aprobados:** Los tipos y esquemas actuales en `packages/contracts/src/index.ts`, todas las funciones matemáticas de `packages/geo-engine/src/index.ts` y las 18 rutas/125 municipios de `packages/edomex-catalog` **se conservan intactos**.
2. **Extensión modular aditiva:** Los nuevos dominios se agregarán como submódulos limpios dentro de `packages/contracts/src/` (`fleet-erp.ts`, `safety-sos.ts`, `trust-safety.ts`, `payments-monetization.ts`, `analytics-governance.ts`) re-exportados desde `index.ts`, garantizando `0` rupturas de compatibilidad.
3. **Un solo código base multi-cliente y multi-municipio:** La incorporación de cualquier municipio de México o nueva empresa transportista se realiza por alta de `Jurisdiction`, `Organization` y plan comercial (`SubscriptionPlan` + `Entitlements`) en base de datos, sin clonar aplicaciones ni mantener forks por cliente.

---

## 3. Plan de Implementación Priorizado por Etapas (Enfoque en Primeros Clientes e Ingresos Recurrentes)

> **Criterio de priorización empresarial:** Se priorizan en **Fase 1 y Fase 2** los módulos que permiten cerrar de inmediato los **primeros contratos recurrentes con empresas concesionarias/flotillas** y **pilotos municipales**, dejando el recaudo financiero QR/NFC y los modelos predictivos avanzados para **Fase 3 a Fase 5** sobre una operación ya probada en calle.

---

### FASE 1 — Producto Comercial Inicial (Núcleo Operativo Ciudadano, Conductor, Concesionario y Base Municipal)
- **Objetivo de negocio:** Tener un producto comercial demostrable y vendible a los primeros concesionarios y municipios piloto con seguimiento GPS real, frescura explícita de señal y cero funciones simuladas.
- **Funcionalidades:**
  - **Backend (`services/mobility-api`):** Auth segura Ed25519 + Refresh rotativo + MFA para administradores; ingesta GPS idempotente con separación `LIVE` vs. `BACKFILL` y timestamp explícito de última recepción; WebSockets segmentados; endpoints separados para Concesionario y Municipio.
  - **App Ciudadana (`apps/citizen-app`):** Mapa en vivo con frescura real de cada unidad, buscador de rutas, planificador origen–destino con alternativas, recorridos completos con sentido Ida/Vuelta, paradas, ETA y duración de viaje, distancia a unidad más cercana, tarifas/horarios, favoritos, historial local de búsquedas, modo ahorro de datos/consulta offline de catálogo guardado y cuenta opcional (perfil, preferencias, compartir viaje, calificación).
  - **App Conductor (`apps/driver-app`):** Autenticación, vinculación conductor–unidad–concesionario–ruta, vista de líneas en mapa (con unidad detenida) e interfaz de cabina de **cero distracciones en marcha**, GPS automático en segundo plano con ahorro de batería y cola offline Store-and-Forward, detección de desvíos/detenciones anormales/desconexión e historial de recorridos propios.
  - **Panel Concesionario ERP y Vista Base Municipal (`apps/web-console` con separación estricta de roles):**
    - *Vista Concesionario:* Gestión de empresa, usuarios, conductores, unidades, rutas/ramales, horarios, documentos con alertas de vencimiento, mantenimiento vehicular, asignaciones, monitoreo en vivo, control de frecuencias y reportes exportables por unidad/conductor.
    - *Vista Municipal Base:* Mapa jurisdiccional de unidades activas/inactivas, padrón regulatorio de rutas/paradas/concesionarios y auditoría administrativa (sin acceso a PII privada).
- **Criterios de aceptación:** 100% de botones operativos; ninguna unidad desconectada aparece como "en vivo" sin advertencia de antigüedad; concesionaria A jamás ve datos de concesionaria B; municipio jamás ve datos personales privados de pasajeros o finanzas internas empresariales.
- **Pruebas y evaluación de seguridad:** Suite `Vitest` de contratos, cálculos geoespaciales, aislamiento multiempresa/municipal y rotación de sesiones + pruebas E2E `Playwright` de los 4 perfiles + auditoría `npm audit` limpia.
- **Resultado verificable:** Plataforma ejecutándose de extremo a extremo con base de datos persistente, lista para operar flota piloto real.

---

### FASE 2 — Seguridad Física (SOS), Centro de Monitoreo y Módulo Trust & Safety
- **Objetivo de negocio:** Diferenciador crítico de venta en México para ganar confianza de pasajeros, sindicatos/conductores, dueños de flota y autoridades municipales.
- **Funcionalidades:**
  - **Seguridad Pasajeros y Conductores:** Botón SOS prioritario y alertas discretas (compatible con disparador físico en cabina), compartir viaje en vivo con contactos de confianza, enlaces directos a emergencias locales, reportes categorizados (robo, asalto, acoso, irregularidad) con seguimiento de folio.
  - **Centro de Monitoreo:** Consola dedicada de emergencias con clasificación por gravedad, acuse de recepción, asignación de responsable, escalamiento automático si no hay respuesta en ventana SLA e historial completo hasta cierre. Ocultamiento inmediato de la unidad en mapas públicos durante SOS activo y bloqueo absoluto de cualquier comando de paro remoto en circulación.
  - **Trust & Safety Obligatorio:** Flujo de 6 estados (`RECEIVED` a `CLOSED`), verificación telefónica/anti-bot, corroboración espacio-temporal opcional con consentimiento, hash de evidencias duplicadas, detección de reportes coordinados de cuentas vinculadas, bandeja del conductor para presentar aclaraciones y apelaciones, anonimato del denunciante y **prohibición técnica de sanciones automáticas** (exige firma de revisor humano).
- **Criterios de aceptación:** Una alerta SOS llega al Centro de Monitoreo en `< 1 s` sin pasar por bloqueos antifraude y sin exigir foto/video; la unidad desaparece del mapa público mientras dura la emergencia; imposible aplicar sanción a conductor sin resolución humana firmada.
- **Pruebas y evaluación de seguridad:** Pruebas de abuso/brigading simulado, verificación de anonimización de denunciante en DTOs de conductor, cifrado de evidencias sensibles y auditoría inmutable `SHA-256`.
- **Resultado verificable:** Flujo completo SOS + moderación justa auditado de punta a punta.

---

### FASE 3 — Monetización Comercial SaaS y Pagos de Transporte (QR / NFC)
- **Objetivo de negocio:** Automatizar la facturación recurrente B2B/B2G y habilitar ingresos transaccionales sin fricción ni riesgo PCI.
- **Funcionalidades:**
  - **Monetización Comercial (Control del Propietario):** Administración global de planes, suscripciones recurrentes, licencias municipales, cobro por unidad registrada/monitoreada, límites de flota/usuarios por plan, periodos de prueba configurables, activación de módulos premium, promociones comerciales locales no intrusivas, facturación/comprobantes y panel de métricas de ingresos (MRR, churn, unidades facturables).
  - **Pagos de Transporte:** Billetera ciudadana con recargas mediante proveedor certificado (cero almacenamiento de tarjetas/CVV), pago a bordo con **QR dinámico firmado Ed25519** e interfaz abstracta para **NFC**, validación offline limitada con topes antifraude, libro mayor contable de doble partida en centavos enteros, prevención de cobros duplicados, conciliación diaria y reembolsos auditados. Información básica de rutas/ETA permanece 100% libre para el pasajero.
- **Criterios de aceptación:** Doble escaneo del mismo QR o reintento de red con igual `idempotencyKey` produce exactamente 1 cargo; cuadre contable exacto al centavo (`suma débitos === suma créditos`); límites de plan bloquean altas excedentes con flujo claro de ampliación.
- **Pruebas y evaluación de seguridad:** Pruebas de concurrencia/carrera en cobros, expiración y falsificación de firmas QR Ed25519, validación de firmas de webhooks de pasarela y revisión PCI-DSS SAQ-A.
- **Resultado verificable:** Motor de suscripciones, licencias y boletaje QR conciliado funcionando con trazabilidad contable completa.

---

### FASE 4 — Gobierno Municipal e Inteligencia de Movilidad Urbana
- **Objetivo de negocio:** Consolidar ventas institucionales de alto valor (licencias municipales y organismos de movilidad) con herramientas de planeación pública listas para informes oficiales.
- **Funcionalidades:**
  - Análisis de cobertura territorial e identificación automática de **zonas y colonias desatendidas** (distancia a paradas y frecuencia efectiva).
  - Estadísticas institucionales de frecuencia, tiempos de espera estimados, cumplimiento por corredor, mapas de calor espacio-temporales e historial comparativo mensual/anual.
  - Generador de informes ejecutivos exportables (PDF/CSV/GeoJSON/GTFS) y **Asistente de Consultas para Funcionarios** que responde preguntas operativas citando tablas reales, ventana de observación, limitaciones metodológicas y nivel de confianza (sin inferir delitos ni conteo de pasajeros solo desde GPS).
- **Criterios de aceptación:** Toda métrica o recomendación muestra fuente de datos, tamaño de muestra y nivel de confianza; exportación mensual verificada contra registros base; separación de privacidad municipal intacta.
- **Pruebas y evaluación de seguridad:** Verificación de agregación/k-anonimato en mapas de calor y reportes institucionales.
- **Resultado verificable:** Suite municipal de planeación y reportes lista para licitación o adjudicación municipal.

---

### FASE 5 — Escalamiento Multi-Municipio, Alta Disponibilidad e Integraciones Avanzadas
- **Objetivo de negocio:** Escalar la operación comercial a decenas de municipios y miles de unidades concurrentes con costos operativos controlados.
- **Funcionalidades:**
  - Despliegue sobre **PostgreSQL 17 + PostGIS 3.5 particionado + Redis 7.4** con réplicas de lectura, respaldos cifrados automatizados y simulacros verificados de restauración.
  - Onboarding autoservicio/asistido de nuevos municipios (importador GTFS/GeoJSON y recorte automático de cartografía `.pmtiles`).
  - APIs externas autenticadas con cuotas por licencia para sistemas municipales autorizados, hardware AVL/botones físicos y modelos predictivos calibrados de demanda/optimización de recorridos.
- **Criterios de aceptación:** Pruebas de carga sostenida con miles de unidades y decenas de miles de lectores concurrentes cumpliendo latencia p95 `< 150 ms` y recuperación ante fallo verificada.

---

## 4. Dependencias Críticas y Costos Operativos Previsibles

### Dependencias Externas y Legales
1. **Cartografía base libre de cobro por vista:** OpenStreetMap + MapLibre GL + archivos vectoriales `PMTiles` en Object Storage sin costo de salida (evita dependencia financiera de APIs propietarias de mapas).
2. **Pasarela de pagos certificada en México (a partir de Fase 3):** Cuenta comercial en procesador PCI-DSS Nivel 1 (ej. Stripe México / Conekta / Openpay) para tarjetas, SPEI y suscripciones; comisiones transaccionales estándar de mercado pagadas solo cuando ingresa dinero real.
3. **Mensajería SMS/WhatsApp para verificación telefónica Trust & Safety (Fase 2+):** Proveedor transaccional bajo demanda con límites estrictos por IP/dispositivo para controlar gasto por intento de verificación.
4. **Cuentas oficiales de distribución móvil (cuando se publique en tiendas):** Google Play Console (USD \$25 pago único + trámite gratuito D-U-N-S) y Apple Developer Program (USD \$99/año).

### Costos Operativos Mensuales Previsibles por Escala (Infraestructura Tecnológica)
- **Desarrollo local y validación (Actual):** **USD \$0 / mes** (ejecución local sobre Node.js 26 + `node:sqlite` WAL + MapLibre/OSM).
- **Arranque Comercial / Primeros Concesionarios y 1 Municipio Piloto (50 – 300 unidades):** **USD \$25 – \$90 / mes** (VPS Linux con respaldos cifrados + Object Storage para mapas vectoriales + dominio `.mx`/TLS gratuito Let's Encrypt).
- **Crecimiento Multi-Empresa / Varios Municipios (500 – 2,500 unidades):** **USD \$160 – \$420 / mes** (PostgreSQL/PostGIS administrado con respaldos automáticos, Redis HA, WAF y monitoreo).
- **Operación Institucional de Gran Escala con Residencia en México (5,000+ unidades, SLA 99.9%):** **USD \$450 – \$950+ / mes** (Región Querétaro `mx-central-1` / `mexicocentral` Multi-AZ, particionamiento frío en Object Storage y observabilidad completa).
