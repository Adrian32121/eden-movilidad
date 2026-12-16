/**
 * Gestión estricta de ubicación en segundo plano (Foreground Service en Android + UIBackgroundModes en iOS).
 * INVARIANTE DE PRIVACIDAD LABORAL: El rastreo GPS solo puede iniciar con un turno ACTIVE
 * y DEBE detenerse al 100% con stopLocationUpdatesAsync en cuanto el operador cierra jornada.
 */
export const EDEN_BG_LOCATION_TASK = 'EDEN_ACTIVE_SHIFT_GNSS_TASK';

export interface LocationApiPort {
  requestForegroundPermissionsAsync(): Promise<{ status: string }>;
  requestBackgroundPermissionsAsync(): Promise<{ status: string }>;
  hasStartedLocationUpdatesAsync(taskName: string): Promise<boolean>;
  startLocationUpdatesAsync(
    taskName: string,
    options: Record<string, unknown>,
  ): Promise<void>;
  stopLocationUpdatesAsync(taskName: string): Promise<void>;
}

export interface ShiftLocationGuardState {
  shiftId: string | null;
  trackingActive: boolean;
}

export class ShiftScopedLocationController {
  private readonly loc: LocationApiPort;
  private activeShiftId: string | null = null;
  private isTracking = false;

  constructor(locationPort: LocationApiPort) {
    this.loc = locationPort;
  }

  public getState(): ShiftLocationGuardState {
    return {
      shiftId: this.activeShiftId,
      trackingActive: this.isTracking,
    };
  }

  /**
   * Inicia muestreo GNSS con notificación persistente de servicio activo únicamente si existe shiftId válido.
   */
  public async startForActiveShift(
    shiftId: string,
    routeCode: string,
    sampleIntervalMs = 4000,
  ): Promise<{ started: boolean; reason?: string }> {
    if (!shiftId.trim()) {
      return { started: false, reason: 'Prohibido activar GPS sin jornada activa.' };
    }

    const fg = await this.loc.requestForegroundPermissionsAsync();
    if (fg.status !== 'granted') {
      return { started: false, reason: 'Permiso de ubicación en primer plano denegado.' };
    }

    const bg = await this.loc.requestBackgroundPermissionsAsync();
    const canRunBg = bg.status === 'granted';

    if (canRunBg) {
      await this.loc.startLocationUpdatesAsync(EDEN_BG_LOCATION_TASK, {
        accuracy: 5,
        timeInterval: sampleIntervalMs,
        distanceInterval: 8,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: `Turno activo · Línea ${routeCode}`,
          notificationBody: 'GPS activo durante servicio. Se apagará al cerrar turno.',
          notificationColor: '#14B89A',
        },
      });
    }

    this.activeShiftId = shiftId;
    this.isTracking = true;
    return { started: true };
  }

  /**
   * Apagado estricto e inmediato del Foreground Service / Background Location al finalizar turno.
   */
  public async stopOnShiftEnd(): Promise<void> {
    const running = await this.loc.hasStartedLocationUpdatesAsync(EDEN_BG_LOCATION_TASK);
    if (running) {
      await this.loc.stopLocationUpdatesAsync(EDEN_BG_LOCATION_TASK);
    }
    this.activeShiftId = null;
    this.isTracking = false;
  }
}

export async function registerNativeLocationTask(
  onLocations: (coords: Array<{ latitude: number; longitude: number; speed: number | null; heading: number | null; accuracy: number | null; timestamp: number }>) => void,
): Promise<ShiftScopedLocationController> {
  const TaskManager = await import('expo-task-manager');
  const Location = await import('expo-location');

  if (!TaskManager.isTaskDefined(EDEN_BG_LOCATION_TASK)) {
    TaskManager.defineTask(EDEN_BG_LOCATION_TASK, async ({ data, error }) => {
      if (error || !data) return;
      const payload = data as {
        locations?: Array<{
          timestamp: number;
          coords: {
            latitude: number;
            longitude: number;
            speed: number | null;
            heading: number | null;
            accuracy: number | null;
          };
        }>;
      };
      if (payload.locations && payload.locations.length > 0) {
        onLocations(
          payload.locations.map((l) => ({
            latitude: l.coords.latitude,
            longitude: l.coords.longitude,
            speed: l.coords.speed,
            heading: l.coords.heading,
            accuracy: l.coords.accuracy,
            timestamp: l.timestamp,
          })),
        );
      }
    });
  }

  return new ShiftScopedLocationController(Location as unknown as LocationApiPort);
}
