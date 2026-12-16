import * as THREE from 'three';
import type { EdomexFleetVisualKind } from '@eden/contracts';

export interface VolumetricVehicleRig {
  root: THREE.Group;
  kind: EdomexFleetVisualKind;
  lengthMeters: number;
  rearTrailerPivot: THREE.Group | null;
  selectionHalo: THREE.Mesh;
  routeAccentMeshes: THREE.Mesh[];
}

export interface VehicleDimensionsSpec {
  lengthM: number;
  widthM: number;
  heightM: number;
}

export const FLEET_3D_DIMENSIONS: Record<EdomexFleetVisualKind, VehicleDimensionsSpec> = {
  COMBI: { lengthM: 5.1, widthM: 1.94, heightM: 2.05 },
  MICROBUS: { lengthM: 7.6, widthM: 2.32, heightM: 2.72 },
  CAMION: { lengthM: 11.5, widthM: 2.55, heightM: 3.12 },
  MEXIBUS: { lengthM: 18.0, widthM: 2.6, heightM: 3.25 },
  TROLEBUS: { lengthM: 12.5, widthM: 2.55, heightM: 3.18 },
};

const SHARED_MATERIALS = {
  darkGlass: new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.14,
    metalness: 0.78,
    side: THREE.DoubleSide,
  }),
  tireRubber: new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.85,
    metalness: 0.1,
    side: THREE.DoubleSide,
  }),
  alloyRim: new THREE.MeshStandardMaterial({
    color: 0xd4d8e2,
    roughness: 0.3,
    metalness: 0.72,
    side: THREE.DoubleSide,
  }),
  pearlWhite: new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.24,
    metalness: 0.1,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.18,
    side: THREE.DoubleSide,
  }),
  microbusMint: new THREE.MeshStandardMaterial({
    color: 0x10b981,
    roughness: 0.3,
    metalness: 0.14,
    emissive: 0x059669,
    emissiveIntensity: 0.22,
    side: THREE.DoubleSide,
  }),
  mexibusCrimson: new THREE.MeshStandardMaterial({
    color: 0xef233c,
    roughness: 0.26,
    metalness: 0.18,
    emissive: 0xd90429,
    emissiveIntensity: 0.24,
    side: THREE.DoubleSide,
  }),
  trolebusAzure: new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    roughness: 0.26,
    metalness: 0.18,
    emissive: 0x0369a1,
    emissiveIntensity: 0.22,
    side: THREE.DoubleSide,
  }),
  combiAmberStripe: new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.3,
    metalness: 0.16,
    emissive: 0xd97706,
    emissiveIntensity: 0.2,
    side: THREE.DoubleSide,
  }),
  bellowsGray: new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.75,
    metalness: 0.15,
    side: THREE.DoubleSide,
  }),
  roofUnit: new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.4,
    metalness: 0.22,
    emissive: 0xcbd5e1,
    emissiveIntensity: 0.15,
    side: THREE.DoubleSide,
  }),
  headlightWarm: new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfde68a,
    emissiveIntensity: 0.95,
    roughness: 0.2,
    side: THREE.DoubleSide,
  }),
  taillightRed: new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    side: THREE.DoubleSide,
  }),
  poleCarbon: new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.38,
    metalness: 0.65,
    side: THREE.DoubleSide,
  }),
  contactShadow: new THREE.MeshBasicMaterial({
    color: 0x020617,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
};

function createWheelAssembly(radius: number, width: number): THREE.Group {
  const wheelGroup = new THREE.Group();
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 14);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, SHARED_MATERIALS.tireRubber);
  wheelGroup.add(tire);

  const rimGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.03, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, SHARED_MATERIALS.alloyRim);
  wheelGroup.add(rim);
  return wheelGroup;
}

function addFourWheels(
  parent: THREE.Group,
  halfTrackX: number,
  frontY: number,
  rearY: number,
  radius: number,
): void {
  const positions: Array<[number, number]> = [
    [-halfTrackX, frontY],
    [halfTrackX, frontY],
    [-halfTrackX, rearY],
    [halfTrackX, rearY],
  ];
  for (const [wx, wy] of positions) {
    const w = createWheelAssembly(radius, 0.28);
    w.position.set(wx, wy, radius);
    parent.add(w);
  }
}

