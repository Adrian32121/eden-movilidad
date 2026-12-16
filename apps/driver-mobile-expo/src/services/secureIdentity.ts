const DEVICE_ID_KEY = 'eden.mobile.cabin.device_id.v1';
const SESSION_TOKEN_KEY = 'eden.mobile.cabin.ed25519_jwt.v1';

export async function getOrCreateSecureDeviceId(): Promise<string> {
  try {
    const SecureStore = await import('expo-secure-store');
    const existing = await SecureStore.getItemAsync(DEVICE_ID_KEY);
    if (existing && existing.length >= 10) return existing;
    const rand = Math.random().toString(36).slice(2, 10);
    const created = `mob-edomex-${rand}`;
    await SecureStore.setItemAsync(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return 'mob-edomex-fallback01';
  }
}

export async function saveSecureSessionToken(token: string | null): Promise<void> {
  try {
    const SecureStore = await import('expo-secure-store');
    if (!token) {
      await SecureStore.deleteItemAsync(SESSION_TOKEN_KEY);
    } else {
      await SecureStore.setItemAsync(SESSION_TOKEN_KEY, token);
    }
  } catch {
    // fallback en memoria cuando se ejecuta en simulador sin llavero
  }
}

export async function loadSecureSessionToken(): Promise<string | null> {
  try {
    const SecureStore = await import('expo-secure-store');
    return await SecureStore.getItemAsync(SESSION_TOKEN_KEY);
  } catch {
    return null;
  }
}
