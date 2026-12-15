import type {
  EdomexRegionCode,
  Operator,
  Organization,
  RouteStopEntry,
  RouteVariant,
  TransitMode,
  TransitRoute,
  Vehicle,
} from '@eden/contracts';
import { polylineLengthMeters, snapPointToPolyline } from '@eden/geo-engine';
import { EDOMEX_STREET_GEOMETRIES } from './street-geometries.ts';

export * from './municipalities.ts';
export { EDOMEX_STREET_GEOMETRIES };

// ============================================================================
// 1. ORGANIZACIONES, ORGANISMOS PÚBLICOS Y CONCESIONARIOS DEL EDOMEX
// ============================================================================

export const EDOMEX_ORGANIZATIONS: Organization[] = [
  {
    id: 'org-semov-edomex',
    jurisdictionId: 'jur-edomex',
    hierarchyPath: 'edomex',
    legalName: 'Secretaría de Movilidad del Gobierno del Estado de México',
    tradeName: 'SEMOV Estado de México',
    rfc: 'GEM850101SM1',
    concessionCode: 'AUT-REG-ESTATAL',
    orgType: 'PUBLIC_AGENCY',
    regionCode: 'STATE_WIDE',
    status: 'ACTIVE',
    contactEmail: 'supervision@movilidad-edomex.org',
  },
  {
    id: 'org-sitramytem',
    jurisdictionId: 'jur-edomex',
    hierarchyPath: 'edomex',
    legalName: 'Sistema de Transporte Masivo y Teleférico del Estado de México',
    tradeName: 'SITRAMYTEM (Mexibús / Mexicable)',
    rfc: 'STM100618TR2',
    concessionCode: 'SEMOV-MASIVO-001',
    orgType: 'BRT_CORRIDOR',
    regionCode: 'STATE_WIDE',
    status: 'ACTIVE',
    contactEmail: 'operaciones@sitramytem-red.org',
  },
  {
    id: 'org-corredor-volcanes',
    jurisdictionId: 'reg-zmvm-oriente',
    hierarchyPath: 'edomex.zmvm_oriente',
    legalName: 'Operadora Metropolitana de Corredores Oriente y Volcanes S.A. de C.V.',
    tradeName: 'Corredores Oriente – Chalco – Texcoco',
    rfc: 'OMC180314OR9',
    concessionCode: 'SEMOV-CONC-ORI-104',
    orgType: 'CONCESSIONAIRE',
    regionCode: 'ZMVM_ORIENTE',
    status: 'ACTIVE',
    contactEmail: 'despacho@corredores-oriente.mx',
  },
  {
    id: 'org-xinantecatl-toluca',
    jurisdictionId: 'reg-valle-toluca',
    hierarchyPath: 'edomex.valle_toluca',
    legalName: 'Autotransportes Urbanos y Suburbanos Xinantécatl del Valle de Toluca S.A. de C.V.',
    tradeName: 'Grupo Xinantécatl Valle de Toluca',
    rfc: 'AUX940921VT4',
    concessionCode: 'SEMOV-CONC-ZMVT-201',
    orgType: 'CONCESSIONAIRE',
    regionCode: 'VALLE_TOLUCA',
    status: 'ACTIVE',
    contactEmail: 'control@xinantecatl-toluca.mx',
  },
  {
    id: 'org-potrobus-uaemex',
    jurisdictionId: 'mun-toluca',
    hierarchyPath: 'edomex.valle_toluca.toluca',
    legalName: 'Sistema de Transporte Universitario del Valle de Toluca',
    tradeName: 'Potrobús Universitario',
    rfc: 'UAE560321UN8',
    concessionCode: 'SEMOV-UNIV-ZMVT-012',
    orgType: 'UNIVERSITY_TRANSIT',
    regionCode: 'VALLE_TOLUCA',
    status: 'ACTIVE',
    contactEmail: 'movilidad@transporte-universitario.mx',
  },
  {
    id: 'org-periferico-norponiente',
    jurisdictionId: 'reg-zmvm-norponiente',
    hierarchyPath: 'edomex.zmvm_norponiente',
    legalName: 'Transportes Integrados Periférico Norte y Vía Gustavo Baz S.A. de C.V.',
    tradeName: 'Corredor Norponiente Toreo – Izcalli',
    rfc: 'TIP120509NP3',
    concessionCode: 'SEMOV-CONC-NP-308',
    orgType: 'CONCESSIONAIRE',
    regionCode: 'ZMVM_NORPONIENTE',
    status: 'ACTIVE',
    contactEmail: 'operacion@corredor-norponiente.mx',
  },
  {
    id: 'org-regional-norte-sur',
    jurisdictionId: 'jur-edomex',
    hierarchyPath: 'edomex',
    legalName: 'Autotransportes Intermunicipales del Norte y Sur Mexiquense S.A. de C.V.',
    tradeName: 'Enlace Regional Atlacomulco – Valle – Sur',
    rfc: 'AIN031112RS7',
    concessionCode: 'SEMOV-CONC-REG-415',
    orgType: 'CONCESSIONAIRE',
    regionCode: 'NORTE_ATLACOMULCO',
    status: 'ACTIVE',
    contactEmail: 'trafico@enlaceregional-edomex.mx',
  },
];

// ============================================================================
// 2. CONSTRUCTOR DETERMINISTA DE RUTAS CON TRAZOS Y DISTANCIAS EXACTAS (IDA/VUELTA)
// ============================================================================

interface RawStopSeed {
  code: string;
  name: string;
  lat: number;
  lon: number;
  mun: string;
  terminal?: boolean;
  transfer?: boolean;
  transferNotes?: string;
}

interface RawRouteSeed {
  id: string;
  code: string;
  shortName: string;
  longName: string;
  originName: string;
  destinationName: string;
  mode: TransitMode;
  gtfsRouteType: number;
  colorHex: string;
  textColorHex?: string;
  regionCode: EdomexRegionCode;
  jurisdictionId: string;
  organizationIds: string[];
  fareMxn: number;
  frequencyPeakMin: number;
  frequencyOffPeakMin: number;
  operatingHours: string;
  corridorBufferM: number;
  notes?: string;
  stops: RawStopSeed[];
  waypoints?: [number, number][]; // [lon, lat][] opcional si hay curvatura intermedia adicional
}

function densifyPolylineFromStops(stops: RawStopSeed[], customWaypoints?: [number, number][]): [number, number][] {
  if (customWaypoints && customWaypoints.length >= 2) {
    return customWaypoints;
  }
  const coords: [number, number][] = [];
  for (let i = 0; i < stops.length; i++) {
    const curr = stops[i]!;
    if (i > 0) {
      const prev = stops[i - 1]!;
      // Punto intermedio suave para interpolación lineal limpia en mapa
      const midLon = Number(((prev.lon + curr.lon) / 2).toFixed(6));
      const midLat = Number(((prev.lat + curr.lat) / 2).toFixed(6));
      coords.push([midLon, midLat]);
    }
    coords.push([curr.lon, curr.lat]);
  }
  return coords;
}

