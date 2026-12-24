/**
 * Avisos hablados por voz en español mexicano (es-MX) para el celular.
 * Usa expo-speech de forma dinámica para degradar con elegancia en pruebas o sin motor TTS.
 */
export async function speakMobileFriendly(text: string): Promise<boolean> {
  const clean = text.trim();
  if (!clean) return false;
  try {
    const Speech = await import('expo-speech');
    if (typeof Speech.stop === 'function') {
      await Speech.stop();
    }
    if (typeof Speech.speak === 'function') {
      Speech.speak(clean, {
        language: 'es-MX',
        rate: 0.96,
        pitch: 1.0,
      });
      return true;
    }
  } catch {
    // Fallback silencioso si el dispositivo no tiene motor de voz activo
  }
  return false;
}
