# Marco de Seguridad, Cumplimiento Gubernamental, Estrategia de QA y Registro Maestro de Riesgos — Eden Movilidad

**Ámbito:** Plataforma Multiempresa y Gubernamental de Movilidad Pública para el Estado de México  
**Clasificación:** Arquitectura de Seguridad, Cumplimiento Legal y Aseguramiento de Calidad (QA)  
**Versión:** 1.0  

---

## 1. Arquitectura de Seguridad y Control de Acceso

Eden Movilidad opera sobre un modelo de confianza cero (*Zero Trust*) donde conviven autoridades estatales, autoridades municipales, centros de monitoreo, múltiples empresas concesionarias competidoras entre sí, operadores de unidades en campo y ciudadanía. Ninguna capa confía implícitamente en la anterior: la autorización y el aislamiento de inquilinos (*multi-tenancy*) se imponen simultáneamente en el token criptográfico, en la capa de dominio/ORM y en el motor de base de datos PostgreSQL.

### 1.1 Matriz Híbrida RBAC + ABAC Multiempresa y Multijurisdiccional

El control de acceso combina **RBAC** (*Role-Based Access Control*) para definir capacidades funcionales y **ABAC** (*Attribute-Based Access Control*) para acotar dinámicamente el alcance sobre recursos según `tenant_id`, jurisdicción territorial (`municipality_ids`), asignación operativa (`route_ids`, `vehicle_id`, `active_shift_id`), estado de autenticación multifactor (`amr`) y vinculación criptográfica de dispositivo (`device_id`).

| Rol | Naturaleza / Entidad | MFA Obligatorio | Alcance de Aislamiento (ABAC) | Concesiones y Flota | Rutas y Derroteros | Telemetría GPS | Incidentes y Alertas | Auditoría y PII de Operadores |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| **`PlatformAdmin`** | Operación técnica central de plataforma | **Sí** (FIDO2 / TOTP) | Infraestructura global; **sin lectura libre de PII** salvo elevación temporal justificada (*break-glass*) | Alta/baja técnica de tenants y parámetros del sistema | Configuración de catálogos base y motores espaciales | Métricas agregadas de salud de ingesta (sin PII) | Monitoreo de alertas técnicas y seguridad | Lectura de salud de logs; acciones propias auditadas |
| **`StateAuthority`** | Autoridad Estatal (ej. SEMOV Edomex) | **Sí** (FIDO2 / TOTP) | Jurisdicción estatal transversal (`scope = STATE_EDOMEX`, 125 municipios) | Consulta y fiscalización de todas las concesiones y padrón vehicular | Autorización oficial de derroteros, paradas, geocercas y frecuencias | Lectura en vivo e histórica de todas las unidades concesionadas | Lectura y gestión estatal de desvíos, unidades oscuras y siniestros | Consulta auditada de padrón regulatorio (licencia/tarjetón) y bitácoras |
| **`MunicipalAuthority`** | Direcciones de Movilidad / Tránsito Municipal | **Sí** (FIDO2 / TOTP) | Restringido a `municipality_ids` (intersección espacial PostGIS con polígono municipal) | Solo lectura de unidades cuya ruta cruce su municipio (sin datos comerciales internos) | Consulta de rutas y gestión de paradas/incidencias viales municipales | Lectura en vivo dentro del polígono jurisdiccional municipal | Reporte de cierres viales y recepción de alertas en su municipio | **Sin acceso** a PII laboral del operador ni finanzas de concesionario |
| **`ControlCenterOperator`** | Monitoreo SEMOV / C5 / Centros de Gestión | **Sí** (FIDO2 / TOTP) | Acotado a `zone_ids` asignadas y `active_operator_shift = true` | Consulta operativa de placa, número económico y concesionaria | Visualización de trazos oficiales y alta de desvíos viales temporales | Telemetría en tiempo real de alta precisión + estado de sensores | Despacho de botón de pánico, alertas de desvío y pérdida de latido | Acceso puntual auditado a contacto de emergencia ante evento crítico |
| **`ConcessionaireAdmin`** | Empresa transportista / concesionaria privada | **Sí** (TOTP / FIDO2) | Estricto a su propio `tenant_id` (cero visibilidad de otras empresas) | CRUD completo de sus unidades, dispositivos y asignaciones | Consulta de sus rutas autorizadas; propuesta de horarios internos | Telemetría cruda e histórica exclusivamente de su flota | Gestión de alertas operativas, excesos de velocidad y desvíos de su flota | CRUD de sus propios conductores; bitácora interna de su `tenant_id` |
| **`FleetSupervisor`** | Jefe de ruta / despachador de base | Recomendado (Obligatorio en web) | Estricto a `tenant_id` **y** `assigned_route_ids` | Solo lectura de unidades asignadas a sus rutas | Supervisión de cumplimiento de intervalos y salidas de terminal | Telemetría en vivo de unidades en sus rutas asignadas | Apertura/cierre de turnos, atención de alertas de latido y desvío | Vista operativa básica (nombre y número económico en turno) |
| **`Driver`** | Operador de unidad de transporte público | Vinculación criptográfica de dispositivo | Estricto a `tenant_id` + `driver_id` + `assigned_vehicle_id` + `active_shift_id` | Solo lectura de la unidad asignada a su turno activo | Visualización de su derrotero asignado y paradas oficiales | **Solo escritura** (`POST`/stream) de su propia unidad en turno activo | Emisión de botón de pánico e incidencias en ruta | Lectura exclusiva de su propio perfil y turnos |
| **`CitizenAnonymous`** | Ciudadano sin registro (Web / App pública) | No aplica | Solo datos públicos desidentificados; sujeto a *rate-limiting* por IP/dispositivo | Solo número económico público y tipo/accesibilidad de unidad | Consulta libre de rutas activas, paradas y mapas públicos | Posición suavizada de unidades en servicio activo y ETA (sin historial) | Consulta de avisos públicos de servicio o contingencias viales | **Cero acceso** |
| **`CitizenRegistered`** | Ciudadano con cuenta opcional | Opcional (TOTP / Passkey) | Datos públicos + recursos propios donde `owner_user_id = sub` | Igual que anónimo | Rutas y paradas favoritas sincronizadas | Igual que anónimo + notificaciones push de arribo/afectación | Envío de reportes ciudadanos de servicio (con cuota anti-abuso) | Acceso/portabilidad/eliminación exclusiva de sus propios datos |

---

### 1.2 Aislamiento Estricto Multi-Tenant (Defensa en Profundidad en 3 Capas)

Para impedir vulnerabilidades de autorización a nivel de objeto (**OWASP API1:2023 - BOLA**), un error de programación en un endpoint jamás debe bastar para exponer registros de otra concesionaria o municipio. El aislamiento se ejecuta en tres barreras independientes:

```mermaid
flowchart LR
    REQ["Solicitud HTTPS (TLS 1.3)"] --> JWT["Capa 1: Middleware JWT / ABAC"]
    JWT -->|"Extrae tenant_id, role, municipality_ids firmados"| EFC["Capa 2: EF Core Query Filters + Interceptor"]
    EFC -->|"SET LOCAL app.current_tenant_id / role"| RLS["Capa 3: PostgreSQL Row-Level Security (RLS)"]
    RLS --> DATA[("Tablas Particionadas + PostGIS")]
```

#### Capa 1 — Contexto Inmutable desde Claims Firmados
* Prohibido determinar el inquilino activo a partir de parámetros enviados por el cliente (`?tenantId=...`, cabeceras `X-Tenant-Id` no firmadas o payloads JSON).
* El `ITenantSecurityContext` en .NET se hidrata exclusivamente desde los claims verificados criptográficamente del JWT (`sub`, `role`, `tid` [tenant_id], `muns` [municipality_ids], `rids` [route_ids], `did` [device_id], `amr`).

#### Capa 2 — Filtros Globales e Interceptor de Escritura en EF Core (.NET)
* Todas las entidades pertenecientes a un concesionario implementan `ITenantScopedEntity` (`Guid TenantId`).
* `ModelBuilder` aplica un filtro global automático en cada consulta LINQ y un `SaveChangesInterceptor` valida las escrituras:

