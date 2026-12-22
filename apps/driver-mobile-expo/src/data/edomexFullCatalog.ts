import type { MobileFleetKind } from '../services/compactTelemetry.ts';

export interface MobileCatalogStop {
  stopId: string;
  name: string;
  latitude: number;
  longitude: number;
  isTransferHub: boolean;
}

export interface MobileCatalogRoute {
  id: string;
  code: string;
  shortName: string;
  originName: string;
  destinationName: string;
  colorHex: string;
  regionCode: string;
  fareMxn: number;
  frequencyPeakMin: number;
  operatingHours: string;
  lengthKm: number;
  kind: MobileFleetKind;
  vehicleId: string;
  economicNumber: string;
  licensePlate: string;
  isAccessible: boolean;
  stops: MobileCatalogStop[];
  /** [lat, lon] reales OSRM sentido Ida */
  idaPts: Array<[number, number]>;
  /** [lat, lon] reales OSRM sentido Vuelta */
  vueltaPts: Array<[number, number]>;
}

export const EDOMEX_MACRO_REGIONS = [
  { code: 'ALL', label: 'Todo Edomex (22)' },
  { code: 'VALLE_TOLUCA', label: 'Valle de Toluca' },
  { code: 'ZMVM_ORIENTE', label: 'Oriente y Volcanes' },
  { code: 'ZMVM_NORPONIENTE', label: 'Norponiente' },
  { code: 'ZMVM_NORTE', label: 'Norte y AIFA' },
  { code: 'NORTE_ATLACOMULCO', label: 'Norte Atlacomulco' },
  { code: 'SUR_VALLE_TEJUPILCO', label: 'Sur y Valle de Bravo' },
] as const;

export const EDOMEX_MOBILE_OPERATORS = [
  {
    "id": "op-tol-01",
    "fullName": "Ricardo Morales Hernández",
    "badgeCode": "OP-ZMVT-1042",
    "organizationName": "Grupo Xinantécatl Valle de Toluca",
    "preferredRouteId": "route-tol-01"
  },
  {
    "id": "op-mxb-01",
    "fullName": "Claudia Reyes Mendoza",
    "badgeCode": "OP-MXB-0219",
    "organizationName": "SITRAMYTEM (Mexibús / Mexicable)",
    "preferredRouteId": "route-mxb-l1"
  },
  {
    "id": "op-per-01",
    "fullName": "Jorge Alberto Sánchez Cruz",
    "badgeCode": "OP-CNP-0511",
    "organizationName": "Corredor Norponiente Toreo – Izcalli",
    "preferredRouteId": "route-per-n1"
  },
  {
    "id": "op-ori-01",
    "fullName": "Miguel Ángel Domínguez Vega",
    "badgeCode": "OP-ORI-0338",
    "organizationName": "Corredores Oriente – Chalco – Texcoco",
    "preferredRouteId": "route-trl-11"
  },
  {
    "id": "op-reg-01",
    "fullName": "Fernando Estrada Mondragón",
    "badgeCode": "OP-REG-0109",
    "organizationName": "Enlace Regional Atlacomulco – Valle – Sur",
    "preferredRouteId": "route-atl-n1"
  }
] as const;

