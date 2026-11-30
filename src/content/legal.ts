/**
 * Gizlilik politikası, yasal uyarı ve veri kaynakları. Aynı metin uygulamada (Hakkında, Gizlilik) ve web'de
 * (scripts/build-legal-html.ts ile üretilen privacy.html; App Store Connect'teki gizlilik bağlantısı) gösterilir.
 */

import { getLang } from '../lib/i18n';

export const SITE_URL = 'https://2n86njp68z-sketch.github.io/appstore/';
export const PRIVACY_URL = `${SITE_URL}privacy.html`;
export const SUPPORT_URL = `${SITE_URL}support.html`;
export const LEGAL_UPDATED = '27 Kasım 2026';

export const DISCLAIMER =
  'GENIUS bir portföy takip aracıdır, yatırım danışmanlığı hizmeti vermez. Burada yer alan bilgi, hesap ve öneriler ' +
  'yatırım danışmanlığı kapsamında değildir; yatırım tavsiyesi değildir. Fiyatlar gecikmeli olabilir ya da hata ' +
  'içerebilir. Yatırım kararlarını kendi araştırmana ve risk tercihlerine göre ver.';

export const DISCLAIMER_EN =
  'GENIUS is a portfolio tracking tool and does not provide investment advisory services. The information, ' +
  'calculations and suggestions here are not investment advice. Prices may be delayed or contain errors. ' +
  'Make investment decisions based on your own research and risk preferences.';

export interface DataSource {
  name: string;
  /** İngilizce sürümdeki ad (farklıysa). */
  nameEn?: string;
  use: string;
  /** İngilizce sürümdeki açıklama. */
  useEn: string;
  url: string;
}

export const DATA_SOURCES: DataSource[] = [
  {
    name: 'Yahoo Finance',
    use: 'BIST ve ABD hisseleri, ETF, döviz, emtia ve endeks fiyatları; geçmiş fiyatlar; ABD bölünme ve temettüleri',
    useEn: 'BIST and US stocks, ETFs, FX, commodities and index prices; price history; US splits and dividends',
    url: 'https://finance.yahoo.com',
  },
  {
    name: 'CoinGecko',
    use: 'Kripto para fiyatları ve geçmişi',
    useEn: 'Crypto prices and history',
    url: 'https://www.coingecko.com',
  },
  {
    name: 'TEFAS',
    use: 'Yatırım ve emeklilik (BES) fonu fiyatları',
    useEn: 'Mutual and pension (BES) fund prices',
    url: 'https://www.tefas.gov.tr',
  },
  {
    name: 'Borsa İstanbul',
    use: 'BIST 100 getiri endeksi (temettüler dahil)',
    useEn: 'BIST 100 total return index (dividends included)',
    url: 'https://www.borsaistanbul.com',
  },
  {
    name: 'Türkiye Cumhuriyet Merkez Bankası',
    nameEn: 'Central Bank of the Republic of Türkiye',
    use: 'TÜFE aylık değişimleri (enflasyon karşılaştırması)',
    useEn: 'Monthly CPI changes (inflation comparison)',
    url: 'https://www.tcmb.gov.tr',
  },
  {
    name: 'OECD',
    use: 'TÜFE (TCMB verisine ulaşılamazsa yedek)',
    useEn: 'CPI (fallback when CBRT data is unavailable)',
    url: 'https://data.oecd.org',
  },
  {
    name: 'İş Yatırım',
    use: 'BIST şirketlerinin bedelsiz sermaye artırımı ve temettü kayıtları',
    useEn: 'Bonus issues and dividend records of BIST companies',
    url: 'https://www.isyatirim.com.tr',
  },
  {
    name: 'Ziraat Bankası',
    use: 'Hazine eurobond fiyatları ve getirileri',
    useEn: 'Turkish Treasury Eurobond prices and yields',
    url: 'https://www.ziraatbank.com.tr',
  },
  {
    name: 'Şirketlerin web siteleri',
    nameEn: 'Company websites',
    use: 'Hisse ve ETF logoları',
    useEn: 'Stock and ETF logos',
    url: 'https://www.kap.org.tr',
  },
];

