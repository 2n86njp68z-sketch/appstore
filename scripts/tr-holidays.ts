/**
 * Türkiye'nin resmi tatilleri (piyasaların ve bankaların kapalı olduğu günler), sağlık kontrolü için.
 *
 * - Sabit tatiller her yıl aynı gün.
 * - Ramazan ve Kurban bayramları her yıl değişir: Borsa İstanbul'un o yılın tatil duyurusundaki tarihler
 *   (2027: duyuru 15666, "2027 Yılı Resmi Tatil Günleri Nedeniyle Borsa Piyasa ve Pazarlarında Uygulanacak
 *   İşlem, Tescil ve Takas Esasları"). Yeni yılın duyurusu çıkınca BAYRAMS'a eklenir; eklenmemiş yıl için
 *   kontrol bir hatırlatma yazar.
 * - Arefe ve 28 Ekim yarım gün: piyasalar öğlene kadar açık.
 */

export interface TrHoliday {
  name: string;
  /** Yarım gün (öğleden sonra kapalı). */
  half?: boolean;
}

const FIXED: Record<string, string> = {
  '01-01': 'Yılbaşı',
  '04-23': 'Ulusal Egemenlik ve Çocuk Bayramı',
  '05-01': 'Emek ve Dayanışma Günü',
  '05-19': 'Atatürk’ü Anma, Gençlik ve Spor Bayramı',
  '07-15': 'Demokrasi ve Milli Birlik Günü',
  '08-30': 'Zafer Bayramı',
  '10-29': 'Cumhuriyet Bayramı',
};

/** 28 Ekim her yıl yarım gün (Cumhuriyet Bayramı arefesi). */
const FIXED_HALF: Record<string, string> = { '10-28': 'Cumhuriyet Bayramı arefesi' };

/** Yıla göre bayram günleri (arefe yarım gün); Borsa İstanbul duyurusundan. */
const BAYRAMS: Record<number, { date: string; name: string; half?: boolean }[]> = {
  2027: [
    { date: '2027-03-08', name: 'Ramazan Bayramı arefesi', half: true },
    { date: '2027-03-09', name: 'Ramazan Bayramı' },
    { date: '2027-03-10', name: 'Ramazan Bayramı' },
    { date: '2027-03-11', name: 'Ramazan Bayramı' },
    { date: '2027-05-15', name: 'Kurban Bayramı arefesi', half: true },
    { date: '2027-05-16', name: 'Kurban Bayramı' },
    { date: '2027-05-17', name: 'Kurban Bayramı' },
    { date: '2027-05-18', name: 'Kurban Bayramı' },
    { date: '2027-05-19', name: 'Kurban Bayramı' },
  ],
};

/** Bayram tarihleri eklenmiş mi (eklenmemişse kontrol hatırlatır). */
export function hasBayramDates(year: number): boolean {
  return year in BAYRAMS;
}

/** "YYYY-AA-GG" günü resmi tatilse adı (yarım günse half: true); değilse undefined. */
export function trHoliday(date: string): TrHoliday | undefined {
  const md = date.slice(5);
  const bayram = BAYRAMS[Number(date.slice(0, 4))]?.find((b) => b.date === date);
  // Tam gün tatil yarım günü ezer (ör. 19 Mayıs hem Kurban Bayramı hem sabit tatil)
  if (FIXED[md]) return { name: bayram && !bayram.half ? `${FIXED[md]} · ${bayram.name}` : FIXED[md] };
  if (bayram) return bayram.half ? { name: bayram.name, half: true } : { name: bayram.name };
  if (FIXED_HALF[md]) return { name: FIXED_HALF[md], half: true };
  return undefined;
}

/** Piyasaların tam gün açık olmadığı gün mü: hafta sonu ya da tam gün resmi tatil. */
export function isClosedDay(date: string): boolean {
  const w = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (w === 0 || w === 6) return true;
  const h = trHoliday(date);
  return !!h && !h.half;
}
