/** Expo Go'daki yayın kanalı (telefona yayınla iş akışı "main" kanalına bağlı "main" dalına yayınlar). */
export const EXPO_CHANNEL = 'main';

/** Expo Go kanal bağlantısı (saf fonksiyon; test edilir). */
export function expoGoChannelLink(projectId: string, runtime: string, path: string): string {
  const p = path.replace(/^\/+/, '');
  const q = new URLSearchParams({ 'runtime-version': runtime, 'channel-name': EXPO_CHANNEL }).toString();
  return `exp://u.expo.dev/${projectId}/--/${p}?${q}`;
}