```csharp
// Filtro global en DbContext.OnModelCreating
modelBuilder.Entity<Vehicle>().HasQueryFilter(v =>
    _securityContext.HasCrossTenantReadPrivilege || v.TenantId == _securityContext.TenantId);

// SaveChangesInterceptor: impide inyección o mutación cruzada de TenantId
foreach (var entry in context.ChangeTracker.Entries<ITenantScopedEntity>())
{
    if (entry.State == EntityState.Added && !_securityContext.IsPlatformOrStateAuthority)
        entry.Entity.TenantId = _securityContext.TenantId
            ?? throw new UnauthorizedAccessException("Contexto de inquilino ausente.");

    if (entry.State is EntityState.Modified or EntityState.Deleted)
    {
        if (!_securityContext.IsPlatformOrStateAuthority &&
            entry.OriginalValues.GetValue<Guid>(nameof(ITenantScopedEntity.TenantId)) != _securityContext.TenantId)
        {
            throw new SecurityException("Violación de aislamiento multi-tenant bloqueada.");
        }
    }
}
```

#### Capa 3 — Row-Level Security (RLS) Forzado en PostgreSQL
* Incluso ante consultas SQL crudas (Dapper, vistas o funciones espaciales), PostgreSQL impone políticas **RLS** por fila.
* Al abrir cada transacción en el *interceptor* de conexión `DbConnectionInterceptor`, se inyectan variables de sesión locales a la transacción (`is_local = true`), garantizando que jamás se filtren valores entre solicitudes al reutilizar conexiones del *pool* de Npgsql:

```sql
-- Ejecutado al inicio de cada transacción desde .NET
SELECT set_config('app.current_role', @role, true),
       set_config('app.current_tenant_id', COALESCE(@tenantId, ''), true),
       set_config('app.current_municipality_ids', COALESCE(@municipalityIdsCsv, ''), true);

-- Activación estricta de RLS (incluye al propietario de la tabla)
ALTER TABLE fleet.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE fleet.vehicles FORCE ROW LEVEL SECURITY;

CREATE POLICY vehicles_tenant_isolation_policy ON fleet.vehicles
    AS PERMISSIVE
    FOR ALL
    USING (
        -- Autoridad estatal o centro de control estatal: lectura/supervisión regulada
        current_setting('app.current_role', true) IN ('StateAuthority', 'ControlCenterOperator')
        OR
        -- Concesionario, supervisor y conductor: aislamiento estricto por UUID de empresa
        (
            NULLIF(current_setting('app.current_tenant_id', true), '') IS NOT NULL
            AND tenant_id = current_setting('app.current_tenant_id', true)::uuid
        )
        OR
        -- Autoridad municipal: solo vehículos asignados a rutas que intersectan su municipio
        (
            current_setting('app.current_role', true) = 'MunicipalAuthority'
            AND EXISTS (
                SELECT 1
                FROM transit.route_municipalities rm
                WHERE rm.route_id = fleet.vehicles.current_route_id
                  AND rm.municipality_id = ANY (
                      string_to_array(current_setting('app.current_municipality_ids', true), ',')::int[]
                  )
            )
        )
    )
    WITH CHECK (
        NULLIF(current_setting('app.current_tenant_id', true), '') IS NOT NULL
        AND tenant_id = current_setting('app.current_tenant_id', true)::uuid
    );
```

---

### 1.3 Seguridad en Autenticación, Sesiones y Vinculación de Dispositivos

1. **JWT de Corta Duración y Firma Asimétrica**:
   * Firma mediante **EdDSA (Ed25519)** o **RS256** (claves de 2048/4096 bits) con rotación automatizada de claves cada 90 días publicada en endpoint interno JWKS (`kid`). Prohibido el uso de secretos simétricos `HS256` compartidos entre servicios.
   * Tiempo de vida (*TTL*) estricto: **5 minutos** para portales web administrativos/gubernamentales y **10 minutos** para aplicaciones móviles operativas.
   * En portales web, el token se mantiene en memoria volátil y el Refresh Token viaja exclusivamente en cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth/refresh`.

2. **Refresh Tokens Rotativos con Detección de Reutilización (*Reuse Detection*)**:
   * Los Refresh Tokens son valores opacos de 256 bits generados con CSPRNG; en base de datos solo se almacena su hash `SHA-256`, agrupado bajo un `token_family_id` con vigencia máxima absoluta de turno (12 h para conductores, 8 h jornada gubernamental).
   * **Rotación de un solo uso**: Cada llamada a `/auth/refresh` marca el token presentado como `Consumed` y emite un par nuevo dentro de la misma familia.
   * **Respuesta automática ante robo**: Si se presenta un Refresh Token cuyo estado ya es `Consumed` (señal inequívoca de robo y carrera entre atacante y usuario legítimo), el servidor **revoca instantáneamente toda la familia `token_family_id`**, invalida el `jti` actual en la lista negra de Redis, desconecta los *hubs* activos de SignalR del usuario y registra un evento crítico `SEC_REFRESH_TOKEN_REUSE`.

3. **MFA Obligatorio para Cuentas Gubernamentales y Administrativas**:
   * Exigido por política en el servidor de identidad para `PlatformAdmin`, `StateAuthority`, `MunicipalAuthority`, `ControlCenterOperator` y `ConcessionaireAdmin`.
   * Soporte prioritario para **WebAuthn / FIDO2 (Passkeys / llaves físicas de seguridad)** resistente a phishing para funcionarios de SEMOV y C5, y **TOTP (RFC 6238)** como segundo factor estándar con códigos de recuperación cifrados de un solo uso.
   * Los endpoints administrativos verifican por política de autorización que el claim `amr` contenga `mfa` o `hwk`; un JWT sin MFA es rechazado con `403 Forbidden` aunque el rol sea válido.

4. **Vinculación de Dispositivo y Sesión Única en App de Conductor (*Device Binding*)**:
   * Al enrolar un equipo móvil autorizado por la concesionaria, la app genera un par de claves asimétricas no exportables dentro del hardware seguro (**Android Keystore / StrongBox** o **iOS Secure Enclave**) y registra la clave pública asociada al `device_id`.
   * **Política de sesión única activa**: Un `Driver` solo puede mantener **una sesión operativa activa** asociada a un `shift_id` y un `vehicle_id`. El inicio de sesión en otro dispositivo bloquea el envío de telemetría del anterior y requiere autorización auditable del `FleetSupervisor` si ocurre a mitad de turno (ej. reemplazo por falla física del equipo).
   * Cada lote de telemetría incluye prueba de posesión (**DPoP - RFC 9449** o cabecera firmada `X-Telemetry-Signature` sobre `device_id + shift_id + seq_no + payload_hash`), impidiendo que un token extraído sea utilizado desde scripts externos o PCs.

### 1.4 Controles Específicos OWASP API Security Top 10 (2023)

| Riesgo OWASP API 2023 | Control Técnico Implementado en Eden Movilidad |
| :--- | :--- |
| **API1: BOLA** | Verificación combinada de `tenant_id` y jurisdicción en EF Core + PostgreSQL RLS + UUIDv7 no secuenciales predecibles. |
| **API2: Broken Authentication** | MFA obligatorio en roles privilegiados, rotación de Refresh Tokens con revocación de familia, bloqueo progresivo y *rate-limit* en login. |
| **API3: BOPLA (Mass Assignment / Exposición excesiva)** | Uso estricto de DTOs inmutables (`record`) separados por rol; prohibido enlazar entidades de dominio en controladores; DTO público ciudadano jamás incluye campos de operador. |
| **API4: Unrestricted Resource Consumption** | *Rate limiting* distribuido en Redis por IP, `sub` y `device_id`; paginación forzada (`maxPageSize = 100`); tamaño máximo de payload GPS (`16 KB`); límites de conexiones SignalR por IP. |
| **API5: Broken Function Level Authorization** | Políticas declarativas `[Authorize(Policy = ...)]` por endpoint con negación por defecto (`FallbackPolicy = RequireAuthenticatedUser`). |
| **API6: Sensitive Business Flows** | Cuotas y enfriamiento (*cooldown*) + prueba de integridad del dispositivo en reportes ciudadanos de incidentes y creación de turnos. |
| **API7: SSRF** | Sin carga arbitraria de URLs externas; cualquier ingesta futura de feeds GTFS externos pasa por lista blanca de dominios, resolución DNS filtrando rangos RFC 1918/link-local (`169.254.169.254`) y proxy de salida aislado. |
| **API8: Security Misconfiguration** | CORS cerrado a orígenes oficiales, TLS 1.3 estricto, cabeceras `CSP`, `HSTS`, `X-Content-Type-Options: nosniff`, Swagger/OpenAPI deshabilitado en producción pública y errores RFC 7807 `ProblemDetails` sin *stack traces*. |
| **API9: Improper Inventory Management** | Versionado explícito `/api/v1/`, retiro documentado de rutas obsoletas y validación en CI contra el contrato OpenAPI canónico. |
| **API10: Unsafe Consumption of APIs** | Validación de esquemas, timeouts agresivos (`<= 3 s`) y *circuit breakers* (`Polly`) ante servicios externos de geocodificación o notificaciones push. |

---

## 2. Integridad de Telemetría GPS y Anti-Sabotaje Operativo

En la operación real del transporte público concesionado del Estado de México existen incentivos económicos y operativos para evadir la supervisión: acortar recorridos antes de la terminal, hacer base prolongada no autorizada, invadir ramales de otra empresa, competir por pasaje fuera de carril o reportar vueltas inexistentes para cumplir cuotas de frecuencia exigidas por SEMOV.

### 2.1 Modelo de Amenazas Operativas en Campo

1. **Suplantación por Software (*Fake GPS / Mock Location*)**: Uso de aplicaciones de ubicación simulada, opciones de desarrollador activas, módulos Xposed/Magisk o emuladores Android para reproducir un recorrido pregrabado sobre el derrotero oficial mientras la unidad permanece detenida o en otro sitio.
2. **Apagado Selectivo ("Unidad Fantasma")**: Desactivación del interruptor de GPS, activación de Modo Avión, revocación manual del permiso de ubicación, cierre forzado de la app o desconexión de alimentación eléctrica en tramos donde el operador desvía la unidad.
3. **Desvío de Derrotero (*Off-Route Operation*)**: Abandono no autorizado del trazo concesionado para evitar vialidades congestionadas saltándose paradas obligatorias o para captar pasaje en corredores ajenos.
4. **Ataque de Repetición o Manipulación de Reloj (*Replay / Time-Shift*)**: Alteración de la hora del teléfono o reenvío de paquetes válidos capturados en una vuelta anterior.
5. **Sustitución Física del Dispositivo ("Teléfono en otra unidad")**: Dejar el teléfono con turno abierto a bordo de otra unidad compañera que sí cubre la ruta oficial.

### 2.2 Pipeline Técnico Anti-Spoofing y Supervisión Espacial

```mermaid
flowchart TD
    DEV["App Conductor (Keystore + Play Integrity / App Attest)"] -->|"Lote firmado: GPS + IMU + MonotonicClock + MockFlags"| ING["API Ingesta Telemetría (.NET)"]
    ING --> SIG{"¿Firma, Turno Activo y SeqNo Válidos?"}
    SIG -->|"No"| REJ["Rechazo 401/422 + Evento de Seguridad"]
    SIG -->|"Sí"| MOCK{"¿Flag isMockLocation o Integridad Fallida?"}
    MOCK -->|"Sí"| QUAR["Cuarentena Forense + Alerta Crítica SPOOFING"]
    MOCK -->|"No"| KIN{"Validación Cinemática (Redis Último Punto + IMU)"}
    KIN -->|"Velocidad/Salto Imposible"| QUAR
    KIN -->|"Físicamente Válido"| GIS["PostGIS: ST_DWithin sobre Derrotero Autorizado"]
    GIS -->|"Fuera de Buffer > Histéresis"| DEV_ALERT["Alerta Desvío de Ruta (Supervisor + SEMOV)"]
    GIS -->|"Dentro de Corredor"| PUB["Actualización Redis + ETA + Push SignalR Público"]
    HB["Worker Monitor de Latido (cada 15 s)"] -->|"Silencio > 120 s / 300 s en turno activo"| DARK["Alerta Pérdida de Señal / Unidad Oscura"]
