// Uygulama simgelerini üretir: assets/icon.png (iOS), splash-icon.png, apple-touch-icon.png (web'de
// "Ana Ekrana Ekle"), Android uyarlanabilir simge parçaları ve favicon.png.
//
// Simge: düz mürekkep (sıcak siyah) zemin üstünde pirinç madalyon içinde bilge yatırımcı karakteri
// (src/components/mascot-art.ts), altında küçük GENIUS yazısı; ikisi tek logo. Renk geçişi yok.
// Android'in tek renk simgesinde ayrıntı kaybolmasın diye yalnız logodaki italik "G" kullanılır.
//
// Kullanım (Playwright gerekir; çizim tarayıcıda yapılır):
//   npx tsx scripts/build-app-icons.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { lockupSvg, LOCKUP_VIEWBOX, MASCOT_ART, MASCOT_COLORS } from '../src/components/mascot-art.ts';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const INK = '#1C1A17';
const CREAM = '#F2EDE3';
const BRASS = '#D9A25B';

// Kare içinde ortalanmış tam logo; fill: logonun yüksekliğinin kareye oranı
function centeredLockup(size, fill) {
  const h = size * fill;
  const w = (h * LOCKUP_VIEWBOX.width) / LOCKUP_VIEWBOX.height;
  return lockupSvg({ fg: CREAM, accent: BRASS, disc: BRASS }).replace(
    '<svg ',
    `<svg x="${(size - w) / 2}" y="${(size - h) / 2}" width="${w}" height="${h}" `,
  );
}

// Yalnız madalyon (yazısız), küçük boyutlar için. Logodaki yerleşimin aynısı: madalyon merkezi (300, 290),
// yarıçap 280, çizim translate(10 -25.5) scale(1.45).
function disc(size) {
  const art = MASCOT_ART.replace(/\{(\w+)\}/g, (_, k) => MASCOT_COLORS[k] ?? k);
  const c = size / 2;
  const r = size * 0.47;
  const s = r / 280;
  return `<defs><clipPath id="d"><circle cx="${c}" cy="${c}" r="${r}"/></clipPath></defs>
<circle cx="${c}" cy="${c}" r="${r}" fill="${BRASS}"/>
<g clip-path="url(#d)"><g transform="translate(${c - 290 * s} ${c - 315.5 * s}) scale(${1.45 * s})">${art}</g></g>`;
}

// Android tek renk simgesi: logodaki italik "G" (tarayıcıda ölçülüp ortalanır)
const paths = readFileSync(new URL('../src/components/genius-logo-paths.ts', import.meta.url), 'utf8');
const fg = paths.match(/LOGO_FG =\s*'([^']*)'/)[1];
const accent = paths.match(/LOGO_ACCENT =\s*'([^']*)'/)[1];
const gOuter = fg.slice(0, fg.indexOf('M', 1));
const gBar = accent.slice(0, accent.indexOf('M', 1));
const gMark = (scale) =>
  `<g class="mark" data-scale="${scale}"><g transform="skewX(-10)"><path d="${gOuter}" fill="#FFFFFF"/><path d="${gBar}" fill="#FFFFFF"/></g></g>`;

const svg = (size, body, bg = true) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
${bg ? `<rect width="${size}" height="${size}" fill="${INK}"/>` : ''}${body}</svg>`;

const outputs = [
  // iOS: tam kare, saydamlık yok (köşeleri iOS yuvarlar)
  { file: 'assets/icon.png', size: 1024, svg: svg(1024, centeredLockup(1024, 0.88)) },
  // Web: iPhone'da "Ana Ekrana Ekle" simgesi
  { file: 'assets/apple-touch-icon.png', size: 180, svg: svg(180, centeredLockup(180, 0.88)) },
  // Açılış ekranı: koyu zemin üstünde (app.json backgroundColor) saydam logo
  {
    file: 'assets/splash-icon.png',
    size: 1024,
    svg: svg(1024, centeredLockup(1024, 0.96), false),
    transparent: true,
  },
  // Android uyarlanabilir simge: güvenli alan ortadaki %66
  {
    file: 'assets/android-icon-foreground.png',
    size: 512,
    svg: svg(512, centeredLockup(512, 0.6), false),
    transparent: true,
  },
  { file: 'assets/android-icon-background.png', size: 512, svg: svg(512, '') },
  {
    file: 'assets/android-icon-monochrome.png',
    size: 432,
    svg: svg(432, gMark(0.44), false),
    transparent: true,
  },
  { file: 'assets/favicon.png', size: 48, svg: svg(48, disc(48)) },
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const o of outputs) {
  await page.setViewportSize({ width: o.size, height: o.size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${o.svg}</body></html>`);
  // "G" işaretini sınır kutusuna göre ortala ve ölçekle (optik denge için çok az yukarıda)
  await page.evaluate((size) => {
    for (const g of document.querySelectorAll('g.mark')) {
      const box = g.getBBox();
      const k = (size * Number(g.dataset.scale)) / Math.max(box.width, box.height);
      const tx = size / 2 - (box.x + box.width / 2) * k;
      const ty = size / 2 - (box.y + box.height / 2) * k - size * 0.01;
      g.setAttribute('transform', `translate(${tx} ${ty}) scale(${k})`);
    }
  }, o.size);
  await page.locator('body > svg').screenshot({ path: o.file, omitBackground: Boolean(o.transparent) });
  console.log(o.file, `${o.size}×${o.size}`);
}
await browser.close();