function addLightsFrontAndRear(
  parent: THREE.Group,
  widthM: number,
  frontY: number,
  rearY: number,
  lightZ: number,
): void {
  const lampGeo = new THREE.BoxGeometry(0.32, 0.12, 0.18);
  const offsetX = widthM * 0.34;
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(lampGeo, SHARED_MATERIALS.headlightWarm);
    hl.position.set(side * offsetX, frontY, lightZ);
    parent.add(hl);

    const tl = new THREE.Mesh(lampGeo, SHARED_MATERIALS.taillightRed);
    tl.position.set(side * offsetX, rearY, lightZ);
    parent.add(tl);
  }
}

/**
 * Construye un rig 3D volumétrico orientado con el frente hacia +Y (Norte en coordenadas locales XY,
 * altura hacia +Z), listo para rotar por rumbo geográfico y escalarse en unidades Mercator.
 */
export function buildVolumetricVehicleRig(
  kind: EdomexFleetVisualKind,
  initialRouteHex = '14B89A',
): VolumetricVehicleRig {
  const spec = FLEET_3D_DIMENSIONS[kind];
  const root = new THREE.Group();
  root.name = `eden-3d-${kind.toLowerCase()}`;

  const accentColor = new THREE.Color(`#${initialRouteHex.replace('#', '')}`);
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.22,
    roughness: 0.26,
    metalness: 0.18,
    side: THREE.DoubleSide,
  });
  const routeAccentMeshes: THREE.Mesh[] = [];

  // Sombra suave de contacto sobre el asfalto
  const shadowGeo = new THREE.CircleGeometry(1, 24);
  const shadow = new THREE.Mesh(shadowGeo, SHARED_MATERIALS.contactShadow);
  shadow.scale.set(spec.widthM * 0.68, spec.lengthM * 0.56, 1);
  shadow.position.set(0, 0, 0.03);
  root.add(shadow);

  // Halo anular de unidad seleccionada / en seguimiento
  const haloGeo = new THREE.RingGeometry(spec.widthM * 0.78, spec.widthM * 1.05, 28);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x14b89a,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const selectionHalo = new THREE.Mesh(haloGeo, haloMat);
  selectionHalo.scale.set(1, spec.lengthM / (spec.widthM * 1.5), 1);
  selectionHalo.position.set(0, 0, 0.05);
  root.add(selectionHalo);

  let rearTrailerPivot: THREE.Group | null = null;

  if (kind === 'COMBI') {
    // COMBI EDOMEX (Van Urvan / Hiace ~5.1m): blanca perlada + nariz inclinada + franja lateral/diagonal Edomex
    const wheelR = 0.36;
    addFourWheels(root, spec.widthM * 0.46, 1.52, -1.52, wheelR);

    const lowerBody = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM, spec.lengthM * 0.88, 1.02),
      SHARED_MATERIALS.pearlWhite,
    );
    lowerBody.position.set(0, -0.1, wheelR + 0.46);
    root.add(lowerBody);

    // Nariz frontal corta inclinada
    const nose = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 0.96, 0.75, 0.86),
      SHARED_MATERIALS.pearlWhite,
    );
    nose.position.set(0, spec.lengthM * 0.4, wheelR + 0.38);
    root.add(nose);

    // Cabina superior y tira de ventanillas polarizadas
    const cabinGlass = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 0.94, spec.lengthM * 0.82, 0.62),
      SHARED_MATERIALS.darkGlass,
    );
    cabinGlass.position.set(0, -0.05, wheelR + 1.18);
    root.add(cabinGlass);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 0.9, spec.lengthM * 0.8, 0.16),
      SHARED_MATERIALS.pearlWhite,
    );
    roof.position.set(0, -0.06, wheelR + 1.54);
    root.add(roof);

    // Franja cromática lateral típica de combi concesionada Edomex
    const stripeBand = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 1.02, spec.lengthM * 0.86, 0.24),
      accentMat,
    );
    stripeBand.position.set(0, -0.08, wheelR + 0.68);
    root.add(stripeBand);
    routeAccentMeshes.push(stripeBand);

    const subStripe = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 1.025, spec.lengthM * 0.62, 0.11),
      SHARED_MATERIALS.combiAmberStripe,
    );
    subStripe.position.set(0, -0.2, wheelR + 0.52);
    root.add(subStripe);

    addLightsFrontAndRear(root, spec.widthM, spec.lengthM * 0.48, -spec.lengthM * 0.45, wheelR + 0.45);
  } else if (kind === 'MICROBUS') {
    // MICROBÚS CLÁSICO EDOMEX (~7.6m): semi-trompudo bicolor blanco superior + verde esmeralda inferior + escotilla
    const wheelR = 0.44;
    addFourWheels(root, spec.widthM * 0.46, 2.25, -2.15, wheelR);

    // Faldón inferior verde esmeralda clásico
    const lowerGreen = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM, spec.lengthM * 0.86, 1.05),
      SHARED_MATERIALS.microbusMint,
    );
    lowerGreen.position.set(0, -0.28, wheelR + 0.5);
    root.add(lowerGreen);

    // Cofre corto frontal inclinado característico del microbús
    const hood = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 0.92, 1.15, 0.95),
      SHARED_MATERIALS.microbusMint,
    );
    hood.position.set(0, spec.lengthM * 0.42, wheelR + 0.44);
    root.add(hood);

    // Cuerpo medio y ventanillas laterales rítmicas
    const upperWhite = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 0.98, spec.lengthM * 0.85, 1.05),
      SHARED_MATERIALS.pearlWhite,
    );
    upperWhite.position.set(0, -0.28, wheelR + 1.48);
    root.add(upperWhite);

    const windowBand = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 1.01, spec.lengthM * 0.78, 0.58),
      SHARED_MATERIALS.darkGlass,
    );
    windowBand.position.set(0, -0.22, wheelR + 1.42);
    root.add(windowBand);

    // Postes divisores de ventanillas + parabrisas dividido
    for (const py of [-2.1, -1.0, 0.1, 1.2]) {
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(spec.widthM * 1.02, 0.14, 0.6),
        SHARED_MATERIALS.pearlWhite,
      );
      pillar.position.set(0, py, wheelR + 1.42);
      root.add(pillar);
    }

    // Escotilla de ventilación elevada en el techo + copete de ruta
    const roofHatch = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 1.1, 0.22),
      SHARED_MATERIALS.roofUnit,
    );
    roofHatch.position.set(0, 0.2, wheelR + 2.1);
    root.add(roofHatch);

    const routeSignBox = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 0.72, 0.35, 0.28),
      accentMat,
    );
    routeSignBox.position.set(0, spec.lengthM * 0.28, wheelR + 1.98);
    root.add(routeSignBox);
    routeAccentMeshes.push(routeSignBox);

    addLightsFrontAndRear(root, spec.widthM, spec.lengthM * 0.49, -spec.lengthM * 0.46, wheelR + 0.48);
  } else if (kind === 'CAMION') {
    // CAMIÓN URBANO / CORREDOR (~11.5m): máscara frontal panorámica + letrero LED + módulo A/C en toldo
    const wheelR = 0.52;
    addFourWheels(root, spec.widthM * 0.46, 3.45, -3.35, wheelR);

    const mainHull = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM, spec.lengthM, 2.38),
      SHARED_MATERIALS.pearlWhite,
    );
    mainHull.position.set(0, 0, wheelR + 1.18);
    root.add(mainHull);

    // Franja institucional del color del corredor
    const corridorBand = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 1.015, spec.lengthM * 0.98, 0.62),
      accentMat,
    );
    corridorBand.position.set(0, 0, wheelR + 0.76);
    root.add(corridorBand);
    routeAccentMeshes.push(corridorBand);

    // Ventanales panorámicos oscuros + máscara frontal
    const panoramicGlass = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 1.01, spec.lengthM * 0.92, 0.88),
      SHARED_MATERIALS.darkGlass,
    );
    panoramicGlass.position.set(0, 0.12, wheelR + 1.56);
    root.add(panoramicGlass);

    // Letrero LED frontal luminoso con color de línea
    const ledMat = new THREE.MeshStandardMaterial({
      color: accentMat.color,
      emissive: accentMat.color,
      emissiveIntensity: 0.65,
      roughness: 0.2,
    });
    const ledDestination = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 0.76, 0.18, 0.3),
      ledMat,
    );
    ledDestination.position.set(0, spec.lengthM * 0.5 + 0.02, wheelR + 2.12);
    root.add(ledDestination);
    routeAccentMeshes.push(ledDestination);

    // Módulo volumétrico de aire acondicionado en el toldo
    const hvacPod = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 0.68, 3.2, 0.34),
      SHARED_MATERIALS.roofUnit,
    );
    hvacPod.position.set(0, -0.4, wheelR + 2.52);
    root.add(hvacPod);

    addLightsFrontAndRear(root, spec.widthM, spec.lengthM * 0.5, -spec.lengthM * 0.5, wheelR + 0.54);
  } else if (kind === 'TROLEBUS') {
    // TROLEBÚS METROPOLITANO (~12.5m): librea azul celeste/blanco + carenado baterías + doble pértiga colectora 3D
    const wheelR = 0.52;
    addFourWheels(root, spec.widthM * 0.46, 3.85, -3.75, wheelR);

    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM, spec.lengthM, 2.42),
      SHARED_MATERIALS.trolebusAzure,
    );
    hull.position.set(0, 0, wheelR + 1.2);
    root.add(hull);

    const whiteCrown = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 0.99, spec.lengthM * 0.98, 0.42),
      SHARED_MATERIALS.pearlWhite,
    );
    whiteCrown.position.set(0, 0, wheelR + 2.24);
    root.add(whiteCrown);

    const windows = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 1.015, spec.lengthM * 0.93, 0.9),
      SHARED_MATERIALS.darkGlass,
    );
    windows.position.set(0, 0.1, wheelR + 1.56);
    root.add(windows);

    // Carenado superior de baterías de tracción
    const batteryFairing = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 0.74, 4.6, 0.36),
      SHARED_MATERIALS.roofUnit,
    );
    batteryFairing.position.set(0, 1.1, wheelR + 2.56);
    root.add(batteryFairing);

    // Doble pértiga colectora 3D elevada hacia atrás desde la base central del techo
    const poleBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.9, 0.24),
      SHARED_MATERIALS.bellowsGray,
    );
    poleBase.position.set(0, -0.8, wheelR + 2.52);
    root.add(poleBase);

    const poleGeo = new THREE.CylinderGeometry(0.045, 0.06, 5.4, 8);
    for (const side of [-0.28, 0.28]) {
      const polePivot = new THREE.Group();
      polePivot.position.set(side, -0.8, wheelR + 2.6);
      const pole = new THREE.Mesh(poleGeo, SHARED_MATERIALS.poleCarbon);
      // Inclinar hacia atrás (-Y) y arriba (+Z)
      pole.rotation.x = -Math.PI / 2 + 0.36;
      pole.position.set(0, -2.5, 0.95);
      polePivot.add(pole);
      root.add(polePivot);
    }

    addLightsFrontAndRear(root, spec.widthM, spec.lengthM * 0.5, -spec.lengthM * 0.5, wheelR + 0.55);
  } else {
    // MEXIBÚS BRT ARTICULADO (~18.0m): doble cuerpo rojo carmesí/blanco + fuelle acordeón central articulado + 3 domos A/C
    const wheelR = 0.54;
    const frontLen = 9.4;
    const rearLen = 7.4;

    // 1. Cuerpo Tractor Delantero (centrado hacia adelante)
    const frontCenterY = 4.1;
    addFourWheels(root, spec.widthM * 0.46, frontCenterY + 2.6, frontCenterY - 2.6, wheelR);

    const frontBody = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM, frontLen, 2.48),
      SHARED_MATERIALS.mexibusCrimson,
    );
    frontBody.position.set(0, frontCenterY, wheelR + 1.22);
    root.add(frontBody);

    const frontRoofWhite = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 0.98, frontLen * 0.98, 0.34),
      SHARED_MATERIALS.pearlWhite,
    );
    frontRoofWhite.position.set(0, frontCenterY, wheelR + 2.34);
    root.add(frontRoofWhite);

    const frontGlass = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 1.015, frontLen * 0.92, 0.92),
      SHARED_MATERIALS.darkGlass,
    );
    frontGlass.position.set(0, frontCenterY + 0.15, wheelR + 1.58);
    root.add(frontGlass);

    for (const domeY of [frontCenterY + 2.1, frontCenterY - 1.4]) {
      const acDome = new THREE.Mesh(
        new THREE.BoxGeometry(spec.widthM * 0.64, 1.9, 0.32),
        SHARED_MATERIALS.roofUnit,
      );
      acDome.position.set(0, domeY, wheelR + 2.62);
      root.add(acDome);
    }

    // 2. Pivote de articulación en y = -0.6m con fuelle acordeón 3D + remolque trasero
    rearTrailerPivot = new THREE.Group();
    rearTrailerPivot.position.set(0, -0.6, 0);

    // Fuelle acordeón gris oscuro con anillos volumétricos
    for (let ring = 0; ring < 3; ring++) {
      const bellowsRing = new THREE.Mesh(
        new THREE.BoxGeometry(spec.widthM * 0.92, 0.34, 2.32),
        SHARED_MATERIALS.bellowsGray,
      );
      bellowsRing.position.set(0, -0.25 - ring * 0.38, wheelR + 1.2);
      rearTrailerPivot.add(bellowsRing);
    }

    const trailerOffsetY = -1.35 - rearLen * 0.5;
    const trailerBody = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM, rearLen, 2.48),
      SHARED_MATERIALS.mexibusCrimson,
    );
    trailerBody.position.set(0, trailerOffsetY, wheelR + 1.22);
    rearTrailerPivot.add(trailerBody);

    const trailerRoofWhite = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 0.98, rearLen * 0.98, 0.34),
      SHARED_MATERIALS.pearlWhite,
    );
    trailerRoofWhite.position.set(0, trailerOffsetY, wheelR + 2.34);
    rearTrailerPivot.add(trailerRoofWhite);

    const trailerGlass = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 1.015, rearLen * 0.9, 0.92),
      SHARED_MATERIALS.darkGlass,
    );
    trailerGlass.position.set(0, trailerOffsetY, wheelR + 1.58);
    rearTrailerPivot.add(trailerGlass);

    const rearAcDome = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM * 0.64, 2.1, 0.32),
      SHARED_MATERIALS.roofUnit,
    );
    rearAcDome.position.set(0, trailerOffsetY + 0.4, wheelR + 2.62);
    rearTrailerPivot.add(rearAcDome);

    for (const side of [-1, 1]) {
      const rw = createWheelAssembly(wheelR, 0.3);
      rw.position.set(side * spec.widthM * 0.46, trailerOffsetY - 1.2, wheelR);
      rearTrailerPivot.add(rw);
    }

    const rearLampGeo = new THREE.BoxGeometry(0.34, 0.14, 0.2);
    for (const side of [-1, 1]) {
      const tl = new THREE.Mesh(rearLampGeo, SHARED_MATERIALS.taillightRed);
      tl.position.set(side * spec.widthM * 0.35, trailerOffsetY - rearLen * 0.5, wheelR + 0.56);
      rearTrailerPivot.add(tl);
    }

    const frontLampGeo = new THREE.BoxGeometry(0.36, 0.14, 0.2);
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(frontLampGeo, SHARED_MATERIALS.headlightWarm);
      hl.position.set(side * spec.widthM * 0.35, frontCenterY + frontLen * 0.5, wheelR + 0.56);
      root.add(hl);
    }

    root.add(rearTrailerPivot);
  }

  return {
    root,
    kind,
    lengthMeters: spec.lengthM,
    rearTrailerPivot,
    selectionHalo,
    routeAccentMeshes,
  };
}
