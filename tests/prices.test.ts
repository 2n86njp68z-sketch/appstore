import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  fetchHistory,
  fetchQuote,
  fetchQuotes,
  fetchQuotesBatched,
  historyRange,
  parseYahooChart,
  parseYahooHistory,
  parseYahooSpark,
} from '../src/lib/prices';

function chart(meta: Record<string, unknown>) {
  return { chart: { result: [{ meta, timestamp: [], indicators: {} }], error: null } };
}

test('Yahoo chart yanıtı çözülür', () => {
  const q = parseYahooChart(
    chart({
      currency: 'TRY',
      symbol: 'THYAO.IS',
      regularMarketPrice: 312.5,
      chartPreviousClose: 305,
      longName: 'Türk Hava Yolları A.O.',
    }),
    123,
  );
  assert.deepEqual(q, { price: 312.5, previousClose: 305, name: 'Türk Hava Yolları A.O.', fetchedAt: 123 });
});

test('previousClose yedeği ve shortName', () => {
  const q = parseYahooChart(chart({ regularMarketPrice: 10, previousClose: 9, shortName: 'X ' }), 1);
  assert.equal(q?.previousClose, 9);
  assert.equal(q?.name, 'X');
});

test('geçersiz yanıtlar null döner', () => {
  assert.equal(parseYahooChart(null), null);
  assert.equal(parseYahooChart({ chart: { result: null, error: { code: 'Not Found' } } }), null);
  assert.equal(parseYahooChart(chart({ regularMarketPrice: 0 })), null);
  assert.equal(parseYahooChart(chart({ regularMarketPrice: 'x' })), null);
});

function fakeFetch(handler: (url: string) => { status: number; body?: unknown }) {
  const calls: string[] = [];
  const fn = async (url: string) => {
    calls.push(url);
    const r = handler(url);
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body };
  };
  return { fn, calls };
}

test('ilk sunucu hata verirse ikinciye geçer', async () => {
  const { fn, calls } = fakeFetch((url) =>
    url.startsWith('https://query1') ? { status: 429 } : { status: 200, body: chart({ regularMarketPrice: 42 }) },
  );
  const q = await fetchQuote('AAPL', fn);
  assert.equal(q.price, 42);
  assert.equal(calls.length, 2);
  assert.match(calls[0], /\/v8\/finance\/chart\/AAPL\?range=1d&interval=1d$/);
});

test('sembol URL için kodlanır', async () => {
  const { fn, calls } = fakeFetch(() => ({ status: 200, body: chart({ regularMarketPrice: 1 }) }));
  await fetchQuote('USDTRY=X', fn);
  assert.match(calls[0], /chart\/USDTRY%3DX\?/);
});

test('404 ise ikinci sunucu denenmez', async () => {
  const { fn, calls } = fakeFetch(() => ({ status: 404 }));
  await assert.rejects(fetchQuote('NOPE', fn), /Sembol bulunamadı/);
  assert.equal(calls.length, 1);
});

test('fetchQuotes başarısızları ayrı listeler', async () => {
  const { fn } = fakeFetch((url) =>
    url.includes('BAD') ? { status: 404 } : { status: 200, body: chart({ regularMarketPrice: 5 }) },
  );
  const r = await fetchQuotes(['GOOD', 'BAD'], fn);
  assert.deepEqual(Object.keys(r.quotes), ['GOOD']);
  assert.deepEqual(r.failed, ['BAD']);
});

test('kur geçmişi: yerel saate göre tarih, boş günler atlanır', () => {
  // gmtoffset +3600: 23:00 UTC zaman damgası ertesi güne düşer.
  const json = {
    chart: {
      result: [
        {
          meta: { gmtoffset: 3600 },
          timestamp: [1735772400, 1735858800, 1735945200],
          indicators: { quote: [{ close: [35.4, null, 35.6] }] },
        },
      ],
    },
  };
  const s = parseYahooHistory(json, 7);
  assert.deepEqual(s, { dates: ['2025-01-02', '2025-01-04'], rates: [35.4, 35.6], fetchedAt: 7 });
  assert.equal(parseYahooHistory({ chart: { result: [{}] } }), null);
});

