import { assetCurrency, priceFactor } from './assets';
import { FxRates, rateOn, sortTransactions } from './portfolio';
import type { DisplayCurrency, FxHistory, FxSeries, RawQuote, Transaction } from './types';

/**
 * Karşılaştırma ölçütleri:
 * - BIST 100 getiri endeksi (XU100_CFNNTLTL, temettüler dahil; Borsa İstanbul'dan). Alınamazsa
 *   Yahoo'daki fiyat endeksine (XU100.IS, temettüler hariç) düşülür.
 * - S&P 500 Total Return (^SP500TR, temettüler dahil; TL'ye günlük kurla çevrilir)
 * - Altın (ons altın vadeli kontratı GC=F, TL'ye günlük kurla; altın getiri dağıtmadığı için fiyat getirisi
 *   toplam getiriye eşittir)
 * - TÜİK TÜFE (aylık endeks; paranın satın alma gücü)
 * - TCMB politika faizi (mevduata yakın bir ölçü: para o günlerin politika faiziyle, brüt ve aylık bileşik
 *   değerlenseydi)
 */
export type BenchKey = 'bist100' | 'sp500tr' | 'gold' | 'cpi' | 'rate';

export const BENCH_SYMBOLS = { bist100: 'XU100.IS', sp500tr: '^SP500TR', gold: 'GC=F' } as const;
export const BENCH_KEYS: BenchKey[] = ['bist100', 'sp500tr', 'gold', 'cpi', 'rate'];

/**
 * Endeks geçmişleri: "XU100TR" (BIST 100 getiri endeksi, son nokta anlık değer), "XU100.IS", "^SP500TR"
 * "GC=F" (günlük), "CPI" (aylık, tarih = ayın 1'i) ve "POLICY" (politika faizi kararları: tarih = yürürlük günü,
 * değer = yıllık %).
 */
export type BenchSeries = Partial<Record<'XU100TR' | 'XU100.IS' | '^SP500TR' | 'GC=F' | 'CPI' | 'POLICY', FxSeries>>;

const DAY_MS = 86_400_000;
const dayOf = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;

/**
 * Politika faizi kararlarından faiz endeksi: ilk karar günü 100; her gün o gün geçerli yıllık faizle büyür
 * (brüt, aylık bileşik: yıllık %r'de bir yılda (1 + r/1200)^12 kat). İlk karardan önceki günler için undefined.
 */
export function rateIndex(steps: FxSeries | undefined): ((date: string) => number | undefined) | undefined {
  if (!steps || steps.dates.length === 0) return undefined;
  const days = steps.dates.map(dayOf);
  const lnDaily = steps.rates.map((r) => (12 / 365) * Math.log(1 + r / 1200));
  const cum = [0];
  for (let i = 1; i < days.length; i++) cum.push(cum[i - 1] + (days[i] - days[i - 1]) * lnDaily[i - 1]);
  return (date: string) => {
    const d = dayOf(date);
    if (!(d >= days[0])) return undefined;
    let lo = 0;
    let hi = days.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (days[mid] <= d) lo = mid;
      else hi = mid - 1;
    }
    return 100 * Math.exp(cum[lo] + (d - days[lo]) * lnDaily[lo]);
  };
}

/** Getiri endeksi serisi bu kadar gündür güncellenmediyse fiyat endeksine düşülür (uzun bayram tatili payı). */
const STALE_DAYS = 10;

export interface BenchmarkResult {
  key: BenchKey;
  /** Aynı günlerde aynı TL tutarlarla bu ölçüt alınsaydı bugünkü değeri (TL). */
  value: number;
  /** Portföyün bugünkü değeri (TL). */
  portfolioValue: number;
  /** Portföy bu ölçüte göre yüzde kaç önde/geride: (portföy / ölçüt − 1) × 100. */
  diffPct: number;
  /** Verinin son tarihi (TÜFE'de son ay "YYYY-AA"). */
  asOf?: string;
  /** Bazı işlemler verinin son ayından sonra: o işlemler için enflasyon henüz hesaba katılamadı. */
  partial?: boolean;
  /** Hiçbir işlem için veri yok (tüm alışlar son açıklanan aydan sonra); value ve diffPct anlamsız. */
  missing?: boolean;
  /** BIST 100'de kullanılan endeks: her zaman getiri endeksi (temettüler dahil). */
  variant?: 'total';
  /** Tutarların para birimi (yoksa TL). */
  currency?: DisplayCurrency;
}

/** İşlemin o günkü TL tutarı (dolarlı varlıklar işlem günündeki kurla). */
export function txAmountTry(t: Transaction, fx: FxRates): number | undefined {
  const rate = fx.on(assetCurrency(t.kind, t.symbol), t.date);
  return rate == null ? undefined : t.quantity * t.price * priceFactor(t.kind) * rate;
}

/**
 * Nakit akışlarını ölçüte uygular: her alışta o TL tutarıyla ölçütten pay alınır, her satışta o tutar
 * kadar pay satılır. Bugünkü değer döner. Bir işlem gününün fiyatı bilinmiyorsa undefined.
 */
export function simulate(
  transactions: Transaction[],
  fx: FxRates,
  priceOn: (date: string) => number | undefined,
  priceNow: number,
): number | undefined {
  let units = 0;
  for (const t of sortTransactions(transactions)) {
    const amount = txAmountTry(t, fx);
    const p = priceOn(t.date);
    if (amount == null || p == null || p <= 0) return undefined;
    if (t.side === 'buy') units += amount / p;
    else units = Math.max(0, units - amount / p);
  }
  return units * priceNow;
}

