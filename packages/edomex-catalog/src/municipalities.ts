import type { EdomexRegionCode, Jurisdiction } from '@eden/contracts';

export const EDOMEX_STATE_JURISDICTION: Jurisdiction = {
  id: 'jur-edomex',
  parentId: null,
  slug: 'edomex',
  name: 'Estado de México',
  inegiCode: '15',
  level: 'STATE',
  regionCode: 'STATE_WIDE',
  hierarchyPath: 'edomex',
  center: [-99.55, 19.38],
  bbox: [-100.62, 18.36, -98.59, 20.29],
  populationEst: 17_400_000,
};

export const EDOMEX_REGIONS: Jurisdiction[] = [
  {
    id: 'reg-zmvm-oriente',
    parentId: 'jur-edomex',
    slug: 'zmvm-oriente',
    name: 'ZMVM Oriente y Volcanes',
    inegiCode: '15-R1',
    level: 'REGION',
    regionCode: 'ZMVM_ORIENTE',
    hierarchyPath: 'edomex.zmvm_oriente',
    center: [-98.97, 19.44],
    bbox: [-99.13, 19.12, -98.62, 19.66],
    populationEst: 6_450_000,
  },
  {
    id: 'reg-zmvm-norponiente',
    parentId: 'jur-edomex',
    slug: 'zmvm-norponiente',
    name: 'ZMVM Norponiente',
    inegiCode: '15-R2',
    level: 'REGION',
    regionCode: 'ZMVM_NORPONIENTE',
    hierarchyPath: 'edomex.zmvm_norponiente',
    center: [-99.23, 19.53],
    bbox: [-99.45, 19.33, -99.11, 19.72],
    populationEst: 4_120_000,
  },
  {
    id: 'reg-zmvm-norte',
    parentId: 'jur-edomex',
    slug: 'zmvm-norte',
    name: 'ZMVM Norte y Cuenca AIFA',
    inegiCode: '15-R3',
    level: 'REGION',
    regionCode: 'ZMVM_NORTE',
    hierarchyPath: 'edomex.zmvm_norte',
    center: [-99.03, 19.73],
    bbox: [-99.28, 19.62, -98.75, 19.96],
    populationEst: 1_980_000,
  },
  {
    id: 'reg-valle-toluca',
    parentId: 'jur-edomex',
    slug: 'valle-toluca',
    name: 'Valle de Toluca (ZMVT)',
    inegiCode: '15-R4',
    level: 'REGION',
    regionCode: 'VALLE_TOLUCA',
    hierarchyPath: 'edomex.valle_toluca',
    center: [-99.63, 19.28],
    bbox: [-99.88, 19.10, -99.40, 19.48],
    populationEst: 2_460_000,
  },
  {
    id: 'reg-norte-atlacomulco',
    parentId: 'jur-edomex',
    slug: 'norte-atlacomulco',
    name: 'Región Norte (Atlacomulco – Jilotepec)',
    inegiCode: '15-R5',
    level: 'REGION',
    regionCode: 'NORTE_ATLACOMULCO',
    hierarchyPath: 'edomex.norte_atlacomulco',
    center: [-99.78, 19.78],
    bbox: [-100.30, 19.48, -99.35, 20.28],
    populationEst: 1_190_000,
  },
  {
    id: 'reg-sur-valle-tejupilco',
    parentId: 'jur-edomex',
    slug: 'sur-valle-tejupilco',
    name: 'Región Sur y Valle de Bravo',
    inegiCode: '15-R6',
    level: 'REGION',
    regionCode: 'SUR_VALLE_TEJUPILCO',
    hierarchyPath: 'edomex.sur_valle_tejupilco',
    center: [-99.92, 19.01],
    bbox: [-100.61, 18.37, -99.38, 19.32],
    populationEst: 1_200_000,
  },
];

interface MunSeed {
  slug: string;
  name: string;
  inegi: string;
  region: EdomexRegionCode;
  lon: number;
  lat: number;
  pop: number;
}