```

#### A. Controles en Dispositivo Móvil (Android / iOS)
* **Detección directa de proveedor simulado**:
  * En Android: inspección por muestra de `Location.isMock()` (API 31+) e `isFromMockProvider()`, detección de paquetes con permiso `ACCESS_MOCK_LOCATION` y estado de opciones de depuración ADB activas.
  * En iOS: verificación de `CLLocationSourceInformation.isSimulatedBySoftware` e `isProducedByAccessory` (iOS 15+).
* **Atestación de integridad del sistema**: Verificación periódica mediante **Google Play Integrity API** (`MEETS_DEVICE_INTEGRITY`) y **Apple App Attest** para detectar dispositivos rooteados, *jailbreak*, emuladores o *hooking* dinámico (Frida).
* **Coherencia Multisensor (GPS vs. IMU)**: La app muestrea la varianza triaxial del acelerómetro/giroscopio durante la ventana de 5 segundos y envía un resumen estadístico (`imu_motion_energy`). Si el GPS reporta desplazamiento continuo ($v > 15\text{ km/h}$) durante más de 60 segundos mientras la energía inercial del acelerómetro corresponde a reposo estático absoluto sobre una superficie fija, el servidor eleva el índice de sospecha de simulación por software.
* **Reloj Monotónico y Cola Resiliente**: Cada coordenada estampa tanto `captured_at_utc` como `elapsed_realtime_ms` (reloj monotónico del kernel desde el arranque, inmune al cambio manual de hora por el operador). Ante pérdida de señal celular, los puntos se almacenan localmente en SQLite cifrado (SQLCipher) y se transmiten en orden estricto con bandera `is_backfilled = true` al recuperar red.
* **Telemetría de Salud Operativa**: Cada latido adjunta estado explícito de permisos (`location_permission_state`), estado del proveedor GPS (`gps_enabled`), nivel/estado de carga de batería y motivo de cierre de ciclo de vida, permitiendo distinguir en servidor entre **corte deliberado del operador** y **agotamiento real de batería o pérdida de red**.

#### B. Validación Cinemática en Servidor (.NET + Redis)
Para cada vehículo en turno activo se conserva en Redis el último estado verificado (`telemetry:last_valid:{vehicle_id}`). Todo nuevo punto $P_n(\phi_n, \lambda_n, t_n)$ se contrasta contra $P_{n-1}(\phi_{n-1}, \lambda_{n-1}, t_{n-1})$ antes de impactar el mapa ciudadano o el motor de ETA:

1. **Secuencia y Ventana Temporal**:
   * `seq_no` estrictamente creciente por `shift_id` (descarta duplicados e intentos de *replay*).
   * Si $|t_{\text{server}} - t_n| > 30\text{ s}$ y `is_backfilled == false`, se marca `CLOCK_DRIFT_ANOMALY` y se evalúa usando el delta monotónico $\Delta t = (m_n - m_{n-1}) / 1000$.
2. **Filtro de Velocidad y Teletransportación**:
   * Distancia geodésica $\Delta d = \text{Haversine}(P_{n-1}, P_n)$ y velocidad implícita $v_{\text{calc}} = \Delta d / \Delta t$.
   * **Regla de descarte duro**:
     * Salto espacial instantáneo $\Delta d > 500\text{ m}$ en $\Delta t \le 5\text{ s}$, o
     * Velocidad implícita $v_{\text{calc}} > 130\text{ km/h}$ (límite físico/operativo superior para unidades de transporte público urbano/suburbano, considerando holgura de ruido GPS).
   * **Regla de aceleración físicamente inviable**: $|v_n - v_{n-1}| / \Delta t > 6.5\text{ m/s}^2$ sostenida en dos intervalos consecutivos con `horizontal_accuracy < 25 m`.
   * **Detección de precisión sintética**: Flujos Fake GPS rudimentarios suelen emitir `horizontal_accuracy` constante e idéntica (ej. `0.0` o `1.000` fijo durante cientos de puntos) o altitud/rumbo congelados; el validador detecta entropía nula en variables de precisión.
3. **Acción ante Anomalía Cinemática**:
   * El punto **no se publica** a `CitizenAnonymous`/`CitizenRegistered` ni corrompe el cálculo de ETA.
   * Se almacena íntegro en `audit.telemetry_quarantine` como evidencia forense y, al superar 3 eventos en 2 minutos, dispara alerta `TELEMETRY_SPOOFING_SUSPECTED` hacia `FleetSupervisor`, `ConcessionaireAdmin` y `ControlCenterOperator`.

#### C. Detección de Desviación de Derrotero en PostGIS
Cada ruta autorizada por SEMOV almacena su geometría geodésica certificada `authorized_path` (`geography(LineString, 4326)` con índice `GIST`) y un ancho de corredor permitido `corridor_buffer_m` (por defecto **80 metros** en traza urbana densa para absorber rebote *multipath* y carriles laterales, configurable a **150 metros** en autopistas urbanas con distribuidores).

```sql
-- Evaluación espacial de pertenencia a corredor y distancia exacta de desvío
SELECT
    ST_DWithin(
        r.authorized_path,
        ST_SetSRID(ST_MakePoint(@lon, @lat), 4326)::geography,
        r.corridor_buffer_m
    ) AS is_on_authorized_corridor,
    ROUND(
        ST_Distance(
            r.authorized_path,
            ST_SetSRID(ST_MakePoint(@lon, @lat), 4326)::geography
        )::numeric, 1
    ) AS distance_from_route_meters,
    ST_LineLocatePoint(
        r.authorized_path::geometry,
        ST_SetSRID(ST_MakePoint(@lon, @lat), 4326)
    ) AS route_progress_fraction