function buildVariant(
  routeId: string,
  routeCode: string,
  directionId: 0 | 1,
  headsign: string,
  orderedStops: RawStopSeed[],
  coordinates: [number, number][],
  avgSpeedKmh: number,
): RouteVariant {
  const totalLengthM = Math.round(polylineLengthMeters(coordinates));
  const estimatedDurationMin = Math.max(
    8,
    Math.round((totalLengthM / 1000 / avgSpeedKmh) * 60 + orderedStops.length * 0.4),
  );

  const stops: RouteStopEntry[] = orderedStops.map((s, idx) => {
    const snap = snapPointToPolyline(s.lat, s.lon, coordinates);
    return {
      stopId: `stop-${routeCode.toLowerCase()}-${directionId}-${idx + 1}`,
      code: `${s.code}-${directionId === 0 ? 'A' : 'B'}`,
      name: s.name,
      sequence: idx + 1,
      latitude: s.lat,
      longitude: s.lon,
      distanceAlongRouteM:
        idx === 0 ? 0 : idx === orderedStops.length - 1 ? totalLengthM : Math.round(snap.distanceAlongRouteM),
      municipalitySlug: s.mun,
      isTerminal: Boolean(s.terminal || idx === 0 || idx === orderedStops.length - 1),
      isTransferHub: Boolean(s.transfer),
      transferNotes: s.transferNotes,
      wheelchairAccessible: true,
      dwellSeconds: s.transfer || s.terminal ? 30 : 18,
    };
  });

  // Asegurar orden monótono estricto de distancias a lo largo de la ruta
  for (let i = 1; i < stops.length; i++) {
    const prev = stops[i - 1]!;
    const curr = stops[i]!;
    if (curr.distanceAlongRouteM <= prev.distanceAlongRouteM) {
      curr.distanceAlongRouteM = Math.min(totalLengthM, prev.distanceAlongRouteM + 150);
    }
  }

  return {
    id: `var-${routeCode.toLowerCase()}-${directionId === 0 ? 'ida' : 'vuelta'}`,
    routeId,
    directionId,
    variantCode: directionId === 0 ? `${routeCode}-IDA` : `${routeCode}-VUELTA`,
    headsign,
    totalLengthM,
    estimatedDurationMin,
    coordinates,
    stops,
  };
}

function createCatalogRoute(seed: RawRouteSeed): TransitRoute {
  const streetGeometry = EDOMEX_STREET_GEOMETRIES[seed.id];
  const forwardCoords = densifyPolylineFromStops(seed.stops, seed.waypoints ?? streetGeometry);
  const reverseCoords = [...forwardCoords].reverse() as [number, number][];
  const reverseStops = [...seed.stops].reverse();

  const speedByMode: Record<TransitMode, number> = {
    BRT_MEXIBUS: 26,
    TELEFERICO_MEXICABLE: 19,
    TROLEBUS_METROPOLITANO: 25,
    CONEXION_TREN: 28,
    CORREDOR_METROPOLITANO: 23,
    AUTOBUS_CONCESIONADO: 20,
    RUTA_INTERMUNICIPAL: 48,
    TRANSPORTE_UNIVERSITARIO: 22,
  };
  const avgSpeed = speedByMode[seed.mode] ?? 22;

  const variantIda = buildVariant(
    seed.id,
    seed.code,
    0,
    `${seed.originName} -> ${seed.destinationName}`,
    seed.stops,
    forwardCoords,
    avgSpeed,
  );
  const variantVuelta = buildVariant(
    seed.id,
    seed.code,
    1,
    `${seed.destinationName} -> ${seed.originName}`,
    reverseStops,
    reverseCoords,
    avgSpeed,
  );

  const municipalitySlugs = Array.from(new Set(seed.stops.map((s) => s.mun)));

  return {
    id: seed.id,
    code: seed.code,
    shortName: seed.shortName,
    longName: seed.longName,
    originName: seed.originName,
    destinationName: seed.destinationName,
    mode: seed.mode,
    gtfsRouteType: seed.gtfsRouteType,
    colorHex: seed.colorHex,
    textColorHex: seed.textColorHex ?? 'FFFFFF',
    regionCode: seed.regionCode,
    jurisdictionId: seed.jurisdictionId,
    municipalitySlugs,
    organizationIds: seed.organizationIds,
    fareMxn: seed.fareMxn,
    frequencyPeakMin: seed.frequencyPeakMin,
    frequencyOffPeakMin: seed.frequencyOffPeakMin,
    operatingHours: seed.operatingHours,
    corridorBufferM: seed.corridorBufferM,
    notes: seed.notes,
    isPublic: true,
    status: 'ACTIVE',
    variants: [variantIda, variantVuelta],
  };
}

// ============================================================================
// 3. CATÁLOGO ESTATAL DE 18 LÍNEAS Y CORREDORES REALES DEL ESTADO DE MÉXICO
// ============================================================================

