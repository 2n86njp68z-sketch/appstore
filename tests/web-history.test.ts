import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { refreshPriceHistory } from '../src/lib/history';
import {
  buildBistActions,
  buildTefasHistory,
  keepFresherSeries,
  mergeSeries,
  missingWeeks,
  REFRESH_MS,
  weeklyDates,
} from '../scripts/web-history';

const NOW = Date.parse('2026-11-30T09:00:00Z'); // Pazartesi

test('weeklyDates: geçen yılın Cumaları, eskiden yeniye', () => {
  const d = weeklyDates(NOW, 52);
  assert.equal(d.length, 52);
  assert.equal(d[51], '2026-11-27');
  assert.equal(d[50], '2026-11-20');
  assert.ok(d.every((x) => new Date(`${x}T12:00:00Z`).getUTCDay() === 5));
  // Cuma günü çalışırsa o gün dahil
  assert.equal(weeklyDates(Date.parse('2026-11-27T20:00:00Z'), 1)[0], '2026-11-27');
});

test('mergeSeries: aynı gün yenisiyle değişir, sıralı, 2 yıldan eskiler atılır', () => {
  const m = mergeSeries(
    { dates: ['2024-01-05', '2026-11-20', '2026-11-27'], rates: [1, 2, 3] },
    [
      { date: '2026-11-27', price: 3.5 },
      { date: '2026-11-24', price: 2.4 },
      { date: '2026-11-25', price: 0 },
    ],
    NOW,
  );
  assert.deepEqual(m.dates, ['2026-11-20', '2026-11-24', '2026-11-27']);
  assert.deepEqual(m.rates, [2, 2.4, 3.5]);
});

test('fon geçmişi: ilk çalışmada haftalık doldurur, sonra günde bir yeni günleri ekler', async () => {
  const out1 = mkdtempSync(join(tmpdir(), 'wh-'));
  const calls: string[] = [];
  const fakeDay = async (type: 'YAT' | 'EMK', date: string) => {
    calls.push(`${type}:${date}`);
    const day = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (day === 0 || day === 6) return [];
    return [{ code: type === 'YAT' ? 'AFT' : 'ABE', date, price: 1 + Date.parse(date) / 1e13 }];
  };
  const s1 = await buildTefasHistory(out1, undefined, NOW, fakeDay, 0);
  // 52 hafta + son 7 gün (ikisinde ortak Cuma bir kez)
  assert.ok(s1.YAT.requests >= 52 && s1.YAT.requests <= 59, String(s1.YAT.requests));
  const aft = JSON.parse(readFileSync(join(out1, 'history/TEFAS_YAT_AFT.json'), 'utf8'));
  assert.ok(aft.dates.length >= 52);
  // Pazartesi (bugün) de işlem günü
  assert.equal(aft.dates.at(-1), '2026-11-30');
  const meta = JSON.parse(readFileSync(join(out1, 'history/tefas-meta.json'), 'utf8'));
  assert.deepEqual(meta.backfilled, { YAT: true, EMK: true });

  // Aynı gün tekrar: kaynaklara gidilmez, dosyalar devralınır
  calls.length = 0;
  const out2 = mkdtempSync(join(tmpdir(), 'wh-'));
  await buildTefasHistory(out2, out1, NOW + 3_600_000, fakeDay, 0);
  assert.equal(calls.length, 0);
  assert.equal(
    JSON.parse(readFileSync(join(out2, 'history/TEFAS_YAT_AFT.json'), 'utf8')).dates.length,
    aft.dates.length,
  );

  // Ertesi gün: yalnız son 7 gün
  const out3 = mkdtempSync(join(tmpdir(), 'wh-'));
  await buildTefasHistory(out3, out2, NOW + 86_400_000, fakeDay, 0);
  assert.equal(calls.length, 14);
  const next = JSON.parse(readFileSync(join(out3, 'history/TEFAS_YAT_AFT.json'), 'utf8'));
  assert.equal(next.dates.at(-1), '2026-12-01');
});

test('BIST kayıtları: yeni dosya devralınır (kaynağa gidilmez)', async () => {
  const prev = mkdtempSync(join(tmpdir(), 'wh-'));
  mkdirSync(join(prev, 'actions'), { recursive: true });
  const file = { generatedAt: NOW - REFRESH_MS / 2, actions: { ASELS: [{ date: '2023-08-25', split: 2 }] } };
  writeFileSync(join(prev, 'actions/bist.json'), JSON.stringify(file));
  const out = mkdtempSync(join(tmpdir(), 'wh-'));
  const r = await buildBistActions(out, prev, NOW);
  assert.deepEqual(r, { fetched: 0, kept: 1 });
  assert.deepEqual(JSON.parse(readFileSync(join(out, 'actions/bist.json'), 'utf8')), file);
});

test('geçmiş kaynağı: web verisi yoksa yalnız kripto istenir', async () => {
  const urls: string[] = [];
  const fetchFn = async (url: string) => {
    urls.push(url);
    return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
  };
  const tx = (kind: 'bist' | 'crypto', symbol: string) => ({
    id: symbol,
    kind,
    symbol,
    side: 'buy' as const,
    quantity: 1,
    price: 1,
    date: '2026-01-02',
    createdAt: 1,
  });
  await refreshPriceHistory([tx('bist', 'THYAO'), tx('crypto', 'BTC')], {}, fetchFn, new Date(NOW), 'crypto');
  assert.equal(urls.length, 1);
  assert.ok(urls[0].includes('coingecko'));
});

test('eksik haftalar: hiçbir fonda o haftadan gün yoksa eksik sayılır', () => {
  const weeks = weeklyDates(NOW);
  const series = new Map([
    ['AFT', { dates: weeks.filter((_, i) => i % 2 === 0), rates: weeks.filter((_, i) => i % 2 === 0).map(() => 1) }],
    // Perşembe verisi olan hafta eksik sayılmaz
    ['TTE', { dates: ['2026-11-26'], rates: [1] }],
  ]);
  const missing = missingWeeks(series, NOW);
  assert.ok(!missing.includes('2026-11-27'));
  assert.equal(missing.length, 26 - 1);
});

test('karşılaştırma serileri: alınamayan ya da daha erken biten seri önceki yayındakiyle korunur', () => {
  const s = (last: string) => ({ dates: ['2020-01-01', last], rates: [100, 200], fetchedAt: 0 });
  const prev = { CPI: s('2026-11-01'), XU100TR: s('2026-12-23') };
  // TCMB çökük, OECD Aralık 2025'te bitiyor: eski seri korunur; BIST 100 yeni gün aldı: yenisi kalır
  const series: Record<string, ReturnType<typeof s>> = { CPI: s('2025-12-01'), XU100TR: s('2026-12-24') };
  assert.deepEqual(keepFresherSeries(series, prev, ['XU100TR', 'CPI']), ['CPI']);
  assert.equal(series.CPI.dates[1], '2026-11-01');
  assert.equal(series.XU100TR.dates[1], '2026-12-24');
  // Hiç alınamayan seri de korunur; önceki yayın yoksa dokunulmaz
  const empty: Record<string, ReturnType<typeof s>> = {};
  assert.deepEqual(keepFresherSeries(empty, prev, ['CPI']), ['CPI']);
  assert.deepEqual(keepFresherSeries(empty, undefined, ['XU100TR']), []);
  assert.equal(empty.XU100TR, undefined);
});
