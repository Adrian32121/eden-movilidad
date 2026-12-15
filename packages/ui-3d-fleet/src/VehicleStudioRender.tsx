import type { EdomexFleetVisualKind } from '@eden/contracts';

export interface VehicleStudioRenderProps {
  kind: EdomexFleetVisualKind;
  accentHex?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  sm: { width: 58, height: 34 },
  md: { width: 108, height: 62 },
  lg: { width: 156, height: 88 },
};

/**
 * Ilustraciones vectoriales isométricas 3/4 de estudio con volumen, sombreado de carrocería,
 * parabrisas especulares y libreas reales del Estado de México (estilo selector de unidades DiDi).
 */
export function VehicleStudioRender({
  kind,
  accentHex = '14B89A',
  size = 'md',
  className = '',
}: VehicleStudioRenderProps) {
  const accent = `#${accentHex.replace('#', '')}`;
  const dims = SIZE_MAP[size];

  return (
    <svg
      width={dims.width}
      height={dims.height}
      viewBox="0 0 180 102"
      fill="none"
      aria-hidden="true"
      className={className}
      style={{ flexShrink: 0 }}
    >
      {/* Sombra suave de contacto bajo el vehículo */}
      <ellipse cx="92" cy="85" rx="68" ry="10" fill="rgba(15, 23, 42, 0.22)" />

      {kind === 'COMBI' && (
        <g>
          {/* Carrocería Van Urvan / Hiace Edomex en perspectiva 3/4 */}
          <path
            d="M36 42 C38 30, 48 26, 62 26 L138 26 C148 26, 154 32, 155 44 L156 68 C156 73, 152 76, 146 76 L34 76 C28 76, 25 72, 26 65 L28 53 C29 48, 33 45, 36 42 Z"
            fill="#F8FAFC"
            stroke="#CBD5E1"
            strokeWidth="1.5"
          />
          {/* Volumen lateral sombreado */}
          <path d="M27 60 L155 60 L155 72 C155 75, 152 76, 147 76 L33 76 C28 76, 26 73, 27 67 Z" fill="#E2E8F0" />
          {/* Franja cromática diagonal típica de Combi Edomex */}
          <path d="M30 57 L154 53 L154 62 L28 65 Z" fill={accent} />
          <path d="M44 65 L154 62 L154 66 L38 69 Z" fill="#D97706" />
          {/* Parabrisas frontal inclinado + tira de ventanillas polarizadas */}
          <path d="M36 43 C39 33, 46 30, 56 30 L62 30 L58 51 L33 51 Z" fill="#0F172A" />
          <path d="M40 34 L54 34 L51 47 L37 47 Z" fill="rgba(186, 230, 253, 0.25)" />
          <rect x="64" y="31" width="80" height="19" rx="4" fill="#0F172A" />
          <line x1="92" y1="31" x2="92" y2="50" stroke="#F8FAFC" strokeWidth="2.5" />
          <line x1="120" y1="31" x2="120" y2="50" stroke="#F8FAFC" strokeWidth="2.5" />
          {/* Faro cálido y calavera trasera */}
          <rect x="26" y="57" width="6" height="5" rx="2" fill="#FDE68A" stroke="#F59E0B" strokeWidth="1" />
          <rect x="151" y="55" width="4" height="8" rx="1.5" fill="#EF4444" />
          {/* Ruedas 3D */}
          <circle cx="52" cy="76" r="11" fill="#18181B" />
          <circle cx="52" cy="76" r="5.5" fill="#CBD5E1" />
          <circle cx="128" cy="76" r="11" fill="#18181B" />
          <circle cx="128" cy="76" r="5.5" fill="#CBD5E1" />
        </g>
      )}

      {kind === 'MICROBUS' && (
        <g>
          {/* Escotilla superior clásica y copete de ruta */}
          <rect x="86" y="16" width="26" height="5" rx="2" fill="#CBD5E1" />
          <rect x="44" y="17" width="22" height="6" rx="2" fill={accent} />
          {/* Carrocería superior blanca cuadrada */}
          <path
            d="M38 23 L152 23 C157 23, 160 26, 160 32 L160 54 L24 54 L24 46 C24 41, 29 39, 34 38 L38 23 Z"
            fill="#F8FAFC"
            stroke="#CBD5E1"
            strokeWidth="1.5"
          />
          {/* Cofre corto frontal y faldón inferior verde esmeralda Edomex */}
          <path
            d="M20 52 C20 47, 25 44, 34 44 L160 44 L160 71 C160 75, 157 77, 152 77 L26 77 C22 77, 20 74, 20 69 Z"
            fill="#10B981"
          />
          <rect x="20" y="51" width="140" height="4" fill="#047857" />
          {/* Parabrisas dividido y 4 ventanillas laterales rítmicas */}
          <path d="M36 27 L52 27 L50 43 L33 43 Z" fill="#0F172A" />
          <rect x="57" y="27" width="21" height="16" rx="2.5" fill="#0F172A" />
          <rect x="83" y="27" width="21" height="16" rx="2.5" fill="#0F172A" />
          <rect x="109" y="27" width="21" height="16" rx="2.5" fill="#0F172A" />
          <rect x="135" y="27" width="19" height="16" rx="2.5" fill="#0F172A" />
          {/* Defensa cromada y luces */}
          <rect x="17" y="68" width="12" height="5" rx="2" fill="#E2E8F0" />
          <rect x="20" y="58" width="6" height="5" rx="1.5" fill="#FEF08A" />
          <rect x="156" y="57" width="4" height="9" rx="1.5" fill="#EF4444" />
          {/* Ruedas */}
          <circle cx="48" cy="77" r="11.5" fill="#18181B" />
          <circle cx="48" cy="77" r="5.8" fill="#CBD5E1" />
          <circle cx="132" cy="77" r="11.5" fill="#18181B" />
          <circle cx="132" cy="77" r="5.8" fill="#CBD5E1" />
        </g>
      )}

      {kind === 'CAMION' && (
        <g>
          {/* Módulo volumétrico A/C en el toldo */}
          <rect x="78" y="15" width="48" height="6" rx="3" fill="#E2E8F0" stroke="#CBD5E1" strokeWidth="1" />
          {/* Carrocería integral moderna de autobús urbano */}
          <rect x="20" y="20" width="144" height="56" rx="9" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
          {/* Franja de corredor metropolitano */}
          <path d="M20 53 L164 50 L164 67 C164 72, 160 76, 155 76 L29 76 C24 76, 20 72, 20 67 Z" fill={accent} />
          {/* Máscara frontal panorámica oscura + letrero LED luminoso */}
          <rect x="23" y="24" width="24" height="27" rx="4" fill="#0F172A" />
          <rect x="26" y="26" width="18" height="5" rx="1.5" fill={accent} />
          {/* 4 ventanales panorámicos corridos */}
          <rect x="51" y="25" width="106" height="23" rx="4" fill="#0F172A" />
          <line x1="78" y1="25" x2="78" y2="48" stroke="#334155" strokeWidth="2" />
          <line x1="105" y1="25" x2="105" y2="48" stroke="#334155" strokeWidth="2" />
          <line x1="132" y1="25" x2="132" y2="48" stroke="#334155" strokeWidth="2" />
          <path d="M55 28 L74 28 L68 44 L55 44 Z" fill="rgba(186, 230, 253, 0.18)" />
          {/* Faros LED */}
          <rect x="20" y="61" width="7" height="5" rx="2" fill="#FEF3C7" />
          <rect x="160" y="58" width="4" height="9" rx="1.5" fill="#EF4444" />
          {/* Ruedas */}
          <circle cx="48" cy="76" r="12" fill="#18181B" />
          <circle cx="48" cy="76" r="6" fill="#CBD5E1" />
          <circle cx="134" cy="76" r="12" fill="#18181B" />
          <circle cx="134" cy="76" r="6" fill="#CBD5E1" />
        </g>
      )}

      {kind === 'MEXIBUS' && (
        <g>
          {/* 3 Domos A/C de BRT Articulado */}
          <rect x="34" y="16" width="22" height="5" rx="2.5" fill="#E2E8F0" />
          <rect x="70" y="16" width="20" height="5" rx="2.5" fill="#E2E8F0" />
          <rect x="128" y="16" width="24" height="5" rx="2.5" fill="#E2E8F0" />

          {/* Cuerpo delantero BRT Rojo Carmesí + corona blanca */}
          <rect x="12" y="21" width="86" height="54" rx="7" fill="#D9262E" />
          <rect x="14" y="21" width="82" height="7" rx="3" fill="#F8FAFC" />
          <rect x="15" y="29" width="78" height="22" rx="3" fill="#0F172A" />

          {/* Fuelle acordeón central 3D gris oscuro */}
          <rect x="97" y="23" width="13" height="50" rx="2" fill="#334155" />
          <line x1="101" y1="24" x2="101" y2="72" stroke="#1E293B" strokeWidth="2" />
          <line x1="106" y1="24" x2="106" y2="72" stroke="#1E293B" strokeWidth="2" />

          {/* Remolque trasero articulado */}
          <rect x="109" y="21" width="60" height="54" rx="6" fill="#D9262E" />
          <rect x="111" y="21" width="56" height="7" rx="3" fill="#F8FAFC" />
          <rect x="113" y="29" width="51" height="22" rx="3" fill="#0F172A" />

          {/* Franja blanca institucional inferior */}
          <rect x="14" y="58" width="82" height="4" rx="1.5" fill="rgba(248, 250, 252, 0.85)" />
          <rect x="112" y="58" width="54" height="4" rx="1.5" fill="rgba(248, 250, 252, 0.85)" />
          <rect x="12" y="63" width="6" height="4" rx="1.5" fill="#FEF3C7" />

          {/* 3 Ejes de BRT Articulado */}
          <circle cx="34" cy="76" r="10.5" fill="#18181B" />
          <circle cx="34" cy="76" r="5" fill="#CBD5E1" />
          <circle cx="80" cy="76" r="10.5" fill="#18181B" />
          <circle cx="80" cy="76" r="5" fill="#CBD5E1" />
          <circle cx="146" cy="76" r="10.5" fill="#18181B" />
          <circle cx="146" cy="76" r="5" fill="#CBD5E1" />
        </g>
      )}

      {kind === 'TROLEBUS' && (
        <g>
          {/* Doble pértiga colectora elevada en el techo */}
          <line x1="94" y1="20" x2="146" y2="6" stroke="#475569" strokeWidth="2.6" strokeLinecap="round" />
          <line x1="102" y1="20" x2="154" y2="9" stroke="#64748B" strokeWidth="2.2" strokeLinecap="round" />
          {/* Carenado superior de baterías */}
          <rect x="44" y="16" width="56" height="6" rx="3" fill="#E2E8F0" />

          {/* Carrocería Azul Celeste Metropolitano y corona blanca */}
          <rect x="18" y="21" width="146" height="55" rx="9" fill="#0284C7" />
          <rect x="20" y="21" width="142" height="8" rx="4" fill="#F8FAFC" />
          <rect x="22" y="30" width="136" height="22" rx="4" fill="#0F172A" />
          <line x1="54" y1="30" x2="54" y2="52" stroke="#1E293B" strokeWidth="2" />
          <line x1="88" y1="30" x2="88" y2="52" stroke="#1E293B" strokeWidth="2" />
          <line x1="122" y1="30" x2="122" y2="52" stroke="#1E293B" strokeWidth="2" />

          <rect x="22" y="59" width="136" height="4" rx="2" fill="#BAE6FD" />
          <rect x="18" y="63" width="7" height="5" rx="2" fill="#FEF3C7" />

          {/* Ruedas */}
          <circle cx="48" cy="76" r="11.5" fill="#18181B" />
          <circle cx="48" cy="76" r="5.5" fill="#CBD5E1" />
          <circle cx="134" cy="76" r="11.5" fill="#18181B" />
          <circle cx="134" cy="76" r="5.5" fill="#CBD5E1" />
        </g>
      )}
    </svg>
  );
}
