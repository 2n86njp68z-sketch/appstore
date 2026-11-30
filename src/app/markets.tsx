import { Stack } from 'expo-router';

import { MarketBrowser } from '@/components/market-browser';
import { L } from '@/lib/i18n';

/** Ana sayfanın altındaki "+" ile açılan sayfa: piyasalar ve arama; bir kaleme dokununca işlem ekleme. */
export default function MarketsScreen() {
  return (
    <>
      <Stack.Screen options={{ title: L('Ekle', 'Add') }} />
      <MarketBrowser />
    </>
  );
}