export const EDOMEX_MOBILE_ROUTES: readonly MobileCatalogRoute[] = [
  {
    "id": "route-mxb-l1",
    "code": "MXB-L1",
    "shortName": "Mexibús L1",
    "originName": "Ciudad Azteca",
    "destinationName": "Terminal AIFA",
    "colorHex": "#D9262E",
    "regionCode": "ZMVM_NORTE",
    "fareMxn": 9,
    "frequencyPeakMin": 4,
    "operatingHours": "04:30 - 00:30",
    "lengthKm": 46.3,
    "kind": "MEXIBUS",
    "vehicleId": "veh-mxb-101",
    "economicNumber": "MXB-101",
    "licensePlate": "A-41028-K",
    "isAccessible": true,
    "stops": [
      {
        "stopId": "stop-mxb-l1-0-1",
        "name": "CETRAM Ciudad Azteca",
        "latitude": 19.53465,
        "longitude": -99.02763,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxb-l1-0-2",
        "name": "Unitec / Primero de Mayo",
        "latitude": 19.55821,
        "longitude": -99.02179,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxb-l1-0-3",
        "name": "Hospital / Las Américas",
        "latitude": 19.58232,
        "longitude": -99.01677,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxb-l1-0-4",
        "name": "Central de Abasto Ecatepec",
        "latitude": 19.62272,
        "longitude": -99.00596,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxb-l1-0-5",
        "name": "Terminal Ojo de Agua",
        "latitude": 19.67577,
        "longitude": -99.00948,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxb-l1-0-6",
        "name": "Loma Bonita / Ozumbilla",
        "latitude": 19.69635,
        "longitude": -99.00492,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mxb-l1-0-7",
        "name": "Terminal de Pasajeros AIFA",
        "latitude": 19.73686,
        "longitude": -99.01974,
        "isTransferHub": true
      }
    ],
    "idaPts": [
      [
        19.53465,
        -99.02763
      ],
      [
        19.53004,
        -99.03096
      ],
      [
        19.53114,
        -99.03376
      ],
      [
        19.53317,
        -99.0389
      ],
      [
        19.53521,
        -99.04415
      ],
      [
        19.54178,
        -99.03928
      ],
      [
        19.54583,
        -99.03555
      ],
      [
        19.55563,
        -99.02656
      ],
      [
        19.55756,
        -99.0216
      ],
      [
        19.56246,
        -99.02028
      ],
      [
        19.5665,
        -99.01661
      ],
      [
        19.57125,
        -99.0188
      ],
      [
        19.57464,
        -99.02118
      ],
      [
        19.57914,
        -99.02403
      ],
      [
        19.57902,
        -99.0207
      ],
      [
        19.58211,
        -99.01744
      ],
      [
        19.58043,
        -99.0195
      ],
      [
        19.57993,
        -99.02399
      ],
      [
        19.58653,
        -99.02508
      ],
      [
        19.59405,
        -99.02028
      ],
      [
        19.60415,
        -99.01371
      ],
      [
        19.61163,
        -99.00852
      ],
      [
        19.61853,
        -99.00422
      ],
      [
        19.62113,
        -99.00446
      ],
      [
        19.6209,
        -99.00607
      ],
      [
        19.6208,
        -99.00568
      ],
      [
        19.6274,
        -99.0025
      ],
      [
        19.63469,
        -99.00198
      ],
      [
        19.64571,
        -99.00478
      ],
      [
        19.6521,
        -99.00493
      ],
      [
        19.65958,
        -99.00449
      ],
      [
        19.67122,
        -99.00766
      ],
      [
        19.67758,
        -99.00704
      ],
      [
        19.67534,
        -99.00147
      ],
      [
        19.68098,
        -98.99524
      ],
      [
        19.68687,
        -98.99009
      ],
      [
        19.68998,
        -98.99497
      ],
      [
        19.69227,
        -99.00234
      ],
      [
        19.69538,
        -99.00366
      ],
      [
        19.69524,
        -99.00392
      ],
      [
        19.69205,
        -99.00199
      ],
      [
        19.6888,
        -98.99403
      ],
      [
        19.68557,
        -98.99089
      ],
      [
        19.67851,
        -98.99893
      ],
      [
        19.67303,
        -99.00309
      ],
      [
        19.67193,
        -99.00696
      ],
      [
        19.6736,
        -99.01549
      ],
      [
        19.67347,
        -99.02079
      ],
      [
        19.67545,
        -99.03028
      ],
      [
        19.68069,
        -99.03892
      ],
      [
        19.68768,
        -99.04152
      ],
      [
        19.71725,
        -99.03848
      ],
      [
        19.72451,
        -99.03816
      ],
      [
        19.72618,
        -99.03394
      ],
      [
        19.72929,
        -99.02819
      ],
      [
        19.73686,
        -99.01974
      ]
    ],
    "vueltaPts": [
      [
        19.73686,
        -99.01974
      ],
      [
        19.72944,
        -99.02824
      ],
      [
        19.72478,
        -99.0355
      ],
      [
        19.72469,
        -99.03809
      ],
      [
        19.72575,
        -99.03907
      ],
      [
        19.72424,
        -99.03968
      ],
      [
        19.69892,
        -99.03885
      ],
      [
        19.68283,
        -99.04273
      ],
      [
        19.67795,
        -99.0349
      ],
      [
        19.6716,
        -99.02447
      ],
      [
        19.67087,
        -99.01734
      ],
      [
        19.6718,
        -99.00855
      ],
      [
        19.67253,
        -99.00459
      ],
      [
        19.67548,
        -99.00137
      ],
      [
        19.68178,
        -98.99452
      ],
      [
        19.6873,
        -98.99036
      ],
      [
        19.69239,
        -98.99895
      ],
      [
        19.69271,
        -99.00398
      ],
      [
        19.69547,
        -99.00389
      ],
      [
        19.69271,
        -99.00398
      ],
      [
        19.69122,
        -98.99752
      ],
      [
        19.68691,
        -98.9906
      ],
      [
        19.68201,
        -98.99446
      ],
      [
        19.67542,
        -99.00159
      ],
      [
        19.67683,
        -99.00806
      ],
      [
        19.66885,
        -99.00514
      ],
      [
        19.65591,
        -99.00489
      ],
      [
        19.64951,
        -99.00531
      ],
      [
        19.63933,
        -99.00315
      ],
      [
        19.63308,
        -99.00219
      ],
      [
        19.62496,
        -99.0035
      ],
      [
        19.62051,
        -99.00636
      ],
      [
        19.62057,
        -99.00546
      ],
      [
        19.61883,
        -99.00414
      ],
      [
        19.61116,
        -99.00912
      ],
      [
        19.60483,
        -99.01413
      ],
      [
        19.60014,
        -99.01685
      ],
      [
        19.59428,
        -99.02044
      ],
      [
        19.58894,
        -99.02494
      ],
      [
        19.58834,
        -99.02574
      ],
      [
        19.58578,
        -99.02226
      ],
      [
        19.58256,
        -99.02082
      ],
      [
        19.58151,
        -99.01708
      ],
      [
        19.57927,
        -99.02283
      ],
      [
        19.58549,
        -99.02607
      ],
      [
        19.58681,
        -99.02537
      ],
      [
        19.58189,
        -99.02618
      ],
      [
        19.5777,
        -99.02465
      ],
      [
        19.57606,
        -99.02509
      ],
      [
        19.57109,
        -99.01899
      ],
      [
        19.56426,
        -99.01904
      ],
      [
        19.55851,
        -99.0239
      ],
      [
        19.55645,
        -99.0189
      ],
      [
        19.55088,
        -99.02098
      ],
      [
        19.5422,
        -99.0247
      ],
      [
        19.53465,
        -99.02763
      ]
    ]
  },
  {
    "id": "route-mxb-l2",
    "code": "MXB-L2",
    "shortName": "Mexibús L2",
    "originName": "Las Américas",
    "destinationName": "La Quebrada",
    "colorHex": "#E11D74",
    "regionCode": "ZMVM_NORPONIENTE",
    "fareMxn": 9,
    "frequencyPeakMin": 4,
    "operatingHours": "04:30 - 00:15",
    "lengthKm": 29.5,
    "kind": "MEXIBUS",
    "vehicleId": "veh-mxb-204",
    "economicNumber": "MXB-204",
    "licensePlate": "A-41892-K",
    "isAccessible": true,
    "stops": [
      {
        "stopId": "stop-mxb-l2-0-1",
        "name": "Las Américas",
        "latitude": 19.58232,
        "longitude": -99.01677,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxb-l2-0-2",
        "name": "Puente de Fierro",
        "latitude": 19.60262,
        "longitude": -99.04642,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxb-l2-0-3",
        "name": "San Carlos / Guadalupe Victoria",
        "latitude": 19.61902,
        "longitude": -99.0726,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mxb-l2-0-4",
        "name": "Coacalco Berriozábal / Cosmopol",
        "latitude": 19.63458,
        "longitude": -99.10078,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mxb-l2-0-5",
        "name": "Cartagena / Chilpan",
        "latitude": 19.6271,
        "longitude": -99.14664,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mxb-l2-0-6",
        "name": "Lechería",
        "latitude": 19.61313,
        "longitude": -99.18408,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxb-l2-0-7",
        "name": "Terminal La Quebrada",
        "latitude": 19.60202,
        "longitude": -99.20215,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.58232,
        -99.01677
      ],
      [
        19.5813,
        -99.01754
      ],
      [
        19.58325,
        -99.02083
      ],
      [
        19.5856,
        -99.02165
      ],
      [
        19.587,
        -99.02165
      ],
      [
        19.58668,
        -99.02244
      ],
      [
        19.5886,
        -99.02616
      ],
      [
        19.59284,
        -99.02886
      ],
      [
        19.59795,
        -99.03204
      ],
      [
        19.60203,
        -99.03428
      ],
      [
        19.59923,
        -99.03589
      ],
      [
        19.59571,
        -99.03759
      ],
      [
        19.59469,
        -99.04096
      ],
      [
        19.5985,
        -99.04604
      ],
      [
        19.60155,
        -99.04713
      ],
      [
        19.60449,
        -99.0466
      ],
      [
        19.60623,
        -99.04978
      ],
      [
        19.60681,
        -99.05084
      ],
      [
        19.61094,
        -99.05853
      ],
      [
        19.61454,
        -99.06143
      ],
      [
        19.61846,
        -99.06674
      ],
      [
        19.6221,
        -99.07286
      ],
      [
        19.61863,
        -99.0714
      ],
      [
        19.61847,
        -99.07335
      ],
      [
        19.61703,
        -99.07539
      ],
      [
        19.62225,
        -99.07304
      ],
      [
        19.62578,
        -99.07833
      ],
      [
        19.62815,
        -99.08209
      ],
      [
        19.63013,
        -99.08671
      ],
      [
        19.63368,
        -99.09607
      ],
      [
        19.63471,
        -99.09946
      ],
      [
        19.63398,
        -99.10064
      ],
      [
        19.63505,
        -99.10039
      ],
      [
        19.63581,
        -99.10577
      ],
      [
        19.63631,
        -99.10958
      ],
      [
        19.63471,
        -99.11425
      ],
      [
        19.63322,
        -99.11837
      ],
      [
        19.63077,
        -99.12508
      ],
      [
        19.62973,
        -99.13127
      ],
      [
        19.62752,
        -99.14237
      ],
      [
        19.62632,
        -99.14697
      ],
      [
        19.62433,
        -99.15467
      ],
      [
        19.62302,
        -99.15969
      ],
      [
        19.62174,
        -99.16466
      ],
      [
        19.62069,
        -99.16875
      ],
      [
        19.6195,
        -99.17341
      ],
      [
        19.61768,
        -99.17824
      ],
      [
        19.61308,
        -99.18122
      ],
      [
        19.61234,
        -99.18402
      ],
      [
        19.60848,
        -99.18205
      ],
      [
        19.60339,
        -99.18846
      ],
      [
        19.5994,
        -99.19038
      ],
      [
        19.59847,
        -99.19148
      ],
      [
        19.59875,
        -99.19679
      ],
      [
        19.59984,
        -99.2009
      ],
      [
        19.60202,
        -99.20215
      ]
    ],
    "vueltaPts": [
      [
        19.60202,
        -99.20215
      ],
      [
        19.6025,
        -99.1997
      ],
      [
        19.60318,
        -99.20193
      ],
      [
        19.60368,
        -99.20414
      ],
      [
        19.60577,
        -99.20592
      ],
      [
        19.60432,
        -99.20574
      ],
      [
        19.60091,
        -99.20204
      ],
      [
        19.5976,
        -99.19923
      ],
      [
        19.59801,
        -99.19157
      ],
      [
        19.60068,
        -99.18858
      ],
      [
        19.60355,
        -99.18797
      ],
      [
        19.60812,
        -99.18049
      ],
      [
        19.61195,
        -99.18112
      ],
      [
        19.61231,
        -99.18378
      ],
      [
        19.61315,
        -99.18176
      ],
      [
        19.61394,
        -99.18082
      ],
      [
        19.61755,
        -99.17811
      ],
      [
        19.61959,
        -99.17212
      ],
      [
        19.62088,
        -99.16726
      ],
      [
        19.62261,
        -99.16059
      ],
      [
        19.62394,
        -99.15544
      ],
      [
        19.62565,
        -99.14875
      ],
      [
        19.62642,
        -99.14637
      ],
      [
        19.62821,
        -99.13887
      ],
      [
        19.62977,
        -99.12972
      ],
      [
        19.63099,
        -99.12379
      ],
      [
        19.63229,
        -99.12025
      ],
      [
        19.63405,
        -99.11545
      ],
      [
        19.63608,
        -99.10961
      ],
      [
        19.63472,
        -99.10132
      ],
      [
        19.63458,
        -99.09913
      ],
      [
        19.6325,
        -99.09328
      ],
      [
        19.62971,
        -99.0861
      ],
      [
        19.62806,
        -99.08239
      ],
      [
        19.62543,
        -99.07817
      ],
      [
        19.62223,
        -99.07305
      ],
      [
        19.61916,
        -99.07025
      ],
      [
        19.61861,
        -99.07327
      ],
      [
        19.61903,
        -99.06801
      ],
      [
        19.61679,
        -99.06452
      ],
      [
        19.61414,
        -99.06143
      ],
      [
        19.6108,
        -99.05875
      ],
      [
        19.60481,
        -99.05414
      ],
      [
        19.60256,
        -99.05072
      ],
      [
        19.6038,
        -99.04561
      ],
      [
        19.60089,
        -99.0401
      ],
      [
        19.59903,
        -99.03586
      ],
      [
        19.60149,
        -99.03435
      ],
      [
        19.6007,
        -99.03369
      ],
      [
        19.59473,
        -99.03018
      ],
      [
        19.58951,
        -99.02694
      ],
      [
        19.58764,
        -99.02441
      ],
      [
        19.58618,
        -99.02224
      ],
      [
        19.58452,
        -99.02172
      ],
      [
        19.58256,
        -99.02082
      ],
      [
        19.58232,
        -99.01677
      ]
    ]
  },
  {
    "id": "route-mxb-l3",
    "code": "MXB-L3",
    "shortName": "Mexibús L3",
    "originName": "Pantitlán",
    "destinationName": "Chimalhuacán",
    "colorHex": "#0EA5E9",
    "regionCode": "ZMVM_ORIENTE",
    "fareMxn": 9,
    "frequencyPeakMin": 3,
    "operatingHours": "04:30 - 00:30",
    "lengthKm": 19.7,
    "kind": "MEXIBUS",
    "vehicleId": "veh-mxb-312",
    "economicNumber": "MXB-312",
    "licensePlate": "A-42510-K",
    "isAccessible": true,
    "stops": [
      {
        "stopId": "stop-mxb-l3-0-1",
        "name": "CETRAM Pantitlán",
        "latitude": 19.41551,
        "longitude": -99.07258,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxb-l3-0-2",
        "name": "El Barquito / Vicente Riva Palacio",
        "latitude": 19.4091,
        "longitude": -99.04428,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mxb-l3-0-3",
        "name": "Palacio Municipal Nezahualcóyotl",
        "latitude": 19.40058,
        "longitude": -99.01475,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxb-l3-0-4",
        "name": "General Vicente Villada",
        "latitude": 19.39477,
        "longitude": -98.99513,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mxb-l3-0-5",
        "name": "Las Torres / Guerrero Chimalli",
        "latitude": 19.41576,
        "longitude": -98.96751,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mxb-l3-0-6",
        "name": "Terminal Acuitlapilco Chimalhuacán",
        "latitude": 19.4316,
        "longitude": -98.94821,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.41551,
        -99.07258
      ],
      [
        19.41762,
        -99.07089
      ],
      [
        19.41749,
        -99.06902
      ],
      [
        19.41676,
        -99.0631
      ],
      [
        19.41616,
        -99.05843
      ],
      [
        19.41515,
        -99.05531
      ],
      [
        19.41443,
        -99.05371
      ],
      [
        19.41319,
        -99.05092
      ],
      [
        19.41176,
        -99.04768
      ],
      [
        19.41052,
        -99.0449
      ],
      [
        19.40681,
        -99.04478
      ],
      [
        19.40554,
        -99.04194
      ],
      [
        19.40366,
        -99.03775
      ],
      [
        19.40256,
        -99.03528
      ],
      [
        19.40112,
        -99.03209
      ],
      [
        19.39977,
        -99.02912
      ],
      [
        19.39978,
        -99.02854
      ],
      [
        19.39934,
        -99.02728
      ],
      [
        19.39893,
        -99.02644
      ],
      [
        19.39761,
        -99.02368
      ],
      [
        19.39587,
        -99.02012
      ],
      [
        19.39906,
        -99.01613
      ],
      [
        19.40004,
        -99.01316
      ],
      [
        19.3989,
        -99.0108
      ],
      [
        19.39805,
        -99.00905
      ],
      [
        19.3986,
        -99.00492
      ],
      [
        19.39709,
        -99.00179
      ],
      [
        19.39538,
        -98.99824
      ],
      [
        19.39477,
        -98.99513
      ],
      [
        19.39694,
        -98.99099
      ],
      [
        19.40177,
        -98.98892
      ],
      [
        19.4077,
        -98.9884
      ],
      [
        19.41034,
        -98.98826
      ],
      [
        19.41274,
        -98.98924
      ],
      [
        19.41398,
        -98.98844
      ],
      [
        19.41328,
        -98.98542
      ],
      [
        19.41219,
        -98.98119
      ],
      [
        19.41149,
        -98.97846
      ],
      [
        19.41055,
        -98.97477
      ],
      [
        19.41421,
        -98.97429
      ],
      [
        19.41603,
        -98.97351
      ],
      [
        19.41691,
        -98.971
      ],
      [
        19.41593,
        -98.96853
      ],
      [
        19.41676,
        -98.96683
      ],
      [
        19.41851,
        -98.96638
      ],
      [
        19.42008,
        -98.96681
      ],
      [
        19.42178,
        -98.96422
      ],
      [
        19.42278,
        -98.96271
      ],
      [
        19.4271,
        -98.96356
      ],
      [
        19.42971,
        -98.96122
      ],
      [
        19.4312,
        -98.95888
      ],
      [
        19.43123,
        -98.95626
      ],
      [
        19.43125,
        -98.95388
      ],
      [
        19.43118,
        -98.94983
      ],
      [
        19.43122,
        -98.94712
      ],
      [
        19.4316,
        -98.94821
      ]
    ],
    "vueltaPts": [
      [
        19.4316,
        -98.94821
      ],
      [
        19.43154,
        -98.95147
      ],
      [
        19.43154,
        -98.95488
      ],
      [
        19.43151,
        -98.9578
      ],
      [
        19.43142,
        -98.9593
      ],
      [
        19.43003,
        -98.96135
      ],
      [
        19.42814,
        -98.96377
      ],
      [
        19.42512,
        -98.96318
      ],
      [
        19.42199,
        -98.96317
      ],
      [
        19.42107,
        -98.96573
      ],
      [
        19.41875,
        -98.96639
      ],
      [
        19.4171,
        -98.96634
      ],
      [
        19.41582,
        -98.96773
      ],
      [
        19.41671,
        -98.97067
      ],
      [
        19.4185,
        -98.97332
      ],
      [
        19.41969,
        -98.9747
      ],
      [
        19.41778,
        -98.97665
      ],
      [
        19.41564,
        -98.97831
      ],
      [
        19.41383,
        -98.97897
      ],
      [
        19.41273,
        -98.97952
      ],
      [
        19.41234,
        -98.98053
      ],
      [
        19.41355,
        -98.98529
      ],
      [
        19.41399,
        -98.98769
      ],
      [
        19.41463,
        -98.99068
      ],
      [
        19.41355,
        -99.00021
      ],
      [
        19.40179,
        -99.00651
      ],
      [
        19.40008,
        -99.00313
      ],
      [
        19.39835,
        -98.99955
      ],
      [
        19.39649,
        -98.99569
      ],
      [
        19.39483,
        -98.99712
      ],
      [
        19.39668,
        -99.00094
      ],
      [
        19.3984,
        -99.00452
      ],
      [
        19.39786,
        -99.00866
      ],
      [
        19.39885,
        -99.01069
      ],
      [
        19.40023,
        -99.01354
      ],
      [
        19.39925,
        -99.01651
      ],
      [
        19.39665,
        -99.02119
      ],
      [
        19.3982,
        -99.02434
      ],
      [
        19.3992,
        -99.02639
      ],
      [
        19.39976,
        -99.02756
      ],
      [
        19.4003,
        -99.02872
      ],
      [
        19.40061,
        -99.03036
      ],
      [
        19.40207,
        -99.0336
      ],
      [
        19.40287,
        -99.03538
      ],
      [
        19.40389,
        -99.03763
      ],
      [
        19.4058,
        -99.04183
      ],
      [
        19.41,
        -99.04372
      ],
      [
        19.40532,
        -99.04614
      ],
      [
        19.40045,
        -99.04848
      ],
      [
        19.39822,
        -99.0523
      ],
      [
        19.3985,
        -99.05413
      ],
      [
        19.39781,
        -99.05713
      ],
      [
        19.40782,
        -99.0745
      ],
      [
        19.40907,
        -99.07646
      ],
      [
        19.41124,
        -99.07532
      ],
      [
        19.41551,
        -99.07258
      ]
    ]
  },
  {
    "id": "route-mxb-l4",
    "code": "MXB-L4",
    "shortName": "Mexibús L4",
    "originName": "Indios Verdes",
    "destinationName": "UMB Tecámac",
    "colorHex": "#EA580C",
    "regionCode": "ZMVM_ORIENTE",
    "fareMxn": 9,
    "frequencyPeakMin": 4,
    "operatingHours": "04:30 - 00:15",
    "lengthKm": 40.5,
    "kind": "MEXIBUS",
    "vehicleId": "veh-mxb-408",
    "economicNumber": "MXB-408",
    "licensePlate": "A-44081-K",
    "isAccessible": true,
    "stops": [
      {
        "stopId": "stop-mxb-l4-0-1",
        "name": "CETRAM Indios Verdes",
        "latitude": 19.49545,
        "longitude": -99.11972,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxb-l4-0-2",
        "name": "Periférico / Santa Clara",
        "latitude": 19.53985,
        "longitude": -99.06291,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxb-l4-0-3",
        "name": "Tulpetlac / Siervo de la Nación",
        "latitude": 19.56927,
        "longitude": -99.0493,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mxb-l4-0-4",
        "name": "Puente de Fierro",
        "latitude": 19.60262,
        "longitude": -99.04642,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxb-l4-0-5",
        "name": "Central de Abasto Ecatepec",
        "latitude": 19.62272,
        "longitude": -99.00596,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxb-l4-0-6",
        "name": "Héroes Tecámac / Santo Tomás",
        "latitude": 19.65623,
        "longitude": -98.99587,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mxb-l4-0-7",
        "name": "Terminal UMB Tecámac",
        "latitude": 19.71272,
        "longitude": -98.96893,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.49545,
        -99.11972
      ],
      [
        19.493,
        -99.12105
      ],
      [
        19.49098,
        -99.12051
      ],
      [
        19.49822,
        -99.11859
      ],
      [
        19.50285,
        -99.11548
      ],
      [
        19.50683,
        -99.10814
      ],
      [
        19.51144,
        -99.10316
      ],
      [
        19.51871,
        -99.09807
      ],
      [
        19.5204,
        -99.09447
      ],
      [
        19.52224,
        -99.08977
      ],
      [
        19.5218,
        -99.08407
      ],
      [
        19.52864,
        -99.0773
      ],
      [
        19.53123,
        -99.07185
      ],
      [
        19.53453,
        -99.06548
      ],
      [
        19.53846,
        -99.05957
      ],
      [
        19.54031,
        -99.06259
      ],
      [
        19.53912,
        -99.06046
      ],
      [
        19.54071,
        -99.05756
      ],
      [
        19.54656,
        -99.05296
      ],
      [
        19.55085,
        -99.05192
      ],
      [
        19.55368,
        -99.05104
      ],
      [
        19.55951,
        -99.04806
      ],
      [
        19.5643,
        -99.04581
      ],
      [
        19.56909,
        -99.04879
      ],
      [
        19.57266,
        -99.05279
      ],
      [
        19.57957,
        -99.04931
      ],
      [
        19.58365,
        -99.04685
      ],
      [
        19.58732,
        -99.04281
      ],
      [
        19.59,
        -99.04446
      ],
      [
        19.59379,
        -99.0441
      ],
      [
        19.59682,
        -99.04702
      ],
      [
        19.59976,
        -99.04821
      ],
      [
        19.60166,
        -99.04146
      ],
      [
        19.59904,
        -99.03584
      ],
      [
        19.60206,
        -99.03409
      ],
      [
        19.60799,
        -99.0274
      ],
      [
        19.61615,
        -99.0127
      ],
      [
        19.62057,
        -99.00546
      ],
      [
        19.62124,
        -99.00689
      ],
      [
        19.62152,
        -99.00472
      ],
      [
        19.62992,
        -99.00199
      ],
      [
        19.63574,
        -99.00196
      ],
      [
        19.64571,
        -99.00478
      ],
      [
        19.6475,
        -98.99846
      ],
      [
        19.64865,
        -98.9959
      ],
      [
        19.65592,
        -98.99647
      ],
      [
        19.65687,
        -98.99718
      ],
      [
        19.66294,
        -99.00232
      ],
      [
        19.66991,
        -99.0038
      ],
      [
        19.67466,
        -99.00198
      ],
      [
        19.68049,
        -98.99585
      ],
      [
        19.68616,
        -98.99022
      ],
      [
        19.69304,
        -98.98433
      ],
      [
        19.7069,
        -98.97709
      ],
      [
        19.71459,
        -98.97334
      ],
      [
        19.71272,
        -98.96893
      ]
    ],
    "vueltaPts": [
      [
        19.71272,
        -98.96893
      ],
      [
        19.71311,
        -98.97424
      ],
      [
        19.70385,
        -98.97875
      ],
      [
        19.69386,
        -98.98396
      ],
      [
        19.68882,
        -98.98813
      ],
      [
        19.68425,
        -98.9922
      ],
      [
        19.67814,
        -98.99938
      ],
      [
        19.67303,
        -99.00309
      ],
      [
        19.66782,
        -99.00406
      ],
      [
        19.66294,
        -99.00232
      ],
      [
        19.66119,
        -98.99437
      ],
      [
        19.65692,
        -98.99733
      ],
      [
        19.65149,
        -98.99531
      ],
      [
        19.64821,
        -98.99778
      ],
      [
        19.64597,
        -99.00205
      ],
      [
        19.64068,
        -99.00355
      ],
      [
        19.63475,
        -99.00215
      ],
      [
        19.62929,
        -99.00229
      ],
      [
        19.62114,
        -99.00511
      ],
      [
        19.62272,
        -99.00596
      ],
      [
        19.62015,
        -99.0063
      ],
      [
        19.6146,
        -99.01512
      ],
      [
        19.61579,
        -99.02156
      ],
      [
        19.61478,
        -99.0328
      ],
      [
        19.61377,
        -99.0434
      ],
      [
        19.61168,
        -99.04914
      ],
      [
        19.60813,
        -99.05362
      ],
      [
        19.603,
        -99.05152
      ],
      [
        19.60359,
        -99.04523
      ],
      [
        19.59843,
        -99.04343
      ],
      [
        19.59414,
        -99.04028
      ],
      [
        19.58757,
        -99.04112
      ],
      [
        19.58041,
        -99.04208
      ],
      [
        19.57392,
        -99.04299
      ],
      [
        19.57052,
        -99.04352
      ],
      [
        19.5686,
        -99.04919
      ],
      [
        19.56756,
        -99.04564
      ],
      [
        19.56059,
        -99.04775
      ],
      [
        19.55341,
        -99.0514
      ],
      [
        19.55089,
        -99.05214
      ],
      [
        19.54809,
        -99.05281
      ],
      [
        19.5459,
        -99.05351
      ],
      [
        19.54047,
        -99.05803
      ],
      [
        19.53908,
        -99.06132
      ],
      [
        19.53824,
        -99.0631
      ],
      [
        19.53321,
        -99.06935
      ],
      [
        19.53116,
        -99.07497
      ],
      [
        19.52684,
        -99.08282
      ],
      [
        19.52495,
        -99.08788
      ],
      [
        19.52177,
        -99.09178
      ],
      [
        19.52059,
        -99.09578
      ],
      [
        19.51904,
        -99.09826
      ],
      [
        19.51137,
        -99.10367
      ],
      [
        19.5068,
        -99.10849
      ],
      [
        19.50229,
        -99.11687
      ],
      [
        19.49545,
        -99.11972
      ]
    ]
  },
  {
    "id": "route-mxc-l1",
    "code": "MXC-L1",
    "shortName": "Mexicable L1",
    "originName": "Santa Clara",
    "destinationName": "La Cañada",
    "colorHex": "#9333EA",
    "regionCode": "ZMVM_ORIENTE",
    "fareMxn": 9,
    "frequencyPeakMin": 1,
    "operatingHours": "05:00 - 23:00",
    "lengthKm": 3.9,
    "kind": "CAMION",
    "vehicleId": "veh-mxb-101",
    "economicNumber": "MXB-101",
    "licensePlate": "A-41028-K",
    "isAccessible": true,
    "stops": [
      {
        "stopId": "stop-mxc-l1-0-1",
        "name": "Santa Clara",
        "latitude": 19.5398,
        "longitude": -99.0628,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxc-l1-0-2",
        "name": "Hank González",
        "latitude": 19.5465,
        "longitude": -99.0734,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxc-l1-0-3",
        "name": "Fátima / Tablas del Pozo",
        "latitude": 19.5542,
        "longitude": -99.0826,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mxc-l1-0-4",
        "name": "La Cañada",
        "latitude": 19.561,
        "longitude": -99.0924,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.5398,
        -99.0628
      ],
      [
        19.54315,
        -99.0681
      ],
      [
        19.5465,
        -99.0734
      ],
      [
        19.55035,
        -99.078
      ],
      [
        19.5542,
        -99.0826
      ],
      [
        19.5576,
        -99.0875
      ],
      [
        19.561,
        -99.0924
      ]
    ],
    "vueltaPts": [
      [
        19.561,
        -99.0924
      ],
      [
        19.5576,
        -99.0875
      ],
      [
        19.5542,
        -99.0826
      ],
      [
        19.55035,
        -99.078
      ],
      [
        19.5465,
        -99.0734
      ],
      [
        19.54315,
        -99.0681
      ],
      [
        19.5398,
        -99.0628
      ]
    ]
  },
  {
    "id": "route-mxc-l2",
    "code": "MXC-L2",
    "shortName": "Mexicable L2",
    "originName": "Indios Verdes",
    "destinationName": "Hank González II",
    "colorHex": "#16A34A",
    "regionCode": "ZMVM_ORIENTE",
    "fareMxn": 9,
    "frequencyPeakMin": 1,
    "operatingHours": "05:00 - 23:00",
    "lengthKm": 7.5,
    "kind": "CAMION",
    "vehicleId": "veh-mxb-101",
    "economicNumber": "MXB-101",
    "licensePlate": "A-41028-K",
    "isAccessible": true,
    "stops": [
      {
        "stopId": "stop-mxc-l2-0-1",
        "name": "Indios Verdes",
        "latitude": 19.4954,
        "longitude": -99.1195,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mxc-l2-0-2",
        "name": "Tanque de Agua / Periférico",
        "latitude": 19.5142,
        "longitude": -99.1058,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mxc-l2-0-3",
        "name": "San Isidro / Dr. Jorge Jiménez Cantú",
        "latitude": 19.5326,
        "longitude": -99.0914,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mxc-l2-0-4",
        "name": "Hank González II",
        "latitude": 19.5468,
        "longitude": -99.0738,
        "isTransferHub": true
      }
    ],
    "idaPts": [
      [
        19.4954,
        -99.1195
      ],
      [
        19.5048,
        -99.11265
      ],
      [
        19.5142,
        -99.1058
      ],
      [
        19.5234,
        -99.0986
      ],
      [
        19.5326,
        -99.0914
      ],
      [
        19.5397,
        -99.0826
      ],
      [
        19.5468,
        -99.0738
      ]
    ],
    "vueltaPts": [
      [
        19.5468,
        -99.0738
      ],
      [
        19.5397,
        -99.0826
      ],
      [
        19.5326,
        -99.0914
      ],
      [
        19.5234,
        -99.0986
      ],
      [
        19.5142,
        -99.1058
      ],
      [
        19.5048,
        -99.11265
      ],
      [
        19.4954,
        -99.1195
      ]
    ]
  },
  {
    "id": "route-trl-11",
    "code": "TRL-11",
    "shortName": "Trolebús Chalco",
    "originName": "Santa Martha",
    "destinationName": "Terminal Chalco",
    "colorHex": "#0284C7",
    "regionCode": "ZMVM_ORIENTE",
    "fareMxn": 9,
    "frequencyPeakMin": 4,
    "operatingHours": "04:30 - 00:00",
    "lengthKm": 19.7,
    "kind": "TROLEBUS",
    "vehicleId": "veh-trl-018",
    "economicNumber": "TRL-018",
    "licensePlate": "A-50911-M",
    "isAccessible": true,
    "stops": [
      {
        "stopId": "stop-trl-11-0-1",
        "name": "CETRAM Santa Martha",
        "latitude": 19.35959,
        "longitude": -99.0053,
        "isTransferHub": true
      },
      {
        "stopId": "stop-trl-11-0-2",
        "name": "La Caldera / Los Reyes",
        "latitude": 19.33601,
        "longitude": -98.97653,
        "isTransferHub": false
      },
      {
        "stopId": "stop-trl-11-0-3",
        "name": "Puente Rojo / Xico",
        "latitude": 19.29866,
        "longitude": -98.94717,
        "isTransferHub": false
      },
      {
        "stopId": "stop-trl-11-0-4",
        "name": "Alameda Oriente Valle de Chalco",
        "latitude": 19.28615,
        "longitude": -98.92881,
        "isTransferHub": false
      },
      {
        "stopId": "stop-trl-11-0-5",
        "name": "Caseta Chalco / Solidaridad",
        "latitude": 19.27645,
        "longitude": -98.91243,
        "isTransferHub": false
      },
      {
        "stopId": "stop-trl-11-0-6",
        "name": "Terminal Chalco Centro",
        "latitude": 19.26456,
        "longitude": -98.89757,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.35959,
        -99.0053
      ],
      [
        19.36176,
        -99.00248
      ],
      [
        19.36098,
        -99.00086
      ],
      [
        19.35925,
        -98.99856
      ],
      [
        19.35796,
        -98.99691
      ],
      [
        19.3577,
        -98.99493
      ],
      [
        19.35722,
        -98.99392
      ],
      [
        19.35371,
        -98.98973
      ],
      [
        19.35018,
        -98.98621
      ],
      [
        19.34492,
        -98.98073
      ],
      [
        19.3426,
        -98.97845
      ],
      [
        19.34148,
        -98.97766
      ],
      [
        19.33878,
        -98.97598
      ],
      [
        19.33776,
        -98.97523
      ],
      [
        19.33728,
        -98.97583
      ],
      [
        19.33643,
        -98.97774
      ],
      [
        19.33617,
        -98.97731
      ],
      [
        19.33644,
        -98.97688
      ],
      [
        19.33769,
        -98.97568
      ],
      [
        19.33687,
        -98.97437
      ],
      [
        19.33375,
        -98.97069
      ],
      [
        19.33034,
        -98.96666
      ],
      [
        19.32856,
        -98.96453
      ],
      [
        19.32418,
        -98.95939
      ],
      [
        19.32012,
        -98.95462
      ],
      [
        19.31653,
        -98.95043
      ],
      [
        19.3143,
        -98.94782
      ],
      [
        19.31054,
        -98.94728
      ],
      [
        19.30778,
        -98.9477
      ],
      [
        19.30385,
        -98.94831
      ],
      [
        19.30165,
        -98.94864
      ],
      [
        19.30095,
        -98.94816
      ],
      [
        19.29953,
        -98.94716
      ],
      [
        19.2985,
        -98.94599
      ],
      [
        19.29639,
        -98.94409
      ],
      [
        19.29377,
        -98.94179
      ],
      [
        19.29218,
        -98.94037
      ],
      [
        19.28918,
        -98.9377
      ],
      [
        19.28776,
        -98.93394
      ],
      [
        19.28733,
        -98.93067
      ],
      [
        19.28601,
        -98.92778
      ],
      [
        19.28447,
        -98.92606
      ],
      [
        19.28583,
        -98.92199
      ],
      [
        19.28762,
        -98.91707
      ],
      [
        19.28546,
        -98.91481
      ],
      [
        19.28091,
        -98.91134
      ],
      [
        19.2795,
        -98.9107
      ],
      [
        19.27752,
        -98.91272
      ],
      [
        19.27565,
        -98.91073
      ],
      [
        19.27692,
        -98.90901
      ],
      [
        19.274,
        -98.90618
      ],
      [
        19.27282,
        -98.9052
      ],
      [
        19.27009,
        -98.90318
      ],
      [
        19.26676,
        -98.90069
      ],
      [
        19.26637,
        -98.90017
      ],
      [
        19.26456,
        -98.89757
      ]
    ],
    "vueltaPts": [
      [
        19.26456,
        -98.89757
      ],
      [
        19.26562,
        -98.89835
      ],
      [
        19.2667,
        -98.90063
      ],
      [
        19.27037,
        -98.90328
      ],
      [
        19.27231,
        -98.90474
      ],
      [
        19.27299,
        -98.90594
      ],
      [
        19.27369,
        -98.90972
      ],
      [
        19.27678,
        -98.91361
      ],
      [
        19.27746,
        -98.91798
      ],
      [
        19.27802,
        -98.92048
      ],
      [
        19.27938,
        -98.92141
      ],
      [
        19.28073,
        -98.92233
      ],
      [
        19.28278,
        -98.92373
      ],
      [
        19.28397,
        -98.92454
      ],
      [
        19.28459,
        -98.92712
      ],
      [
        19.28615,
        -98.92881
      ],
      [
        19.28744,
        -98.93148
      ],
      [
        19.28795,
        -98.93544
      ],
      [
        19.28963,
        -98.93785
      ],
      [
        19.29224,
        -98.94022
      ],
      [
        19.29394,
        -98.94175
      ],
      [
        19.29646,
        -98.94397
      ],
      [
        19.29848,
        -98.94585
      ],
      [
        19.29878,
        -98.94811
      ],
      [
        19.29951,
        -98.9505
      ],
      [
        19.30195,
        -98.95252
      ],
      [
        19.30401,
        -98.95458
      ],
      [
        19.30645,
        -98.95735
      ],
      [
        19.31124,
        -98.95659
      ],
      [
        19.31142,
        -98.95733
      ],
      [
        19.31209,
        -98.96279
      ],
      [
        19.31211,
        -98.96353
      ],
      [
        19.31546,
        -98.96384
      ],
      [
        19.32184,
        -98.96541
      ],
      [
        19.32741,
        -98.96704
      ],
      [
        19.32805,
        -98.96849
      ],
      [
        19.32854,
        -98.9714
      ],
      [
        19.32898,
        -98.97295
      ],
      [
        19.33037,
        -98.97452
      ],
      [
        19.33244,
        -98.97621
      ],
      [
        19.33521,
        -98.97633
      ],
      [
        19.33626,
        -98.97613
      ],
      [
        19.33617,
        -98.97731
      ],
      [
        19.33643,
        -98.97774
      ],
      [
        19.337,
        -98.97595
      ],
      [
        19.33879,
        -98.97612
      ],
      [
        19.34069,
        -98.97723
      ],
      [
        19.34261,
        -98.97778
      ],
      [
        19.34465,
        -98.97998
      ],
      [
        19.34968,
        -98.98527
      ],
      [
        19.35602,
        -98.99198
      ],
      [
        19.35842,
        -98.99523
      ],
      [
        19.35873,
        -98.99749
      ],
      [
        19.35773,
        -99.00195
      ],
      [
        19.35734,
        -99.00334
      ],
      [
        19.35959,
        -99.0053
      ]
    ]
  },
  {
    "id": "route-ins-c1",
    "code": "INS-C1",
    "shortName": "Enlace Insurgente",
    "originName": "Estación Zinacantepec",
    "destinationName": "Estación Lerma",
    "colorHex": "#7C2D12",
    "regionCode": "VALLE_TOLUCA",
    "fareMxn": 12,
    "frequencyPeakMin": 6,
    "operatingHours": "05:00 - 23:00",
    "lengthKm": 29.9,
    "kind": "CAMION",
    "vehicleId": "veh-tol-247",
    "economicNumber": "XIN-247",
    "licensePlate": "718-TL-42",
    "isAccessible": true,
    "stops": [
      {
        "stopId": "stop-ins-c1-0-1",
        "name": "Estación Tren Zinacantepec",
        "latitude": 19.28446,
        "longitude": -99.72182,
        "isTransferHub": true
      },
      {
        "stopId": "stop-ins-c1-0-2",
        "name": "Alameda / Centro Histórico Toluca",
        "latitude": 19.291,
        "longitude": -99.66016,
        "isTransferHub": false
      },
      {
        "stopId": "stop-ins-c1-0-3",
        "name": "Terminal Toluca / Estación Pino Suárez",
        "latitude": 19.27179,
        "longitude": -99.6395,
        "isTransferHub": true
      },
      {
        "stopId": "stop-ins-c1-0-4",
        "name": "Estación Tecnológico Metepec",
        "latitude": 19.2724,
        "longitude": -99.5752,
        "isTransferHub": true
      },
      {
        "stopId": "stop-ins-c1-0-5",
        "name": "San Mateo Atenco Las Torres",
        "latitude": 19.27061,
        "longitude": -99.5385,
        "isTransferHub": false
      },
      {
        "stopId": "stop-ins-c1-0-6",
        "name": "Estación Tren Lerma",
        "latitude": 19.285,
        "longitude": -99.51053,
        "isTransferHub": true
      }
    ],
    "idaPts": [
      [
        19.28446,
        -99.72182
      ],
      [
        19.28481,
        -99.71742
      ],
      [
        19.28492,
        -99.71562
      ],
      [
        19.28518,
        -99.71162
      ],
      [
        19.28581,
        -99.70651
      ],
      [
        19.28637,
        -99.69914
      ],
      [
        19.28668,
        -99.6951
      ],
      [
        19.28691,
        -99.69134
      ],
      [
        19.28712,
        -99.68858
      ],
      [
        19.28724,
        -99.68547
      ],
      [
        19.28765,
        -99.68163
      ],
      [
        19.28845,
        -99.67631
      ],
      [
        19.28915,
        -99.67155
      ],
      [
        19.28968,
        -99.66768
      ],
      [
        19.29085,
        -99.66281
      ],
      [
        19.2909,
        -99.65909
      ],
      [
        19.29035,
        -99.65826
      ],
      [
        19.28806,
        -99.65738
      ],
      [
        19.28613,
        -99.65423
      ],
      [
        19.28107,
        -99.65407
      ],
      [
        19.27895,
        -99.65148
      ],
      [
        19.27736,
        -99.64791
      ],
      [
        19.27406,
        -99.6457
      ],
      [
        19.2702,
        -99.64109
      ],
      [
        19.27147,
        -99.64078
      ],
      [
        19.27039,
        -99.64152
      ],
      [
        19.27159,
        -99.63608
      ],
      [
        19.27284,
        -99.63058
      ],
      [
        19.27363,
        -99.62547
      ],
      [
        19.27417,
        -99.62094
      ],
      [
        19.27465,
        -99.61608
      ],
      [
        19.27594,
        -99.60612
      ],
      [
        19.276,
        -99.60211
      ],
      [
        19.27632,
        -99.59533
      ],
      [
        19.27656,
        -99.58843
      ],
      [
        19.27717,
        -99.5755
      ],
      [
        19.27373,
        -99.57491
      ],
      [
        19.27275,
        -99.57507
      ],
      [
        19.27546,
        -99.57461
      ],
      [
        19.27743,
        -99.57205
      ],
      [
        19.27773,
        -99.56871
      ],
      [
        19.27802,
        -99.55998
      ],
      [
        19.27214,
        -99.55765
      ],
      [
        19.2707,
        -99.55655
      ],
      [
        19.27306,
        -99.55103
      ],
      [
        19.27392,
        -99.54672
      ],
      [
        19.27064,
        -99.54158
      ],
      [
        19.27239,
        -99.53805
      ],
      [
        19.27642,
        -99.53824
      ],
      [
        19.27929,
        -99.53712
      ],
      [
        19.282,
        -99.53234
      ],
      [
        19.28461,
        -99.52765
      ],
      [
        19.28307,
        -99.52297
      ],
      [
        19.28088,
        -99.5149
      ],
      [
        19.28322,
        -99.51336
      ],
      [
        19.285,
        -99.51053
      ]
    ],
    "vueltaPts": [
      [
        19.285,
        -99.51053
      ],
      [
        19.28452,
        -99.50515
      ],
      [
        19.28409,
        -99.50173
      ],
      [
        19.28328,
        -99.50783
      ],
      [
        19.28101,
        -99.51007
      ],
      [
        19.28071,
        -99.5121
      ],
      [
        19.28346,
        -99.52112
      ],
      [
        19.28551,
        -99.52854
      ],
      [
        19.28105,
        -99.52898
      ],
      [
        19.28011,
        -99.53683
      ],
      [
        19.27685,
        -99.53823
      ],
      [
        19.27231,
        -99.53802
      ],
      [
        19.27065,
        -99.54221
      ],
      [
        19.27492,
        -99.54672
      ],
      [
        19.27184,
        -99.55385
      ],
      [
        19.27446,
        -99.5552
      ],
      [
        19.27925,
        -99.5569
      ],
      [
        19.27909,
        -99.56087
      ],
      [
        19.27866,
        -99.56903
      ],
      [
        19.27847,
        -99.57344
      ],
      [
        19.27483,
        -99.57479
      ],
      [
        19.27228,
        -99.57524
      ],
      [
        19.27525,
        -99.57464
      ],
      [
        19.27824,
        -99.57603
      ],
      [
        19.27808,
        -99.57884
      ],
      [
        19.27777,
        -99.5855
      ],
      [
        19.27732,
        -99.59447
      ],
      [
        19.27694,
        -99.60208
      ],
      [
        19.27609,
        -99.61038
      ],
      [
        19.27507,
        -99.62195
      ],
      [
        19.27325,
        -99.62934
      ],
      [
        19.27234,
        -99.63394
      ],
      [
        19.27179,
        -99.6395
      ],
      [
        19.27264,
        -99.64379
      ],
      [
        19.27549,
        -99.64718
      ],
      [
        19.27913,
        -99.64845
      ],
      [
        19.28162,
        -99.65257
      ],
      [
        19.28619,
        -99.65275
      ],
      [
        19.293,
        -99.65296
      ],
      [
        19.29312,
        -99.65626
      ],
      [
        19.29273,
        -99.65905
      ],
      [
        19.29096,
        -99.65991
      ],
      [
        19.28922,
        -99.66125
      ],
      [
        19.28995,
        -99.66529
      ],
      [
        19.28943,
        -99.67034
      ],
      [
        19.28848,
        -99.67671
      ],
      [
        19.28777,
        -99.68179
      ],
      [
        19.28817,
        -99.68638
      ],
      [
        19.28705,
        -99.68989
      ],
      [
        19.28678,
        -99.69367
      ],
      [
        19.2865,
        -99.69817
      ],
      [
        19.28597,
        -99.70548
      ],
      [
        19.28539,
        -99.71082
      ],
      [
        19.28492,
        -99.71539
      ],
      [
        19.28483,
        -99.71711
      ],
      [
        19.28446,
        -99.72182
      ]
    ]
  },
  {
    "id": "route-tol-01",
    "code": "TOL-01",
    "shortName": "Corredor Tollocan",
    "originName": "Zinacantepec",
    "destinationName": "Lerma Industrial",
    "colorHex": "#0B6E5F",
    "regionCode": "VALLE_TOLUCA",
    "fareMxn": 12,
    "frequencyPeakMin": 5,
    "operatingHours": "05:00 - 22:30",
    "lengthKm": 33.3,
    "kind": "CAMION",
    "vehicleId": "veh-tol-259",
    "economicNumber": "XIN-259",
    "licensePlate": "718-TL-89",
    "isAccessible": true,
    "stops": [
      {
        "stopId": "stop-tol-01-0-1",
        "name": "Jardín Constitución Zinacantepec",
        "latitude": 19.28541,
        "longitude": -99.73402,
        "isTransferHub": false
      },
      {
        "stopId": "stop-tol-01-0-2",
        "name": "Ciudad Universitaria / Vicente Guerrero",
        "latitude": 19.28382,
        "longitude": -99.67637,
        "isTransferHub": false
      },
      {
        "stopId": "stop-tol-01-0-3",
        "name": "Terminal de Autobuses Toluca",
        "latitude": 19.27687,
        "longitude": -99.64282,
        "isTransferHub": true
      },
      {
        "stopId": "stop-tol-01-0-4",
        "name": "Paseo Tollocan / Pilares Metepec",
        "latitude": 19.27822,
        "longitude": -99.60419,
        "isTransferHub": false
      },
      {
        "stopId": "stop-tol-01-0-5",
        "name": "Outlet / Entrada San Mateo Atenco",
        "latitude": 19.283,
        "longitude": -99.54578,
        "isTransferHub": false
      },
      {
        "stopId": "stop-tol-01-0-6",
        "name": "Zona Industrial Lerma / Cerrillo",
        "latitude": 19.2954,
        "longitude": -99.50617,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.28541,
        -99.73402
      ],
      [
        19.28904,
        -99.73427
      ],
      [
        19.29323,
        -99.73332
      ],
      [
        19.29504,
        -99.73206
      ],
      [
        19.29426,
        -99.72715
      ],
      [
        19.29279,
        -99.71992
      ],
      [
        19.29158,
        -99.71342
      ],
      [
        19.29007,
        -99.70567
      ],
      [
        19.28933,
        -99.70034
      ],
      [
        19.2889,
        -99.69589
      ],
      [
        19.28837,
        -99.69023
      ],
      [
        19.28804,
        -99.68651
      ],
      [
        19.28799,
        -99.67929
      ],
      [
        19.28787,
        -99.6768
      ],
      [
        19.28419,
        -99.67527
      ],
      [
        19.28377,
        -99.67639
      ],
      [
        19.28302,
        -99.67589
      ],
      [
        19.28429,
        -99.6745
      ],
      [
        19.27882,
        -99.67101
      ],
      [
        19.27555,
        -99.66885
      ],
      [
        19.27379,
        -99.66598
      ],
      [
        19.27296,
        -99.65831
      ],
      [
        19.2721,
        -99.64967
      ],
      [
        19.27989,
        -99.64288
      ],
      [
        19.27849,
        -99.64168
      ],
      [
        19.27668,
        -99.64202
      ],
      [
        19.27735,
        -99.64397
      ],
      [
        19.28124,
        -99.64198
      ],
      [
        19.28392,
        -99.63955
      ],
      [
        19.28552,
        -99.6311
      ],
      [
        19.28772,
        -99.62776
      ],
      [
        19.28742,
        -99.61852
      ],
      [
        19.2873,
        -99.6116
      ],
      [
        19.28387,
        -99.60981
      ],
      [
        19.27919,
        -99.60806
      ],
      [
        19.27828,
        -99.60566
      ],
      [
        19.27901,
        -99.60278
      ],
      [
        19.28236,
        -99.60161
      ],
      [
        19.28559,
        -99.60031
      ],
      [
        19.28692,
        -99.59724
      ],
      [
        19.28668,
        -99.5899
      ],
      [
        19.2866,
        -99.5858
      ],
      [
        19.28671,
        -99.5797
      ],
      [
        19.28569,
        -99.5454
      ],
      [
        19.28291,
        -99.54341
      ],
      [
        19.28448,
        -99.54569
      ],
      [
        19.28549,
        -99.53949
      ],
      [
        19.28523,
        -99.53034
      ],
      [
        19.28376,
        -99.52533
      ],
      [
        19.28123,
        -99.51627
      ],
      [
        19.28318,
        -99.51409
      ],
      [
        19.28576,
        -99.51073
      ],
      [
        19.28811,
        -99.51017
      ],
      [
        19.28967,
        -99.50738
      ],
      [
        19.29165,
        -99.50759
      ],
      [
        19.2954,
        -99.50617
      ]
    ],
    "vueltaPts": [
      [
        19.2954,
        -99.50617
      ],
      [
        19.29165,
        -99.50759
      ],
      [
        19.28896,
        -99.50632
      ],
      [
        19.28452,
        -99.50515
      ],
      [
        19.28395,
        -99.50392
      ],
      [
        19.28311,
        -99.50804
      ],
      [
        19.28086,
        -99.51035
      ],
      [
        19.28171,
        -99.51574
      ],
      [
        19.28561,
        -99.52966
      ],
      [
        19.28644,
        -99.54716
      ],
      [
        19.28685,
        -99.55524
      ],
      [
        19.28571,
        -99.553
      ],
      [
        19.28541,
        -99.54571
      ],
      [
        19.28158,
        -99.54655
      ],
      [
        19.2793,
        -99.55243
      ],
      [
        19.27906,
        -99.56135
      ],
      [
        19.27864,
        -99.5695
      ],
      [
        19.27842,
        -99.57412
      ],
      [
        19.27812,
        -99.57799
      ],
      [
        19.27783,
        -99.58412
      ],
      [
        19.27738,
        -99.59308
      ],
      [
        19.27699,
        -99.60111
      ],
      [
        19.27822,
        -99.60419
      ],
      [
        19.27648,
        -99.60698
      ],
      [
        19.2755,
        -99.61757
      ],
      [
        19.27391,
        -99.6282
      ],
      [
        19.27237,
        -99.63258
      ],
      [
        19.27155,
        -99.63841
      ],
      [
        19.27304,
        -99.64426
      ],
      [
        19.27685,
        -99.64214
      ],
      [
        19.27391,
        -99.64171
      ],
      [
        19.27101,
        -99.64189
      ],
      [
        19.27465,
        -99.64617
      ],
      [
        19.27266,
        -99.64901
      ],
      [
        19.2726,
        -99.65476
      ],
      [
        19.27315,
        -99.66317
      ],
      [
        19.27451,
        -99.66728
      ],
      [
        19.27857,
        -99.67042
      ],
      [
        19.28472,
        -99.67437
      ],
      [
        19.28348,
        -99.67563
      ],
      [
        19.28382,
        -99.67637
      ],
      [
        19.28419,
        -99.67527
      ],
      [
        19.28682,
        -99.67594
      ],
      [
        19.28835,
        -99.67695
      ],
      [
        19.28782,
        -99.68288
      ],
      [
        19.28836,
        -99.6883
      ],
      [
        19.28697,
        -99.69063
      ],
      [
        19.28666,
        -99.69545
      ],
      [
        19.28623,
        -99.70214
      ],
      [
        19.28571,
        -99.70892
      ],
      [
        19.28516,
        -99.71186
      ],
      [
        19.28492,
        -99.71595
      ],
      [
        19.28471,
        -99.71874
      ],
      [
        19.28435,
        -99.72394
      ],
      [
        19.28432,
        -99.72835
      ],
      [
        19.28541,
        -99.73402
      ]
    ]
  },
  {
    "id": "route-ptb-u1",
    "code": "PTB-U1",
    "shortName": "Potrobús CU–Cerrillo",
    "originName": "Ciudad Universitaria",
    "destinationName": "Campus El Cerrillo",
    "colorHex": "#15803D",
    "regionCode": "VALLE_TOLUCA",
    "fareMxn": 0,
    "frequencyPeakMin": 12,
    "operatingHours": "06:15 - 21:15",
    "lengthKm": 38.2,
    "kind": "CAMION",
    "vehicleId": "veh-ptb-007",
    "economicNumber": "PTB-007",
    "licensePlate": "U-15007-E",
    "isAccessible": true,
    "stops": [
      {
        "stopId": "stop-ptb-u1-0-1",
        "name": "Ciudad Universitaria (Coatepec)",
        "latitude": 19.28382,
        "longitude": -99.67637,
        "isTransferHub": false
      },
      {
        "stopId": "stop-ptb-u1-0-2",
        "name": "Glorieta Colón / Rectoría",
        "latitude": 19.28055,
        "longitude": -99.65852,
        "isTransferHub": false
      },
      {
        "stopId": "stop-ptb-u1-0-3",
        "name": "Facultad de Medicina / Jesús Carranza",
        "latitude": 19.2762,
        "longitude": -99.65254,
        "isTransferHub": false
      },
      {
        "stopId": "stop-ptb-u1-0-4",
        "name": "Santín / Carretera Toluca–Naucalpan",
        "latitude": 19.34514,
        "longitude": -99.59943,
        "isTransferHub": false
      },
      {
        "stopId": "stop-ptb-u1-0-5",
        "name": "Campus Universitario El Cerrillo",
        "latitude": 19.40893,
        "longitude": -99.69324,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.28382,
        -99.67637
      ],
      [
        19.28381,
        -99.67548
      ],
      [
        19.28362,
        -99.6741
      ],
      [
        19.27974,
        -99.67116
      ],
      [
        19.28001,
        -99.66749
      ],
      [
        19.27943,
        -99.66164
      ],
      [
        19.28104,
        -99.65845
      ],
      [
        19.2791,
        -99.65883
      ],
      [
        19.2787,
        -99.65901
      ],
      [
        19.27884,
        -99.65744
      ],
      [
        19.27893,
        -99.65259
      ],
      [
        19.27191,
        -99.65084
      ],
      [
        19.27586,
        -99.64615
      ],
      [
        19.2837,
        -99.64004
      ],
      [
        19.28417,
        -99.63337
      ],
      [
        19.28724,
        -99.62856
      ],
      [
        19.2954,
        -99.62768
      ],
      [
        19.3024,
        -99.62754
      ],
      [
        19.30542,
        -99.62926
      ],
      [
        19.30854,
        -99.62704
      ],
      [
        19.31632,
        -99.62596
      ],
      [
        19.32049,
        -99.62586
      ],
      [
        19.327,
        -99.61804
      ],
      [
        19.33111,
        -99.61299
      ],
      [
        19.33661,
        -99.60616
      ],
      [
        19.34304,
        -99.59819
      ],
      [
        19.34427,
        -99.59829
      ],
      [
        19.34394,
        -99.59739
      ],
      [
        19.33933,
        -99.6031
      ],
      [
        19.33456,
        -99.60903
      ],
      [
        19.32713,
        -99.61821
      ],
      [
        19.32092,
        -99.62591
      ],
      [
        19.31764,
        -99.62996
      ],
      [
        19.31412,
        -99.63436
      ],
      [
        19.3136,
        -99.63538
      ],
      [
        19.31363,
        -99.6365
      ],
      [
        19.31384,
        -99.63924
      ],
      [
        19.31562,
        -99.64275
      ],
      [
        19.31724,
        -99.64719
      ],
      [
        19.31793,
        -99.65184
      ],
      [
        19.31957,
        -99.65372
      ],
      [
        19.32817,
        -99.66078
      ],
      [
        19.33379,
        -99.66541
      ],
      [
        19.33908,
        -99.66977
      ],
      [
        19.35419,
        -99.68224
      ],
      [
        19.38108,
        -99.70411
      ],
      [
        19.38317,
        -99.70555
      ],
      [
        19.38828,
        -99.7074
      ],
      [
        19.39856,
        -99.71184
      ],
      [
        19.39855,
        -99.70884
      ],
      [
        19.39844,
        -99.70528
      ],
      [
        19.39942,
        -99.70325
      ],
      [
        19.40036,
        -99.69717
      ],
      [
        19.40557,
        -99.69086
      ],
      [
        19.40727,
        -99.68991
      ],
      [
        19.40893,
        -99.69324
      ]
    ],
    "vueltaPts": [
      [
        19.40893,
        -99.69324
      ],
      [
        19.40728,
        -99.68995
      ],
      [
        19.40652,
        -99.68996
      ],
      [
        19.39772,
        -99.69438
      ],
      [
        19.39278,
        -99.69118
      ],
      [
        19.38472,
        -99.68917
      ],
      [
        19.3791,
        -99.69086
      ],
      [
        19.37519,
        -99.68893
      ],
      [
        19.36993,
        -99.68169
      ],
      [
        19.3708,
        -99.67871
      ],
      [
        19.36913,
        -99.67487
      ],
      [
        19.3681,
        -99.66776
      ],
      [
        19.36959,
        -99.66087
      ],
      [
        19.36588,
        -99.65717
      ],
      [
        19.36349,
        -99.65375
      ],
      [
        19.36377,
        -99.64525
      ],
      [
        19.36382,
        -99.64409
      ],
      [
        19.36408,
        -99.63628
      ],
      [
        19.36418,
        -99.63073
      ],
      [
        19.3645,
        -99.62421
      ],
      [
        19.36069,
        -99.61456
      ],
      [
        19.35758,
        -99.6074
      ],
      [
        19.3541,
        -99.60022
      ],
      [
        19.35136,
        -99.59586
      ],
      [
        19.34879,
        -99.5919
      ],
      [
        19.34837,
        -99.59199
      ],
      [
        19.34483,
        -99.59632
      ],
      [
        19.34546,
        -99.60004
      ],
      [
        19.34393,
        -99.59771
      ],
      [
        19.34163,
        -99.60024
      ],
      [
        19.33632,
        -99.60685
      ],
      [
        19.3312,
        -99.6132
      ],
      [
        19.32494,
        -99.62092
      ],
      [
        19.32035,
        -99.62586
      ],
      [
        19.31632,
        -99.62596
      ],
      [
        19.309,
        -99.62672
      ],
      [
        19.30617,
        -99.62859
      ],
      [
        19.30394,
        -99.62818
      ],
      [
        19.30232,
        -99.62771
      ],
      [
        19.29518,
        -99.62792
      ],
      [
        19.28771,
        -99.62832
      ],
      [
        19.28428,
        -99.63336
      ],
      [
        19.28375,
        -99.64014
      ],
      [
        19.27915,
        -99.6474
      ],
      [
        19.27904,
        -99.6518
      ],
      [
        19.27891,
        -99.6533
      ],
      [
        19.27894,
        -99.65861
      ],
      [
        19.28015,
        -99.65941
      ],
      [
        19.2808,
        -99.65848
      ],
      [
        19.2791,
        -99.6596
      ],
      [
        19.27987,
        -99.66411
      ],
      [
        19.28019,
        -99.66877
      ],
      [
        19.28006,
        -99.67074
      ],
      [
        19.28486,
        -99.67445
      ],
      [
        19.28348,
        -99.67563
      ],
      [
        19.28382,
        -99.67637
      ]
    ]
  },
  {
    "id": "route-per-n1",
    "code": "PER-N1",
    "shortName": "Periférico Norte",
    "originName": "Cuatro Caminos",
    "destinationName": "Cuautitlán Izcalli",
    "colorHex": "#1D4ED8",
    "regionCode": "ZMVM_NORPONIENTE",
    "fareMxn": 14,
    "frequencyPeakMin": 4,
    "operatingHours": "04:45 - 23:45",
    "lengthKm": 37.8,
    "kind": "CAMION",
    "vehicleId": "veh-per-812",
    "economicNumber": "CNP-812",
    "licensePlate": "742-NP-19",
    "isAccessible": true,
    "stops": [
      {
        "stopId": "stop-per-n1-0-1",
        "name": "CETRAM Cuatro Caminos (Toreo)",
        "latitude": 19.45937,
        "longitude": -99.21522,
        "isTransferHub": true
      },
      {
        "stopId": "stop-per-n1-0-2",
        "name": "Primero de Mayo / Naucalpan",
        "latitude": 19.47436,
        "longitude": -99.22534,
        "isTransferHub": false
      },
      {
        "stopId": "stop-per-n1-0-3",
        "name": "Torres de Satélite",
        "latitude": 19.50088,
        "longitude": -99.23411,
        "isTransferHub": false
      },
      {
        "stopId": "stop-per-n1-0-4",
        "name": "Mundo E / Santa Mónica",
        "latitude": 19.52841,
        "longitude": -99.22684,
        "isTransferHub": false
      },
      {
        "stopId": "stop-per-n1-0-5",
        "name": "Valle Dorado / Pirules",
        "latitude": 19.54581,
        "longitude": -99.21946,
        "isTransferHub": false
      },
      {
        "stopId": "stop-per-n1-0-6",
        "name": "Lechería / Perinorte",
        "latitude": 19.60576,
        "longitude": -99.20865,
        "isTransferHub": true
      },
      {
        "stopId": "stop-per-n1-0-7",
        "name": "Centro Urbano Cuautitlán Izcalli",
        "latitude": 19.65253,
        "longitude": -99.21141,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.45937,
        -99.21522
      ],
      [
        19.46165,
        -99.21459
      ],
      [
        19.46405,
        -99.21647
      ],
      [
        19.47085,
        -99.22357
      ],
      [
        19.47381,
        -99.2241
      ],
      [
        19.47268,
        -99.22647
      ],
      [
        19.47876,
        -99.23136
      ],
      [
        19.48707,
        -99.23556
      ],
      [
        19.49358,
        -99.23673
      ],
      [
        19.50013,
        -99.23327
      ],
      [
        19.50045,
        -99.23226
      ],
      [
        19.50022,
        -99.23449
      ],
      [
        19.50686,
        -99.23664
      ],
      [
        19.52241,
        -99.22782
      ],
      [
        19.52737,
        -99.22288
      ],
      [
        19.52855,
        -99.22473
      ],
      [
        19.52828,
        -99.22686
      ],
      [
        19.53278,
        -99.22717
      ],
      [
        19.538,
        -99.22781
      ],
      [
        19.54237,
        -99.22661
      ],
      [
        19.5467,
        -99.22465
      ],
      [
        19.54695,
        -99.21984
      ],
      [
        19.54977,
        -99.21923
      ],
      [
        19.55044,
        -99.21481
      ],
      [
        19.55136,
        -99.21231
      ],
      [
        19.55115,
        -99.20689
      ],
      [
        19.55197,
        -99.2067
      ],
      [
        19.56111,
        -99.20637
      ],
      [
        19.56652,
        -99.20833
      ],
      [
        19.57293,
        -99.20805
      ],
      [
        19.58216,
        -99.20481
      ],
      [
        19.58926,
        -99.20165
      ],
      [
        19.59412,
        -99.20195
      ],
      [
        19.59668,
        -99.20108
      ],
      [
        19.59833,
        -99.19869
      ],
      [
        19.59815,
        -99.19716
      ],
      [
        19.59754,
        -99.19805
      ],
      [
        19.59826,
        -99.20014
      ],
      [
        19.60434,
        -99.20494
      ],
      [
        19.60448,
        -99.2067
      ],
      [
        19.60553,
        -99.20805
      ],
      [
        19.60378,
        -99.2074
      ],
      [
        19.60357,
        -99.20425
      ],
      [
        19.59774,
        -99.19958
      ],
      [
        19.59881,
        -99.19015
      ],
      [
        19.61808,
        -99.19136
      ],
      [
        19.62333,
        -99.19167
      ],
      [
        19.6235,
        -99.19327
      ],
      [
        19.62361,
        -99.19533
      ],
      [
        19.62319,
        -99.19956
      ],
      [
        19.62543,
        -99.20448
      ],
      [
        19.62913,
        -99.20542
      ],
      [
        19.6385,
        -99.20699
      ],
      [
        19.64449,
        -99.20785
      ],
      [
        19.65133,
        -99.20899
      ],
      [
        19.65253,
        -99.21141
      ]
    ],
    "vueltaPts": [
      [
        19.65253,
        -99.21141
      ],
      [
        19.65541,
        -99.20967
      ],
      [
        19.65553,
        -99.20828
      ],
      [
        19.65446,
        -99.20278
      ],
      [
        19.65195,
        -99.19722
      ],
      [
        19.63732,
        -99.19463
      ],
      [
        19.6132,
        -99.19063
      ],
      [
        19.59893,
        -99.19024
      ],
      [
        19.59883,
        -99.19721
      ],
      [
        19.60185,
        -99.20251
      ],
      [
        19.60577,
        -99.20592
      ],
      [
        19.60388,
        -99.21033
      ],
      [
        19.60373,
        -99.2082
      ],
      [
        19.60433,
        -99.20534
      ],
      [
        19.5997,
        -99.2016
      ],
      [
        19.59475,
        -99.20202
      ],
      [
        19.58633,
        -99.20402
      ],
      [
        19.57777,
        -99.20735
      ],
      [
        19.57156,
        -99.20817
      ],
      [
        19.56692,
        -99.20869
      ],
      [
        19.56349,
        -99.20659
      ],
      [
        19.55156,
        -99.20735
      ],
      [
        19.54559,
        -99.21133
      ],
      [
        19.54578,
        -99.21597
      ],
      [
        19.54642,
        -99.21886
      ],
      [
        19.54488,
        -99.21247
      ],
      [
        19.54136,
        -99.214
      ],
      [
        19.538,
        -99.2163
      ],
      [
        19.53078,
        -99.22177
      ],
      [
        19.52861,
        -99.22521
      ],
      [
        19.5288,
        -99.22678
      ],
      [
        19.51914,
        -99.23049
      ],
      [
        19.50983,
        -99.23667
      ],
      [
        19.50343,
        -99.23699
      ],
      [
        19.50403,
        -99.2371
      ],
      [
        19.50062,
        -99.23267
      ],
      [
        19.50081,
        -99.23454
      ],
      [
        19.50319,
        -99.23659
      ],
      [
        19.50327,
        -99.23806
      ],
      [
        19.50254,
        -99.23702
      ],
      [
        19.49547,
        -99.23704
      ],
      [
        19.49094,
        -99.23723
      ],
      [
        19.48577,
        -99.23531
      ],
      [
        19.47973,
        -99.23248
      ],
      [
        19.47424,
        -99.23433
      ],
      [
        19.47352,
        -99.23295
      ],
      [
        19.4739,
        -99.22579
      ],
      [
        19.47331,
        -99.2263
      ],
      [
        19.46769,
        -99.22465
      ],
      [
        19.46566,
        -99.22585
      ],
      [
        19.46521,
        -99.22756
      ],
      [
        19.46504,
        -99.22485
      ],
      [
        19.4581,
        -99.22102
      ],
      [
        19.4568,
        -99.22001
      ],
      [
        19.45685,
        -99.21675
      ],
      [
        19.45937,
        -99.21522
      ]
    ]
  },
  {
    "id": "route-gbz-04",
    "code": "GBZ-04",
    "shortName": "Gustavo Baz – Nicolás Romero",
    "originName": "Naucalpan Centro",
    "destinationName": "Nicolás Romero",
    "colorHex": "#4338CA",
    "regionCode": "ZMVM_NORPONIENTE",
    "fareMxn": 14,
    "frequencyPeakMin": 5,
    "operatingHours": "05:00 - 23:00",
    "lengthKm": 33.6,
    "kind": "CAMION",
    "vehicleId": "veh-per-830",
    "economicNumber": "CNP-830",
    "licensePlate": "742-NP-64",
    "isAccessible": false,
    "stops": [
      {
        "stopId": "stop-gbz-04-0-1",
        "name": "San Bartolo Naucalpan Centro",
        "latitude": 19.4755,
        "longitude": -99.23461,
        "isTransferHub": false
      },
      {
        "stopId": "stop-gbz-04-0-2",
        "name": "Vía Gustavo Baz / Echegaray",
        "latitude": 19.49685,
        "longitude": -99.22416,
        "isTransferHub": false
      },
      {
        "stopId": "stop-gbz-04-0-3",
        "name": "Tlalnepantla Centro / Mario Colín",
        "latitude": 19.54009,
        "longitude": -99.19499,
        "isTransferHub": true
      },
      {
        "stopId": "stop-gbz-04-0-4",
        "name": "Palacio Municipal Atizapán",
        "latitude": 19.55674,
        "longitude": -99.25433,
        "isTransferHub": false
      },
      {
        "stopId": "stop-gbz-04-0-5",
        "name": "Las Bodegas / Lago de Guadalupe",
        "latitude": 19.58921,
        "longitude": -99.28141,
        "isTransferHub": false
      },
      {
        "stopId": "stop-gbz-04-0-6",
        "name": "Centro Histórico Nicolás Romero",
        "latitude": 19.62548,
        "longitude": -99.31445,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.4755,
        -99.23461
      ],
      [
        19.47646,
        -99.23279
      ],
      [
        19.47932,
        -99.2313
      ],
      [
        19.4876,
        -99.22905
      ],
      [
        19.493,
        -99.22721
      ],
      [
        19.4972,
        -99.22628
      ],
      [
        19.49443,
        -99.22054
      ],
      [
        19.4927,
        -99.21579
      ],
      [
        19.49434,
        -99.22027
      ],
      [
        19.50001,
        -99.22445
      ],
      [
        19.50586,
        -99.22155
      ],
      [
        19.51106,
        -99.21816
      ],
      [
        19.52161,
        -99.21127
      ],
      [
        19.52703,
        -99.2077
      ],
      [
        19.52852,
        -99.20451
      ],
      [
        19.53166,
        -99.20029
      ],
      [
        19.53395,
        -99.19481
      ],
      [
        19.53759,
        -99.19427
      ],
      [
        19.54009,
        -99.19499
      ],
      [
        19.53609,
        -99.19799
      ],
      [
        19.53785,
        -99.20733
      ],
      [
        19.54025,
        -99.21161
      ],
      [
        19.54061,
        -99.2151
      ],
      [
        19.53958,
        -99.22074
      ],
      [
        19.53941,
        -99.22795
      ],
      [
        19.54192,
        -99.23306
      ],
      [
        19.54677,
        -99.23662
      ],
      [
        19.55146,
        -99.24008
      ],
      [
        19.55704,
        -99.24456
      ],
      [
        19.55762,
        -99.25006
      ],
      [
        19.55686,
        -99.25337
      ],
      [
        19.55941,
        -99.25301
      ],
      [
        19.56107,
        -99.25197
      ],
      [
        19.56266,
        -99.25118
      ],
      [
        19.5663,
        -99.25151
      ],
      [
        19.56803,
        -99.25226
      ],
      [
        19.57468,
        -99.25745
      ],
      [
        19.57966,
        -99.26102
      ],
      [
        19.5819,
        -99.26393
      ],
      [
        19.58292,
        -99.26771
      ],
      [
        19.58538,
        -99.27345
      ],
      [
        19.59184,
        -99.27785
      ],
      [
        19.59121,
        -99.27941
      ],
      [
        19.59029,
        -99.28011
      ],
      [
        19.59269,
        -99.27907
      ],
      [
        19.59576,
        -99.28278
      ],
      [
        19.59871,
        -99.28468
      ],
      [
        19.5999,
        -99.28597
      ],
      [
        19.60323,
        -99.29014
      ],
      [
        19.60627,
        -99.2919
      ],
      [
        19.60803,
        -99.29512
      ],
      [
        19.6111,
        -99.29841
      ],
      [
        19.61641,
        -99.30016
      ],
      [
        19.61796,
        -99.30393
      ],
      [
        19.62042,
        -99.31062
      ],
      [
        19.62548,
        -99.31445
      ]
    ],
    "vueltaPts": [
      [
        19.62548,
        -99.31445
      ],
      [
        19.62589,
        -99.31105
      ],
      [
        19.62032,
        -99.30715
      ],
      [
        19.61767,
        -99.30498
      ],
      [
        19.61703,
        -99.30129
      ],
      [
        19.61294,
        -99.29986
      ],
      [
        19.6104,
        -99.29752
      ],
      [
        19.60709,
        -99.29391
      ],
      [
        19.60589,
        -99.29182
      ],
      [
        19.60222,
        -99.28977
      ],
      [
        19.5997,
        -99.28683
      ],
      [
        19.59926,
        -99.28458
      ],
      [
        19.59601,
        -99.28329
      ],
      [
        19.59232,
        -99.27938
      ],
      [
        19.5901,
        -99.28041
      ],
      [
        19.59116,
        -99.27934
      ],
      [
        19.59173,
        -99.27791
      ],
      [
        19.58381,
        -99.27172
      ],
      [
        19.58245,
        -99.26609
      ],
      [
        19.58177,
        -99.26359
      ],
      [
        19.57989,
        -99.2613
      ],
      [
        19.57589,
        -99.25855
      ],
      [
        19.57073,
        -99.25498
      ],
      [
        19.56706,
        -99.25195
      ],
      [
        19.56403,
        -99.25272
      ],
      [
        19.5627,
        -99.25126
      ],
      [
        19.56208,
        -99.24847
      ],
      [
        19.55809,
        -99.24939
      ],
      [
        19.5571,
        -99.25285
      ],
      [
        19.55743,
        -99.25181
      ],
      [
        19.55709,
        -99.24602
      ],
      [
        19.55511,
        -99.24268
      ],
      [
        19.55137,
        -99.24048
      ],
      [
        19.54723,
        -99.23736
      ],
      [
        19.54355,
        -99.23467
      ],
      [
        19.54059,
        -99.23096
      ],
      [
        19.53925,
        -99.2222
      ],
      [
        19.54042,
        -99.21721
      ],
      [
        19.53937,
        -99.21165
      ],
      [
        19.5397,
        -99.20802
      ],
      [
        19.53872,
        -99.19917
      ],
      [
        19.54009,
        -99.19499
      ],
      [
        19.53664,
        -99.19671
      ],
      [
        19.53363,
        -99.19657
      ],
      [
        19.52925,
        -99.20466
      ],
      [
        19.52754,
        -99.20704
      ],
      [
        19.52494,
        -99.20928
      ],
      [
        19.51632,
        -99.21493
      ],
      [
        19.50865,
        -99.21991
      ],
      [
        19.50382,
        -99.22213
      ],
      [
        19.49949,
        -99.22524
      ],
      [
        19.49662,
        -99.22381
      ],
      [
        19.49064,
        -99.22759
      ],
      [
        19.48401,
        -99.23038
      ],
      [
        19.47962,
        -99.23244
      ],
      [
        19.4755,
        -99.23461
      ]
    ]
  },
  {
    "id": "route-hui-07",
    "code": "HUI-07",
    "shortName": "Toreo – Huixquilucan",
    "originName": "Cuatro Caminos",
    "destinationName": "Huixquilucan",
    "colorHex": "#0F766E",
    "regionCode": "ZMVM_NORPONIENTE",
    "fareMxn": 14,
    "frequencyPeakMin": 7,
    "operatingHours": "05:15 - 22:30",
    "lengthKm": 27.6,
    "kind": "CAMION",
    "vehicleId": "veh-mic-514",
    "economicNumber": "MIC-514",
    "licensePlate": "588-NP-31",
    "isAccessible": false,
    "stops": [
      {
        "stopId": "stop-hui-07-0-1",
        "name": "CETRAM Cuatro Caminos",
        "latitude": 19.45937,
        "longitude": -99.21522,
        "isTransferHub": true
      },
      {
        "stopId": "stop-hui-07-0-2",
        "name": "Lomas Hipódromo / Conscripto",
        "latitude": 19.43046,
        "longitude": -99.24213,
        "isTransferHub": false
      },
      {
        "stopId": "stop-hui-07-0-3",
        "name": "Paseo Interlomas / Hospital Ángeles",
        "latitude": 19.39761,
        "longitude": -99.28419,
        "isTransferHub": false
      },
      {
        "stopId": "stop-hui-07-0-4",
        "name": "San Fernando / Dos Ríos",
        "latitude": 19.37757,
        "longitude": -99.32141,
        "isTransferHub": false
      },
      {
        "stopId": "stop-hui-07-0-5",
        "name": "Huixquilucan de Degollado Centro",
        "latitude": 19.36165,
        "longitude": -99.35047,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.45937,
        -99.21522
      ],
      [
        19.45632,
        -99.21533
      ],
      [
        19.44985,
        -99.21688
      ],
      [
        19.44464,
        -99.21772
      ],
      [
        19.44394,
        -99.22015
      ],
      [
        19.43701,
        -99.2304
      ],
      [
        19.43044,
        -99.24196
      ],
      [
        19.42824,
        -99.24226
      ],
      [
        19.42438,
        -99.24343
      ],
      [
        19.42152,
        -99.24455
      ],
      [
        19.4174,
        -99.2498
      ],
      [
        19.41482,
        -99.25557
      ],
      [
        19.41189,
        -99.25987
      ],
      [
        19.41052,
        -99.26372
      ],
      [
        19.40743,
        -99.26819
      ],
      [
        19.40574,
        -99.27108
      ],
      [
        19.40499,
        -99.27183
      ],
      [
        19.40249,
        -99.27248
      ],
      [
        19.40121,
        -99.27702
      ],
      [
        19.39733,
        -99.28077
      ],
      [
        19.39817,
        -99.28752
      ],
      [
        19.39816,
        -99.28829
      ],
      [
        19.39639,
        -99.2885
      ],
      [
        19.39103,
        -99.29124
      ],
      [
        19.38324,
        -99.29411
      ],
      [
        19.37971,
        -99.29762
      ],
      [
        19.37935,
        -99.29877
      ],
      [
        19.37804,
        -99.30034
      ],
      [
        19.37863,
        -99.30147
      ],
      [
        19.381,
        -99.30082
      ],
      [
        19.38343,
        -99.30174
      ],
      [
        19.38555,
        -99.30106
      ],
      [
        19.38499,
        -99.30346
      ],
      [
        19.3836,
        -99.30554
      ],
      [
        19.38308,
        -99.30799
      ],
      [
        19.3804,
        -99.3075
      ],
      [
        19.37983,
        -99.30842
      ],
      [
        19.3794,
        -99.30983
      ],
      [
        19.38159,
        -99.31017
      ],
      [
        19.38004,
        -99.31155
      ],
      [
        19.38111,
        -99.3125
      ],
      [
        19.38069,
        -99.31429
      ],
      [
        19.37939,
        -99.31535
      ],
      [
        19.3796,
        -99.31636
      ],
      [
        19.37901,
        -99.31754
      ],
      [
        19.37885,
        -99.31966
      ],
      [
        19.37754,
        -99.32151
      ],
      [
        19.37594,
        -99.32319
      ],
      [
        19.37455,
        -99.3265
      ],
      [
        19.3765,
        -99.32753
      ],
      [
        19.37477,
        -99.33053
      ],
      [
        19.37411,
        -99.33414
      ],
      [
        19.36851,
        -99.33709
      ],
      [
        19.36389,
        -99.34203
      ],
      [
        19.36144,
        -99.34753
      ],
      [
        19.36165,
        -99.35047
      ]
    ],
    "vueltaPts": [
      [
        19.36165,
        -99.35047
      ],
      [
        19.36164,
        -99.34708
      ],
      [
        19.36432,
        -99.34163
      ],
      [
        19.36898,
        -99.3367
      ],
      [
        19.37432,
        -99.33343
      ],
      [
        19.37452,
        -99.32969
      ],
      [
        19.37643,
        -99.32723
      ],
      [
        19.37429,
        -99.3256
      ],
      [
        19.3764,
        -99.32265
      ],
      [
        19.37788,
        -99.32104
      ],
      [
        19.37893,
        -99.31897
      ],
      [
        19.3795,
        -99.31689
      ],
      [
        19.37982,
        -99.316
      ],
      [
        19.37985,
        -99.31518
      ],
      [
        19.38051,
        -99.31371
      ],
      [
        19.38147,
        -99.31151
      ],
      [
        19.3807,
        -99.31099
      ],
      [
        19.38128,
        -99.30973
      ],
      [
        19.37922,
        -99.30919
      ],
      [
        19.37962,
        -99.30742
      ],
      [
        19.38188,
        -99.30769
      ],
      [
        19.38417,
        -99.30669
      ],
      [
        19.38425,
        -99.30475
      ],
      [
        19.38602,
        -99.30132
      ],
      [
        19.38404,
        -99.30259
      ],
      [
        19.38225,
        -99.30083
      ],
      [
        19.37983,
        -99.30151
      ],
      [
        19.37711,
        -99.301
      ],
      [
        19.38012,
        -99.29846
      ],
      [
        19.37874,
        -99.29874
      ],
      [
        19.379,
        -99.2955
      ],
      [
        19.38781,
        -99.29312
      ],
      [
        19.39011,
        -99.28895
      ],
      [
        19.39433,
        -99.28435
      ],
      [
        19.39347,
        -99.28098
      ],
      [
        19.39599,
        -99.28176
      ],
      [
        19.39747,
        -99.29037
      ],
      [
        19.39897,
        -99.28683
      ],
      [
        19.40223,
        -99.28448
      ],
      [
        19.4053,
        -99.27955
      ],
      [
        19.40803,
        -99.27578
      ],
      [
        19.41329,
        -99.27057
      ],
      [
        19.41766,
        -99.26803
      ],
      [
        19.42509,
        -99.25757
      ],
      [
        19.42863,
        -99.25144
      ],
      [
        19.42948,
        -99.24578
      ],
      [
        19.4304,
        -99.24309
      ],
      [
        19.4362,
        -99.23135
      ],
      [
        19.44282,
        -99.22179
      ],
      [
        19.44391,
        -99.21816
      ],
      [
        19.4443,
        -99.21726
      ],
      [
        19.44451,
        -99.21839
      ],
      [
        19.45047,
        -99.21991
      ],
      [
        19.45652,
        -99.21978
      ],
      [
        19.45681,
        -99.21759
      ],
      [
        19.45937,
        -99.21522
      ]
    ]
  },
  {
    "id": "route-nez-09",
    "code": "NEZ-09",
    "shortName": "Neza – Ciudad Jardín – La Paz",
    "originName": "Pantitlán",
    "destinationName": "Los Reyes La Paz",
    "colorHex": "#B45309",
    "regionCode": "ZMVM_ORIENTE",
    "fareMxn": 12,
    "frequencyPeakMin": 5,
    "operatingHours": "04:45 - 23:30",
    "lengthKm": 34.9,
    "kind": "CAMION",
    "vehicleId": "veh-ori-405",
    "economicNumber": "ECO-405",
    "licensePlate": "714-NZ-08",
    "isAccessible": false,
    "stops": [
      {
        "stopId": "stop-nez-09-0-1",
        "name": "CETRAM Pantitlán",
        "latitude": 19.41551,
        "longitude": -99.07258,
        "isTransferHub": true
      },
      {
        "stopId": "stop-nez-09-0-2",
        "name": "Av. Riva Palacio / Nezahualcóyotl Norte",
        "latitude": 19.42651,
        "longitude": -99.03557,
        "isTransferHub": false
      },
      {
        "stopId": "stop-nez-09-0-3",
        "name": "Plaza Ciudad Jardín Bicentenario",
        "latitude": 19.42355,
        "longitude": -98.9998,
        "isTransferHub": false
      },
      {
        "stopId": "stop-nez-09-0-4",
        "name": "Av. Texcoco / Loma Encantada",
        "latitude": 19.38642,
        "longitude": -98.98835,
        "isTransferHub": false
      },
      {
        "stopId": "stop-nez-09-0-5",
        "name": "Terminal Los Reyes La Paz",
        "latitude": 19.36058,
        "longitude": -98.97751,
        "isTransferHub": true
      }
    ],
    "idaPts": [
      [
        19.41551,
        -99.07258
      ],
      [
        19.41964,
        -99.06992
      ],
      [
        19.42056,
        -99.0686
      ],
      [
        19.42073,
        -99.05987
      ],
      [
        19.42093,
        -99.05729
      ],
      [
        19.42177,
        -99.05611
      ],
      [
        19.42117,
        -99.05272
      ],
      [
        19.42039,
        -99.05019
      ],
      [
        19.42172,
        -99.0486
      ],
      [
        19.42807,
        -99.04612
      ],
      [
        19.42688,
        -99.04159
      ],
      [
        19.42692,
        -99.03718
      ],
      [
        19.42568,
        -99.03235
      ],
      [
        19.4296,
        -99.04886
      ],
      [
        19.43289,
        -99.0511
      ],
      [
        19.43375,
        -99.05126
      ],
      [
        19.44072,
        -99.04774
      ],
      [
        19.44671,
        -99.04445
      ],
      [
        19.4511,
        -99.04224
      ],
      [
        19.45139,
        -99.04177
      ],
      [
        19.45758,
        -99.03828
      ],
      [
        19.46935,
        -99.03604
      ],
      [
        19.4818,
        -99.02999
      ],
      [
        19.48509,
        -99.0293
      ],
      [
        19.48686,
        -99.02767
      ],
      [
        19.48783,
        -99.01759
      ],
      [
        19.48611,
        -99.01611
      ],
      [
        19.47965,
        -99.01463
      ],
      [
        19.47225,
        -99.0119
      ],
      [
        19.46863,
        -99.01043
      ],
      [
        19.46595,
        -99.00659
      ],
      [
        19.46346,
        -99.00681
      ],
      [
        19.44755,
        -99.00045
      ],
      [
        19.43982,
        -98.99798
      ],
      [
        19.43674,
        -98.99862
      ],
      [
        19.43096,
        -98.99877
      ],
      [
        19.42249,
        -99.00016
      ],
      [
        19.41781,
        -99.00284
      ],
      [
        19.41549,
        -99.00958
      ],
      [
        19.40541,
        -99.0145
      ],
      [
        19.40384,
        -99.01126
      ],
      [
        19.40263,
        -99.00876
      ],
      [
        19.40087,
        -99.00474
      ],
      [
        19.39895,
        -99.00079
      ],
      [
        19.3967,
        -98.99612
      ],
      [
        19.39457,
        -98.99172
      ],
      [
        19.39287,
        -98.98818
      ],
      [
        19.38642,
        -98.98835
      ],
      [
        19.38109,
        -98.98964
      ],
      [
        19.37937,
        -98.98606
      ],
      [
        19.37752,
        -98.9822
      ],
      [
        19.37191,
        -98.98281
      ],
      [
        19.36448,
        -98.98544
      ],
      [
        19.36306,
        -98.98375
      ],
      [
        19.36215,
        -98.98095
      ],
      [
        19.36058,
        -98.97751
      ]
    ],
    "vueltaPts": [
      [
        19.36058,
        -98.97751
      ],
      [
        19.3623,
        -98.98169
      ],
      [
        19.36413,
        -98.98552
      ],
      [
        19.37191,
        -98.98281
      ],
      [
        19.37827,
        -98.98346
      ],
      [
        19.38034,
        -98.9878
      ],
      [
        19.38491,
        -98.9877
      ],
      [
        19.3884,
        -98.99059
      ],
      [
        19.3897,
        -98.99289
      ],
      [
        19.39597,
        -98.99399
      ],
      [
        19.39801,
        -98.99821
      ],
      [
        19.4005,
        -99.00338
      ],
      [
        19.41334,
        -99.00003
      ],
      [
        19.41755,
        -99.00176
      ],
      [
        19.42835,
        -98.99746
      ],
      [
        19.43395,
        -98.99811
      ],
      [
        19.4377,
        -98.99842
      ],
      [
        19.44166,
        -98.99797
      ],
      [
        19.46334,
        -99.00666
      ],
      [
        19.46731,
        -99.00571
      ],
      [
        19.46914,
        -99.00718
      ],
      [
        19.47017,
        -99.0105
      ],
      [
        19.47991,
        -99.01457
      ],
      [
        19.48624,
        -99.01502
      ],
      [
        19.48803,
        -99.01672
      ],
      [
        19.48671,
        -99.02831
      ],
      [
        19.48379,
        -99.0297
      ],
      [
        19.48107,
        -99.03097
      ],
      [
        19.47901,
        -99.03191
      ],
      [
        19.48247,
        -99.02973
      ],
      [
        19.48628,
        -99.02876
      ],
      [
        19.48787,
        -99.01856
      ],
      [
        19.48611,
        -99.01611
      ],
      [
        19.47899,
        -99.01449
      ],
      [
        19.46948,
        -99.01119
      ],
      [
        19.46647,
        -99.00677
      ],
      [
        19.46346,
        -99.00681
      ],
      [
        19.4412,
        -98.99795
      ],
      [
        19.43823,
        -98.9985
      ],
      [
        19.43145,
        -98.99888
      ],
      [
        19.42198,
        -99.00039
      ],
      [
        19.41809,
        -99.00423
      ],
      [
        19.42126,
        -99.01649
      ],
      [
        19.42257,
        -99.02153
      ],
      [
        19.42416,
        -99.0277
      ],
      [
        19.4263,
        -99.03476
      ],
      [
        19.42956,
        -99.04868
      ],
      [
        19.4253,
        -99.05481
      ],
      [
        19.42164,
        -99.05675
      ],
      [
        19.42102,
        -99.06007
      ],
      [
        19.42071,
        -99.06899
      ],
      [
        19.41939,
        -99.07041
      ],
      [
        19.4147,
        -99.07342
      ],
      [
        19.40979,
        -99.07673
      ],
      [
        19.41032,
        -99.07576
      ],
      [
        19.41551,
        -99.07258
      ]
    ]
  },
  {
    "id": "route-tex-12",
    "code": "TEX-12",
    "shortName": "La Paz – Chapingo – Texcoco",
    "originName": "Los Reyes La Paz",
    "destinationName": "Texcoco Centro",
    "colorHex": "#0D9488",
    "regionCode": "ZMVM_ORIENTE",
    "fareMxn": 16,
    "frequencyPeakMin": 6,
    "operatingHours": "05:00 - 22:45",
    "lengthKm": 27.1,
    "kind": "CAMION",
    "vehicleId": "veh-cmb-108",
    "economicNumber": "CMB-108",
    "licensePlate": "612-EC-19",
    "isAccessible": false,
    "stops": [
      {
        "stopId": "stop-tex-12-0-1",
        "name": "Terminal Los Reyes La Paz",
        "latitude": 19.36058,
        "longitude": -98.97751,
        "isTransferHub": true
      },
      {
        "stopId": "stop-tex-12-0-2",
        "name": "San Vicente Chicoloapan",
        "latitude": 19.41566,
        "longitude": -98.90519,
        "isTransferHub": false
      },
      {
        "stopId": "stop-tex-12-0-3",
        "name": "Cuautlalpan / Montecillo",
        "latitude": 19.45784,
        "longitude": -98.89356,
        "isTransferHub": false
      },
      {
        "stopId": "stop-tex-12-0-4",
        "name": "Universidad Autónoma Chapingo",
        "latitude": 19.49055,
        "longitude": -98.88668,
        "isTransferHub": false
      },
      {
        "stopId": "stop-tex-12-0-5",
        "name": "Terminal Texcoco de Mora Centro",
        "latitude": 19.51181,
        "longitude": -98.88263,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.36058,
        -98.97751
      ],
      [
        19.3606,
        -98.97365
      ],
      [
        19.36047,
        -98.97227
      ],
      [
        19.36164,
        -98.96662
      ],
      [
        19.36203,
        -98.96432
      ],
      [
        19.36183,
        -98.96371
      ],
      [
        19.36173,
        -98.9611
      ],
      [
        19.36374,
        -98.95621
      ],
      [
        19.36778,
        -98.94976
      ],
      [
        19.3722,
        -98.94554
      ],
      [
        19.37727,
        -98.9427
      ],
      [
        19.38493,
        -98.93837
      ],
      [
        19.39403,
        -98.93324
      ],
      [
        19.3988,
        -98.93052
      ],
      [
        19.4022,
        -98.92858
      ],
      [
        19.40548,
        -98.92627
      ],
      [
        19.41239,
        -98.92072
      ],
      [
        19.41495,
        -98.91867
      ],
      [
        19.41618,
        -98.91769
      ],
      [
        19.41625,
        -98.9136
      ],
      [
        19.41605,
        -98.90964
      ],
      [
        19.41566,
        -98.90519
      ],
      [
        19.41977,
        -98.90399
      ],
      [
        19.4206,
        -98.90648
      ],
      [
        19.42165,
        -98.90846
      ],
      [
        19.42238,
        -98.91148
      ],
      [
        19.42315,
        -98.91272
      ],
      [
        19.42674,
        -98.91014
      ],
      [
        19.42941,
        -98.90894
      ],
      [
        19.43368,
        -98.90764
      ],
      [
        19.43736,
        -98.90603
      ],
      [
        19.44115,
        -98.9044
      ],
      [
        19.44675,
        -98.90238
      ],
      [
        19.45121,
        -98.90055
      ],
      [
        19.45298,
        -98.89762
      ],
      [
        19.45784,
        -98.89356
      ],
      [
        19.45876,
        -98.89767
      ],
      [
        19.46188,
        -98.89668
      ],
      [
        19.46931,
        -98.89373
      ],
      [
        19.47318,
        -98.8921
      ],
      [
        19.47487,
        -98.89052
      ],
      [
        19.47697,
        -98.89055
      ],
      [
        19.48047,
        -98.88915
      ],
      [
        19.4887,
        -98.8826
      ],
      [
        19.48966,
        -98.8827
      ],
      [
        19.49053,
        -98.88299
      ],
      [
        19.49079,
        -98.88472
      ],
      [
        19.49028,
        -98.88586
      ],
      [
        19.49055,
        -98.88535
      ],
      [
        19.49054,
        -98.88388
      ],
      [
        19.49089,
        -98.88311
      ],
      [
        19.49328,
        -98.88379
      ],
      [
        19.49872,
        -98.88347
      ],
      [
        19.50238,
        -98.88336
      ],
      [
        19.50689,
        -98.88309
      ],
      [
        19.51181,
        -98.88263
      ]
    ],
    "vueltaPts": [
      [
        19.51181,
        -98.88263
      ],
      [
        19.50982,
        -98.88444
      ],
      [
        19.50419,
        -98.88481
      ],
      [
        19.50271,
        -98.88347
      ],
      [
        19.50043,
        -98.88352
      ],
      [
        19.49373,
        -98.88398
      ],
      [
        19.49186,
        -98.8834
      ],
      [
        19.49063,
        -98.88341
      ],
      [
        19.49085,
        -98.88499
      ],
      [
        19.49055,
        -98.88668
      ],
      [
        19.49072,
        -98.88529
      ],
      [
        19.49045,
        -98.88355
      ],
      [
        19.48928,
        -98.88261
      ],
      [
        19.48849,
        -98.88281
      ],
      [
        19.48039,
        -98.88939
      ],
      [
        19.47623,
        -98.89114
      ],
      [
        19.4706,
        -98.89341
      ],
      [
        19.4624,
        -98.89666
      ],
      [
        19.45308,
        -98.89984
      ],
      [
        19.45295,
        -98.89412
      ],
      [
        19.45316,
        -98.9
      ],
      [
        19.44447,
        -98.90336
      ],
      [
        19.4391,
        -98.90554
      ],
      [
        19.43285,
        -98.90815
      ],
      [
        19.42891,
        -98.90928
      ],
      [
        19.42521,
        -98.91153
      ],
      [
        19.42284,
        -98.91299
      ],
      [
        19.4208,
        -98.91425
      ],
      [
        19.41767,
        -98.91677
      ],
      [
        19.41632,
        -98.91514
      ],
      [
        19.41616,
        -98.91197
      ],
      [
        19.41592,
        -98.90734
      ],
      [
        19.4142,
        -98.90507
      ],
      [
        19.41156,
        -98.90725
      ],
      [
        19.40969,
        -98.90946
      ],
      [
        19.40699,
        -98.91291
      ],
      [
        19.40682,
        -98.91614
      ],
      [
        19.40508,
        -98.91915
      ],
      [
        19.40243,
        -98.92083
      ],
      [
        19.4005,
        -98.92123
      ],
      [
        19.39938,
        -98.9238
      ],
      [
        19.3972,
        -98.92692
      ],
      [
        19.39375,
        -98.93026
      ],
      [
        19.38765,
        -98.93596
      ],
      [
        19.38203,
        -98.94021
      ],
      [
        19.37451,
        -98.94445
      ],
      [
        19.36848,
        -98.94783
      ],
      [
        19.36631,
        -98.95125
      ],
      [
        19.36285,
        -98.95789
      ],
      [
        19.3616,
        -98.96151
      ],
      [
        19.36185,
        -98.96382
      ],
      [
        19.36207,
        -98.96467
      ],
      [
        19.36159,
        -98.96686
      ],
      [
        19.36047,
        -98.97227
      ],
      [
        19.36073,
        -98.97426
      ],
      [
        19.36058,
        -98.97751
      ]
    ]
  },
  {
    "id": "route-atl-n1",
    "code": "ATL-N1",
    "shortName": "Toluca – Atlacomulco – Jilotepec",
    "originName": "Terminal Toluca",
    "destinationName": "Jilotepec",
    "colorHex": "#0369A1",
    "regionCode": "NORTE_ATLACOMULCO",
    "fareMxn": 48,
    "frequencyPeakMin": 15,
    "operatingHours": "05:00 - 21:30",
    "lengthKm": 130.3,
    "kind": "CAMION",
    "vehicleId": "veh-reg-901",
    "economicNumber": "REG-901",
    "licensePlate": "809-RN-11",
    "isAccessible": false,
    "stops": [
      {
        "stopId": "stop-atl-n1-0-1",
        "name": "Terminal de Autobuses Toluca",
        "latitude": 19.27687,
        "longitude": -99.64282,
        "isTransferHub": false
      },
      {
        "stopId": "stop-atl-n1-0-2",
        "name": "Entronque Almoloya / Mayorazgo",
        "latitude": 19.38982,
        "longitude": -99.70957,
        "isTransferHub": false
      },
      {
        "stopId": "stop-atl-n1-0-3",
        "name": "Terminal Ixtlahuaca de Rayón",
        "latitude": 19.56891,
        "longitude": -99.76686,
        "isTransferHub": false
      },
      {
        "stopId": "stop-atl-n1-0-4",
        "name": "Zona Industrial Jocotitlán",
        "latitude": 19.70731,
        "longitude": -99.78695,
        "isTransferHub": false
      },
      {
        "stopId": "stop-atl-n1-0-5",
        "name": "Central de Autobuses Atlacomulco",
        "latitude": 19.79949,
        "longitude": -99.87357,
        "isTransferHub": true
      },
      {
        "stopId": "stop-atl-n1-0-6",
        "name": "Terminal Jilotepec Centro",
        "latitude": 19.95209,
        "longitude": -99.53422,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.27687,
        -99.64282
      ],
      [
        19.28464,
        -99.64157
      ],
      [
        19.29923,
        -99.64175
      ],
      [
        19.30897,
        -99.64479
      ],
      [
        19.31774,
        -99.65214
      ],
      [
        19.33452,
        -99.66602
      ],
      [
        19.38091,
        -99.70406
      ],
      [
        19.39049,
        -99.70844
      ],
      [
        19.38636,
        -99.7066
      ],
      [
        19.38666,
        -99.70765
      ],
      [
        19.38589,
        -99.70602
      ],
      [
        19.41231,
        -99.7176
      ],
      [
        19.46775,
        -99.72928
      ],
      [
        19.48281,
        -99.73343
      ],
      [
        19.4997,
        -99.7362
      ],
      [
        19.52902,
        -99.74518
      ],
      [
        19.55932,
        -99.76058
      ],
      [
        19.56733,
        -99.7658
      ],
      [
        19.56927,
        -99.75994
      ],
      [
        19.57682,
        -99.7615
      ],
      [
        19.62442,
        -99.77831
      ],
      [
        19.64737,
        -99.78595
      ],
      [
        19.67428,
        -99.80448
      ],
      [
        19.68287,
        -99.80025
      ],
      [
        19.6956,
        -99.79119
      ],
      [
        19.70757,
        -99.78832
      ],
      [
        19.70307,
        -99.79322
      ],
      [
        19.70778,
        -99.80382
      ],
      [
        19.71597,
        -99.81325
      ],
      [
        19.7232,
        -99.82151
      ],
      [
        19.73549,
        -99.84331
      ],
      [
        19.78382,
        -99.86515
      ],
      [
        19.79236,
        -99.87041
      ],
      [
        19.79893,
        -99.87421
      ],
      [
        19.80341,
        -99.87319
      ],
      [
        19.81247,
        -99.87162
      ],
      [
        19.83567,
        -99.8715
      ],
      [
        19.84914,
        -99.88588
      ],
      [
        19.86836,
        -99.87201
      ],
      [
        19.88143,
        -99.85746
      ],
      [
        19.89818,
        -99.85194
      ],
      [
        19.91152,
        -99.85245
      ],
      [
        19.92371,
        -99.84755
      ],
      [
        19.92281,
        -99.83478
      ],
      [
        19.92707,
        -99.80455
      ],
      [
        19.93867,
        -99.79094
      ],
      [
        19.93955,
        -99.74975
      ],
      [
        19.94117,
        -99.72293
      ],
      [
        19.95539,
        -99.67782
      ],
      [
        19.95233,
        -99.66312
      ],
      [
        19.94864,
        -99.64708
      ],
      [
        19.95128,
        -99.5995
      ],
      [
        19.95752,
        -99.55979
      ],
      [
        19.97666,
        -99.533
      ],
      [
        19.96478,
        -99.53202
      ],
      [
        19.95209,
        -99.53422
      ]
    ],
    "vueltaPts": [
      [
        19.95209,
        -99.53422
      ],
      [
        19.9652,
        -99.53189
      ],
      [
        19.97662,
        -99.53141
      ],
      [
        19.96282,
        -99.54327
      ],
      [
        19.95645,
        -99.591
      ],
      [
        19.95138,
        -99.61226
      ],
      [
        19.9495,
        -99.6576
      ],
      [
        19.95332,
        -99.66846
      ],
      [
        19.96028,
        -99.6951
      ],
      [
        19.94219,
        -99.73576
      ],
      [
        19.94086,
        -99.78182
      ],
      [
        19.93303,
        -99.79755
      ],
      [
        19.92581,
        -99.82695
      ],
      [
        19.9249,
        -99.84161
      ],
      [
        19.91872,
        -99.85029
      ],
      [
        19.89861,
        -99.85207
      ],
      [
        19.87906,
        -99.86136
      ],
      [
        19.86691,
        -99.87396
      ],
      [
        19.84631,
        -99.88447
      ],
      [
        19.82819,
        -99.87336
      ],
      [
        19.80925,
        -99.87241
      ],
      [
        19.80135,
        -99.87148
      ],
      [
        19.79965,
        -99.87353
      ],
      [
        19.7991,
        -99.86716
      ],
      [
        19.78392,
        -99.86562
      ],
      [
        19.74036,
        -99.84557
      ],
      [
        19.72832,
        -99.84116
      ],
      [
        19.72935,
        -99.82779
      ],
      [
        19.71724,
        -99.81445
      ],
      [
        19.71037,
        -99.80663
      ],
      [
        19.70285,
        -99.79413
      ],
      [
        19.70723,
        -99.78779
      ],
      [
        19.70036,
        -99.79067
      ],
      [
        19.69124,
        -99.79432
      ],
      [
        19.6757,
        -99.80595
      ],
      [
        19.65986,
        -99.795
      ],
      [
        19.62903,
        -99.7802
      ],
      [
        19.59267,
        -99.77138
      ],
      [
        19.56891,
        -99.76686
      ],
      [
        19.56054,
        -99.76186
      ],
      [
        19.53452,
        -99.74703
      ],
      [
        19.51272,
        -99.73371
      ],
      [
        19.48774,
        -99.73408
      ],
      [
        19.47001,
        -99.73046
      ],
      [
        19.45125,
        -99.72803
      ],
      [
        19.42451,
        -99.72301
      ],
      [
        19.39047,
        -99.70965
      ],
      [
        19.38274,
        -99.70565
      ],
      [
        19.36526,
        -99.69168
      ],
      [
        19.33445,
        -99.66632
      ],
      [
        19.3213,
        -99.65549
      ],
      [
        19.31076,
        -99.6466
      ],
      [
        19.30572,
        -99.64427
      ],
      [
        19.29263,
        -99.64173
      ],
      [
        19.28468,
        -99.64169
      ],
      [
        19.27687,
        -99.64282
      ]
    ]
  },
  {
    "id": "route-vbr-s1",
    "code": "VBR-S1",
    "shortName": "Toluca – Valle de Bravo",
    "originName": "Terminal Toluca",
    "destinationName": "Valle de Bravo",
    "colorHex": "#047857",
    "regionCode": "SUR_VALLE_TEJUPILCO",
    "fareMxn": 65,
    "frequencyPeakMin": 20,
    "operatingHours": "05:30 - 21:00",
    "lengthKm": 92.9,
    "kind": "CAMION",
    "vehicleId": "veh-reg-915",
    "economicNumber": "REG-915",
    "licensePlate": "809-RS-34",
    "isAccessible": false,
    "stops": [
      {
        "stopId": "stop-vbr-s1-0-1",
        "name": "Terminal de Autobuses Toluca",
        "latitude": 19.27687,
        "longitude": -99.64282,
        "isTransferHub": false
      },
      {
        "stopId": "stop-vbr-s1-0-2",
        "name": "Zinacantepec Salida Poniente",
        "latitude": 19.28446,
        "longitude": -99.72182,
        "isTransferHub": true
      },
      {
        "stopId": "stop-vbr-s1-0-3",
        "name": "Crucero Amanalco de Becerra",
        "latitude": 19.25343,
        "longitude": -100.02297,
        "isTransferHub": false
      },
      {
        "stopId": "stop-vbr-s1-0-4",
        "name": "Terminal Valle de Bravo Centro",
        "latitude": 19.19515,
        "longitude": -100.13166,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.27687,
        -99.64282
      ],
      [
        19.27304,
        -99.64426
      ],
      [
        19.27304,
        -99.6583
      ],
      [
        19.27786,
        -99.67527
      ],
      [
        19.28003,
        -99.69156
      ],
      [
        19.28555,
        -99.70899
      ],
      [
        19.28476,
        -99.71809
      ],
      [
        19.28475,
        -99.73071
      ],
      [
        19.29395,
        -99.7332
      ],
      [
        19.29817,
        -99.74632
      ],
      [
        19.31455,
        -99.7595
      ],
      [
        19.32376,
        -99.77713
      ],
      [
        19.3314,
        -99.78155
      ],
      [
        19.33447,
        -99.79238
      ],
      [
        19.34309,
        -99.80022
      ],
      [
        19.35307,
        -99.80029
      ],
      [
        19.3695,
        -99.80686
      ],
      [
        19.38121,
        -99.8071
      ],
      [
        19.37879,
        -99.85959
      ],
      [
        19.37675,
        -99.88714
      ],
      [
        19.37232,
        -99.92985
      ],
      [
        19.36212,
        -99.95051
      ],
      [
        19.35472,
        -99.982
      ],
      [
        19.34821,
        -99.98953
      ],
      [
        19.31735,
        -100.00324
      ],
      [
        19.29684,
        -100.0143
      ],
      [
        19.2905,
        -100.03193
      ],
      [
        19.2878,
        -100.05371
      ],
      [
        19.27823,
        -100.06155
      ],
      [
        19.26791,
        -100.06221
      ],
      [
        19.25272,
        -100.06781
      ],
      [
        19.23674,
        -100.06815
      ],
      [
        19.23348,
        -100.07061
      ],
      [
        19.23277,
        -100.0644
      ],
      [
        19.24747,
        -100.05626
      ],
      [
        19.25372,
        -100.04933
      ],
      [
        19.2543,
        -100.04518
      ],
      [
        19.24986,
        -100.0312
      ],
      [
        19.25289,
        -100.02376
      ],
      [
        19.25308,
        -100.04122
      ],
      [
        19.25614,
        -100.0487
      ],
      [
        19.2536,
        -100.05287
      ],
      [
        19.23736,
        -100.06298
      ],
      [
        19.2342,
        -100.06976
      ],
      [
        19.23367,
        -100.07212
      ],
      [
        19.22884,
        -100.07363
      ],
      [
        19.22862,
        -100.08075
      ],
      [
        19.22015,
        -100.08846
      ],
      [
        19.21787,
        -100.09855
      ],
      [
        19.20722,
        -100.09776
      ],
      [
        19.20583,
        -100.10711
      ],
      [
        19.20736,
        -100.11412
      ],
      [
        19.2049,
        -100.12224
      ],
      [
        19.20193,
        -100.12775
      ],
      [
        19.19922,
        -100.13135
      ],
      [
        19.19515,
        -100.13166
      ]
    ],
    "vueltaPts": [
      [
        19.19515,
        -100.13166
      ],
      [
        19.20485,
        -100.12342
      ],
      [
        19.20399,
        -100.11934
      ],
      [
        19.20704,
        -100.11453
      ],
      [
        19.20682,
        -100.10746
      ],
      [
        19.20652,
        -100.09804
      ],
      [
        19.2165,
        -100.0994
      ],
      [
        19.21977,
        -100.08961
      ],
      [
        19.22846,
        -100.08186
      ],
      [
        19.22811,
        -100.07436
      ],
      [
        19.2336,
        -100.07238
      ],
      [
        19.23351,
        -100.07056
      ],
      [
        19.23277,
        -100.0644
      ],
      [
        19.24747,
        -100.05626
      ],
      [
        19.25354,
        -100.04932
      ],
      [
        19.2545,
        -100.04556
      ],
      [
        19.25015,
        -100.03322
      ],
      [
        19.25388,
        -100.02246
      ],
      [
        19.25209,
        -100.04014
      ],
      [
        19.25598,
        -100.04699
      ],
      [
        19.25409,
        -100.0505
      ],
      [
        19.23836,
        -100.06204
      ],
      [
        19.23279,
        -100.06807
      ],
      [
        19.23383,
        -100.07188
      ],
      [
        19.23611,
        -100.06911
      ],
      [
        19.25105,
        -100.06771
      ],
      [
        19.26623,
        -100.06351
      ],
      [
        19.27584,
        -100.05703
      ],
      [
        19.28753,
        -100.06127
      ],
      [
        19.29027,
        -100.03429
      ],
      [
        19.29612,
        -100.01949
      ],
      [
        19.30741,
        -100.00814
      ],
      [
        19.34401,
        -99.99214
      ],
      [
        19.3543,
        -99.9847
      ],
      [
        19.36081,
        -99.95368
      ],
      [
        19.36993,
        -99.9369
      ],
      [
        19.37656,
        -99.90324
      ],
      [
        19.37803,
        -99.86369
      ],
      [
        19.37987,
        -99.82127
      ],
      [
        19.37502,
        -99.80747
      ],
      [
        19.3544,
        -99.80035
      ],
      [
        19.3444,
        -99.80096
      ],
      [
        19.33564,
        -99.795
      ],
      [
        19.33226,
        -99.78222
      ],
      [
        19.32442,
        -99.77865
      ],
      [
        19.31858,
        -99.76372
      ],
      [
        19.29997,
        -99.74915
      ],
      [
        19.2912,
        -99.73386
      ],
      [
        19.28274,
        -99.72706
      ],
      [
        19.28481,
        -99.71742
      ],
      [
        19.28594,
        -99.7049
      ],
      [
        19.28697,
        -99.69063
      ],
      [
        19.28733,
        -99.68132
      ],
      [
        19.28044,
        -99.67945
      ],
      [
        19.2727,
        -99.65633
      ],
      [
        19.27687,
        -99.64282
      ]
    ]
  },
  {
    "id": "route-tej-s2",
    "code": "TEJ-S2",
    "shortName": "Toluca – Ixtapan – Tejupilco",
    "originName": "Terminal Toluca",
    "destinationName": "Tejupilco",
    "colorHex": "#9F1239",
    "regionCode": "SUR_VALLE_TEJUPILCO",
    "fareMxn": 75,
    "frequencyPeakMin": 25,
    "operatingHours": "05:00 - 20:30",
    "lengthKm": 170.2,
    "kind": "CAMION",
    "vehicleId": "veh-reg-922",
    "economicNumber": "REG-922",
    "licensePlate": "814-RS-90",
    "isAccessible": false,
    "stops": [
      {
        "stopId": "stop-tej-s2-0-1",
        "name": "Terminal de Autobuses Toluca",
        "latitude": 19.27687,
        "longitude": -99.64282,
        "isTransferHub": false
      },
      {
        "stopId": "stop-tej-s2-0-2",
        "name": "Tenango del Valle Centro",
        "latitude": 19.1032,
        "longitude": -99.5899,
        "isTransferHub": false
      },
      {
        "stopId": "stop-tej-s2-0-3",
        "name": "Terminal Tenancingo",
        "latitude": 18.9614,
        "longitude": -99.59143,
        "isTransferHub": false
      },
      {
        "stopId": "stop-tej-s2-0-4",
        "name": "Terminal Ixtapan de la Sal",
        "latitude": 18.84361,
        "longitude": -99.67578,
        "isTransferHub": false
      },
      {
        "stopId": "stop-tej-s2-0-5",
        "name": "Terminal Regional Tejupilco",
        "latitude": 18.9056,
        "longitude": -100.15292,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.27687,
        -99.64282
      ],
      [
        19.26179,
        -99.63035
      ],
      [
        19.23085,
        -99.59628
      ],
      [
        19.20442,
        -99.58685
      ],
      [
        19.15863,
        -99.57493
      ],
      [
        19.12301,
        -99.59266
      ],
      [
        19.08106,
        -99.59091
      ],
      [
        19.06152,
        -99.60312
      ],
      [
        19.03399,
        -99.57943
      ],
      [
        19.00809,
        -99.5632
      ],
      [
        18.99773,
        -99.56826
      ],
      [
        18.99839,
        -99.57617
      ],
      [
        18.98043,
        -99.57903
      ],
      [
        18.96292,
        -99.60013
      ],
      [
        18.96999,
        -99.62265
      ],
      [
        18.97085,
        -99.63854
      ],
      [
        18.97691,
        -99.64971
      ],
      [
        18.98605,
        -99.65713
      ],
      [
        18.93664,
        -99.66416
      ],
      [
        18.89455,
        -99.65783
      ],
      [
        18.85527,
        -99.66446
      ],
      [
        18.83241,
        -99.69971
      ],
      [
        18.82652,
        -99.71437
      ],
      [
        18.83655,
        -99.7257
      ],
      [
        18.84542,
        -99.75262
      ],
      [
        18.85896,
        -99.77696
      ],
      [
        18.85547,
        -99.77904
      ],
      [
        18.84195,
        -99.77706
      ],
      [
        18.82493,
        -99.77769
      ],
      [
        18.82777,
        -99.81279
      ],
      [
        18.85243,
        -99.84765
      ],
      [
        18.86622,
        -99.88929
      ],
      [
        18.86861,
        -99.90191
      ],
      [
        18.88108,
        -99.90936
      ],
      [
        18.89509,
        -99.92053
      ],
      [
        18.91131,
        -99.93779
      ],
      [
        18.89965,
        -99.94429
      ],
      [
        18.89676,
        -99.95381
      ],
      [
        18.88914,
        -99.96094
      ],
      [
        18.88934,
        -99.96782
      ],
      [
        18.88481,
        -99.98246
      ],
      [
        18.87963,
        -99.99804
      ],
      [
        18.87317,
        -100.00876
      ],
      [
        18.86179,
        -100.03329
      ],
      [
        18.86278,
        -100.03763
      ],
      [
        18.85968,
        -100.04021
      ],
      [
        18.86465,
        -100.05132
      ],
      [
        18.86207,
        -100.06794
      ],
      [
        18.8527,
        -100.07356
      ],
      [
        18.84073,
        -100.08532
      ],
      [
        18.84271,
        -100.08994
      ],
      [
        18.85351,
        -100.09105
      ],
      [
        18.86076,
        -100.11213
      ],
      [
        18.86285,
        -100.12792
      ],
      [
        18.88147,
        -100.14162
      ],
      [
        18.9056,
        -100.15292
      ]
    ],
    "vueltaPts": [
      [
        18.9056,
        -100.15292
      ],
      [
        18.88057,
        -100.14132
      ],
      [
        18.86303,
        -100.1265
      ],
      [
        18.86058,
        -100.1116
      ],
      [
        18.85366,
        -100.09147
      ],
      [
        18.84282,
        -100.0901
      ],
      [
        18.8408,
        -100.08505
      ],
      [
        18.85182,
        -100.07418
      ],
      [
        18.86201,
        -100.06836
      ],
      [
        18.86342,
        -100.05196
      ],
      [
        18.85945,
        -100.04128
      ],
      [
        18.86296,
        -100.03668
      ],
      [
        18.8645,
        -100.03412
      ],
      [
        18.87074,
        -100.01144
      ],
      [
        18.88022,
        -99.99977
      ],
      [
        18.88351,
        -99.98579
      ],
      [
        18.89012,
        -99.96965
      ],
      [
        18.88895,
        -99.96232
      ],
      [
        18.89524,
        -99.95272
      ],
      [
        18.89935,
        -99.94863
      ],
      [
        18.90545,
        -99.93744
      ],
      [
        18.89903,
        -99.92398
      ],
      [
        18.88678,
        -99.91347
      ],
      [
        18.8711,
        -99.90137
      ],
      [
        18.86644,
        -99.89874
      ],
      [
        18.85624,
        -99.85532
      ],
      [
        18.84197,
        -99.82774
      ],
      [
        18.81736,
        -99.78834
      ],
      [
        18.83481,
        -99.77061
      ],
      [
        18.85016,
        -99.77918
      ],
      [
        18.86529,
        -99.78286
      ],
      [
        18.85217,
        -99.76724
      ],
      [
        18.84146,
        -99.73949
      ],
      [
        18.82651,
        -99.71649
      ],
      [
        18.82382,
        -99.70117
      ],
      [
        18.84278,
        -99.67833
      ],
      [
        18.867,
        -99.66829
      ],
      [
        18.90686,
        -99.65479
      ],
      [
        18.94515,
        -99.66341
      ],
      [
        18.97704,
        -99.6525
      ],
      [
        18.97655,
        -99.64443
      ],
      [
        18.97228,
        -99.6354
      ],
      [
        18.96785,
        -99.6171
      ],
      [
        18.96088,
        -99.59142
      ],
      [
        18.98659,
        -99.57392
      ],
      [
        19.00137,
        -99.57339
      ],
      [
        19.0047,
        -99.56864
      ],
      [
        19.02344,
        -99.56158
      ],
      [
        19.04028,
        -99.58909
      ],
      [
        19.07504,
        -99.60317
      ],
      [
        19.10189,
        -99.58996
      ],
      [
        19.13206,
        -99.59604
      ],
      [
        19.16407,
        -99.5707
      ],
      [
        19.21975,
        -99.59199
      ],
      [
        19.2575,
        -99.62344
      ],
      [
        19.27687,
        -99.64282
      ]
    ]
  },
  {
    "id": "route-cmb-e1",
    "code": "CMB-E1",
    "shortName": "Combi San Cristóbal – Las Américas",
    "originName": "San Cristóbal Ecatepec",
    "destinationName": "Central de Abasto Ecatepec",
    "colorHex": "#D97706",
    "regionCode": "ZMVM_ORIENTE",
    "fareMxn": 12,
    "frequencyPeakMin": 3,
    "operatingHours": "05:00 - 23:30",
    "lengthKm": 12.6,
    "kind": "COMBI",
    "vehicleId": "veh-cmb-419",
    "economicNumber": "CMB-419",
    "licensePlate": "618-CH-44",
    "isAccessible": false,
    "stops": [
      {
        "stopId": "stop-cmb-e1-0-1",
        "name": "San Cristóbal Centro Ecatepec",
        "latitude": 19.59915,
        "longitude": -99.05116,
        "isTransferHub": false
      },
      {
        "stopId": "stop-cmb-e1-0-2",
        "name": "Puente de Fierro Vía Morelos",
        "latitude": 19.60262,
        "longitude": -99.04642,
        "isTransferHub": true
      },
      {
        "stopId": "stop-cmb-e1-0-3",
        "name": "Las Américas Paseo Central",
        "latitude": 19.58232,
        "longitude": -99.01677,
        "isTransferHub": true
      },
      {
        "stopId": "stop-cmb-e1-0-4",
        "name": "Central de Abasto Ecatepec",
        "latitude": 19.62272,
        "longitude": -99.00596,
        "isTransferHub": true
      }
    ],
    "idaPts": [
      [
        19.59915,
        -99.05116
      ],
      [
        19.5982,
        -99.04921
      ],
      [
        19.59968,
        -99.04826
      ],
      [
        19.60217,
        -99.04671
      ],
      [
        19.60359,
        -99.04523
      ],
      [
        19.60166,
        -99.04146
      ],
      [
        19.60021,
        -99.03884
      ],
      [
        19.59894,
        -99.03612
      ],
      [
        19.59907,
        -99.03575
      ],
      [
        19.60048,
        -99.03497
      ],
      [
        19.60152,
        -99.03428
      ],
      [
        19.60149,
        -99.03408
      ],
      [
        19.59802,
        -99.03219
      ],
      [
        19.59603,
        -99.03097
      ],
      [
        19.59415,
        -99.02982
      ],
      [
        19.59259,
        -99.02886
      ],
      [
        19.58898,
        -99.02653
      ],
      [
        19.58845,
        -99.02593
      ],
      [
        19.58719,
        -99.02344
      ],
      [
        19.58654,
        -99.02235
      ],
      [
        19.5861,
        -99.02226
      ],
      [
        19.5853,
        -99.02212
      ],
      [
        19.58445,
        -99.02169
      ],
      [
        19.58361,
        -99.0214
      ],
      [
        19.58239,
        -99.02067
      ],
      [
        19.58183,
        -99.01983
      ],
      [
        19.5822,
        -99.01664
      ],
      [
        19.58169,
        -99.01684
      ],
      [
        19.58087,
        -99.01853
      ],
      [
        19.58031,
        -99.01977
      ],
      [
        19.57946,
        -99.02144
      ],
      [
        19.57936,
        -99.02304
      ],
      [
        19.58002,
        -99.02405
      ],
      [
        19.58415,
        -99.02614
      ],
      [
        19.58523,
        -99.02624
      ],
      [
        19.58653,
        -99.02508
      ],
      [
        19.58859,
        -99.02377
      ],
      [
        19.59048,
        -99.0227
      ],
      [
        19.59383,
        -99.02047
      ],
      [
        19.59763,
        -99.01816
      ],
      [
        19.60125,
        -99.01561
      ],
      [
        19.60296,
        -99.01466
      ],
      [
        19.60525,
        -99.01265
      ],
      [
        19.60677,
        -99.01156
      ],
      [
        19.61023,
        -99.00925
      ],
      [
        19.61358,
        -99.0072
      ],
      [
        19.61534,
        -99.00613
      ],
      [
        19.61756,
        -99.00485
      ],
      [
        19.61922,
        -99.00383
      ],
      [
        19.62073,
        -99.00338
      ],
      [
        19.62134,
        -99.00338
      ],
      [
        19.62106,
        -99.00474
      ],
      [
        19.6211,
        -99.00499
      ],
      [
        19.62066,
        -99.00555
      ],
      [
        19.6209,
        -99.00607
      ],
      [
        19.62272,
        -99.00596
      ]
    ],
    "vueltaPts": [
      [
        19.62272,
        -99.00596
      ],
      [
        19.6206,
        -99.00627
      ],
      [
        19.6206,
        -99.00549
      ],
      [
        19.62092,
        -99.00485
      ],
      [
        19.62112,
        -99.00344
      ],
      [
        19.61934,
        -99.00388
      ],
      [
        19.61688,
        -99.00541
      ],
      [
        19.61488,
        -99.00668
      ],
      [
        19.61116,
        -99.00912
      ],
      [
        19.60841,
        -99.01096
      ],
      [
        19.6063,
        -99.01233
      ],
      [
        19.60427,
        -99.01484
      ],
      [
        19.60282,
        -99.01526
      ],
      [
        19.60182,
        -99.01574
      ],
      [
        19.59999,
        -99.01695
      ],
      [
        19.59837,
        -99.01824
      ],
      [
        19.59631,
        -99.01937
      ],
      [
        19.59382,
        -99.0207
      ],
      [
        19.59043,
        -99.02295
      ],
      [
        19.58907,
        -99.02461
      ],
      [
        19.58833,
        -99.02535
      ],
      [
        19.58866,
        -99.02613
      ],
      [
        19.58867,
        -99.02626
      ],
      [
        19.58764,
        -99.02441
      ],
      [
        19.58661,
        -99.02241
      ],
      [
        19.5861,
        -99.02226
      ],
      [
        19.58528,
        -99.0221
      ],
      [
        19.58419,
        -99.02161
      ],
      [
        19.58337,
        -99.02129
      ],
      [
        19.58179,
        -99.0201
      ],
      [
        19.58236,
        -99.01666
      ],
      [
        19.58218,
        -99.02029
      ],
      [
        19.58387,
        -99.02118
      ],
      [
        19.58543,
        -99.02164
      ],
      [
        19.58642,
        -99.0216
      ],
      [
        19.587,
        -99.02171
      ],
      [
        19.5867,
        -99.02204
      ],
      [
        19.58673,
        -99.02259
      ],
      [
        19.58834,
        -99.02574
      ],
      [
        19.58898,
        -99.02653
      ],
      [
        19.59268,
        -99.02876
      ],
      [
        19.59506,
        -99.03019
      ],
      [
        19.59805,
        -99.0321
      ],
      [
        19.60178,
        -99.03407
      ],
      [
        19.6017,
        -99.03446
      ],
      [
        19.59945,
        -99.03575
      ],
      [
        19.59863,
        -99.0362
      ],
      [
        19.59571,
        -99.03759
      ],
      [
        19.593,
        -99.0388
      ],
      [
        19.59493,
        -99.04124
      ],
      [
        19.59691,
        -99.04302
      ],
      [
        19.59922,
        -99.04735
      ],
      [
        19.60034,
        -99.04785
      ],
      [
        19.6039,
        -99.04763
      ],
      [
        19.60223,
        -99.05012
      ],
      [
        19.59915,
        -99.05116
      ]
    ]
  },
  {
    "id": "route-mic-n2",
    "code": "MIC-N2",
    "shortName": "Microbús Neza – Villada – La Paz",
    "originName": "CETRAM Pantitlán",
    "destinationName": "Los Reyes La Paz",
    "colorHex": "#059669",
    "regionCode": "ZMVM_ORIENTE",
    "fareMxn": 12,
    "frequencyPeakMin": 4,
    "operatingHours": "04:45 - 23:30",
    "lengthKm": 16.9,
    "kind": "MICROBUS",
    "vehicleId": "veh-mic-301",
    "economicNumber": "MIC-301",
    "licensePlate": "540-NZ-77",
    "isAccessible": false,
    "stops": [
      {
        "stopId": "stop-mic-n2-0-1",
        "name": "CETRAM Pantitlán Andén Edomex",
        "latitude": 19.41551,
        "longitude": -99.07258,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mic-n2-0-2",
        "name": "Palacio Municipal Nezahualcóyotl",
        "latitude": 19.40058,
        "longitude": -99.01475,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mic-n2-0-3",
        "name": "Av. Vicente Villada / Sor Juana",
        "latitude": 19.39477,
        "longitude": -98.99513,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mic-n2-0-4",
        "name": "Terminal Los Reyes La Paz",
        "latitude": 19.36058,
        "longitude": -98.97751,
        "isTransferHub": true
      }
    ],
    "idaPts": [
      [
        19.41551,
        -99.07258
      ],
      [
        19.41761,
        -99.07123
      ],
      [
        19.41761,
        -99.07068
      ],
      [
        19.41744,
        -99.06866
      ],
      [
        19.41698,
        -99.06481
      ],
      [
        19.41632,
        -99.05969
      ],
      [
        19.41594,
        -99.05659
      ],
      [
        19.41381,
        -99.05682
      ],
      [
        19.41219,
        -99.05671
      ],
      [
        19.41147,
        -99.05519
      ],
      [
        19.40977,
        -99.05482
      ],
      [
        19.41041,
        -99.05281
      ],
      [
        19.4095,
        -99.05077
      ],
      [
        19.40844,
        -99.04841
      ],
      [
        19.40732,
        -99.04589
      ],
      [
        19.40584,
        -99.04263
      ],
      [
        19.40507,
        -99.04089
      ],
      [
        19.40385,
        -99.03815
      ],
      [
        19.4032,
        -99.03673
      ],
      [
        19.40643,
        -99.03511
      ],
      [
        19.40893,
        -99.0314
      ],
      [
        19.40778,
        -99.029
      ],
      [
        19.40662,
        -99.02662
      ],
      [
        19.40566,
        -99.02474
      ],
      [
        19.40474,
        -99.02284
      ],
      [
        19.40359,
        -99.02047
      ],
      [
        19.40244,
        -99.0181
      ],
      [
        19.40137,
        -99.01589
      ],
      [
        19.39937,
        -99.01292
      ],
      [
        19.39892,
        -99.01084
      ],
      [
        19.39844,
        -99.00986
      ],
      [
        19.39776,
        -99.00844
      ],
      [
        19.40105,
        -99.00513
      ],
      [
        19.3997,
        -99.00235
      ],
      [
        19.39854,
        -98.99994
      ],
      [
        19.39746,
        -98.99769
      ],
      [
        19.39612,
        -98.99491
      ],
      [
        19.3935,
        -98.99434
      ],
      [
        19.39233,
        -98.99196
      ],
      [
        19.39121,
        -98.98962
      ],
      [
        19.39006,
        -98.98727
      ],
      [
        19.38898,
        -98.98559
      ],
      [
        19.38371,
        -98.98842
      ],
      [
        19.38092,
        -98.98929
      ],
      [
        19.37989,
        -98.98714
      ],
      [
        19.37904,
        -98.98536
      ],
      [
        19.37787,
        -98.98294
      ],
      [
        19.37682,
        -98.98074
      ],
      [
        19.37191,
        -98.98281
      ],
      [
        19.36741,
        -98.98474
      ],
      [
        19.36439,
        -98.98546
      ],
      [
        19.36314,
        -98.98443
      ],
      [
        19.36293,
        -98.98297
      ],
      [
        19.36224,
        -98.98144
      ],
      [
        19.36173,
        -98.97894
      ],
      [
        19.36058,
        -98.97751
      ]
    ],
    "vueltaPts": [
      [
        19.36058,
        -98.97751
      ],
      [
        19.36184,
        -98.97946
      ],
      [
        19.36274,
        -98.98219
      ],
      [
        19.36327,
        -98.9845
      ],
      [
        19.36542,
        -98.98521
      ],
      [
        19.3718,
        -98.98287
      ],
      [
        19.37695,
        -98.98073
      ],
      [
        19.37847,
        -98.98386
      ],
      [
        19.37949,
        -98.986
      ],
      [
        19.38087,
        -98.98887
      ],
      [
        19.38486,
        -98.98762
      ],
      [
        19.38916,
        -98.98544
      ],
      [
        19.3904,
        -98.988
      ],
      [
        19.39177,
        -98.9908
      ],
      [
        19.39332,
        -98.99396
      ],
      [
        19.39555,
        -98.99373
      ],
      [
        19.39672,
        -98.99556
      ],
      [
        19.3979,
        -98.99798
      ],
      [
        19.39918,
        -99.00066
      ],
      [
        19.40069,
        -99.00377
      ],
      [
        19.40198,
        -99.00641
      ],
      [
        19.39812,
        -99.0092
      ],
      [
        19.3989,
        -99.0108
      ],
      [
        19.39986,
        -99.01278
      ],
      [
        19.39926,
        -99.01544
      ],
      [
        19.39804,
        -99.01895
      ],
      [
        19.39726,
        -99.02243
      ],
      [
        19.39877,
        -99.02551
      ],
      [
        19.3992,
        -99.02639
      ],
      [
        19.39974,
        -99.02751
      ],
      [
        19.4002,
        -99.02856
      ],
      [
        19.40009,
        -99.02918
      ],
      [
        19.40145,
        -99.03221
      ],
      [
        19.40222,
        -99.03393
      ],
      [
        19.40304,
        -99.03577
      ],
      [
        19.40651,
        -99.03531
      ],
      [
        19.40463,
        -99.03928
      ],
      [
        19.40634,
        -99.04306
      ],
      [
        19.40777,
        -99.0463
      ],
      [
        19.40918,
        -99.04947
      ],
      [
        19.41006,
        -99.05203
      ],
      [
        19.40986,
        -99.05503
      ],
      [
        19.40941,
        -99.05707
      ],
      [
        19.40838,
        -99.05742
      ],
      [
        19.40597,
        -99.05768
      ],
      [
        19.40362,
        -99.05794
      ],
      [
        19.40156,
        -99.05817
      ],
      [
        19.39959,
        -99.06025
      ],
      [
        19.40058,
        -99.06196
      ],
      [
        19.40221,
        -99.06477
      ],
      [
        19.40359,
        -99.06715
      ],
      [
        19.40665,
        -99.07247
      ],
      [
        19.40871,
        -99.07605
      ],
      [
        19.40951,
        -99.07621
      ],
      [
        19.41183,
        -99.07495
      ],
      [
        19.41551,
        -99.07258
      ]
    ]
  },
  {
    "id": "route-cmb-t3",
    "code": "CMB-T3",
    "shortName": "Combi Toluca – CU – Metepec",
    "originName": "CU Toluca",
    "destinationName": "Metepec Centro",
    "colorHex": "#EA580C",
    "regionCode": "VALLE_TOLUCA",
    "fareMxn": 12,
    "frequencyPeakMin": 4,
    "operatingHours": "05:30 - 22:30",
    "lengthKm": 12.9,
    "kind": "COMBI",
    "vehicleId": "veh-cmb-704",
    "economicNumber": "CMB-704",
    "licensePlate": "720-TL-15",
    "isAccessible": false,
    "stops": [
      {
        "stopId": "stop-cmb-t3-0-1",
        "name": "Ciudad Universitaria Coatepec",
        "latitude": 19.28382,
        "longitude": -99.67637,
        "isTransferHub": false
      },
      {
        "stopId": "stop-cmb-t3-0-2",
        "name": "Glorieta Colón Toluca",
        "latitude": 19.28055,
        "longitude": -99.65852,
        "isTransferHub": false
      },
      {
        "stopId": "stop-cmb-t3-0-3",
        "name": "Terminal de Autobuses Toluca",
        "latitude": 19.27687,
        "longitude": -99.64282,
        "isTransferHub": true
      },
      {
        "stopId": "stop-cmb-t3-0-4",
        "name": "Metepec Pueblo Mágico / Calvario",
        "latitude": 19.25621,
        "longitude": -99.5969,
        "isTransferHub": false
      }
    ],
    "idaPts": [
      [
        19.28382,
        -99.67637
      ],
      [
        19.28326,
        -99.67645
      ],
      [
        19.28381,
        -99.67548
      ],
      [
        19.28455,
        -99.67483
      ],
      [
        19.28404,
        -99.67435
      ],
      [
        19.2804,
        -99.67202
      ],
      [
        19.27974,
        -99.67116
      ],
      [
        19.28022,
        -99.67009
      ],
      [
        19.28004,
        -99.66794
      ],
      [
        19.27985,
        -99.66506
      ],
      [
        19.27957,
        -99.66228
      ],
      [
        19.27924,
        -99.66067
      ],
      [
        19.28105,
        -99.65843
      ],
      [
        19.28086,
        -99.65849
      ],
      [
        19.27921,
        -99.65878
      ],
      [
        19.27897,
        -99.65901
      ],
      [
        19.27875,
        -99.65904
      ],
      [
        19.27861,
        -99.65882
      ],
      [
        19.27883,
        -99.65809
      ],
      [
        19.27885,
        -99.65641
      ],
      [
        19.2789,
        -99.65398
      ],
      [
        19.27895,
        -99.65166
      ],
      [
        19.27904,
        -99.64866
      ],
      [
        19.2772,
        -99.64786
      ],
      [
        19.27512,
        -99.64698
      ],
      [
        19.27625,
        -99.64451
      ],
      [
        19.27686,
        -99.64343
      ],
      [
        19.2767,
        -99.64204
      ],
      [
        19.2747,
        -99.64171
      ],
      [
        19.27322,
        -99.64171
      ],
      [
        19.2711,
        -99.64178
      ],
      [
        19.27102,
        -99.64202
      ],
      [
        19.27247,
        -99.64383
      ],
      [
        19.27039,
        -99.64152
      ],
      [
        19.26872,
        -99.63957
      ],
      [
        19.26775,
        -99.63846
      ],
      [
        19.26642,
        -99.63698
      ],
      [
        19.26528,
        -99.6354
      ],
      [
        19.26291,
        -99.63193
      ],
      [
        19.26179,
        -99.63035
      ],
      [
        19.25983,
        -99.62745
      ],
      [
        19.25841,
        -99.62535
      ],
      [
        19.25664,
        -99.62274
      ],
      [
        19.25556,
        -99.62112
      ],
      [
        19.25298,
        -99.61733
      ],
      [
        19.2511,
        -99.61455
      ],
      [
        19.24904,
        -99.61178
      ],
      [
        19.24781,
        -99.61068
      ],
      [
        19.24931,
        -99.60939
      ],
      [
        19.25036,
        -99.60777
      ],
      [
        19.25094,
        -99.60667
      ],
      [
        19.25121,
        -99.6054
      ],
      [
        19.25092,
        -99.60486
      ],
      [
        19.25007,
        -99.60303
      ],
      [
        19.25363,
        -99.60134
      ],
      [
        19.25621,
        -99.5969
      ]
    ],
    "vueltaPts": [
      [
        19.25621,
        -99.5969
      ],
      [
        19.25637,
        -99.5983
      ],
      [
        19.25278,
        -99.60141
      ],
      [
        19.25269,
        -99.60364
      ],
      [
        19.25261,
        -99.60586
      ],
      [
        19.25248,
        -99.60919
      ],
      [
        19.2524,
        -99.61143
      ],
      [
        19.2523,
        -99.6129
      ],
      [
        19.25218,
        -99.61464
      ],
      [
        19.25219,
        -99.61562
      ],
      [
        19.25443,
        -99.6189
      ],
      [
        19.25619,
        -99.62153
      ],
      [
        19.25817,
        -99.62445
      ],
      [
        19.26038,
        -99.62774
      ],
      [
        19.26269,
        -99.63119
      ],
      [
        19.26449,
        -99.63393
      ],
      [
        19.26595,
        -99.63607
      ],
      [
        19.26704,
        -99.63738
      ],
      [
        19.26797,
        -99.63844
      ],
      [
        19.26947,
        -99.64019
      ],
      [
        19.2707,
        -99.64163
      ],
      [
        19.27107,
        -99.64165
      ],
      [
        19.27541,
        -99.64157
      ],
      [
        19.27688,
        -99.64162
      ],
      [
        19.27666,
        -99.6418
      ],
      [
        19.27685,
        -99.64214
      ],
      [
        19.2768,
        -99.64401
      ],
      [
        19.27842,
        -99.64392
      ],
      [
        19.27904,
        -99.64354
      ],
      [
        19.28117,
        -99.6419
      ],
      [
        19.28135,
        -99.64204
      ],
      [
        19.27997,
        -99.64321
      ],
      [
        19.27919,
        -99.64543
      ],
      [
        19.27913,
        -99.64845
      ],
      [
        19.27906,
        -99.65129
      ],
      [
        19.27903,
        -99.65259
      ],
      [
        19.27895,
        -99.65614
      ],
      [
        19.27894,
        -99.65861
      ],
      [
        19.27905,
        -99.65885
      ],
      [
        19.28015,
        -99.65941
      ],
      [
        19.28102,
        -99.65847
      ],
      [
        19.2808,
        -99.65848
      ],
      [
        19.2791,
        -99.65883
      ],
      [
        19.2791,
        -99.6596
      ],
      [
        19.27942,
        -99.66116
      ],
      [
        19.27987,
        -99.66411
      ],
      [
        19.28002,
        -99.66648
      ],
      [
        19.28019,
        -99.66877
      ],
      [
        19.28028,
        -99.67022
      ],
      [
        19.28006,
        -99.67074
      ],
      [
        19.28227,
        -99.67282
      ],
      [
        19.28486,
        -99.67445
      ],
      [
        19.2848,
        -99.67481
      ],
      [
        19.28348,
        -99.67563
      ],
      [
        19.28326,
        -99.67645
      ],
      [
        19.28382,
        -99.67637
      ]
    ]
  },
  {
    "id": "route-mic-p4",
    "code": "MIC-P4",
    "shortName": "Microbús Toreo – San Bartolo – Suburbano",
    "originName": "CETRAM Cuatro Caminos",
    "destinationName": "Suburbano Tlalnepantla",
    "colorHex": "#16A34A",
    "regionCode": "ZMVM_NORPONIENTE",
    "fareMxn": 12,
    "frequencyPeakMin": 4,
    "operatingHours": "04:45 - 23:30",
    "lengthKm": 16.4,
    "kind": "MICROBUS",
    "vehicleId": "veh-mic-608",
    "economicNumber": "MIC-608",
    "licensePlate": "591-HX-09",
    "isAccessible": false,
    "stops": [
      {
        "stopId": "stop-mic-p4-0-1",
        "name": "CETRAM Cuatro Caminos (Toreo)",
        "latitude": 19.45937,
        "longitude": -99.21522,
        "isTransferHub": true
      },
      {
        "stopId": "stop-mic-p4-0-2",
        "name": "San Bartolo Naucalpan Centro",
        "latitude": 19.4755,
        "longitude": -99.23461,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mic-p4-0-3",
        "name": "Vía Gustavo Baz / Echegaray",
        "latitude": 19.49685,
        "longitude": -99.22416,
        "isTransferHub": false
      },
      {
        "stopId": "stop-mic-p4-0-4",
        "name": "Tren Suburbano Tlalnepantla",
        "latitude": 19.54009,
        "longitude": -99.19499,
        "isTransferHub": true
      }
    ],
    "idaPts": [
      [
        19.45937,
        -99.21522
      ],
      [
        19.46059,
        -99.21468
      ],
      [
        19.46159,
        -99.21444
      ],
      [
        19.46213,
        -99.21515
      ],
      [
        19.4636,
        -99.21532
      ],
      [
        19.46624,
        -99.2188
      ],
      [
        19.46597,
        -99.22232
      ],
      [
        19.46602,
        -99.22394
      ],
      [
        19.46639,
        -99.22472
      ],
      [
        19.46865,
        -99.22596
      ],
      [
        19.47167,
        -99.22752
      ],
      [
        19.47563,
        -99.22961
      ],
      [
        19.47737,
        -99.23051
      ],
      [
        19.47989,
        -99.23182
      ],
      [
        19.48102,
        -99.23227
      ],
      [
        19.48091,
        -99.23175
      ],
      [
        19.47981,
        -99.23231
      ],
      [
        19.47751,
        -99.23379
      ],
      [
        19.4755,
        -99.23461
      ],
      [
        19.4735,
        -99.23437
      ],
      [
        19.47646,
        -99.23279
      ],
      [
        19.47832,
        -99.23205
      ],
      [
        19.47932,
        -99.2313
      ],
      [
        19.48229,
        -99.23075
      ],
      [
        19.4856,
        -99.2297
      ],
      [
        19.49078,
        -99.22796
      ],
      [
        19.49269,
        -99.22728
      ],
      [
        19.49458,
        -99.22687
      ],
      [
        19.49583,
        -99.22658
      ],
      [
        19.49738,
        -99.22496
      ],
      [
        19.49511,
        -99.22155
      ],
      [
        19.49361,
        -99.21933
      ],
      [
        19.49267,
        -99.21582
      ],
      [
        19.49281,
        -99.21583
      ],
      [
        19.49375,
        -99.21939
      ],
      [
        19.49707,
        -99.22431
      ],
      [
        19.49943,
        -99.22499
      ],
      [
        19.50221,
        -99.22224
      ],
      [
        19.50487,
        -99.22189
      ],
      [
        19.50733,
        -99.22058
      ],
      [
        19.50915,
        -99.21937
      ],
      [
        19.51552,
        -99.21525
      ],
      [
        19.51842,
        -99.21333
      ],
      [
        19.52277,
        -99.21053
      ],
      [
        19.52609,
        -99.20844
      ],
      [
        19.52722,
        -99.20738
      ],
      [
        19.52839,
        -99.20511
      ],
      [
        19.5287,
        -99.20441
      ],
      [
        19.5295,
        -99.20373
      ],
      [
        19.53197,
        -99.19986
      ],
      [
        19.53372,
        -99.19624
      ],
      [
        19.53451,
        -99.1947
      ],
      [
        19.536,
        -99.19448
      ],
      [
        19.53759,
        -99.19427
      ],
      [
        19.53899,
        -99.19477
      ],
      [
        19.54009,
        -99.19499
      ]
    ],
    "vueltaPts": [
      [
        19.54009,
        -99.19499
      ],
      [
        19.54077,
        -99.19641
      ],
      [
        19.53843,
        -99.19658
      ],
      [
        19.53598,
        -99.19678
      ],
      [
        19.53382,
        -99.19616
      ],
      [
        19.53301,
        -99.19741
      ],
      [
        19.53137,
        -99.20094
      ],
      [
        19.52917,
        -99.20454
      ],
      [
        19.52925,
        -99.20514
      ],
      [
        19.52892,
        -99.2054
      ],
      [
        19.5273,
        -99.20743
      ],
      [
        19.5271,
        -99.20782
      ],
      [
        19.52578,
        -99.20875
      ],
      [
        19.52406,
        -99.20987
      ],
      [
        19.52087,
        -99.21199
      ],
      [
        19.51614,
        -99.21504
      ],
      [
        19.51131,
        -99.21818
      ],
      [
        19.50869,
        -99.21988
      ],
      [
        19.50776,
        -99.22052
      ],
      [
        19.50563,
        -99.22182
      ],
      [
        19.50318,
        -99.22218
      ],
      [
        19.50156,
        -99.22294
      ],
      [
        19.4998,
        -99.22485
      ],
      [
        19.49855,
        -99.22597
      ],
      [
        19.49738,
        -99.22496
      ],
      [
        19.49507,
        -99.22413
      ],
      [
        19.48983,
        -99.22487
      ],
      [
        19.49051,
        -99.22715
      ],
      [
        19.48917,
        -99.22851
      ],
      [
        19.48568,
        -99.22979
      ],
      [
        19.48367,
        -99.23051
      ],
      [
        19.48219,
        -99.23102
      ],
      [
        19.47981,
        -99.23231
      ],
      [
        19.47815,
        -99.23342
      ],
      [
        19.47628,
        -99.234
      ],
      [
        19.47406,
        -99.23544
      ],
      [
        19.47351,
        -99.2344
      ],
      [
        19.47371,
        -99.23367
      ],
      [
        19.47448,
        -99.23251
      ],
      [
        19.47618,
        -99.23044
      ],
      [
        19.47302,
        -99.22868
      ],
      [
        19.4722,
        -99.22825
      ],
      [
        19.46944,
        -99.22679
      ],
      [
        19.46685,
        -99.22544
      ],
      [
        19.46456,
        -99.22424
      ],
      [
        19.46275,
        -99.2233
      ],
      [
        19.45799,
        -99.22101
      ],
      [
        19.4571,
        -99.22064
      ],
      [
        19.45685,
        -99.22045
      ],
      [
        19.4569,
        -99.21966
      ],
      [
        19.4571,
        -99.21882
      ],
      [
        19.45681,
        -99.21759
      ],
      [
        19.45685,
        -99.21675
      ],
      [
        19.45774,
        -99.21582
      ],
      [
        19.45873,
        -99.21554
      ],
      [
        19.45937,
        -99.21522
      ]
    ]
  }
];
