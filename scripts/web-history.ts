/**
 * Web sürümü için geçmiş fiyatlar ve BIST bedelsiz/temettü kayıtları (scripts/build-web-data.ts çağırır).
 * Tarayıcı Yahoo, TEFAS ve İş Yatırım'a erişemediği için bunlar GitHub Actions'ta toplanıp sitenin
 * yanına konur. Her çalışmada önceki yayının dosyaları devralınır; kaynaklara günde bir gidilir.
 *
 *   data/history/<KOD>.IS.json         BIST hisselerinin 2 yıllık günlük kapanışları (Yahoo)
 *   data/history/TEFAS_<TÜR>_<KOD>.json  Fon fiyatları: geçen yılın her haftası + her gün yeni gün (TEFAS)
 *   data/history/tefas-meta.json       Fon geçmişinin durumu (doldurma, son günlük güncelleme)
 *   data/actions/bist.json             BIST bedelsiz/temettü kayıtları (İş Yatırım)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { MARKETS } from '../src/lib/markets';
import {
  fetchBistActions,
  fetchHistory,
  fetchTefasDay,
  webDataFileName,
  type TefasType,
  type WebActionsFile,
} from '../src/lib/prices';
import type { CorporateAction, FxSeries } from '../src/lib/types';

const DAY = 86_400_000;
/** Bu süreden eski dosyalar kaynaktan yenilenir. */
export const REFRESH_MS = 20 * 60 * 60 * 1000;
/** Fon geçmişinde tutulan en eski gün (2 yıl). */
const KEEP_DAYS = 730;

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function readJson<T>(path: string | undefined): T | undefined {
  if (!path || !existsSync(path)) return undefined;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return undefined;
  }
}

function writeJson(path: string, data: unknown) {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, JSON.stringify(data));
}

/** İşleri sınırlı eşzamanlılıkla çalıştırır. */
async function pool<T>(items: T[], size: number, work: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) await work(items[next++]);
    }),
  );
}

/** Geçen yılın haftalık tarihleri (Cumaları), en eskiden yeniye. */
export function weeklyDates(now: number, weeks = 52): string[] {
  const d = new Date(now);
  const back = (d.getUTCDay() + 2) % 7; // en yakın geçmiş Cuma
  const lastFriday = now - back * DAY;
  return Array.from({ length: weeks }, (_, i) => iso(lastFriday - (weeks - 1 - i) * 7 * DAY));
}

/** Seriye yeni noktalar ekler; aynı gün varsa yenisi geçerli, çok eskiler atılır. */
export function mergeSeries(
  prev: Pick<FxSeries, 'dates' | 'rates'> | undefined,
  points: { date: string; price: number }[],
  now: number,
): Pick<FxSeries, 'dates' | 'rates'> {
  const map = new Map<string, number>();
  prev?.dates.forEach((d, i) => map.set(d, prev.rates[i]));
  for (const p of points) if (p.price > 0) map.set(p.date, p.price);
  const oldest = iso(now - KEEP_DAYS * DAY);
  const dates = [...map.keys()].filter((d) => d >= oldest).sort();
  return { dates, rates: dates.map((d) => map.get(d)!) };
}

// ---------------------------------------------------------------------------
// BIST hisseleri: 2 yıllık günlük kapanış

export async function buildBistHistory(outDir: string, prevDir: string | undefined, now: number) {
  const codes = MARKETS.bist.stocks.map((s) => s.code);
  const todo: { file: string; sym: string; prev?: FxSeries }[] = [];
  let copied = 0;
  for (const code of codes) {
    const sym = `${code}.IS`;
    const file = `history/${webDataFileName(sym)}.json`;
    const prev = readJson<FxSeries>(prevDir && join(prevDir, file));
    if (prev && now - prev.fetchedAt < REFRESH_MS) {
      writeJson(join(outDir, file), prev);
      copied++;
    } else todo.push({ file, sym, prev });
  }
  let fetched = 0;
  let failed = 0;
  await pool(todo, 4, async ({ file, sym, prev }) => {
    try {
      const series = await fetchHistory(sym, '2y');
      writeJson(join(outDir, file), { ...series, range: '2y' });
      fetched++;
    } catch {
      failed++;
      if (prev) writeJson(join(outDir, file), prev);
    }
  });
  return { copied, fetched, failed };
}

// ---------------------------------------------------------------------------
// TEFAS ve BES fonları: haftalık geçmiş + günlük yeni gün

/** Günlük çalışmada en çok bu kadar eksik hafta yeniden istenir. */
const MAX_GAP_FILL = 8;

/**
 * Hiçbir fonda verisi olmayan haftalar (o haftanın Pazartesi–Cuma arasında tek gün bile yoksa). Tatil
 * haftaları da eksik sayılır ama istekleri boş döner; birkaç günde listeden düşer.
 */
export function missingWeeks(series: Map<string, Pick<FxSeries, 'dates' | 'rates'>>, now: number): string[] {
  const have = new Set<string>();
  for (const s of series.values()) for (const d of s.dates) have.add(d);
  return weeklyDates(now).filter((friday) => {
    const f = Date.parse(`${friday}T12:00:00Z`);
    for (let i = 0; i < 5; i++) if (have.has(iso(f - i * DAY))) return false;
    return true;
  });
}

