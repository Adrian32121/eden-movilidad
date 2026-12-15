# CONTRATACIÓN PÚBLICA, ESTRATEGIA COMERCIAL B2G/B2B2G Y ESTRUCTURA DE COSTOS REALES (EDEN MOVILIDAD — ESTADO DE MÉXICO)

---

## Resumen Ejecutivo

La entrada comercial de **Eden Movilidad** en el Estado de México enfrenta una paradoja estratégica que define su ruta óptima al mercado: por un lado, existe una **necesidad regulatoria urgente y masiva** derivada de la nueva **Ley de Movilidad y Seguridad Vial del Estado de México y sus Municipios (mayo 2024)** y del **Plan Colibrí** de la SEMOV (que regula un universo estimado de ~600,000 unidades de transporte público, con más de 400,000 en rezago o transición hacia corredores integrados obligados a reportar GPS y telemetría); por otro lado, la venta directa estatal pura (B2G) exige superar filtros formales estrictos (**Catálogo de Proveedores en Oficialía Mayor, Dictamen Técnico de TIC de la Agencia Digital del Edomex, pólizas de fianza del 10% y techos presupuestales auditados por el OSFEM**).

La evidencia normativa confirma dos hallazgos clave para ejecutar sin fricción:
1. **Ventana legal para pilotos municipales/estatales rápidos:** Conforme a los **Artículos 44 y 48 fracción XI de la Ley de Contratación Pública del Estado de México y Municipios (LCPEMyM)** y la tabla del **Artículo 62 del Presupuesto de Egresos del Gobierno del Estado de México**, las dependencias y grandes ayuntamientos (con presupuesto anual de adquisiciones > \$26,000,000 MXN) pueden contratar **por Adjudicación Directa hasta \$500,000 MXN (sin IVA)** y **por Invitación Restringida (mínimo 3 proveedores) hasta \$1,500,000 MXN (sin IVA)**, reservándose la **Licitación Pública** obligatoria a contratos mayores a \$1,500,000 MXN (sin IVA).
2. **Viabilidad financiera con stack Open-Source y estrategia "Caballo de Troya" (B2B2G):** Combinar `ASP.NET Core + PostgreSQL/PostGIS + Redis` sobre Linux con cartografía autoalojada (`MapLibre + OpenStreetMap + Protomaps PMTiles en Cloudflare R2` con \$0 de egress) permite arrancar un MVP operativo por **< USD \$30/mes** de infraestructura (más cuentas móviles de **USD \$25** pago único en Google Play y **USD \$99/año** en Apple), vender primero SaaS de cumplimiento normativo a **empresas concesionarias/rutas y transporte universitario (B2B2G)** sin burocracia licitatoria, y escalar en producción gubernamental sobre centros de datos con residencia física en México (**AWS `mx-central-1` o Azure `mexicocentral` en Querétaro**).

---

## 1. Contratación Pública y Requisitos para Proveedores en el Estado de México

### 1.1 Marco Legal Aplicable a Software, Plataformas SaaS y Servicios TIC

Toda adquisición, arrendamiento o contratación de servicios tecnológicos con dependencias del Poder Ejecutivo Estatal, organismos auxiliares (como SITRAMYTEM), tribunales administrativos y los 125 Ayuntamientos del Estado de México se rige por tres ordenamientos centrales:

1. **Ley de Contratación Pública del Estado de México y Municipios (LCPEMyM)** (publicada en el Periódico Oficial *"Gaceta del Gobierno"* el 3 de mayo de 2013 y reformas vigentes) [1] y su **Reglamento** (publicado el 29 de octubre de 2013 y reformas vigentes) [2].
   - **Encuadre jurídico de Eden Movilidad:** La LCPEMyM regula tanto la adquisición/arrendamiento de bienes muebles e intangibles como la **contratación de servicios de cualquier naturaleza** (Art. 1 y Art. 15). Una plataforma tecnológica puede contratarse bajo dos esquemas presupuestales radicalmente distintos:
     - **Esquema recomendado — Prestación de Servicios Integrales / Suscripción SaaS (Capítulo 3000 — Servicios Generales):** Se contrata el servicio de monitoreo, procesamiento de telemetría y acceso mediante licencias temporales de uso sobre plataforma preexistente. No transfiere la titularidad del código fuente al Estado.
     - **Esquema de Desarrollo a la Medida o Licencia Perpetua (Capítulo 5000 / Servicios de desarrollo):** Implica entregables de código fuente o activos intangibles inventariables, con alto riesgo de cesión patrimonial bajo la figura de *obra por encargo*.
2. **Filtro Técnico Obligatorio Previo — Dictamen Técnico de TIC (Agencia Digital del Estado de México):**
   - Bajo la **Ley de Gobierno Digital del Estado de México y Municipios** [3] y la reestructura orgánica de la administración estatal actual, la **Agencia Digital del Estado de México** (adscrita a la Oficina de la Gubernatura, instancia que absorbió las facultades técnicas de la antigua *Dirección General del Sistema Estatal de Informática — SEI*) debe emitir un **Dictamen Técnico favorable** previo a cualquier compra, arrendamiento o contratación estatal de software, licencias, desarrollo de sistemas, nube o telecomunicaciones. Este dictamen valida interoperabilidad, no duplicidad presupuestal, estándares abiertos y seguridad de la información.

---

### 1.2 Portal COMPRAMEX y Registro en el Catálogo de Proveedores y Prestadores de Servicios

* **Plataforma oficial:** **COMPRAMEX** (`https://compramex.edomex.gob.mx`) [4] es el Sistema Electrónico de Contratación Pública del Estado de México, donde se publican convocatorias estatales, bases, juntas de aclaraciones, actas de apertura y fallos.
* **Autoridad administradora del Padrón/Catálogo:** Conforme a los **Artículos 26 y 27 de la LCPEMyM** [1], la **Dirección General de Recursos Materiales (DGRM)**, adscrita a la **Oficialía Mayor del Gobierno del Estado de México**, integra y actualiza el **Catálogo de Proveedores y Prestadores de Servicios** para dependencias estatales.
  - *Nota municipal crítica:* Cada Ayuntamiento administra de forma autónoma su propio **Padrón Municipal de Proveedores** a través de su Dirección de Administración o Tesorería (p. ej., Toluca, Naucalpan, Tlalnepantla, Ecatepec), solicitando prácticamente el mismo expediente base estatal.
  - *Derechos estatales de registro:* La expedición o renovación anual de la **Cédula de Proveedor / Prestador de Servicios** ante el Gobierno del Estado de México conlleva un pago de derechos fiscales (~**\$861.00 MXN** inscripción/renovación anual; ~**\$431.00 MXN** modificación/reposición, sujeto a actualización anual en el Código Financiero del Estado de México y Municipios).

#### Checklist Documental Verificado (Personas Morales y Personas Físicas Mexicanas)

