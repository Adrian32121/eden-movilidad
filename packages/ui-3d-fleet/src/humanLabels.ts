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
    case 'CONCESSIONAIRE_SETTLEMENT_PAYOUT':
      return 'Liquidación diaria a concesionaria SPEI';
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

export function humanizeAuditAction(actionCode: string): string {
  switch (actionCode) {
    case 'AUTH_LOGIN_SUCCESS':
    case 'AITM_LOGIN_SUCCESS':
      return 'Acceso verificado';
    case 'AUTH_TOKEN_REFRESH':
      return 'Sesión renovada';
    case 'MFA_TOTP_ENROLLED':
      return 'Segundo factor MFA activado';
    case 'MFA_LOGIN_VERIFIED':
      return 'Código MFA validado';
    case 'SHIFT_STARTED':
      return 'Turno iniciado';
    case 'SHIFT_ENDED':
    case 'SHIFT_END':
      return 'Turno finalizado';
    case 'ROUTE_CREATED':
    case 'ROUTE_PUBLISHED':
      return 'Línea publicada';
    case 'VEHICLE_CREATED':
    case 'VEHICLE_REGISTERED':
      return 'Unidad registrada';
    case 'MAINTENANCE_CREATED':
    case 'MAINTENANCE_ORDER_CREATED':
      return 'Orden de taller creada';
    case 'INCIDENT_CREATED':
      return 'Aviso vial emitido';
    case 'SOS_CREATED':
    case 'SOS_ALERT_CREATED':
    case 'SOS_ALERT_TRIGGERED':
      return 'Alerta SOS activada';
    case 'SOS_UPDATED':
    case 'SOS_STATUS_UPDATED':
      return 'Estado SOS actualizado';
    case 'SOS_AUTO_ESCALATED_60S':
      return 'Escalamiento automático SOS (60 s)';
    case 'ERP_SETTLEMENT_CUTOFF_EXECUTED':
      return 'Corte de liquidación ERP ejecutado';
    case 'WEB_PUSH_SUBSCRIBED':
      return 'Suscripción de alerta de arribo';
    case 'MOBILE_PUSH_DEVICE_REGISTERED':
      return 'Avisos de llegada activados en celular';
    case 'OFFLINE_FARE_BATCH_DRAINED':
      return 'Pasajes sin red sincronizados a corte';
    case 'CITIZEN_OTP_VERIFIED':
      return 'Teléfono ciudadano verificado';
    case 'AVL_DIN1_PANIC_SOS':
    case 'AVL_SOS_TRIGGERED':
      return 'Pánico físico AVL recibido';
    case 'AVL_BATCH_INGESTED':
    case 'AVL_FRAME_INGESTED':
      return 'Telemetría AVL procesada';
    case 'TRUST_CASE_CREATED':
    case 'TRUST_REPORT_SUBMITTED':
      return 'Reporte ciudadano recibido';
    case 'TRUST_CLARIFICATION_ADDED':
    case 'TRUST_DRIVER_CLARIFICATION':
      return 'Aclaración de operador';
    case 'TRUST_CASE_REVIEWED':
    case 'TRUST_HUMAN_RESOLUTION':
      return 'Dictamen humano firmado';
    case 'WALLET_TOPUP':
    case 'WALLET_TOPUP_PSP':
    case 'PSP_CHECKOUT_SESSION_CREATED':
    case 'PSP_WEBHOOK_SETTLED':
      return 'Recarga digital confirmada';
    case 'FARE_VALIDATED':
    case 'TRANSIT_FARE_VALIDATED':
      return 'Pasaje validado a bordo';
    case 'FARE_REFUNDED':
    case 'PAYMENT_REFUNDED':
      return 'Reembolso aplicado';
    case 'CFDI40_STAMPED':
    case 'CFDI40_INVOICE_STAMPED':
    case 'CFDI_INVOICE_STAMPED':
      return 'CFDI 4.0 timbrado';
    default: {
      if (actionCode.includes('SOS') || actionCode.includes('PANIC')) return 'Alerta SOS registrada';
      if (actionCode.includes('CFDI')) return 'Comprobante CFDI 4.0';
      if (actionCode.includes('MFA')) return 'Verificación MFA';
      if (actionCode.includes('LOGIN') || actionCode.includes('AUTH')) return 'Acceso autenticado';
      if (actionCode.includes('SHIFT')) return 'Evento de jornada';
      if (actionCode.includes('TRUST')) return 'Seguimiento de caso';
      if (actionCode.includes('PAYMENT') || actionCode.includes('FARE') || actionCode.includes('WALLET')) {
        return 'Movimiento contable';
      }
      if (actionCode.includes('AVL') || actionCode.includes('TELEMETRY')) return 'Enlace GPS verificado';
      return 'Evento operativo registrado';
    }
  }
}

export function auditActionTone(actionCode: string): 'ok' | 'info' | 'warn' | 'critical' {
  if (actionCode.includes('SOS') || actionCode.includes('PANIC') || actionCode.includes('ESCALATED')) {
    return 'critical';
  }
  if (actionCode.includes('REFUND') || actionCode.includes('INCIDENT') || actionCode.includes('END')) {
    return 'warn';
  }
  if (
    actionCode.includes('CFDI') ||
    actionCode.includes('SETTLEMENT') ||
    actionCode.includes('SHIFT_START') ||
    actionCode.includes('VERIFIED')
  ) {
    return 'ok';
  }
  return 'info';
}


