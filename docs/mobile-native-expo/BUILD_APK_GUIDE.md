# Guía de Compilación Nativa Android (APK / AAB) e iOS (IPA) — Eden Movilidad

Esta guía documenta el flujo **Expo Continuous Native Generation (CNG)** de `apps/driver-mobile-expo` para compilar los binarios nativos de **Android** y **iOS** preservando el diseño de **Vidrio Óptico Real** (`expo-blur` con `dimezisBlurView` en Android y `UIBlurEffect` en iOS sobre el mapa vivo).

---

## 1. Arquitectura y Aislamiento de Dependencias

- `apps/driver-mobile-expo` mantiene sus dependencias de React Native aisladas de los workspaces web (`React 19 DOM`), evitando colisiones de tipos en la raíz del monorepo.
- **Vidrio translúcido real multiplataforma:**
  - `<OpticalGlassCard>` y `<OpticalGlassInput>` (`src/components/OpticalGlass.tsx`) utilizan `<BlurView intensity={68} tint="dark" experimentalBlurMethod="dimezisBlurView" />` con bisel especular `rgba(255, 255, 255, 0.24)` para que el mapa luminoso se desenfoque en tiempo real detrás de tarjetas y cuadros de texto tanto en Android como en iOS.
- **Privacidad laboral y operación sin red:**
  - `ShiftScopedLocationController` (`src/services/backgroundLocationTask.ts`) activa `Foreground Service` únicamente con jornada `ACTIVE` y ejecuta `stopLocationUpdatesAsync` de inmediato al cerrar turno.
  - `MobileSqliteWalOutbox` (`src/services/sqliteOutbox.ts`) persiste coordenadas y cobros `EDENQR1.*` en `SQLite WAL` y los drena mediante `POST /api/v1/telemetry/compact` (`~72%` ahorro de datos).

---

## 2. Desarrollo y Prebuild Local (CNG)

```powershell
Set-Location apps\driver-mobile-expo
npm install

# Generar carpetas nativas android/ e ios/ bajo demanda (CNG)
npx expo prebuild

# Ejecutar en dispositivo físico o emulador Android / simulador iOS
npx expo run:android
npx expo run:ios
```

---

## 3. Generación de APK Instalable de Campo e IPA con EAS Build

```powershell
Set-Location apps\driver-mobile-expo

# APK interno de campo para pruebas en unidades del Estado de México
npx eas-cli@latest build --platform android --profile preview

# Compilación iOS para simulador o distribución interna
npx eas-cli@latest build --platform ios --profile preview

# Binarios firmados de tienda (AAB Google Play / IPA App Store)
npx eas-cli@latest build --platform all --profile production
```
