import { CRYPTO_COINS } from '../data/crypto';
import type { CorporateAction, FxSeries, RawQuote } from './types';

/**
 * Fiyatlar Yahoo Finance'in herkese açık grafik uç noktasından alınır (anahtar gerektirmez).
 * Not: Bu resmi bir API değildir; uygulama yayına çıkmadan önce lisanslı bir veri sağlayıcıya
 * geçmek düşünülmeli. Sağlayıcı değişirse yalnızca bu dosya değişir.
 */
const HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
const TIMEOUT_MS = 10_000;

export type FetchLike = (
  url: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string>; method?: string; body?: string },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text?(): Promise<string>;
}>;

/** Yahoo "chart" yanıtından fiyatı çıkarır; beklenmeyen biçimde null döner. */
export function parseYahooChart(json: unknown, now: number = Date.now()): RawQuote | null {
  const result = (json as { chart?: { result?: unknown[] } })?.chart?.result?.[0] as
    { meta?: Record<string, unknown> } | undefined;
  const meta = result?.meta;
  if (!meta) return null;
  const price = meta.regularMarketPrice;
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null;
  const prev = [meta.chartPreviousClose, meta.previousClose].find(
    (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0,
  );
  const name = [meta.longName, meta.shortName].find((v): v is string => typeof v === 'string' && v.trim() !== '');
  return { price, previousClose: prev, name: name?.trim(), fetchedAt: now };
}

// ---------------------------------------------------------------------------
// Web sürümü (GitHub Pages): Yahoo, Borsa İstanbul ve TCMB tarayıcıdan erişime (CORS) izin vermediği için
// GitHub saatte bir bu verileri çekip sitenin yanına koyar (scripts/build-web-data.ts). Derlemede
// EXPO_PUBLIC_WEB_DATA verilirse (ör. "/appstore/data") fiyatlar bu dosyalardan okunur; telefondaki
// uygulamada bu değer yoktur ve veriler doğrudan kaynaklarından gelir. Kripto (CoinGecko) her zaman canlı.

export const WEB_DATA_BASE: string | null = process.env.EXPO_PUBLIC_WEB_DATA || null;

/** Yayındaki web verisi (telefonda bir kaynağa ulaşılamazsa yedek). */
export const PUBLIC_WEB_DATA = 'https://2n86njp68z-sketch.github.io/appstore/data';

/** Geçmiş dosyasının adı: "USDTRY=X" → "USDTRY_X", "^SP500TR" → "_SP500TR". */
export function webDataFileName(symbol: string): string {
  return symbol.replace(/[^A-Za-z0-9.-]/g, '_');
}

export interface WebQuotesFile {
  generatedAt: number;
  quotes: Record<string, RawQuote>;
}

export interface WebBenchFile {
  generatedAt: number;
  /** "XU100_CFNNTLTL" (BIST 100 getiri endeksi), "CPI" (TÜFE endeksi) ve "POLICY" (TCMB politika faizi, %). */
  series: Record<string, FxSeries>;
}

const WEB_TTL_MS = 10 * 60 * 1000;
const webCache = new Map<string, { at: number; data: Promise<unknown> }>();

/** Web veri dosyası; 10 dakika bellekte tutulur. */
function webJson<T>(name: string, fetchFn: FetchLike): Promise<T> {
  const hit = webCache.get(name);
  if (hit && Date.now() - hit.at < WEB_TTL_MS) return hit.data as Promise<T>;
  const data = fetchWithTimeout(fetchFn, `${WEB_DATA_BASE}/${name}`, 20_000).then(async (res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  });
  webCache.set(name, { at: Date.now(), data });
  data.catch(() => webCache.delete(name));
  return data as Promise<T>;
}

async function webQuotes(symbols: string[], fetchFn: FetchLike): Promise<Record<string, RawQuote>> {
  const { quotes } = await webJson<WebQuotesFile>('quotes.json', fetchFn);
  return Object.fromEntries(symbols.filter((s) => quotes[s]).map((s) => [s, quotes[s]]));
}

async function webBench(key: string, fetchFn: FetchLike): Promise<FxSeries> {
  const { series } = await webJson<WebBenchFile>('bench.json', fetchFn);
  if (!series?.[key]) throw new Error(`${key} verisi yok`);
  return series[key];
}

async function fetchWithTimeout(fetchFn: FetchLike, url: string, timeoutMs = TIMEOUT_MS, accept = 'application/json') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { signal: controller.signal, headers: { Accept: accept } });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchQuote(
  symbol: string,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<RawQuote> {
  if (WEB_DATA_BASE) {
    const q = (await webQuotes([symbol], fetchFn))[symbol];
    if (!q) throw new Error(`Sembol bulunamadı: ${symbol}`);
    return q;
  }
  const path = `/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`;
  let lastError: unknown;
  for (const host of HOSTS) {
    try {
      const res = await fetchWithTimeout(fetchFn, host + path);
      if (res.status === 404) throw new Error(`Sembol bulunamadı: ${symbol}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const quote = parseYahooChart(await res.json());
      if (!quote) throw new Error(`Fiyat bulunamadı: ${symbol}`);
      return quote;
    } catch (e) {
      lastError = e;
      if (e instanceof Error && e.message.startsWith('Sembol bulunamadı')) break;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export interface FetchQuotesResult {
  quotes: Record<string, RawQuote>;
  failed: string[];
}

export async function fetchQuotes(
  symbols: string[],
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<FetchQuotesResult> {
  const results = await Promise.allSettled(symbols.map((s) => fetchQuote(s, fetchFn)));
  const quotes: Record<string, RawQuote> = {};
  const failed: string[] = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') quotes[symbols[i]] = r.value;
    else failed.push(symbols[i]);
  });
  return { quotes, failed };
}

/**
 * Yahoo günlük grafik yanıtından kur geçmişini çıkarır. Tarihler borsanın yerel saatine göre
 * (gmtoffset) hesaplanır; boş günler atlanır.
 */
export function parseYahooHistory(json: unknown, now: number = Date.now()): FxSeries | null {
  const result = (json as { chart?: { result?: unknown[] } })?.chart?.result?.[0] as
    | {
        meta?: { gmtoffset?: number };
        timestamp?: unknown[];
        indicators?: { quote?: { close?: unknown[] }[] };
      }
    | undefined;
  const ts = result?.timestamp;
  const closes = result?.indicators?.quote?.[0]?.close;
  if (!Array.isArray(ts) || !Array.isArray(closes)) return null;
  const offset = typeof result?.meta?.gmtoffset === 'number' ? result.meta.gmtoffset : 0;
  const byDate = new Map<string, number>();
  ts.forEach((t, i) => {
    const c = closes[i];
    if (typeof t !== 'number' || typeof c !== 'number' || !Number.isFinite(c) || c <= 0) return;
    byDate.set(new Date((t + offset) * 1000).toISOString().slice(0, 10), c);
  });
  if (byDate.size === 0) return null;
  const dates = [...byDate.keys()].sort();
  return { dates, rates: dates.map((d) => byDate.get(d)!), fetchedAt: now };
}

/** En eski işlem tarihini kapsayan en kısa Yahoo aralığı. */
export function historyRange(earliestDate: string, now: Date = new Date()): string {
  const years = (now.getTime() - new Date(earliestDate).getTime()) / (365.25 * 24 * 3600 * 1000);
  if (years <= 0.95) return '1y';
  if (years <= 1.95) return '2y';
  if (years <= 4.95) return '5y';
  if (years <= 9.95) return '10y';
  return 'max';
}

export async function fetchHistory(
  symbol: string,
  range: string,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<FxSeries> {
  if (WEB_DATA_BASE) return webJson<FxSeries>(`history/${webDataFileName(symbol)}.json`, fetchFn);
  const path = `/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`;
  let lastError: unknown;
  for (const host of HOSTS) {
    try {
      const res = await fetchWithTimeout(fetchFn, host + path);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const series = parseYahooHistory(await res.json());
      if (!series) throw new Error(`Geçmiş bulunamadı: ${symbol}`);
      return series;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

// ---------------------------------------------------------------------------
// Toplu fiyat (piyasa listesi için)

const SPARK_CHUNK = 20;

function lastNumber(values: unknown): number | undefined {
  if (!Array.isArray(values)) return undefined;
  for (let i = values.length - 1; i >= 0; i--) {
    const v = values[i];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  }
  return undefined;
}

function positive(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined;
}

/**
 * Yahoo "spark" yanıtını çözer. İki biçimi de destekler:
 * - v7: { spark: { result: [{ symbol, response: [{ meta: {...} }] }] } }
 * - v8: { "THYAO.IS": { close: [...], chartPreviousClose, previousClose } }
 */
export function parseYahooSpark(json: unknown, now: number = Date.now()): Record<string, RawQuote> {
  const out: Record<string, RawQuote> = {};
  const results = (json as { spark?: { result?: unknown[] } })?.spark?.result;
  if (Array.isArray(results)) {
    for (const r of results as { symbol?: string; response?: unknown[] }[]) {
      if (!r?.symbol) continue;
      const q = parseYahooChart({ chart: { result: r.response } }, now);
      if (q) out[r.symbol] = q;
    }
    return out;
  }
  if (json && typeof json === 'object') {
    for (const [symbol, v] of Object.entries(json as Record<string, unknown>)) {
      const item = v as { close?: unknown; chartPreviousClose?: unknown; previousClose?: unknown } | null;
      const price = lastNumber(item?.close);
      if (!price) continue;
      out[symbol] = {
        price,
        previousClose: positive(item?.chartPreviousClose) ?? positive(item?.previousClose),
        fetchedAt: now,
      };
    }
  }
  return out;
}

async function fetchSpark(symbols: string[], fetchFn: FetchLike): Promise<Record<string, RawQuote>> {
  const path = `/v7/finance/spark?symbols=${encodeURIComponent(symbols.join(','))}&range=1d&interval=1d`;
  for (const host of HOSTS) {
    try {
      const res = await fetchWithTimeout(fetchFn, host + path);
      if (!res.ok) continue;
      return parseYahooSpark(await res.json());
    } catch {
      // bir sonraki sunucuyu dene
    }
  }
  return {};
}

/**
 * Çok sayıda sembolün fiyatını 20'li gruplar halinde çeker. Toplu istekte gelmeyenler için
 * (en fazla `fallbackLimit` tane) tek tek grafik isteğine düşer.
 */
export async function fetchQuotesBatched(
  symbols: string[],
  fetchFn: FetchLike = fetch as unknown as FetchLike,
  fallbackLimit = 30,
): Promise<Record<string, RawQuote>> {
  const unique = [...new Set(symbols)];
  if (WEB_DATA_BASE) return webQuotes(unique, fetchFn);
  const out: Record<string, RawQuote> = {};
  for (let i = 0; i < unique.length; i += SPARK_CHUNK) {
    Object.assign(out, await fetchSpark(unique.slice(i, i + SPARK_CHUNK), fetchFn));
  }
  const missing = unique.filter((s) => !out[s]).slice(0, fallbackLimit);
  // Aynı anda en fazla 4 tekil istek.
  for (let i = 0; i < missing.length; i += 4) {
    const part = missing.slice(i, i + 4);
    const settled = await Promise.allSettled(part.map((s) => fetchQuote(s, fetchFn)));
    settled.forEach((r, k) => {
      if (r.status === 'fulfilled') out[part[k]] = r.value;
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Kripto: CoinGecko (coin kimliğiyle; aynı kısaltmalı coinler karışmaz)

const COINGECKO = 'https://api.coingecko.com/api/v3/simple/price';
const CG_CHUNK = 100;
/** 429'dan sonra yeniden denemeden önce bekleme (ms); testlerde 0. */
export let CG_RETRY_MS = 2500;
export function setCoinGeckoRetryMs(ms: number) {
  CG_RETRY_MS = ms;
}

/**
 * CoinGecko'dan gelmeyen coinler için yedek: Yahoo'daki dolar karşılığı ("BTC-USD"). Sembol çakışması riski
 * (Yahoo'da aynı kısaltmalı başka bir coin) düşük olsun diye yalnız piyasa değerine göre ilk 100 coin.
 */
const YAHOO_CRYPTO_FALLBACK = new Map(CRYPTO_COINS.slice(0, 100).map((c) => [c.id, `${c.code}-USD`]));

/** CoinGecko simple/price yanıtını "CG:<kimlik>" anahtarlı fiyatlara çevirir. */
export function parseCoinGecko(json: unknown, now: number = Date.now()): Record<string, RawQuote> {
  const out: Record<string, RawQuote> = {};
  if (!json || typeof json !== 'object') return out;
  for (const [id, v] of Object.entries(json as Record<string, { usd?: unknown; usd_24h_change?: unknown }>)) {
    const price = positive(v?.usd);
    if (!price) continue;
    const change =
      typeof v.usd_24h_change === 'number' && Number.isFinite(v.usd_24h_change) ? v.usd_24h_change : undefined;
    // 24 saatlik değişimden "önceki fiyat" çıkarılır; günlük değişim gösterimi için yeterli.
    out[`CG:${id}`] = {
      price,
      previousClose: change != null && change > -100 ? price / (1 + change / 100) : undefined,
      fetchedAt: now,
    };
  }
  return out;
}

export async function fetchCoinGecko(
  ids: string[],
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<Record<string, RawQuote>> {
  const out: Record<string, RawQuote> = {};
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += CG_CHUNK) {
    const part = unique.slice(i, i + CG_CHUNK);
    // Ücretsiz servis dakikalık istek sınırını aşınca 429 döner: kısa bekleyip bir kez daha denenir
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetchWithTimeout(
          fetchFn,
          `${COINGECKO}?ids=${encodeURIComponent(part.join(','))}&vs_currencies=usd&include_24hr_change=true`,
        );
        if (res.ok) {
          Object.assign(out, parseCoinGecko(await res.json()));
          break;
        }
        if (res.status !== 429) break;
      } catch {
        break; // ağ hatası: bu grup atlanır
      }
      await new Promise((r) => setTimeout(r, CG_RETRY_MS));
    }
  }
  return out;
}

/** "CG:" anahtarlarını CoinGecko'dan, diğerlerini Yahoo'dan (20'li gruplar) çeker. */
export async function fetchAnyQuotes(
  keys: string[],
  fetchFn: FetchLike = fetch as unknown as FetchLike,
  fallbackLimit = 30,
): Promise<Record<string, RawQuote>> {
  const cg = keys.filter((k) => k.startsWith('CG:')).map((k) => k.slice(3));
  const eb = keys.filter((k) => k.startsWith('EB:'));
  const tf = keys.filter((k) => k.startsWith('TEFAS:'));
  const yahoo = keys.filter((k) => !k.startsWith('CG:') && !k.startsWith('EB:') && !k.startsWith('TEFAS:'));
  const [a, b, e, t] = await Promise.all([
    cg.length ? fetchCoinGecko(cg, fetchFn) : Promise.resolve({} as Record<string, RawQuote>),
    yahoo.length ? fetchQuotesBatched(yahoo, fetchFn, fallbackLimit) : Promise.resolve({}),
    eb.length ? fetchEurobondQuotes(eb, fetchFn).catch(() => ({})) : Promise.resolve({}),
    tf.length ? fetchTefasQuotes(tf, fetchFn).catch(() => ({})) : Promise.resolve({}),
  ]);
  // CoinGecko'dan gelmeyen büyük coinler Yahoo'dan
  const missing = cg.filter((id) => !a[`CG:${id}`] && YAHOO_CRYPTO_FALLBACK.has(id));
  if (missing.length && !WEB_DATA_BASE) {
    const ySyms = missing.map((id) => YAHOO_CRYPTO_FALLBACK.get(id)!);
    const got = await fetchQuotesBatched(ySyms, fetchFn, fallbackLimit).catch(() => ({}) as Record<string, RawQuote>);
    missing.forEach((id, i) => {
      const q = got[ySyms[i]];
      if (q) a[`CG:${id}`] = q;
    });
  }
  return { ...a, ...b, ...e, ...t };
}

// ---------------------------------------------------------------------------
// Eurobond: T.C. Hazine eurobondlarının günlük fiyatları, Ziraat Bankası'nın eurobond sayfasındaki
// tablodan (ISIN, vade, döviz, alış/satış fiyatı ve getirisi). Değer için bankanın alış fiyatı
// (elindekini satsan alacağın fiyat) kullanılır. Anahtar: "EB:<ISIN>".

const ZIRAAT_EUROBOND = 'https://www.ziraatbank.com.tr/tr/bireysel/yatirim/eurobond';

/** Ziraat eurobond tablosundan fiyatlar: alış fiyatı (100 nominal başına) ve alış getirisi. */
export function parseZiraatEurobonds(html: string, now: number = Date.now()): Record<string, RawQuote> {
  const out: Record<string, RawQuote> = {};
  const num = (v: string | undefined) => Number((v ?? '').replace(/\./g, '').replace(',', '.'));
  const cell = (c: string) =>
    c
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .trim();
  for (const row of html.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    const cells = (row.match(/<t[dh][\s\S]*?<\/t[dh]>/gi) ?? []).map(cell);
    if (cells.length < 6 || !/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(cells[0])) continue;
    const price = num(cells[4]);
    const yieldPct = num(cells[5]);
    if (!(price > 0)) continue;
    out[`EB:${cells[0]}`] = { price, fetchedAt: now, ...(Number.isFinite(yieldPct) ? { yieldPct } : {}) };
  }
  return out;
}

let eurobondCache: { at: number; data: Promise<Record<string, RawQuote>> } | null = null;

/** Eurobond fiyatları ("EB:<ISIN>" anahtarlarıyla); sayfa 10 dakika bellekte tutulur. */
export async function fetchEurobondQuotes(
  keys: string[],
  fetchFn: FetchLike = fetch as unknown as FetchLike,
  { fallback = true }: { fallback?: boolean } = {},
): Promise<Record<string, RawQuote>> {
  if (WEB_DATA_BASE) return webQuotes(keys, fetchFn);
  if (!fallback) return fetchZiraatQuotes(keys, fetchFn);
  // Ziraat tabloyu gece (ve bazen gün içinde tek tek) sıfırlıyor: alınamayanlar için GitHub'ın saatte bir
  // kaydettiği son geçerli fiyatlar kullanılır.
  const live = await fetchZiraatQuotes(keys, fetchFn).catch(() => ({}) as Record<string, RawQuote>);
  const missing = keys.filter((k) => !live[k]);
  if (missing.length === 0) return live;
  const saved = await publicWebQuotes(missing, fetchFn).catch(() => ({}) as Record<string, RawQuote>);
  return { ...saved, ...live };
}

let publicQuotesCache: { at: number; data: Promise<WebQuotesFile> } | null = null;

/** Yayındaki web sitesinin son fiyatları (quotes.json); 10 dakika bellekte tutulur. */
async function publicWebQuotes(symbols: string[], fetchFn: FetchLike): Promise<Record<string, RawQuote>> {
  if (!publicQuotesCache || Date.now() - publicQuotesCache.at > WEB_TTL_MS) {
    const data = fetchWithTimeout(fetchFn, `${PUBLIC_WEB_DATA}/quotes.json`, 20_000).then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as WebQuotesFile;
    });
    publicQuotesCache = { at: Date.now(), data };
    data.catch(() => {
      publicQuotesCache = null;
    });
  }
  const { quotes } = await publicQuotesCache.data;
  return Object.fromEntries(symbols.filter((s) => quotes?.[s]?.price > 0).map((s) => [s, quotes[s]]));
}

/** Ziraat Bankası'nın eurobond sayfasından canlı fiyatlar. */
async function fetchZiraatQuotes(keys: string[], fetchFn: FetchLike): Promise<Record<string, RawQuote>> {
  if (!eurobondCache || Date.now() - eurobondCache.at > WEB_TTL_MS) {
    const data = fetchWithTimeout(fetchFn, ZIRAAT_EUROBOND, 20_000, 'text/html').then(async (res) => {
      if (!res.ok || !res.text) throw new Error(`HTTP ${res.status}`);
      const quotes = parseZiraatEurobonds(await res.text());
      if (Object.keys(quotes).length === 0) throw new Error('Eurobond tablosu okunamadı');
      return quotes;
    });
    eurobondCache = { at: Date.now(), data };
    data.catch(() => {
      eurobondCache = null;
    });
  }
  const all = await eurobondCache.data;
  return Object.fromEntries(keys.filter((k) => all[k]).map((k) => [k, all[k]]));
}

// ---------------------------------------------------------------------------
// Enflasyon: TÜİK TÜFE. Asıl kaynak TCMB'nin enflasyon sayfası (anahtarsız, güncel; 2005'ten bu yana aylık
// % değişimler). Aylık değişimler art arda çarpılarak endeks kurulur. Alınamazsa OECD'deki endekse düşülür.

const TCMB_CPI = 'https://www.tcmb.gov.tr/wps/wcm/connect/tr/tcmb+tr/main+menu/istatistikler/enflasyon+verileri';

/** TCMB enflasyon tablosundan ay → TÜFE aylık % değişim ("2026-10" → 2,58), eskiden yeniye. */
export function parseTcmbCpiHtml(html: string): { month: string; pct: number }[] {
  const out = new Map<string, number>();
  const cell = (c: string) =>
    c
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .trim();
  for (const row of html.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    const cells = (row.match(/<t[dh][\s\S]*?<\/t[dh]>/gi) ?? []).map(cell);
    const m = cells[0]?.match(/^(\d{1,2})-(\d{4})$/);
    if (!m || cells.length < 3) continue;
    const month = Number(m[1]);
    const pct = Number(cells[2].replace('%', '').replace(',', '.'));
    if (month < 1 || month > 12 || !Number.isFinite(pct) || cells[2] === '') continue;
    out.set(`${m[2]}-${String(month).padStart(2, '0')}`, pct);
  }
  return [...out.keys()].sort().map((month) => ({ month, pct: out.get(month)! }));
}

function nextMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

function prevMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/**
 * Aylık % değişimlerden endeks: ilk değişimden önceki ay 100, her ay bir öncekinin (1 + değişim) katı.
 * Aylar kesintisiz olmalı; araya boşluk girerse orada durulur.
 */
export function cpiFromMonthlyChanges(
  changes: { month: string; pct: number }[],
  now: number = Date.now(),
): FxSeries | null {
  if (changes.length === 0) return null;
  const dates = [`${prevMonth(changes[0].month)}-01`];
  const rates = [100];
  let expected = changes[0].month;
  for (const { month, pct } of changes) {
    if (month !== expected) break;
    dates.push(`${month}-01`);
    rates.push(rates[rates.length - 1] * (1 + pct / 100));
    expected = nextMonth(month);
  }
  return dates.length > 1 ? { dates, rates, fetchedAt: now } : null;
}

async function fetchTcmbCpi(fetchFn: FetchLike): Promise<FxSeries> {
  const res = await fetchWithTimeout(fetchFn, TCMB_CPI, 20_000, 'text/html');
  if (!res.ok || !res.text) throw new Error(`HTTP ${res.status}`);
  const series = cpiFromMonthlyChanges(parseTcmbCpiHtml(await res.text()));
  if (!series) throw new Error('TCMB enflasyon tablosu okunamadı');
  return series;
}

// ---------------------------------------------------------------------------
// Politika faizi: TCMB'nin bir hafta vadeli repo ihale faizi (anahtarsız; 2010'dan bu yana her karar, yüzde).
// Seri adım adım: her tarih bir kararın yürürlüğe girdiği gün, değer o günden itibaren geçerli yıllık faiz.

const TCMB_POLICY =
  'https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Temel+Faaliyetler/Para+Politikasi/Merkez+Bankasi+Faiz+Oranlari/1+Hafta+Repo';

/** TCMB politika faizi tablosundan karar günü → yıllık faiz (%), eskiden yeniye. */
export function parseTcmbPolicyHtml(html: string, now: number = Date.now()): FxSeries | null {
  const out = new Map<string, number>();
  const cell = (c: string) =>
    c
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .trim();
  for (const row of html.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    const cells = (row.match(/<t[dh][\s\S]*?<\/t[dh]>/gi) ?? []).map(cell);
    const m = cells[0]?.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    if (!m) continue;
    // Son dolu sütun "Borç Verme" (politika faizi); "-" boş sayılır
    const rate = Number(
      (
        cells
          .slice(1)
          .reverse()
          .find((c) => /\d/.test(c)) ?? ''
      ).replace(',', '.'),
    );
    if (!Number.isFinite(rate) || rate <= 0 || rate > 200) continue;
    out.set(`${m[3]}-${m[2]}-${m[1]}`, rate);
  }
  if (out.size === 0) return null;
  const dates = [...out.keys()].sort();
  return { dates, rates: dates.map((d) => out.get(d)!), fetchedAt: now };
}

/**
 * TCMB politika faizi geçmişi. TCMB sitesi tarayıcıdan erişime (CORS) izin vermediği için web sürümü yalnız
 * GitHub'ın hazırladığı veri dosyasından alır.
 */
export async function fetchTurkeyPolicyRate(fetchFn: FetchLike = fetch as unknown as FetchLike): Promise<FxSeries> {
  if (WEB_DATA_BASE) return webBench('POLICY', fetchFn);
  const res = await fetchWithTimeout(fetchFn, TCMB_POLICY, 20_000, 'text/html');
  if (!res.ok || !res.text) throw new Error(`HTTP ${res.status}`);
  const series = parseTcmbPolicyHtml(await res.text());
  if (!series) throw new Error('TCMB politika faizi tablosu okunamadı');
  return series;
}

// Yedek: OECD istatistik servisindeki TÜFE endeksi (2015=100; şu an Aralık 2025'te bitiyor)

const OECD_CPI = 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,/TUR.M.N.CPI.IX._T.N._Z';

/** OECD CSV yanıtından aylık TÜFE serisi; tarihler ayın ilk günü ("2025-12-01"). */
export function parseOecdCpiCsv(text: string, now: number = Date.now()): FxSeries | null {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return null;
  const head = lines[0].split(',');
  const ti = head.indexOf('TIME_PERIOD');
  const vi = head.indexOf('OBS_VALUE');
  if (ti < 0 || vi < 0) return null;
  const points = new Map<string, number>();
  for (const line of lines.slice(1)) {
    const cells = line.split(',');
    const period = cells[ti];
    const value = Number(cells[vi]);
    if (/^\d{4}-\d{2}$/.test(period ?? '') && Number.isFinite(value) && value > 0) points.set(`${period}-01`, value);
  }
  if (points.size === 0) return null;
  const dates = [...points.keys()].sort();
  return { dates, rates: dates.map((d) => points.get(d)!), fetchedAt: now };
}

/**
 * TÜFE endeksi: önce TCMB (güncel), olmazsa OECD. startYear yalnız OECD isteğinde kullanılır.
 * TCMB sitesi tarayıcıdan erişime (CORS) izin vermediği için web sürümü tcmb: false ile çağırır.
 */
export async function fetchTurkeyCpi(
  startYear: number,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
  { tcmb = true }: { tcmb?: boolean } = {},
): Promise<FxSeries> {
  if (WEB_DATA_BASE) return webBench('CPI', fetchFn);
  if (tcmb) {
    try {
      const series = await fetchTcmbCpi(fetchFn);
      if (series.dates[0] <= `${startYear}-01-01`) return series;
    } catch {
      // OECD'ye düşülür.
    }
  }
  return fetchOecdCpi(startYear, fetchFn);
}

async function fetchOecdCpi(startYear: number, fetchFn: FetchLike): Promise<FxSeries> {
  const url = `${OECD_CPI}?startPeriod=${startYear}-01&dimensionAtObservation=AllDimensions&format=csvfile`;
  let lastError: unknown;
  // Servis ara sıra 5xx dönüyor; bir kez daha denenir.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchWithTimeout(fetchFn, url);
      if (!res.ok || !res.text) throw new Error(`HTTP ${res.status}`);
      const series = parseOecdCpiCsv(await res.text());
      if (!series) throw new Error('TÜFE verisi okunamadı');
      return series;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

// ---------------------------------------------------------------------------
// Borsa İstanbul endeksleri: sitenin kendi grafik verisi. BIST 100 getiri endeksi (XU100_CFNNTLTL,
// net temettüler endekse geri yatırılmış sayılır) Yahoo'da yok, buradan alınır.
//  • current-before: anlık değer ve bir önceki kapanış (küçük)
//  • endeks-graphic: 1997'den bugüne günlük kapanışlar (~500 KB) → yalnız yeni kapanış çıkınca çekilir

const BIST_GRAPHIC = 'https://borsaistanbul.com/graphic.php';
export const BIST100_TR_CODE = 'XU100_CFNNTLTL';

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v);

/** Günlük kapanışlar; fromDate'ten (dahil) sonrası, eskiden yeniye. */
export function parseBistIndexHistory(json: unknown, fromDate: string, now: number = Date.now()): FxSeries | null {
  const rows = (json as { data?: unknown })?.data;
  if (!Array.isArray(rows)) return null;
  const byDate = new Map<string, number>();
  for (const r of rows as { hisTs?: unknown; clval?: unknown }[]) {
    const v = Number(r?.clval);
    if (!isDay(r?.hisTs) || !(v > 0)) continue;
    const d = r.hisTs.slice(0, 10);
    if (d >= fromDate) byDate.set(d, v);
  }
  if (byDate.size === 0) return null;
  const dates = [...byDate.keys()].sort();
  return { dates, rates: dates.map((d) => byDate.get(d)!), fetchedAt: now };
}

interface BistPoint {
  date: string;
  value: number;
}

/** Anlık değer ve önceki kapanış. */
export function parseBistIndexCurrent(json: unknown): { current?: BistPoint; before?: BistPoint } | null {
  const data = (json as { data?: Record<string, { value?: unknown; lastCalculatedDate?: unknown }> })?.data;
  if (!data || typeof data !== 'object') return null;
  const point = (p?: { value?: unknown; lastCalculatedDate?: unknown }): BistPoint | undefined => {
    const v = Number(p?.value);
    return isDay(p?.lastCalculatedDate) && v > 0 ? { date: p.lastCalculatedDate.slice(0, 10), value: v } : undefined;
  };
  const out = { current: point(data.current), before: point(data.before) };
  return out.current || out.before ? out : null;
}

function withPoint(series: FxSeries, p: BistPoint): FxSeries {
  const dates = [...series.dates];
  const rates = [...series.rates];
  const i = dates.indexOf(p.date);
  if (i >= 0) rates[i] = p.value;
  else if (dates.length === 0 || p.date > dates[dates.length - 1]) {
    dates.push(p.date);
    rates.push(p.value);
  }
  return { ...series, dates, rates };
}

/**
 * Borsa İstanbul endeksinin fromDate'i kapsayan (10 gün öncesinden başlayan) serisi; son nokta anlık değerdir.
 * Elde yeterli seri varsa büyük geçmiş dosyası yalnız yeni bir kapanış açıklandığında yeniden indirilir.
 */
export async function fetchBistIndex(
  code: string,
  fromDate: string,
  cached?: FxSeries,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<FxSeries> {
  if (WEB_DATA_BASE) return webBench(code, fetchFn);
  const url = (tur: string) => `${BIST_GRAPHIC}?veriTuru=${tur}&indexCode=${encodeURIComponent(code)}`;
  let live: ReturnType<typeof parseBistIndexCurrent> = null;
  try {
    const res = await fetchWithTimeout(fetchFn, url('current-before'));
    if (res.ok) live = parseBistIndexCurrent(await res.json());
  } catch {
    // Anlık değer gelmese de geçmişle devam edilir.
  }

  // fromDate tatile denk gelse de önceki kapanış bilinsin diye 10 gün öncesinden alınır.
  const start = new Date(Date.parse(fromDate) - 10 * 86_400_000).toISOString().slice(0, 10);
  const usable = cached && cached.dates.length > 0 && cached.dates[0] <= fromDate ? cached : undefined;
  const lastCached = usable?.dates[usable.dates.length - 1];
  let series: FxSeries | undefined = usable;
  if (!usable || (live?.before && lastCached! < live.before.date)) {
    try {
      const res = await fetchWithTimeout(fetchFn, url('endeks-graphic'), 30_000);
      if (res.ok) series = parseBistIndexHistory(await res.json(), start) ?? series;
    } catch {
      // Geçmiş inmezse eldeki seriyle devam edilir.
    }
  }
  // Borsa İstanbul'a ulaşılamazsa GitHub'ın saatte bir hazırladığı yayındaki seri
  if (!series || (live == null && lastCached != null && Date.now() - Date.parse(lastCached) > 4 * 86_400_000)) {
    try {
      const res = await fetchWithTimeout(fetchFn, `${PUBLIC_WEB_DATA}/bench.json`, 20_000);
      if (res.ok) {
        const s = ((await res.json()) as WebBenchFile).series?.[code];
        if (s && s.dates.length) return { ...s, fetchedAt: Date.now() };
      }
    } catch {
      // yedek de yoksa eldekiyle devam
    }
  }
  if (!series) throw new Error(`${code} endeks verisi alınamadı`);
  if (live?.before) series = withPoint(series, live.before);
  if (live?.current) series = withPoint(series, live.current);
  return { ...series, fetchedAt: Date.now() };
}

// ---------------------------------------------------------------------------
// TEFAS ve BES fon fiyatları: TEFAS'ın açık fon servisi (2026'da eski servisin yerine geldi; giriş
// gerektirmez). Tek istekte bir fon türündeki bütün fonların ya da tek fonun tarih aralığındaki günlük
// fiyatlarını verir. Anahtar: "TEFAS:YAT:<kod>" (yatırım fonu) ve "TEFAS:EMK:<kod>" (BES).

const TEFAS_API = 'https://www.tefas.gov.tr/api/funds/fonGnlBlgSiraliGetir';
export type TefasType = 'YAT' | 'EMK';
/** Bu kadar ya da daha az fon için fon başına küçük istek, fazlası için toplu istek. */
const TEFAS_PER_FUND_LIMIT = 12;
const TEFAS_TTL_MS = 30 * 60 * 1000;

interface TefasRow {
  code: string;
  date: string;
  price: number;
}

/** TEFAS yanıtındaki satırlar (fon kodu, tarih "YYYY-AA-GG", fiyat). */
export function parseTefasRows(json: unknown): TefasRow[] {
  const list = (json as { resultList?: unknown })?.resultList;
  if (!Array.isArray(list)) return [];
  const out: TefasRow[] = [];
  for (const r of list as { fonKodu?: unknown; tarih?: unknown; fiyat?: unknown }[]) {
    const price = Number(r?.fiyat);
    if (typeof r?.fonKodu !== 'string' || typeof r.tarih !== 'string' || !(price > 0)) continue;
    out.push({ code: r.fonKodu, date: r.tarih.slice(0, 10), price });
  }
  return out;
}

/** Her fonun son iki günü: son fiyat ve bir önceki günün fiyatı (günlük değişim için). */
export function tefasQuotes(rows: TefasRow[], type: TefasType, now: number = Date.now()): Record<string, RawQuote> {
  const byCode = new Map<string, TefasRow[]>();
  for (const r of rows) {
    const list = byCode.get(r.code);
    if (list) list.push(r);
    else byCode.set(r.code, [r]);
  }
  const out: Record<string, RawQuote> = {};
  for (const [code, list] of byCode) {
    list.sort((a, b) => (a.date < b.date ? 1 : -1));
    out[`TEFAS:${type}:${code}`] = { price: list[0].price, previousClose: list[1]?.price, fetchedAt: now };
  }
  return out;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '');

async function tefasPost(
  fetchFn: FetchLike,
  type: TefasType,
  code: string | null,
  from: Date,
  to: Date,
): Promise<TefasRow[]> {
  const body = {
    fonTipi: type,
    fonKodu: code,
    aramaMetni: null,
    fonTurKod: null,
    fonGrubu: null,
    sfonTurKod: null,
    fonTurAciklama: null,
    kurucuKod: null,
    basTarih: ymd(from),
    bitTarih: ymd(to),
    basSira: 1,
    bitSira: 100000,
    dil: 'TR',
    sFonTurKod: '',
    fonKod: '',
    fonGrup: '',
    fonUnvanTip: '',
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetchFn(TEFAS_API, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseTefasRows(await res.json());
  } finally {
    clearTimeout(timer);
  }
}

/** Bir günde bir türdeki bütün fonların fiyatları (web verisi için geçmiş toplarken). */
export function fetchTefasDay(
  type: TefasType,
  date: string,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<{ code: string; date: string; price: number }[]> {
  const d = new Date(`${date}T12:00:00Z`);
  return tefasPost(fetchFn, type, null, d, d);
}

const tefasBulkCache = new Map<TefasType, { at: number; data: Promise<Record<string, RawQuote>> }>();
/** Son işlem günlerini bulmak için sorulan, uzun süredir işlem gören büyük fonlar. */
const TEFAS_PROBES: Record<TefasType, string[]> = { YAT: ['TTE', 'AFT', 'AAL'], EMK: ['AE1', 'ABE', 'AH1'] };

/**
 * Bir türdeki bütün fonların son iki işlem günü fiyatı. Önce bir fonun son günleri sorulup son iki işlem
 * günü bulunur, sonra yalnız o iki günün bütün fiyatları istenir (tatil ve hafta sonları atlanır).
 */
function tefasBulk(type: TefasType, probe: string, fetchFn: FetchLike, now: Date): Promise<Record<string, RawQuote>> {
  const hit = tefasBulkCache.get(type);
  if (hit && Date.now() - hit.at < TEFAS_TTL_MS) return hit.data;
  const data = (async () => {
    let dates: string[] = [];
    // İstenen fon TEFAS'ta işlem görmüyorsa bilinen büyük fonlarla denenir.
    for (const code of [probe, ...TEFAS_PROBES[type].filter((c) => c !== probe)]) {
      const days = await tefasPost(fetchFn, type, code, new Date(now.getTime() - 14 * 86_400_000), now).catch(() => []);
      dates = [...new Set(days.map((r) => r.date))].sort().reverse();
      if (dates.length) break;
    }
    if (dates.length === 0) throw new Error('TEFAS fiyatı yok');
    const last = new Date(`${dates[0]}T00:00:00Z`);
    const prev = new Date(`${dates[1] ?? dates[0]}T00:00:00Z`);
    return tefasQuotes(await tefasPost(fetchFn, type, null, prev, last), type);
  })();
  tefasBulkCache.set(type, { at: Date.now(), data });
  data.catch(() => tefasBulkCache.delete(type));
  return data;
}

/** TEFAS ve BES fon fiyatları ("TEFAS:YAT:<kod>", "TEFAS:EMK:<kod>" anahtarlarıyla). */
export async function fetchTefasQuotes(
  keys: string[],
  fetchFn: FetchLike = fetch as unknown as FetchLike,
  now: Date = new Date(),
): Promise<Record<string, RawQuote>> {
  if (WEB_DATA_BASE) return webQuotes(keys, fetchFn);
  const groups = new Map<TefasType, string[]>();
  for (const k of keys) {
    const [, type, code] = k.split(':');
    if ((type !== 'YAT' && type !== 'EMK') || !code) continue;
    const list = groups.get(type);
    if (list) list.push(code);
    else groups.set(type, [code]);
  }
  const out: Record<string, RawQuote> = {};
  for (const [type, codes] of groups) {
    const unique = [...new Set(codes)];
    if (unique.length <= TEFAS_PER_FUND_LIMIT && !tefasBulkCache.has(type)) {
      // Portföydeki birkaç fon: fon başına son iki haftanın fiyatları (en fazla 4 istek aynı anda)
      const from = new Date(now.getTime() - 14 * 86_400_000);
      for (let i = 0; i < unique.length; i += 4) {
        const part = unique.slice(i, i + 4);
        const settled = await Promise.allSettled(part.map((c) => tefasPost(fetchFn, type, c, from, now)));
        settled.forEach((r) => {
          if (r.status === 'fulfilled') Object.assign(out, tefasQuotes(r.value, type));
        });
      }
    } else {
      const all = await tefasBulk(type, unique[0], fetchFn, now);
      for (const c of unique) {
        const k = `TEFAS:${type}:${c}`;
        if (all[k]) out[k] = all[k];
      }
    }
  }
  return out;
}

/** Bir türdeki bütün fonların fiyatı (web sürümünün saatlik verisi için). */
export async function fetchAllTefasQuotes(
  type: TefasType,
  probe: string,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<Record<string, RawQuote>> {
  return tefasBulk(type, probe, fetchFn, new Date());
}

// ---------------------------------------------------------------------------
// Bedelsiz/bölünme ve temettü kayıtları
//  • BIST: İş Yatırım şirket kartının sermaye artırımı ve temettü listesi (resmi kayıtlar; temettünün
//    stopaj sonrası net tutarı dahil)
//  • ABD hisse ve ETF: Yahoo'nun bölünme ve temettü olayları (temettüden kaynakta %20 vergi düşülür)

const ISY_ACTIONS =
  'https://www.isyatirim.com.tr/_layouts/15/IsYatirim.Website/StockInfo/CompanyInfoAjax.aspx/GetSermayeArttirimlari';
/** ABD temettülerinden Türkiye'de yaşayanlar için kaynakta kesilen vergi (ABD–Türkiye anlaşması). */
export const US_DIVIDEND_WITHHOLDING = 0.2;
/** BIST temettüsünde net tutar verilmemişse uygulanan stopaj. */
const BIST_STOPAJ = 0.15;

/** Aynı güne düşen kayıtları birleştirir: bölünmeler çarpılır, temettüler toplanır. */
function mergeActions(list: CorporateAction[]): CorporateAction[] {
  const byDate = new Map<string, CorporateAction>();
  for (const a of list) {
    const cur = byDate.get(a.date) ?? { date: a.date };
    if (a.split) cur.split = (cur.split ?? 1) * a.split;
    if (a.dividend) cur.dividend = (cur.dividend ?? 0) + a.dividend;
    byDate.set(a.date, cur);
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** İş Yatırım sermaye artırımı/temettü yanıtı → bedelsiz çarpanı ve pay başına net temettü (TL). */
export function parseIsyatirimActions(json: unknown): CorporateAction[] {
  const d = (json as { d?: unknown })?.d;
  let list: unknown;
  try {
    list = typeof d === 'string' ? JSON.parse(d) : d;
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const out: CorporateAction[] = [];
  for (const x of list as Record<string, unknown>[]) {
    const ms = Number(x.SHHE_TARIH);
    if (!(ms > Date.UTC(1990, 0, 1))) continue;
    const date = new Date(ms).toISOString().slice(0, 10);
    // Bedelsiz: iç kaynak + temettüden + birleşmeden bedelsiz oranları (%); bedelli ödemeli olduğu için yok sayılır.
    const bz =
      (Number(x.SHHE_BDSZ_IK_ORAN) || 0) + (Number(x.SHHE_BDSZ_TM_ORAN) || 0) + (Number(x.SHHE_BDSZ_BU_ORAN) || 0);
    // Temettü oranı 1 TL nominal pay başına yüzde: %42,76 → 0,4276 TL
    const net = Number(x.SHHE_NAKIT_TM_ORAN_NET) || 0;
    const gross = Number(x.SHHE_NAKIT_TM_ORAN) || 0;
    const dividend = net > 0 ? net / 100 : gross > 0 ? (gross / 100) * (1 - BIST_STOPAJ) : 0;
    const action: CorporateAction = { date };
    if (bz > 0) action.split = 1 + bz / 100;
    if (dividend > 0) action.dividend = dividend;
    if (action.split || action.dividend) out.push(action);
  }
  return mergeActions(out);
}

export async function fetchBistActions(
  code: string,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<CorporateAction[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetchFn(ISY_ACTIONS, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json; charset=UTF-8', Accept: 'application/json' },
      body: JSON.stringify({
        hisseKodu: code,
        hisseTanimKodu: '',
        yil: 0,
        zaman: 'HEPSI',
        endeksKodu: '09',
        sektorKodu: '',
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseIsyatirimActions(await res.json());
  } finally {
    clearTimeout(timer);
  }
}

/** Web verisindeki BIST bedelsiz/temettü kayıtları (GitHub Actions günde bir İş Yatırım'dan toplar). */
export interface WebActionsFile {
  generatedAt: number;
  actions: Record<string, CorporateAction[]>;
}

export async function fetchWebBistActions(
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<Record<string, CorporateAction[]>> {
  if (!WEB_DATA_BASE) throw new Error('Web verisi yok');
  return (await webJson<WebActionsFile>('actions/bist.json', fetchFn)).actions ?? {};
}

/**
 * Yahoo bölünme ve temettü olayları. Yahoo eski temettüleri sonraki bölünmelere göre küçülttüğü için
 * tutar o günün pay sayısına geri çevrilir; kaynakta kesilen vergi düşülür.
 */
export function parseYahooActions(json: unknown, withholding = US_DIVIDEND_WITHHOLDING): CorporateAction[] {
  const events = (
    json as {
      chart?: {
        result?: {
          events?: {
            splits?: Record<string, { date?: number; numerator?: number; denominator?: number }>;
            dividends?: Record<string, { date?: number; amount?: number }>;
          };
        }[];
      };
    }
  )?.chart?.result?.[0]?.events;
  if (!events) return [];
  const day = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 10);
  const splits: CorporateAction[] = [];
  for (const s of Object.values(events.splits ?? {})) {
    const ratio = Number(s.numerator) / Number(s.denominator);
    if (s.date && ratio > 0 && Number.isFinite(ratio) && ratio !== 1) splits.push({ date: day(s.date), split: ratio });
  }
  const out: CorporateAction[] = [...splits];
  for (const d of Object.values(events.dividends ?? {})) {
    const amount = Number(d.amount);
    if (!d.date || !(amount > 0)) continue;
    const date = day(d.date);
    const later = splits.filter((s) => s.date > date).reduce((f, s) => f * s.split!, 1);
    out.push({ date, dividend: amount * later * (1 - withholding) });
  }
  return mergeActions(out);
}

export async function fetchYahooActions(
  symbol: string,
  fromDate: string,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<CorporateAction[]> {
  const p1 = Math.floor(Date.parse(fromDate) / 1000) - 7 * 86400;
  const p2 = Math.floor(Date.now() / 1000) + 86400;
  const path = `/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${p1}&period2=${p2}&interval=1d&events=div%2Csplits`;
  let lastError: unknown;
  for (const host of HOSTS) {
    try {
      const res = await fetchWithTimeout(fetchFn, host + path, 20_000);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseYahooActions(await res.json());
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}
