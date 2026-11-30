import { foldForSearch } from './markets';
import type { AssetKind, Currency } from './types';
import { L } from './i18n';

/**
 * Sol menüdeki "Nakit" bölümü: Türk lirası, dolar ve euro. Dokununca portföye nakit olarak eklenir
 * (Türk lirasının fiyatı her zaman 1 ₺; döviz kurları Yahoo'dan).
 */
export type OverviewKey = 'cash';

export interface OverviewItem {
  /** Satırda kalın yazan ad. */
  code: string;
  /** Altındaki açıklama. */
  name: string;
  /** Yahoo Finance sembolü; sabit fiyatlılarda (Türk lirası) kaynak yok. */
  quoteKey: string;
  /** Kaynaktan çekilmeyen sabit fiyat (Türk lirası: 1). */
  fixedPrice?: number;
  /** Fiyatın para birimi. */
  currency: Currency | null;
  icon: { flag: 'TR' | 'USD' } | { pair: [string, string] };
  /** Dokununca portföye eklenecek varlık. */
  asset?: { kind: AssetKind; symbol: string };
}

export const OVERVIEW: Record<OverviewKey, { title: string; items: readonly OverviewItem[] }> = {
  cash: {
    get title() {
      return L('Nakit', 'Cash');
    },
    items: [
      {
        get code() {
          return L('Türk Lirası', 'Turkish Lira');
        },
        get name() {
          return L('TL nakit', 'TRY cash');
        },
        quoteKey: 'TRY',
        fixedPrice: 1,
        currency: 'TRY',
        icon: { flag: 'TR' },
        asset: { kind: 'fx', symbol: 'TRY' },
      },
      {
        get code() {
          return L('Dolar', 'US Dollar');
        },
        name: 'USD/TRY',
        quoteKey: 'USDTRY=X',
        currency: 'TRY',
        icon: { pair: ['USD', 'TR'] },
        asset: { kind: 'fx', symbol: 'USD' },
      },
      {
        code: 'Euro',
        name: 'EUR/TRY',
        quoteKey: 'EURTRY=X',
        currency: 'TRY',
        icon: { pair: ['EUR', 'TR'] },
        asset: { kind: 'fx', symbol: 'EUR' },
      },
    ],
  },
};

export const OVERVIEW_KEYS = Object.keys(OVERVIEW) as OverviewKey[];

/** Ad ya da açıklamada geçen kalemler ("lira", "dolar", "usd"). */
export function searchOverview(query: string, items: readonly OverviewItem[]): OverviewItem[] {
  const q = foldForSearch(query);
  if (!q) return [...items];
  return items.filter((i) => foldForSearch(`${i.code} ${i.name}`).includes(q));
}

/** "Karşılaştır" bölümündeki bağlantılar: uygulama içi tarayıcıda açılır. */
export interface LinkItem {
  code: string;
  name: string;
  url: string;
  /** Sitenin simgesi. */
  logo: string;
}

export const COMPARE_LINKS: { title: string; items: readonly LinkItem[] } = {
  get title() {
    return L('Karşılaştır', 'Compare');
  },
  items: [
    {
      code: 'Grafik',
      get name() {
        return L('Temettü dahil getiri grafikleri, TL/USD, karşılaştırma', 'Total return charts, TRY/USD, comparisons');
      },
      // GENIUS teması: uygulamanın renkleri ve yazı tipi (liste ve arama durur)
      url: 'https://2n86njp68z-sketch.github.io/Grafik/#skin=genius',
      logo: 'https://2n86njp68z-sketch.github.io/Grafik/icons/apple-touch-icon.png',
    },
  ],
};

export function searchLinks(query: string, items: readonly LinkItem[]): LinkItem[] {
  const q = foldForSearch(query);
  if (!q) return [...items];
  return items.filter((i) => foldForSearch(`${i.code} ${i.name}`).includes(q));
}