const KEY_MUNICIPALITIES_SEED: MunSeed[] = [
  // ZMVM Oriente y Volcanes
  { slug: 'ecatepec', name: 'Ecatepec de Morelos', inegi: '15033', region: 'ZMVM_ORIENTE', lon: -99.0487, lat: 19.6014, pop: 1_645_352 },
  { slug: 'nezahualcoyotl', name: 'Nezahualcóyotl', inegi: '15058', region: 'ZMVM_ORIENTE', lon: -99.0148, lat: 19.4006, pop: 1_077_208 },
  { slug: 'chimalhuacan', name: 'Chimalhuacán', inegi: '15031', region: 'ZMVM_ORIENTE', lon: -98.9482, lat: 19.4316, pop: 705_193 },
  { slug: 'ixtapaluca', name: 'Ixtapaluca', inegi: '15039', region: 'ZMVM_ORIENTE', lon: -98.8829, lat: 19.3144, pop: 542_211 },
  { slug: 'valle-de-chalco', name: 'Valle de Chalco Solidaridad', inegi: '15122', region: 'ZMVM_ORIENTE', lon: -98.9412, lat: 19.2916, pop: 391_731 },
  { slug: 'chalco', name: 'Chalco', inegi: '15025', region: 'ZMVM_ORIENTE', lon: -98.8975, lat: 19.2647, pop: 400_057 },
  { slug: 'la-paz', name: 'La Paz (Los Reyes)', inegi: '15070', region: 'ZMVM_ORIENTE', lon: -98.9776, lat: 19.3606, pop: 304_088 },
  { slug: 'texcoco', name: 'Texcoco', inegi: '15099', region: 'ZMVM_ORIENTE', lon: -98.8825, lat: 19.5118, pop: 277_562 },
  { slug: 'chicoloapan', name: 'Chicoloapan', inegi: '15029', region: 'ZMVM_ORIENTE', lon: -98.9052, lat: 19.4156, pop: 200_750 },
  { slug: 'amecameca', name: 'Amecameca', inegi: '15009', region: 'ZMVM_ORIENTE', lon: -98.7667, lat: 19.1286, pop: 53_441 },

  // ZMVM Norponiente
  { slug: 'naucalpan', name: 'Naucalpan de Juárez', inegi: '15057', region: 'ZMVM_NORPONIENTE', lon: -99.2345, lat: 19.4754, pop: 834_434 },
  { slug: 'tlalnepantla', name: 'Tlalnepantla de Baz', inegi: '15104', region: 'ZMVM_NORPONIENTE', lon: -99.1950, lat: 19.5398, pop: 672_202 },
  { slug: 'cuautitlan-izcalli', name: 'Cuautitlán Izcalli', inegi: '15121', region: 'ZMVM_NORPONIENTE', lon: -99.2116, lat: 19.6525, pop: 555_163 },
  { slug: 'atizapan', name: 'Atizapán de Zaragoza', inegi: '15013', region: 'ZMVM_NORPONIENTE', lon: -99.2542, lat: 19.5568, pop: 523_674 },
  { slug: 'tultitlan', name: 'Tultitlán', inegi: '15109', region: 'ZMVM_NORPONIENTE', lon: -99.1678, lat: 19.6226, pop: 516_341 },
  { slug: 'nicolas-romero', name: 'Nicolás Romero', inegi: '15060', region: 'ZMVM_NORPONIENTE', lon: -99.3144, lat: 19.6252, pop: 430_601 },
  { slug: 'coacalco', name: 'Coacalco de Berriozábal', inegi: '15020', region: 'ZMVM_NORPONIENTE', lon: -99.1008, lat: 19.6345, pop: 293_444 },
  { slug: 'huixquilucan', name: 'Huixquilucan', inegi: '15037', region: 'ZMVM_NORPONIENTE', lon: -99.3125, lat: 19.3835, pop: 284_965 },
  { slug: 'cuautitlan', name: 'Cuautitlán', inegi: '15024', region: 'ZMVM_NORPONIENTE', lon: -99.1802, lat: 19.6708, pop: 178_847 },
  { slug: 'tepotzotlan', name: 'Tepotzotlán', inegi: '15095', region: 'ZMVM_NORPONIENTE', lon: -99.2236, lat: 19.7158, pop: 103_696 },

  // ZMVM Norte y Cuenca AIFA
  { slug: 'tecamac', name: 'Tecámac', inegi: '15081', region: 'ZMVM_NORTE', lon: -98.9689, lat: 19.7128, pop: 547_503 },
  { slug: 'zumpango', name: 'Zumpango', inegi: '15120', region: 'ZMVM_NORTE', lon: -99.0968, lat: 19.7972, pop: 280_455 },
  { slug: 'huehuetoca', name: 'Huehuetoca', inegi: '15035', region: 'ZMVM_NORTE', lon: -99.2054, lat: 19.8342, pop: 163_244 },
  { slug: 'teoloyucan', name: 'Teoloyucan', inegi: '15091', region: 'ZMVM_NORTE', lon: -99.1869, lat: 19.7456, pop: 65_459 },
  { slug: 'otumba', name: 'Otumba', inegi: '15065', region: 'ZMVM_NORTE', lon: -98.7564, lat: 19.6997, pop: 36_331 },

  // Valle de Toluca
  { slug: 'toluca', name: 'Toluca', inegi: '15106', region: 'VALLE_TOLUCA', lon: -99.6557, lat: 19.2925, pop: 910_608 },
  { slug: 'metepec', name: 'Metepec', inegi: '15054', region: 'VALLE_TOLUCA', lon: -99.6054, lat: 19.2603, pop: 242_307 },
  { slug: 'zinacantepec', name: 'Zinacantepec', inegi: '15118', region: 'VALLE_TOLUCA', lon: -99.7218, lat: 19.2842, pop: 203_872 },
  { slug: 'almoloya-de-juarez', name: 'Almoloya de Juárez', inegi: '15005', region: 'VALLE_TOLUCA', lon: -99.7580, lat: 19.3652, pop: 174_587 },
  { slug: 'lerma', name: 'Lerma', inegi: '15051', region: 'VALLE_TOLUCA', lon: -99.5105, lat: 19.2852, pop: 170_327 },
  { slug: 'san-mateo-atenco', name: 'San Mateo Atenco', inegi: '15076', region: 'VALLE_TOLUCA', lon: -99.5385, lat: 19.2708, pop: 97_418 },
  { slug: 'tenango-del-valle', name: 'Tenango del Valle', inegi: '15090', region: 'VALLE_TOLUCA', lon: -99.5898, lat: 19.1032, pop: 90_518 },
  { slug: 'ocoyoacac', name: 'Ocoyoacac', inegi: '15062', region: 'VALLE_TOLUCA', lon: -99.4618, lat: 19.2725, pop: 72_103 },

  // Norte (Atlacomulco - Jilotepec)
  { slug: 'ixtlahuaca', name: 'Ixtlahuaca', inegi: '15042', region: 'NORTE_ATLACOMULCO', lon: -99.7667, lat: 19.5689, pop: 160_139 },
  { slug: 'atlacomulco', name: 'Atlacomulco', inegi: '15014', region: 'NORTE_ATLACOMULCO', lon: -99.8736, lat: 19.7995, pop: 109_384 },
  { slug: 'jilotepec', name: 'Jilotepec', inegi: '15045', region: 'NORTE_ATLACOMULCO', lon: -99.5342, lat: 19.9519, pop: 87_671 },
  { slug: 'jocotitlan', name: 'Jocotitlán', inegi: '15048', region: 'NORTE_ATLACOMULCO', lon: -99.7872, lat: 19.7072, pop: 69_264 },
  { slug: 'san-felipe-del-progreso', name: 'San Felipe del Progreso', inegi: '15074', region: 'NORTE_ATLACOMULCO', lon: -99.9522, lat: 19.7128, pop: 144_924 },

  // Sur y Valle de Bravo
  { slug: 'valle-de-bravo', name: 'Valle de Bravo', inegi: '15110', region: 'SUR_VALLE_TEJUPILCO', lon: -100.1319, lat: 19.1952, pop: 61_590 },
  { slug: 'amanalco', name: 'Amanalco', inegi: '15007', region: 'SUR_VALLE_TEJUPILCO', lon: -100.0231, lat: 19.2536, pop: 24_669 },
  { slug: 'tenancingo', name: 'Tenancingo', inegi: '15088', region: 'SUR_VALLE_TEJUPILCO', lon: -99.5912, lat: 18.9614, pop: 104_677 },
  { slug: 'ixtapan-de-la-sal', name: 'Ixtapan de la Sal', inegi: '15040', region: 'SUR_VALLE_TEJUPILCO', lon: -99.6758, lat: 18.8438, pop: 36_911 },
  { slug: 'tejupilco', name: 'Tejupilco', inegi: '15082', region: 'SUR_VALLE_TEJUPILCO', lon: -100.1528, lat: 18.9056, pop: 79_282 },
];

