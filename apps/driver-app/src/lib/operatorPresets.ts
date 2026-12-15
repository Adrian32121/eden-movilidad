import type {
  AuthenticatedUser,
  EdomexRegionCode,
  Operator,
  TransitMode,
  VehicleType,
} from '@eden/contracts';
import {
  EDOMEX_MUNICIPALITIES,
  EDOMEX_REGIONS,
  EDOMEX_ROUTES_CATALOG,
  EDOMEX_SEED_OPERATORS,
  EDOMEX_SEED_VEHICLES,
} from '@eden/edomex-catalog';

export interface CabinOperatorPreset {
  presetKey: string;
  quickLabel: string;
  corridorTag: string;
  regionLabel: string;
  operator: Operator;
  defaultVehicleId: string;
  defaultEconomicNumber: string;
  defaultRouteId: string;
  defaultRouteCode: string;
  candidateUsernames: string[];
  candidatePasswords: string[];
  fallbackUser: AuthenticatedUser;
}

export const REGION_LABELS: Record<EdomexRegionCode, string> = {
  ZMVM_ORIENTE: 'ZMVM Oriente y Volcanes',
  ZMVM_NORPONIENTE: 'ZMVM Norponiente',
  ZMVM_NORTE: 'ZMVM Norte y Cuenca AIFA',
  VALLE_TOLUCA: 'Valle de Toluca (ZMVT)',
  NORTE_ATLACOMULCO: 'Norte (Atlacomulco – Jilotepec)',
  SUR_VALLE_TEJUPILCO: 'Sur y Valle de Bravo – Tejupilco',
};

export const TRANSIT_MODE_LABELS: Record<TransitMode, string> = {
  BRT_MEXIBUS: 'BRT Mexibús',
  TELEFERICO_MEXICABLE: 'Teleférico Mexicable',
  TROLEBUS_METROPOLITANO: 'Trolebús Metropolitano',
  CONEXION_TREN: 'Enlace Tren El Insurgente',
  CORREDOR_METROPOLITANO: 'Corredor Metropolitano',
  AUTOBUS_CONCESIONADO: 'Camión Concesionado',
  MICROBUS_CONCESIONADO: 'Microbús Concesionado',
  COMBI_ALIMENTADORA: 'Combi / Van Concesionada',
  RUTA_INTERMUNICIPAL: 'Autobús Intermunicipal',
  TRANSPORTE_UNIVERSITARIO: 'Potrobús Universitario',
};

export const VEHICLE_TYPE_LABELS: Record<VehicleType, string> = {
  BRT_ARTICULATED: 'Mexibús Articulado BRT (160 pax)',
  TELEFERICO_CABIN_GROUP: 'Cabina Teleférico Mexicable',
  TROLEBUS_12M: 'Trolebús 12m Cero Emisiones',
  BUS_STANDARD: 'Camión Urbano Estándar',
  BUS_ELECTRIC: 'Camión Eléctrico',
  MIDIBUS: 'Midibús Metropolitano',
  MICROBUS: 'Microbús Concesionado Edomex',
  COMBI_CONCESIONADA: 'Combi / Urvan Concesionada',
  VAN_CONCESIONADA: 'Van / Combi Concesionada',
};

const MUNICIPALITY_NAME_BY_SLUG = new Map<string, string>(
  EDOMEX_MUNICIPALITIES.map((m) => [m.slug, m.name]),
);

export function getMunicipalityDisplayName(slug: string): string {
  return MUNICIPALITY_NAME_BY_SLUG.get(slug) ?? slug.replace(/-/g, ' ');
}

function mustFindOperator(id: string): Operator {
  const found = EDOMEX_SEED_OPERATORS.find((op) => op.id === id);
  if (!found) {
    throw new Error(`Operador semilla no encontrado en catálogo: ${id}`);
  }
  return found;
}

const DEFAULT_CANDIDATE_PASSWORDS = [
  'Operador2026!',
  'EdenEdomex2026!',
  'Eden2026!',
  'Driver2026!',
  'Edomex2026!',
];

