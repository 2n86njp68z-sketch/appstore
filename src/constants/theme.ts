import { useColorScheme, type TextStyle } from 'react-native';

/**
 * Renkler: sıcak kâğıt tonu zemin, mürekkep siyahı yazı, tek imza rengi olarak pirinç (accent). Dolgulu
 * düğmeler mürekkep renginde; kâr/zarar için doygunluğu düşük yeşil ve kırmızı. Gece modu saf siyah değil,
 * sıcak kömür tonu.
 * - tint: dolgulu düğmeler (mürekkep), accent: imza rengi (seçili durumlar, logo), link: yazı bağlantıları
 * - positive/negative: kâr/zarar yazıları; *Soft: arka plan rozetleri; buy/sell: düğme dolguları
 */
export const Colors = {
  light: {
    background: '#F4F1EA',
    card: '#FFFFFF',
    chip: '#ECE7DD',
    border: '#E3DDD1',
    text: '#1C1A17',
    textSecondary: '#6B655B',
    textTertiary: '#A19A8E',
    tint: '#1C1A17',
    tintText: '#F7F4EE',
    tintSoft: '#ECE7DD',
    accent: '#A8671E',
    link: '#8C5517',
    positive: '#1F6A45',
    positiveSoft: '#E4EEE6',
    negative: '#B0302A',
    negativeSoft: '#F5E4E1',
    buy: '#1F6A45',
    sell: '#B0302A',
    warning: '#85580A',
    warningBg: '#F4E8CC',
  },
  dark: {
    background: '#141311',
    card: '#1D1C19',
    chip: '#282621',
    border: '#302D28',
    text: '#EEE9DF',
    textSecondary: '#A39C8F',
    textTertiary: '#6E685E',
    tint: '#EEE9DF',
    tintText: '#141311',
    tintSoft: '#282621',
    accent: '#D9A25B',
    link: '#E0B06E',
    positive: '#6CC193',
    positiveSoft: '#18291F',
    negative: '#EE8274',
    negativeSoft: '#341C1A',
    buy: '#2E8558',
    sell: '#C24434',
    warning: '#E2B65C',
    warningBg: '#2E2616',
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
 * Yazı tipleri: arayüz IBM Plex Sans, büyük rakamlar ve başlıklar IBM Plex Serif (ikisi de ₺, Türkçe
 * harfler ve hizalı rakamlar içerir).
 */
export const Font = {
  regular: 'IBMPlexSans_400Regular',
  medium: 'IBMPlexSans_500Medium',
  semibold: 'IBMPlexSans_600SemiBold',
  bold: 'IBMPlexSans_700Bold',
  extrabold: 'IBMPlexSans_700Bold',
  serif: 'IBMPlexSerif_500Medium',
  serifRegular: 'IBMPlexSerif_400Regular',
  serifSemibold: 'IBMPlexSerif_600SemiBold',
} as const;

const tabular: TextStyle['fontVariant'] = ['tabular-nums'];

/** Yazı stilleri. Özel yazı tipinde kalınlık fontFamily ile seçilir (fontWeight kullanılmaz). */
export const Type = {
  display: { fontFamily: Font.serif, fontSize: 32, letterSpacing: -0.6, fontVariant: tabular },
  title: { fontFamily: Font.serif, fontSize: 21, letterSpacing: -0.2 },
  headline: { fontFamily: Font.semibold, fontSize: 16, letterSpacing: -0.1 },
  body: { fontFamily: Font.regular, fontSize: 15 },
  bodyStrong: { fontFamily: Font.medium, fontSize: 15 },
  subhead: { fontFamily: Font.regular, fontSize: 13 },
  caption: { fontFamily: Font.medium, fontSize: 12 },
  overline: { fontFamily: Font.medium, fontSize: 10.5, letterSpacing: 1.4 },
  number: { fontFamily: Font.medium, fontVariant: tabular },
} satisfies Record<string, TextStyle>;

/** Köşeler: küçük ve tutarlı (kartlar 12, alanlar 8). */
export const Radius = { sm: 6, md: 8, lg: 12, pill: 999 } as const;
