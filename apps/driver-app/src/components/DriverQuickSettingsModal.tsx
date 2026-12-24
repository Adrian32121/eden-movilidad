import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowCounterClockwise,
  Leaf,
  Moon,
  SpeakerHigh,
  Sun,
  SunHorizon,
  TextAa,
  X,
} from '@phosphor-icons/react';

export interface DriverQuickSettings {
  themePreference: 'dark' | 'light' | 'auto';
  fontScale: 'normal' | 'large' | 'xl';
  voiceAnnouncements: boolean;
  highContrastSun: boolean;
  lowDataMode: boolean;
}

export const DEFAULT_DRIVER_SETTINGS: DriverQuickSettings = {
  themePreference: 'dark',
  fontScale: 'normal',
  voiceAnnouncements: true,
  highContrastSun: false,
  lowDataMode: false,
};

export interface DriverQuickSettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: DriverQuickSettings;
  onChange: (next: DriverQuickSettings) => void;
  onTestVoice: () => void;
}

export function DriverQuickSettingsModal({
  open,
  onClose,
  settings,
  onChange,
  onTestVoice,
}: DriverQuickSettingsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const patch = (partial: Partial<DriverQuickSettings>) => onChange({ ...settings, ...partial });

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ajustes rápidos de cabina"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-3 backdrop-blur-xs md:items-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cabin-panel flex max-h-[85vh] w-full max-w-[420px] flex-col gap-3 overflow-y-auto rounded-[26px] p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-lg font-extrabold" style={{ color: 'var(--ink-primary)' }}>
              Ajustes Rápidos
            </h2>
            <p className="m-0 mt-0.5 text-xs" style={{ color: 'var(--ink-secondary)' }}>
              Pantalla cómoda para manejar de día o de noche
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar ajustes"
            onClick={onClose}
            className="cabin-elevated flex min-h-[34px] cursor-pointer items-center gap-1 rounded-full px-3 text-xs font-extrabold"
            style={{ color: 'var(--ink-primary)' }}
          >
            <X size={14} weight="bold" />
            Listo
          </button>
        </div>

        <section className="cabin-elevated flex flex-col gap-2 rounded-2xl p-3">
          <div className="flex items-center gap-1.5 text-xs font-extrabold">
            <Sun size={15} style={{ color: 'var(--accent-eden)' }} />
            <span>Modo de color</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'dark', label: 'Oscuro', sub: 'Noche', icon: Moon },
                { id: 'light', label: 'Claro', sub: 'Sol', icon: Sun },
                { id: 'auto', label: 'Automático', sub: 'Por hora', icon: SunHorizon },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = settings.themePreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patch({ themePreference: opt.id })}
                  className="cabin-elevated flex min-h-[50px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1"
                  style={{
                    borderColor: active ? 'var(--accent-eden)' : undefined,
                    backgroundColor: active ? 'var(--accent-eden-soft)' : undefined,
                  }}
                >
                  <Icon size={15} weight={active ? 'fill' : 'duotone'} />
                  <span className="text-xs font-extrabold">{opt.label}</span>
                  <span className="text-[10px]" style={{ color: 'var(--ink-secondary)' }}>
                    {opt.sub}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="cabin-elevated flex flex-col gap-2 rounded-2xl p-3">
          <div className="flex items-center gap-1.5 text-xs font-extrabold">
            <TextAa size={15} style={{ color: 'var(--accent-eden)' }} />
            <span>Tamaño de las letras</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['normal', 'Normal'],
                ['large', 'Grande'],
                ['xl', 'Muy grande'],
              ] as const
            ).map(([k, lbl]) => {
              const active = settings.fontScale === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => patch({ fontScale: k })}
                  className="cabin-elevated min-h-[38px] cursor-pointer rounded-xl text-xs font-extrabold"
                  style={{
                    borderColor: active ? 'var(--accent-eden)' : undefined,
                    backgroundColor: active ? 'var(--accent-eden-soft)' : undefined,
                  }}
                >
                  {lbl}
                </button>
              );
            })}
          </div>
        </section>

        <section className="cabin-elevated flex flex-col gap-2.5 rounded-2xl p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-bold">Voz que anuncia paradas</div>
              <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                Escucha la siguiente parada sin apartar la vista
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onTestVoice}
                className="cabin-elevated flex min-h-[30px] shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-bold whitespace-nowrap"
              >
                <SpeakerHigh size={13} />
                Probar voz
              </button>
              <input
                type="checkbox"
                checked={settings.voiceAnnouncements}
                onChange={(e) => patch({ voiceAnnouncements: e.target.checked })}
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-2">
            <div>
              <div className="font-bold">Contraste reforzado bajo el sol</div>
            </div>
            <input
              type="checkbox"
              checked={settings.highContrastSun}
              onChange={(e) => patch({ highContrastSun: e.target.checked })}
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Leaf size={14} style={{ color: 'var(--accent-eden)' }} />
              <span className="font-bold">Ahorrar mis datos móviles</span>
            </div>
            <input
              type="checkbox"
              checked={settings.lowDataMode}
              onChange={(e) => patch({ lowDataMode: e.target.checked })}
            />
          </label>
        </section>

        <button
          type="button"
          onClick={() => onChange(DEFAULT_DRIVER_SETTINGS)}
          className="cabin-elevated flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-2xl text-xs font-bold"
        >
          <ArrowCounterClockwise size={14} />
          Volver a los ajustes originales
        </button>
      </div>
    </div>,
    document.body,
  );
}
