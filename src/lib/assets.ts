import { CRYPTO_COINS } from '../data/crypto';
import { L, MONTHS_SHORT as MONTHS_BY_LANG, getLang } from './i18n';
import { EUROBONDS, type EurobondInfo } from '../data/eurobonds';
import type { AssetKind, Currency } from './types';

export const TROY_OUNCE_GRAMS = 31.1034768;
export const USDTRY_SYMBOL = 'USDTRY=X';
export const EURTRY_SYMBOL = 'EURTRY=X';

/** Para biriminin TL kuru sembolü. */
export const FX_RATE_SYMBOL = { USD: USDTRY_SYMBOL, EUR: EURTRY_SYMBOL } as const;

export interface AssetKindInfo {
  kind: AssetKind;
  label: string;
  shortLabel: string;
  currency: Currency;
  quantityLabel: string;
  placeholder?: string;
  color: string;
}

export const ASSET_KINDS: AssetKindInfo[] = [
  {
    kind: 'bist',
    get label() {
      return L('Borsa İstanbul', 'Borsa Istanbul');
    },
    get shortLabel() {
      return L('Borsa İstanbul', 'Borsa Istanbul');
    },
    currency: 'TRY',
    get quantityLabel() {
      return L('Adet', 'Shares');
    },
    placeholder: 'THYAO',
    color: '#B5432F',
  },
  {
    kind: 'us',
    get label() {
      return L('NYSE ve NASDAQ', 'NYSE & NASDAQ');
    },
    get shortLabel() {
      return L('NYSE ve NASDAQ', 'NYSE & NASDAQ');
    },
    currency: 'USD',
    get quantityLabel() {
      return L('Adet', 'Shares');
    },
    placeholder: 'AAPL',
    color: '#2E5A87',
  },
  {
    kind: 'etf',
    get label() {
      return L('ABD ETF', 'US ETFs');
    },
    get shortLabel() {
      return L('ABD ETF', 'US ETFs');
    },
    currency: 'USD',
    get quantityLabel() {
      return L('Adet', 'Shares');
    },
    placeholder: 'SPY',
    color: '#5B83A6',
  },
  {
    kind: 'crypto',
    get label() {
      return L('Kripto', 'Crypto');
    },
    get shortLabel() {
      return L('Kripto', 'Crypto');
    },
    currency: 'USD',
    get quantityLabel() {
      return L('Miktar', 'Amount');
    },
    placeholder: 'BTC',
    color: '#2C7377',
  },
  {
    kind: 'fx',
    get label() {
      return L('Nakit', 'Cash');
    },
    get shortLabel() {
      return L('Nakit', 'Cash');
    },
    currency: 'TRY',
    get quantityLabel() {
      return L('Miktar', 'Amount');
    },
    color: '#7F9459',
  },
  {
    kind: 'metal',
    get label() {
      return L('Emtia', 'Commodities');
    },
    get shortLabel() {
      return L('Emtia', 'Commodities');
    },
    currency: 'TRY',
    get quantityLabel() {
      return L('Miktar', 'Amount');
    },
    color: '#C39A3C',
  },
  {
    kind: 'fund',
    get label() {
      return L('TEFAS', 'TEFAS funds');
    },
    get shortLabel() {
      return L('TEFAS', 'TEFAS funds');
    },
    currency: 'TRY',
    get quantityLabel() {
      return L('Adet', 'Shares');
    },
    get placeholder() {
      return L('Fon kodu, örn. AFT', 'Fund code, e.g. AFT');
    },
    color: '#8A4F6E',
  },
  {
    kind: 'bes',
    get label() {
      return L('BES', 'BES pension funds');
    },
    get shortLabel() {
      return L('BES', 'BES pension funds');
    },
    currency: 'TRY',
    get quantityLabel() {
      return L('Adet', 'Shares');
    },
    get placeholder() {
      return L('Fon kodu, örn. AEA', 'Fund code, e.g. AEA');
    },
    color: '#B47E68',
  },
  {
    kind: 'eurobond',
    get label() {
      return L('Eurobond', 'Eurobonds');
    },
    get shortLabel() {
      return L('Eurobond', 'Eurobonds');
    },
    currency: 'USD',
    get quantityLabel() {
      return L('Nominal', 'Nominal');
    },
    placeholder: 'US900123DF45',
    color: '#40507E',
  },
  {
    kind: 'other',
    get label() {
      return L('Diğer', 'Other');
    },
    get shortLabel() {
      return L('Diğer', 'Other');
    },
    currency: 'TRY',
    get quantityLabel() {
      return L('Adet', 'Shares');
    },
    get placeholder() {
      return L('Varlık adı', 'Asset name');
    },
    color: '#8A8175',
  },
];

