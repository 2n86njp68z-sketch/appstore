import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Type, useColors } from '@/constants/theme';
import { usePortfolio } from '@/context/portfolio-context';
import { notify } from '@/lib/dialog';
import { formatQuantity } from '@/lib/format';
import { stockInfo } from '@/lib/markets';
import { resolveAssetQuote } from '@/lib/portfolio';
import { istanbulDate, parseNeAlayimTrades } from '@/lib/scriptable-bridge';
import { loadNeAlayimSynced, saveNeAlayimSynced } from '@/lib/storage';
import type { AssetKind } from '@/lib/types';
import { L } from '@/lib/i18n';

/**
 * Ne Alayım → GENIUS: Ne Alayım'da lotlar değişince (Aldım / lotları güncelle) Scriptable bu ekranı bir bağlantıyla
 * açar (…/scriptable-sync?ms=…&d=[["bist","ANSGR",5,125.3],…]). Farklar seçili portföye alış/satış olarak eklenir,
 * sonra ana sayfaya dönülür. Aynı kayıt (ms) ikinci kez gelirse yok sayılır.
 */
export default function ScriptableSyncScreen() {
  const c = useColors();
  const { d, ms } = useLocalSearchParams<{ d?: string; ms?: string }>();
  const { ready, addTransaction, holdings, usdTryOn, quotes, manualPrices } = usePortfolio();
  const started = useRef(false);

  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    void (async () => {
      const key = String(ms ?? '');
      const seen = await loadNeAlayimSynced();
      const trades = parseNeAlayimTrades(d);
      if (!key || seen.includes(key) || trades.length === 0) {
        router.replace('/');
        return;
      }
      const date = istanbulDate(Number(ms) || Date.now());
      const added: string[] = [];
      const skipped: string[] = [];
      for (const t of trades) {
        const symbol = t.book === 'altin' ? 'XAUT' : t.ticker;
        let kind: AssetKind;
        if (t.book === 'bist') kind = 'bist';
        else if (t.book === 'bes') kind = 'bes';
        else if (t.book === 'altin') kind = 'crypto';
        else {
          // ABD: portföyde varsa onun türü, yoksa ETF listesindeyse ETF
          const own = holdings.find((h) => (h.kind === 'us' || h.kind === 'etf') && h.symbol === symbol);
          kind = own?.kind ?? (stockInfo('etf', symbol) ? 'etf' : 'us');
        }
        let price = t.price;
        // Ne Alayım'da altın TL; GENIUS'ta XAUT dolar
        if (t.book === 'altin' && price > 0) {
          const r = usdTryOn(date);
          price = r && r > 0 ? price / r : 0;
        }
        if (!(price > 0)) price = resolveAssetQuote(kind, symbol, quotes, manualPrices)?.price ?? 0;
        if (!(price > 0)) {
          skipped.push(L(`${symbol}: fiyat bilinmiyor`, `${symbol}: price unknown`));
          continue;
        }
        const side = t.dl > 0 ? 'buy' : 'sell';
        const quantity = Math.abs(t.dl);
        if (side === 'sell') {
          const held = holdings
            .filter((h) => h.kind === kind && h.symbol === symbol)
            .reduce((a, h) => a + h.quantity, 0);
          if (held + 1e-9 < quantity) {
            skipped.push(
              L(
                `${symbol}: GENIUS'ta ${formatQuantity(held)} var, ${formatQuantity(quantity)} satılamaz`,
                `${symbol}: GENIUS holds ${formatQuantity(held)}, cannot sell ${formatQuantity(quantity)}`,
              ),
            );
            continue;
          }
        }
        addTransaction({ kind, symbol, side, quantity, price, date });
        added.push(`${symbol} ${side === 'buy' ? '+' : '−'}${formatQuantity(quantity)}`);
      }
      await saveNeAlayimSynced([...seen, key]);
      notify(
        added.length
          ? L("Ne Alayım'dan işlendi", 'Synced from Ne Alayım')
          : L("Ne Alayım'dan işlenemedi", 'Could not sync from Ne Alayım'),
        [added.join(', '), skipped.length ? `${L('Atlananlar', 'Skipped')}: ${skipped.join('; ')}` : '']
          .filter(Boolean)
          .join('\n'),
      );
      router.replace('/');
    })();
  }, [ready, d, ms, addTransaction, holdings, usdTryOn, quotes, manualPrices]);

  return (
    <>
      <Stack.Screen options={{ title: L("Ne Alayım'dan", 'From Ne Alayım') }} />
      <View style={[styles.center, { backgroundColor: c.background }]}>
        <ActivityIndicator color={c.textSecondary} />
        <Text style={[Type.subhead, { color: c.textSecondary, marginTop: 10 }]}>
          {L("Ne Alayım'daki değişiklik işleniyor…", 'Applying the change from Ne Alayım…')}
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
});
