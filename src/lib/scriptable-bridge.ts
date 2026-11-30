import type { Transaction } from './types';

/**
 * GENIUS → Ne Alayım / USD Getiri köprüsü. GENIUS'ta bir alım ya da satım kaydedilince Scriptable'daki "GENIUS
 * Kaydet" scripti bir bağlantıyla çalıştırılır (scriptable:///run/…). Script, Ne Alayım'ın "Aldım/Yaptım" dediğinde
 * yaptığının aynısını yapar: ne_alayim.json'daki lotu günceller ve lot_log.json'a o anki fiyatlarla bir kayıt
 * düşer; USD Getiri alım/satımı oradan okur. İş bitince Scriptable GENIUS'a geri döner.
 *
 * Ne Alayım'daki defterler: BIST hisseleri, ABD hisseleri (ETF dahil, dolar), BES fonları ve altın (Tether Gold,
 * XAUT; fiyatı TL). Diğer varlıklar (TEFAS fonları, emtia, nakit, eurobond) Ne Alayım'da olmadığı için gönderilmez.
 */

export const BRIDGE_SCRIPT_NAME = 'GENIUS Kaydet';

export type BridgeBook = 'bist' | 'us' | 'bes' | 'altin';

export interface BridgeTrade {
  book: BridgeBook;
  ticker: string;
  /** Lot farkı: alışta +, satışta −. */
  dl: number;
  /** Birim fiyat: BIST, BES ve altında TL; ABD'de dolar. Bilinmiyorsa 0 (script son bilinen fiyatı kullanır). */
  price: number;
  /** İşlem zamanı (ms). */
  ms: number;
}

/** İşlemin Ne Alayım karşılığı; Ne Alayım'da olmayan türlerde null. usdTry: işlem günündeki kur (altın için). */
export function bridgeTrade(t: Transaction, usdTry: number | undefined, now: number = Date.now()): BridgeTrade | null {
  let book: BridgeBook;
  let price = t.price;
  if (t.kind === 'bist') book = 'bist';
  else if (t.kind === 'us' || t.kind === 'etf') book = 'us';
  else if (t.kind === 'bes') book = 'bes';
  else if (t.kind === 'crypto' && t.symbol === 'XAUT') {
    book = 'altin';
    price = usdTry && usdTry > 0 ? t.price * usdTry : 0;
  } else return null;
  const today = new Date(now).toISOString().slice(0, 10);
  // Bugünkü işlem şu ana; geriye tarihli işlem o günün öğlesine (İstanbul) yazılır
  const ms = t.date >= today ? now : Date.parse(`${t.date}T09:00:00Z`);
  return {
    book,
    ticker: book === 'altin' ? 'ALTIN' : t.symbol,
    dl: t.side === 'buy' ? t.quantity : -t.quantity,
    price: Math.round(price * 1e6) / 1e6,
    ms,
  };
}

/**
 * Scriptable'da köprü scriptini çalıştıran bağlantı (Scriptable'ın "scripti bağlantıyla çalıştır" biçimi:
 * scriptable:///run/Ad?…). Parametreler scriptte args.queryParameters ile okunur; script bitince r'deki adresi
 * (GENIUS) açarak geri döner. geniusLink verilirse script onu saklar (Ne Alayım lot değişikliklerini GENIUS'a bu
 * bağlantıyla gönderir).
 */
export function bridgeUrl(trade: BridgeTrade | null, returnUrl: string, geniusLink?: string): string {
  const q = [
    ...(trade
      ? [
          ['b', trade.book],
          ['t', trade.ticker],
          ['dl', String(trade.dl)],
          ['p', String(trade.price)],
          ['ms', String(trade.ms)],
        ]
      : []),
    ...(geniusLink ? [['g', geniusLink]] : []),
    ['r', returnUrl],
  ]
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  return `scriptable:///run/${encodeURIComponent(BRIDGE_SCRIPT_NAME)}?${q}`;
}

