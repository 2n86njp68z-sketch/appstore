/**
 * Veri kaynakları sağlık kontrolü: uygulamanın telefonda kullandığı her kaynağı, uygulamanın kendi fiyat çekme
 * koduyla dener ve verinin güncel olup olmadığına bakar. Sonuç Markdown tablo olarak yazılır; çalışmayan
 * (❌) bir kaynak varsa çıkış kodu 1 olur.
 *
 * Kullanım: NODE_USE_ENV_PROXY=1 npx tsx scripts/health-check.ts
 */
import { fetchGrafikCatalog } from '../src/lib/grafik';
import { fetchGrafikDaily } from '../src/lib/grafik-data';
import {
  fetchAllTefasQuotes,
  fetchBistActions,
  fetchBistIndex,
  fetchCoinGecko,
  fetchEurobondQuotes,
  fetchHistory,
  fetchQuotesBatched,
  fetchTurkeyCpi,
  fetchYahooActions,
  PUBLIC_WEB_DATA,
  type WebBenchFile,
  type WebQuotesFile,
} from '../src/lib/prices';
import type { FxSeries } from '../src/lib/types';
import { hasBayramDates, isClosedDay, trHoliday } from './tr-holidays';

type Status = 'ok' | 'warn' | 'fail';
interface Result {
  name: string;
  status: Status;
  detail: string;
}

const ICON: Record<Status, string> = { ok: '✅', warn: '⚠️', fail: '❌' };
const DAY = 86_400_000;
const now = new Date();
// İstanbul saati (UTC+3)
const ist = new Date(now.getTime() + 3 * 3600_000);
const istDay = ist.getUTCDay();
const weekend = istDay === 0 || istDay === 6;
const istHour = ist.getUTCHours();
const istDate = ist.toISOString().slice(0, 10);
// Resmi tatil (tam gün: piyasalar ve bankalar kapalı; yarım gün: öğleden sonra kapalı)
const holiday = trHoliday(istDate);
const closedToday = isClosedDay(istDate);
// Borsa İstanbul ve Ziraat eurobond tablosu iş günlerinde gün içinde canlı (yarım günlerde öğlene kadar)
const marketHours = !closedToday && istHour >= 10 && istHour < (holiday?.half ? 12 : 18);

/** Son iş günü sayısına göre gecikme (hafta sonu ve resmi tatiller atlanır). */
function businessDaysSince(date: string): number {
  let d = new Date(`${date}T12:00:00Z`);
  const today = new Date(`${ist.toISOString().slice(0, 10)}T12:00:00Z`);
  let n = 0;
  while (d < today) {
    d = new Date(d.getTime() + DAY);
    if (!isClosedDay(d.toISOString().slice(0, 10))) n++;
  }
  return n;
}

const lastDate = (s: FxSeries | undefined) => (s && s.dates.length ? s.dates[s.dates.length - 1] : undefined);

async function check(name: string, fn: () => Promise<Omit<Result, 'name'>>): Promise<Result> {
  const timeout = new Promise<Omit<Result, 'name'>>((resolve) =>
    setTimeout(() => resolve({ status: 'fail', detail: 'zaman aşımı (60 sn)' }), 60_000),
  );
  try {
    return { name, ...(await Promise.race([fn(), timeout])) };
  } catch (e) {
    return { name, status: 'fail', detail: e instanceof Error ? e.message : String(e) };
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 429 (çok fazla istek) gelirse biraz bekleyip iki kez daha dener. */
async function retry429<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= 2 || !(e instanceof Error) || !e.message.includes('429')) throw e;
      await sleep(8000 * (i + 1));
    }
  }
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

const hoursAgo = (ms: number) => (now.getTime() - ms) / 3_600_000;