interface TefasMeta {
  backfilled: Partial<Record<TefasType, boolean>>;
  lastDaily: Partial<Record<TefasType, string>>;
}

export async function buildTefasHistory(
  outDir: string,
  prevDir: string | undefined,
  now: number,
  fetchDay: typeof fetchTefasDay = fetchTefasDay,
  /** İstekler arası bekleme (ms). */
  waitMs = 250,
) {
  const metaFile = 'history/tefas-meta.json';
  const meta: TefasMeta = readJson<TefasMeta>(prevDir && join(prevDir, metaFile)) ?? { backfilled: {}, lastDaily: {} };
  const today = iso(now);
  const summary: Record<string, { funds: number; requests: number }> = {};
  for (const [type, market] of [
    ['YAT', 'fund'],
    ['EMK', 'bes'],
  ] as const) {
    const codes = MARKETS[market].stocks.map((s) => s.code);
    const series = new Map<string, Pick<FxSeries, 'dates' | 'rates'>>();
    for (const code of codes) {
      const prev = readJson<FxSeries>(
        prevDir && join(prevDir, `history/${webDataFileName(`TEFAS:${type}:${code}`)}.json`),
      );
      if (prev) series.set(code, prev);
    }
    const days: string[] = [];
    if (!meta.backfilled[type]) days.push(...weeklyDates(now));
    if (meta.lastDaily[type] !== today) {
      for (let i = 6; i >= 0; i--) days.push(iso(now - i * DAY));
      // Doldurmada TEFAS'ın geri çevirdiği haftalar her gün birkaçar tamamlanır
      if (meta.backfilled[type]) days.unshift(...missingWeeks(series, now).slice(-MAX_GAP_FILL));
    }
    const byCode = new Map<string, { date: string; price: number }[]>();
    let requests = 0;
    let ok = 0;
    // TEFAS art arda çok istekte bir süre yanıt vermiyor: tek tek, aralıklı ve gerekirse yeniden
    for (const day of [...new Set(days)]) {
      requests++;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const rows = await fetchDay(type, day);
          if (rows.length) ok++;
          for (const r of rows) {
            const list = byCode.get(r.code);
            if (list) list.push(r);
            else byCode.set(r.code, [r]);
          }
          break;
        } catch {
          await sleep(waitMs * (attempt + 2) * 4);
        }
      }
      await sleep(waitMs);
    }
    if (days.length && ok > 0) {
      if (!meta.backfilled[type] && ok >= 30) meta.backfilled[type] = true;
      meta.lastDaily[type] = today;
    }
    let funds = 0;
    for (const code of codes) {
      const merged = mergeSeries(series.get(code), byCode.get(code) ?? [], now);
      if (merged.dates.length === 0) continue;
      writeJson(join(outDir, `history/${webDataFileName(`TEFAS:${type}:${code}`)}.json`), {
        ...merged,
        fetchedAt: now,
      });
      funds++;
    }
    summary[type] = { funds, requests };
  }
  writeJson(join(outDir, metaFile), meta);
  return summary;
}

// ---------------------------------------------------------------------------
// BIST bedelsiz ve temettü kayıtları

export async function buildBistActions(outDir: string, prevDir: string | undefined, now: number) {
  const file = 'actions/bist.json';
  const prev = readJson<WebActionsFile>(prevDir && join(prevDir, file));
  if (prev && now - prev.generatedAt < REFRESH_MS) {
    writeJson(join(outDir, file), prev);
    return { fetched: 0, kept: Object.keys(prev.actions).length };
  }
  const actions: Record<string, CorporateAction[]> = {};
  let fetched = 0;
  let kept = 0;
  await pool(
    MARKETS.bist.stocks.map((s) => s.code),
    4,
    async (code) => {
      try {
        const list = await fetchBistActions(code);
        if (list.length) actions[code] = list;
        fetched++;
      } catch {
        if (prev?.actions[code]) {
          actions[code] = prev.actions[code];
          kept++;
        }
      }
    },
  );
  // İş Yatırım'a hiç ulaşılamadıysa önceki dosya korunur
  if (fetched === 0 && prev) {
    writeJson(join(outDir, file), prev);
    return { fetched: 0, kept: Object.keys(prev.actions).length };
  }
  writeJson(join(outDir, file), { generatedAt: now, actions } satisfies WebActionsFile);
  return { fetched, kept };
}

// ---------------------------------------------------------------------------
// Karşılaştırma serileri (BIST 100 getiri, TÜFE)

/**
 * Bu turda alınan serilerle önceki yayındakileri birleştirir: alınamayan seri ya da önceki yayındakinden
 * daha erken biten seri (ör. TCMB çökükken OECD'ye düşülürse: OECD TÜFE'si bir yıl geriden geliyor)
 * önceki yayındakiyle korunur. Korunan anahtarlar döner.
 */
export function keepFresherSeries(
  series: Record<string, FxSeries>,
  prev: Record<string, FxSeries> | undefined,
  keys: string[],
): string[] {
  const kept: string[] = [];
  for (const k of keys) {
    const old = prev?.[k];
    if (!old?.dates?.length) continue;
    const cur = series[k];
    if (!cur?.dates?.length || cur.dates[cur.dates.length - 1] < old.dates[old.dates.length - 1]) {
      series[k] = old;
      kept.push(k);
    }
  }
  return kept;
}
