import maplibregl, { type CustomLayerInterface, type CustomRenderMethodInput } from 'maplibre-gl';
import * as THREE from 'three';
import { interpolateBearingDeg } from '@eden/geo-engine';
import { FleetKinematicSimulator, type KinematicUnitPose } from './kinematics60fps.ts';
import { buildVolumetricVehicleRig, type VolumetricVehicleRig } from './models3d.ts';

/**
 * Factor de escala suave dependiente del zoom para que a nivel de calle (zoom 15.8 - 17.5)
 * cada vehículo tenga proporción física exacta respecto a la avenida, y a escala regional
 * (zoom 9.5 - 14) conserve presencia 3D legible y seleccionable estilo DiDi / Apple Maps.
 */
export function computeSmartZoomScale(zoom: number): number {
  if (zoom >= 17.0) return 1.85;
  if (zoom >= 15.0) {
    // 15.0 -> 3.6x, 17.0 -> 1.85x
    const t = (zoom - 15.0) / 2.0;
    return 3.6 - t * 1.75;
  }
  if (zoom >= 13.0) {
    // 13.0 -> 7.8x, 15.0 -> 3.6x
    const t = (zoom - 13.0) / 2.0;
    return 7.8 - t * 4.2;
  }
  if (zoom >= 11.0) {
    // 11.0 -> 18.0x, 13.0 -> 7.8x
    const t = (zoom - 11.0) / 2.0;
    return 18.0 - t * 10.2;
  }
  const clampedLow = Math.max(8.5, zoom);
  const t = (11.0 - clampedLow) / 2.5;
  return 18.0 + t * 26.0;
}

export interface EdenFleet3dLayerController {
  layer: CustomLayerInterface;
  simulator: FleetKinematicSimulator;
  setFollowedVehicleId: (vehicleId: string | null) => void;
  pickVehicleAtScreenPoint: (
    point: { x: number; y: number },
    maxRadiusPx?: number,
  ) => KinematicUnitPose | null;
  getRenderedFrameCount: () => number;
}