/** Yahoo aynı anda çok istek gelince 429 veriyor: Yahoo kontrolleri sırayla, aralarında bekleyerek yapılır. */
const yahooChecks: (() => Promise<Result>)[] = [
  () =>
    check('Yahoo Finance: anlık fiyatlar (BIST, ABD, ETF, döviz, emtia, S&P 500 TR)', async () => {
      const syms = ['THYAO.IS', 'ASELS.IS', 'AAPL', 'VOO', 'USDTRY=X', 'EURTRY=X', 'GC=F', 'SI=F', 'BZ=F', '^SP500TR'];
      const q = await fetchQuotesBatched(syms);
      const missing = syms.filter((s) => !(q[s]?.price > 0));
      if (missing.length === syms.length) return { status: 'fail', detail: 'hiçbir fiyat gelmedi' };
      if (missing.length) return { status: 'warn', detail: `gelmeyen: ${missing.join(', ')}` };
      return {
        status: 'ok',
        detail: `${syms.length}/${syms.length} fiyat (ör. THYAO ${q['THYAO.IS'].price}, USD/TRY ${q['USDTRY=X'].price})`,
      };
    }),
  () =>
    check('Yahoo Finance: fiyat geçmişi', async () => {
      const h = await retry429(() => fetchHistory('THYAO.IS', '1mo'));
      const last = lastDate(h);
      if (!last) return { status: 'fail', detail: 'boş seri' };
      const lag = businessDaysSince(last);
      return { status: lag > 2 ? 'warn' : 'ok', detail: `son gün ${last}${lag > 2 ? ` (${lag} iş günü eski)` : ''}` };
    }),
  () =>
    check('Yahoo Finance: ABD temettü/bölünme', async () => {
      const a = await fetchYahooActions('AAPL', '2024-01-01');
      return a.length
        ? { status: 'ok', detail: `${a.length} kayıt (AAPL)` }
        : { status: 'warn', detail: 'kayıt gelmedi' };
    }),
];

const otherChecks: Promise<Result>[] = [
  check('CoinGecko: kripto', async () => {
    const q = await retry429(() => fetchCoinGecko(['bitcoin', 'ethereum', 'solana']));
    const n = Object.values(q).filter((v) => v.price > 0).length;
    if (n === 0) return { status: 'warn', detail: 'gelmedi (uygulama Yahoo yedeğine düşer)' };
    return { status: 'ok', detail: `${n}/3 coin (BTC ${q['CG:bitcoin']?.price ?? '—'} $)` };
  }),
  check('Ziraat Bankası: eurobond (canlı)', async () => {
    const keys = ['EB:US900123DF45', 'EB:US900123AL40', 'EB:XS2361850527'];
    const q = await fetchEurobondQuotes(keys, undefined, { fallback: false }).catch(
      () => ({}) as Record<string, never>,
    );
    const n = Object.keys(q).length;
    if (n > 0) return { status: 'ok', detail: `${n}/${keys.length} eurobond fiyatı` };
    // Gece, hafta sonu ve resmi tatilde tablo sıfırlanır: uygulama kaydedilen son fiyatları kullanır
    if (marketHours)
      return { status: 'warn', detail: 'mesai saatinde fiyat yok (uygulama kaydedilen son fiyatlara düşüyor)' };
    return {
      status: 'ok',
      detail: `${holiday && !weekend ? `resmi tatil (${holiday.name})` : 'mesai dışı'}: tablo sıfır (beklenen; kaydedilen son fiyatlar kullanılıyor)`,
    };
  }),
  check('TEFAS: yatırım fonları', async () => {
    const q = await fetchAllTefasQuotes('YAT', 'AFT');
    const n = Object.keys(q).length;
    return n > 100 ? { status: 'ok', detail: `${n} fon` } : { status: n ? 'warn' : 'fail', detail: `${n} fon geldi` };
  }),
  check('TEFAS: BES fonları', async () => {
    const q = await fetchAllTefasQuotes('EMK', 'AE1');
    const n = Object.keys(q).length;
    return n > 50 ? { status: 'ok', detail: `${n} fon` } : { status: n ? 'warn' : 'fail', detail: `${n} fon geldi` };
  }),
  check('Borsa İstanbul: BIST 100 getiri endeksi', async () => {
    const s = await fetchBistIndex('XU100_CFNNTLTL', `${ist.getUTCFullYear() - 1}-01-01`);
    const last = lastDate(s);
    if (!last) return { status: 'fail', detail: 'boş seri' };
    const lag = businessDaysSince(last);
    return { status: lag > 2 ? 'warn' : 'ok', detail: `son gün ${last}${lag > 2 ? ` (${lag} iş günü eski)` : ''}` };
  }),
  check('TCMB: TÜFE (enflasyon)', async () => {
    const s = await fetchTurkeyCpi(ist.getUTCFullYear() - 2);
    const last = lastDate(s);
    if (!last) return { status: 'fail', detail: 'boş seri' };
    const months =
      (ist.getUTCFullYear() - Number(last.slice(0, 4))) * 12 + ist.getUTCMonth() + 1 - Number(last.slice(5, 7));
    return { status: months > 2 ? 'warn' : 'ok', detail: `son ay ${last.slice(0, 7)}` };
  }),
  check('İş Yatırım: BIST temettü ve sermaye artırımları', async () => {
    const a = await fetchBistActions('THYAO');
    return a.length
      ? { status: 'ok', detail: `${a.length} kayıt (THYAO)` }
      : { status: 'warn', detail: 'kayıt gelmedi' };
  }),
  check('GENIUS web verisi (yedek fiyatlar, saatlik)', async () => {
    const q = await getJson<WebQuotesFile>(`${PUBLIC_WEB_DATA}/quotes.json`);
    const age = hoursAgo(q.generatedAt);
    const eb = Object.keys(q.quotes).filter((k) => k.startsWith('EB:')).length;
    // Hafta sonu ve tatilde günde bir güncellenir (hafta sonu bilerek; tatilde hafta içi düzeni sürer)
    const limit = weekend ? 30 : 3;
    return {
      status: age > limit ? 'warn' : 'ok',
      detail: `${Object.keys(q.quotes).length} fiyat, ${eb} eurobond · ${age.toFixed(1)} saat önce güncellendi`,
    };
  }),
  check('GENIUS web verisi: endeksler (BIST 100 getiri, TÜFE)', async () => {
    const b = await getJson<WebBenchFile>(`${PUBLIC_WEB_DATA}/bench.json`);
    const tr = lastDate(b.series.XU100_CFNNTLTL);
    const cpi = lastDate(b.series.CPI);
    const ok = tr && cpi;
    return {
      status: ok ? 'ok' : 'warn',
      detail: `BIST 100 getiri son gün ${tr ?? '—'}, TÜFE son ay ${cpi?.slice(0, 7) ?? '—'}`,
    };
  }),
  check('Grafik sitesi: katalog ve fiyat geçmişi', async () => {
    const cat = await fetchGrafikCatalog();
    const d = await fetchGrafikDaily('THYAO.IS');
    const last = d.k[d.k.length - 1];
    const lag = businessDaysSince(last);
    return {
      status: lag > 2 ? 'warn' : 'ok',
      detail: `${cat.size} sembol; THYAO son gün ${last}${lag > 2 ? ` (${lag} iş günü eski)` : ''}`,
    };
  }),
  check('Grafik sitesi: TEFAS fon geçmişi (para piyasası ölçütü TI1)', async () => {
    const d = await fetchGrafikDaily('TI1.TEFAS');
    const last = d.k[d.k.length - 1];
    const lag = businessDaysSince(last);
    return {
      status: lag > 3 ? 'warn' : 'ok',
      detail: `TI1 ${d.k[0]} → ${last}${lag > 3 ? ` (${lag} iş günü eski)` : ''}`,
    };
  }),
];

