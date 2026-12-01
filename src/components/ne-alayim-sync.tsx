import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

import { usePortfolio } from '@/context/portfolio-context';
import { notify } from '@/lib/dialog';
import { formatQuantity } from '@/lib/format';
import { L } from '@/lib/i18n';
import { stockInfo } from '@/lib/markets';
import { resolveAssetQuote } from '@/lib/portfolio';
import { istanbulDate, parseNeAlayimTrades } from '@/lib/scriptable-bridge';
import { loadNeAlayimSynced, saveNeAlayimSynced } from '@/lib/storage';
import type { AssetKind } from '@/lib/types';

/** Aynı kayıt iki yerden (dinleyici ve sayfa) gelirse bir kez işlenir. */
const inFlight = new Set<string>();
const doneThisSession = new Set<string>();

/**
 * Ne Alayım → GENIUS: Scriptable'ın açtığı bağlantıdaki (…/scriptable-sync?ms=…&d=[["bist","ANSGR",5,125.3],…])
 * lot farklarını seçili portföye alış/satış olarak ekler. Aynı kayıt (ms) ikinci kez gelirse eklenmez.
 * Sonucu (eklenenler, atlananlar ya da okunamadıysa nedeni) bir uyarıyla söyler.
 */
export function useNeAlayimProcessor() {
  const portfolio = usePortfolio();
  const ref = useRef(portfolio);
  useEffect(() => {
    ref.current = portfolio;
  });
  return useCallback(async (ms: string | undefined, d: string | undefined) => {
    const key = String(ms ?? '');
    const trades = parseNeAlayimTrades(d);
    if (!key || trades.length === 0) {
      // Dinleyici ve sayfa aynı bağlantıyı ikisi de getirir: uyarı bir kez
      const bad = `bad:${key}:${d ?? ''}`;
      if (doneThisSession.has(bad)) return;
      doneThisSession.add(bad);
      notify(
        L("Ne Alayım'dan işlenemedi", 'Could not sync from Ne Alayım'),
        L(
          'Gelen bağlantıda lot değişikliği okunamadı. Ne Alayım ekini (Ayarlar → Scriptable’dan aktar → 3. adım) yeniden yapıştırmayı dene.',
          'No lot changes could be read from the link. Try pasting the Ne Alayım add-on again (Settings → Import from Scriptable → step 3).',
        ),
      );
      return;
    }
    if (inFlight.has(key) || doneThisSession.has(key)) return;
    inFlight.add(key);
    try {
      const seen = await loadNeAlayimSynced();
      // Daha önce işlenmiş kayıt (aynı bağlantı yeniden açıldı): sessizce geçilir
      if (seen.includes(key)) return;
      const { addTransaction, holdings, usdTryOn, quotes, manualPrices } = ref.current;
      const date = istanbulDate(Number(key) || Date.now());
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
      doneThisSession.add(key);
      notify(
        added.length
          ? L("Ne Alayım'dan işlendi", 'Synced from Ne Alayım')
          : L("Ne Alayım'dan işlenemedi", 'Could not sync from Ne Alayım'),
        [added.join(', '), skipped.length ? `${L('Atlananlar', 'Skipped')}: ${skipped.join('; ')}` : '']
          .filter(Boolean)
          .join('\n'),
      );
    } finally {
      inFlight.delete(key);
    }
  }, []);
}

/**
 * Uygulamayı açan (ya da açıkken gelen) bağlantıyı dinler: Ne Alayım bağlantısıysa hangi sayfa açılırsa açılsın
 * işler. Sayfa yönlendirmesi kaybolsa da (Expo Go'da yeniden yükleme gibi) değişiklik kaçmaz.
 */
export function NeAlayimListener() {
  const url = Linking.useURL();
  const { ready } = usePortfolio();
  const process = useNeAlayimProcessor();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || !url || handled.current === url || !url.includes('scriptable-sync')) return;
    handled.current = url;
    let params: Record<string, unknown> = {};
    try {
      params = Linking.parse(url).queryParams ?? {};
    } catch {
      params = {};
    }
    const one = (v: unknown) => (Array.isArray(v) ? String(v[0]) : v == null ? undefined : String(v));
    void process(one(params.ms), one(params.d)).then(() => {
      if (router.canDismiss()) router.dismissAll();
    });
  }, [ready, url, process]);
  return null;
}