export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    title: 'Özet',
    paragraphs: [
      'GENIUS hesap açmanı istemez ve kişisel veri toplamaz. Girdiğin işlemler, hedef oranlar, fiyat alarmları ve ayarlar yalnızca kendi cihazında saklanır; geliştiriciye ya da başka birine gönderilmez. Uygulamada reklam, analitik ya da izleme (tracking) yoktur.',
    ],
  },
  {
    title: 'Cihazında saklanan veriler',
    paragraphs: [
      'Alım-satım işlemlerin, elle girdiğin fiyatlar, portföy adları, dengeleme hedefleri, fiyat alarmları, seçtiğin para birimi ve son çekilen fiyatlar uygulamanın cihazdaki yerel deposunda tutulur. Uygulamayı silersen bu veriler de silinir.',
      "Ana ekran widget'ı için portföy değeri ve günlük değişim gibi özet metinler, cihazdaki uygulama ile widget arasında paylaşılan alanda (App Group) tutulur.",
    ],
  },
  {
    title: 'Fiyat verisi için yapılan istekler',
    paragraphs: [
      'Güncel ve geçmiş fiyatları göstermek için uygulama doğrudan aşağıdaki "Veri kaynakları" bölümündeki hizmetlere istek gönderir. Bu isteklerde yalnızca fiyatı sorulan varlığın kodu (ör. THYAO.IS, bitcoin, fon kodu) ve tarih aralığı bulunur; miktarların, tutarların ya da kişisel bilgilerin gönderilmez.',
      'Bu hizmetler, her internet isteğinde olduğu gibi IP adresini ve hangi varlıkların fiyatının sorulduğunu görebilir. Bu bilgiler o hizmetlerin kendi gizlilik politikalarına tabidir.',
    ],
  },
  {
    title: 'Bildirimler',
    paragraphs: [
      "Fiyat alarmları cihazında yerel bildirim olarak oluşturulur. Bildirim için bir sunucu kullanılmaz; bildirim iznini istediğin zaman iPhone Ayarlar'ından kapatabilirsin.",
    ],
  },
  {
    title: 'Yedekleme ve aktarma',
    paragraphs: [
      'Yedeği dışa aktardığında dosya yalnızca senin seçtiğin yere (ör. Dosyalar, iCloud Drive, AirDrop) kaydedilir. Yedekten geri yükleme ve Scriptable verilerini aktarma, seçtiğin dosya cihazında okunarak yapılır; dosya hiçbir sunucuya gönderilmez.',
    ],
  },
  {
    title: 'Web sürümü',
    paragraphs: [
      'Web sürümü GitHub Pages üzerinde yayınlanır. Fiyatlar sitenin yanında hazırlanmış dosyalardan okunur; girdiğin veriler yalnızca tarayıcının yerel deposunda kalır. GitHub, siteye erişimle ilgili teknik kayıtlar (ör. IP adresi) tutabilir.',
    ],
  },
  {
    title: 'Çocuklar',
    paragraphs: ['Uygulama çocuklara yönelik değildir ve kimseden bilerek kişisel veri toplamaz.'],
  },
  {
    title: 'Değişiklikler',
    paragraphs: [`Bu metin değişirse güncel hâli bu sayfada yayınlanır. Son güncelleme: ${LEGAL_UPDATED}.`],
  },
];

export const PRIVACY_SECTIONS_EN: LegalSection[] = [
  {
    title: 'Summary',
    paragraphs: [
      'GENIUS does not ask you to create an account and does not collect personal data. Your transactions, target weights, price alerts and settings are stored only on your own device and are never sent to the developer or anyone else. The app has no ads, analytics or tracking.',
    ],
  },
  {
    title: 'Data stored on your device',
    paragraphs: [
      'Your trades, manually entered prices, portfolio names, rebalancing targets, price alerts, chosen currency and language, and the latest fetched prices are kept in the app’s local storage on your device. Deleting the app deletes this data too.',
      'Summary text for the home screen widget, such as portfolio value and daily change, is kept in an area shared by the app and the widget on your device (App Group).',
    ],
  },
  {
    title: 'Requests for price data',
    paragraphs: [
      'To show current and past prices, the app sends requests directly to the services listed under "Data sources" below. These requests contain only the code of the asset being priced (e.g. THYAO.IS, bitcoin, a fund code) and a date range; your quantities, amounts and personal details are never sent.',
      'As with any internet request, these services can see your IP address and which assets were priced. That information is subject to their own privacy policies.',
    ],
  },
  {
    title: 'Notifications',
    paragraphs: [
      'Price alerts are created as local notifications on your device. No server is used; you can turn notification permission off any time in iPhone Settings.',
    ],
  },
  {
    title: 'Backup and import',
    paragraphs: [
      'When you export a backup, the file is saved only where you choose (e.g. Files, iCloud Drive, AirDrop). Restoring a backup and importing Scriptable data read the selected file on your device; the file is never sent to a server.',
    ],
  },
  {
    title: 'Web version',
    paragraphs: [
      'The web version is published on GitHub Pages. Prices are read from files prepared alongside the site; the data you enter stays only in your browser’s local storage. GitHub may keep technical access logs (e.g. IP address).',
    ],
  },
  {
    title: 'Children',
    paragraphs: ['The app is not directed at children and does not knowingly collect personal data from anyone.'],
  },
  {
    title: 'Changes',
    paragraphs: [
      `If this policy changes, the current version is published on this page. Last updated: ${LEGAL_UPDATED}.`,
    ],
  },
];

/** Uygulamadaki dile göre metinler. */
export const disclaimerText = () => (getLang() === 'en' ? DISCLAIMER_EN : DISCLAIMER);
export const privacySections = () => (getLang() === 'en' ? PRIVACY_SECTIONS_EN : PRIVACY_SECTIONS);
export const sourceName = (s: DataSource) => (getLang() === 'en' ? (s.nameEn ?? s.name) : s.name);
export const sourceUse = (s: DataSource) => (getLang() === 'en' ? s.useEn : s.use);

export const SUPPORT_SECTIONS: LegalSection[] = [
  {
    title: 'Sık sorulanlar',
    paragraphs: [
      'Verilerim nerede? Yalnızca cihazında. Telefon değiştirirken Ayarlar → Yedekleme → "Yedeği dışa aktar" ile dosyayı kaydet, yeni telefonda "Yedekten geri yükle" ile yükle.',
      "Fiyatlar neden gecikmeli? Ücretsiz kaynaklar borsa fiyatlarını genellikle 15 dakika gecikmeli verir. Fon fiyatları TEFAS'ta günde bir kez açıklanır.",
      'Fiyat alarmı neden hemen gelmedi? Uygulama kapalıyken kontrolün zamanını iPhone belirler; anlık değildir. Uygulama açıkken her yenilemede kontrol edilir.',
      'Bir fiyat yanlış görünüyor. Varlık sayfasında fiyat kaynağı yoksa ya da yanlışsa (ör. mevduat, TEFAS\'ta olmayan fon) "Fiyatı elle güncelle" ile düzeltebilirsin.',
    ],
  },
];
