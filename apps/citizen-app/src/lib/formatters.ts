import type {
  EdomexRegionCode,
  LocalCommercialPromotion,
  OccupancyLevel,
  SignalFreshness,
  TransitMode,
  TrustCaseStatus,
} from '@eden/contracts';

export function formatMxn(amountPesos: number): string {
  if (amountPesos <= 0) return 'Gratuito ($0.00 MXN)';
  return `$${amountPesos.toFixed(2)} MXN`;
}

export function formatMinorMxn(amountMinorMxn: number): string {
  const pesos = amountMinorMxn / 100;
  return `$${pesos.toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} MXN`;
}

export function formatDistanceMeters(meters: number): string {
  const rounded = Math.max(0, Math.round(meters));
  if (rounded < 1000) {
    return `${rounded} m`;
  }
  return `${(rounded / 1000).toFixed(1)} km`;
}

export function formatEtaSeconds(etaSeconds: number): string {
  if (etaSeconds <= 45) return 'Llegando (< 1 min)';
  const mins = Math.max(1, Math.round(etaSeconds / 60));
  return `${mins} min`;
}

export function formatAgeSeconds(recordedAtIso: string, nowMs = Date.now()): {
  seconds: number;
  label: string;
} {
  const parsed = Date.parse(recordedAtIso);
  if (Number.isNaN(parsed)) {
    return { seconds: 0, label: 'hace instantes' };
  }
  const sec = Math.max(0, Math.round((nowMs - parsed) / 1000));
  if (sec < 60) {
    return { seconds: sec, label: `hace ${sec} s` };
  }
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (mins < 60) {
    return { seconds: sec, label: `hace ${mins}m ${remSec}s` };
  }
  const hours = Math.floor(mins / 60);
  return { seconds: sec, label: `hace ${hours} h` };
}

export function computeEffectiveFreshness(
  serverFreshness: SignalFreshness,
  recordedAtIso: string,
  nowMs = Date.now(),
): SignalFreshness {
  const { seconds } = formatAgeSeconds(recordedAtIso, nowMs);
  if (serverFreshness === 'OFFLINE_DARK' || seconds > 150) return 'OFFLINE_DARK';
  if (serverFreshness === 'SIGNAL_DELAYED' || seconds > 30) return 'SIGNAL_DELAYED';
  return 'LIVE';
}

export const REGION_LABELS: Record<EdomexRegionCode, { short: string; full: string }> = {
  ZMVM_ORIENTE: { short: 'ZMVM Oriente', full: 'ZMVM Oriente y Volcanes' },
  ZMVM_NORPONIENTE: { short: 'Norponiente', full: 'ZMVM Norponiente' },
  ZMVM_NORTE: { short: 'Norte / AIFA', full: 'ZMVM Norte y Cuenca AIFA' },
  VALLE_TOLUCA: { short: 'Valle de Toluca', full: 'Valle de Toluca (ZMVT)' },
  NORTE_ATLACOMULCO: { short: 'Atlacomulco', full: 'Región Norte (Atlacomulco – Jilotepec)' },
  SUR_VALLE_TEJUPILCO: { short: 'Sur / Valle Bravo', full: 'Región Sur y Valle de Bravo' },
};

export const TRANSIT_MODE_LABELS: Record<TransitMode, string> = {
  BRT_MEXIBUS: 'BRT Mexibús',
  TELEFERICO_MEXICABLE: 'Teleférico Mexicable',
  TROLEBUS_METROPOLITANO: 'Trolebús Metropolitano',
  CONEXION_TREN: 'Enlace Tren El Insurgente',
  CORREDOR_METROPOLITANO: 'Camión Corredor Metropolitano',
  AUTOBUS_CONCESIONADO: 'Camión Concesionado',
  MICROBUS_CONCESIONADO: 'Microbús Concesionado',
  COMBI_ALIMENTADORA: 'Combi Concesionada',
  RUTA_INTERMUNICIPAL: 'Camión Intermunicipal',
  TRANSPORTE_UNIVERSITARIO: 'Potrobús Universitario',
};