FROM transit.routes r
WHERE r.id = @activeRouteId;
```

* **Histéresis anti-falsos positivos**: Un solo rebote GPS no genera infracción. El estado cambia a `OFF_ROUTE_CONFIRMED` únicamente cuando:
  1. `is_on_authorized_corridor = false` con `horizontal_accuracy <= 35 m`,
  2. Se mantiene durante **4 muestras válidas consecutivas (20 segundos)** o supera **250 metros** de alejamiento transversal, **y**
  3. El punto no cae dentro de un polígono de **Desvío Temporal Autorizado** (`transit.authorized_detours`) activo en ese horario (obras municipales, bloqueos registrados por el Centro de Control).
* **Control anti-intercambio de dispositivo**: Al iniciar y cerrar cada vuelta en geocercas de terminal (`ST_Covers(terminal.geofence, point)`), el supervisor de base o validador QR/NFC de despacho confirma visual/operativamente la correspondencia entre número económico físico y sesión activa.

#### D. Vigilancia de Latido (*Heartbeat*) durante Turno Activo
Un servicio en segundo plano (`HeartbeatWatchdogService`) evalúa cada 15 segundos el conjunto ordenado en Redis `ZSET shifts:active:last_seen`:

| Tiempo sin Latido en Turno Activo | Estado Operativo | Acción Automática del Sistema |
| :--- | :--- | :--- |
| **0 – 30 s** | `ONLINE` | Posición en vivo y cálculo normal de ETA. |
| **31 – 120 s** | `SIGNAL_DELAYED` | En app ciudadana se degrada indicador de tiempo real a ETA estimado; sin alerta disciplinaria aún. |
| **121 – 299 s** | `HEARTBEAT_WARNING` | Notificación preventiva al `FleetSupervisor`. Si el último paquete reportó `gps_disabled_by_user = true` o `permission_revoked = true`, la alerta escala inmediatamente sin esperar como **`SABOTAGE_GPS_DISABLED`**. |
| **>= 300 s (5 min)** | `VEHICLE_DARK_CRITICAL` | Retiro de la unidad del mapa ciudadano en vivo para no engañar al usuario; apertura de incidente operativo auditable para `ConcessionaireAdmin` y `ControlCenterOperator` (SEMOV), clasificando si la última posición conocida cayó dentro de un polígono cartografiado de sombra celular (`coverage_dead_zones`) o en zona urbana con cobertura comprobada. |

---

## 3. Cumplimiento Legal de Protección de Datos Personales en México

Eden Movilidad opera bajo un **régimen jurídico dual** en México porque articula datos tratados por autoridades públicas estatales/municipales y datos tratados por empresas concesionarias privadas.

### 3.1 Marco Normativo Aplicable y Delimitación de Responsabilidades

1. **Entes Públicos (SEMOV, Municipios y Centros de Control Estatales)**:
   * Sujetos a la **Ley General de Protección de Datos Personales en Posesión de Sujetos Obligados (LGPDPPSO)** y a la **Ley de Protección de Datos Personales en Posesión de Sujetos Obligados del Estado de México y Municipios (LPDPPSOEMyM)**.
   * Autoridad garante y supervisora en el ámbito estatal: **Transparencia Mexiquense** (órgano desconcentrado adscrito a la **Secretaría de la Contraloría del Gobierno del Estado de México**) y los Órganos Internos de Control respectivos.
   * Base de licitud del tratamiento público: Ejercicio directo de atribuciones legales conferidas en la **Ley de Movilidad y Seguridad Vial del Estado de México y sus Municipios** (supervisión del servicio público concesionado, seguridad vial, cumplimiento de rutas y atención de emergencias), eximiendo de consentimiento para actos estrictos de fiscalización regulatoria pero exigiendo **Aviso de Privacidad**, **Documento de Seguridad**, **Registro del Sistema de Datos Personales** y **Evaluación de Impacto en la Protección de Datos Personales (EIPDP)**.

2. **Concesionarios Privados y Operador Tecnológico**:
   * Sujetos a la **Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP)** vigente (reformada en marzo de 2025), bajo supervisión federal de la **Secretaría Anticorrupción y Buen Gobierno (SABG)**, con régimen sancionatorio tasado en UMAs.
   * **Delimitación contractual Responsable vs. Encargado**:
     * Cada empresa concesionaria actúa como **Responsable** respecto de los datos laborales y operativos internos de sus conductores.
     * Eden Movilidad opera como **Encargado** tecnológico frente al concesionario mediante cláusulas obligatorias de encargo de tratamiento (confidencialidad, prohibición de comercialización o transferencia no autorizada, devolución/supresión al término contractual).
     * Las remisiones o transferencias regulatorias hacia SEMOV se limitan estrictamente a los campos exigidos por la norma técnica de movilidad (identificador de concesión, unidad/placa, vigencia de licencia/tarjetón de operador, trazas de servicio activo e incidentes de seguridad), sin exponer nómina interna ni datos ajenos a la prestación del servicio público.

3. **Protección del Operador (Límite Estricto de Geolocalización Laboral)**:
   * **Prohibición técnica de rastreo fuera de turno**: El endpoint de ingesta y el SDK móvil del conductor vinculan la captura de GPS exclusivamente al estado `ShiftStatus == Active`. En cuanto el operador cierra turno (o el sistema ejecuta cierre automático por fin de jornada máxima), el servicio de ubicación del sistema operativo se detiene por completo y el servidor rechaza con `409 ShiftClosed` cualquier coordenada posterior. Esto garantiza proporcionalidad y respeto a la vida privada del trabajador fuera de su horario de servicio.

4. **Ejercicio de Derechos ARCO y Portabilidad**:
   * Módulo administrativo con flujo trazable y plazos legales parametrizados (acuse inmediato con folio, plazo máximo de respuesta de 20 días hábiles y 15 días hábiles para ejecución conforme a ley), permitiendo exportación estructurada (JSON/CSV firmado) para portabilidad, rectificación de datos de padrón o cancelación/bloqueo de cuentas ciudadanas registradas.

### 3.2 Minimización de Datos y Privacidad por Diseño en la App Ciudadana

| Principio | Implementación Técnica Verificable en Eden Movilidad |
| :--- | :--- |
| **Uso Anónimo Completo** | La consulta del mapa en vivo, buscador de rutas, paradas cercanas, alertas públicas de servicio y tiempos estimados de llegada (ETA) funciona **sin registro obligatorio**, sin solicitar nombre, correo, teléfono, CURP ni identificadores publicitarios (`IDFA` / `GAID`). |
| **Cero Rastreo en Segundo Plano** | El manifiesto de la app ciudadana **tiene prohibido declarar** `android.permission.ACCESS_BACKGROUND_LOCATION` o `NSLocationAlwaysAndWhenInUseUsageDescription` en iOS. Verificado automáticamente en CI. |
| **Ubicación Efímera y Truncada** | Cuando el ciudadano pulsa *"Paradas cerca de mí"* en primer plano, la consulta espacial puede resolverse mediante celda geográfica (`Geohash` precisión 6 / `H3` res. 8) o coordenadas redondeadas a 4 decimales (~11 m) procesadas exclusivamente en memoria para el `SELECT` de PostGIS. **Prohibido almacenar coordenadas de ciudadanos en tablas de base de datos o logs de aplicación.** |
| **Cero SDKs de Telemetría Publicitaria** | Prohibido integrar SDKs de terceros con fines de perfilamiento comercial o venta de datos de movilidad individual. |
| **Desidentificación de Unidades al Público** | El *stream* público de SignalR y la API ciudadana devuelven únicamente `publicVehicleCode`, `routeId`, `lat`, `lon`, `bearing`, `occupancyLevel` y `etaSeconds`. Jamás incluyen `driverId`, nombre del conductor, teléfono ni `deviceId`. |

### 3.3 Cifrado, Gestión de Secretos y Ciclo de Vida de Datos

* **Cifrado en Tránsito**:
  * **TLS 1.3** obligatorio en todo tráfico externo (HTTPS y WSS de SignalR) con suites AEAD modernas (`TLS_AES_256_GCM_SHA384`, `TLS_CHACHA20_POLY1305_SHA256`), TLS 1.0/1.1 désactivados, TLS 1.2 restringido solo como fallback sin cifrados débiles de ser estrictamente requerido por clientes legacy controlados, y cabecera `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`.
  * Tráfico interno entre contenedores API, PostgreSQL y Redis aislado en subred privada sin IP pública y con TLS mutuo / cifrado de canal activo (`SslMode=VerifyFull` en Npgsql, TLS en Redis).
* **Cifrado en Reposo y de Campos Sensibles**:
  * Volúmenes de PostgreSQL, snapshots, almacenamiento de objetos y réplicas cifrados con **AES-256** mediante claves gestionadas en KMS (Azure Key Vault / AWS KMS) con rotación automática anual.
  * Cifrado autenticado a nivel de aplicación (**AES-256-GCM**) para atributos PII sensibles del padrón de conductores (`curp`, `driver_license_number`, `emergency_contact_phone`), utilizando un **Blind Index (`HMAC-SHA256` con clave separada)** cuando se requiere búsqueda exacta sin descifrar toda la tabla (ej. verificar si una licencia suspendida intenta registrarse en otra concesionaria).
* **Retención y Purga Automatizada**:
  * **Telemetría cruda de 5 segundos**: Particionada mensualmente en PostgreSQL (`telemetry_points_YYYY_MM`). Retención operativa en línea de **90 días** para auditorías de frecuencia y aclaraciones; posteriormente un proceso automatizado agrega las trazas a matrices anónimas de velocidad horaria por segmento vial para planeación de movilidad y purga/archiva el detalle individual, **excepto** registros marcados con `legal_hold = true` asociados a siniestros viales, botones de pánico o requerimientos ministeriales/C5.
  * **Cuentas ciudadanas registradas eliminadas**: Bloqueo inmediato y supresión criptográfica definitiva tras plazo legal de bloqueo.

### 3.4 Bitácora de Auditoría Inmutable (*Tamper-Evident Audit Log*)

Toda lectura de PII de operadores, modificación de rutas, altas/bajas de concesiones, cambios de permisos, exportaciones de recorridos históricos y accesos administrativos queda registrada en un esquema aislado `audit` con encadenamiento criptográfico tipo *hash-chain*:

```sql
CREATE SCHEMA IF NOT EXISTS audit;