| Categoría | Requisitos para Persona Moral (Recomendado: S.A. de C.V. o S.A.P.I. de C.V.) | Requisitos para Persona Física con Actividad Empresarial | Observaciones Críticas de Descalificación |
| :--- | :--- | :--- | :--- |
| **1. Personalidad Jurídica y Objeto Social** | • **Acta Constitutiva** y todas sus modificaciones protocolizadas ante Fedatario Público e inscritas en el **Registro Público de Comercio (RPC)**.<br>• **Poder Notarial** del representante legal para actos de administración / suscripción de contratos.<br>• Identificación oficial vigente (INE o Pasaporte) del apoderado. | • Acta de nacimiento certificada.<br>• **CURP** actualizada.<br>• Identificación oficial vigente con fotografía (INE o Pasaporte). | **Regla de oro:** El **objeto social** del acta constitutiva (y la actividad económica en el SAT) **debe mencionar explícitamente** desarrollo/edición/licenciamiento de software, plataformas tecnológicas, sistemas de geolocalización/telemetría, procesamiento de datos y consultoría TIC. Si el giro no coincide, se desecha la propuesta técnica. |
| **2. Situación Fiscal (SAT)** | • Cédula de Identificación Fiscal (**RFC**).<br>• **Constancia de Situación Fiscal** emitida por el SAT con antigüedad menor a 30 días, con estatus *Activo* y domicilio *Localizado*. | • RFC y **Constancia de Situación Fiscal** (< 30 días) en Régimen de Actividades Empresariales y Profesionales (evitar RESICO si se proyectan ingresos altos o socios en otras morales). | El domicilio fiscal debe coincidir exactamente con el comprobante de domicilio (recibo CFE/agua/teléfono o predial < 3 meses y contrato de arrendamiento en su caso). |
| **3. Triple Opinión de Cumplimiento (Art. 32-D CFF)** | 1. **SAT (32-D):** Opinión del Cumplimiento de Obligaciones Fiscales en sentido **Positivo** [5].<br>2. **IMSS (32-D):** Opinión de Cumplimiento en materia de Seguridad Social **Positiva** (vía Buzón IMSS con `e.firma`) [6].<br>3. **INFONAVIT:** Constancia de Situación Fiscal **Sin Adeudos** (vía Portal Empresarial INFONAVIT) [7]. | Iguales tres documentos. *(Si no cuenta con trabajadores subordinados, debe presentar constancia de no registro patronal emitida por IMSS/INFONAVIT y carta bajo protesta explicando la operación personal o esquema legal aplicable según bases).* | • En el SAT, el estatus *"Inscrito sin obligaciones"* se califica como **negativo** en licitaciones.<br>• No aparecer en listados del **Art. 69-B del CFF** (EFOS).<br>• La opinión **32-D del IMSS tiene vigencia estricta del día de su emisión** para actos licitatorios. |
| **4. Solvencia Financiera** | • **Declaración Fiscal Anual** del ejercicio inmediato anterior (con acuse SAT) y última declaración provisional.<br>• **Estados Financieros** recientes (Balance General y Estado de Resultados con antigüedad máxima de 2–3 meses) firmados por representante legal y **Contador Público titulado** (adjuntando copia de Cédula Profesional). *(Empresas de nueva creación: balance de apertura / estados de cuenta).* | • Declaración Anual del ejercicio anterior, últimas declaraciones mensuales y Estados Financieros firmados por Contador Público con Cédula Profesional. | Las bases de Licitación Pública e Invitación Restringida suelen exigir acreditar un **Capital Contable mínimo** (frecuentemente entre el 10% y el 20% del monto estimado de la contratación). |
| **5. Integridad y No Inhabilitación** | • Carta bajo protesta de decir verdad de **no encontrarse en los supuestos del Artículo 74 de la LCPEMyM** [1] (conflicto de interés con servidores públicos, inhabilitación, mora/rescisión previa).<br>• Validación de no registro en el padrón de empresas sancionadas/objetadas de la **Secretaría de la Contraloría del Edomex (SECOGEM)** [8] y, cuando aplique o concurran fondos federales, **Constancia de No Inhabilitación Federal** (SABG / ex-SFP, derechos ~\$240 MXN) [9]. | Mismos escritos bajo protesta (Art. 74 LCPEMyM) y constancia de no inhabilitación estatal/federal. | Si algún socio o administrador desempeña un empleo, cargo o comisión en el servicio público estatal o municipal involucrado, existe impedimento legal absoluto (Art. 74 fracc. I LCPEMyM). |
| **6. Formatos Oficiales y Preferencia Local** | • Solicitud/Cédula oficial DGRM, currículum empresarial, catálogo de servicios, **Carta Compromiso de verificación y actualización de documentos**.<br>• Opcional: **Certificado de Empresa Mexiquense** (SEDECO Edomex). | Mismos formatos aplicables. | Contar con domicilio fiscal en el Estado de México y **Certificado de Empresa Mexiquense** otorga criterio legal de preferencia/desempate en igualdad de condiciones frente a proveedores foráneos. |

---

### 1.3 Modalidades de Adjudicación conforme a la LCPEMyM y Techos del Presupuesto de Egresos

La **LCPEMyM** establece una jerarquía estricta donde la regla general es la concurrencia abierta y las excepciones deben fundarse y motivarse ante el Comité de Adquisiciones y Servicios:

1. **Licitación Pública (Regla General — Artículos 28 al 42 LCPEMyM) [1]:**
   - Convocatoria pública abierta en COMPRAMEX y medios oficiales. Conforme al **Artículo 28**, puede ser **Presencial, Electrónica o Mixta**.
   - **Etapas:** Publicación de convocatoria $\rightarrow$ Venta de Bases (pago de derechos vía formato de la Secretaría de Finanzas) $\rightarrow$ Junta de Aclaraciones $\rightarrow$ Acto de Presentación y Apertura de Propuestas (Técnica y Económica) $\rightarrow$ Evaluación binaria o de puntos/porcentajes por el Comité $\rightarrow$ Dictamen y Fallo $\rightarrow$ Firma de contrato (dentro de los 10 días hábiles siguientes).
2. **Invitación Restringida (Excepción Intermedia — Artículos 43 al 47 LCPEMyM) [1]:**
   - Procedimiento cerrado donde se invita directamente a **cuando menos tres proveedores** registrados preferentemente en el Catálogo (Art. 43 y 46).
   - Conforme al **Artículo 44**, procede únicamente cuando: **(I)** se hubiere declarado desierta una licitación pública, o **(II)** el importe de la operación no exceda de los montos establecidos por el **Presupuesto de Egresos del Gobierno del Estado de México** del ejercicio correspondiente.
3. **Adjudicación Directa (Excepción — Artículos 43 y 48 LCPEMyM) [1]:**
   - Asignación directa sin concurso abierto, autorizada bajo responsabilidad del área requirente o del Comité de Adquisiciones.
   - Conforme al **Artículo 48**, procede por **causales cualitativas** (fracc. **I**: titularidad exclusiva de patentes, derechos de autor u otros derechos exclusivos; fracc. **III**: caso fortuito o fuerza mayor; fracc. **IV**: invitación restringida declarada desierta; fracc. **V**: seguridad del Estado/municipios o protección civil; fracc. **VI**: consultoría, asesoría, estudios o investigaciones especializadas; fracc. **X**: investigación científica o tecnológica) o por **causal cuantitativa de monto menor (Artículo 48, fracción XI)**: cuando el importe de la operación no rebase los montos máximos fijados en el Presupuesto de Egresos.

#### Tabla Verificada de Montos Máximos de Excepción (Presupuesto de Egresos del Gobierno del Estado de México — Art. 62)

