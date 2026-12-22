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

## 3. Verificación desde Dispositivos Móviles Físicos

1. Comprobar salud y bootstrap móvil:
   ```bash
   curl -s https://api.tu-dominio.mx/api/v1/mobile/bootstrap-config
   ```
2. En `apps/driver-mobile-expo`, apuntar `EXPO_PUBLIC_API_URL=https://api.tu-dominio.mx` y `EXPO_PUBLIC_WS_URL=wss://api.tu-dominio.mx/ws/mobility` al compilar o configurar el servidor activo en el APK.
3. `services/mobility-api` permite explícitamente peticiones nativas de React Native / Expo (sin encabezado `Origin` de navegador o con orígenes listados en `CORS_ALLOWED_ORIGINS`) y mantiene abierto el túnel `wss://.../ws/mobility` mediante `flush_interval -1` en Caddy.
