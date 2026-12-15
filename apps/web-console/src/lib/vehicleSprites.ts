import type maplibregl from 'maplibre-gl';
import {
  type EdomexFleetVisualKind,
  FLEET_VISUAL_KIND_LABELS,
  resolveFleetVisualKind,
  type TransitMode,
  type VehicleType,
} from '@eden/contracts';

export type SpriteVisualId =
  | 'eden-sprite-mexibus'
  | 'eden-sprite-camion'
  | 'eden-sprite-microbus'
  | 'eden-sprite-combi'
  | 'eden-sprite-trolebus'
  | 'eden-sprite-offroute';

export function getVehicleSpriteId(
  vehicleType: VehicleType,
  mode?: TransitMode,
  isOffRoute = false,
): SpriteVisualId {
  if (isOffRoute) return 'eden-sprite-offroute';
  const kind = resolveFleetVisualKind(vehicleType, mode);
  switch (kind) {
    case 'MEXIBUS':
      return 'eden-sprite-mexibus';
    case 'MICROBUS':
      return 'eden-sprite-microbus';
    case 'COMBI':
      return 'eden-sprite-combi';
    case 'TROLEBUS':
      return 'eden-sprite-trolebus';
    case 'CAMION':
    default:
      return 'eden-sprite-camion';
  }
}