/**
 * TL sonuçlarını başka para biriminde gösterir. Portföy de ölçüt de aynı günlerde aynı parayla alınmış ve bugün
 * aynı kurla değerlendiği için yüzde farklar para biriminden bağımsızdır; değişen yalnız tutarlardır
 * (bugünkü kurla). Kur yoksa TL sonuçlar döner.
 */
export function benchmarksIn(results: BenchmarkResult[], currency: DisplayCurrency, rateNow: number | undefined) {
  if (currency === 'TRY' || !rateNow || !(rateNow > 0)) return results;
  return results.map((r) => ({ ...r, value: r.value / rateNow, portfolioValue: r.portfolioValue / rateNow, currency }));
}

function last(series: FxSeries | undefined): { date: string; value: number } | undefined {
  if (!series || series.dates.length === 0) return undefined;
  const i = series.dates.length - 1;
  return { date: series.dates[i], value: series.rates[i] };
}

/** Portföyü üç ölçütle karşılaştırır. Verisi eksik ölçütler listede yer almaz. */
export function computeBenchmarks(
  transactions: Transaction[],
  portfolioValueTry: number,
  raw: Record<string, RawQuote>,
  fxHistory: FxHistory,
  bench: BenchSeries,
  today: string = new Date().toISOString().slice(0, 10),
): BenchmarkResult[] {
  if (transactions.length === 0 || !(portfolioValueTry > 0)) return [];
  const fx = new FxRates(raw, fxHistory);
  const out: BenchmarkResult[] = [];
  const push = (key: BenchKey, value: number | undefined, extra: Partial<BenchmarkResult> = {}) => {
    if (value == null || !(value > 0)) return;
    out.push({
      key,
      value,
      portfolioValue: portfolioValueTry,
      diffPct: (portfolioValueTry / value - 1) * 100,
      ...extra,
    });
  };

  // BIST 100 (TL): getiri endeksi işlemlerin ilk gününü kapsıyor ve güncelse o, yoksa fiyat endeksi
  const earliest = transactions.reduce((m, t) => (t.date < m ? t.date : m), transactions[0].date);
  const tr = bench.XU100TR;
  const trLast = last(tr);
  const staleBefore = new Date(Date.parse(today) - STALE_DAYS * 86_400_000).toISOString().slice(0, 10);
  if (tr && trLast && tr.dates[0] <= earliest && trLast.date >= staleBefore) {
    push(
      'bist100',
      simulate(transactions, fx, (d) => rateOn(tr, d), trLast.value),
      { variant: 'total' },
    );
  } else {
    // Fiyat endeksine (temettüler hariç) düşülmez: getiri endeksi gelene kadar "veri yok" gösterilir.
    out.push({
      key: 'bist100',
      value: 0,
      portfolioValue: portfolioValueTry,
      diffPct: 0,
      missing: true,
      variant: 'total',
    });
  }

  // S&P 500 Total Return (USD → TL, günlük kurla)
  const sp = bench['^SP500TR'];
  const spNow = raw[BENCH_SYMBOLS.sp500tr]?.price ?? last(sp)?.value;
  const usdNow = fx.now('USD');
  if (sp && spNow && usdNow) {
    push(
      'sp500tr',
      simulate(
        transactions,
        fx,
        (d) => {
          const p = rateOn(sp, d);
          const r = fx.on('USD', d);
          return p != null && r != null ? p * r : undefined;
        },
        spNow * usdNow,
      ),
    );
  }

  // Altın (ons, USD → TL, günlük kurla)
  const gold = bench['GC=F'];
  const goldNow = raw[BENCH_SYMBOLS.gold]?.price ?? last(gold)?.value;
  if (gold && goldNow && usdNow) {
    push(
      'gold',
      simulate(
        transactions,
        fx,
        (d) => {
          const p = rateOn(gold, d);
          const r = fx.on('USD', d);
          return p != null && r != null ? p * r : undefined;
        },
        goldNow * usdNow,
      ),
    );
  }

  // TÜİK TÜFE: aylık endeks; işlem ayının endeksiyle son açıklanan ayın endeksi karşılaştırılır.
  // Son açıklanan aydan sonraki işlemlerde enflasyon henüz bilinmediği için tutar olduğu gibi kalır.
  const cpi = bench.CPI;
  const cpiNow = last(cpi);
  if (cpi && cpiNow) {
    const asOf = cpiNow.date.slice(0, 7);
    const after = transactions.filter((t) => t.date.slice(0, 7) > asOf).length;
    if (after === transactions.length) {
      out.push({ key: 'cpi', value: 0, portfolioValue: portfolioValueTry, diffPct: 0, asOf, missing: true });
    } else {
      push(
        'cpi',
        simulate(transactions, fx, (d) => rateOn(cpi, `${d.slice(0, 7)}-01`), cpiNow.value),
        {
          asOf,
          partial: after > 0,
        },
      );
    }
  }

  // TCMB politika faizi (brüt, aylık bileşik): her alış o günden bugüne o günlerin faiziyle büyür
  const rateOnDay = rateIndex(bench.POLICY);
  const rateNow = rateOnDay?.(today);
  if (rateOnDay && rateNow) push('rate', simulate(transactions, fx, rateOnDay, rateNow));
  return out;
}