/** Bir dilim açıldığında içindeki varlıklara verilen renkler (sırayla). */
export const SLICE_PALETTE = [
  '#2E5A87',
  '#B5432F',
  '#7F9459',
  '#C39A3C',
  '#8A4F6E',
  '#667F3E',
  '#5B83A6',
  '#B39342',
  '#40507E',
  '#A65E3B',
  '#4F8A86',
  '#9C6B4E',
  '#5F7A8C',
  '#8C7A3E',
  '#7D5A68',
  '#6B4E3E',
];

/** Simgesiyle uyumlu olsun diye sabit renk verilen varlıklar. */
export const FIXED_ASSET_COLORS: Record<string, string> = {
  'metal:ONS_ALTIN': '#B8902F',
  'metal:GRAM_ALTIN': '#D2AE55',
  'metal:ONS_GUMUS': '#8E949C',
  'metal:GRAM_GUMUS': '#B9BEC4',
  'metal:ONS_PLATIN': '#6D8399',
  'metal:GRAM_PLATIN': '#97A9BB',
  'metal:ONS_PALADYUM': '#8B7C99',
  'metal:GRAM_PALADYUM': '#B0A5BD',
  'metal:BRENT': '#6B5344',
  'metal:BRENT_TL': '#9A8273',
};

const KIND_MAP = Object.fromEntries(ASSET_KINDS.map((k) => [k.kind, k])) as Record<AssetKind, AssetKindInfo>;

export function kindInfo(kind: AssetKind): AssetKindInfo {
  return KIND_MAP[kind];
}

export interface FixedOption {
  symbol: string;
  name: string;
}

/** Türk lirası nakit: fiyatı her zaman 1 ₺ (kaynaktan çekilmez). */
export const TRY_CASH = 'TRY';
export const isTryCash = (kind: AssetKind, symbol: string) => kind === 'fx' && symbol === TRY_CASH;

export const FX_OPTIONS: FixedOption[] = [
  {
    symbol: TRY_CASH,
    get name() {
      return L('Türk Lirası', 'Turkish Lira');
    },
  },
  {
    symbol: 'USD',
    get name() {
      return L('Amerikan Doları', 'US Dollar');
    },
  },
  {
    symbol: 'EUR',
    get name() {
      return L('Euro', 'Euro');
    },
  },
  {
    symbol: 'GBP',
    get name() {
      return L('İngiliz Sterlini', 'British Pound');
    },
  },
  {
    symbol: 'CHF',
    get name() {
      return L('İsviçre Frangı', 'Swiss Franc');
    },
  },
];

export type CommodityLook = 'gold' | 'silver' | 'platinum' | 'palladium' | 'oil';

/** Emtialar: dolar bazında ons/varil, TL bazında gram/varil. Fiyatlar vadeli kontratlardan (USD) gelir. */
export interface CommodityInfo extends FixedOption {
  /** Kaynak vadeli kontrat (USD/ons ya da USD/varil). */
  source: string;
  currency: Currency;
  unit: 'ons' | 'gram' | 'varil';
  look: CommodityLook;
}

