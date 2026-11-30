import { isTryCash } from './assets';
import { grafikSymbol } from './grafik';
import type { Holding } from './types';

/**
 * Portföy karşılaştırması (uygulamanın kendi ekranı): portföyün bugünkü hali, geçmişte her gün aynı ağırlıklarla
 * yeniden dengelenmiş tek bir sepet olarak; hisse ve ETF'lerde temettüler dahil.
 *
 * Fiyat geçmişleri Grafik sitesinin saatlik hazırladığı veri dosyalarından okunur (Yahoo + İş Yatırım'ın resmi
 * BIST temettü/sermaye artırımı kayıtları + TEFAS fonları). Bu dosyadaki fonksiyonlar saf hesaptır.
 */

/** Gün anahtarları ve değerler (eskiden yeniye). */
export interface DaySeries {
  k: string[];
  v: number[];
}

export interface GrafikDaily extends DaySeries {
  /** Fiyatın para birimi (TRY, USD, EUR…). */
  currency: string;
  name?: string;
}

/** Sembol → Grafik veri dosyası adı ("^GSPC" → "_5eGSPC", "GC=F" → "GC_3dF"); Grafik'teki ile aynı. */
export function grafikFileName(sym: string): string {
  return String(sym).replace(/[^A-Za-z0-9.-]/g, (ch) => '_' + ch.charCodeAt(0).toString(16));
}

const DAY = 86_400_000;
const keyOf = (dayNum: number) => new Date(dayNum * DAY).toISOString().slice(0, 10);
const dayOf = (k: string) => Date.parse(`${k}T00:00:00Z`) / DAY;

interface PackedDays {
  k0?: string | null;
  dk?: number[];
  c?: number[];
}

function expandKeys(p: PackedDays | null | undefined): string[] {
  const n = p?.dk?.length ?? 0;
  const out = new Array<string>(n);
  if (!n || !p?.k0) return [];
  let day = dayOf(p.k0);
  for (let i = 0; i < n; i++) {
    day += p.dk![i];
    out[i] = keyOf(day);
  }
  return out;
}

/**
 * Grafik'in iki dosyası (uzun geçmiş + son günler ve bilgiler) → temettü düzeltmeli günlük seri.
 * fe: [ex-günü, faktör]; o günden önceki kapanışlar faktörle çarpılır (toplam getiri).
 */
export function unpackGrafikDaily(
  hist: PackedDays | null,
  rec: PackedDays & { currency?: string; name?: string; fe?: [string, number][] },
): GrafikDaily {
  const hk = expandKeys(hist);
  const rk = expandKeys(rec);
  let n = hk.length;
  if (rk.length) while (n > 0 && hk[n - 1] >= rk[0]) n--;
  const k = hk.slice(0, n).concat(rk);
  const c = (hist?.c ?? []).slice(0, n).concat(rec.c ?? []);
  const fe = rec.fe ?? [];
  const v = new Array<number>(c.length);
  let cum = 1;
  for (let j = c.length - 1, e = fe.length - 1; j >= 0; j--) {
    while (e >= 0 && fe[e][0] > k[j]) {
      cum *= fe[e][1];
      e--;
    }
    v[j] = c[j] * cum;
  }
  let currency = rec.currency || 'USD';
  // Yahoo alt birimleri (GBp: peni) oranları değiştirmez; para birimi ana birim sayılır
  if (currency === 'GBp' || currency === 'GBX') currency = 'GBP';
  if (currency === 'ILA') currency = 'ILS';
  if (currency === 'ZAc') currency = 'ZAR';
  return { k, v, currency, name: rec.name };
}

/** k gününde geçerli (o gün ya da önceki son) değer; seri başlamadıysa undefined. */
export function valueOn(s: DaySeries, k: string, from = 0): number | undefined {
  let lo = from;
  let hi = s.k.length - 1;
  if (hi < 0 || s.k[0] > k) return undefined;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (s.k[mid] <= k) lo = mid;
    else hi = mid - 1;
  }
  return s.v[lo];
}

/**
 * Seriyi TL'ye çevirir: Grafik/Yahoo kuralında "XXX=X" 1 doların XXX karşılığıdır.
 * Değer_TL = değer / (XXX=X) × (TRY=X); dolarlı varlıkta yalnız × (TRY=X). Kuru olmayan günler atılır.
 */
export function toTry(s: GrafikDaily, fx: Record<string, DaySeries>): DaySeries | null {
  if (s.currency === 'TRY') return { k: s.k, v: s.v };
  const usdTry = fx['TRY=X'];
  const native = s.currency === 'USD' ? null : fx[`${s.currency}=X`];
  if (!usdTry || (s.currency !== 'USD' && !native)) return null;
  const out: DaySeries = { k: [], v: [] };
  s.k.forEach((k, i) => {
    const t = valueOn(usdTry, k);
    const n = native ? valueOn(native, k) : 1;
    if (t == null || n == null || !(n > 0)) return;
    out.k.push(k);
    out.v.push((s.v[i] / n) * t);
  });
  return out;
}

/** TL seriyi dolara çevirir (her günün USD/TRY kuruyla). */
export function tryToUsd(s: DaySeries, usdTry: DaySeries): DaySeries {
  const out: DaySeries = { k: [], v: [] };
  s.k.forEach((k, i) => {
    const r = valueOn(usdTry, k);
    if (r != null && r > 0) {
      out.k.push(k);
      out.v.push(s.v[i] / r);
    }
  });
  return out;
}

/**
 * Sabit ağırlıklı, her gün yeniden dengelenen sepet. parts: aynı para birimindeki seriler ve ağırlıkları; seri
 * verilmezse sabit değerli parça (nakit). Takvim tüm serilerin günlerinin birleşimi; kaydı olmayan günde parçanın
 * getirisi 0; henüz başlamamış parçanın ağırlığı başlamış olanlara dağıtılır. Sonuç 100'den başlar.
 */