const RAW_ROUTES_SEED: RawRouteSeed[] = [
  // 1. MEXIBÚS LÍNEA I (Ecatepec - Tecámac - AIFA)
  {
    id: 'route-mxb-l1',
    code: 'MXB-L1',
    shortName: 'Mexibús L1',
    longName: 'Ciudad Azteca – Ojo de Agua – Terminal Pasajeros AIFA',
    originName: 'Ciudad Azteca',
    destinationName: 'Terminal AIFA',
    mode: 'BRT_MEXIBUS',
    gtfsRouteType: 3,
    colorHex: 'D9262E',
    regionCode: 'ZMVM_NORTE',
    jurisdictionId: 'reg-zmvm-norte',
    organizationIds: ['org-sitramytem'],
    fareMxn: 9,
    frequencyPeakMin: 4,
    frequencyOffPeakMin: 8,
    operatingHours: '04:30 - 00:30',
    corridorBufferM: 110,
    notes: 'Corredor troncal BRT Av. Central – Ojo de Agua con ampliación operativa al AIFA.',
    stops: [
      { code: 'MXB1-01', name: 'CETRAM Ciudad Azteca', lat: 19.5346, lon: -99.0275, mun: 'ecatepec', terminal: true, transfer: true, transferNotes: 'Metro Línea B' },
      { code: 'MXB1-02', name: 'Unitec / Primero de Mayo', lat: 19.5582, lon: -99.0218, mun: 'ecatepec', transfer: true, transferNotes: 'Conexión Mexibús L2 Las Américas' },
      { code: 'MXB1-03', name: 'Hospital / Las Américas', lat: 19.5824, lon: -99.0168, mun: 'ecatepec', transfer: true },
      { code: 'MXB1-04', name: 'Central de Abasto Ecatepec', lat: 19.6228, lon: -99.0061, mun: 'ecatepec', transfer: true, transferNotes: 'Conexión Mexibús L4' },
      { code: 'MXB1-05', name: 'Terminal Ojo de Agua', lat: 19.6758, lon: -99.0094, mun: 'tecamac', transfer: true },
      { code: 'MXB1-06', name: 'Loma Bonita / Ozumbilla', lat: 19.6984, lon: -99.0042, mun: 'tecamac' },
      { code: 'MXB1-07', name: 'Terminal de Pasajeros AIFA', lat: 19.7364, lon: -99.0156, mun: 'zumpango', terminal: true, transfer: true, transferNotes: 'Aeropuerto Internacional Felipe Ángeles' },
    ],
  },

  // 2. MEXIBÚS LÍNEA II (Ecatepec - Coacalco - Tultitlán - Cuautitlán Izcalli)
  {
    id: 'route-mxb-l2',
    code: 'MXB-L2',
    shortName: 'Mexibús L2',
    longName: 'Las Américas (Ecatepec) – Vía López Portillo – La Quebrada (Izcalli)',
    originName: 'Las Américas',
    destinationName: 'La Quebrada',
    mode: 'BRT_MEXIBUS',
    gtfsRouteType: 3,
    colorHex: 'E11D74',
    regionCode: 'ZMVM_NORPONIENTE',
    jurisdictionId: 'reg-zmvm-norponiente',
    organizationIds: ['org-sitramytem'],
    fareMxn: 9,
    frequencyPeakMin: 4,
    frequencyOffPeakMin: 7,
    operatingHours: '04:30 - 00:15',
    corridorBufferM: 110,
    notes: 'Eje transversal metropolitano Oriente-Norponiente sobre Vía José López Portillo.',
    stops: [
      { code: 'MXB2-01', name: 'Las Américas', lat: 19.5824, lon: -99.0168, mun: 'ecatepec', terminal: true, transfer: true, transferNotes: 'Mexibús L1' },
      { code: 'MXB2-02', name: 'Puente de Fierro', lat: 19.6025, lon: -99.0462, mun: 'ecatepec', transfer: true, transferNotes: 'Mexibús L4' },
      { code: 'MXB2-03', name: 'San Carlos / Guadalupe Victoria', lat: 19.6194, lon: -99.0725, mun: 'ecatepec' },
      { code: 'MXB2-04', name: 'Coacalco Berriozábal / Cosmopol', lat: 19.6345, lon: -99.1008, mun: 'coacalco' },
      { code: 'MXB2-05', name: 'Cartagena / Chilpan', lat: 19.6278, lon: -99.1465, mun: 'tultitlan' },
      { code: 'MXB2-06', name: 'Lechería', lat: 19.6132, lon: -99.1842, mun: 'tultitlan', transfer: true, transferNotes: 'Tren Suburbano Lechería' },
      { code: 'MXB2-07', name: 'Terminal La Quebrada', lat: 19.6020, lon: -99.2022, mun: 'cuautitlan-izcalli', terminal: true },
    ],
  },

  // 3. MEXIBÚS LÍNEA III (Pantitlán - Nezahualcóyotl - Chimalhuacán)
  {
    id: 'route-mxb-l3',
    code: 'MXB-L3',
    shortName: 'Mexibús L3',
    longName: 'CETRAM Pantitlán – Palacio Nezahualcóyotl – Chimalhuacán',
    originName: 'Pantitlán',
    destinationName: 'Chimalhuacán',
    mode: 'BRT_MEXIBUS',
    gtfsRouteType: 3,
    colorHex: '0EA5E9',
    regionCode: 'ZMVM_ORIENTE',
    jurisdictionId: 'reg-zmvm-oriente',
    organizationIds: ['org-sitramytem'],
    fareMxn: 9,
    frequencyPeakMin: 3,
    frequencyOffPeakMin: 6,
    operatingHours: '04:30 - 00:30',
    corridorBufferM: 100,
    stops: [
      { code: 'MXB3-01', name: 'CETRAM Pantitlán', lat: 19.4153, lon: -99.0722, mun: 'nezahualcoyotl', terminal: true, transfer: true, transferNotes: 'Metro L1, L5, L9, LA' },
      { code: 'MXB3-02', name: 'El Barquito / Vicente Riva Palacio', lat: 19.4092, lon: -99.0445, mun: 'nezahualcoyotl' },
      { code: 'MXB3-03', name: 'Palacio Municipal Nezahualcóyotl', lat: 19.4006, lon: -99.0148, mun: 'nezahualcoyotl', transfer: true },
      { code: 'MXB3-04', name: 'General Vicente Villada', lat: 19.3948, lon: -98.9952, mun: 'nezahualcoyotl' },
      { code: 'MXB3-05', name: 'Las Torres / Guerrero Chimalli', lat: 19.4158, lon: -98.9675, mun: 'chimalhuacan' },
      { code: 'MXB3-06', name: 'Terminal Acuitlapilco Chimalhuacán', lat: 19.4316, lon: -98.9482, mun: 'chimalhuacan', terminal: true },
    ],
  },

  // 4. MEXIBÚS LÍNEA IV (Indios Verdes - Vía Morelos - Tecámac)
  {
    id: 'route-mxb-l4',
    code: 'MXB-L4',
    shortName: 'Mexibús L4',
    longName: 'CETRAM Indios Verdes – Vía Morelos – UMB Tecámac',
    originName: 'Indios Verdes',
    destinationName: 'UMB Tecámac',
    mode: 'BRT_MEXIBUS',
    gtfsRouteType: 3,
    colorHex: 'EA580C',
    regionCode: 'ZMVM_ORIENTE',
    jurisdictionId: 'reg-zmvm-oriente',
    organizationIds: ['org-sitramytem'],
    fareMxn: 9,
    frequencyPeakMin: 4,
    frequencyOffPeakMin: 8,
    operatingHours: '04:30 - 00:15',
    corridorBufferM: 120,
    stops: [
      { code: 'MXB4-01', name: 'CETRAM Indios Verdes', lat: 19.4954, lon: -99.1195, mun: 'tlalnepantla', terminal: true, transfer: true, transferNotes: 'Metro L3, Metrobús L1/L7, Mexicable L2' },
      { code: 'MXB4-02', name: 'Periférico / Santa Clara', lat: 19.5398, lon: -99.0628, mun: 'ecatepec', transfer: true, transferNotes: 'Mexicable L1' },
      { code: 'MXB4-03', name: 'Tulpetlac / Siervo de la Nación', lat: 19.5695, lon: -99.0492, mun: 'ecatepec' },
      { code: 'MXB4-04', name: 'Puente de Fierro', lat: 19.6025, lon: -99.0462, mun: 'ecatepec', transfer: true, transferNotes: 'Mexibús L2' },
      { code: 'MXB4-05', name: 'Central de Abasto Ecatepec', lat: 19.6228, lon: -99.0061, mun: 'ecatepec', transfer: true, transferNotes: 'Mexibús L1' },
      { code: 'MXB4-06', name: 'Héroes Tecámac / Santo Tomás', lat: 19.6562, lon: -98.9958, mun: 'tecamac' },
      { code: 'MXB4-07', name: 'Terminal UMB Tecámac', lat: 19.7128, lon: -98.9689, mun: 'tecamac', terminal: true },
    ],
  },

  // 5. MEXICABLE LÍNEA 1 (Sierra de Guadalupe, Ecatepec)
  {
    id: 'route-mxc-l1',
    code: 'MXC-L1',
    shortName: 'Mexicable L1',
    longName: 'Santa Clara – Hank González – La Cañada (Ecatepec)',
    originName: 'Santa Clara',
    destinationName: 'La Cañada',
    mode: 'TELEFERICO_MEXICABLE',
    gtfsRouteType: 6,
    colorHex: '9333EA',
    regionCode: 'ZMVM_ORIENTE',
    jurisdictionId: 'mun-ecatepec',
    organizationIds: ['org-sitramytem'],
    fareMxn: 9,
    frequencyPeakMin: 1,
    frequencyOffPeakMin: 2,
    operatingHours: '05:00 - 23:00',
    corridorBufferM: 90,
    stops: [
      { code: 'MXC1-01', name: 'Santa Clara', lat: 19.5398, lon: -99.0628, mun: 'ecatepec', terminal: true, transfer: true, transferNotes: 'Mexibús L4' },
      { code: 'MXC1-02', name: 'Hank González', lat: 19.5465, lon: -99.0734, mun: 'ecatepec', transfer: true, transferNotes: 'Mexicable L2' },
      { code: 'MXC1-03', name: 'Fátima / Tablas del Pozo', lat: 19.5542, lon: -99.0826, mun: 'ecatepec' },
      { code: 'MXC1-04', name: 'La Cañada', lat: 19.5610, lon: -99.0924, mun: 'ecatepec', terminal: true },
    ],
  },

  // 6. MEXICABLE LÍNEA 2 (Indios Verdes - Tlalnepantla - Ecatepec)
  {
    id: 'route-mxc-l2',
    code: 'MXC-L2',
    shortName: 'Mexicable L2',
    longName: 'Indios Verdes – Tanque de Agua – Hank González II',
    originName: 'Indios Verdes',
    destinationName: 'Hank González II',
    mode: 'TELEFERICO_MEXICABLE',
    gtfsRouteType: 6,
    colorHex: '16A34A',
    regionCode: 'ZMVM_ORIENTE',
    jurisdictionId: 'mun-tlalnepantla',
    organizationIds: ['org-sitramytem'],
    fareMxn: 9,
    frequencyPeakMin: 1,
    frequencyOffPeakMin: 2,
    operatingHours: '05:00 - 23:00',
    corridorBufferM: 90,
    stops: [
      { code: 'MXC2-01', name: 'Indios Verdes', lat: 19.4954, lon: -99.1195, mun: 'tlalnepantla', terminal: true, transfer: true },
      { code: 'MXC2-02', name: 'Tanque de Agua / Periférico', lat: 19.5142, lon: -99.1058, mun: 'tlalnepantla' },
      { code: 'MXC2-03', name: 'San Isidro / Dr. Jorge Jiménez Cantú', lat: 19.5326, lon: -99.0914, mun: 'tlalnepantla' },
      { code: 'MXC2-04', name: 'Hank González II', lat: 19.5468, lon: -99.0738, mun: 'ecatepec', terminal: true, transfer: true, transferNotes: 'Mexicable L1' },
    ],
  },

  // 7. TROLEBÚS CHALCO - SANTA MARTHA
  {
    id: 'route-trl-11',
    code: 'TRL-11',
    shortName: 'Trolebús Chalco',
    longName: 'CETRAM Santa Martha – Valle de Chalco – Ixtapaluca – Chalco Centro',
    originName: 'Santa Martha',
    destinationName: 'Terminal Chalco',
    mode: 'TROLEBUS_METROPOLITANO',
    gtfsRouteType: 11,
    colorHex: '0284C7',
    regionCode: 'ZMVM_ORIENTE',
    jurisdictionId: 'reg-zmvm-oriente',
    organizationIds: ['org-sitramytem', 'org-corredor-volcanes'],
    fareMxn: 9,
    frequencyPeakMin: 4,
    frequencyOffPeakMin: 7,
    operatingHours: '04:30 - 00:00',
    corridorBufferM: 120,
    stops: [
      { code: 'TRL-01', name: 'CETRAM Santa Martha', lat: 19.3596, lon: -99.0053, mun: 'la-paz', terminal: true, transfer: true, transferNotes: 'Metro Línea A y Cablebús' },
      { code: 'TRL-02', name: 'La Caldera / Los Reyes', lat: 19.3358, lon: -98.9765, mun: 'la-paz' },
      { code: 'TRL-03', name: 'Puente Rojo / Xico', lat: 19.2985, lon: -98.9472, mun: 'valle-de-chalco' },
      { code: 'TRL-04', name: 'Alameda Oriente Valle de Chalco', lat: 19.2862, lon: -98.9288, mun: 'valle-de-chalco' },
      { code: 'TRL-05', name: 'Caseta Chalco / Solidaridad', lat: 19.2764, lon: -98.9125, mun: 'chalco' },
      { code: 'TRL-06', name: 'Terminal Chalco Centro', lat: 19.2647, lon: -98.8975, mun: 'chalco', terminal: true },
    ],
  },

  // 8. CORREDOR ALIMENTADOR TREN INTERURBANO EL INSURGENTE (Valle de Toluca)
  {
    id: 'route-ins-c1',
    code: 'INS-C1',
    shortName: 'Enlace Insurgente',
    longName: 'Estación Zinacantepec – Toluca Centro – Estación Metepec – Estación Lerma',
    originName: 'Estación Zinacantepec',
    destinationName: 'Estación Lerma',
    mode: 'CONEXION_TREN',
    gtfsRouteType: 3,
    colorHex: '7C2D12',
    regionCode: 'VALLE_TOLUCA',
    jurisdictionId: 'reg-valle-toluca',
    organizationIds: ['org-xinantecatl-toluca'],
    fareMxn: 12,
    frequencyPeakMin: 6,
    frequencyOffPeakMin: 12,
    operatingHours: '05:00 - 23:00',
    corridorBufferM: 120,
    notes: 'Corredor alimentador sincronizado con las 4 estaciones mexiquenses del Tren El Insurgente.',
    stops: [
      { code: 'INS-01', name: 'Estación Tren Zinacantepec', lat: 19.2842, lon: -99.7218, mun: 'zinacantepec', terminal: true, transfer: true, transferNotes: 'Tren Interurbano El Insurgente' },
      { code: 'INS-02', name: 'Alameda / Centro Histórico Toluca', lat: 19.2908, lon: -99.6602, mun: 'toluca' },
      { code: 'INS-03', name: 'Terminal Toluca / Estación Pino Suárez', lat: 19.2718, lon: -99.6395, mun: 'toluca', transfer: true, transferNotes: 'Tren El Insurgente Toluca Centro' },
      { code: 'INS-04', name: 'Estación Tecnológico Metepec', lat: 19.2724, lon: -99.5752, mun: 'metepec', transfer: true, transferNotes: 'Tren El Insurgente Metepec' },
      { code: 'INS-05', name: 'San Mateo Atenco Las Torres', lat: 19.2708, lon: -99.5385, mun: 'san-mateo-atenco' },
      { code: 'INS-06', name: 'Estación Tren Lerma', lat: 19.2852, lon: -99.5105, mun: 'lerma', terminal: true, transfer: true, transferNotes: 'Tren El Insurgente Lerma' },
    ],
  },

  // 9. CORREDOR PASEO TOLLOCAN (Valle de Toluca)
  {
    id: 'route-tol-01',
    code: 'TOL-01',
    shortName: 'Corredor Tollocan',
    longName: 'Zinacantepec Centro – Paseo Tollocan – Metepec – Parque Industrial Lerma',
    originName: 'Zinacantepec',
    destinationName: 'Lerma Industrial',
    mode: 'CORREDOR_METROPOLITANO',
    gtfsRouteType: 3,
    colorHex: '0B6E5F',
    regionCode: 'VALLE_TOLUCA',
    jurisdictionId: 'reg-valle-toluca',
    organizationIds: ['org-xinantecatl-toluca'],
    fareMxn: 12,
    frequencyPeakMin: 5,
    frequencyOffPeakMin: 10,
    operatingHours: '05:00 - 22:30',
    corridorBufferM: 110,
    stops: [
      { code: 'TOL1-01', name: 'Jardín Constitución Zinacantepec', lat: 19.2855, lon: -99.7340, mun: 'zinacantepec', terminal: true },
      { code: 'TOL1-02', name: 'Ciudad Universitaria / Vicente Guerrero', lat: 19.2839, lon: -99.6766, mun: 'toluca' },
      { code: 'TOL1-03', name: 'Terminal de Autobuses Toluca', lat: 19.2774, lon: -99.6428, mun: 'toluca', transfer: true },
      { code: 'TOL1-04', name: 'Paseo Tollocan / Pilares Metepec', lat: 19.2782, lon: -99.6042, mun: 'metepec' },
      { code: 'TOL1-05', name: 'Outlet / Entrada San Mateo Atenco', lat: 19.2830, lon: -99.5458, mun: 'san-mateo-atenco' },
      { code: 'TOL1-06', name: 'Zona Industrial Lerma / Cerrillo', lat: 19.2954, lon: -99.5062, mun: 'lerma', terminal: true },
    ],
  },

  // 10. POTROBÚS UNIVERSITARIO UAEMÉX (Toluca - Metepec - El Cerrillo)
  {
    id: 'route-ptb-u1',
    code: 'PTB-U1',
    shortName: 'Potrobús CU–Cerrillo',
    longName: 'Ciudad Universitaria Coatepec – Colón – Medicina – Campus El Cerrillo',
    originName: 'Ciudad Universitaria',
    destinationName: 'Campus El Cerrillo',
    mode: 'TRANSPORTE_UNIVERSITARIO',
    gtfsRouteType: 3,
    colorHex: '15803D',
    regionCode: 'VALLE_TOLUCA',
    jurisdictionId: 'mun-toluca',
    organizationIds: ['org-potrobus-uaemex'],
    fareMxn: 0,
    frequencyPeakMin: 12,
    frequencyOffPeakMin: 25,
    operatingHours: '06:15 - 21:15',
    corridorBufferM: 100,
    notes: 'Ruta universitaria estructurada con monitoreo de seguridad estudiantil.',
    stops: [
      { code: 'PTB-01', name: 'Ciudad Universitaria (Coatepec)', lat: 19.2839, lon: -99.6766, mun: 'toluca', terminal: true },
      { code: 'PTB-02', name: 'Glorieta Colón / Rectoría', lat: 19.2806, lon: -99.6588, mun: 'toluca' },
      { code: 'PTB-03', name: 'Facultad de Medicina / Jesús Carranza', lat: 19.2762, lon: -99.6524, mun: 'toluca' },
      { code: 'PTB-04', name: 'Santín / Carretera Toluca–Naucalpan', lat: 19.3452, lon: -99.5994, mun: 'toluca' },
      { code: 'PTB-05', name: 'Campus Universitario El Cerrillo', lat: 19.4112, lon: -99.6948, mun: 'toluca', terminal: true },
    ],
  },

  // 11. CORREDOR PERIFÉRICO NORTE (Naucalpan - Tlalnepantla - Cuautitlán Izcalli)
  {
    id: 'route-per-n1',
    code: 'PER-N1',
    shortName: 'Periférico Norte',
    longName: 'CETRAM Cuatro Caminos – Satélite – Valle Dorado – Centro Urbano Izcalli',
    originName: 'Cuatro Caminos',
    destinationName: 'Cuautitlán Izcalli',
    mode: 'CORREDOR_METROPOLITANO',
    gtfsRouteType: 3,
    colorHex: '1D4ED8',
    regionCode: 'ZMVM_NORPONIENTE',
    jurisdictionId: 'reg-zmvm-norponiente',
    organizationIds: ['org-periferico-norponiente'],
    fareMxn: 14,
    frequencyPeakMin: 4,
    frequencyOffPeakMin: 8,
    operatingHours: '04:45 - 23:45',
    corridorBufferM: 130,
    stops: [
      { code: 'PER-01', name: 'CETRAM Cuatro Caminos (Toreo)', lat: 19.4596, lon: -99.2158, mun: 'naucalpan', terminal: true, transfer: true, transferNotes: 'Metro Línea 2' },
      { code: 'PER-02', name: 'Primero de Mayo / Naucalpan', lat: 19.4742, lon: -99.2254, mun: 'naucalpan' },
      { code: 'PER-03', name: 'Torres de Satélite', lat: 19.5008, lon: -99.2341, mun: 'naucalpan' },
      { code: 'PER-04', name: 'Mundo E / Santa Mónica', lat: 19.5284, lon: -99.2268, mun: 'tlalnepantla' },
      { code: 'PER-05', name: 'Valle Dorado / Pirules', lat: 19.5458, lon: -99.2194, mun: 'tlalnepantla' },
      { code: 'PER-06', name: 'Lechería / Perinorte', lat: 19.6054, lon: -99.2088, mun: 'cuautitlan-izcalli', transfer: true },
      { code: 'PER-07', name: 'Centro Urbano Cuautitlán Izcalli', lat: 19.6525, lon: -99.2116, mun: 'cuautitlan-izcalli', terminal: true },
    ],
  },

  // 12. CORREDOR VÍA GUSTAVO BAZ - LÓPEZ MATEOS (Naucalpan - Tlalnepantla - Atizapán - Nicolás Romero)
  {
    id: 'route-gbz-04',
    code: 'GBZ-04',
    shortName: 'Gustavo Baz – Nicolás Romero',
    longName: 'Naucalpan Centro – Tlalnepantla – Atizapán – Nicolás Romero',
    originName: 'Naucalpan Centro',
    destinationName: 'Nicolás Romero',
    mode: 'AUTOBUS_CONCESIONADO',
    gtfsRouteType: 3,
    colorHex: '4338CA',
    regionCode: 'ZMVM_NORPONIENTE',
    jurisdictionId: 'reg-zmvm-norponiente',
    organizationIds: ['org-periferico-norponiente'],
    fareMxn: 14,
    frequencyPeakMin: 5,
    frequencyOffPeakMin: 10,
    operatingHours: '05:00 - 23:00',
    corridorBufferM: 120,
    stops: [
      { code: 'GBZ-01', name: 'San Bartolo Naucalpan Centro', lat: 19.4754, lon: -99.2345, mun: 'naucalpan', terminal: true },
      { code: 'GBZ-02', name: 'Vía Gustavo Baz / Echegaray', lat: 19.4968, lon: -99.2242, mun: 'naucalpan' },
      { code: 'GBZ-03', name: 'Tlalnepantla Centro / Mario Colín', lat: 19.5398, lon: -99.1950, mun: 'tlalnepantla', transfer: true, transferNotes: 'Tren Suburbano Tlalnepantla' },
      { code: 'GBZ-04', name: 'Palacio Municipal Atizapán', lat: 19.5568, lon: -99.2542, mun: 'atizapan' },
      { code: 'GBZ-05', name: 'Las Bodegas / Lago de Guadalupe', lat: 19.5892, lon: -99.2814, mun: 'atizapan' },
      { code: 'GBZ-06', name: 'Centro Histórico Nicolás Romero', lat: 19.6252, lon: -99.3144, mun: 'nicolas-romero', terminal: true },
    ],
  },

  // 13. CORREDOR INTERLOMAS - HUIXQUILUCAN (Naucalpan - Huixquilucan)
  {
    id: 'route-hui-07',
    code: 'HUI-07',
    shortName: 'Toreo – Huixquilucan',
    longName: 'CETRAM Cuatro Caminos – La Herradura – Interlomas – Huixquilucan Cabecera',
    originName: 'Cuatro Caminos',
    destinationName: 'Huixquilucan',
    mode: 'AUTOBUS_CONCESIONADO',
    gtfsRouteType: 3,
    colorHex: '0F766E',
    regionCode: 'ZMVM_NORPONIENTE',
    jurisdictionId: 'mun-huixquilucan',
    organizationIds: ['org-periferico-norponiente'],
    fareMxn: 14,
    frequencyPeakMin: 7,
    frequencyOffPeakMin: 14,
    operatingHours: '05:15 - 22:30',
    corridorBufferM: 120,
    stops: [
      { code: 'HUI-01', name: 'CETRAM Cuatro Caminos', lat: 19.4596, lon: -99.2158, mun: 'naucalpan', terminal: true, transfer: true },
      { code: 'HUI-02', name: 'Lomas Hipódromo / Conscripto', lat: 19.4318, lon: -99.2422, mun: 'naucalpan' },
      { code: 'HUI-03', name: 'Paseo Interlomas / Hospital Ángeles', lat: 19.3976, lon: -99.2842, mun: 'huixquilucan' },
      { code: 'HUI-04', name: 'San Fernando / Dos Ríos', lat: 19.3768, lon: -99.3210, mun: 'huixquilucan' },
      { code: 'HUI-05', name: 'Huixquilucan de Degollado Centro', lat: 19.3618, lon: -99.3502, mun: 'huixquilucan', terminal: true },
    ],
  },

  // 14. CORREDOR BORDO DE XOCHIACA - LA PAZ (Nezahualcóyotl - La Paz)
  {
    id: 'route-nez-09',
    code: 'NEZ-09',
    shortName: 'Neza – Ciudad Jardín – La Paz',
    longName: 'Pantitlán – Av. Bordo de Xochiaca – Ciudad Jardín – Metro La Paz',
    originName: 'Pantitlán',
    destinationName: 'Los Reyes La Paz',
    mode: 'AUTOBUS_CONCESIONADO',
    gtfsRouteType: 3,
    colorHex: 'B45309',
    regionCode: 'ZMVM_ORIENTE',
    jurisdictionId: 'mun-nezahualcoyotl',
    organizationIds: ['org-corredor-volcanes'],
    fareMxn: 12,
    frequencyPeakMin: 5,
    frequencyOffPeakMin: 9,
    operatingHours: '04:45 - 23:30',
    corridorBufferM: 110,
    stops: [
      { code: 'NEZ-01', name: 'CETRAM Pantitlán', lat: 19.4153, lon: -99.0722, mun: 'nezahualcoyotl', terminal: true, transfer: true },
      { code: 'NEZ-02', name: 'Av. Riva Palacio / Nezahualcóyotl Norte', lat: 19.4264, lon: -99.0356, mun: 'nezahualcoyotl' },
      { code: 'NEZ-03', name: 'Plaza Ciudad Jardín Bicentenario', lat: 19.4242, lon: -99.0020, mun: 'nezahualcoyotl' },
      { code: 'NEZ-04', name: 'Av. Texcoco / Loma Encantada', lat: 19.3865, lon: -98.9885, mun: 'la-paz' },
      { code: 'NEZ-05', name: 'Terminal Los Reyes La Paz', lat: 19.3606, lon: -98.9776, mun: 'la-paz', terminal: true, transfer: true, transferNotes: 'Metro Línea A' },
    ],
  },

  // 15. CORREDOR MÉXICO - TEXCOCO (La Paz - Chicoloapan - Chapingo - Texcoco)
  {
    id: 'route-tex-12',
    code: 'TEX-12',
    shortName: 'La Paz – Chapingo – Texcoco',
    longName: 'Metro La Paz – Chicoloapan – Universidad Chapingo – Texcoco Centro',
    originName: 'Los Reyes La Paz',
    destinationName: 'Texcoco Centro',
    mode: 'CORREDOR_METROPOLITANO',
    gtfsRouteType: 3,
    colorHex: '0D9488',
    regionCode: 'ZMVM_ORIENTE',
    jurisdictionId: 'mun-texcoco',
    organizationIds: ['org-corredor-volcanes'],
    fareMxn: 16,
    frequencyPeakMin: 6,
    frequencyOffPeakMin: 12,
    operatingHours: '05:00 - 22:45',
    corridorBufferM: 130,
    stops: [
      { code: 'TEX-01', name: 'Terminal Los Reyes La Paz', lat: 19.3606, lon: -98.9776, mun: 'la-paz', terminal: true, transfer: true },
      { code: 'TEX-02', name: 'San Vicente Chicoloapan', lat: 19.4156, lon: -98.9052, mun: 'chicoloapan' },
      { code: 'TEX-03', name: 'Cuautlalpan / Montecillo', lat: 19.4582, lon: -98.8934, mun: 'texcoco' },
      { code: 'TEX-04', name: 'Universidad Autónoma Chapingo', lat: 19.4912, lon: -98.8868, mun: 'texcoco' },
      { code: 'TEX-05', name: 'Terminal Texcoco de Mora Centro', lat: 19.5118, lon: -98.8825, mun: 'texcoco', terminal: true },
    ],
  },

  // 16. CORREDOR REGIONAL NORTE (Toluca - Ixtlahuaca - Jocotitlán - Atlacomulco - Jilotepec)
  {
    id: 'route-atl-n1',
    code: 'ATL-N1',
    shortName: 'Toluca – Atlacomulco – Jilotepec',
    longName: 'Terminal Toluca – Ixtlahuaca – Jocotitlán – Atlacomulco – Jilotepec',
    originName: 'Terminal Toluca',
    destinationName: 'Jilotepec',
    mode: 'RUTA_INTERMUNICIPAL',
    gtfsRouteType: 3,
    colorHex: '0369A1',
    regionCode: 'NORTE_ATLACOMULCO',
    jurisdictionId: 'reg-norte-atlacomulco',
    organizationIds: ['org-regional-norte-sur'],
    fareMxn: 48,
    frequencyPeakMin: 15,
    frequencyOffPeakMin: 30,
    operatingHours: '05:00 - 21:30',
    corridorBufferM: 220,
    notes: 'Eje troncal del norte mexiquense con tramos interurbanos de cobertura celular variable.',
    stops: [
      { code: 'ATL-01', name: 'Terminal de Autobuses Toluca', lat: 19.2774, lon: -99.6428, mun: 'toluca', terminal: true },
      { code: 'ATL-02', name: 'Entronque Almoloya / Mayorazgo', lat: 19.3895, lon: -99.7112, mun: 'almoloya-de-juarez' },
      { code: 'ATL-03', name: 'Terminal Ixtlahuaca de Rayón', lat: 19.5689, lon: -99.7667, mun: 'ixtlahuaca' },
      { code: 'ATL-04', name: 'Zona Industrial Jocotitlán', lat: 19.7072, lon: -99.7872, mun: 'jocotitlan' },
      { code: 'ATL-05', name: 'Central de Autobuses Atlacomulco', lat: 19.7995, lon: -99.8736, mun: 'atlacomulco', transfer: true },
      { code: 'ATL-06', name: 'Terminal Jilotepec Centro', lat: 19.9519, lon: -99.5342, mun: 'jilotepec', terminal: true },
    ],
  },

  // 17. CORREDOR SURPONIENTE (Toluca - Zinacantepec - Amanalco - Valle de Bravo)
  {
    id: 'route-vbr-s1',
    code: 'VBR-S1',
    shortName: 'Toluca – Valle de Bravo',
    longName: 'Terminal Toluca – Zinacantepec – Amanalco – Valle de Bravo',
    originName: 'Terminal Toluca',
    destinationName: 'Valle de Bravo',
    mode: 'RUTA_INTERMUNICIPAL',
    gtfsRouteType: 3,
    colorHex: '047857',
    regionCode: 'SUR_VALLE_TEJUPILCO',
    jurisdictionId: 'reg-sur-valle-tejupilco',
    organizationIds: ['org-regional-norte-sur'],
    fareMxn: 65,
    frequencyPeakMin: 20,
    frequencyOffPeakMin: 40,
    operatingHours: '05:30 - 21:00',
    corridorBufferM: 220,
    notes: 'Corredor turístico y regional de montaña con respaldo obligatorio Store-and-Forward SQLite.',
    stops: [
      { code: 'VBR-01', name: 'Terminal de Autobuses Toluca', lat: 19.2774, lon: -99.6428, mun: 'toluca', terminal: true },
      { code: 'VBR-02', name: 'Zinacantepec Salida Poniente', lat: 19.2842, lon: -99.7218, mun: 'zinacantepec', transfer: true },
      { code: 'VBR-03', name: 'Crucero Amanalco de Becerra', lat: 19.2536, lon: -100.0231, mun: 'amanalco' },
      { code: 'VBR-04', name: 'Terminal Valle de Bravo Centro', lat: 19.1952, lon: -100.1319, mun: 'valle-de-bravo', terminal: true },
    ],
  },

  // 18. CORREDOR REGIONAL SUR (Toluca - Tenango - Tenancingo - Ixtapan de la Sal - Tejupilco)
  {
    id: 'route-tej-s2',
    code: 'TEJ-S2',
    shortName: 'Toluca – Ixtapan – Tejupilco',
    longName: 'Terminal Toluca – Tenango del Valle – Tenancingo – Ixtapan de la Sal – Tejupilco',
    originName: 'Terminal Toluca',
    destinationName: 'Tejupilco',
    mode: 'RUTA_INTERMUNICIPAL',
    gtfsRouteType: 3,
    colorHex: '9F1239',
    regionCode: 'SUR_VALLE_TEJUPILCO',
    jurisdictionId: 'reg-sur-valle-tejupilco',
    organizationIds: ['org-regional-norte-sur'],
    fareMxn: 75,
    frequencyPeakMin: 25,
    frequencyOffPeakMin: 45,
    operatingHours: '05:00 - 20:30',
    corridorBufferM: 240,
    stops: [
      { code: 'TEJ-01', name: 'Terminal de Autobuses Toluca', lat: 19.2774, lon: -99.6428, mun: 'toluca', terminal: true },
      { code: 'TEJ-02', name: 'Tenango del Valle Centro', lat: 19.1032, lon: -99.5898, mun: 'tenango-del-valle' },
      { code: 'TEJ-03', name: 'Terminal Tenancingo', lat: 18.9614, lon: -99.5912, mun: 'tenancingo' },
      { code: 'TEJ-04', name: 'Terminal Ixtapan de la Sal', lat: 18.8438, lon: -99.6758, mun: 'ixtapan-de-la-sal' },
      { code: 'TEJ-05', name: 'Terminal Regional Tejupilco', lat: 18.9056, lon: -100.1528, mun: 'tejupilco', terminal: true },
    ],
  },
];