export function createEdenFleet3dCustomLayer(
  layerId: string,
  simulator?: FleetKinematicSimulator,
): EdenFleet3dLayerController {
  const sim = simulator ?? new FleetKinematicSimulator();
  const rigsByVehicleId = new Map<string, { rig: VolumetricVehicleRig; appliedColorHex: string }>();
  let latestPoses: KinematicUnitPose[] = [];
  let followedVehicleId: string | null = null;
  let lastCameraStepMs = 0;
  let mapInstance: maplibregl.Map | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  let renderedFrames = 0;

  const camera = new THREE.Camera();
  const scene = new THREE.Scene();

  // Iluminación estudio hemisférica + sol direccional con brillo especular en parabrisas
  const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x334155, 1.25);
  hemiLight.position.set(0, 0, 1);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
  sunLight.position.set(0.45, -0.65, 1.25).normalize();
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.55);
  rimLight.position.set(-0.6, 0.55, 0.8).normalize();
  scene.add(rimLight);

  const projMatrix = new THREE.Matrix4();
  const unitTransform = new THREE.Matrix4();
  const scaleVec = new THREE.Vector3();
  const rotZMatrix = new THREE.Matrix4();

  const layer: CustomLayerInterface = {
    id: layerId,
    type: 'custom',
    renderingMode: '3d',

    onAdd(map: maplibregl.Map, gl: WebGLRenderingContext | WebGL2RenderingContext) {
      mapInstance = map;
      renderer = new THREE.WebGLRenderer({
        canvas: map.getCanvas(),
        context: gl as WebGLRenderingContext,
        antialias: true,
      });
      renderer.autoClear = false;
    },

    onRemove() {
      for (const entry of rigsByVehicleId.values()) {
        scene.remove(entry.rig.root);
      }
      rigsByVehicleId.clear();
      renderer?.dispose();
      renderer = null;
      mapInstance = null;
    },

    render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput | number[]) {
      if (!renderer || !mapInstance) return;

      const nowMs = performance.now();
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      latestPoses = sim.stepFrame(nowMs, reducedMotion);
      renderedFrames += 1;

      const activeIds = new Set<string>();
      const zoom = mapInstance.getZoom();
      const visualScaleFactor = computeSmartZoomScale(zoom);

      for (const pose of latestPoses) {
        activeIds.add(pose.vehicleId);
        let entry = rigsByVehicleId.get(pose.vehicleId);

        if (!entry || entry.rig.kind !== pose.kind) {
          if (entry) {
            scene.remove(entry.rig.root);
          }
          const rig = buildVolumetricVehicleRig(pose.kind, pose.routeColorHex);
          rig.root.matrixAutoUpdate = false;
          scene.add(rig.root);
          entry = { rig, appliedColorHex: pose.routeColorHex };
          rigsByVehicleId.set(pose.vehicleId, entry);
        }

        if (entry.appliedColorHex !== pose.routeColorHex) {
          const nextColor = new THREE.Color(`#${pose.routeColorHex.replace('#', '')}`);
          for (const mesh of entry.rig.routeAccentMeshes) {
            const mat = mesh.material as THREE.MeshStandardMaterial;
            mat.color.copy(nextColor);
            if (mat.emissive && mat.emissiveIntensity > 0) {
              mat.emissive.copy(nextColor);
            }
          }
          entry.appliedColorHex = pose.routeColorHex;
        }

        // Halo de selección / fuera de ruta
        const haloMat = entry.rig.selectionHalo.material as THREE.MeshBasicMaterial;
        if (pose.isOffRoute) {
          haloMat.color.setHex(0xef4444);
          haloMat.opacity = 0.65;
        } else if (pose.isSelected || pose.isFollowed) {
          haloMat.color.setHex(0x14b89a);
          haloMat.opacity = 0.72;
        } else {
          haloMat.opacity = 0;
        }

        // Articulación en curvas del remolque trasero del Mexibús
        if (entry.rig.rearTrailerPivot) {
          entry.rig.rearTrailerPivot.rotation.z = -pose.trailerDeltaRad;
        }

        // Proyección exacta a coordenadas Mercator 3D de MapLibre
        const merc = maplibregl.MercatorCoordinate.fromLngLat(
          [pose.longitude, pose.latitude],
          0,
        );
        const meterUnit = merc.meterInMercatorCoordinateUnits() * visualScaleFactor;

        // En espacio Mercator de MapLibre: +X = Este, +Y = Sur, +Z = Arriba.
        // Nuestro modelo tiene el frente en +Y local; invertimos Y Mercator (-meterUnit) para que +Y local sea Norte,
        // y rotamos en Z por -headingRad (sentido horario geográfico Norte -> Este).
        const headingRad = (pose.headingDeg * Math.PI) / 180;
        unitTransform.makeTranslation(merc.x, merc.y, merc.z);
        scaleVec.set(meterUnit, -meterUnit, meterUnit);
        unitTransform.scale(scaleVec);
        rotZMatrix.makeRotationZ(-headingRad);
        unitTransform.multiply(rotZMatrix);

        entry.rig.root.matrix.copy(unitTransform);
        entry.rig.root.matrixWorldNeedsUpdate = true;
        entry.rig.root.visible = !pose.isOfflineDark || zoom >= 11;
      }

      for (const [vehId, entry] of rigsByVehicleId.entries()) {
        if (!activeIds.has(vehId)) {
          scene.remove(entry.rig.root);
          rigsByVehicleId.delete(vehId);
        }
      }

      const rawMatrix = Array.isArray(args)
        ? args
        : (args.defaultProjectionData?.mainMatrix ?? (args as unknown as { modelViewProjectionMatrix: number[] }).modelViewProjectionMatrix);

      if (rawMatrix) {
        camera.projectionMatrix = projMatrix.fromArray(Array.from(rawMatrix));
      }

      renderer.resetState();
      renderer.render(scene, camera);

      // Seguimiento suave de cámara a 60 FPS sin reiniciar transiciones easeTo
      if (followedVehicleId && !reducedMotion) {
        const target = sim.getPoseById(followedVehicleId);
        if (target) {
          const dtCam =
            lastCameraStepMs > 0
              ? Math.min(0.05, Math.max(0.001, (nowMs - lastCameraStepMs) / 1000))
              : 1 / 60;
          lastCameraStepMs = nowMs;
          const alpha = 1 - Math.exp(-5.8 * dtCam);
          const currCenter = mapInstance.getCenter();
          const nextLng = currCenter.lng + (target.longitude - currCenter.lng) * alpha;
          const nextLat = currCenter.lat + (target.latitude - currCenter.lat) * alpha;
          const nextBearing = interpolateBearingDeg(
            mapInstance.getBearing(),
            target.headingDeg,
            alpha * 0.65,
          );
          mapInstance.jumpTo({
            center: [nextLng, nextLat],
            bearing: nextBearing,
          });
        }
      } else {
        lastCameraStepMs = nowMs;
      }

      // Repintar a 60 Hz únicamente mientras haya unidades vivas animándose y pestaña visible
      const isDocHidden = typeof document !== 'undefined' && document.hidden;
      if (latestPoses.length > 0 && !isDocHidden && !reducedMotion) {
        mapInstance.triggerRepaint();
      }
    },
  };

  return {
    layer,
    simulator: sim,
    setFollowedVehicleId(vehicleId: string | null) {
      followedVehicleId = vehicleId;
      if (mapInstance && vehicleId) {
        mapInstance.triggerRepaint();
      }
    },
    pickVehicleAtScreenPoint(point: { x: number; y: number }, maxRadiusPx = 32) {
      if (!mapInstance || latestPoses.length === 0) return null;
      let best: KinematicUnitPose | null = null;
      let bestDistSq = maxRadiusPx * maxRadiusPx;

      for (const pose of latestPoses) {
        const projected = mapInstance.project([pose.longitude, pose.latitude]);
        const dx = projected.x - point.x;
        const dy = projected.y - point.y;
        const dSq = dx * dx + dy * dy;
        if (dSq <= bestDistSq) {
          bestDistSq = dSq;
          best = pose;
        }
      }
      return best;
    },
    getRenderedFrameCount() {
      return renderedFrames;
    },
  };
}

