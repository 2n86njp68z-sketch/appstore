import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  BRIDGE_SCRIPT_NAME,
  bridgeTrade,
  bridgeUrl,
  istanbulDate,
  parseNeAlayimTrades,
} from '../src/lib/scriptable-bridge';
import type { Transaction } from '../src/lib/types';

const tx = (t: Partial<Transaction>): Transaction => ({
  id: '1',
  kind: 'bist',
  symbol: 'THYAO',
  side: 'buy',
  quantity: 10,
  price: 320.5,
  date: '2026-11-30',
  createdAt: 1,
  ...t,
});
const now = Date.parse('2026-11-30T15:00:00Z');

test('köprü: Ne Alayım defterleri, satışta eksi lot, bugünkü işlem şu ana, eskisi o günün öğlesine', () => {
  assert.deepEqual(bridgeTrade(tx({}), 40, now), { book: 'bist', ticker: 'THYAO', dl: 10, price: 320.5, ms: now });
  assert.equal(bridgeTrade(tx({ kind: 'etf', symbol: 'VOO' }), 40, now)!.book, 'us');
  assert.equal(bridgeTrade(tx({ kind: 'us', side: 'sell', quantity: 2 }), 40, now)!.dl, -2);
  assert.equal(bridgeTrade(tx({ kind: 'bes', symbol: 'ABE' }), 40, now)!.book, 'bes');
  const old = bridgeTrade(tx({ date: '2026-11-20' }), 40, now)!;
  assert.equal(new Date(old.ms).toISOString(), '2026-11-20T09:00:00.000Z');
  // Altın (XAUT): Ne Alayım'da TL fiyatla
  const gold = bridgeTrade(tx({ kind: 'crypto', symbol: 'XAUT', quantity: 0.5, price: 4000 }), 40, now)!;
  assert.deepEqual([gold.book, gold.ticker, gold.price], ['altin', 'ALTIN', 160000]);
  assert.equal(bridgeTrade(tx({ kind: 'crypto', symbol: 'XAUT' }), undefined, now)!.price, 0);
  // Ne Alayım'da olmayanlar gönderilmez
  for (const kind of ['fund', 'metal', 'fx', 'eurobond', 'other'] as const) {
    assert.equal(bridgeTrade(tx({ kind }), 40, now), null);
  }
  assert.equal(bridgeTrade(tx({ kind: 'crypto', symbol: 'BTC' }), 40, now), null);
});

test('köprü bağlantısı: script adı, parametreler ve dönüş adresi', () => {
  const url = bridgeUrl({ book: 'us', ticker: 'BRK.B', dl: -1.5, price: 500, ms: 1 }, 'exp://u.expo.dev/x/--/');
  assert.ok(url.startsWith(`scriptable:///run/${encodeURIComponent(BRIDGE_SCRIPT_NAME)}?`));
  assert.ok(url.startsWith('scriptable:///run/GENIUS%20Kaydet?'));
  const q = new URLSearchParams(url.split('?')[1]);
  assert.equal(q.get('t'), 'BRK.B');
  assert.equal(q.get('dl'), '-1.5');
  assert.equal(q.get('r'), 'exp://u.expo.dev/x/--/');
});

test('Ne Alayım → GENIUS: bağlantıdaki farklar çözülür, bozuklar atlanır; İstanbul günü', () => {
  const rows = parseNeAlayimTrades(
    JSON.stringify([
      ['bist', 'ANSGR', 5, 125.3],
      ['us', 'brk.b', -0.5, 500],
      ['altin', 'XAUT', 0.01, 175000],
      ['tefas', 'AFT', 1, 1],
      ['bist', 'MGROS', 0, 600],
      ['bes', 'ABE', 100, null],
    ]),
  );
  assert.deepEqual(rows, [
    { book: 'bist', ticker: 'ANSGR', dl: 5, price: 125.3 },
    { book: 'us', ticker: 'BRK.B', dl: -0.5, price: 500 },
    { book: 'altin', ticker: 'XAUT', dl: 0.01, price: 175000 },
    { book: 'bes', ticker: 'ABE', dl: 100, price: 0 },
  ]);
  assert.deepEqual(parseNeAlayimTrades('bozuk'), []);
  assert.equal(istanbulDate(Date.parse('2026-11-30T22:30:00Z')), '2026-12-01');
  // Yalnız bağlantı kaydı: işlem parametresi yok, g var
  const q = new URLSearchParams(bridgeUrl(null, 'exp://x/--/', 'exp://x/--/scriptable-sync').split('?')[1]);
  assert.equal(q.get('b'), null);
  assert.equal(q.get('g'), 'exp://x/--/scriptable-sync');
});