Conforme a la remisión expresa de los **Artículos 44 fracción II y 48 fracción XI de la LCPEMyM**, el **Artículo 62** (*"De las disposiciones en materia de adquisición de bienes y servicios"*) del **Presupuesto de Egresos del Gobierno del Estado de México** (publicado anualmente en la Gaceta del Gobierno para los ejercicios recientes 2025/2026) [3][10] escala los techos máximos por operación en función del presupuesto anual autorizado de adquisiciones, arrendamientos y servicios de cada dependencia, entidad o ayuntamiento (**cifras en miles de pesos, sin incluir IVA**):

| Rango de Presupuesto Anual Autorizado de Adquisiciones, Arrendamientos y Servicios del Ente Público (Miles de MXN, sin IVA) | Monto Máximo por Operación en **Adjudicación Directa** (Miles de MXN, sin IVA) | Monto Máximo por Operación en **Invitación Restringida** (Miles de MXN, sin IVA) | Umbral Obligatorio de **Licitación Pública** (sin IVA) |
| :--- | :---: | :---: | :---: |
| **Mayor de \$0.0 hasta \$6,500.0** (hasta \$6.5M MXN) | **\$150.0** (\$150,000 MXN) | **\$400.0** (\$400,000 MXN) | > \$400,000 MXN |
| **Mayor de \$6,500.0 hasta \$13,000.0** (\$6.5M a \$13.0M MXN) | **\$175.0** (\$175,000 MXN) | **\$600.0** (\$600,000 MXN) | > \$600,000 MXN |
| **Mayor de \$13,000.0 hasta \$19,500.0** (\$13.0M a \$19.5M MXN) | **\$200.0** (\$200,000 MXN) | **\$800.0** (\$800,000 MXN) | > \$800,000 MXN |
| **Mayor de \$19,500.0 hasta \$26,000.0** (\$19.5M a \$26.0M MXN) | **\$250.0** (\$250,000 MXN) | **\$1,000.0** (\$1,000,000 MXN) | > \$1,000,000 MXN |
| **Mayor de \$26,000.0 en adelante** (> \$26.0M MXN — *Secretarías estatales y grandes Ayuntamientos*) | **\$500.0** (**\$500,000 MXN**) | **\$1,500.0** (**\$1,500,000 MXN**) | **> \$1,500,000 MXN** |

> **Implicación comercial directa y regla antifraccionamiento (OSFEM):**
> - **Prohibición de fraccionar:** Tanto la LCPEMyM como el Artículo 62 del Presupuesto de Egresos prohíben dividir artificialmente un mismo proyecto anual en varios pedidos menores para evadir la Licitación Pública; el **Órgano Superior de Fiscalización del Estado de México (OSFEM)** [10] audita trimestralmente esta regla.
> - **Diseño inteligente del Piloto B2G:** Un **Piloto Anual o Semestral acotado** (p. ej., monitoreo de transporte universitario municipal o de 1 corredor local) paquetizado en **\$420,000 a \$490,000 MXN + IVA** entra de forma **100% legal en Adjudicación Directa** en cualquier Secretaría estatal o municipio grande (rango > \$26M MXN), reduciendo el ciclo de contratación de 6–9 meses a **4–8 semanas**. Un despliegue intermedio de **\$500,001 a \$1,500,000 MXN + IVA** puede cerrarse vía **Invitación Restringida**.

---

### 1.4 Requisitos Técnicos, Normativos y Contractuales Adicionales en Venta B2G

1. **Protección de Datos Personales y Cómputo en la Nube (`LPDPPSOEMyM` / INFOEM):**
   - Aplicable la **Ley de Protección de Datos Personales en Posesión de Sujetos Obligados del Estado de México y Municipios** [3][11], supervisada por el **INFOEM** (`https://www.infoem.org.mx`).
   - **Rol jurídico (Art. 4 fracc. XIX):** La dependencia o municipio es el **Responsable** del tratamiento; **Eden Movilidad funge como Encargado**, tratando datos (identidad/licencia de operadores, geocercas, reportes ciudadanos o botones de alerta) exclusivamente a nombre y por cuenta del ente público.
   - **Regulación específica de SaaS / Nube (Art. 4 fracc. VIII y Artículo 60):** El **Artículo 60** autoriza expresamente a los entes públicos del Edomex a contratar aplicaciones e infraestructura en **cómputo en la nube**, siempre que el proveedor garantice contractualmente: (a) políticas de seguridad administrativas, físicas y técnicas equivalentes a la Ley; (b) delimitación estricta de finalidades y prohibición absoluta de comercializar o perfilar datos para terceros; (c) cifrado en tránsito (`TLS 1.3`) y en reposo (`AES-256`), control de accesos basado en roles (RBAC) y bitácoras de auditoría; y (d) mecanismos de portabilidad, entrega íntegra y borrado seguro certificado al concluir el contrato.
2. **Soberanía, Residencia y Respaldo de Datos:**
   - En dictámenes técnicos de la **Agencia Digital del Estado de México** y proyectos con enlace a seguridad pública (**C5 / SSEM**), se exige o privilegia que las bases de datos productivas y sus respaldos residan en **centros de datos ubicados físicamente en territorio mexicano (bajo jurisdicción nacional)**, además de contar con respaldos diarios automatizados, retención histórica configurable y exportación en estándares abiertos (**GTFS**, **GTFS-Realtime**, GeoJSON/CSV) para evitar dependencia tecnológica (*vendor lock-in*). Hoy esto se cumple nativamente desplegando en las regiones de Querétaro de **AWS (`mx-central-1`)** o **Microsoft Azure (`mexicocentral`)**.
3. **Propiedad Intelectual vs. Licenciamiento SaaS (Blindaje ante el Art. 83 de la LFDA):**
   - Conforme al **Artículo 83 de la Ley Federal del Derecho de Autor (LFDA)**, en México toda obra o programa de cómputo realizado *"por encargo"* remunerado transfiere los derechos patrimoniales al comitente (el Gobierno), salvo pacto expreso en contrario.
   - **Acción obligatoria antes de vender a Gobierno:**
     1. Registrar el código base de **Eden Movilidad** como obra de programa de cómputo ante **INDAUTOR** (`https://www.indautor.gob.mx`, derechos oficiales: **\$367.00 MXN**) [12] y la marca ante el **IMPI** (`https://www.gob.mx/impi`, **\$2,813.77 MXN** IVA incluido en línea por clase) [13] **con fecha anterior** a cualquier procedimiento público.
     2. Redactar todo anexo técnico y contrato bajo el concepto de **"Suscripción / Licenciamiento temporal no exclusivo de plataforma tecnológica preexistente (SaaS)"**, estipulando que: (i) **Eden Movilidad conserva el 100% de la propiedad intelectual e industrial del software base y sus actualizaciones**, y (ii) **el Ente Público conserva el 100% de la propiedad sobre la base de datos operativa y trazas generadas**.
4. **Niveles de Servicio (SLA) y Penas Convencionales:**
   - Los anexos técnicos gubernamentales exigen SLAs mensuales de disponibilidad de **99.5% a 99.9%**, ventanas de mantenimiento programado nocturnas, mesa de soporte en español con tiempos de respuesta escalonados (Severidad 1 / Caída total: respuesta $\le 1\text{ h}$, mitigación $\le 4\text{ h}$) y **penas convencionales** por atraso en puesta en marcha o incumplimiento de SLA (típicamente del 0.5% al 1% diario sobre la parte incumplida, topadas legalmente al monto de la garantía de cumplimiento —10%— conforme a la LCPEMyM y su Reglamento).