export const EDOMEX_ROUTES_CATALOG: TransitRoute[] = RAW_ROUTES_SEED.map(createCatalogRoute);

// ============================================================================
// 4. PARQUE VEHICULAR Y PADRÓN DE OPERADORES SEMILLA (MULTIEMPRESA)
// ============================================================================

export const EDOMEX_SEED_VEHICLES: Vehicle[] = [
  {
    id: 'veh-mxb-101',
    organizationId: 'org-sitramytem',
    organizationName: 'SITRAMYTEM (Mexibús / Mexicable)',
    jurisdictionId: 'reg-zmvm-norte',
    hierarchyPath: 'edomex.zmvm_norte',
    economicNumber: 'MXB-101',
    licensePlate: 'A-41028-K',
    vehicleType: 'BRT_ARTICULATED',
    passengerCapacity: 160,
    isAccessible: true,
    hasC5PanicKit: true,
    yearModel: 2025,
    status: 'ACTIVE',
  },
  {
    id: 'veh-mxb-204',
    organizationId: 'org-sitramytem',
    organizationName: 'SITRAMYTEM (Mexibús / Mexicable)',
    jurisdictionId: 'reg-zmvm-norponiente',
    hierarchyPath: 'edomex.zmvm_norponiente',
    economicNumber: 'MXB-204',
    licensePlate: 'A-41892-K',
    vehicleType: 'BRT_ARTICULATED',
    passengerCapacity: 160,
    isAccessible: true,
    hasC5PanicKit: true,
    yearModel: 2024,
    status: 'ACTIVE',
  },
  {
    id: 'veh-mxb-312',
    organizationId: 'org-sitramytem',
    organizationName: 'SITRAMYTEM (Mexibús / Mexicable)',
    jurisdictionId: 'reg-zmvm-oriente',
    hierarchyPath: 'edomex.zmvm_oriente',
    economicNumber: 'MXB-312',
    licensePlate: 'A-42510-K',
    vehicleType: 'BRT_ARTICULATED',
    passengerCapacity: 160,
    isAccessible: true,
    hasC5PanicKit: true,
    yearModel: 2024,
    status: 'ACTIVE',
  },
  {
    id: 'veh-trl-018',
    organizationId: 'org-corredor-volcanes',
    organizationName: 'Corredores Oriente – Chalco – Texcoco',
    jurisdictionId: 'reg-zmvm-oriente',
    hierarchyPath: 'edomex.zmvm_oriente',
    economicNumber: 'TRL-018',
    licensePlate: 'A-50911-M',
    vehicleType: 'TROLEBUS_12M',
    passengerCapacity: 100,
    isAccessible: true,
    hasC5PanicKit: true,
    yearModel: 2025,
    status: 'ACTIVE',
  },
  {
    id: 'veh-ori-405',
    organizationId: 'org-corredor-volcanes',
    organizationName: 'Corredores Oriente – Chalco – Texcoco',
    jurisdictionId: 'mun-texcoco',
    hierarchyPath: 'edomex.zmvm_oriente.texcoco',
    economicNumber: 'ECO-405',
    licensePlate: '714-NZ-08',
    vehicleType: 'BUS_STANDARD',
    passengerCapacity: 45,
    isAccessible: false,
    hasC5PanicKit: true,
    yearModel: 2023,
    status: 'ACTIVE',
  },
  {
    id: 'veh-tol-247',
    organizationId: 'org-xinantecatl-toluca',
    organizationName: 'Grupo Xinantécatl Valle de Toluca',
    jurisdictionId: 'mun-toluca',
    hierarchyPath: 'edomex.valle_toluca.toluca',
    economicNumber: 'XIN-247',
    licensePlate: '718-TL-42',
    vehicleType: 'BUS_STANDARD',
    passengerCapacity: 48,
    isAccessible: true,
    hasC5PanicKit: true,
    yearModel: 2025,
    status: 'ACTIVE',
  },
  {
    id: 'veh-tol-259',
    organizationId: 'org-xinantecatl-toluca',
    organizationName: 'Grupo Xinantécatl Valle de Toluca',
    jurisdictionId: 'mun-metepec',
    hierarchyPath: 'edomex.valle_toluca.metepec',
    economicNumber: 'XIN-259',
    licensePlate: '718-TL-89',
    vehicleType: 'MIDIBUS',
    passengerCapacity: 36,
    isAccessible: true,
    hasC5PanicKit: true,
    yearModel: 2024,
    status: 'ACTIVE',
  },
  {
    id: 'veh-ptb-007',
    organizationId: 'org-potrobus-uaemex',
    organizationName: 'Potrobús Universitario',
    jurisdictionId: 'mun-toluca',
    hierarchyPath: 'edomex.valle_toluca.toluca',
    economicNumber: 'PTB-007',
    licensePlate: 'U-15007-E',
    vehicleType: 'BUS_ELECTRIC',
    passengerCapacity: 44,
    isAccessible: true,
    hasC5PanicKit: true,
    yearModel: 2025,
    status: 'ACTIVE',
  },
  {
    id: 'veh-per-812',
    organizationId: 'org-periferico-norponiente',
    organizationName: 'Corredor Norponiente Toreo – Izcalli',
    jurisdictionId: 'mun-naucalpan',
    hierarchyPath: 'edomex.zmvm_norponiente.naucalpan',
    economicNumber: 'CNP-812',
    licensePlate: '742-NP-19',
    vehicleType: 'BUS_STANDARD',
    passengerCapacity: 50,
    isAccessible: true,
    hasC5PanicKit: true,
    yearModel: 2024,
    status: 'ACTIVE',
  },
  {
    id: 'veh-per-830',
    organizationId: 'org-periferico-norponiente',
    organizationName: 'Corredor Norponiente Toreo – Izcalli',
    jurisdictionId: 'mun-atizapan',
    hierarchyPath: 'edomex.zmvm_norponiente.atizapan',
    economicNumber: 'CNP-830',
    licensePlate: '742-NP-64',
    vehicleType: 'VAN_CONCESIONADA',
    passengerCapacity: 19,
    isAccessible: false,
    hasC5PanicKit: true,
    yearModel: 2023,
    status: 'ACTIVE',
  },
  {
    id: 'veh-reg-901',
    organizationId: 'org-regional-norte-sur',
    organizationName: 'Enlace Regional Atlacomulco – Valle – Sur',
    jurisdictionId: 'mun-atlacomulco',
    hierarchyPath: 'edomex.norte_atlacomulco.atlacomulco',
    economicNumber: 'REG-901',
    licensePlate: '809-RN-11',
    vehicleType: 'BUS_STANDARD',
    passengerCapacity: 46,
    isAccessible: false,
    hasC5PanicKit: true,
    yearModel: 2024,
    status: 'ACTIVE',
  },
  {
    id: 'veh-reg-915',
    organizationId: 'org-regional-norte-sur',
    organizationName: 'Enlace Regional Atlacomulco – Valle – Sur',
    jurisdictionId: 'mun-valle-de-bravo',
    hierarchyPath: 'edomex.sur_valle_tejupilco.valle_de_bravo',
    economicNumber: 'REG-915',
    licensePlate: '809-RS-34',
    vehicleType: 'BUS_STANDARD',
    passengerCapacity: 44,
    isAccessible: false,
    hasC5PanicKit: true,
    yearModel: 2024,
    status: 'ACTIVE',
  },
];