export const CABIN_OPERATOR_PRESETS: CabinOperatorPreset[] = [
  {
    presetKey: 'toluca-xin-247',
    quickLabel: 'Toluca XIN-247',
    corridorTag: 'Corredor Paseo Tollocan · ZMVT',
    regionLabel: 'Valle de Toluca',
    operator: mustFindOperator('op-tol-01'),
    defaultVehicleId: 'veh-tol-247',
    defaultEconomicNumber: 'XIN-247',
    defaultRouteId: 'route-tol-01',
    defaultRouteCode: 'TOL-01',
    candidateUsernames: [
      'operador.toluca',
      'driver.toluca',
      'chofer.toluca',
      'op.toluca',
      'usr-driver-toluca',
    ],
    candidatePasswords: DEFAULT_CANDIDATE_PASSWORDS,
    fallbackUser: {
      id: 'usr-driver-toluca',
      username: 'driver.toluca',
      fullName: 'Ricardo Morales Hernández',
      role: 'Driver',
      organizationId: 'org-xinantecatl-toluca',
      organizationName: 'Grupo Xinantécatl Valle de Toluca',
      jurisdictionId: 'mun-toluca',
      jurisdictionSlug: 'toluca',
      hierarchyPrefix: 'edomex.valle_toluca.toluca',
      operatorId: 'op-tol-01',
      assignedVehicleId: 'veh-tol-247',
    },
  },
  {
    presetKey: 'mexibus-l1-mxb-101',
    quickLabel: 'Mexibús L1 AIFA MXB-101',
    corridorTag: 'Ciudad Azteca – Ojo de Agua – AIFA',
    regionLabel: 'ZMVM Norte y Cuenca AIFA',
    operator: mustFindOperator('op-mxb-01'),
    defaultVehicleId: 'veh-mxb-101',
    defaultEconomicNumber: 'MXB-101',
    defaultRouteId: 'route-mxb-l1',
    defaultRouteCode: 'MXB-L1',
    candidateUsernames: [
      'operador.mexibus',
      'driver.mexibus',
      'chofer.mexibus',
      'op.mexibus',
      'usr-driver-mexibus',
    ],
    candidatePasswords: DEFAULT_CANDIDATE_PASSWORDS,
    fallbackUser: {
      id: 'usr-driver-mexibus',
      username: 'driver.mexibus',
      fullName: 'Claudia Reyes Mendoza',
      role: 'Driver',
      organizationId: 'org-sitramytem',
      organizationName: 'SITRAMYTEM (Mexibús / Mexicable)',
      jurisdictionId: 'reg-zmvm-norte',
      jurisdictionSlug: 'zmvm-norte',
      hierarchyPrefix: 'edomex.zmvm_norte',
      operatorId: 'op-mxb-01',
      assignedVehicleId: 'veh-mxb-101',
    },
  },
  {
    presetKey: 'periferico-cnp-812',
    quickLabel: 'Periférico Norte CNP-812',
    corridorTag: 'Cuatro Caminos – Satélite – Izcalli',
    regionLabel: 'ZMVM Norponiente',
    operator: mustFindOperator('op-per-01'),
    defaultVehicleId: 'veh-per-812',
    defaultEconomicNumber: 'CNP-812',
    defaultRouteId: 'route-per-n1',
    defaultRouteCode: 'PER-N1',
    candidateUsernames: [
      'operador.norponiente',
      'driver.norponiente',
      'driver.periferico',
      'chofer.norponiente',
    ],
    candidatePasswords: DEFAULT_CANDIDATE_PASSWORDS,
    fallbackUser: {
      id: 'usr-driver-norponiente',
      username: 'driver.norponiente',
      fullName: 'Jorge Alberto Sánchez Cruz',
      role: 'Driver',
      organizationId: 'org-periferico-norponiente',
      organizationName: 'Corredor Norponiente Toreo – Izcalli',
      jurisdictionId: 'mun-naucalpan',
      jurisdictionSlug: 'naucalpan',
      hierarchyPrefix: 'edomex.zmvm_norponiente.naucalpan',
      operatorId: 'op-per-01',
      assignedVehicleId: 'veh-per-812',
    },
  },
  {
    presetKey: 'trolebus-chalco-trl-018',
    quickLabel: 'Trolebús Chalco TRL-018',
    corridorTag: 'CETRAM Santa Martha – Chalco Centro',
    regionLabel: 'ZMVM Oriente y Volcanes',
    operator: mustFindOperator('op-ori-01'),
    defaultVehicleId: 'veh-trl-018',
    defaultEconomicNumber: 'TRL-018',
    defaultRouteId: 'route-trl-11',
    defaultRouteCode: 'TRL-11',
    candidateUsernames: [
      'operador.oriente',
      'driver.oriente',
      'driver.chalco',
      'driver.trolebus',
    ],
    candidatePasswords: DEFAULT_CANDIDATE_PASSWORDS,
    fallbackUser: {
      id: 'usr-driver-oriente',
      username: 'driver.oriente',
      fullName: 'Miguel Ángel Domínguez Vega',
      role: 'Driver',
      organizationId: 'org-corredor-volcanes',
      organizationName: 'Corredores Oriente – Chalco – Texcoco',
      jurisdictionId: 'reg-zmvm-oriente',
      jurisdictionSlug: 'zmvm-oriente',
      hierarchyPrefix: 'edomex.zmvm_oriente',
      operatorId: 'op-ori-01',
      assignedVehicleId: 'veh-trl-018',
    },
  },
  {
    presetKey: 'regional-atlacomulco-reg-901',
    quickLabel: 'Regional Norte Atlacomulco REG-901',
    corridorTag: 'Toluca – Ixtlahuaca – Atlacomulco – Jilotepec',
    regionLabel: 'Norte (Atlacomulco – Jilotepec)',
    operator: mustFindOperator('op-reg-01'),
    defaultVehicleId: 'veh-reg-901',
    defaultEconomicNumber: 'REG-901',
    defaultRouteId: 'route-atl-n1',
    defaultRouteCode: 'ATL-N1',
    candidateUsernames: [
      'operador.regional',
      'driver.regional',
      'driver.atlacomulco',
      'chofer.regional',
    ],
    candidatePasswords: DEFAULT_CANDIDATE_PASSWORDS,
    fallbackUser: {
      id: 'usr-driver-regional',
      username: 'driver.regional',
      fullName: 'Fernando Estrada Mondragón',
      role: 'Driver',
      organizationId: 'org-regional-norte-sur',
      organizationName: 'Enlace Regional Atlacomulco – Valle – Sur',
      jurisdictionId: 'mun-atlacomulco',
      jurisdictionSlug: 'atlacomulco',
      hierarchyPrefix: 'edomex.norte_atlacomulco.atlacomulco',
      operatorId: 'op-reg-01',
      assignedVehicleId: 'veh-reg-901',
    },
  },
];

export {
  EDOMEX_MUNICIPALITIES,
  EDOMEX_REGIONS,
  EDOMEX_ROUTES_CATALOG,
  EDOMEX_SEED_OPERATORS,
  EDOMEX_SEED_VEHICLES,
};
