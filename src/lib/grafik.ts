import { commodityInfo, isTryCash } from './assets';
import type { AssetKind, Holding } from './types';

/**
 * Grafik sitesi (temettü dahil getiri grafikleri) ile portföy karşılaştırması. Portföy linkte sepet olarak
 * verilir (#p=SEMBOL:AĞIRLIK,…); site yalnız kendi listesindeki (~2.700) enstrümanların verisini gösterdiği
 * için liste sitenin kataloğundan okunur.
 */
export const GRAFIK_URL = 'https://2n86njp68z-sketch.github.io/Grafik/';
export const GRAFIK_CATALOG_URL = `${GRAFIK_URL}data/catalog.json`;

const COMMODITY_SYMBOLS: Record<string, string> = {
  ONS_ALTIN: 'GC=F',
  GRAM_ALTIN: 'GRAMALTIN',
  ONS_GUMUS: 'SI=F',
  GRAM_GUMUS: 'GRAMGUMUS',
};
const FX_SYMBOLS: Record<string, string> = { USD: 'TRY=X', EUR: 'EURTRY=X', GBP: 'GBPTRY=X' };

/**
 * Varlığın Grafik'teki sembolü; Grafik'te karşılığı olmayan türlerde (eurobond, elle girilenler) null.
 * TEFAS ve BES fonları Grafik'te "KOD.TEFAS" (fiyatları TEFAS'tan, getiri dahil).
 */
export function grafikSymbol(kind: AssetKind, symbol: string): string | null {
  switch (kind) {
    case 'bist':
      return `${symbol}.IS`;
    case 'us':
    case 'etf':
      return symbol.replace(/\./g, '-');
    case 'crypto':
      return `${symbol}-USD`;
    case 'fund':
    case 'bes':
      return `${symbol}.TEFAS`;
    case 'fx':
      return FX_SYMBOLS[symbol] ?? null;
    case 'metal': {
      if (COMMODITY_SYMBOLS[symbol]) return COMMODITY_SYMBOLS[symbol];
      // Platin, paladyum ve Brent'in Grafik'te yalnız dolar (ons/varil) karşılığı var.
      const look = commodityInfo(symbol)?.look;
      return look === 'platinum' ? 'PL=F' : look === 'palladium' ? 'PA=F' : look === 'oil' ? 'BZ=F' : null;
    }
    default:
      return null;
  }
}

/** Katalogdaki sembol kümesi. */
export function parseGrafikCatalog(json: unknown): Set<string> {
  const items = (json as { items?: unknown })?.items;
  if (!Array.isArray(items)) return new Set();
  return new Set((items as { s?: unknown }[]).flatMap((i) => (typeof i?.s === 'string' && i.s ? [i.s] : [])));
}

export interface GrafikCompare {
  url: string;
  /** Sepete giren varlıklar, portföydeki değerine göre büyükten küçüğe. */
  holdings: Holding[];
  /** Sepete girenlerin portföyün TL değerindeki payı (0–1); Grafik'te verisi olmayanlar (fon, eurobond…) dışarıda. */
  coverage: number;
}

/** Sepetin karşılaştırıldığı ölçütler (Grafik'te temettü dahil S&P 500 ve gram altın). */
export const GRAFIK_BASKET_COMPARE = ['^SP500TR', 'GRAMALTIN'];
/** Grafik'te Türk lirası nakit (getirisi 0). */
export const GRAFIK_CASH = 'CASH';

/**
 * "Portföyümü karşılaştır": portföyün bugünkü hali tek bir sepet olarak Grafik'te açılır. Her varlığın ağırlığı
 * bugünkü TL değerinin payıdır; Grafik geçmiş 5 yılda her gün bu ağırlıkları korumuş (yeniden dengelenmiş) bir
 * portföyün temettü dahil getirisini çizer ve S&P 500 (TR) ile gram altınla karşılaştırır.
 * Link: #p=THYAO.IS:30,VOO:50,CASH:20&c=^SP500TR,GRAMALTIN&r=5Y&embed=1
 * catalog verilirse yalnız Grafik'te bulunan semboller alınır. Uygun varlık yoksa null.
 */
export function portfolioCompareLink(holdings: Holding[], catalog: Set<string> | null): GrafikCompare | null {
  const bySymbol = new Map<string, { value: number; holdings: Holding[] }>();
  let total = 0;
  for (const h of holdings) {
    const value = h.views.TRY?.value ?? 0;
    if (!(h.quantity > 0) || !(value > 0)) continue;
    total += value;
    const symbol = isTryCash(h.kind, h.symbol) ? GRAFIK_CASH : grafikSymbol(h.kind, h.symbol);
    if (!symbol || (symbol !== GRAFIK_CASH && catalog && !catalog.has(symbol))) continue;
    const e = bySymbol.get(symbol);
    if (e) {
      e.value += value;
      e.holdings.push(h);
    } else bySymbol.set(symbol, { value, holdings: [h] });
  }
  const parts = [...bySymbol.entries()].sort((a, b) => b[1].value - a[1].value);
  const inBasket = parts.reduce((a, [, e]) => a + e.value, 0);
  if (parts.length === 0 || !(inBasket > 0) || parts.every(([s]) => s === GRAFIK_CASH)) return null;
  const weights = parts
    .map(([s, e]) => `${encodeURIComponent(s)}:${Math.round((e.value / inBasket) * 10000) / 100}`)
    .join(',');
  const compare = GRAFIK_BASKET_COMPARE.filter((s) => !catalog || catalog.has(s));
  const params = [`p=${weights}`];
  if (compare.length) params.push(`c=${compare.map(encodeURIComponent).join(',')}`);
  params.push('r=5Y');
  // Grafik GENIUS'un içinde, uygulamanın renkleriyle ve yan menüsüz açılır
  params.push('embed=1');
  return {
    url: `${GRAFIK_URL}#${params.join('&')}`,
    holdings: parts.flatMap(([, e]) => e.holdings),
    coverage: total > 0 ? inBasket / total : 0,
  };
}

let catalogCache: Promise<Set<string>> | null = null;

/** Grafik kataloğu; uygulama açıkken bir kez indirilir (başarısızsa bir dahaki sefere yeniden denenir). */
export function fetchGrafikCatalog(fetchFn: typeof fetch = fetch): Promise<Set<string>> {
  if (!catalogCache) {
    catalogCache = fetchFn(GRAFIK_CATALOG_URL)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const set = parseGrafikCatalog(await res.json());
        if (set.size === 0) throw new Error('Grafik kataloğu boş');
        return set;
      })
      .catch((e) => {
        catalogCache = null;
        throw e;
      });
  }
  return catalogCache;
}