export const COMMODITIES: CommodityInfo[] = [
  {
    symbol: 'ONS_ALTIN',
    get name() {
      return L('Ons Altın', 'Gold (oz)');
    },
    source: 'GC=F',
    currency: 'USD',
    unit: 'ons',
    look: 'gold',
  },
  {
    symbol: 'GRAM_ALTIN',
    get name() {
      return L('Gram Altın', 'Gold (gram)');
    },
    source: 'GC=F',
    currency: 'TRY',
    unit: 'gram',
    look: 'gold',
  },
  {
    symbol: 'ONS_GUMUS',
    get name() {
      return L('Ons Gümüş', 'Silver (oz)');
    },
    source: 'SI=F',
    currency: 'USD',
    unit: 'ons',
    look: 'silver',
  },
  {
    symbol: 'GRAM_GUMUS',
    get name() {
      return L('Gram Gümüş', 'Silver (gram)');
    },
    source: 'SI=F',
    currency: 'TRY',
    unit: 'gram',
    look: 'silver',
  },
  {
    symbol: 'ONS_PLATIN',
    get name() {
      return L('Ons Platin', 'Platinum (oz)');
    },
    source: 'PL=F',
    currency: 'USD',
    unit: 'ons',
    look: 'platinum',
  },
  {
    symbol: 'GRAM_PLATIN',
    get name() {
      return L('Gram Platin', 'Platinum (gram)');
    },
    source: 'PL=F',
    currency: 'TRY',
    unit: 'gram',
    look: 'platinum',
  },
  {
    symbol: 'ONS_PALADYUM',
    get name() {
      return L('Ons Paladyum', 'Palladium (oz)');
    },
    source: 'PA=F',
    currency: 'USD',
    unit: 'ons',
    look: 'palladium',
  },
  {
    symbol: 'GRAM_PALADYUM',
    get name() {
      return L('Gram Paladyum', 'Palladium (gram)');
    },
    source: 'PA=F',
    currency: 'TRY',
    unit: 'gram',
    look: 'palladium',
  },
  {
    symbol: 'BRENT',
    get name() {
      return L('Brent Petrol', 'Brent Oil');
    },
    source: 'BZ=F',
    currency: 'USD',
    unit: 'varil',
    look: 'oil',
  },
  {
    symbol: 'BRENT_TL',
    get name() {
      return L('Brent Petrol (TL)', 'Brent Oil (TRY)');
    },
    source: 'BZ=F',
    currency: 'TRY',
    unit: 'varil',
    look: 'oil',
  },
];

const COMMODITY_MAP = new Map(COMMODITIES.map((c) => [c.symbol, c]));

export function commodityInfo(symbol: string): CommodityInfo | undefined {
  return COMMODITY_MAP.get(symbol);
}

export const METAL_OPTIONS: FixedOption[] = COMMODITIES;

/** Emtianın kaynak vadeli kontratı. */
export const METAL_SOURCE: Record<string, string> = Object.fromEntries(COMMODITIES.map((c) => [c.symbol, c.source]));

const CRYPTO_IDS = new Map(CRYPTO_COINS.map((c) => [c.code, c.id]));

/** Varlığın fiyatlandığı para birimi (ör. Ons Altın USD, Gram Altın TL). */
export function assetCurrency(kind: AssetKind, symbol: string): Currency {
  if (kind === 'metal') return commodityInfo(symbol)?.currency ?? 'TRY';
  if (kind === 'eurobond') return eurobondInfo(symbol)?.currency ?? 'USD';
  return kindInfo(kind).currency;
}

// ---------------------------------------------------------------------------
// Eurobond: T.C. Hazine eurobondları. Fiyat 100 nominal başına verilir (ör. 98,50); değer
// nominal × fiyat / 100.

const EUROBOND_MAP = new Map(EUROBONDS.map((e) => [e.code, e]));

export function eurobondInfo(isin: string): EurobondInfo | undefined {
  return EUROBOND_MAP.get(isin);
}

/** Eurobondun kısa adı: vade ayı, yılı ve döviz cinsi ("Oca 2028 USD"); listede yoksa ISIN. */
export function eurobondLabel(isin: string): string {
  const e = EUROBOND_MAP.get(isin);
  if (!e) return isin;
  const [y, m] = e.maturity.split('-').map(Number);
  return `${MONTHS_BY_LANG[getLang()][m - 1]} ${y} ${e.currency}`;
}

/**
 * Fiyatın kaç birim için verildiği: eurobondlarda 100 nominal (çarpan 0,01), diğerlerinde 1 birim.
 * Değer = miktar × fiyat × çarpan.
 */
export function priceFactor(kind: AssetKind): number {
  return kind === 'eurobond' ? 0.01 : 1;
}

/** Fiyatı yalnız elle girilen türler ("Diğer": mevduat vb.). */
export function isManualPriced(kind: AssetKind): boolean {
  return kind === 'other';
}

/**
 * Fiyatı elle de girilebilen türler: "Diğer" ve fonlar. Fon fiyatları TEFAS'tan otomatik gelir; TEFAS'ta
 * işlem görmeyen bir fonun fiyatı elle girilebilir.
 */
export function allowsManualPrice(kind: AssetKind): boolean {
  return kind === 'other' || kind === 'fund' || kind === 'bes';
}

export function assetKey(kind: AssetKind, symbol: string): string {
  return `${kind}:${symbol}`;
}

