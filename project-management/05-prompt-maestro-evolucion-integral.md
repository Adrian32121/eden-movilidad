# PROMPT MAESTRO — EVOLUCIÓN INTEGRAL DE LA PLATAFORMA DE MOVILIDAD Y TRANSPORTE PÚBLICO

**Documento rector preservado en el repositorio:** `project-management/05-prompt-maestro-evolucion-integral.md`  
**Fecha de registro:** 14 de diciembre de 2026

---

## 1. Objetivo general

Transformar la aplicación existente en una plataforma integral de movilidad, transporte público, administración de flotillas, seguridad y análisis de movilidad urbana.

El objetivo es desarrollar un producto comercial escalable, rentable y adaptable a diferentes municipios de México.

La plataforma debe poder comercializarse mediante suscripciones, licencias institucionales, servicios empresariales y módulos adicionales.

**IMPORTANTE:** No empezar desde cero ni reemplazar funcionalidades que ya funcionan. Primero estudiar exhaustivamente el proyecto existente, comprender su arquitectura, identificar las funcionalidades implementadas, detectar problemas y elaborar un plan de evolución. No eliminar, sustituir ni modificar funcionalidades existentes sin justificarlo y preservar su comportamiento.

---

## 2. Modelo de negocio

La plataforma contempla tres tipos principales de clientes:

1. Ciudadanos que utilizan el transporte público.
2. Concesionarios, transportistas y empresas que administran unidades.
3. Gobiernos municipales y organismos de movilidad.

Debe permitir comercializar diferentes planes y módulos sin mantener aplicaciones independientes para cada cliente. La propiedad intelectual, administración comercial y configuración global de la plataforma deben permanecer bajo control de su propietario.

Contemplar:
- Suscripciones recurrentes.
- Licencias municipales.
- Cobro por unidad registrada o monitoreada.
- Planes empresariales.
- Módulos premium.
- Servicios de implementación y mantenimiento.
- Publicidad y promociones comerciales locales.
- Acceso a datos y estadísticas mediante servicios autorizados.

Diseñar una estructura comercial flexible, sin imponer precios arbitrarios.

---

## 3. Aplicación para ciudadanos

Experiencia sencilla, accesible y confiable.

### Movilidad
- Mapa interactivo con unidades en tiempo real.
- Búsqueda de rutas.
- Planificador de viajes mediante origen y destino.
- Alternativas de transporte.
- Visualización de recorridos completos.
- Ubicación de paradas.
- Identificación de sentido de circulación.
- Estimación de llegada de unidades.
- Estimación de duración del viaje.
- Distancia a la unidad más cercana.
- Consulta de tarifas y horarios.
- Rutas favoritas.
- Historial de búsquedas.
- Notificaciones de llegada.
- Alertas de interrupciones y modificaciones de rutas.
- Información sobre accesibilidad cuando esté disponible.

### Experiencia del usuario
- Registro e inicio de sesión (opcional para funciones personalizadas, sin bloquear consulta básica).
- Perfil personal.
- Preferencias de movilidad.
- Compartir viaje.
- Calificación del servicio.
- Reportes ciudadanos.
- Notificaciones personalizadas.
- Accesibilidad y facilidad de uso.
- Modo de bajo consumo de datos.
- Consulta de información previamente almacenada cuando no haya conexión.

---

## 4. Aplicación para conductores

Experiencia que minimice las distracciones mientras conducen:
- Registro y autenticación.
- Vinculación de conductor con unidad.
- Asociación con concesionario y ruta.
- Transmisión GPS automática en segundo plano.
- Inicio y finalización de servicio.
- Estado de unidad.
- Historial de recorridos.
- Detección de desviaciones.
- Detección de detenciones anormales.
- Alertas de desconexión.
- Reporte de incidencias.
- Botón de emergencia discreto.
- Consulta de incidencias relacionadas con su servicio.
- Mecanismo de respuesta y aclaración.
- No exigir interacciones constantes con el teléfono durante la conducción.

---

## 5. Panel de concesionarios y empresas

### Administración
- Registro de empresas.
- Administración de usuarios, conductores y unidades.
- Administración de rutas, ramales y horarios.
- Administración de documentos y vencimientos de documentación.
- Gestión de mantenimiento vehicular.
- Asignación de conductores y unidades.

### Monitoreo
- Ubicación de todas las unidades, estado de conexión y estado de servicio.
- Historial GPS.
- Detección de recorridos anormales y control de frecuencias.
- Alertas de incidencias y seguimiento de emergencias.

### Inteligencia empresarial
- Estadísticas operativas, reportes por unidad y por conductor.
- Comparación entre recorridos, frecuencia de circulación, tiempos de recorrido y disponibilidad de unidades.
- Exportación de informes e indicadores de rendimiento.

