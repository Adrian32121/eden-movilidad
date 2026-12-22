# Guía de Despliegue Cloud HTTPS/WSS para Conectar Celulares Físicos (`apps/driver-mobile-expo` APK)

Esta configuración levanta el entorno productivo completo (`PostgreSQL 17 + PostGIS 3.5 + RLS`, `Redis 7.4 Pub/Sub`, `services/mobility-api` y `Caddy TLS 1.3 + WSS`) para que teléfonos Android e iOS físicos ejecutando **`EdenMovilidad-Edomex-Completa-v1.1.0.apk`** operen sobre redes celulares 4G/5G sin bloqueos de tráfico sin cifrar (*Android 14/15 Cleartext Policy*).

## 1. Variables de Entorno Mínimas (`.env.prod`)

```dotenv
POSTGRES_DB=eden_movilidad
POSTGRES_ADMIN_USER=eden_admin
POSTGRES_ADMIN_PASSWORD=CambiarPorClaveSeguraAdmin2026!
POSTGRES_RUNTIME_USER=eden_app_runtime
POSTGRES_RUNTIME_PASSWORD=CambiarPorClaveRuntimeRLS2026!

EDEN_API_MOBILE_DOMAIN=api.tu-dominio.mx
EDEN_CONSOLE_DOMAIN=consola.tu-dominio.mx
EDEN_DRIVER_DOMAIN=cabina.tu-dominio.mx
EDEN_CITIZEN_DOMAIN=movilidad.tu-dominio.mx

PUBLIC_API_BASE_URL=https://api.tu-dominio.mx
PUBLIC_WS_URL=wss://api.tu-dominio.mx/ws/mobility
CORS_ALLOWED_ORIGINS=https://consola.tu-dominio.mx,https://cabina.tu-dominio.mx,https://movilidad.tu-dominio.mx
```

## 2. Arranque Multi-Contenedor

```bash
docker compose --env-file .env.prod -f infrastructure/docker/docker-compose.prod.yml up -d --build
```

## 3. Verificación Automática Cloud + APK (`Readiness`, `WSS`, `Push Móvil` y `Batch QR Offline`)

1. Comprobar readiness integral (base de datos, Redis Pub/Sub, llaves `Ed25519`/`VAPID` y Watchdog SOS `60 s`):
   ```bash
   curl -s https://api.tu-dominio.mx/api/v1/health/ready
   curl -s https://api.tu-dominio.mx/api/v1/mobile/bootstrap-config
   ```
2. Ejecutar el smoke test automatizado end-to-end para el APK contra tu entorno staging/cloud HTTPS:
   ```bash
   EXPO_PUBLIC_API_URL=https://api.tu-dominio.mx npm run smoke:apk
   ```
3. En `apps/driver-mobile-expo`, definir `EXPO_PUBLIC_API_URL=https://api.tu-dominio.mx` y `EXPO_PUBLIC_WS_URL=wss://api.tu-dominio.mx/ws/mobility` al compilar el APK (o desde *Ajustes -> Opciones avanzadas de soporte técnico*).
4. `services/mobility-api` acepta peticiones nativas de React Native / Expo (`exp://`, `capacitor://`, `ionic://`, o sin `Origin`), registra notificaciones móviles en `POST /api/v1/notifications/mobile/register`, drena cobros QR sin red en `POST /api/v1/payments/validate/batch` directo hacia Liquidaciones ERP y mantiene abierto el túnel `wss://.../ws/mobility` en Caddy.