/**
 * Activa extrusión 3D sutil y translúcida de edificios a partir de zoom >= 14.8
 * cuando el estilo vectorial activo incluye geometría 'building'.
 */
export function enableSubtle3dBuildings(
  map: maplibregl.Map,
  isDarkTheme: boolean,
  beforeLayerId?: string,
): void {
  const layerId = 'eden-3d-buildings-extrusion';
  const fillColor = isDarkTheme ? '#1e293b' : '#cbd5e1';

  if (map.getLayer(layerId)) {
    map.setPaintProperty(layerId, 'fill-extrusion-color', fillColor);
    return;
  }

  const style = map.getStyle();
  if (!style?.sources || !style?.layers) return;

  // Buscar la fuente vectorial que ya utiliza una capa de edificios en el estilo base
  const existingBuildingLayer = style.layers.find(
    (l) =>
      'source' in l &&
      'source-layer' in l &&
      typeof l['source-layer'] === 'string' &&
      l['source-layer'].includes('building'),
  ) as { source?: string; 'source-layer'?: string } | undefined;

  if (!existingBuildingLayer?.source || !existingBuildingLayer['source-layer']) {
    return;
  }

  try {
    map.addLayer(
      {
        id: layerId,
        type: 'fill-extrusion',
        source: existingBuildingLayer.source,
        'source-layer': existingBuildingLayer['source-layer'],
        minzoom: 14.6,
        paint: {
          'fill-extrusion-color': fillColor,
          'fill-extrusion-height': [
            'coalesce',
            ['get', 'render_height'],
            ['get', 'height'],
            11,
          ],
          'fill-extrusion-base': [
            'coalesce',
            ['get', 'render_min_height'],
            ['get', 'min_height'],
            0,
          ],
          'fill-extrusion-opacity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            14.6,
            0,
            15.4,
            isDarkTheme ? 0.52 : 0.44,
          ],
        },
      },
      beforeLayerId && map.getLayer(beforeLayerId) ? beforeLayerId : undefined,
    );
  } catch {
    // Algunos estilos raster fallback no exponen atributos de altura de extrusión
  }
}

/**
 * Realza el contraste luminoso de las arterias viales del mapa base para que,
 * al pasar por debajo de las tarjetas e inputs de vidrio óptico translúcido,
 * las luces de calles y autopistas se refracten con nitidez a través del desenfoque.
 */
export function enhanceLuminousMapUnderGlass(
  map: maplibregl.Map,
  isDarkTheme: boolean,
): void {
  const style = map.getStyle();
  if (!style?.layers) return;

  for (const layer of style.layers) {
    if (layer.type === 'background') {
      try {
        map.setPaintProperty(
          layer.id,
          'background-color',
          isDarkTheme ? '#0B1524' : '#EDF3F8',
        );
      } catch {
        // ignore style dialect differences
      }
      continue;
    }

    if (layer.type === 'fill') {
      const fid = layer.id.toLowerCase();
      try {
        if (fid.includes('water')) {
          map.setPaintProperty(
            layer.id,
            'fill-color',
            isDarkTheme ? '#081C28' : '#D5E6F2',
          );
        } else if (fid.includes('park') || fid.includes('green') || fid.includes('wood')) {
          map.setPaintProperty(
            layer.id,
            'fill-color',
            isDarkTheme ? '#0E222C' : '#DCEEE6',
          );
        }
      } catch {
        // ignore non-overridable fill expressions
      }
      continue;
    }

    if (layer.type !== 'line') continue;
    const id = layer.id.toLowerCase();
    const isMotorwayOrTrunk =
      id.includes('motorway') || id.includes('trunk') || id.includes('highway');
    const isPrimaryOrMajor =
      id.includes('primary') || id.includes('secondary') || id.includes('major');
    const isMinorStreet =
      id.includes('street') ||
      id.includes('minor') ||
      id.includes('tertiary') ||
      id.includes('road') ||
      id.includes('transportation');

    if (!isMotorwayOrTrunk && !isPrimaryOrMajor && !isMinorStreet) continue;
    if (id.includes('casing') || id.includes('outline')) continue;

    try {
      if (isDarkTheme) {
        if (isMotorwayOrTrunk) {
          map.setPaintProperty(layer.id, 'line-color', 'rgba(166, 198, 234, 0.32)');
        } else if (isPrimaryOrMajor) {
          map.setPaintProperty(layer.id, 'line-color', 'rgba(132, 166, 206, 0.24)');
        } else {
          map.setPaintProperty(layer.id, 'line-color', 'rgba(98, 130, 168, 0.16)');
        }
      } else {
        if (isMotorwayOrTrunk) {
          map.setPaintProperty(layer.id, 'line-color', 'rgba(112, 138, 168, 0.34)');
        } else if (isPrimaryOrMajor) {
          map.setPaintProperty(layer.id, 'line-color', 'rgba(138, 162, 190, 0.24)');
        } else {
          map.setPaintProperty(layer.id, 'line-color', 'rgba(164, 184, 206, 0.18)');
        }
      }
    } catch {
      // Algunas capas usan expresiones data-driven no sobrescribibles; continuar limpiamente
    }
  }
}