/** Scriptable'a yapıştırılacak köprü scripti ("GENIUS Kaydet" adıyla). */
export const BRIDGE_SCRIPT = `// GENIUS Kaydet — GENIUS'ta kaydettiğin alım/satımı Ne Alayım'a ve USD Getiri'ye işler.
// Bu scripti Scriptable'da tam olarak "GENIUS Kaydet" adıyla kaydet. Elle çalıştırmana gerek yok:
// GENIUS'ta işlem kaydedince GENIUS onu kendisi çalıştırır, iş bitince GENIUS'a geri dönersin.
// (GENIUS bu scripti scriptable:///run/GENIUS%20Kaydet?… bağlantısıyla çalıştırır.)
// Ne Alayım'da "Aldım/Yaptım" deyince olanın aynısı olur: ne_alayim.json'daki lot güncellenir ve
// lot_log.json'a o anki fiyatlarla bir kayıt düşer; USD Getiri alım/satımı oradan okur.

const DATA_FILE = "ne_alayim.json";
const LOG_FILE = "lot_log.json";
const fm = FileManager.local();
const dataPath = fm.joinPath(fm.documentsDirectory(), DATA_FILE);
const logPath = fm.joinPath(fm.documentsDirectory(), LOG_FILE);
const q = args.queryParameters || {};
const LINK_FILE = "genius_link.txt"; // Ne Alayım'ın GENIUS'a gönderirken kullandığı bağlantı
const BOOKS = { bist: "BIST", us: "ABD", bes: "BES", altin: "Altın" };

function round(v) { return Math.round(v * 1e6) / 1e6; }

async function tell(title, body) {
  try {
    const n = new Notification();
    n.title = title;
    n.body = body;
    await n.schedule();
  } catch (e) {}
}

// Ne Alayım'ın lot kaydıyla aynı biçim (USD Getiri bunu okur)
function logLots(d, ms) {
  const clean = (o) => {
    const r = {};
    for (const t of Object.keys(o || {}).sort()) if (o[t] > 0) r[t] = o[t];
    return r;
  };
  let log = [];
  if (fm.fileExists(logPath)) { try { log = JSON.parse(fm.readString(logPath)); } catch (e) { log = []; } }
  const last = log[log.length - 1];
  const lastAltin = last && last.altin ? last.altin.adet : 0;
  const altinAdet = (d.altin && d.altin.adet) || 0;
  let at = ms > 0 && ms <= Date.now() ? ms : Date.now();
  if (last && at <= last.ms) at = Date.now(); // eski tarihli işlem son kayıttan önceyse şimdiye yazılır
  const entry = { ms: at, lots: clean(d.lots), prices: { ...(d.lastPrices || {}) } };
  if (d.us) entry.us = { lots: clean(d.us.lots), prices: { ...(d.us.lastPrices || {}) } };
  if (d.bes) entry.bes = { lots: clean(d.bes.lots), prices: { ...(d.bes.lastPrices || {}) } };
  if (altinAdet > 0 || lastAltin > 0) entry.altin = { adet: altinAdet, fiyat: (d.altin && d.altin.sonFiyat) || null, birim: "XAUT" };
  log.push(entry);
  fm.writeString(logPath, JSON.stringify(log.slice(-300)));
}

async function main() {
  const book = String(q.b || "");
  const t = String(q.t || "").toUpperCase();
  const dl = Number(q.dl);
  const price = Number(q.p);
  // GENIUS'un güncel bağlantısı saklanır (Ne Alayım → GENIUS)
  if (q.g) fm.writeString(fm.joinPath(fm.documentsDirectory(), LINK_FILE), String(q.g));
  if (q.g && !q.b) {
    await tell("GENIUS bağlantısı kaydedildi", "Ne Alayım'da lotları güncelleyince değişiklik GENIUS'a da işlenecek.");
    return;
  }
  // Elle (▶ ile) çalıştırıldıysa: GENIUS'tan bilgi gelmez, yalnız kurulumun tamam olduğu söylenir
  if (!q.b && !q.t && !q.dl) {
    const a = new Alert();
    a.title = "Kurulum tamam";
    a.message = "Bu scripti elle çalıştırmana gerek yok. GENIUS'ta Ayarlar → Scriptable'dan aktar ekranındaki " +
      "anahtarı aç; bundan sonra GENIUS'ta kaydettiğin alım/satımlar Ne Alayım'a ve USD Getiri'ye kendiliğinden işlenir.";
    a.addAction("Tamam");
    await a.presentAlert();
    return;
  }
  if (!BOOKS[book] || !t || !Number.isFinite(dl) || dl === 0) {
    await tell("GENIUS Kaydet", "Kayıt bilgisi eksik geldi; hiçbir şey değiştirilmedi.");
    return;
  }
  if (!fm.fileExists(dataPath)) {
    await tell("GENIUS Kaydet", "Ne Alayım verisi bulunamadı. Önce Ne Alayım'ı bir kez açıp kaydet.");
    return;
  }
  const d = JSON.parse(fm.readString(dataPath));
  d.lots = d.lots || {};
  d.lastPrices = d.lastPrices || {};
  if (book === "us" && !d.us) d.us = { targets: {}, lots: {}, lastPrices: {}, frac: false };
  if (book === "bes" && !d.bes) d.bes = { targets: {}, lots: {}, lastPrices: {} };
  d.altin = d.altin || {};
  let before, after;
  if (book === "altin") {
    before = d.altin.adet || 0;
    after = Math.max(0, round(before + dl));
    d.altin.adet = after;
    if (price > 0) d.altin.sonFiyat = price;
  } else {
    const box = book === "bist" ? d : d[book];
    box.lots = box.lots || {};
    box.lastPrices = box.lastPrices || {};
    before = box.lots[t] || 0;
    after = Math.max(0, round(before + dl));
    box.lots[t] = after;
    if (price > 0) box.lastPrices[t] = price;
  }
  fm.writeString(dataPath, JSON.stringify(d));
  logLots(d, Number(q.ms));
  const what = dl > 0 ? "alış" : "satış";
  await tell("Ne Alayım ve USD Getiri'ye işlendi", BOOKS[book] + " · " + t + " " + what + ": " + before + " → " + after);
}

await main();
// GENIUS'a geri dön
if (q.r) {
  try { Safari.open(String(q.r)); } catch (e) {}
}
Script.complete();
`;

