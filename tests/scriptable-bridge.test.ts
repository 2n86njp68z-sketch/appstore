import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BRIDGE_SCRIPT_NAME, bridgeTrade, bridgeUrl } from '../src/lib/scriptable-bridge';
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

test('köprü bağlantısı: x-callback ile script adı, parametreler ve dönüş adresi', () => {
  const url = bridgeUrl({ book: 'us', ticker: 'BRK.B', dl: -1.5, price: 500, ms: 1 }, 'exp://u.expo.dev/x/--/');
  assert.ok(url.startsWith('scriptable:///x-callback-url/run?'));
  const q = new URLSearchParams(url.split('?')[1]);
  assert.equal(q.get('scriptName'), BRIDGE_SCRIPT_NAME);
  assert.equal(q.get('t'), 'BRK.B');
  assert.equal(q.get('dl'), '-1.5');
  assert.equal(q.get('x-success'), 'exp://u.expo.dev/x/--/');
});