export const EDOMEX_SEED_OPERATORS: Operator[] = [
  {
    id: 'op-tol-01',
    organizationId: 'org-xinantecatl-toluca',
    organizationName: 'Grupo Xinantécatl Valle de Toluca',
    hierarchyPath: 'edomex.valle_toluca.toluca',
    userAccountId: 'usr-driver-toluca',
    fullName: 'Ricardo Morales Hernández',
    badgeCode: 'OP-ZMVT-1042',
    licenseNumber: 'EDOMEX-TP-884120',
    licenseExpiresAt: '2028-09-30',
    assignedVehicleId: 'veh-tol-247',
    preferredRouteId: 'route-tol-01',
    status: 'ACTIVE',
  },
  {
    id: 'op-mxb-01',
    organizationId: 'org-sitramytem',
    organizationName: 'SITRAMYTEM (Mexibús / Mexicable)',
    hierarchyPath: 'edomex.zmvm_norte',
    userAccountId: 'usr-driver-mexibus',
    fullName: 'Claudia Reyes Mendoza',
    badgeCode: 'OP-MXB-0219',
    licenseNumber: 'EDOMEX-TP-912045',
    licenseExpiresAt: '2029-03-15',
    assignedVehicleId: 'veh-mxb-101',
    preferredRouteId: 'route-mxb-l1',
    status: 'ACTIVE',
  },
  {
    id: 'op-per-01',
    organizationId: 'org-periferico-norponiente',
    organizationName: 'Corredor Norponiente Toreo – Izcalli',
    hierarchyPath: 'edomex.zmvm_norponiente.naucalpan',
    userAccountId: 'usr-driver-norponiente',
    fullName: 'Jorge Alberto Sánchez Cruz',
    badgeCode: 'OP-CNP-0511',
    licenseNumber: 'EDOMEX-TP-773910',
    licenseExpiresAt: '2028-06-20',
    assignedVehicleId: 'veh-per-812',
    preferredRouteId: 'route-per-n1',
    status: 'ACTIVE',
  },
  {
    id: 'op-ori-01',
    organizationId: 'org-corredor-volcanes',
    organizationName: 'Corredores Oriente – Chalco – Texcoco',
    hierarchyPath: 'edomex.zmvm_oriente',
    userAccountId: 'usr-driver-oriente',
    fullName: 'Miguel Ángel Domínguez Vega',
    badgeCode: 'OP-ORI-0338',
    licenseNumber: 'EDOMEX-TP-650821',
    licenseExpiresAt: '2028-11-10',
    assignedVehicleId: 'veh-trl-018',
    preferredRouteId: 'route-trl-11',
    status: 'ACTIVE',
  },
  {
    id: 'op-reg-01',
    organizationId: 'org-regional-norte-sur',
    organizationName: 'Enlace Regional Atlacomulco – Valle – Sur',
    hierarchyPath: 'edomex.norte_atlacomulco.atlacomulco',
    userAccountId: 'usr-driver-regional',
    fullName: 'Fernando Estrada Mondragón',
    badgeCode: 'OP-REG-0109',
    licenseNumber: 'EDOMEX-TP-594312',
    licenseExpiresAt: '2029-01-25',
    assignedVehicleId: 'veh-reg-901',
    preferredRouteId: 'route-atl-n1',
    status: 'ACTIVE',
  },
];
