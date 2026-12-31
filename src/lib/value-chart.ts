import { assetCurrency, assetKey, commodityInfo, isTryCash, priceFactor, TROY_OUNCE_GRAMS } from './assets';
import { BENCH_SYMBOLS, type BenchKey, type BenchSeries, txAmountTry } from './benchmarks';
import { applySplits, corporateEvents } from './corporate';
import { historySymbolFor, type PriceHistory } from './history';
import { FxRates, rateOn, resolveAssetQuote, sortTransactions } from './portfolio';
import type { CorporateAction, DisplayCurrency, FxHistory, FxSeries, RawQuote, Transaction } from './types';

/**
 * Portföy değeri grafiği: her gün elde olan miktar × o günün kapanışı (kendi kuruyla seçili para birimine
 * çevrilmiş). Yanında "yatırılan para" (alışlar − satışlar, işlem günündeki kurla) ve aynı paralar aynı
 * günlerde ölçütlere yatırılsaydı oluşacak değer çizgileri.
 *
 * Geçmiş fiyatı olmayan günlerde (eurobond, elle fiyatlananlar, CoinGecko'nun 365 günü öncesi…) son
 * işlem fiyatı kullanılır; son nokta her zaman güncel fiyattır (ana sayfadaki toplamla aynı).
 * Alınan nakit temettüler ödendikleri gün nakit olarak değere eklenir (o günün kuruyla; ana sayfadaki kâr/zarar
 * gibi). Ölçütlerden BIST 100 ve S&P 500 temettüler dahil getiri endeksleridir.
 */

export interface ValueChart {
  dates: string[];
  value: number[];
  invested: number[];
  bench: Partial<Record<BenchKey, number[]>>;
  /** Geçmiş fiyatı bulunamayıp işlem fiyatlarıyla çizilen varlıklar. */
  approximated: string[];
}

const DAY = 86_400_000;
const MAX_POINTS = 420;
const STALE_DAYS = 10;

const toDay = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY;
const fromDay = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

/** En eski işlemden bugüne tarih noktaları: uzun dönemlerde seyreltilir; işlem günleri ve bugün hep var. */
export function chartDates(transactions: Transaction[], today: string, maxPoints = MAX_POINTS): string[] {
  if (transactions.length === 0) return [];
  const first = toDay(transactions.reduce((m, t) => (t.date < m ? t.date : m), transactions[0].date));
  const last = toDay(today);
  const step = Math.max(1, Math.ceil((last - first) / maxPoints));
  const set = new Set<number>();
  for (let d = first; d <= last; d += step) set.add(d);
  for (const t of transactions) set.add(toDay(t.date));
  // Yıllık getiriler (ve bu yılın getirisi) için her yılın son günü hep var
  for (let y = Number(fromDay(first).slice(0, 4)); y < Number(today.slice(0, 4)); y++) {
    const yearEnd = toDay(`${y}-12-31`);
    if (yearEnd > first) set.add(yearEnd);
  }
  set.add(last);
  return [...set]
    .filter((d) => d <= last)
    .sort((a, b) => a - b)
    .map(fromDay);
}

interface BenchFn {
  key: BenchKey;
  /** O günün endeks değeri (TL). */
  on: (date: string) => number | undefined;
  now: number;
}

function lastPoint(s: FxSeries | undefined) {
  return s && s.dates.length ? { date: s.dates[s.dates.length - 1], value: s.rates[s.rates.length - 1] } : undefined;
}

function benchFns(
  earliest: string,
  today: string,
  raw: Record<string, RawQuote>,
  fx: FxRates,
  bench: BenchSeries,
): BenchFn[] {
  const out: BenchFn[] = [];
  const tr = bench.XU100TR;
  const trLast = lastPoint(tr);
  const staleBefore = fromDay(toDay(today) - STALE_DAYS);
  if (tr && trLast && tr.dates[0] <= earliest && trLast.date >= staleBefore) {
    out.push({ key: 'bist100', on: (d) => rateOn(tr, d), now: trLast.value });
  }
  const sp = bench['^SP500TR'];
  const spNow = raw[BENCH_SYMBOLS.sp500tr]?.price ?? lastPoint(sp)?.value;
  const usdNow = fx.now('USD');
  if (sp && spNow && usdNow) {
    out.push({
      key: 'sp500tr',
      on: (d) => {
        const p = rateOn(sp, d);
        const r = fx.on('USD', d);
        return p != null && r != null ? p * r : undefined;
      },
      now: spNow * usdNow,
    });
  }
  const gold = bench['GC=F'];
  const goldNow = raw[BENCH_SYMBOLS.gold]?.price ?? lastPoint(gold)?.value;
  if (gold && goldNow && usdNow) {
    out.push({
      key: 'gold',
      on: (d) => {
        const p = rateOn(gold, d);
        const r = fx.on('USD', d);
        return p != null && r != null ? p * r : undefined;
      },
      now: goldNow * usdNow,
    });
  }
  const cpi = bench.CPI;
  const cpiLast = lastPoint(cpi);
  if (cpi && cpiLast) {
    // Son açıklanan aydan sonrası için enflasyon bilinmiyor: son değerde kalır
    out.push({ key: 'cpi', on: (d) => rateOn(cpi, `${d.slice(0, 7)}-01`), now: cpiLast.value });
  }
  const mmf = bench.MMF;
  const mmfLast = lastPoint(mmf);
  if (mmf && mmfLast && mmf.dates[0] <= earliest) {
    out.push({ key: 'mmf', on: (d) => rateOn(mmf, d), now: mmfLast.value });
  }
  return out;
}