export function parseAssetKey(key: string): { kind: AssetKind; symbol: string } | null {
  const i = key.indexOf(':');
  if (i <= 0) return null;
  const kind = key.slice(0, i) as AssetKind;
  if (!KIND_MAP[kind]) return null;
  return { kind, symbol: key.slice(i + 1) };
}

/** Kullanıcının yazdığı sembolü temizler: boşluklar, BIST için ".IS", kripto için "-USD" eki atılır. */
export function normalizeSymbol(kind: AssetKind, input: string): string {
  // toUpperCase (yerel ayarsız) "i" ve "ı" harflerini "I" yapar; semboller ASCII olmalı.
  if (kind === 'other') return input.trim().toUpperCase().replace(/\s+/g, ' ');
  let s = input.trim().toUpperCase().replace(/\s+/g, '');
  if (kind === 'bist') s = s.replace(/\.IS$/, '');
  if (kind === 'us' || kind === 'etf') s = s.replace(/^([A-Z]{1,5})[-/]([A-Z])$/, '$1.$2');
  if (kind === 'crypto') s = s.replace(/-?USDT?$/, '') || s;
  return s;
}

/**
 * Fiyat kaynağındaki anahtar: Yahoo sembolü ya da listedeki kripto paralar için "CG:<CoinGecko kimliği>".
 * Elle fiyatlanan varlıklar için null.
 */
export function quoteSymbolFor(kind: AssetKind, symbol: string): string | null {
  switch (kind) {
    case 'eurobond':
      return `EB:${symbol}`;
    case 'bist':
      return `${symbol}.IS`;
    case 'us':
    case 'etf':
      // Hisse sınıfları: BRK.B → BRK-B (Yahoo biçimi)
      return symbol.replace(/\./g, '-');
    case 'crypto': {
      const id = CRYPTO_IDS.get(symbol);
      return id ? `CG:${id}` : `${symbol}-USD`;
    }
    case 'fx':
      return symbol === TRY_CASH ? null : `${symbol}TRY=X`;
    case 'metal':
      return METAL_SOURCE[symbol] ?? null;
    // TEFAS fon servisi: yatırım fonları "YAT", emeklilik (BES) fonları "EMK"
    case 'fund':
      return `TEFAS:YAT:${symbol}`;
    case 'bes':
      return `TEFAS:EMK:${symbol}`;
    case 'other':
      return null;
  }
}

export function fixedName(kind: AssetKind, symbol: string): string | undefined {
  const list = kind === 'fx' ? FX_OPTIONS : kind === 'metal' ? METAL_OPTIONS : [];
  return list.find((o) => o.symbol === symbol)?.name;
}

export function displaySymbol(kind: AssetKind, symbol: string): string {
  if (kind === 'metal') return fixedName(kind, symbol) ?? symbol;
  if (kind === 'eurobond') return eurobondLabel(symbol);
  if (isTryCash(kind, symbol)) return 'TL';
  return symbol;
}

/** Miktarın yanında gösterilecek birim: "BTC", "USD", "gram", "ons", "varil", "adet". */
export function quantityUnit(kind: AssetKind, symbol: string): string {
  if (isTryCash(kind, symbol)) return 'TL';
  if (kind === 'crypto' || kind === 'fx') return symbol;
  if (kind === 'metal') return unitLabel(commodityInfo(symbol)?.unit ?? 'gram');
  return kindInfo(kind).quantityLabel.toLocaleLowerCase(getLang() === 'en' ? 'en-US' : 'tr-TR');
}

/** Emtia biriminin gösterilen adı. */
export function unitLabel(unit: 'ons' | 'gram' | 'varil'): string {
  return unit === 'ons' ? L('ons', 'oz') : unit === 'varil' ? L('varil', 'barrel') : 'gram';
}

/** İşlem ekranındaki miktar alanının başlığı. */
export function quantityLabelFor(kind: AssetKind, symbol: string): string {
  if (kind === 'metal') {
    const unit = unitLabel(commodityInfo(symbol)?.unit ?? 'gram');
    return unit.charAt(0).toLocaleUpperCase(getLang() === 'en' ? 'en-US' : 'tr-TR') + unit.slice(1);
  }
  if (isTryCash(kind, symbol)) return L('Tutar (₺)', 'Amount (₺)');
  return kindInfo(kind).quantityLabel;
}