export function getVehicleKindLabel(vehicleType: VehicleType, mode?: TransitMode): string {
  const kind: EdomexFleetVisualKind = resolveFleetVisualKind(vehicleType, mode);
  return FLEET_VISUAL_KIND_LABELS[kind];
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function renderTopDownSpriteImageData(kind: SpriteVisualId): ImageData {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;

  // Configuraciones geométricas top-down apuntando al Norte (0° = arriba)
  const specs: Record<
    SpriteVisualId,
    {
      w: number;
      h: number;
      bodyColor: string;
      roofColor: string;
      stripeColor: string;
      articulated?: boolean;
      trolleyPoles?: boolean;
      isVan?: boolean;
      radius: number;
    }
  > = {
    'eden-sprite-mexibus': {
      w: 26,
      h: 78,
      bodyColor: '#DC2626',
      roofColor: '#FEF2F2',
      stripeColor: '#991B1B',
      articulated: true,
      radius: 7,
    },
    'eden-sprite-camion': {
      w: 27,
      h: 64,
      bodyColor: '#0D9488',
      roofColor: '#F1F5F9',
      stripeColor: '#14B89A',
      radius: 8,
    },
    'eden-sprite-microbus': {
      w: 25,
      h: 54,
      bodyColor: '#10B981',
      roofColor: '#FFFFFF',
      stripeColor: '#047857',
      radius: 6,
    },
    'eden-sprite-combi': {
      w: 23,
      h: 44,
      bodyColor: '#F59E0B',
      roofColor: '#FFFBEB',
      stripeColor: '#B45309',
      isVan: true,
      radius: 9,
    },
    'eden-sprite-trolebus': {
      w: 26,
      h: 66,
      bodyColor: '#0284C7',
      roofColor: '#F0F9FF',
      stripeColor: '#0369A1',
      trolleyPoles: true,
      radius: 8,
    },
    'eden-sprite-offroute': {
      w: 27,
      h: 62,
      bodyColor: '#EF4444',
      roofColor: '#FEE2E2',
      stripeColor: '#991B1B',
      radius: 8,
    },
  };

  const s = specs[kind];
  const topY = (size - s.h) / 2;
  const leftX = cx - s.w / 2;

  // 1. Sombra espacial difusa bajo el chasis (efecto flotante tipo DiDi)
  ctx.save();
  ctx.fillStyle = 'rgba(5, 10, 18, 0.36)';
  ctx.filter = 'blur(3.5px)';
  roundRectPath(ctx, leftX - 1, topY + 3, s.w + 2, s.h + 2, s.radius + 2);
  ctx.fill();
  ctx.restore();

  // 2. Haz sutil de faros delanteros hacia el norte
  const beamGrad = ctx.createLinearGradient(cx, topY - 10, cx, topY + 2);
  beamGrad.addColorStop(0, 'rgba(254, 249, 195, 0)');
  beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0.55)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(leftX + 2, topY + 2);
  ctx.lineTo(leftX - 3, topY - 9);
  ctx.lineTo(leftX + s.w + 3, topY - 9);
  ctx.lineTo(leftX + s.w - 2, topY + 2);
  ctx.closePath();
  ctx.fill();

  // 3. Espejos retrovisores laterales
  ctx.fillStyle = '#0F1720';
  roundRectPath(ctx, leftX - 3.5, topY + 9, 3.5, 5.5, 1.5);
  ctx.fill();
  roundRectPath(ctx, leftX + s.w, topY + 9, 3.5, 5.5, 1.5);
  ctx.fill();

  // 4. Carrocería principal con borde blanco de alto contraste sobre cualquier mapa
  ctx.fillStyle = '#FFFFFF';
  roundRectPath(ctx, leftX - 1.6, topY - 1.6, s.w + 3.2, s.h + 3.2, s.radius + 1.5);
  ctx.fill();

  ctx.fillStyle = s.bodyColor;
  roundRectPath(ctx, leftX, topY, s.w, s.h, s.radius);
  ctx.fill();

  // 5. Parabrisas panorámico frontal (apuntando hacia arriba = rumbo 0°)
  ctx.fillStyle = '#0F172A';
  const glassTop = topY + (s.isVan ? 5.5 : 4.5);
  const glassH = s.isVan ? 8.5 : 9.5;
  roundRectPath(ctx, leftX + 2.5, glassTop, s.w - 5, glassH, 3.5);
  ctx.fill();

  // Reflejo diagonal sutil en el cristal delantero
  ctx.fillStyle = 'rgba(226, 232, 240, 0.34)';
  ctx.beginPath();
  ctx.moveTo(leftX + 4, glassTop + 1.5);
  ctx.lineTo(leftX + s.w - 7, glassTop + 1.5);
  ctx.lineTo(leftX + s.w - 11, glassTop + glassH - 1.5);
  ctx.lineTo(leftX + 4, glassTop + glassH - 1.5);
  ctx.closePath();
  ctx.fill();

  // 6. Techo superior e identidad por modalidad (Mexibús articulado, Camión, Microbús, Combi)
  const roofTop = glassTop + glassH + 2.5;
  const roofH = s.h - (roofTop - topY) - 6.5;
  ctx.fillStyle = s.roofColor;
  roundRectPath(ctx, leftX + 2.8, roofTop, s.w - 5.6, Math.max(10, roofH), 3.5);
  ctx.fill();

  // Franja central distintiva en techo
  ctx.fillStyle = s.stripeColor;
  roundRectPath(ctx, cx - 2.2, roofTop + 2, 4.4, Math.max(6, roofH - 4), 2);
  ctx.fill();

  // Fuelle central si es Mexibús Articulado
  if (s.articulated) {
    const jointY = topY + s.h * 0.52;
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(leftX + 0.5, jointY - 3.5, s.w - 1, 7);
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftX + 1, jointY - 1.2);
    ctx.lineTo(leftX + s.w - 1, jointY - 1.2);
    ctx.moveTo(leftX + 1, jointY + 1.2);
    ctx.lineTo(leftX + s.w - 1, jointY + 1.2);
    ctx.stroke();
  }

  // Plumas colectoras si es Trolebús
  if (s.trolleyPoles) {
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 3.5, roofTop + 8);
    ctx.lineTo(cx - 2.5, topY + s.h - 5);
    ctx.moveTo(cx + 3.5, roofTop + 8);
    ctx.lineTo(cx + 2.5, topY + s.h - 5);
    ctx.stroke();
  }

  // Costillas aerodinámicas si es Combi / Urvan
  if (s.isVan) {
    ctx.strokeStyle = 'rgba(180, 83, 9, 0.35)';
    ctx.lineWidth = 1.2;
    for (const offset of [6, 12, 18]) {
      if (roofTop + offset < topY + s.h - 7) {
        ctx.beginPath();
        ctx.moveTo(leftX + 4.5, roofTop + offset);
        ctx.lineTo(leftX + s.w - 4.5, roofTop + offset);
        ctx.stroke();
      }
    }
  }

  // 7. Faros LED frontales y calaveras traseras rojas
  ctx.fillStyle = '#FEF08A';
  roundRectPath(ctx, leftX + 2.5, topY + 0.8, 4.8, 2.4, 1);
  ctx.fill();
  roundRectPath(ctx, leftX + s.w - 7.3, topY + 0.8, 4.8, 2.4, 1);
  ctx.fill();

  ctx.fillStyle = '#EF4444';
  roundRectPath(ctx, leftX + 2.5, topY + s.h - 3, 5, 2.2, 1);
  ctx.fill();
  roundRectPath(ctx, leftX + s.w - 7.5, topY + s.h - 3, 5, 2.2, 1);
  ctx.fill();

  return ctx.getImageData(0, 0, size, size);
}

const ALL_SPRITE_IDS: readonly SpriteVisualId[] = [
  'eden-sprite-mexibus',
  'eden-sprite-camion',
  'eden-sprite-microbus',
  'eden-sprite-combi',
  'eden-sprite-trolebus',
  'eden-sprite-offroute',
];

export function registerEdenTransitVehicleSprites(map: maplibregl.Map): void {
  if (typeof document === 'undefined') return;
  for (const id of ALL_SPRITE_IDS) {
    if (!map.hasImage(id)) {
      const imgData = renderTopDownSpriteImageData(id);
      map.addImage(id, imgData, { pixelRatio: 2 });
    }
  }
}
