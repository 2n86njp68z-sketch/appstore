// Uygulama simgelerini üretir: assets/icon.png (iOS), splash-icon.png, apple-touch-icon.png (web'de
// "Ana Ekrana Ekle"), Android uyarlanabilir simge parçaları ve favicon.png. Simge: uygulamanın bej (kağıt)
// zemini üstünde mürekkep renkli GENIUS yazısı, uygulamadaki gibi sol alttan sağ üste hafifçe eğik; G'nin
// çubuğu ve oklu I pirinç renginde. Yazının okunmadığı küçük boyutlarda (favicon, Android tek renk simgesi)
// yalnız italik "G" kullanılır.
//
// Kullanım (Playwright gerekir; çizim tarayıcıda yapılır):
//   node scripts/build-app-icons.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

// G'nin çizgileri logo dosyasından: dış kavis ve renkli çubuk ayrı
const paths = readFileSync(new URL('../src/components/genius-logo-paths.ts', import.meta.url), 'utf8');
const fg = paths.match(/LOGO_FG =\s*'([^']*)'/)[1];
const accent = paths.match(/LOGO_ACCENT =\s*'([^']*)'/)[1];
const gOuter = fg.slice(0, fg.indexOf('M', 1));
const gBar = accent.slice(0, accent.indexOf('M', 1));

// Yazının eğimi uygulamadaki logoyla aynı (src/components/genius-logo.tsx)
const logoSrc = readFileSync(new URL('../src/components/genius-logo.tsx', import.meta.url), 'utf8');
const TILT = Number(logoSrc.match(/WORDMARK_TILT = (-?[\d.]+)/)[1]);

// İşaretler tarayıcıda ölçülerek ortalanır (data-scale: simgedeki en büyük kenarın simgeye oranı).
// Renkler uygulamanın gündüz temasından (src/constants/theme.ts): zemin, yazı ve pirinç vurgu
const PAPER = '#F4F1EA';
const INK = '#1C1A17';
const BRASS = '#A8671E';

function gMark({ scale, fill, accent = true }) {
  const bar = accent ? BRASS : fill;
  return `<g class="mark" data-scale="${scale}"><g transform="skewX(-10)"><path d="${gOuter}" fill="${fill}"/><path d="${gBar}" fill="${bar}"/></g></g>`;
}

function wordMark({ scale, fill }) {
  return `<g class="mark" data-scale="${scale}"><g transform="rotate(${TILT})"><g transform="skewX(-10)"><path d="${fg}" fill="${fill}"/><path d="${accent}" fill="${BRASS}"/></g></g></g>`;
}

const svg = (
  size,
  body,
  bg = true,
) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
${bg ? `<rect width="${size}" height="${size}" fill="${PAPER}"/>` : ''}${body}</svg>`;

const outputs = [
  // iOS: tam kare, saydamlık yok (köşeleri iOS yuvarlar)
  { file: 'assets/icon.png', size: 1024, svg: svg(1024, wordMark({ scale: 0.76, fill: INK })) },
  // Web: iPhone'da "Ana Ekrana Ekle" simgesi
  { file: 'assets/apple-touch-icon.png', size: 180, svg: svg(180, wordMark({ scale: 0.76, fill: INK })) },
  // Açılış ekranı: bej zemin üstünde (app.json backgroundColor) saydam yazı
  {
    file: 'assets/splash-icon.png',
    size: 512,
    svg: svg(512, wordMark({ scale: 0.96, fill: INK }), false),
    transparent: true,
  },
  // Android uyarlanabilir simge: güvenli alan ortadaki %66
  {
    file: 'assets/android-icon-foreground.png',
    size: 512,
    svg: svg(512, wordMark({ scale: 0.62, fill: INK }), false),
    transparent: true,
  },
  { file: 'assets/android-icon-background.png', size: 512, svg: svg(512, '') },
  {
    file: 'assets/android-icon-monochrome.png',
    size: 432,
    svg: svg(432, gMark({ scale: 0.44, fill: '#FFFFFF', accent: false }), false),
    transparent: true,
  },
  { file: 'assets/favicon.png', size: 48, svg: svg(48, gMark({ scale: 0.66, fill: INK })) },
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const o of outputs) {
  await page.setViewportSize({ width: o.size, height: o.size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${o.svg}</body></html>`);
  // G'yi sınır kutusuna göre ortala ve ölçekle (optik denge için çok az yukarıda)
  await page.evaluate((size) => {
    for (const g of document.querySelectorAll('g.mark')) {
      const box = g.getBBox();
      const k = (size * Number(g.dataset.scale)) / Math.max(box.width, box.height);
      const tx = size / 2 - (box.x + box.width / 2) * k;
      const ty = size / 2 - (box.y + box.height / 2) * k - size * 0.01;
      g.setAttribute('transform', `translate(${tx} ${ty}) scale(${k})`);
    }
  }, o.size);
  await page.locator('svg').screenshot({ path: o.file, omitBackground: Boolean(o.transparent) });
  console.log(o.file, `${o.size}×${o.size}`);
}
await browser.close();
