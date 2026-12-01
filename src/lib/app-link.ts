import Constants, { ExecutionEnvironment } from 'expo-constants';
import { createURL } from 'expo-linking';

import { expoGoChannelLink } from './expo-link';

/**
 * Uygulamanın içinde bir sayfayı açan bağlantı (Scriptable'ın GENIUS'a dönmesi için).
 *
 * Expo Go'da createURL o an açık olan yayına özel bir adres verir (…/group/<yayın>): her yeni yayından sonra
 * eski sürüme gider. Bu yüzden Expo Go'da kanal adresi kullanılır; hep "main" kanalındaki son yayını açar:
 *   exp://u.expo.dev/<proje>/--/<sayfa>?runtime-version=<sürüm>&channel-name=main
 */
export function appLink(path: string): string {
  const fallback = createURL(path);
  if (Constants.executionEnvironment !== ExecutionEnvironment.StoreClient) return fallback;
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  const runtime = runtimeVersion();
  if (!projectId || !runtime) return fallback;
  return expoGoChannelLink(projectId, runtime, path);
}

function runtimeVersion(): string | undefined {
  const fromManifest = (Constants.manifest2 as { runtimeVersion?: unknown } | null)?.runtimeVersion;
  if (typeof fromManifest === 'string' && fromManifest) return fromManifest;
  const rv = Constants.expoConfig?.runtimeVersion as unknown;
  if (typeof rv === 'string' && rv) return rv;
  // "appVersion" politikası: sürüm numarası
  return Constants.expoConfig?.version ?? undefined;
}