export function buildValueChart(input: {
  transactions: Transaction[];
  raw: Record<string, RawQuote>;
  manualPrices: Record<string, number>;
  fxHistory: FxHistory;
  priceHistory: PriceHistory;
  actionsByKey: Record<string, CorporateAction[]>;
  bench: BenchSeries;
  currency: DisplayCurrency;
  today: string;
}): ValueChart | null {
  const { transactions, raw, manualPrices, fxHistory, priceHistory, actionsByKey, bench, currency, today } = input;
  if (transactions.length === 0) return null;
  const fx = new FxRates(raw, fxHistory);
  const dates = chartDates(transactions, today);
  const n = dates.length;
  const value = new Array<number>(n).fill(0);
  const invested = new Array<number>(n).fill(0);
  const approximated: string[] = [];
  const toCur = (amount: number, native: Parameters<FxRates['on']>[0], date: string) => {
    if (native === currency) return amount;
    const a = date >= today ? fx.now(native) : fx.on(native, date);
    const b = date >= today ? fx.now(currency) : fx.on(currency, date);
    return a != null && b != null && b > 0 ? (amount * a) / b : undefined;
  };

  // Varlık başına
  const groups = new Map<string, Transaction[]>();
  for (const t of transactions) {
    const k = assetKey(t.kind, t.symbol);
    const g = groups.get(k);
    if (g) g.push(t);
    else groups.set(k, [t]);
  }
  for (const [key, list] of groups) {
    const { kind, symbol } = list[0];
    const native = assetCurrency(kind, symbol);
    const factor = priceFactor(kind);
    const actions = actionsByKey[key] ?? [];
    const txs = applySplits(sortTransactions(list), actions);
    // Alınan temettüler: ödendiği gün seçili para birimine çevrilip o günden sonra değere eklenir
    const dividends = corporateEvents(sortTransactions(list), actions)
      .dividends.map((dv) => ({ date: dv.date, amount: toCur(dv.amount, native, dv.date) ?? 0 }))
      .filter((dv) => dv.amount > 0);
    let dq = 0;
    let received = 0;
    const hs = historySymbolFor(kind, symbol);
    const series = hs ? priceHistory[hs] : undefined;
    const metal = kind === 'metal' ? commodityInfo(symbol) : undefined;
    const current = resolveAssetQuote(kind, symbol, raw, manualPrices)?.price;
    if (!series && kind !== 'other' && !isTryCash(kind, symbol)) approximated.push(symbol);
    let qty = 0;
    let lastTxPrice = txs[0].price;
    let p = 0;
    for (let i = 0; i < n; i++) {
      const d = dates[i];
      while (dq < dividends.length && dividends[dq].date <= d) received += dividends[dq++].amount;
      value[i] += received;
      while (p < txs.length && txs[p].date <= d) {
        const t = txs[p];
        qty = t.side === 'buy' ? qty + t.quantity : Math.max(0, qty - t.quantity);
        lastTxPrice = t.price;
        p++;
      }
      if (qty <= 0) continue;
      let price: number | undefined;
      if (d >= today && current != null) price = current;
      else if (series && d >= series.dates[0]) {
        const c = rateOn(series, d);
        if (c != null && metal) {
          if (metal.currency === 'USD') price = c;
          else {
            const usd = fx.on('USD', d);
            price = usd != null ? c * usd * (metal.unit === 'gram' ? 1 / TROY_OUNCE_GRAMS : 1) : undefined;
          }
        } else price = c;
      }
      price ??= lastTxPrice;
      const v = toCur(qty * factor * price, native, d);
      if (v != null) value[i] += v;
    }
  }

  // Yatırılan para ve ölçütler: işlem günlerindeki tutarlarla
  const sorted = sortTransactions(transactions);
  const fns = benchFns(sorted[0].date, today, raw, fx, bench);
  const units: Record<string, number> = {};
  const bench_: Partial<Record<BenchKey, number[]>> = {};
  for (const f of fns) {
    units[f.key] = 0;
    bench_[f.key] = new Array<number>(n).fill(0);
  }
  const broken = new Set<BenchKey>();
  let cum = 0;
  let p = 0;
  for (let i = 0; i < n; i++) {
    const d = dates[i];
    while (p < sorted.length && sorted[p].date <= d) {
      const t = sorted[p];
      const native = assetCurrency(t.kind, t.symbol);
      const amt = toCur(t.quantity * t.price * priceFactor(t.kind), native, t.date);
      if (amt != null) cum += t.side === 'buy' ? amt : -amt;
      const tl = txAmountTry(t, fx);
      for (const f of fns) {
        const idx = f.on(t.date);
        if (tl == null || idx == null || idx <= 0) {
          broken.add(f.key);
          continue;
        }
        units[f.key] = t.side === 'buy' ? units[f.key] + tl / idx : Math.max(0, units[f.key] - tl / idx);
      }
      p++;
    }
    invested[i] = cum;
    for (const f of fns) {
      const idx = d >= today ? f.now : f.on(d);
      const tlValue = idx != null ? units[f.key] * idx : undefined;
      const v = tlValue != null ? toCur(tlValue, 'TRY', d) : undefined;
      bench_[f.key]![i] = v ?? (i > 0 ? bench_[f.key]![i - 1] : 0);
    }
  }
  for (const k of broken) delete bench_[k];

  return { dates, value, invested, bench: bench_, approximated };
}