export const OCCUPANCY_LABELS: Record<OccupancyLevel, { label: string; badgeClass: string }> = {
  LOW: { label: 'Ocupación baja', badgeClass: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/12' },
  MODERATE: { label: 'Ocupación media', badgeClass: 'text-sky-700 dark:text-sky-300 bg-sky-500/12' },
  HIGH: { label: 'Ocupación alta', badgeClass: 'text-amber-700 dark:text-amber-300 bg-amber-500/14' },
  FULL: { label: 'Unidad llena', badgeClass: 'text-rose-700 dark:text-rose-300 bg-rose-500/14' },
};

export const TRUST_STATUS_STEPS: ReadonlyArray<{
  status: TrustCaseStatus;
  stepNumber: number;
  label: string;
  description: string;
}> = [
  {
    status: 'RECEIVED',
    stepNumber: 1,
    label: 'Reporte recibido',
    description: 'Acuse inmediato registrado con folio inmutable.',
  },
  {
    status: 'PENDING_REVIEW',
    stepNumber: 2,
    label: 'Pendiente de revisión',
    description: 'En cola de evaluación con señales objetivas de contexto.',
  },
  {
    status: 'CORROBORATED',
    stepNumber: 3,
    label: 'Con elementos de corroboración',
    description: 'Cruce verificado contra telemetría GPS de turno, ruta y horario.',
  },
  {
    status: 'VERIFIED',
    stepNumber: 4,
    label: 'Verificado por personal autorizado',
    description: 'Dictaminado por un revisor humano identificado con fundamento.',
  },
  {
    status: 'DISMISSED',
    stepNumber: 5,
    label: 'Incidente descartado',
    description: 'Sin sustento o contradicho por evidencia objetiva verificada.',
  },
  {
    status: 'CLOSED',
    stepNumber: 6,
    label: 'Incidente cerrado',
    description: 'Concluido con acciones documentadas y garantía de apelación.',
  },
];

export const TRUST_CATEGORY_LABELS: Record<string, string> = {
  RECKLESS_DRIVING: 'Conducción temeraria o exceso de velocidad',
  STOP_SKIPPED: 'Parada oficial omitida',
  FARE_ABUSE: 'Cobro indebido o alteración de tarifa',
  HARASSMENT_REPORT: 'Acoso o agresión a bordo',
  VEHICLE_CONDITION: 'Mal estado físico o mecánico de la unidad',
  SERVICE_QUALITY: 'Calidad general del servicio / trato',
};

/**
 * Catálogo curado de comercios locales verificados cercanos a estaciones clave
 * (usado como respaldo discreto y no intrusivo cuando el servidor no envía promociones personalizadas).
 */
export const CURATED_STATION_PROMOTIONS: LocalCommercialPromotion[] = [
  {
    id: 'promo-ecatepec-01',
    municipalitySlug: 'ecatepec',
    nearStopName: 'Las Américas',
    merchantName: 'Panadería Artesanal San Cristóbal',
    offerTitle: 'Café americano + pieza tradicional $32 MXN mostrando tu ruta activa',
    active: true,
  },
  {
    id: 'promo-toluca-01',
    municipalitySlug: 'toluca',
    nearStopName: 'Terminal de Autobuses Toluca',
    merchantName: 'Cafetería Portal Xinantécatl',
    offerTitle: '10% de descuento en desayuno ejecutivo para usuarios de Corredor Tollocan',
    active: true,
  },
  {
    id: 'promo-metepec-01',
    municipalitySlug: 'metepec',
    nearStopName: 'Estación Tecnológico Metepec',
    merchantName: 'Papelería y Centro de Impresión Árbol de la Vida',
    offerTitle: 'Impresión estudiantil blanco y negro a $1.00 MXN frente al acceso norte',
    active: true,
  },
  {
    id: 'promo-naucalpan-01',
    municipalitySlug: 'naucalpan',
    nearStopName: 'CETRAM Cuatro Caminos (Toreo)',
    merchantName: 'Farmacia Comunitaria Periférico',
    offerTitle: 'Toma de presión arterial sin costo en horario matutino 07:00 - 11:00',
    active: true,
  },
  {
    id: 'promo-neza-01',
    municipalitySlug: 'nezahualcoyotl',
    nearStopName: 'Palacio Municipal Nezahualcóyotl',
    merchantName: 'Librería Independiente Coyote Lectura',
    offerTitle: '15% en títulos de bolsillo y recarga gratuita de agua para termo',
    active: true,
  },
  {
    id: 'promo-chalco-01',
    municipalitySlug: 'chalco',
    nearStopName: 'Terminal Chalco Centro',
    merchantName: 'Lácteos y Quesería Regional Volcanes',
    offerTitle: 'Degustación y precio de productor a 60 m de la terminal del Trolebús',
    active: true,
  },
];
