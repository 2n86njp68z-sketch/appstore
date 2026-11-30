import type { Transaction } from './types';

/**
 * GENIUS → Ne Alayım / USD Getiri köprüsü. GENIUS'ta bir alım ya da satım kaydedilince Scriptable'daki "GENIUS
 * Kaydet" scripti bir bağlantıyla çalıştırılır (x-callback-url). Script, Ne Alayım'ın "Aldım/Yaptım" dediğinde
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

/** Scriptable'da köprü scriptini çalıştıran bağlantı; bitince returnUrl'e (GENIUS) döner. */
export function bridgeUrl(trade: BridgeTrade, returnUrl: string): string {
  const q = [
    ['scriptName', BRIDGE_SCRIPT_NAME],
    ['b', trade.book],
    ['t', trade.ticker],
    ['dl', String(trade.dl)],
    ['p', String(trade.price)],
    ['ms', String(trade.ms)],
    ['x-success', returnUrl],
    ['x-error', returnUrl],
  ]
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  return `scriptable:///x-callback-url/run?${q}`;
}

/** Scriptable'a yapıştırılacak köprü scripti ("GENIUS Kaydet" adıyla). */
export const BRIDGE_SCRIPT = `// GENIUS Kaydet — GENIUS'ta kaydettiğin alım/satımı Ne Alayım'a ve USD Getiri'ye işler.
// Bu scripti Scriptable'da tam olarak "GENIUS Kaydet" adıyla kaydet. Elle çalıştırmana gerek yok:
// GENIUS'ta işlem kaydedince GENIUS onu kendisi çalıştırır, iş bitince GENIUS'a geri dönersin.
// Ne Alayım'da "Aldım/Yaptım" deyince olanın aynısı olur: ne_alayim.json'daki lot güncellenir ve
// lot_log.json'a o anki fiyatlarla bir kayıt düşer; USD Getiri alım/satımı oradan okur.

const DATA_FILE = "ne_alayim.json";
const LOG_FILE = "lot_log.json";
const fm = FileManager.local();
const dataPath = fm.joinPath(fm.documentsDirectory(), DATA_FILE);
const logPath = fm.joinPath(fm.documentsDirectory(), LOG_FILE);
const q = args.queryParameters || {};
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
Script.complete();
`;