5. **Régimen de Pólizas de Fianza (Artículo 76 LCPEMyM y Reglamento) [1][2]:**
   - Deben expedirse por institución afianzadora autorizada por la **CNSF** [14] a favor del Gobierno del Estado de México (Secretaría de Finanzas) o de la Tesorería Municipal/Organismo Auxiliar contratante:
     - **Garantía de Anticipo (si aplica):** Por el **100%** del anticipo otorgado (recomendación comercial en SaaS: **no solicitar anticipo** y cobrar por entregable inicial + mensualidades devengadas para ahorrarse esta fianza).
     - **Garantía de Cumplimiento del Contrato:** Por el **10% del monto total del contrato (sin IVA)**, entregada dentro de los **10 días hábiles** posteriores a la firma del contrato.
     - **Garantía contra Defectos o Vicios Ocultos:** Por el **10% del monto total ejercido (sin IVA)**, con vigencia mínima de **1 año** contado a partir de la recepción formal a entera satisfacción (puede solicitarse su exención fundada en ciertos servicios puros bajo el Reglamento, pero debe presupuestarse por defecto).

---

## 2. Mapa de Clientes Institucionales y Oportunidades Comerciales Reales (B2G, B2B y B2B2G)

### 2.1 Nivel Estatal (B2G Estratégico — Ciclo de Venta: 6 a 18 meses)

| Institución Estatal | Marco / Programas Activos Verificados | Dolor Operativo Actual y Oportunidad para Eden Movilidad |
| :--- | :--- | :--- |
| **Secretaría de Movilidad (SEMOV Edomex)**<br>`smovilidad.edomex.gob.mx`<br>`movimex.gob.mx` [15][16] | • **Ley de Movilidad y Seguridad Vial del Estado de México y sus Municipios** (publicada en mayo de 2024) [3].<br>• **Plan Colibrí** (10 ejes, 100 compromisos) y red integrada **MOVIMEX**.<br>• Universo oficial estimado: **~600,000 unidades** de transporte público (~168,000 con concesión regularizada histórica y >400,000 en proceso de regularización/ordenamiento). | • La Ley 2024 obliga a integrar el **Registro Estatal de Movilidad, Seguridad Vial y Transporte** y fiscalizar frecuencias, derroteros y límites de velocidad mediante GPS/telemetría.<br>• SEMOV ya impulsa el estándar abierto **GTFS** (p. ej., >600 rutas mapeadas en el Valle de Toluca y Jilotepec con apoyo de GIZ/UAEMéx), pero carece de una capa universal y económica de **GTFS-Realtime (telemetría en vivo)** en el transporte concesionado de mediana y baja capacidad. |
| **SITRAMYTEM**<br>*(Sistema de Transporte Masivo y Teleférico del Edomex)*<br>`sitramytem.edomex.gob.mx` [17] | • Operación y expansión de **Mexibús** (Líneas I–IV existentes y proyectos del Plan Colibrí: Línea V Lechería–El Rosario, Línea VI Valle de Toluca Lerma–Zinacantepec, Línea VII Vicente Villada–Panteón de los Rosales), **Mexicable** (Ecatepec, Tlalnepantla, Naucalpan) y articulación con Trolebús Chalco–Santa Martha. | • Mientras los corredores troncales BRT/Teleférico cuentan con sistemas cerrados de peaje y control, las **decenas de rutas alimentadoras concesionadas** que nutren las estaciones de Mexibús y Mexicable operan a ciegas, sin sincronización de despacho, sin predicción de arribo (ETA) para el usuario ni tableros de intermodalidad. |
| **C5 Edomex / Secretaría de Seguridad (SSEM)**<br>`sseguridad.edomex.gob.mx` [18] | • Centros **C5** (Toluca y Ecatepec), programa **Código C5** y acuerdos/Normas Técnicas publicados en *Gaceta del Gobierno* (desde el hito del 20 de marzo de 2018 y revisiones subsecuentes) para enlazar GPS, videovigilancia y botones de pánico del transporte público. | • **Falla histórica documentada:** Gran parte de los "kits de seguridad" físicos impuestos en 2018 dejaron de transmitir al C5 porque los MDVR de video y sus planes celulares de alto consumo resultaron incosteables para los operadores.<br>• **Oportunidad:** Proveer a concesionarios y municipios una **pasarela ligera de telemetría GPS + botón de alerta silencioso vía API/Webhook compatible con protocolos C5**, con consumo mínimo de datos móviles y resiliencia offline. |

---

### 2.2 Nivel Municipal (B2G Ágil / Pilotos — Ciclo de Venta: 2 a 6 meses)

Con la **Ley de Movilidad y Seguridad Vial del Edomex (2024)**, los Ayuntamientos adquirieron obligaciones explícitas en seguridad vial, planeación local, auditorías de siniestralidad, movilidad escolar/comunitaria y coordinación de paraderos. Aunque las concesiones de rutas intermunicipales son facultad estatal (SEMOV), los **grandes municipios** tienen presupuesto propio (> \$26M MXN en capítulo de adquisiciones, lo que habilita **Adjudicación Directa hasta \$500,000 MXN sin IVA**) para tres líneas de compra inmediata:

1. **Transporte Municipal Gratuito / Escolar / Universitario / Comunitario ("Transporte Rosa" o rutas estudiantiles):** Operado o subsidiado directamente por el Ayuntamiento (unidades propias o arrendadas) donde el Alcalde necesita una **app ciudadana con marca institucional del municipio** para que estudiantes y familias vean el autobús en vivo con seguridad.
2. **Observatorio Municipal de Movilidad y Seguridad Vial:** Tablero geoespacial (`PostGIS + MapLibre`) para mapear siniestralidad vial, puntos conflictivos, velocidades medias por corredor, aforos y tiempos de traslado para justificar obra pública vial.
3. **Telemetría de Flota Propia del Ayuntamiento:** Patrullas/tránsito local, ambulancias de Protección Civil, camiones recolectores de residuos sólidos y pipas de agua (ODAPAS/OPDM), donde el ahorro en robo/desvío de diésel paga el SaaS en menos de 60 días.

#### Municipios Prioritarios del Estado de México para Prospección B2G

| Zona Metropolitana | Municipios Objetivo (Portales Oficiales) | Ángulo Comercial Específico |
| :--- | :--- | :--- |
| **Valle de Toluca (ZMVT)** | • **Toluca** (`toluca.gob.mx`) [19]<br>• **Metepec** (`metepec.gob.mx`) [20] | Sede de los poderes estatales (vitrina directa frente a SEMOV y Agencia Digital), alta densidad estudiantil articulada con el sistema universitario **Potrobús (UAEMéx)** (`uaemex.mx`, que ya opera rutas estructuradas y pilotos eléctricos en el Valle de Toluca) [21], urgencia de ordenamiento vial urbano y observatorios de seguridad vial. |
| **Valle de México — Poniente / Norte (Corredor Industrial-Corporativo)** | • **Naucalpan de Juárez** (`naucalpan.gob.mx`) [22]<br>• **Tlalnepantla de Baz** (`tlalnepantla.gob.mx`) [23]<br>• **Cuautitlán Izcalli** (`cuautitlanizcalli.gob.mx`) [24]<br>• **Atizapán de Zaragoza** (`atizapan.gob.mx`) [25] | Municipios con alta recaudación propia (presupuestos robustos para contrataciones TIC ágiles), fuerte presión vecinal por seguridad en corredores estudiantiles/corporativos, conexión con Mexicable Naucalpan/Tlalnepantla, Tren Suburbano y futura Línea V de Mexibús (Lechería–El Rosario). |
| **Valle de México — Oriente (Alta Densidad Masiva)** | • **Ecatepec de Morelos** (`ecatepec.gob.mx`) [26]<br>• **Nezahualcóyotl** (`neza.gob.mx`) [27] | Mayor volumen demográfico del estado; alta demanda de programas sociales de transporte universitario seguro, transporte con perspectiva de género, alimentación a Mexibús/Mexicable y monitoreo de flotas de servicios urbanos (pipas y recolección). |