CREATE TABLE audit.immutable_events (
    event_id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at_utc     TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    actor_user_id       UUID NOT NULL,
    actor_role          VARCHAR(40) NOT NULL,
    tenant_id           UUID NULL,
    source_ip_hash      CHAR(64) NOT NULL,
    correlation_id      VARCHAR(64) NOT NULL,
    action_code         VARCHAR(80) NOT NULL,   -- ej. 'ROUTE_GEOMETRY_UPDATED', 'DRIVER_PII_VIEWED', 'GPS_HISTORY_EXPORTED'
    target_entity_type  VARCHAR(60) NOT NULL,
    target_entity_id    VARCHAR(100) NOT NULL,
    justification       TEXT NULL,              -- Obligatorio en acciones break-glass o exportación masiva
    change_summary_json JSONB NOT NULL,         -- Sin secretos ni tokens; PII enmascarado o referenciado por ID
    prev_entry_hash     CHAR(64) NOT NULL,
    entry_hash          CHAR(64) NOT NULL
);

-- Permisos estrictos: el usuario de la aplicación solo puede INSERTAR, jamás ACTUALIZAR ni BORRAR
REVOKE UPDATE, DELETE, TRUNCATE ON audit.immutable_events FROM eden_app_user;

-- Trigger de integridad que prohíbe UPDATE/DELETE incluso a roles administrativos ordinarios
CREATE OR REPLACE FUNCTION audit.prevent_audit_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Operación prohibida: audit.immutable_events es estrictamente append-only.';
END;
$$;

CREATE TRIGGER trg_immutable_audit_no_update_delete
BEFORE UPDATE OR DELETE OR TRUNCATE ON audit.immutable_events
FOR EACH STATEMENT EXECUTE FUNCTION audit.prevent_audit_mutation();
```

* Cada fila calcula `entry_hash = encode(sha256(convert_to(prev_entry_hash || occurred_at_utc::text || actor_user_id::text || action_code || target_entity_id || change_summary_json::text, 'UTF8')), 'hex')`.
* Un job diario verifica la continuidad matemática de la cadena de hashes y replica el corte firmado hacia almacenamiento de objetos con **WORM / Object Lock** (retención inmutable mínima de 5 años conforme a plazos de fiscalización administrativa gubernamental).

---

## 4. Protocolo de Verificación Independiente y Control de Calidad (Regla 4 y Sección 10)

Ningún entregable de los equipos de Backend (.NET), Frontend (React/TypeScript) o Aplicaciones Móviles se aprueba por autodeclaración. Toda Pull Request (PR) y candidato a despliegue debe superar de manera determinista e independiente las siguientes puertas técnicas bloqueantes (*Merge & Release Gates*).

### 4.1 Pirámide de Pruebas Exigida

```mermaid
flowchart TD
    U["1. Unitarias (xUnit / Vitest) — >= 85% cobertura en dominio, RBAC/ABAC, cinemática y ETA"] --> I["2. Integración Real con Testcontainers (PostgreSQL 16 + PostGIS 3.4 + Redis 7 reales)"]
    I --> C["3. Contrato OpenAPI 3.1 + Tipos TypeScript / Zod sincronizados"]
    C --> K["4. Carga y Tiempo Real con k6 (1,000 a 5,000 unidades @ 5 s + miles de clientes SignalR)"]
    K --> E["5. E2E Multi-Rol y Accesibilidad (Playwright + axe-core WCAG 2.1 AA)"]
    E --> S["6. Puertas de Seguridad e Higiene (Cero Secretos, SAST/SCA, Cero Rastros de Plantilla/Marcas)"]