/**
 * Ne Alayım'a eklenecek kod: scriptin en altına yapıştırılır, başka bir değişiklik gerekmez. Ne Alayım'daki logLots
 * fonksiyonunun aynısını (aynı adla; sonraki tanım geçerli olur) lot kaydından sonra farkı GENIUS'a da gönderecek
 * şekilde yeniden tanımlar. GENIUS'un bağlantısı köprü scriptinin sakladığı genius_link.txt'ten okunur.
 */
export const NE_ALAYIM_SNIPPET = `// ===== GENIUS: lot değişikliklerini GENIUS'a da işler =====
// Bu bölüm Ne Alayım'ın en altında durur; başka bir yere dokunmana gerek yok.
// Lotlar değişince (Aldım / lotları güncelle) USD Getiri'nin okuduğu kayıt eskisi gibi düşer,
// ardından değişiklik GENIUS'a gönderilir. Bağlantıyı GENIUS kaydeder
// (GENIUS → Ayarlar → Scriptable'dan aktar → "Bağlantıyı Scriptable'a kaydet").

// Ne Alayım'ın lot kaydı (aynısı) + GENIUS'a gönderme
function logLots(d) {
  try {
    const clean = (o) => {
      const r = {};
      for (const t of Object.keys(o || {}).sort()) if (o[t] > 0) r[t] = o[t];
      return r;
    };
    const lots = clean(d.lots);
    const usLots = clean(d.us && d.us.lots);
    const besLots = clean(d.bes && d.bes.lots);
    const altinAdet = (d.altin && d.altin.adet) || 0;
    let log = [];
    if (fm.fileExists(logPath)) log = JSON.parse(fm.readString(logPath));
    const last = log[log.length - 1];
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const lastUs = last && last.us ? last.us.lots : {};
    const lastBes = last && last.bes ? last.bes.lots : {};
    const lastAltin = last && last.altin ? last.altin.adet : 0;
    if (last && same(last.lots, lots) && same(lastUs, usLots) && same(lastBes, besLots) && lastAltin === altinAdet) return;
    const entry = { ms: Date.now(), lots, prices: { ...(d.lastPrices || {}) } };
    if (d.us) entry.us = { lots: usLots, prices: { ...(d.us.lastPrices || {}) } };
    if (d.bes) entry.bes = { lots: besLots, prices: { ...(d.bes.lastPrices || {}) } };
    if (altinAdet > 0 || lastAltin > 0) entry.altin = { adet: altinAdet, fiyat: (d.altin && d.altin.sonFiyat) || null, birim: "XAUT" };
    log.push(entry);
    fm.writeString(logPath, JSON.stringify(log.slice(-300)));
    geniusGonder(last, entry);
  } catch (e) {}
}

function geniusGonder(onceki, yeni) {
  try {
    if (!onceki || !yeni) return; // ilk kayıtta tüm lotlar alış sayılmasın
    const p = fm.joinPath(fm.documentsDirectory(), "genius_link.txt");
    if (!fm.fileExists(p)) return;
    const link = fm.readString(p).trim();
    if (!link) return;
    const r6 = (v) => Math.round(v * 1e6) / 1e6;
    const fark = (a, b, fiyat, defter) => {
      const out = [];
      for (const t of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
        const dl = r6(((b || {})[t] || 0) - ((a || {})[t] || 0));
        if (dl) out.push([defter, t, dl, (fiyat || {})[t] || 0]);
      }
      return out;
    };
    const tr = [
      ...fark(onceki.lots, yeni.lots, yeni.prices, "bist"),
      ...fark(onceki.us && onceki.us.lots, yeni.us && yeni.us.lots, yeni.us && yeni.us.prices, "us"),
      ...fark(onceki.bes && onceki.bes.lots, yeni.bes && yeni.bes.lots, yeni.bes && yeni.bes.prices, "bes"),
    ];
    const ga = (onceki.altin && onceki.altin.adet) || 0;
    const gy = (yeni.altin && yeni.altin.adet) || 0;
    if (r6(gy - ga)) tr.push(["altin", "XAUT", r6(gy - ga), (yeni.altin && yeni.altin.fiyat) || 0]);
    if (!tr.length) return;
    Safari.open(link + (link.includes("?") ? "&" : "?") + "ms=" + yeni.ms + "&d=" + encodeURIComponent(JSON.stringify(tr)));
  } catch (e) {}
}
`;