test('geçmiş aralığı en eski işlemi kapsar', () => {
  const now = new Date('2026-11-26');
  assert.equal(historyRange('2026-06-01', now), '1y');
  assert.equal(historyRange('2025-03-01', now), '2y');
  assert.equal(historyRange('2023-01-01', now), '5y');
  assert.equal(historyRange('2018-01-01', now), '10y');
  assert.equal(historyRange('2010-01-01', now), 'max');
});

test('fetchHistory doğru adresi çağırır', async () => {
  const calls: string[] = [];
  const fn = async (url: string) => {
    calls.push(url);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        chart: { result: [{ timestamp: [1735776000], indicators: { quote: [{ close: [35] }] } }] },
      }),
    };
  };
  const s = await fetchHistory('USDTRY=X', '5y', fn);
  assert.deepEqual(s.rates, [35]);
  assert.match(calls[0], /chart\/USDTRY%3DX\?range=5y&interval=1d$/);
});

test('spark v7 biçimi', () => {
  const q = parseYahooSpark(
    {
      spark: {
        result: [
          { symbol: 'THYAO.IS', response: [{ meta: { regularMarketPrice: 300, chartPreviousClose: 290 } }] },
          { symbol: 'BOZUK.IS', response: [] },
        ],
      },
    },
    5,
  );
  assert.deepEqual(q, { 'THYAO.IS': { price: 300, previousClose: 290, name: undefined, fetchedAt: 5 } });
});

test('spark v8 biçimi (sembol anahtarlı)', () => {
  const q = parseYahooSpark(
    { 'AKBNK.IS': { symbol: 'AKBNK.IS', close: [60, 61.5, null], chartPreviousClose: 59 }, 'X.IS': { close: [] } },
    5,
  );
  assert.deepEqual(q, { 'AKBNK.IS': { price: 61.5, previousClose: 59, fetchedAt: 5 } });
});

test('toplu fiyat: 20li gruplar, gelmeyenler tek tek', async () => {
  const symbols = Array.from({ length: 45 }, (_, i) => `S${i}.IS`);
  const calls: string[] = [];
  const fn = async (url: string) => {
    calls.push(url);
    if (url.includes('/spark?')) {
      const syms = decodeURIComponent(url.match(/symbols=([^&]+)/)![1]).split(',');
      // S44 toplu yanıtta yok
      const result = syms
        .filter((s) => s !== 'S44.IS')
        .map((s) => ({ symbol: s, response: [{ meta: { regularMarketPrice: 1 } }] }));
      return { ok: true, status: 200, json: async () => ({ spark: { result } }) };
    }
    return { ok: true, status: 200, json: async () => chart({ regularMarketPrice: 9 }) };
  };
  const q = await fetchQuotesBatched(symbols, fn);
  assert.equal(Object.keys(q).length, 45);
  assert.equal(q['S44.IS'].price, 9);
  assert.equal(calls.filter((u) => u.includes('/spark?')).length, 3);
  assert.equal(calls.filter((u) => u.includes('/chart/')).length, 1);
});

test('parseTcmbPolicyHtml: TCMB 1 hafta repo tablosu (karar günü → yıllık %)', async () => {
  const { parseTcmbPolicyHtml } = await import('../src/lib/prices');
  const html = `<table><tr><th>Tarih</th><th>Borç Alma</th><th>Borç Verme</th></tr>
    <tr><td>20.05.2010</td><td>-</td><td>7.00</td></tr>
    <tr><td>23.10.2026</td><td>-</td><td>36,00</td></tr>
    <tr><td>12.12.2025</td><td>&nbsp;-</td><td><p>38.00</p></td></tr>
    <tr><td>Not</td><td>-</td><td>1</td></tr></table>`;
  const s = parseTcmbPolicyHtml(html, 5)!;
  assert.deepEqual(s.dates, ['2010-05-20', '2025-12-12', '2026-10-23']);
  assert.deepEqual(s.rates, [7, 38, 36]);
  assert.equal(s.fetchedAt, 5);
  assert.equal(parseTcmbPolicyHtml('<table></table>'), null);
});