const REGION_PATH_MAP: Record<EdomexRegionCode, { id: string; path: string }> = {
  ZMVM_ORIENTE: { id: 'reg-zmvm-oriente', path: 'edomex.zmvm_oriente' },
  ZMVM_NORPONIENTE: { id: 'reg-zmvm-norponiente', path: 'edomex.zmvm_norponiente' },
  ZMVM_NORTE: { id: 'reg-zmvm-norte', path: 'edomex.zmvm_norte' },
  VALLE_TOLUCA: { id: 'reg-valle-toluca', path: 'edomex.valle_toluca' },
  NORTE_ATLACOMULCO: { id: 'reg-norte-atlacomulco', path: 'edomex.norte_atlacomulco' },
  SUR_VALLE_TEJUPILCO: { id: 'reg-sur-valle-tejupilco', path: 'edomex.sur_valle_tejupilco' },
};

export const EDOMEX_MUNICIPALITIES: Jurisdiction[] = KEY_MUNICIPALITIES_SEED.map((m) => {
  const reg = REGION_PATH_MAP[m.region];
  const delta = 0.065;
  return {
    id: `mun-${m.slug}`,
    parentId: reg.id,
    slug: m.slug,
    name: m.name,
    inegiCode: m.inegi,
    level: 'MUNICIPALITY',
    regionCode: m.region,
    hierarchyPath: `${reg.path}.${m.slug.replace(/-/g, '_')}`,
    center: [m.lon, m.lat],
    bbox: [m.lon - delta, m.lat - delta, m.lon + delta, m.lat + delta],
    populationEst: m.pop,
  };
});

