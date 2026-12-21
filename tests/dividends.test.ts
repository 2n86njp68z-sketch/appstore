import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dividendSummary, yearStart } from '../src/lib/dividends';
import type { Holding } from '../src/lib/types';

const h = (key: string, flows: { date: string; amount: number }[]) =>
  ({ key, kind: 'bist', symbol: key, name: key, views: { TRY: { dividendFlows: flows } } }) as unknown as Holding;

const holdings = [
  h('ASELS', [
    { date: '2025-06-10', amount: 100 },
    { date: '2026-06-12', amount: 150 },
  ]),
  h('TUPRS', [{ date: '2026-03-01', amount: 400 }]),
  h('THYAO', []),
];

test('temettüler: tüm zamanlar, hisse hisse büyükten küçüğe', () => {
  const s = dividendSummary(holdings, 'TRY');
  assert.equal(s.total, 650);
  assert.equal(s.count, 3);
  assert.deepEqual(
    s.rows.map((r) => [r.key, r.amount, r.count]),
    [
      ['TUPRS', 400, 1],
      ['ASELS', 250, 2],
    ],
  );
  assert.equal(s.rows[1].last, '2026-06-12');
});

test('temettüler: bu yıl yalnız 1 Ocak ve sonrası', () => {
  const s = dividendSummary(holdings, 'TRY', yearStart('2026-12-21'));
  assert.equal(s.total, 550);
  assert.deepEqual(
    s.rows.map((r) => [r.key, r.amount]),
    [
      ['TUPRS', 400],
      ['ASELS', 150],
    ],
  );
});

test('temettüler: para birimi görünümü yoksa boş', () => {
  assert.deepEqual(dividendSummary(holdings, 'USD'), { total: 0, count: 0, rows: [] });
});
