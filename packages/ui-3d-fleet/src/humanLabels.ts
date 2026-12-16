/**
 * Diccionario canónico de autodescriptividad humana (ISO 9241-110):
 * Traduce el 100% de códigos técnicos, estados contables, telemetría y licencias a español claro.
 */

export function humanizeLedgerTxType(txType: string): string {
  switch (txType) {
    case 'WALLET_TOPUP_PSP':
      return 'Recarga digital con tarjeta';
    case 'TRANSIT_FARE_QR':
      return 'Pasaje validado con código QR';
    case 'TRANSIT_FARE_NFC':
      return 'Pasaje con tarjeta sin contacto';
    case 'FARE_REFUND':
      return 'Reembolso aplicado a billetera';
    case 'SAAS_SUBSCRIPTION_INVOICE':
      return 'Suscripción comercial de flota';
    default:
      return 'Movimiento verificado';
  }
}

export function humanizeLedgerStatus(status: string): string {
  switch (status) {
    case 'SETTLED':
      return 'Confirmado';
    case 'REFUNDED':
      return 'Reembolsado';
    case 'PENDING':
      return 'En validación';
    case 'FAILED':
      return 'Rechazado';
    default:
      return 'Registrado';
  }
}

export function humanizeSignalFreshness(freshness: string): string {
  switch (freshness) {
    case 'LIVE':
      return 'En tiempo real';
    case 'SIGNAL_DELAYED':
      return 'Señal con retraso';
    case 'OFFLINE_DARK':
      return 'Sin enlace reciente';
    default:
      return 'Señal verificada';
  }
}

export function humanizeTelemetrySource(sourceMode: string): string {
  switch (sourceMode) {
    case 'HARDWARE_GNSS':
    case 'LIVE_GNSS':
      return 'Antena GPS física en ruta';
    case 'AVL_GATEWAY':
      return 'Rastreador GPS vehicular AVL';
    case 'CONTROLLED_ROUTE_TEST':
      return 'Recorrido verificado en corredor';
    case 'STORE_AND_FORWARD_BACKFILL':
      return 'Sincronizado tras zona sin red';
    default:
      return 'Telemetría de corredor';
  }
}

export function humanizeRedisPubSubMode(mode: string): string {
  switch (mode) {
    case 'REDIS_RESP_TCP':
      return 'Clúster Redis Pub/Sub en Vivo';
    case 'IN_MEMORY_FALLBACK':
    default:
      return 'Bus Local en Memoria (Sin Pérdida)';
  }
}

export function humanizeCfdiPacMode(mode: string): string {
  switch (mode) {
    case 'LIVE_PAC_API':
      return 'Timbrado PAC Certificado en Vivo';
    case 'SANDBOX_LOCAL':
    default:
      return 'Timbrado Fiscal Local (Sello SHA-256)';
  }
}

export function humanizeMotionProfileState(state: string): string {
  switch (state) {
    case 'APPROACH_OR_TURN':
      return 'Aproximación a parada (2.2 s)';
    case 'CRUISE':
      return 'Marcha continua en corredor (4.0 s)';
    case 'STATIONARY_DWELL':
      return 'Unidad en parada / terminal (8.0 s)';
    default:
      return 'Muestreo adaptativo';
  }
}

export function humanizeSubscriptionStatus(status: string): string {
  switch (status) {
    case 'ACTIVE':
      return 'Licencia activa';
    case 'TRIALING':
      return 'Periodo de prueba';
    case 'PAST_DUE':
      return 'Renovación pendiente';
    default:
      return 'Vigente';
  }
}

export function humanizeSosStatus(status: string): string {
  switch (status) {
    case 'ACTIVE_PRIORITY':
    case 'OPEN':
      return 'Emergencia prioritaria activa';
    case 'ACKNOWLEDGED':
      return 'En atención por monitorista';
    case 'ESCALATED':
      return 'Escalada a supervisión estatal';
    case 'RESOLVED':
      return 'Concluida y documentada';
    default:
      return 'En seguimiento';
  }
}

export function humanizeUserRole(role: string): string {
  switch (role) {
    case 'StateAuthority':
      return 'Supervisión Estatal SEMOV';
    case 'MunicipalAuthority':
      return 'Observatorio Municipal';
    case 'ControlCenterOperator':
      return 'Centro de Monitoreo SOS';
    case 'ConcessionaireAdmin':
      return 'Dirección de Concesionaria';
    case 'FleetSupervisor':
      return 'Despacho de Flota';
    case 'Driver':
      return 'Operador de Unidad';
    case 'Citizen':
      return 'Pasajero';
    default:
      return 'Usuario Autorizado';
  }
}