---

## 6. Panel gubernamental

Módulo institucional para consultar información de movilidad a escala municipal/estatal:
- Mapa general de unidades.
- Registro y consulta de rutas y administración de paradas.
- Consulta de concesionarios registrados y unidades activas e inactivas.
- Estadísticas de movilidad, análisis de cobertura territorial e identificación de zonas desatendidas.
- Análisis de frecuencia, tiempos de espera, mapas de calor e historial de movilidad.
- Reportes ciudadanos y seguimiento de incidencias.
- Informes mensuales y anuales, exportación de información y auditoría de actividades administrativas.
- Separar estrictamente los permisos municipales de los permisos empresariales.
- El gobierno no debe tener acceso ilimitado a información privada de todos los usuarios o conductores.

---

## 7. Seguridad de pasajeros y conductores

### Seguridad para pasajeros
- Botón SOS y alertas discretas.
- Compartir ubicación del viaje con contactos de confianza y notificaciones de emergencia.
- Reportar robo, asalto, acoso, irregularidades y otras incidencias.
- Acceso rápido a servicios de emergencia, consulta de avisos de seguridad y seguimiento del estado de sus reportes.

### Seguridad para conductores
- Botón físico de pánico compatible con futuras integraciones y alertas discretas.
- Detección de desviaciones no autorizadas y detenciones anormales.
- Alertas por pérdida de señal y por desconexión del dispositivo.
- Registro de incidentes, comunicación con centro de monitoreo e identificación de unidad y recorrido.

### Centro de monitoreo
- Panel de emergencias, clasificación por gravedad y ubicación de unidades involucradas.
- Registro de eventos, confirmación de recepción, escalamiento de alertas sin respuesta y asignación de responsables.
- Seguimiento hasta resolución, historial de atención y reportes de incidentes.

**Reglas críticas de seguridad física:**
- Diferenciar claramente las emergencias reales de los reportes informativos.
- Una alerta SOS debe recibir atención prioritaria y nunca depender de que un algoritmo confirme la veracidad del incidente.
- No prometer intervención policial automática ni respuesta de emergencia garantizada sin acuerdos institucionales reales.
- No publicar la ubicación exacta de unidades involucradas en emergencias.
- No permitir inmovilización remota de vehículos en circulación.

---

## 8. Módulo Trust & Safety: confianza y antifraude (Obligatorio)

Objetivo: evitar que pasajeros utilicen el sistema para perjudicar falsamente a conductores y que los conductores puedan ocultar incidentes reales.

### Prevención de reportes falsos
- Verificación de cuentas, verificación telefónica y protección contra bots.
- Limitación de reportes duplicados y límites contra abuso repetitivo.
- Vinculación con unidad, ruta y viaje cuando sea posible.
- Comprobación contextual de ubicación y horario, con consentimiento.
- Detección de evidencias duplicadas, patrones coordinados y cuentas con actividad sospechosa.
- Registro de modificaciones y conservación segura de evidencias.

### Clasificación de ciclo de vida
1. Reporte recibido.
2. Reporte pendiente de revisión.
3. Reporte con elementos de corroboración.
4. Incidente verificado por personal autorizado.
5. Incidente descartado.
6. Incidente cerrado.

- No considerar varios reportes de cuentas relacionadas como testimonios independientes.
- No utilizar la cantidad de reportes como prueba automática de culpabilidad.

### Protección de conductores
- Acceso controlado a las incidencias que les conciernen.
- Derecho a presentar aclaraciones, registro de respuestas y mecanismo de apelación.
- Revisión humana obligatoria y prohibición de sanciones automáticas.
- Protección de identidad del denunciante y registro de responsables de cada resolución.

### Protección de pasajeros
- No exigir fotografías ni videos para reportar emergencias.
- No revelar la identidad del denunciante al conductor.
- No penalizar automáticamente a quien presenta un reporte no corroborado.
- No retrasar emergencias por filtros antifraude.
- Los indicadores antifraude deben generar alertas para revisión, nunca determinar por sí solos que una persona miente.

---

## 9. Pagos y monetización

### Pagos de transporte
- Pagos mediante QR y NFC.
- Compatibilidad con tarjetas bancarias mediante proveedores autorizados e integración con billeteras digitales cuando sea viable.
- Recargas de saldo, historial de transacciones, comprobantes y validación de pagos.
- Prevención de transacciones duplicadas, conciliación de operaciones y manejo de reembolsos.
- Operación limitada sin conexión con controles antifraude.
- Prohibido almacenar directamente datos completos de tarjetas bancarias o códigos de seguridad; utilizar proveedores certificados.