---

### 2.3 Nivel Concesionarios y Empresas Transportistas (B2B2G — Estrategia "Caballo de Troya")

* **El dolor real del concesionario mexiquense:** La SEMOV (bajo la Ley de Movilidad 2024 y el Plan Colibrí) exige migrar del esquema pulverizado *"hombre-camión"* hacia **empresas transportistas agrupadoras y corredores de mediana capacidad**, condicionando prórrogas, regularizaciones, ajustes tarifarios y bonos de chatarrización a contar con **monitoreo GPS, control de frecuencias y reporte operativo**. Sin embargo:
  1. Más del 90% de las rutas y empresas agrupadoras carecen de equipo de ingeniería o plataforma moderna propia.
  2. Tienen aversión financiera comprobada a los proveedores tradicionales que les exigen comprar hardware propietario cerrado de \$15,000–\$35,000 MXN por autobús más rentas caras de datos de video.
* **Ejecución en 3 Fases del "Caballo de Troya" B2B2G:**
  1. **Fase 1 — Entrada B2B sin licitación (Semanas 1–8):** Vender directamente a **empresas concesionarias, rutas organizadas, transporte de personal industrial (Toluca/Lerma, Cuautitlán/Tlalnepantla) o transporte escolar/universitario** una suscripción SaaS mensual accesible por unidad (operando desde teléfonos Android de bajo costo a bordo o ingiriendo la trama TCP/UDP de trackers GPS económicos ya instalados como Teltonika/Concox GT06). **Cero COMPRAMEX, cero fianzas, flujo de caja en semanas.**
  2. **Fase 2 — "Compliance-as-a-Service" ante SEMOV (Meses 2–6):** Entregar al concesionario un módulo automático de **Reportes de Cumplimiento Normativo SEMOV** (cumplimiento de derrotero, tabla de frecuencias, excesos de velocidad, unidades activas y exportación automática en estándar **GTFS / GTFS-Realtime**). Cuando el concesionario presenta los reportes y dashboards de **Eden Movilidad** en las mesas técnicas de SEMOV, los funcionarios estatales conocen la plataforma operando con datos reales sin que Eden haya tenido que pasar aún por una licitación.
  3. **Fase 3 — Captura B2G Municipal y Estatal (Meses 6–18):** Con cientos de unidades reales ya georreferenciadas en el Edomex y facturas B2B comprobables (que acreditan *experiencia técnica y capacidad operativa* en bases licitatorias), cerrar primero **1–2 Adjudicaciones Directas municipales (< \$500,000 MXN sin IVA)** y posteriormente competir con ventaja decisiva en **Invitaciones Restringidas (< \$1.5M MXN)** o **Licitaciones Públicas (> \$1.5M MXN)** ante SEMOV o SITRAMYTEM para el concentrador estatal.

---

## 3. Estructura de Costos Potenciales Reales del Proyecto (Inicial / Piloto / Producción)

> **Criterio metodológico:** Todos los precios provienen de tarifas públicas verificadas de proveedores oficiales (2025/2026). Las partidas tecnológicas globales se expresan en **USD** y las partidas legales, fiscales y licitatorias en México en **MXN**.

### 3.1 Desglose Detallado por Componente Tecnológico y Legal

#### A. Infraestructura Cloud / VPS Linux Open-Source (`ASP.NET Core + PostgreSQL/PostGIS + Redis`)
* **Software de base ($0 licencias):** Linux (Ubuntu/Debian), `.NET / ASP.NET Core` (MIT), `PostgreSQL + PostGIS` (PostgreSQL License / GPLv2), `Redis` (o `Valkey`, BSD-3). Cero costo de licenciamiento Microsoft Windows Server o SQL Server.
* **Opciones verificadas de cómputo y almacenamiento:**
  1. **VPS Linux No Administrado (Máxima eficiencia para Etapa Inicial / MVP y B2B temprano):**
     - **Hetzner Cloud** (centros de datos en EE. UU. — Virginia/Oregón — y Europa; sin región en México) [28]: Instancia `CX/CPX` con 2 vCPU / 4 GB RAM / 40–80 GB NVMe / 20 TB tráfico desde **~USD \$6.00 – \$8.50/mes**; nodos de 4 vCPU / 8–16 GB RAM entre **USD \$15.00 y \$32.00/mes**.
     - **DigitalOcean** (regiones en EE. UU.) [29]: Droplets Linux básicos desde **USD \$4.00/mes** (512 MB) y **USD \$15.00 – \$24.00/mes** (2–4 GB RAM); *Managed PostgreSQL* desde **USD \$15.15/mes** (1 nodo) o **USD \$30+/mes** (HA), y *Managed Caching (Redis/Valkey)* desde **USD \$15.00/mes**.
  2. **Nube Hiperescalar con Residencia Física de Datos en México (Estándar para Producción B2G Estatal / C5):**
     - **AWS Región México Central (`mx-central-1`, Querétaro — 3 Zonas de Disponibilidad)** [30]: Cómputo EC2 Linux (`t3.small` / `t4g.medium` Graviton) entre **USD \$15 y \$35/mes** por nodo; *Amazon RDS for PostgreSQL* (`db.t4g.micro`/`small` en piloto **USD \$16–\$35/mes**; producción general-purpose Multi-AZ **USD \$150–\$320+/mes**); *Amazon ElastiCache (Redis/Valkey)* desde **USD \$12–\$15/mes** (nodo entrada) hasta **USD \$90+/mes** (producción replicada).
     - **Microsoft Azure Región `mexicocentral` (Querétaro)** [31]: Linux VM burstable (`Standard_B1s`/`B2s`) **USD \$8–\$35/mes** o propósito general (`Standard_D2s_v5`) **~USD \$70–\$90/mes**; *Azure Database for PostgreSQL Flexible Server* desde **USD \$15–\$25/mes** (burstable) hasta **USD \$150–\$300+/mes** (General Purpose HA); *Azure Managed Redis* desde **USD \$15–\$40/mes** (Basic) hasta **USD \$100+/mes** (Standard HA).