/** Ne Alayım'dan gelen bir lot değişikliği. */
export interface NeAlayimTrade {
  book: BridgeBook;
  ticker: string;
  dl: number;
  /** BIST, BES ve altında TL; ABD'de dolar; bilinmiyorsa 0. */
  price: number;
}

/** Bağlantıdaki "d" parametresi: [["bist","ANSGR",5,125.3], …]; bozuk satırlar atlanır. */
export function parseNeAlayimTrades(raw: string | undefined): NeAlayimTrade[] {
  if (!raw) return [];
  let rows: unknown;
  try {
    rows = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(rows)) return [];
  const out: NeAlayimTrade[] = [];
  for (const r of rows) {
    if (!Array.isArray(r)) continue;
    const [book, ticker, dl, price] = r as unknown[];
    if (book !== 'bist' && book !== 'us' && book !== 'bes' && book !== 'altin') continue;
    if (typeof ticker !== 'string' || !/^[A-Z0-9.\-]{1,12}$/i.test(ticker)) continue;
    const d = Number(dl);
    const p = Number(price);
    if (!Number.isFinite(d) || d === 0) continue;
    out.push({ book, ticker: ticker.toUpperCase(), dl: d, price: Number.isFinite(p) && p > 0 ? p : 0 });
  }
  return out;
}

/** Ne Alayım'ın kayıt zamanı (ms) → İstanbul günü "YYYY-AA-GG". */
export function istanbulDate(ms: number): string {
  return new Date(ms + 3 * 3600_000).toISOString().slice(0, 10);
}
