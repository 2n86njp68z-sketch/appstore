import type { AssetKind, DisplayCurrency, Holding } from './types';

export interface DividendRow {
  key: string;
  kind: AssetKind;
  symbol: string;
  name: string;
  /** Dönemde alınan net temettü (seçili para biriminde, her biri kendi günündeki kurla). */
  amount: number;
  /** Ödeme sayısı. */
  count: number;
  /** Son ödemenin hak kullanım günü. */
  last: string;
}

export interface DividendSummary {
  total: number;
  count: number;
  rows: DividendRow[];
}

/**
 * Hisse hisse alınan net temettüler (satılıp kapanan varlıklar dahil). `from` verilirse yalnız o günden
 * (dahil) sonrakiler; büyükten küçüğe sıralı.
 */
export function dividendSummary(holdings: Holding[], cur: DisplayCurrency, from?: string): DividendSummary {
  const rows: DividendRow[] = [];
  let total = 0;
  let count = 0;
  for (const h of holdings) {
    const flows = (h.views[cur]?.dividendFlows ?? []).filter((d) => !from || d.date >= from);
    if (!flows.length) continue;
    const amount = flows.reduce((s, d) => s + d.amount, 0);
    const last = flows.reduce((m, d) => (d.date > m ? d.date : m), flows[0].date);
    rows.push({ key: h.key, kind: h.kind, symbol: h.symbol, name: h.name, amount, count: flows.length, last });
    total += amount;
    count += flows.length;
  }
  rows.sort((a, b) => b.amount - a.amount || (a.last < b.last ? 1 : -1));
  return { total, count, rows };
}

/** Bu yılın 1 Ocak'ı ("YYYY-01-01"). */
export function yearStart(today: string): string {
  return `${today.slice(0, 4)}-01-01`;
}
