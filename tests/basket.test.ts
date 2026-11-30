import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  basketParts,
  buildBasket,
  compareLines,
  grafikFileName,
  rangeStart,
  toTry,
  tryToUsd,
  unpackGrafikDaily,
} from '../src/lib/basket';
import { computeHoldings } from '../src/lib/portfolio';
import type { RawQuote, Transaction } from '../src/lib/types';

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('Grafik dosyaları: anahtarlar açılır, iki dosya birleşir, temettü faktörü önceki günlere uygulanır', () => {
  assert.equal(grafikFileName('^GSPC'), '_5eGSPC');
  assert.equal(grafikFileName('GC=F'), 'GC_3dF');
  assert.equal(grafikFileName('THYAO.IS'), 'THYAO.IS');
  const d = unpackGrafikDaily(
    { k0: '2024-01-01', dk: [0, 1, 1], c: [10, 11, 12] },
    { k0: '2024-01-03', dk: [0, 1], c: [12.5, 13], currency: 'USD', fe: [['2024-01-04', 0.9]] },
  );
  assert.deepEqual(d.k, ['2024-01-01', '2024-01-02', '2024-01-03', '2024-01-04']);
  // 2024-01-04 öncesi kapanışlar 0,9 ile çarpılır; son dosyadaki 01-03 eskinin yerine geçer
  assert.deepEqual(
    d.v.map((x) => Math.round(x * 1000) / 1000),
    [9, 9.9, 11.25, 13],
  );
  assert.equal(d.currency, 'USD');
});

test("kur: dolar ve diğer paralar TL'ye, TL dolara günün kuruyla", () => {
  const fx = {
    'TRY=X': { k: ['2024-01-01', '2024-01-03'], v: [30, 32] },
    'EUR=X': { k: ['2024-01-01'], v: [0.9] },
  };
  const usd = toTry({ k: ['2024-01-02', '2024-01-03'], v: [10, 10], currency: 'USD' }, fx)!;
  assert.deepEqual(usd.v, [300, 320]);
  const eur = toTry({ k: ['2024-01-02'], v: [9], currency: 'EUR' }, fx)!;
  close(eur.v[0], (9 / 0.9) * 30);
  assert.equal(toTry({ k: ['2024-01-02'], v: [1], currency: 'CHF' }, fx), null);
  assert.deepEqual(tryToUsd({ k: ['2024-01-01', '2024-01-03'], v: [300, 640] }, fx['TRY=X']).v, [10, 20]);
});

test('sepet: günlük yeniden dengeleme, nakit sabit, geç başlayanın ağırlığı dağıtılır', () => {
  const k = ['2024-01-01', '2024-01-02', '2024-01-03'];
  const b = buildBasket([{ series: { k, v: [100, 110, 121] }, w: 0.5 }, { w: 0.5 }]);
  close(b.v[1], 105);
  close(b.v[2], 110.25);
  const late = buildBasket([
    { series: { k, v: [100, 120, 120] }, w: 0.5 },
    { series: { k: k.slice(1), v: [10, 11] }, w: 0.5 },
  ]);
  close(late.v[1], 120);
  close(late.v[2], 126);
});

test('dönem çizgileri: başa göre yüzde, geç başlayan işaretlenir, seyreltme son günü korur', () => {
  assert.equal(rangeStart('2026-11-30', 12), '2025-11-30');
  assert.equal(rangeStart('2026-11-30', null), null);
  const series = {
    a: { k: ['2024-01-01', '2024-01-02', '2024-01-03'], v: [100, 110, 120] },
    b: { k: ['2024-01-02', '2024-01-03'], v: [50, 55] },
  };
  const { dates, lines } = compareLines(series, '2024-01-01', '2024-01-03');
  assert.deepEqual(dates, ['2024-01-01', '2024-01-02', '2024-01-03']);
  assert.deepEqual(
    lines.a.pct.map((x) => Math.round(x! * 10) / 10),
    [0, 10, 20],
  );
  assert.equal(lines.a.late, false);
  assert.equal(lines.b.pct[0], null);
  close(lines.b.total!, 10);
  assert.equal(lines.b.late, true);
  const many: Record<string, { k: string[]; v: number[] }> = { x: { k: [], v: [] } };
  for (let i = 0; i < 1000; i++) {
    many.x.k.push(new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10));
    many.x.v.push(100 + i);
  }
  const thin = compareLines(many, null, '2030-01-01', 100);
  assert.ok(thin.dates.length <= 101);
  assert.equal(thin.dates[thin.dates.length - 1], many.x.k[999]);
});

const raw: Record<string, RawQuote> = {
  'USDTRY=X': { price: 40, fetchedAt: 1 },
  'THYAO.IS': { price: 300, fetchedAt: 1 },
  AAPL: { price: 200, fetchedAt: 1 },
};
let id = 0;
const tx = (kind: Transaction['kind'], symbol: string, quantity: number): Transaction => ({
  id: String(++id),
  kind,
  symbol,
  side: 'buy',
  quantity,
  price: 1,
  date: '2026-01-05',
  createdAt: id,
});

test("sepet parçaları: bugünkü TL değerlerine göre ağırlık, nakit dahil, Grafik'te olmayanlar dışarıda", () => {
  const holdings = computeHoldings(
    [tx('bist', 'THYAO', 100), tx('us', 'AAPL', 5), tx('fx', 'TRY', 10000), tx('eurobond', 'US900123DF45', 1000)],
    raw,
    {},
  );
  const { parts, coverage, excluded } = basketParts(holdings, new Set(['THYAO.IS', 'AAPL']));
  // THYAO 30.000, AAPL 1.000 $ = 40.000, nakit 10.000 → 80.000
  assert.deepEqual(
    parts.map((p) => [p.symbol, Math.round(p.weight * 1000) / 1000]),
    [
      ['AAPL', 0.5],
      ['THYAO.IS', 0.375],
      ['CASH', 0.125],
    ],
  );
  assert.ok(coverage <= 1);
  assert.equal(
    excluded.length,
    holdings.filter((h) => h.kind === 'eurobond' && h.quantity > 0 && (h.views.TRY?.value ?? 0) > 0).length,
  );
});