#### B. Mapas, Tiles Vectoriales, Ruteo y Geocodificación
* **Arquitectura Recomendada (Autoalojada Open-Source — Costo Fijo Casi Cero):**
  - **Renderizado Web y Móvil:** **MapLibre GL JS** y **MapLibre Native (Android/iOS)** [32] — **USD \$0** (licencia abierta BSD-3, sin telemetría propietaria ni cobro por MAU o carga de mapa).
  - **Cartografía Base:** Datos de **OpenStreetMap** (ODbL, **USD \$0**) compilados en un único archivo vectorial **Protomaps (`PMTiles`)** [33] servido mediante *HTTP Range Requests* desde **Cloudflare R2** [34]:
    - El recorte vectorial completo de México pesa ~3–6 GB (el Estado de México + ZMVM pesa < 1.5 GB).
    - **Tarifa oficial Cloudflare R2** [34]: **Free Tier incluye 10 GB/mes gratis**, 1 millón de operaciones Clase A y **10 millones de lecturas Clase B gratis/mes**, con **USD \$0.00 absoluto por ancho de banda de salida (egress)**. Excedentes: solo **USD \$0.0185/GB-mes** y **USD \$0.36 por millón de lecturas**. Resultado: **USD \$0.00 a \$5.00/mes** incluso con decenas de miles de usuarios consultando mapas en vivo.
  - **Geocodificación y Ruteo:** Autoalojamiento de **OSRM / Valhalla** (ruteo/isócronas/snap-to-road de trazas GPS) y **Photon / Nominatim** sobre extracto OSM del centro de México en contenedor Linux (**USD \$0 en APIs**, solo requiere ~4–8 GB de RAM adicionales en VPS).
* **Comparativa frente a Proveedores Comerciales (Riesgo de escalamiento en monitoreo 24/7):**
  - **Mapbox** [35]: Free tier de 50,000 cargas web/mes, 25,000 usuarios activos mensuales (MAU) en SDK móvil y 100,000 solicitudes de Directions/Geocoding. Excedentes: **USD \$5.00 por cada 1,000 cargas web**, **USD \$2.00/1,000 rutas** y **USD \$11.50–\$12.50/1,000 sesiones** de Search/Autofill.
  - **MapTiler Cloud** [36]: Plan gratuito restringido a evaluación/uso no comercial; uso comercial arranca en **Plan Flex desde USD \$30.00/mes** + excedentes.
  - **Google Maps Platform** [37]: ~10,000 cargas dinámicas gratuitas/mes por SKU (marco equivalente al crédito base de \$200 USD) y niveles comerciales escalonados (*Starter* USD \$100/mes, *Essentials* USD \$275/mes, *Pro* USD \$1,200/mes). **No recomendado** para centros de monitoreo que dejan pantallas abiertas o refrescan mapas continuamente.

#### C. Cuentas de Desarrollador y Distribución Móvil (Android e iOS)
1. **Google Play Console:** **USD \$25.00 (pago único)** [38].
   - *Requisito verificable:* Para cuenta corporativa (*Organización*, indispensable para imagen B2G), Google exige **Número D-U-N-S** gratuito de Dun & Bradstreet (trámite de 5 a 30 días hábiles, por lo que debe solicitarse desde el día 1). Las cuentas individuales personales nuevas enfrentan el requisito obligatorio de prueba cerrada con testers durante 14 días continuos antes de producción.
2. **Apple Developer Program:** **USD \$99.00 / año** [39].
   - Incluye publicación en App Store pública, **TestFlight** (hasta **10,000 testers externos** sin costo adicional para pilotos) y distribución privada B2B/B2G mediante **Apple Business Manager (Custom Apps)** o **Unlisted Apps** (enlaces directos no listados en búsqueda pública para choferes o supervisores de SEMOV/municipios, **USD \$0 adicionales**) [40]. Requiere Número D-U-N-S para inscripción como persona moral.
3. **Advertencia crítica sobre Apple Developer Enterprise Program (USD \$299.00 / año) [41]:**
   - **NO contratar ni presupuestar para clientes.** Apple restringe legal y técnicamente el programa Enterprise a empresas con **100 o más empleados** exclusivamente para distribuir apps internas a **sus propios empleados**. Usar certificados Enterprise para distribuir apps a clientes externos (ayuntamientos o transportistas) viola el contrato de Apple y provoca la revocación remota inmediata de la app. La vía oficial sancionada por Apple para clientes B2G/B2B es **Custom Apps (Apple Business Manager)** o **Unlisted Apps** bajo la membresía estándar de **USD \$99/año** [40].

#### D. Dominios, DNS y Certificados TLS
* **Dominio territorial mexicano (Akky / NIC México)** [42]:
  - `.com.mx`: Registro primer año **\$186 – \$300 MXN** (promoción habitual); renovación anual regular **\$340 – \$450 MXN** (IVA incluido).
  - `.mx`: Registro primer año **\$269 – \$689 MXN**; renovación anual regular **\$689 – \$799 MXN** (IVA incluido).
* **Dominio `.com` opcional:** ~**USD \$10.44 / año** a precio de costo en Cloudflare Registrar.
* **Certificados TLS / HTTPS y WAF básico:** **USD \$0.00 / año** mediante **Let's Encrypt** (renovación automática ACME) [43] y proxy DNS/CDN gratuito de Cloudflare.

#### E. Costos Legales, Propiedad Intelectual y Administrativos de Licitación B2G (MXN)
1. **Blindaje de Propiedad Intelectual (Pago previo único / decenal):**
   - Registro de obra de Programa de Cómputo ante **INDAUTOR** (Art. 184 Ley Federal de Derechos): **\$367.00 MXN** por obra [12].
   - Registro de Marca en línea ante el **IMPI** (*Marca en Línea* con 10% de descuento oficial): **\$2,813.77 MXN** (IVA incluido) por clase de Niza (p. ej., Clase 9 para app móvil y Clase 42 para plataforma SaaS = **\$5,627.54 MXN** por ambas clases, vigencia de 10 años; declaración obligatoria de uso al año 3: \$1,143.38 MXN/clase) [13].
2. **Habilitación como Proveedor Gubernamental en Edomex:**
   - Cédula del **Catálogo de Proveedores y Prestadores de Servicios (DGRM / Oficialía Mayor Edomex)**: ~**\$861.00 MXN/año** (sujeto a tarifa vigente del ejercicio fiscal).
   - **Constancia de No Inhabilitación**: Validación estatal SECOGEM; si las bases requieren constancia federal (SABG/ex-SFP): ~**\$240.00 MXN** [9].
   - **Opiniones 32-D (SAT, IMSS, INFONAVIT)**: Trámite electrónico gratuito (**\$0 MXN**), pero requiere contabilidad mensual activa y `e.firma` vigente.
   - **Compra de Bases en COMPRAMEX**: **\$0 MXN** en Adjudicación Directa; variable según convocatoria en Invitación Restringida / Licitación Pública (típicamente **\$850 a \$4,500+ MXN** por procedimiento).
3. **Costo Real de Pólizas de Fianza Administrativas (Reguladas por CNSF) [14]:**
   - **Fórmula tarifaria real en México:** $\text{Monto Afianzado} = 10\% \text{ del contrato (sin IVA)}$. Sobre ese 10%, la afianzadora cobra: **Prima Neta anual (1.0% a 1.5%)** + **Derechos CNSF (~3.5% sobre prima)** + **Gastos de expedición (\$1,600 a \$2,200 MXN)** + **Investigación Buró primera vez (\$200–\$300 MXN)** + **16% IVA** (sujeto a prima mínima anual de cada afianzadora y respaldado por un **Obligado Solidario** con inmueble libre de gravamen en México).
   - *Caso Piloto B2G (Adjudicación Directa de **\$450,000 MXN** sin IVA $\rightarrow$ Monto afianzado 10% = \$45,000 MXN):* Prima mínima + gastos de expedición + IVA = **~\$3,200 a \$4,500 MXN** por póliza.
   - *Caso Licitación Pública Estatal (Contrato de **\$5,000,000 MXN** sin IVA $\rightarrow$ Monto afianzado 10% = \$500,000 MXN):* Prima ~1.2% (\$6,000) + gastos y derechos (~\$2,000) + IVA = **~\$9,280 MXN/año** para la fianza de cumplimiento (y un costo equivalente al cierre para la fianza de vicios ocultos por 12 meses).