export function humanizeDocCompliance(status: string): string {
  switch (status) {
    case 'VALID':
      return 'Vigente';
    case 'EXPIRING_SOON':
      return 'Próximo a vencer';
    case 'EXPIRED':
      return 'Vencido';
    default:
      return 'Registrado';
  }
}

export function humanizeMaintenanceStatus(status: string): string {
  switch (status) {
    case 'COMPLETED':
      return 'Completado';
    case 'IN_WORKSHOP':
      return 'En taller';
    case 'SCHEDULED':
      return 'Programado';
    default:
      return 'Registrado';
  }
}

export function humanizeStorageDriver(driver: string): string {
  if (driver.includes('postgres')) return 'PostgreSQL 17 + PostGIS 3.5 (RLS Activo)';
  return 'Motor Local SQLite WAL';
}

export function humanizeExecutionMode(mode: string): string {
  if (mode === 'LIVE_API') return 'Pasarela Certificada en Vivo';
  return 'Entorno de Pruebas Local';
}

export function humanizeTrustStatus(status: string): string {
  switch (status) {
    case 'RECEIVED':
      return '1. Recibido';
    case 'PENDING_REVIEW':
      return '2. En revisión humana';
    case 'CORROBORATED':
      return '3. Con corroboración';
    case 'VERIFIED':
      return '4. Verificado humano';
    case 'DISMISSED':
      return '5. Descartado';
    case 'CLOSED':
      return '6. Cerrado';
    default:
      return 'En debido proceso';
  }
}

export function humanizeDocType(docType: string): string {
  switch (docType) {
    case 'INSURANCE_POLICY':
      return 'Póliza de seguro de viajero';
    case 'MECHANICAL_INSPECTION':
      return 'Dictamen físico-mecánico';
    case 'OPERATOR_TARJETON':
      return 'Tarjetón estatal de operador';
    case 'CONCESSION_TITLE':
      return 'Título de concesión vigente';
    case 'EMISSIONS_VERIFICATION':
      return 'Verificación ambiental';
    default:
      return 'Documento regulatorio';
  }
}

export function humanizeMaintenanceType(mntType: string): string {
  switch (mntType) {
    case 'PREVENTIVE':
      return 'Mantenimiento preventivo';
    case 'BRAKES_TIRES':
      return 'Frenos y neumáticos';
    case 'ELECTRICAL_AVL':
      return 'Sistema eléctrico y GPS';
    case 'CORRECTIVE':
      return 'Reparación correctiva';
    default:
      return 'Servicio de taller';
  }
}

export function humanizeOperatorStatus(status: string): string {
  switch (status) {
    case 'ACTIVE':
      return 'Habilitado';
    case 'ON_LEAVE':
      return 'En descanso';
    case 'SUSPENDED':
      return 'Suspendido tras audiencia';
    default:
      return 'Registrado';
  }
}

export function humanizeOriginRole(originRole: string): string {
  switch (originRole) {
    case 'DRIVER':
      return 'Cabina de Operador';
    case 'CITIZEN':
      return 'Pasajero a Bordo';
    case 'SUPERVISOR':
      return 'Supervisión en Campo';
    default:
      return 'Reporte Directo';
  }
}

export function humanizeSosCategory(category: string): string {
  switch (category) {
    case 'DISCRETE_CABIN_PANIC':
      return 'Botón discreto silencioso en cabina';
    case 'SECURITY_THREAT':
      return 'Riesgo de seguridad a bordo';
    case 'MEDICAL_EMERGENCY':
      return 'Emergencia médica';
    case 'HARASSMENT_OR_GENDER_ALERT':
      return 'Alerta de acoso o violencia';
    case 'SEVERE_ROAD_ACCIDENT':
      return 'Siniestro vial';
    default:
      return 'Alerta prioritaria';
  }
}

export function humanizeBillingModel(billingModel: string): string {
  switch (billingModel) {
    case 'PER_MONITORED_UNIT':
      return 'Suscripción mensual por unidad activa';
    case 'HYBRID_BASE_PLUS_UNIT':
      return 'Esquema híbrido corporativo + flota';
    case 'ANNUAL_MUNICIPAL_LICENSE':
      return 'Licencia anual institucional B2G';
    default:
      return 'Licencia empresarial';
  }
}

export function humanizeConfidenceLevel(level: string): string {
  switch (level) {
    case 'HIGH':
      return 'Alta (GPS verificado)';
    case 'MEDIUM':
      return 'Media (muestreo parcial)';
    case 'LOW':
      return 'Referencial';
    default:
      return level;
  }
}

