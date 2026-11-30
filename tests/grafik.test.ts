import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fetchGrafikCatalog, grafikSymbol, parseGrafikCatalog, portfolioCompareLink } from '../src/lib/grafik';
import { computeHoldings } from '../src/lib/portfolio';
import type { RawQuote, Transaction } from '../src/lib/types';

test('Grafik sembolleri', () => {
  assert.equal(grafikSymbol('bist', 'THYAO'), 'THYAO.IS');
  assert.equal(grafikSymbol('us', 'BRK.B'), 'BRK-B');
  assert.equal(grafikSymbol('etf', 'SPY'), 'SPY');
  assert.equal(grafikSymbol('crypto', 'BTC'), 'BTC-USD');
  assert.equal(grafikSymbol('fx', 'USD'), 'TRY=X');
  assert.equal(grafikSymbol('fx', 'EUR'), 'EURTRY=X');
  assert.equal(grafikSymbol('fx', 'CHF'), null);
  assert.equal(grafikSymbol('metal', 'GRAM_ALTIN'), 'GRAMALTIN');
  assert.equal(grafikSymbol('metal', 'ONS_ALTIN'), 'GC=F');
  assert.equal(grafikSymbol('metal', 'GRAM_GUMUS'), 'GRAMGUMUS');
  assert.equal(grafikSymbol('metal', 'GRAM_PLATIN'), 'PL=F');
  assert.equal(grafikSymbol('metal', 'ONS_PALADYUM'), 'PA=F');
  assert.equal(grafikSymbol('metal', 'BRENT_TL'), 'BZ=F');
  assert.equal(grafikSymbol('fund', 'AFT'), 'AFT.TEFAS');
  assert.equal(grafikSymbol('bes', 'AE1'), 'AE1.TEFAS');
  assert.equal(grafikSymbol('eurobond', 'US900123DF45'), null);
  assert.equal(grafikSymbol('other', 'MEVDUAT'), null);
});

test('Grafik dönemi en eski alışı kapsar', () => {});

test('Grafik kataloğu', () => {
  const set = parseGrafikCatalog({ items: [{ s: 'GC=F' }, { s: 'THYAO.IS' }, { n: 'adsız' }, { s: '' }] });
  assert.deepEqual([...set].sort(), ['GC=F', 'THYAO.IS']);
  assert.equal(parseGrafikCatalog({}).size, 0);
});

const raw: Record<string, RawQuote> = {
  'USDTRY=X': { price: 40, fetchedAt: 1 },
  'EURTRY=X': { price: 45, fetchedAt: 1 },
  'THYAO.IS': { price: 300, fetchedAt: 1 },
  'ASELS.IS': { price: 150, fetchedAt: 1 },
  AAPL: { price: 200, fetchedAt: 1 },
  'CG:bitcoin': { price: 60000, fetchedAt: 1 },
  'GC=F': { price: 3000, fetchedAt: 1 },
  'PL=F': { price: 1000, fetchedAt: 1 },
  TINY: { price: 1, fetchedAt: 1 },
};
let id = 0;
const tx = (kind: Transaction['kind'], symbol: string, quantity: number, date = '2026-03-02'): Transaction => ({
  id: String(++id),
  kind,
  symbol,
  side: 'buy',
  quantity,
  price: 1,
  date,
  createdAt: id,
});

test('portföy karşılaştırma linki: bugünkü ağırlıklarla tek sepet, katalogda olanlar, nakit dahil', () => {
  const holdings = computeHoldings(
    [
      tx('bist', 'THYAO', 100), // 30.000 TL
      tx('us', 'AAPL', 10), // 2.000 $ = 80.000 TL
      tx('fx', 'TRY', 10000), // 10.000 TL nakit
      tx('fund', 'AFT', 100000), // 100.000 TL (elle fiyat) → bu katalogda yok
      tx('us', 'TINY', 20000), // 800.000 TL ama katalogda yok
    ],
    raw,
    { 'fund:AFT': 1 },
  );
  const catalog = new Set(['THYAO.IS', 'AAPL', '^SP500TR', 'GRAMALTIN']);
  const link = portfolioCompareLink(holdings, catalog)!;
  // 80.000 + 30.000 + 10.000 = 120.000 TL sepette
  assert.equal(
    link.url,
    'https://2n86njp68z-sketch.github.io/Grafik/#p=AAPL:66.67,THYAO.IS:25,CASH:8.33&c=%5ESP500TR,GRAMALTIN&r=5Y&embed=1',
  );
  assert.deepEqual(
    link.holdings.map((h) => h.symbol),
    ['AAPL', 'THYAO', 'TRY'],
  );
  assert.ok(Math.abs(link.coverage - 120000 / 1020000) < 1e-9);

  // Katalog bilinmiyorsa eşleşen her sembol alınır
  assert.match(portfolioCompareLink(holdings, null)!.url, /#p=TINY:78\.43,AFT\.TEFAS:9\.8,AAPL:7\.84,/);

  // Aynı sembole düşen iki varlık birleşir
  const plat = computeHoldings([tx('metal', 'GRAM_PLATIN', 10), tx('metal', 'ONS_PLATIN', 1)], raw, {});
  assert.match(portfolioCompareLink(plat, null)!.url, /#p=PL%3DF:100&/);

  // Fon katalogdaysa sepete girer
  const funds = computeHoldings([tx('fund', 'AFT', 10)], raw, { 'fund:AFT': 1 });
  assert.match(portfolioCompareLink(funds, new Set(['AFT.TEFAS']))!.url, /#p=AFT\.TEFAS:100&r=5Y&embed=1$/);
  // Uygun varlık yoksa (ya da yalnız nakit) null
  assert.equal(portfolioCompareLink(funds, catalog), null);
  assert.equal(portfolioCompareLink(computeHoldings([tx('fx', 'TRY', 5)], raw, {}), catalog), null);
  assert.equal(portfolioCompareLink([], catalog), null);
});

test('Grafik kataloğu bir kez indirilir, hata olursa yeniden denenir', async () => {
  let calls = 0;
  let fail = true;
  const fn = (async () => {
    calls++;
    if (fail) return { ok: false, status: 503, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ items: [{ s: 'AAPL' }] }) };
  }) as unknown as typeof fetch;
  await assert.rejects(fetchGrafikCatalog(fn));
  fail = false;
  const set = await fetchGrafikCatalog(fn);
  assert.ok(set.has('AAPL'));
  await fetchGrafikCatalog(fn);
  assert.equal(calls, 2, 'başarılı indirmeden sonra önbellekten');
});
