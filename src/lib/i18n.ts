/**
 * Dil: Türkçe (varsayılan) ya da İngilizce. Metinler yazıldıkları yerde iki dilde verilir: L('Toplam', 'Total').
 * Seçili dil modül düzeyinde tutulur; dil değişince uygulama ağacı yeniden kurulur (_layout.tsx), böylece her
 * metin yeni dille yeniden hesaplanır. İngilizce sürümde tutarlar her zaman dolar bazlıdır.
 */
export type Lang = 'tr' | 'en';

let current: Lang = 'tr';

export function getLang(): Lang {
  return current;
}

export function setLangGlobal(lang: Lang) {
  current = lang;
}

export const isEn = () => current === 'en';

/** Seçili dildeki metin. */
export function L(tr: string, en: string): string {
  return current === 'en' ? en : tr;
}

export const MONTHS_LONG: Record<Lang, string[]> = {
  tr: ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'],
  en: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
};
export const MONTHS_SHORT: Record<Lang, string[]> = {
  tr: ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

/** "2026-11-30" → "30 Kas 2026" / "Nov 30, 2026" (withYear=false: "30 Kas" / "Nov 30"). */
export function shortDateLabel(iso: string, withYear = true): string {
  const [y, m, d] = iso.split('-');
  const mon = MONTHS_SHORT[current][Number(m) - 1];
  if (current === 'en') return `${mon} ${Number(d)}${withYear ? `, ${y}` : ''}`;
  return `${Number(d)} ${mon}${withYear ? ` ${y}` : ''}`;
}

/** "2026-11" → "Kasım 2026" / "November 2026". */
export function monthYearLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS_LONG[current][m - 1]} ${y}`;
}