```

#### Nivel 1 — Pruebas Unitarias (`xUnit` en .NET / `Vitest` en React & TypeScript)
* **Alcance obligatorio**:
  * Motor de validación cinemática GPS (casos límite de velocidades, saltos de coordenadas, deriva de reloj, pérdida de precisión HDOP y estados de histéresis).
  * Políticas de autorización RBAC/ABAC para cada uno de los 9 roles (pruebas parametrizadas `[Theory]` de permisos permitidos y denegados).
  * Cálculo de ETA, máquinas de estado de turnos (`Scheduled -> Active -> Paused -> Closed`) y rotación/revocación de familias de Refresh Tokens.
  * Componentes de UI críticos, reductores de estado en tiempo real y formateadores accesibles en `Vitest` + `@testing-library/react`.
* **Umbral de aprobación**: 100% de pruebas en verde, `>= 85%` de cobertura de líneas en capas de Dominio y Aplicación, y `100%` en políticas de seguridad.

#### Nivel 2 — Pruebas de Integración Real con `Testcontainers` (Cero Mocks Espaciales)
* **Prohibición estricta**: Queda prohibido usar `Microsoft.EntityFrameworkCore.InMemory`, SQLite en memoria o *mocks* de repositorios para dar por probadas consultas multi-tenant, bloqueos distribuidos o funciones geoespaciales.
* La suite de integración levanta contenedores Docker reales y efímeros en cada ejecución de CI mediante **`Testcontainers.PostgreSql`** (imagen `postgis/postgis:16-3.4-alpine`), aplicando todas las migraciones reales, índices `GIST` y políticas `ROW LEVEL SECURITY`, junto con **`Testcontainers.Redis`** (`redis:7-alpine`).
* **Batería mínima verificada contra contenedor real**:
  1. **Prueba de fuego RLS Cross-Tenant**: Se insertan vehículos, conductores y puntos GPS para `Concesionaria_A` y `Concesionaria_B`. Autenticándose como `ConcessionaireAdmin` de `A`, se verifica que tanto consultas EF Core como un `SELECT * FROM fleet.vehicles` crudo devuelvan únicamente filas de `A`, y que un `UPDATE`/`DELETE` sobre un ID de `B` afecte `0` filas o sea rechazado por RLS.
  2. **Prueba jurisdiccional Municipal**: Un usuario `MunicipalAuthority` de Toluca solo visualiza unidades y alertas cuyas rutas intersectan el polígono de Toluca, y recibe `0` resultados para rutas exclusivas de Ecatepec o Nezahualcóyotl.
  3. **Precisión PostGIS real**: Ejecución real de `ST_DWithin` (unidad a 65 m dentro del buffer de 80 m = en ruta; unidad a 110 m durante 4 muestras = alerta de desvío), `ST_Covers` en geocercas de terminal y búsqueda KNN (`<->`) de paradas cercanas a coordenadas ciudadanas.
  4. **Inmutabilidad de Auditoría**: Verificación de que un `UPDATE` o `DELETE` ejecutado con credenciales de aplicación sobre `audit.immutable_events` lance excepción de PostgreSQL.

#### Nivel 3 — Pruebas de Contrato OpenAPI y Esquemas TypeScript Compartidos
* El backend genera en tiempo de compilación el documento canónico `openapi.v1.json` (OpenAPI 3.1).
* Validación con **`Spectral`**: falla el build si existe algún endpoint sin definición de esquema de respuesta, sin códigos `401/403/429` documentados o sin esquema de seguridad explícito (salvo lista blanca declarada de endpoints ciudadanos públicos).
* Generación automática de clientes/tipos TypeScript (`openapi-typescript`) y validación `tsc --noEmit` en Frontend y Mobile dentro del mismo pipeline para detectar al instante cualquier ruptura de contrato (*contract drift*).

#### Nivel 4 — Pruebas de Carga, Estrés y Difusión en Tiempo Real (`k6`)
Se ejecutan escenarios reproducibles en `k6` (HTTP + WebSockets/SignalR) simulando la carga metropolitana del Estado de México:

* **Perfil de Carga Exigido**:
  * **Escenario A — Operación Sostenida**: **1,000 unidades** activas enviando telemetría firmada cada **5 segundos** (`200 req/s` de escritura continua con validación cinemática y espacial) + **3,000 conexiones SignalR** activas recibiendo actualizaciones por ruta.
  * **Escenario B — Hora Pico Metropolitana**: Escalamiento gradual a **5,000 unidades** concurrentes reportando cada **5 segundos** (`1,000 req/s` constantes de escritura) + **15,000 suscriptores SignalR** concurrentes (ciudadanos en rutas de alta demanda + operadores de Centro de Control) + `500 req/s` de consultas REST ciudadanas de rutas/paradas/ETA.
  * **Escenario C — Reconexión en Ráfaga (*Backfill Storm*)**: Microcorte simulado de red celular donde 1,000 unidades reconectan en una ventana de 30 segundos enviando lotes acumulados de 12 puntos cada una.

```javascript
// Umbrales bloqueantes (thresholds) exigidos en la suite k6
export const options = {
  thresholds: {
    'http_req_failed{endpoint:telemetry_ingest}': ['rate<0.001'],     // < 0.1% errores
    'http_req_duration{endpoint:telemetry_ingest}': ['p(95)<120', 'p(99)<250'],
    'http_req_duration{endpoint:public_eta}': ['p(95)<150', 'p(99)<300'],
    'ws_connecting': ['p(95)<400'],
    'signalr_broadcast_latency_ms': ['p(95)<800', 'p(99)<1500'],      // Ingesta -> Push cliente
  },
};
```

#### Nivel 5 — Pruebas E2E y Accesibilidad Gubernamental (`Playwright` + `axe-core`)
* **Flujos E2E obligatorios en navegadores reales** (Desktop y móvil responsivo):
  1. Ciudadano anónimo abre mapa público, busca ruta, consulta paradas cercanas y observa arribo/ETA sin que se solicite login ni se bloqueen funciones esenciales.
  2. Inicio de sesión con MFA en portal de `ConcessionaireAdmin`, alta de unidad/turno y comprobación de que cambiar manualmente un UUID en la URL hacia otra empresa devuelve `404/403` limpio sin fuga de datos.
  3. Consola de `ControlCenterOperator` (SEMOV): recepción en vivo de alerta de desvío de derrotero y botón de pánico, acusando recibo con registro en bitácora de auditoría.
* **Accesibilidad WCAG 2.1 Nivel AA (`@axe-core/playwright`)**:
  * Escaneo automatizado en cada vista y estado modal (claro/alto contraste): **0 violaciones `critical` o `serious`**.
  * Contraste tipográfico mínimo `4.5:1` (`3:1` en elementos gráficos/controles UI), navegación íntegra por teclado (`Tab`, foco visible, trampas de foco evitadas), respeto a `prefers-reduced-motion` y **vista tabular/textual accesible sincronizada** junto al lienzo WebGL/mapa para que personas usuarias de lectores de pantalla consulten rutas, paradas y próximos arribos en igualdad de condiciones.

---

### 4.2 Verificación Automatizada: Cero Secretos Expuestos y Cero Marcas o Rastros No Autorizados

Antes de permitir cualquier fusión a `main`, el pipeline de auditoría independiente ejecuta cuatro controles deterministas:

1. **Escaneo de Secretos en Código e Historial Git**:
   * Ejecución bloqueante de **`gitleaks detect --source . -v`** (sobre historial completo de commits) y **`trufflehog filesystem . --fail`**.
   * Rechazo inmediato ante presencia de cadenas de conexión con credenciales reales, claves privadas PEM/PFX, secretos JWT, tokens de proveedores de mapas, claves cloud o archivos `.env` versionados (solo se admite `.env.example` con valores ficticios explícitos `<REQUIRED_FROM_VAULT>`).

2. **Higiene de Código, Metadatos, Commits y UI (Cero Marcas de Agua ni Rastros de Herramientas Generativas)**:
   * Ningún archivo de código fuente, comentario, mensaje de commit, cabecera HTTP, metadato HTML/OpenGraph, activo SVG/PDF ni texto visible de interfaz puede contener atribuciones, firmas promocionales, enlaces o trailers automatizados de asistentes externos, ni contenido sin terminar.
   * El siguiente verificador se ejecuta como *step* obligatorio en CI y como hook `pre-push`:

```bash
#!/usr/bin/env bash
set -euo pipefail

echo "[QA-GATE] 1/3 Verificando ausencia de secretos expuestos..."
gitleaks detect --source . --redact --exit-code 1

