import { Stack } from 'expo-router';

import { MarketBrowser } from '@/components/market-browser';

/** Ana sayfanın altındaki "+" ile açılan sayfa: piyasalar ve arama; bir kaleme dokununca işlem ekleme. */
export default function MarketsScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Ekle' }} />
      <MarketBrowser />
    </>
  );
}