---

### 3.2 Matriz Consolidada de Costos por Etapa (Etapa Inicial $\rightarrow$ Piloto $\rightarrow$ Producción B2G)

| Rubro de Costo | Etapa 1: Inicial / MVP<br>*(Validación y 1–50 unidades B2B)* | Etapa 2: Piloto Comercial / Municipal<br>*(50–500 unidades B2B2G o Adj. Directa < \$500k MXN)* | Etapa 3: Producción B2G Estatal / Multi-Corredor<br>*(1,000–5,000+ unidades, SLA 99.9%, Residencia en México)* |
| :--- | :--- | :--- | :--- |
| **Infraestructura Cloud / Linux (`ASP.NET Core + PostGIS + Redis`)** | **USD \$8 – \$24 / mes**<br>*(1–2 VPS Linux Hetzner o DigitalOcean con Docker + Backups S3)* | **USD \$60 – \$150 / mes**<br>*(App separada + DB administrada o entrada en AWS `mx-central-1` / Azure `mexicocentral`)* | **USD \$350 – \$850+ / mes**<br>*(AWS `mx-central-1` o Azure `mexicocentral` Querétaro Multi-AZ, RDS PostGIS HA, Redis HA, Load Balancer y DRP)* |
| **Mapas, Tiles y Geocoding (`MapLibre + OSM PMTiles en R2`)** | **USD \$0.00 / mes**<br>*(Dentro del Free Tier de 10 GB y 0 egress de Cloudflare R2)* | **USD \$0.00 – \$5.00 / mes**<br>*(PMTiles en R2 + OSRM/Photon autoalojado en contenedor Linux)* | **USD \$10 – \$45 / mes**<br>*(R2 lecturas masivas + nodo dedicado de ruteo/snap-to-road Valhalla/OSRM; frente a USD \$500–\$2,500+/mes si se usara Google Maps/Mapbox)* |
| **Cuentas Móviles (Android + iOS)** | **USD \$25** (pago único Google Play)<br>**+ USD \$99 / año** (Apple Developer con TestFlight) | **USD \$99 / año** (renovación Apple)<br>*(Distribución vía Play Store, TestFlight o Custom Apps ABM sin costo extra)* | **USD \$99 / año** (renovación Apple)<br>*(Apps públicas + Custom Apps / Unlisted Apps para supervisores SEMOV/C5)* |
| **Dominio (`.mx`/`.com.mx`) y TLS** | **\$250 – \$700 MXN / año** (Akky)<br>TLS Let's Encrypt: **USD \$0** | **\$400 – \$800 MXN / año** (renovación)<br>TLS / WAF básico: **USD \$0** | **\$800 MXN / año** + Cloudflare Pro opcional (**USD \$20–\$25 / mes** para WAF avanzado gubernamental) |
| **Blindaje PI (INDAUTOR + IMPI)** | **\$3,180.77 – \$5,994.54 MXN** *(pago único inicial: \$367 INDAUTOR + 1 o 2 clases IMPI en línea)* | \$0 MXN *(ya registrado; solo adendas si hay nuevos módulos)* | **\$367 MXN** por registro de nuevas versiones mayores en INDAUTOR |
| **Habilitación B2G, Padrón y Fianzas (Edomex)** | **\$0 MXN**<br>*(Enfoque B2B directo con concesionarios sin burocracia estatal)* | **~\$4,300 – \$9,500 MXN por contrato**<br>*(Cédula Proveedor ~\$861 + Fianza cumplimiento/vicios ocultos sobre Adj. Directa $\le$ \$500k MXN)* | **~\$20,000 – \$30,000 MXN por licitación**<br>*(Renovación Cédula ~\$861 + Bases COMPRAMEX \$1,500–\$4,500 + Fianzas 10% cumplimiento y 10% vicios ocultos sobre contrato de ~\$5M MXN)* |
| **OPEX Tecnológico Mensual Estimado** | **~USD \$17 – \$33 / mes**<br>*(prorrateando anualidad Apple)* | **~USD \$70 – \$165 / mes** | **~USD \$390 – \$925 / mes** |

---

## 4. Recomendaciones Accionables de Salida al Mercado (Hoja de Ruta B2B2G $\rightarrow$ B2G)

1. **Día 1–15 (Blindaje previo obligatorio):** Solicitar el **Número D-U-N-S** de la persona moral (para Google Play y Apple Business Manager), registrar el código base en **INDAUTOR (\$367 MXN)** y la marca en **IMPI (\$2,813.77 MXN/clase)**, y verificar en el SAT que el objeto social / actividad económica incluya software, plataformas tecnológicas y telemetría, manteniendo las **3 opiniones 32-D (SAT, IMSS, INFONAVIT)** en positivo.
2. **Mes 1–3 (Tracción "Caballo de Troya" B2B2G):** Desplegar el MVP sobre Linux + PostGIS + PMTiles en Cloudflare R2 (< USD \$30/mes) con 1 a 3 empresas transportistas concesionadas o rutas universitarias/escolares en el **Valle de Toluca (Toluca/Metepec)** o **Corredor Norponiente (Naucalpan/Tlalnepantla/Cuautitlán Izcalli)**, entregándoles reportes automatizados compatibles con **GTFS** y criterios de supervisión de **SEMOV**.
3. **Mes 3–6 (Primer contrato B2G sin Licitación Pública):** Tramitar la Cédula del **Catálogo de Proveedores** en Oficialía Mayor (DGRM) y en 2–3 Ayuntamientos objetivo, presentando una propuesta de **Piloto Municipal de Movilidad Segura / Transporte Universitario u Observatorio Vial** acotada estrictamente por debajo de **\$500,000 MXN (sin IVA)** para adjudicarse legalmente vía **Adjudicación Directa (Art. 48 fracc. XI LCPEMyM y Art. 62 del Presupuesto de Egresos)**, bajo contrato de **suscripción SaaS** (sin ceder propiedad intelectual).
4. **Mes 6–12 (Escalamiento Estatal con Residencia de Datos en México):** Migrar la carga gubernamental productiva a **AWS `mx-central-1` o Azure `mexicocentral` (Querétaro)** para acreditar residencia nacional de datos ante la **Agencia Digital del Estado de México (Dictamen Técnico de TIC)** e **INFOEM (Art. 60 LPDPPSOEMyM)**, posicionando a Eden Movilidad para concursar en **Invitación Restringida (hasta \$1.5M MXN)** o **Licitación Pública (> \$1.5M MXN)** en **SEMOV / SITRAMYTEM / interoperabilidad C5**.

---

## 5. Fuentes Verificables (con URLs Oficiales)