/**
 * Directorio oficial completo de los 125 municipios del Estado de México (INEGI Clave Entidad 15)
 * para validación administrativa y expansión de derroteros municipales.
 */
export const EDOMEX_ALL_125_MUNICIPALITY_NAMES: readonly string[] = [
  'Acambay de Ruíz Castañeda', 'Acolman', 'Aculco', 'Almoloya de Alquisiras', 'Almoloya de Juárez',
  'Almoloya del Río', 'Amanalco', 'Amatepec', 'Amecameca', 'Apaxco',
  'Atenco', 'Atizapán', 'Atizapán de Zaragoza', 'Atlacomulco', 'Atlautla',
  'Axapusco', 'Ayapango', 'Calimaya', 'Capulhuac', 'Coacalco de Berriozábal',
  'Coatepec Harinas', 'Cocotitlán', 'Coyotepec', 'Cuautitlán', 'Chalco',
  'Chapa de Mota', 'Chapultepec', 'Chiautla', 'Chicoloapan', 'Chiconcuac',
  'Chimalhuacán', 'Donato Guerra', 'Ecatepec de Morelos', 'Ecatzingo', 'Huehuetoca',
  'Hueypoxtla', 'Huixquilucan', 'Isidro Fabela', 'Ixtapaluca', 'Ixtapan de la Sal',
  'Ixtapan del Oro', 'Ixtlahuaca', 'Xalatlaco', 'Jaltenco', 'Jilotepec',
  'Jilotzingo', 'Jiquipilco', 'Jocotitlán', 'Joquicingo', 'Juchitepec',
  'Lerma', 'Malinalco', 'Melchor Ocampo', 'Metepec', 'Mexicaltzingo',
  'Morelos', 'Naucalpan de Juárez', 'Nezahualcóyotl', 'Nextlalpan', 'Nicolás Romero',
  'Nopaltepec', 'Ocoyoacac', 'Ocuilan', 'El Oro', 'Otumba',
  'Otzoloapan', 'Otzolotepec', 'Ozumba', 'Papalotla', 'La Paz',
  'Polotitlán', 'Rayón', 'San Antonio la Isla', 'San Felipe del Progreso', 'San Martín de las Pirámides',
  'San Mateo Atenco', 'San Simón de Guerrero', 'Santo Tomás', 'Soyaniquilpan de Juárez', 'Sultepec',
  'Tecámac', 'Tejupilco', 'Temamatla', 'Temascalapa', 'Temascalcingo',
  'Temascaltepec', 'Temoaya', 'Tenancingo', 'Tenango del Aire', 'Tenango del Valle',
  'Teoloyucan', 'Teotihuacán', 'Tepetlaoxtoc', 'Tepetlixpa', 'Tepotzotlán',
  'Tequixquiac', 'Texcaltitlán', 'Texcalyacac', 'Texcoco', 'Tezoyuca',
  'Tianguistenco', 'Timilpan', 'Tlalmanalco', 'Tlalnepantla de Baz', 'Tlatlaya',
  'Toluca', 'Tonatico', 'Tultepec', 'Tultitlán', 'Valle de Bravo',
  'Villa de Allende', 'Villa del Carbón', 'Villa Guerrero', 'Villa Victoria', 'Xonacatlán',
  'Zacazonapan', 'Zacualpan', 'Zinacantepec', 'Zumpahuacán', 'Zumpango',
  'Cuautitlán Izcalli', 'Valle de Chalco Solidaridad', 'Luvianos', 'San José del Rincón', 'Tonanitla',
] as const;

export const ALL_EDOMEX_JURISDICTIONS: Jurisdiction[] = [
  EDOMEX_STATE_JURISDICTION,
  ...EDOMEX_REGIONS,
  ...EDOMEX_MUNICIPALITIES,
];
