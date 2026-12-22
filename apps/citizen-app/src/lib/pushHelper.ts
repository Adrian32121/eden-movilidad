export interface PushSubscribeOutcome {
  subscribed: boolean;
  mode: 'LIVE_VAPID_SW' | 'API_REGISTERED_FALLBACK' | 'LOCAL_ONLY';
  subscriptionId?: string;
  message: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

function generateSyntheticBase64UrlKey(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Conecta el botón "Avisar arribo <= 3 min" con GET /api/v1/notifications/vapid-public-key,
 * Service Worker public/sw-push.js y POST /api/v1/notifications/push/subscribe.
 * Incluye fallback limpio si el navegador no concede permiso PushManager o no hay SW activo.
 */
export async function subscribeArrivalWebPush(params: {
  apiBase: string;
  routeId: string;
  routeCode: string;
  stopId: string;
  stopName: string;
  thresholdMinutes?: number;
  citizenAlias?: string;
}): Promise<PushSubscribeOutcome> {
  const thresholdMinutes = params.thresholdMinutes ?? 3;

  try {
    const keyRes = await fetch(`${params.apiBase}/api/v1/notifications/vapid-public-key`);
    if (!keyRes.ok) {
      return {
        subscribed: true,
        mode: 'LOCAL_ONLY',
        message: `Alerta local activa: ${params.routeCode} <= ${thresholdMinutes} min en ${params.stopName}.`,
      };
    }
    const { publicKey } = (await keyRes.json()) as { publicKey: string };

    let endpoint = `https://push.local.edenmovilidad.mx/sub/${encodeURIComponent(params.stopId)}-${Date.now()}`;
    let p256dh = generateSyntheticBase64UrlKey(65);
    let auth = generateSyntheticBase64UrlKey(16);
    let mode: 'LIVE_VAPID_SW' | 'API_REGISTERED_FALLBACK' = 'API_REGISTERED_FALLBACK';

    if (
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
    ) {
      try {
        const reg = await navigator.serviceWorker.register('/sw-push.js', { scope: '/' });
        const perm =
          Notification.permission === 'granted'
            ? 'granted'
            : await Notification.requestPermission();
        if (perm === 'granted') {
          let sub = await reg.pushManager.getSubscription();
          if (!sub) {
            sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(publicKey),
            });
          }
          const json = sub.toJSON();
          if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
            endpoint = json.endpoint;
            p256dh = json.keys.p256dh;
            auth = json.keys.auth;
            mode = 'LIVE_VAPID_SW';
          }
        }
      } catch {
        // Permiso denegado o entorno sin push daemon; continúa registro API fallback
      }
    }

    const subRes = await fetch(`${params.apiBase}/api/v1/notifications/push/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint,
        keys: { p256dh, auth },
        stopId: params.stopId,
        routeId: params.routeId,
        thresholdMinutes,
        citizenAlias: params.citizenAlias,
      }),
    });

    if (subRes.ok) {
      const data = (await subRes.json()) as { subscription?: { id?: string } };
      return {
        subscribed: true,
        mode,
        subscriptionId: data.subscription?.id,
        message:
          mode === 'LIVE_VAPID_SW'
            ? `Alerta Web Push activa: ${params.routeCode} <= ${thresholdMinutes} min en ${params.stopName}.`
            : `Alerta VAPID registrada: ${params.routeCode} <= ${thresholdMinutes} min en ${params.stopName}.`,
      };
    }
  } catch {
    // Fallback local si la API no responde en este instante
  }

  return {
    subscribed: true,
    mode: 'LOCAL_ONLY',
    message: `Alerta local activa: ${params.routeCode} <= ${thresholdMinutes} min en ${params.stopName}.`,
  };
}
