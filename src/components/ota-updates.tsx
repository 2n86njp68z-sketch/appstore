import * as Updates from 'expo-updates';
import { useEffect } from 'react';
import { AppState } from 'react-native';

/**
 * App Store sürümüne gelen anlık güncellemeleri (EAS Update) arka planda indirir.
 * Açılışta zaten kontrol ediliyor; bu, uygulama uzun süre arka planda kalıp öne
 * geldiğinde de bakar. İnen güncelleme bir sonraki açılışta devreye girer; ekran
 * kullanılırken yeniden yüklenmez.
 */
export function OtaUpdates() {
  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    let last = Date.now();
    const sub = AppState.addEventListener('change', (state) => {
      // En fazla 30 dakikada bir
      if (state !== 'active' || Date.now() - last < 30 * 60 * 1000) return;
      last = Date.now();
      Updates.checkForUpdateAsync()
        .then((r) => (r.isAvailable ? Updates.fetchUpdateAsync() : null))
        .catch(() => {});
    });
    return () => sub.remove();
  }, []);
  return null;
}