echo "[QA-GATE] 2/3 Verificando mensajes de commit y metadatos de autoría..."
# Bloquea trailers o menciones de coautoría automatizada / generadores externos en el rango de commits
FORBIDDEN_COMMIT_PATTERN='(Co-Authored-By:.*(noreply@|bot|assistant|llm|codegen)|Generated (by|with) )'
if git log -n 50 --format="%B" | grep -E -i "$FORBIDDEN_COMMIT_PATTERN"; then
  echo "ERROR: Se detectaron metadatos o firmas automatizadas no permitidas en el historial de commits."
  exit 1
fi

echo "[QA-GATE] 3/3 Verificando árbol de código, comentarios, metadatos HTML y textos UI..."
# Bloquea marcas promocionales, meta generator ajenos, placeholders inconclusos y mocks prohibidos en tests espaciales
FORBIDDEN_SOURCE_PATTERN='(<meta[^>]+name=["'\'']generator["'\'']|lorem ipsum|TODO_REPLACE_ME|UseInMemoryDatabase)'
if git grep -I -E -i "$FORBIDDEN_SOURCE_PATTERN" -- ':!scripts/qa-hygiene-check.sh'; then
  echo "ERROR: Se detectaron marcas no autorizadas, placeholders sin resolver o base de datos InMemory prohibida."
  exit 1
fi

echo "[QA-GATE] Verificación superada sin hallazgos."
```

3. **Seguridad Estática y Cadena de Suministro (SAST / SCA / Contenedores)**:
   * `.NET`: `dotnet build -warnaserror`, analizadores Roslyn de seguridad (`SecurityCodeScan`) y `dotnet list package --vulnerable --include-transitive`.
   * `Frontend / Mobile`: `npm audit --audit-level=high`, `eslint-plugin-security` y verificación de `package-lock.json` inmutable (`npm ci`).
   * `Contenedores`: Escaneo con **`Trivy`** sobre las imágenes finales (`.NET runtime chiseled / non-root`), bloqueando el despliegue ante cualquier CVE `CRITICAL` o `HIGH` con parche disponible.

---

## 5. Registro Maestro de Riesgos (*Master Risk Register*)

Escala de valoración: **Probabilidad** (`Baja`, `Media`, `Alta`) × **Impacto** (`Medio`, `Alto`, `Crítico`). Todo riesgo con impacto `Crítico` o combinación `Alta × Alto` cuenta con controles preventivos en diseño y plan de contingencia operativo probado.

| ID | Categoría | Descripción del Riesgo | Prob. | Impacto | Nivel | Estrategia de Mitigación (Preventiva) | Plan de Contingencia (Reactivo) |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| **R-01** | **Técnico** | **Saturación de escritura y CPU en PostgreSQL/PostGIS** por ingesta sostenida de 5,000+ unidades cada 5 s combinada con consultas espaciales concurrentes. | Media | Crítico | **Crítico** | Estado caliente y filtro cinemático previo en Redis; inserción en PostgreSQL mediante lotes asíncronos (*batch COPY / Channel queue* cada 1–2 s); geometrías de rutas cacheadas/preindexadas con `GIST`; particionamiento mensual de `telemetry_points` y réplicas de lectura para reportes históricos. | Desacoplamiento temporal mediante cola persistente (Redis Streams); degradación controlada que prioriza mantener estado en vivo en Redis + mapa ciudadano mientras el *worker* drena la cola hacia PostgreSQL sin perder paquetes. |
| **R-02** | **Técnico** | **Tormenta de difusión (*Fan-out Storm*) en SignalR** durante horas pico o contingencias viales con decenas de miles de ciudadanos conectados simultáneamente. | Media | Alto | **Alto** | Suscripción segmentada por grupos de ruta (`route:{id}`) o celdas espaciales visibles en viewport, nunca *broadcast* global; *throttling* de publicación pública a intervalos agregados de 3–5 s con payloads compactos (MessagePack / JSON mínimo) y *backplane* Redis particionado. | Activación automática de modo de alta demanda (*adaptive degradation*): conmutación transparente de clientes ciudadanos anónimos a *polling* cacheado en CDN/Edge cada 10 s, reservando canales WebSocket de baja latencia para Centros de Control (SEMOV/C5) y supervisores. |
| **R-03** | **Técnico** | **Caída o pérdida de estado en clúster Redis**, afectando validación cinemática, caché de ETA, *rate-limiting* y detección de latido. | Baja | Crítico | **Alto** | Despliegue de Redis en alta disponibilidad (Primario + Réplica multi-zona con *failover* automático y persistencia AOF cada segundo); políticas de memoria `volatile-lru` separando instancias/bases lógicas de sesiones/seguridad respecto de caché efímero. | *Circuit breaker* en API: ante indisponibilidad de Redis > 3 s, la validación de tokens opera localmente por firma criptográfica JWT, la ingesta persiste directo en cola local/BD y el último punto válido se hidrata bajo demanda desde la partición activa de PostgreSQL. |
| **R-04** | **Operativo en Campo** | **Sabotaje deliberado en ruta por operadores** (apagado de GPS, Modo Avión, revocación de permisos, cierre forzado de app o desconexión de energía para operar fuera de control). | Alta | Crítico | **Crítico** | *Foreground Service* persistente en turno activo; captura explícita de eventos de sistema (`GPS_DISABLED`, `PERMISSION_REVOKED`, nivel de batería); monitor de latido en servidor que distingue corte deliberado de baja batería; vinculación del cumplimiento de telemetría a las métricas de supervisión de SEMOV y liquidación interna del concesionario. | Disparo inmediato de alerta `SABOTAGE_GPS_DISABLED` o `VEHICLE_DARK_CRITICAL` al `FleetSupervisor` y tablero SEMOV; retiro automático de la unidad del cálculo público de ETA para no afectar al ciudadano; generación de expediente auditable con último punto y estado del equipo para sanción operativa. |
| **R-05** | **Operativo en Campo** | **Zonas de sombra celular o red 3G/4G intermitente** en municipios periféricos, cañones urbanos o tramos carreteros del Edomex, causando huecos de rastreo y falsas alertas de desvío/abandono. | Alta | Alto | **Alto** | Almacenamiento local cifrado (SQLCipher) en la app del conductor con reintento exponencial y sincronización en lote ordenado al recuperar señal (`is_backfilled = true`, reloj monotónico); cartografía en PostGIS de polígonos de baja cobertura (`coverage_dead_zones`) para suprimir falsos positivos de sabotaje. | Mientras la unidad atraviesa un polígono de sombra conocido, la interfaz ciudadana muestra estado *"Tramo con cobertura limitada — ETA estimado por velocidad histórica del corredor"* y reanuda posición exacta en cuanto entra el primer paquete tras la zona de sombra. |
| **R-06** | **Operativo en Campo** | **Heterogeneidad extrema de smartphones de bajo costo** (baterías degradadas, chips GPS con alto error *multipath* y cierre agresivo de procesos en segundo plano por capas OEM). | Alta | Medio | **Alto** | Perfil de consumo energético optimizado (muestreo adaptativo cuando la unidad está detenida en terminal verificada); asistente guiado en app para excluir optimización agresiva de batería por fabricante; filtro de precisión horizontal (`accuracy > 50 m` descartado para alertas de desvío) y suavizado Kalman/map-matching ligero. | Modo diagnóstico remoto por dispositivo visible para la concesionaria (tasa de cierres OEM, salud de batería, calidad media de señal GPS) para exigir reemplazo de equipo defectuoso o instalación de cargador vehicular fijo de 12V/24V en la unidad. |
| **R-07** | **Seguridad y Fraude** | **Suplantación de ubicación (*Fake GPS*, emuladores, root o inyección de paquetes API)** para simular vueltas completas y cumplimiento de frecuencia sin operar la unidad. | Alta | Crítico | **Crítico** | Defensa multicapa: detección `isMockLocation` / `isSimulatedBySoftware`, Play Integrity / App Attest, clave privada en Hardware Keystore firmando lotes, contraste GPS vs. energía inercial IMU y motor cinemático en servidor (velocidad, aceleración y entropía de precisión). | Cuarentena automática de la telemetría fraudulenta (no cuenta como vuelta cumplida ni se muestra al ciudadano); alerta de fraude `TELEMETRY_SPOOFING_SUSPECTED` a SEMOV y `ConcessionaireAdmin`; suspensión preventiva del `device_id` comprometido exigiendo reenrolamiento presencial supervisado. |
| **R-08** | **Seguridad y Fraude** | **Acceso cruzado a datos entre empresas concesionarias competidoras (*Cross-Tenant Leak* / BOLA)** exponiendo tamaño real de flota activa, frecuencias u operadores. | Baja | Crítico | **Alto** | Triple barrera obligatoria: claims `tenant_id` inmutables en JWT + filtros globales/interceptores en EF Core + `FORCE ROW LEVEL SECURITY` en PostgreSQL verificado en cada PR mediante `Testcontainers` reales. | Revocación global inmediata de sesiones ante detección de anomalía de acceso; bloqueo del endpoint afectado vía WAF/feature flag; auditoría forense sobre `audit.immutable_events` para identificar alcance exacto y notificación legal conforme a protocolo de brechas. |
| **R-09** | **Seguridad y Fraude** | **Compromiso de cuentas privilegiadas gubernamentales o administrativas** (phishing, robo de sesión o abuso interno para borrar evidencias de infracción). | Media | Crítico | **Crítico** | MFA resistente a phishing (WebAuthn/FIDO2) obligatorio; JWT de 5 min + rotación de Refresh Tokens con detección de reutilización; principio de mínimo privilegio (ningún operador puede editar/borrar `audit.immutable_events`); requerimiento de doble control o justificación auditada en acciones críticas. | Botón de revocación instantánea de identidad y familia de tokens en Redis; aislamiento de la cuenta afectada; verificación criptográfica de la cadena SHA-256 contra la copia inmutable WORM para restaurar y certificar la integridad total de los registros históricos. |
| **R-10** | **Regulatorio / Legal** | **Incumplimiento de LGPDPPSO / LPDPPSOEMyM o LFPDPPP**, por rastreo de operadores fuera de turno, falta de avisos/EIPDP o recolección excesiva de ubicación ciudadana. | Baja | Crítico | **Alto** | Privacidad por diseño: app ciudadana 100% funcional en modo anónimo y sin permisos de ubicación en segundo plano; bloqueo técnico duro en servidor que rechaza GPS de operadores con turno cerrado; cifrado AES-256-GCM de PII; Documento de Seguridad, EIPDP y flujo formal de Derechos ARCO. | Activación del protocolo de atención a vulneraciones de seguridad de datos personales (contención técnica inmediata, dictamen de impacto, notificación documentada a titulares afectados y a Transparencia Mexiquense / SABG según corresponda dentro de los plazos normativos). |
| **R-11** | **Regulatorio / Operativo** | **Impugnación legal o resistencia gremial de concesionarios** cuestionando la validez técnica de alertas de desvío o incumplimiento de servicio emitidas por la plataforma. | Alta | Alto | **Alto** | Histéresis conservadora anti-falsos positivos (múltiples muestras consecutivas + filtro de precisión HDOP/metros + exclusión automática de desvíos viales autorizados y zonas de sombra); preservación firmada de trazas crudas con metadatos de precisión y cadena de custodia hash SHA-256. | Emisión de paquete probatorio auditable por incidente (traza cruda firmada, margen de incertidumbre GPS en metros, estado de sensores del dispositivo y superposición cartográfica con el derrotero oficial autorizado en Gaceta/SEMOV) más flujo formal de aclaración con evidencia. |
| **R-12** | **Regulatorio / Contratación Pública** | **Auditorías de fiscalización (Secretaría de la Contraloría / OSFEM), cambios de administración municipal trianual o riesgo de dependencia tecnológica (*vendor lock-in*)**. | Media | Alto | **Alto** | Uso de estándares abiertos (PostgreSQL/PostGIS, OpenAPI 3.1, exportación GTFS / GTFS-Realtime estándar, OIDC); separación limpia de jurisdicciones municipales mediante catálogos configurables sin recompilar; bitácoras inmutables listas para compulsa por órganos fiscalizadores. | Procedimiento documentado de transición administrativa municipal (revocación en bloque de credenciales de administración saliente y aprovisionamiento MFA de entrante en < 2 horas) y capacidad de exportación íntegra de datos soberanos del Estado en formatos abiertos estándar. |
| **R-13** | **Financiero / Mapas** | **Explosión impredecible de costos por consumo de APIs comerciales de mapas, teselas (*tiles*) y ruteo** ante adopción masiva ciudadana o picos mediáticos. | Alta | Alto | **Alto** | Arquitectura cartográfica desacoplada basada en **MapLibre GL JS / Native** con teselas vectoriales autohospedadas o servidas vía CDN con caché agresivo (OpenStreetMap / Protomaps PMTiles para el recorte geográfico del Estado de México y ZMVM); cálculo de ETA propio sobre grafos de ruta en PostGIS/Redis sin invocar APIs externas de matriz de tráfico por usuario. | Cuotas duras de presupuesto (*hard spend caps*) en cualquier geocodificador externo secundario y conmutación automática a motor local de búsqueda de paradas/colonias indexado en PostgreSQL (`pg_trgm` + PostGIS) con costo marginal cercano a cero por consulta. |
| **R-14** | **Financiero / Cloud** | **Crecimiento exponencial de costos de almacenamiento SSD, IOPS y transferencia de salida (*egress*)** por acumulación de cientos de millones de registros GPS al mes. | Media | Medio | **Medio** | Particionamiento temporal nativo en PostgreSQL; compresión de payloads; ciclo de vida automatizado: 90 días en almacenamiento rápido -> agregación estadística para planeación urbana y archivo comprimido Parquet/Zstandard en almacenamiento frío de bajo costo para histórico regulatorio. | Ejecución anticipada de políticas de archivo frío de particiones antiguas (`DETACH PARTITION` + exportación comprimida verificada) y ajuste dinámico de frecuencia de muestreo en unidades estacionadas en base/terminal (de 5 s a 60 s mientras velocidad = 0 dentro de geocerca de terminal). |
| **R-15** | **Financiero / Seguridad** | **Scraping masivo automatizado o ataque DDoS de capa 7** contra los endpoints públicos ciudadanos que dispare el autoescalado cloud (*Denial of Wallet*). | Media | Alto | **Alto** | Caché en borde (CDN / Redis) de 3 a 5 segundos para respuestas públicas idénticas por ruta (absorbiendo miles de lecturas sin tocar PostgreSQL); WAF con protección L7, *rate-limiting* por IP/ASN, límite superior duro (*max replicas cap*) en autoescalado con alerta presupuestaria al 50%, 75% y 90%. | Activación de reglas estrictas en WAF/CDN (bloqueo de ASNs de centros de datos no autorizados que hagan scraping agresivo, servicio exclusivo de snapshots estáticos de rutas/posiciones desde caché Edge cada 10 s protegiendo al 100% la base de datos operativa). |

---

## Resumen de Criterios de Aceptación para Auditoría de Entrega

1. **Aislamiento verificado**: Ninguna tabla multi-tenant entra a producción sin `FORCE ROW LEVEL SECURITY` probado en `Testcontainers` con intentos reales de lectura y escritura cruzada.
2. **Integridad GPS operativa**: Todo punto con bandera `mock`, firma de dispositivo inválida o cinemática físicamente imposible es aislado en cuarentena forense antes de tocar vistas ciudadanas o métricas de cumplimiento.
3. **Cumplimiento legal mexicano**: Operación anónima garantizada al ciudadano sin rastreo en segundo plano; rastreo laboral del operador técnicamente bloqueado fuera de turno activo; bitácora `append-only` encadenada con `SHA-256` alineada con **LGPDPPSO / LPDPPSOEMyM** (Transparencia Mexiquense — Secretaría de la Contraloría) y **LFPDPPP** (Secretaría Anticorrupción y Buen Gobierno).
4. **Calidad e higiene sin excepciones**: Pipeline bloqueante con pruebas unitarias, integración real PostGIS/Redis, contrato OpenAPI, carga `k6` (hasta 5,000 unidades @ 5 s), accesibilidad `axe-core` WCAG 2.1 AA, cero secretos expuestos y cero marcas de agua o rastros promocionales automatizados.

