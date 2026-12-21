import { useColorScheme, type TextStyle } from 'react-native';

/**
 * Renkler: beyaz zemin, mürekkep siyahı yazı. İmza rengi (accent) yalnız logoda ve
 * birkaç küçük simgede; dolgulu düğmeler mürekkep renginde; kâr/zarar için doygunluğu düşük yeşil ve kırmızı.
 * Zemin beyaz, kartlar açık gri blok; gece modu siyah zemin, koyu gri bloklar.
 * - tint: dolgulu düğmeler (mürekkep), accent: imza rengi (seçili durumlar, logo), link: yazı bağlantıları
 * - positive/negative: kâr/zarar yazıları; *Soft: arka plan rozetleri; buy/sell: düğme dolguları
 */
export const Colors = {
  light: {
    background: '#FFFFFF',
    card: '#F4F4F1',
    chip: '#EAEAE6',
    border: '#E2E2DD',
    text: '#161616',
    textSecondary: '#62625C',
    textTertiary: '#9C9C95',
    tint: '#161616',
    tintText: '#FFFFFF',
    tintSoft: '#EAEAE6',
    accent: '#A8671E',
    link: '#8C5517',
    positive: '#1B7046',
    positiveSoft: '#E3F0E8',
    negative: '#BE3328',
    negativeSoft: '#F8E5E2',
    buy: '#1B7046',
    sell: '#BE3328',
    warning: '#85580A',
    warningBg: '#F5EBD3',
  },
  dark: {
    background: '#000000',
    card: '#141414',
    chip: '#232323',
    border: '#2A2A2A',
    text: '#F1F1EE',
    textSecondary: '#A1A19B',
    textTertiary: '#6B6B66',
    tint: '#F1F1EE',
    tintText: '#000000',
    tintSoft: '#232323',
    accent: '#D9A25B',
    link: '#E0B06E',
    positive: '#62C08D',
    positiveSoft: '#16271D',
    negative: '#EF7F70',
    negativeSoft: '#331B19',
    buy: '#2A8456',
    sell: '#C4402F',
    warning: '#E2B65C',
    warningBg: '#2C2517',
  },
} as const;

export type ThemeColors = { [K in keyof typeof Colors.light]: string };

export function useColors(): ThemeColors {
  const scheme = useColorScheme();
  return Colors[scheme === 'dark' ? 'dark' : 'light'];
}

/** Kâr yeşil, zarar kırmızı, sıfır nötr. */
export function pnlColor(colors: ThemeColors, value: number | undefined, neutral = colors.textSecondary): string {
  if (value == null || Math.abs(value) < 0.005) return neutral;
  return value > 0 ? colors.positive : colors.negative;
}

/** Kâr/zarar rozetinin arka planı. */
export function pnlSoft(colors: ThemeColors, value: number | undefined): string {
  if (value == null || Math.abs(value) < 0.005) return colors.chip;
  return value > 0 ? colors.positiveSoft : colors.negativeSoft;
}

/**
 * Yazı tipi: her yerde IBM Plex Sans (₺, Türkçe harfler ve hizalı rakamlar içerir). "serif" anahtarları
 * eskiden IBM Plex Serif'ti; büyük rakam ve başlıklarda kullanılan kalınlıkları gösterir.
 */
export const Font = {
  regular: 'IBMPlexSans_400Regular',
  medium: 'IBMPlexSans_500Medium',
  semibold: 'IBMPlexSans_600SemiBold',
  bold: 'IBMPlexSans_700Bold',
  extrabold: 'IBMPlexSans_700Bold',
  serif: 'IBMPlexSans_600SemiBold',
  serifRegular: 'IBMPlexSans_500Medium',
  serifSemibold: 'IBMPlexSans_600SemiBold',
} as const;

const tabular: TextStyle['fontVariant'] = ['tabular-nums'];

/** Yazı stilleri. Özel yazı tipinde kalınlık fontFamily ile seçilir (fontWeight kullanılmaz). */
export const Type = {
  display: { fontFamily: Font.serif, fontSize: 34, letterSpacing: -1.2, fontVariant: tabular },
  title: { fontFamily: Font.bold, fontSize: 22, letterSpacing: -0.5 },
  headline: { fontFamily: Font.semibold, fontSize: 16, letterSpacing: -0.1 },
  body: { fontFamily: Font.regular, fontSize: 15 },
  bodyStrong: { fontFamily: Font.medium, fontSize: 15 },
  subhead: { fontFamily: Font.regular, fontSize: 13 },
  caption: { fontFamily: Font.medium, fontSize: 12 },
  overline: { fontFamily: Font.medium, fontSize: 12.5, letterSpacing: 0 },
  number: { fontFamily: Font.medium, fontVariant: tabular },
} satisfies Record<string, TextStyle>;

/** Köşeler: küçük ve tutarlı (kartlar 10, alanlar 8). */
export const Radius = { sm: 6, md: 8, lg: 10, pill: 999 } as const;