async function main() {
  const yahoo: Result[] = [];
  for (const run of yahooChecks) {
    yahoo.push(await run());
    await sleep(3000);
  }
  const results = [...yahoo, ...(await Promise.all(otherChecks))];
  const fails = results.filter((r) => r.status === 'fail').length;
  const warns = results.filter((r) => r.status === 'warn').length;
  const dayNote = [
    weekend && 'hafta sonu',
    holiday && `resmi tatil: ${holiday.name}${holiday.half ? ' (yarım gün)' : ''}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const stamp = `${ist.toISOString().slice(0, 16).replace('T', ' ')} (İstanbul)${dayNote ? ` · ${dayNote}` : ''}`;

  console.log(`## GENIUS veri kaynakları · ${stamp}\n`);
  console.log(
    fails || warns
      ? `**${results.length - fails - warns} çalışıyor, ${warns} uyarı, ${fails} çalışmıyor.**\n`
      : `**${results.length} kaynağın hepsi çalışıyor.**\n`,
  );
  console.log('| | Kaynak | Sonuç |\n|---|---|---|');
  for (const r of results) console.log(`| ${ICON[r.status]} | ${r.name} | ${r.detail.replace(/\|/g, '/')} |`);
  if (!hasBayramDates(ist.getUTCFullYear()))
    console.log(
      `\nNot: ${ist.getUTCFullYear()} yılının Ramazan ve Kurban bayramı tarihleri scripts/tr-holidays.ts'e eklenmemiş (Borsa İstanbul'un tatil duyurusundan eklenmeli).`,
    );
  process.exit(fails ? 1 : 0);
}

void main();