/**
 * Añade un halo atmosférico suave bajo los corredores viales OSRM para refractar color vivo
 * a través de paneles y cuadros de texto de vidrio esmerilado.
 */
export function ensureLuminousRouteGlowLayer(
  map: maplibregl.Map,
  glowLayerId: string,
  routeSourceId: string,
  beforeLayerId?: string,
): void {
  if (map.getLayer(glowLayerId)) return;
  map.addLayer(
    {
      id: glowLayerId,
      type: 'line',
      source: routeSourceId,
      filter: ['!=', ['get', 'isAerial'], true],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['case', ['boolean', ['get', 'selected'], false], 18, 10.5],
        'line-blur': ['case', ['boolean', ['get', 'selected'], false], 9, 5.5],
        'line-opacity': ['case', ['boolean', ['get', 'dimmed'], false], 0.14, 0.46],
      },
    },
    beforeLayerId && map.getLayer(beforeLayerId) ? beforeLayerId : undefined,
  );
}

/**
 * Renderiza el Teleférico Mexicable (isAerial === true) como línea aérea explícita de cable de acero
 * con pilonas y etiqueta "Vía Aérea Mexicable", diferenciándolo de las rutas viales terrestres.
 */
export function ensureAerialMexicableLayers(
  map: maplibregl.Map,
  prefix: string,
  routeSourceId: string,
  isDarkTheme: boolean,
): void {
  const cableShadowId = `${prefix}-aerial-shadow`;
  const cableSteelId = `${prefix}-aerial-cable`;
  const cableLabelId = `${prefix}-aerial-label`;

  if (!map.getLayer(cableShadowId)) {
    map.addLayer({
      id: cableShadowId,
      type: 'line',
      source: routeSourceId,
      filter: ['==', ['get', 'isAerial'], true],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': isDarkTheme ? 'rgba(15, 23, 42, 0.75)' : 'rgba(15, 23, 42, 0.18)',
        'line-width': ['case', ['boolean', ['get', 'selected'], false], 11, 6.5],
        'line-offset': 3,
        'line-blur': 3,
      },
    });
  }

  if (!map.getLayer(cableSteelId)) {
    map.addLayer({
      id: cableSteelId,
      type: 'line',
      source: routeSourceId,
      filter: ['==', ['get', 'isAerial'], true],
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['case', ['boolean', ['get', 'selected'], false], 5.2, 3.2],
        'line-dasharray': [2.2, 1.1],
        'line-opacity': ['case', ['boolean', ['get', 'dimmed'], false], 0.3, 0.96],
      },
    });
  }

  if (!map.getLayer(cableLabelId)) {
    const glyphsAvailable = Boolean(map.getStyle()?.glyphs);
    if (glyphsAvailable) {
      map.addLayer({
        id: cableLabelId,
        type: 'symbol',
        source: routeSourceId,
        filter: ['==', ['get', 'isAerial'], true],
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 260,
          'text-field': ['concat', 'Vía Aérea Mexicable · ', ['get', 'code']],
          'text-size': 11,
          'text-offset': [0, -0.85],
        },
        paint: {
          'text-color': isDarkTheme ? '#e2e8f0' : '#0f172a',
          'text-halo-color': isDarkTheme ? '#090d12' : '#ffffff',
          'text-halo-width': 1.6,
        },
      });
    }
  }
}
