# Arquitectura Nativa Móvil Expo CNG — Cabina de Conductores Eden Movilidad

Este documento especifica la integración nativa de producción para **Android (Foreground Service)** e **iOS (Background Location)** sobre **Expo Continuous Native Generation (CNG)**, compartiendo exactamente los mismos contratos `@eden/contracts`, el motor geodésico `@eden/geo-engine` y el protocolo compacto de tuplas enteras (`POST /api/v1/telemetry/compact`) utilizados por `apps/driver-app`.

## 1. Principios de Ingeniería Móvil en Campo (Edomex)

1. **Ahorro de Datos Móviles (~72%)**: Cada lote agrupa hasta 60 coordenadas en tuplas enteras `[clientSeq, tsOffsetSec, latE6, lonE6, speedDeciKmh, headingDeg, accuracyM, batteryPct, flagsBitmask]` comprimibles con `gzip`, reduciendo drásticamente el consumo en planes celulares prepago o M2M.
2. **Muestreo Cinemático Adaptativo en 3 Estados**:
   - `APPROACH_OR_TURN` (`2.2 s`): A menos de `150 m` de una parada oficial o giro `> 15°`.
   - `CRUISE` (`4.0 s`, envío agrupado cada `8–10 s`): Marcha continua sobre corredor, reduciendo a la mitad los ciclos de radio LTE.
   - `STATIONARY_DWELL` (`8.0 s`, latido cada `16–30 s`): Unidad detenida en terminal o semáforo prolongado (`-70%` consumo energético).
3. **Cola Persistente Store-and-Forward (`expo-sqlite` en modo WAL)**:
   - Nunca se descarta una coordenada en memoria volátil durante tramos sin cobertura celular (ej. autopista Toluca–Atlacomulco o cañadas de Naucalpan/Valle de Bravo).
   - Cada muestra recibe un `clientSeq` monótono y se elimina únicamente tras recibir confirmación HTTP `200` con `highestAckedClientSeq`.
4. **Privacidad Laboral Estricta**:
   - El servicio en segundo plano solo existe entre `POST /api/v1/shifts/start` y `POST /api/v1/shifts/:shiftId/end`.
   - Al cerrar jornada, `Location.stopLocationUpdatesAsync(TASK_NAME)` destruye la notificación persistente y corta el acceso al hardware GNSS.

## 2. Configuración `app.json` (Permisos Nativos y Notificación Persistente)

```json
{
  "expo": {
    "name": "Eden Cabina Operador",
    "slug": "eden-driver-cabin",
    "plugins": [
      [
        "expo-location",
        {
          "locationAlwaysAndWhenInUsePermission": "Eden Movilidad utiliza la ubicación únicamente durante su turno activo para mostrar tiempos de llegada y seguridad en ruta.",
          "isAndroidBackgroundLocationEnabled": true,
          "isAndroidForegroundServiceEnabled": true
        }
      ],
      "expo-sqlite",
      "expo-secure-store"
    ],
    "ios": {
      "infoPlist": {
        "UIBackgroundModes": ["location"]
      }
    },
    "android": {
      "permissions": [
        "ACCESS_COARSE_LOCATION",
        "ACCESS_FINE_LOCATION",
        "ACCESS_BACKGROUND_LOCATION",
        "FOREGROUND_SERVICE",
        "FOREGROUND_SERVICE_LOCATION"
      ]
    }
  }
}
```

## 3. Tarea Nativa `TaskManager` + `expo-sqlite` WAL

- **Base local**: `SQLite.openDatabaseSync('eden_cabin_outbox.db')` con `PRAGMA journal_mode = WAL;`.
- **Detección Anti-Spoofing**: En Android se inspecciona `location.mocked === true` y la energía del acelerómetro (`expo-sensors`) para marcar `isMockLocation` en el bitmask del protocolo compacto; el backend cuarentena puntos falsificados sin bloquear alertas SOS reales.
- **Botón Físico / BLE de Pánico**: Compatible con botoneras discretas Bluetooth HID/BLE de cabina que invocan directamente `POST /api/v1/sos/alerts` con `silentDiscrete: true` sin encender alertas sonoras en pantalla.