/** Grafikte görünen dönem: son N gün (ya da hepsi). */
export function sliceFrom(chart: ValueChart, days: number | null): number {
  if (days == null) return 0;
  const start = fromDay(toDay(chart.dates[chart.dates.length - 1]) - days);
  const i = chart.dates.findIndex((d) => d >= start);
  return Math.max(0, i);
}

export interface PeriodGain {
  gain: number;
  pct: number;
  days: number;
  /** Portföy bu dönemin içinde başladıysa ilk günü (getiri o günden sayılır). */
  from?: string;
}

/**
 * Bir dönemin getirisi, grafik serilerinden: kazanç = değerdeki artış − dönemde yatırılan net para (değer alınan
 * temettüleri de içerir). Yüzde, Modified Dietz yöntemiyle: dönem başındaki değer + dönem içindeki para
 * giriş-çıkışları, dönemde kaldıkları süreyle ağırlıklandırılarak. Başlangıç `startKey`'den önceki son nokta
 * (yoksa portföy bu dönemde başlamıştır: ilk işlem gününden sayılır), bitiş `endKey`'e kadarki son nokta.
 */
function dietz(chart: ValueChart, startKey: string, endKey: string): PeriodGain | null {
  const { dates, value, invested } = chart;
  let e = -1;
  for (let i = 0; i < dates.length; i++) if (dates[i] <= endKey) e = i;
  let s = -1;
  for (let i = 0; i < dates.length; i++) if (dates[i] < startKey) s = i;
  if (e < 0 || s >= e) return null;
  const v0 = s >= 0 ? value[s] : 0;
  const inv0 = s >= 0 ? invested[s] : 0;
  const startDay = s >= 0 ? toDay(dates[s]) : toDay(dates[0]) - 1;
  const endDay = toDay(dates[e]);
  const span = Math.max(1, endDay - startDay);
  let weighted = 0;
  let prev = inv0;
  for (let i = s + 1; i <= e; i++) {
    const flow = invested[i] - prev;
    prev = invested[i];
    if (flow !== 0) weighted += flow * ((endDay - toDay(dates[i])) / span);
  }
  const gain = value[e] - v0 - (invested[e] - inv0);
  const base = v0 + weighted;
  if (!(base > 0)) return null;
  return { gain, pct: (gain / base) * 100, days: Math.round(endDay - startDay), ...(s < 0 ? { from: dates[0] } : {}) };
}

/**
 * Bu yılın getirisi (yılbaşından bugüne; her 1 Ocak'ta sıfırlanır). Portföy bu yıl başladıysa ilk işlem
 * gününden sayılır.
 */
export function yearToDate(chart: ValueChart | null, today: string): PeriodGain | null {
  if (!chart || chart.dates.length < 2) return null;
  return dietz(chart, `${today.slice(0, 4)}-01-01`, chart.dates[chart.dates.length - 1]);
}

/**
 * Takvim yılı getirileri (1 Ocak – 31 Aralık), yeniden eskiye. Bu yıl da (bugüne kadar) `current` işaretiyle
 * başta yer alır; biten yıllar o yılın son günündeki değerlerle sabittir.
 */
export function calendarYearReturns(
  chart: ValueChart | null,
  today: string,
): (PeriodGain & { year: number; current: boolean })[] {
  if (!chart || chart.dates.length < 2) return [];
  const thisYear = Number(today.slice(0, 4));
  const out: (PeriodGain & { year: number; current: boolean })[] = [];
  for (let y = Number(chart.dates[0].slice(0, 4)); y <= thisYear; y++) {
    const r = y === thisYear ? yearToDate(chart, today) : dietz(chart, `${y}-01-01`, `${y}-12-31`);
    if (r) out.push({ ...r, year: y, current: y === thisYear });
  }
  return out.reverse();
}