export function buildBasket(parts: { series?: DaySeries; w: number }[]): DaySeries {
  const ps = parts.filter((p) => p.w > 0 && (!p.series || p.series.k.length));
  const keys = [...new Set(ps.flatMap((p) => p.series?.k ?? []))].sort();
  const out: DaySeries = { k: [], v: [] };
  if (!keys.length) return out;
  const idx = ps.map(() => -1);
  const prev = ps.map((): number | null => null);
  let level = 100;
  for (const day of keys) {
    let num = 0;
    let wsum = 0;
    ps.forEach((p, i) => {
      if (!p.series) {
        num += p.w;
        wsum += p.w;
        return;
      }
      const s = p.series;
      while (idx[i] + 1 < s.k.length && s.k[idx[i] + 1] <= day) idx[i]++;
      if (idx[i] < 0) return;
      const cur = s.v[idx[i]];
      const before = prev[i];
      if (before != null && before > 0) {
        num += (p.w * cur) / before;
        wsum += p.w;
      }
      prev[i] = cur;
    });
    if (out.k.length && wsum > 0) level *= num / wsum;
    out.k.push(day);
    out.v.push(level);
  }
  return out;
}

export interface BasketPart {
  /** Grafik sembolü; nakit TL için "CASH". */
  symbol: string;
  /** Sepet içindeki ağırlık (toplam 1). */
  weight: number;
  holdings: Holding[];
}

export const CASH_PART = 'CASH';

/**
 * Portföyün bugünkü TL değerlerine göre sepet parçaları. Grafik'te karşılığı olmayanlar (eurobond, elle
 * girilenler) ve catalog verilmişse orada olmayanlar dışarıda kalır; coverage sepete girenlerin değer payıdır.
 */
export function basketParts(
  holdings: Holding[],
  catalog: Set<string> | null,
): { parts: BasketPart[]; coverage: number; excluded: Holding[] } {
  const by = new Map<string, { value: number; holdings: Holding[] }>();
  const excluded: Holding[] = [];
  let total = 0;
  for (const h of holdings) {
    const value = h.views.TRY?.value ?? 0;
    if (!(h.quantity > 0) || !(value > 0)) continue;
    total += value;
    const symbol = isTryCash(h.kind, h.symbol) ? CASH_PART : grafikSymbol(h.kind, h.symbol);
    if (!symbol || (symbol !== CASH_PART && catalog && !catalog.has(symbol))) {
      excluded.push(h);
      continue;
    }
    const e = by.get(symbol);
    if (e) {
      e.value += value;
      e.holdings.push(h);
    } else by.set(symbol, { value, holdings: [h] });
  }
  const inBasket = [...by.values()].reduce((a, e) => a + e.value, 0);
  const parts = [...by.entries()]
    .sort((a, b) => b[1].value - a[1].value)
    .map(([symbol, e]) => ({ symbol, weight: inBasket > 0 ? e.value / inBasket : 0, holdings: e.holdings }));
  return { parts, coverage: total > 0 ? inBasket / total : 0, excluded };
}

/** Dönem: son günden geriye ay sayısı; null tümü. */
export const COMPARE_RANGES: { label: string; months: number | null; a11y: string }[] = [
  { label: '1A', months: 1, a11y: '1 ay' },
  { label: '3A', months: 3, a11y: '3 ay' },
  { label: '6A', months: 6, a11y: '6 ay' },
  { label: '1Y', months: 12, a11y: '1 yıl' },
  { label: '3Y', months: 36, a11y: '3 yıl' },
  { label: '5Y', months: 60, a11y: '5 yıl' },
  { label: '10Y', months: 120, a11y: '10 yıl' },
  { label: 'Tümü', months: null, a11y: 'Tümü' },
];

/** Son günden `months` ay geriye giden başlangıç günü. */
export function rangeStart(lastKey: string, months: number | null): string | null {
  if (months == null) return null;
  const [y, m, d] = lastKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 - months, d));
  return dt.toISOString().slice(0, 10);
}

/**
 * Grafikteki çizgiler: dates gün dizisinde her serinin dönem başına göre yüzde değişimi (0 = başlangıç). Dönem
 * başında verisi olmayan seri kendi ilk gününden başlar (late). Ortak gün dizisi en çok maxPoints noktaya seyreltilir.
 */
export function compareLines(
  series: Record<string, DaySeries>,
  start: string | null,
  end: string,
  maxPoints = 360,
): { dates: string[]; lines: Record<string, { pct: (number | null)[]; late: boolean; total: number | null }> } {
  const all = new Set<string>();
  for (const s of Object.values(series)) for (const k of s.k) if ((!start || k >= start) && k <= end) all.add(k);
  let dates = [...all].sort();
  if (dates.length > maxPoints) {
    const step = Math.ceil(dates.length / maxPoints);
    const last = dates[dates.length - 1];
    dates = dates.filter((_, i) => i % step === 0);
    if (dates[dates.length - 1] !== last) dates.push(last);
  }
  const lines: Record<string, { pct: (number | null)[]; late: boolean; total: number | null }> = {};
  for (const [key, s] of Object.entries(series)) {
    const baseAtStart = start ? valueOn(s, start) : undefined;
    let base = baseAtStart;
    let late = false;
    const pct = dates.map((d) => {
      const v = valueOn(s, d);
      if (v == null) return null;
      if (base == null) {
        base = v;
        late = start != null || d !== dates[0];
      }
      return (v / base - 1) * 100;
    });
    const lastPct = [...pct].reverse().find((p) => p != null) ?? null;
    lines[key] = { pct, late, total: lastPct };
  }
  return { dates, lines };
}