### Monetización comercial
- Administración de planes, suscripciones, renovaciones y control de licencias.
- Facturación e historial de pagos, gestión de clientes empresariales y control de unidades contratadas.
- Límites por plan, periodos de prueba configurables, módulos adicionales y panel de ingresos y métricas comerciales.
- No introducir cobros que dificulten injustificadamente el acceso de los pasajeros a la información básica de transporte.

---

## 10. Análisis avanzado e inteligencia de movilidad

Capacidad progresiva:
- Predicción de tiempos de llegada (ETA) y detección de anomalías.
- Identificación de zonas con poca cobertura, análisis de frecuencia y patrones de circulación.
- Predicción de demanda, horarios de mayor actividad, mapas de calor y análisis histórico.
- Generación de informes, asistente de consultas para funcionarios y recomendaciones de optimización de recorridos.
- **Restricción metodológica:** No inferir cantidad de pasajeros, delitos o niveles de inseguridad a partir del GPS únicamente. Toda recomendación automatizada debe mostrar sus datos de origen, limitaciones y nivel de confianza.

---

## 11. Seguridad informática y privacidad

- Autenticación segura, MFA para cuentas privilegiadas, roles/permisos, aislamiento entre organizaciones y autorización en cada operación.
- Cifrado de comunicaciones, protección de información sensible, gestión segura de sesiones y rotación de credenciales.
- Protección contra fuerza bruta, automatización abusiva, inyección y acceso indebido a registros ajenos (BOLA/IDOR).
- Auditoría de operaciones, monitoreo de actividad anormal, respaldos cifrados, pruebas de restauración, análisis de vulnerabilidades, pruebas de penetración y plan de respuesta a incidentes.
- Privacidad por diseño (minimización, finalidad específica, consentimiento, conservación, eliminación segura, control de geolocalización, transparencia y protección especial de emergencias) conforme a la legislación mexicana.

---

## 12. Experiencia de usuario y diseño

- Interfaz moderna, madura, consistente e intuitiva con excelente experiencia móvil y adaptable a diferentes pantallas.
- Accesibilidad, estados de carga, mensajes de error comprensibles, confirmaciones de operaciones críticas, notificaciones claras y paneles sin saturación.
- Identidad visual propia, sin marcas de agua ni referencias decorativas a herramientas generativas. No sacrificar funcionalidad, accesibilidad ni claridad visual por efectos estéticos.

---

## 13. Escalabilidad y confiabilidad

- Incorporación progresiva de nuevos municipios, concesionarios, miles de unidades, miles de pasajeros, múltiples administradores, planes comerciales, integraciones externas y módulos.
- Procesamiento confiable de ubicaciones, gestión de desconexiones, recuperación de transmisión, prevención de duplicados, consistencia, monitoreo de disponibilidad, registro de errores, recuperación ante fallos, pruebas de carga y control de costos operativos.
- **Regla de frescura:** No asumir que una unidad está operativa simplemente porque conserva una última ubicación GPS. Mostrar siempre cuándo se recibió la última actualización.

---

## 14. Reglas obligatorias de desarrollo

1. Auditar el proyecto existente antes de modificarlo.
2. Documentar las funcionalidades actuales.
3. Identificar errores y vulnerabilidades.
4. Conservar funcionalidades que ya funcionan.
5. Evitar duplicación de módulos.
6. Mantener consistencia entre aplicaciones.
7. Diseñar permisos y seguridad antes de agregar nuevas funciones.
8. No introducir información ficticia en producción.
9. No presentar funciones simuladas como funcionalidades reales.
10. No dejar botones sin funcionamiento.
11. No utilizar datos de prueba como información real.
12. Implementar validaciones completas.
13. Probar flujos completos de extremo a extremo.
14. Documentar cambios importantes.
15. Mantener compatibilidad con los datos existentes.
16. Crear respaldos antes de migraciones.
17. No exponer credenciales ni información sensible.
18. No desplegar cambios inseguros.

---

## 15. Estrategia de ejecución por etapas

- **FASE 0 — Auditoría:** Analizar sistema actual, funcionalidades, problemas, UX, seguridad y oportunidades de mejora.
- **FASE 1 — Producto comercial inicial:** Seguimiento GPS, pasajeros, conductores, rutas, panel empresarial y panel administrativo.
- **FASE 2 — Seguridad y confianza:** SOS, gestión de incidentes, centro de monitoreo y Trust & Safety.
- **FASE 3 — Monetización:** Suscripciones, planes, licencias, gestión comercial y pagos.
- **FASE 4 — Gobierno y movilidad inteligente:** Estadísticas institucionales, mapas de calor, análisis territorial y reportes.
- **FASE 5 — Expansión:** Escalabilidad, integraciones, analítica predictiva y expansión territorial.

Cada fase debe definir objetivos, funcionalidades, criterios de aceptación, pruebas, documentación, evaluación de seguridad y resultado verificable.
