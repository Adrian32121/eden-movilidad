import {
  ArrowCounterClockwise,
  Bell,
  Briefcase,
  GraduationCap,
  House,
  Leaf,
  Moon,
  ShieldCheck,
  SpeakerHigh,
  Sun,
  SunHorizon,
  TextAa,
  Wheelchair,
  X,
} from '@phosphor-icons/react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { DEFAULT_PREFERENCES } from '../lib/storage.ts';
import type {
  CitizenPreferences,
  CivicThemeMode,
  GeoPointSelection,
} from '../types/citizen.ts';

export interface CitizenSettingsModalProps {
  open: boolean;
  onClose: () => void;
  prefs: CitizenPreferences;
  onUpdatePrefs: (next: CitizenPreferences) => void;
  theme: CivicThemeMode;
  onSetTheme: (mode: CivicThemeMode) => void;
  pitch3d: boolean;
  onSetPitch3d: (next: boolean) => void;
  currentDestination: GeoPointSelection;
  accentHex: string;
  accentBorder: string;
  accentTintStrong: string;
  onTestVoice: () => void;
  onNotify: (msg: string) => void;
}

export function CitizenSettingsModal({
  open,
  onClose,
  prefs,
  onUpdatePrefs,
  onSetTheme,
  pitch3d,
  onSetPitch3d,
  currentDestination,
  accentHex,
  accentBorder,
  accentTintStrong,
  onTestVoice,
  onNotify,
}: CitizenSettingsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const patch = (partial: Partial<CitizenPreferences>) => {
    const next = { ...prefs, ...partial };
    onUpdatePrefs(next);
  };

  const applyThemePref = (pref: CitizenPreferences['themePreference']) => {
    patch({ themePreference: pref });
    if (pref === 'solar') {
      onSetTheme('solar');
    } else if (pref === 'night') {
      onSetTheme('night');
    } else {
      const hr = new Date().getHours();
      onSetTheme(hr >= 7 && hr < 19 ? 'solar' : 'night');
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ajustes y personalización"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-3 backdrop-blur-xs md:items-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="glass-sheet civic-scroll flex max-h-[86vh] w-full max-w-[460px] flex-col gap-3.5 overflow-y-auto rounded-[28px] p-4"
        style={{ borderColor: accentBorder }}
      >
        {/* Encabezado limpio */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-lg font-extrabold" style={{ color: 'var(--ink-primary)' }}>
              Ajustes y Preferencias
            </h2>
            <p className="m-0 mt-0.5 text-xs" style={{ color: 'var(--ink-secondary)' }}>
              Pon la pantalla, letras, avisos y viajes exactamente como te acomode más
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar ajustes"
            onClick={onClose}
            className="glass-nested flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-extrabold"
            style={{ color: 'var(--ink-primary)' }}
          >
            <X size={14} weight="bold" />
            Listo
          </button>
        </div>

        {/* 1. APARIENCIA: MODO CLARO, MODO OSCURO Y TAMAÑO DE LETRA */}
        <section className="glass-nested flex flex-col gap-2.5 p-3.5">
          <div className="flex items-center gap-2 text-xs font-extrabold" style={{ color: 'var(--ink-primary)' }}>
            <Sun size={16} style={{ color: accentHex }} />
            <span>1. Modo Claro, Oscuro y Tamaño de Letra</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'night', label: 'Oscuro', sub: 'Noche', icon: Moon },
                { id: 'solar', label: 'Claro', sub: 'Bajo el sol', icon: Sun },
                { id: 'auto', label: 'Automático', sub: 'Por hora', icon: SunHorizon },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = prefs.themePreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyThemePref(opt.id)}
                  className="glass-nested flex min-h-[54px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1.5 text-center"
                  style={{
                    borderColor: active ? accentBorder : undefined,
                    background: active ? accentTintStrong : undefined,
                  }}
                >
                  <Icon size={16} weight={active ? 'fill' : 'duotone'} />
                  <span className="text-xs font-extrabold">{opt.label}</span>
                  <span className="text-[10px]" style={{ color: 'var(--ink-secondary)' }}>
                    {opt.sub}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold">
              <TextAa size={15} style={{ color: accentHex }} />
              Tamaño de las letras
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['normal', 'Normal'],
                ['large', 'Grande'],
                ['xl', 'Muy grande'],
              ] as const
            ).map(([scaleKey, lbl]) => {
              const active = prefs.fontScale === scaleKey;
              return (
                <button
                  key={scaleKey}
                  type="button"
                  onClick={() => patch({ fontScale: scaleKey })}
                  className="glass-nested min-h-[38px] cursor-pointer rounded-xl text-xs font-extrabold"
                  style={{
                    borderColor: active ? accentBorder : undefined,
                    background: active ? accentTintStrong : undefined,
                  }}
                >
                  {lbl}
                </button>
              );
            })}
          </div>

          <label className="mt-1 flex cursor-pointer items-center justify-between gap-2 text-xs">
            <div>
              <div className="font-bold">Menos movimiento y efectos</div>
              <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                Descansa la vista y ahorra batería
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.reducedMotion}
              onChange={(e) => patch({ reducedMotion: e.target.checked })}
              className="h-4 w-4 accent-teal-500"
            />
          </label>
        </section>

        {/* 2. MIS DESTINOS RÁPIDOS DE 1 TOQUE (CASA, TRABAJO, ESCUELA) */}
        <section className="glass-nested flex flex-col gap-2 p-3.5">
          <div className="flex items-center gap-2 text-xs font-extrabold">
            <House size={16} style={{ color: accentHex }} />
            <span>2. Mis Lugares Frecuentes (ir con 1 toque)</span>
          </div>
          <p className="m-0 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
            Guarda tu destino actual (<strong>{currentDestination.label}</strong>) para abrirlo directo en la pantalla principal:
          </p>

          {(
            [
              { key: 'homePlace', title: 'Mi Casa', icon: House, val: prefs.homePlace },
              { key: 'workPlace', title: 'Mi Trabajo', icon: Briefcase, val: prefs.workPlace },
              { key: 'schoolPlace', title: 'Escuela / Otro', icon: GraduationCap, val: prefs.schoolPlace },
            ] as const
          ).map((slot) => {
            const SlotIcon = slot.icon;
            return (
              <div
                key={slot.key}
                className="flex items-center justify-between gap-2 border-t pt-2 first:border-t-0 first:pt-0"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <SlotIcon size={15} style={{ color: accentHex }} />
                  <div className="min-w-0">
                    <div className="text-xs font-bold">{slot.title}</div>
                    <div className="truncate text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>
                      {slot.val ? slot.val.label : 'Sin guardar todavía'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (slot.val) {
                      patch({ [slot.key]: null });
                      onNotify(`${slot.title} borrado.`);
                    } else {
                      patch({ [slot.key]: currentDestination });
                      onNotify(`${slot.title} guardado en ${currentDestination.label}.`);
                    }
                  }}
                  className="glass-nested min-h-[32px] shrink-0 cursor-pointer rounded-full px-3 text-[11px] font-extrabold"
                  style={{ borderColor: slot.val ? undefined : accentBorder }}
                >
                  {slot.val ? 'Quitar' : 'Guardar aquí'}
                </button>
              </div>
            );
          })}
        </section>

        {/* 3. CÓMO PREFIERO VIAJAR */}
        <section className="glass-nested flex flex-col gap-2.5 p-3.5">
          <div className="flex items-center gap-2 text-xs font-extrabold">
            <Wheelchair size={16} style={{ color: accentHex }} />
            <span>3. Cómo Prefiero Viajar</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['fastest', 'Más rápido'],
                ['less_walking', 'Caminar menos'],
                ['cheapest', 'Más barato'],
              ] as const
            ).map(([prio, lbl]) => {
              const active = prefs.travelPriority === prio;
              return (
                <button
                  key={prio}
                  type="button"
                  onClick={() => patch({ travelPriority: prio })}
                  className="glass-nested min-h-[38px] cursor-pointer rounded-xl text-[11.5px] font-extrabold"
                  style={{
                    borderColor: active ? accentBorder : undefined,
                    background: active ? accentTintStrong : undefined,
                  }}
                >
                  {lbl}
                </button>
              );
            })}
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
            <div>
              <div className="font-bold">Solo unidades con rampa o accesibles</div>
              <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                Silla de ruedas, carriola, bastón o adulto mayor
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.requireAccessibleDefault}
              onChange={(e) => patch({ requireAccessibleDefault: e.target.checked })}
              className="h-4 w-4 accent-teal-500"
            />
          </label>
        </section>

        {/* 4. AVISOS DE LLEGADA, VOZ Y SONIDO */}
        <section className="glass-nested flex flex-col gap-2.5 p-3.5">
          <div className="flex items-center gap-2 text-xs font-extrabold">
            <Bell size={16} style={{ color: accentHex }} />
            <span>4. Avisos cuando ya viene mi transporte</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {([3, 5, 10] as const).map((mins) => {
              const active = prefs.alertMinutesBefore === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => patch({ alertMinutesBefore: mins })}
                  className="glass-nested min-h-[36px] cursor-pointer rounded-xl text-xs font-extrabold"
                  style={{
                    borderColor: active ? accentBorder : undefined,
                    background: active ? accentTintStrong : undefined,
                  }}
                >
                  {mins} min antes
                </button>
              );
            })}
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
            <div>
              <div className="font-bold">Sonido al acercarse mi transporte</div>
            </div>
            <input
              type="checkbox"
              checked={prefs.arrivalSoundEnabled}
              onChange={(e) => patch({ arrivalSoundEnabled: e.target.checked })}
              className="h-4 w-4 accent-teal-500"
            />
          </label>

          <div className="flex items-center justify-between gap-2 text-xs">
            <div>
              <div className="font-bold">Voz que anuncia mi parada</div>
              <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                Te dice en voz alta cuándo se acerca sin mirar la pantalla
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onTestVoice}
                className="glass-nested flex min-h-[30px] cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-bold"
              >
                <SpeakerHigh size={13} />
                Probar
              </button>
              <input
                type="checkbox"
                checked={prefs.voiceAnnouncements}
                onChange={(e) => patch({ voiceAnnouncements: e.target.checked })}
                className="h-4 w-4 accent-teal-500"
              />
            </div>
          </div>
        </section>

        {/* 5. MAPA Y AHORRO DE DATOS */}
        <section className="glass-nested flex flex-col gap-2.5 p-3.5">
          <div className="flex items-center gap-2 text-xs font-extrabold">
            <Leaf size={16} style={{ color: accentHex }} />
            <span>5. Mapa y Ahorro de Datos</span>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
            <div>
              <div className="font-bold">Ver transporte moviéndose en vivo</div>
            </div>
            <input
              type="checkbox"
              checked={prefs.showLiveUnitsOnMap}
              onChange={(e) => patch({ showLiveUnitsOnMap: e.target.checked })}
              className="h-4 w-4 accent-teal-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
            <div>
              <div className="font-bold">Mapa con vista inclinada 3D</div>
            </div>
            <input
              type="checkbox"
              checked={pitch3d}
              onChange={(e) => onSetPitch3d(e.target.checked)}
              className="h-4 w-4 accent-teal-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
            <div>
              <div className="font-bold">Gastar pocos datos móviles</div>
              <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                Ideal cuando traes poco saldo; mantiene horarios y rutas guardadas
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.lowDataMode}
              onChange={(e) => patch({ lowDataMode: e.target.checked })}
              className="h-4 w-4 accent-teal-500"
            />
          </label>
        </section>

        {/* 6. SEGURIDAD PERSONAL RÁPIDA */}
        <section className="glass-nested flex flex-col gap-2 p-3.5">
          <div className="flex items-center gap-2 text-xs font-extrabold">
            <ShieldCheck size={16} style={{ color: accentHex }} />
            <span>6. Mi Contacto de Confianza y Emergencia</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              aria-label="Nombre de tu contacto de confianza"
              className="glass-input min-h-[36px] px-2.5 text-xs"
              placeholder="Ej. Mamá, Hermana"
              value={prefs.trustedContactName}
              onChange={(e) => patch({ trustedContactName: e.target.value })}
            />
            <input
              aria-label="Celular o WhatsApp de confianza"
              className="glass-input min-h-[36px] px-2.5 font-mono-tabular text-xs"
              placeholder="10 dígitos"
              value={prefs.trustedContactPhone}
              onChange={(e) => patch({ trustedContactPhone: e.target.value })}
            />
          </div>
          <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
            <div>
              <div className="font-bold">Botón de ayuda 100% en silencio</div>
              <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                Pide apoyo sin sonidos ni destellos en pantalla
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.silentEmergencyMode}
              onChange={(e) => patch({ silentEmergencyMode: e.target.checked })}
              className="h-4 w-4 accent-teal-500"
            />
          </label>
        </section>

        {/* RESTAURAR */}
        <button
          type="button"
          onClick={() => {
            onUpdatePrefs(DEFAULT_PREFERENCES);
            onSetTheme('night');
            onNotify('Se restauraron los ajustes originales.');
          }}
          className="glass-nested flex min-h-[40px] cursor-pointer items-center justify-center gap-2 rounded-2xl text-xs font-bold"
        >
          <ArrowCounterClockwise size={15} />
          Volver a los ajustes originales
        </button>
      </div>
    </div>,
    document.body,
  );
}