### Marco Jurídico y Contratación Pública (Estado de México y Federal)
* **[1]** Gobierno del Estado de México — *Ley de Contratación Pública del Estado de México y Municipios* (Texto vigente, Arts. 1, 26, 27, 28, 43, 44, 48, 74 y 76): https://legislacion.edomex.gob.mx/sites/legislacion.edomex.gob.mx/files/files/pdf/ley/vig/leyvig192.pdf
* **[2]** Gobierno del Estado de México — *Reglamento de la Ley de Contratación Pública del Estado de México y Municipios* (Texto vigente, padrón y garantías): https://legislacion.edomex.gob.mx/sites/legislacion.edomex.gob.mx/files/files/pdf/rgl/vig/rglvig106.pdf
* **[3]** Secretaría de Asuntos Parlamentarios / Legislación del Estado de México — *Catálogo de Leyes Vigentes* (*Ley de Protección de Datos Personales en Posesión de Sujetos Obligados del Estado de México y Municipios* [Arts. 4 y 60]; *Ley de Movilidad y Seguridad Vial del Estado de México y sus Municipios* [mayo 2024]; *Ley de Gobierno Digital del Estado de México y Municipios*) y *Periódico Oficial "Gaceta del Gobierno"* (*Presupuesto de Egresos del Gobierno del Estado de México*, Art. 62): https://legislacion.edomex.gob.mx/leyes-vigentes y https://periodicooficial.edomex.gob.mx
* **[4]** Oficialía Mayor del Gobierno del Estado de México / Dirección General de Recursos Materiales — *COMPRAMEX (Sistema Electrónico de Contratación Pública del Estado de México)*: https://compramex.edomex.gob.mx
* **[5]** Servicio de Administración Tributaria (SAT) — *Opinión del Cumplimiento de Obligaciones Fiscales (Art. 32-D CFF)*: https://www.sat.gob.mx
* **[6]** Instituto Mexicano del Seguro Social (IMSS) — *Opinión del Cumplimiento de Obligaciones en materia de Seguridad Social (32-D / Buzón IMSS)*: https://www.imss.gob.mx
* **[7]** INFONAVIT — *Portal Empresarial (Constancia de Situación Fiscal en materia de aportaciones patronales)*: https://empresarios.infonavit.org.mx
* **[8]** Secretaría de la Contraloría del Gobierno del Estado de México (SECOGEM) — *Portal Institucional y Registro de Proveedores/Empresas Sancionadas*: https://portal.secogem.gob.mx
* **[9]** Gobierno de México — *Trámite de Constancia de Inhabilitación / No Inhabilitación Federal*: https://www.gob.mx
* **[10]** Órgano Superior de Fiscalización del Estado de México (OSFEM) — *Fiscalización del cumplimiento de montos máximos de adjudicación y prohibición de fraccionamiento*: https://www.osfem.gob.mx
* **[11]** INFOEM — *Instituto de Transparencia, Acceso a la Información Pública y Protección de Datos Personales del Estado de México y Municipios*: https://www.infoem.org.mx
* **[12]** Instituto Nacional del Derecho de Autor (INDAUTOR) — *Registro Público del Derecho de Autor (Obra de Programa de Cómputo, Art. 184 Ley Federal de Derechos — \$367.00 MXN)*: https://www.indautor.gob.mx
* **[13]** Instituto Mexicano de la Propiedad Industrial (IMPI) — *Tarifas oficiales de Registro de Marca y Sistema Marca en Línea*: https://www.gob.mx/impi
* **[14]** Comisión Nacional de Seguros y Fianzas (CNSF) — *Instituciones de Fianzas Autorizadas en México*: https://www.gob.mx/cnsf

### Clientes Institucionales de Movilidad y Seguridad (Edomex y Municipios)
* **[15]** Secretaría de Movilidad del Estado de México (SEMOV) — *Plan Colibrí, regularización y normatividad de transporte público*: https://smovilidad.edomex.gob.mx
* **[16]** Gobierno del Estado de México / SEMOV — *Plataforma y Mapa de Red Integrada MOVIMEX*: https://movimex.gob.mx
* **[17]** Sistema de Transporte Masivo y Teleférico del Estado de México (SITRAMYTEM) — *Corredores Mexibús y Mexicable*: https://sitramytem.edomex.gob.mx
* **[18]** Secretaría de Seguridad del Estado de México (SSEM) — *Centro de Control, Comando, Comunicación, Cómputo y Calidad (C5) y Código C5*: https://sseguridad.edomex.gob.mx
* **[19]** H. Ayuntamiento de Toluca: https://toluca.gob.mx
* **[20]** H. Ayuntamiento de Metepec: https://metepec.gob.mx
* **[21]** Universidad Autónoma del Estado de México (UAEMéx) — *Sistema de Transporte Universitario Potrobús*: https://www.uaemex.mx
* **[22]** H. Ayuntamiento de Naucalpan de Juárez: https://naucalpan.gob.mx
* **[23]** H. Ayuntamiento de Tlalnepantla de Baz: https://www.tlalnepantla.gob.mx
* **[24]** H. Ayuntamiento de Cuautitlán Izcalli: https://cuautitlanizcalli.gob.mx
* **[25]** H. Ayuntamiento de Atizapán de Zaragoza: https://atizapan.gob.mx
* **[26]** H. Ayuntamiento de Ecatepec de Morelos: https://ecatepec.gob.mx
* **[27]** H. Ayuntamiento de Nezahualcóyotl: https://www.neza.gob.mx

### Infraestructura Tecnológica, Mapas, Tiendas Móviles y Dominios (Precios Oficiales)
* **[28]** Hetzner Cloud — *Linux Cloud VPS Pricing*: https://www.hetzner.com/cloud/
* **[29]** DigitalOcean — *Droplets, Managed PostgreSQL & Managed Caching Pricing*: https://www.digitalocean.com/pricing
* **[30]** Amazon Web Services (AWS) — *Región AWS México (Central) `mx-central-1` y precios EC2/RDS/ElastiCache*: https://aws.amazon.com/es/local/mexico/ y https://aws.amazon.com/ec2/pricing/
* **[31]** Microsoft Azure — *Precios oficiales por región (`mexicocentral`)*: https://azure.microsoft.com/es-mx/pricing/
* **[32]** MapLibre Organization — *MapLibre GL JS & MapLibre Native (Open-Source BSD-3)*: https://maplibre.org
* **[33]** Protomaps — *PMTiles Serverless Vector Map Tiles Architecture*: https://protomaps.com y https://docs.protomaps.com
* **[34]** Cloudflare — *Cloudflare R2 Object Storage Pricing (Zero Egress & Free Tier)*: https://developers.cloudflare.com/r2/pricing/
* **[35]** Mapbox — *Official Pay-as-you-go Pricing*: https://www.mapbox.com/pricing
* **[36]** MapTiler — *MapTiler Cloud Plans & Commercial Licensing*: https://www.maptiler.com/cloud/pricing/
* **[37]** Google Maps Platform — *Core Services & Plan Pricing*: https://mapsplatform.google.com/pricing/
* **[38]** Google Play Console Help — *Registro de cuenta de desarrollador (USD \$25 pago único y requisitos D-U-N-S)*: https://support.google.com/googleplay/android-developer/answer/6110604
* **[39]** Apple Developer — *Apple Developer Program Enrollment (USD \$99/año)*: https://developer.apple.com/programs/
* **[40]** Apple Developer / Apple Business Manager — *Custom Apps & Volume Purchase B2B/B2G Distribution*: https://developer.apple.com/support/volume-purchase-and-custom-apps/
* **[41]** Apple Developer — *Apple Developer Enterprise Program Eligibility (USD \$299/año, uso estrictamente interno)*: https://developer.apple.com/programs/enterprise/
* **[42]** Akky (NIC México) — *Tarifas de registro y renovación de dominios `.mx` y `.com.mx`*: https://www.akky.mx
* **[43]** Let's Encrypt — *Certificados TLS automatizados sin costo*: https://letsencrypt.org

