import { grafikFileName, unpackGrafikDaily, type GrafikDaily } from './basket';
import { GRAFIK_URL } from './grafik';
import { L } from './i18n';

/**
 * Grafik sitesinin hazır veri dosyaları (GitHub Pages, saatte bir güncellenir): her sembol için uzun geçmiş
 * (data/d/) ve son günler + bilgiler (data/r/). Uygulama açıkken bellekte tutulur.
 */
const DATA = `${GRAFIK_URL}data/`;
const TTL_MS = 30 * 60 * 1000;

/** Grafik'te başka bir sembolün verisiyle çizilenler (gram altın = ons altın ÷ 31,1; oran aynı). */
const BASES: Record<string, string> = { GRAMALTIN: 'GC=F', GRAMGUMUS: 'SI=F' };

const cache = new Map<string, { at: number; p: Promise<GrafikDaily> }>();

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url);
  if (!res.ok)
    throw new Error(
      res.status === 404 ? L('Bu sembol için veri yok', 'No data for this symbol') : `HTTP ${res.status}`,
    );
  return res.json();
}

/** Bir sembolün temettü düzeltmeli günlük serisi. */
export function fetchGrafikDaily(symbol: string): Promise<GrafikDaily> {
  const sym = BASES[symbol] ?? symbol;
  const hit = cache.get(sym);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.p;
  const f = grafikFileName(sym);
  const p = Promise.all([getJson(`${DATA}d/${f}.json`).catch(() => null), getJson(`${DATA}r/${f}.json`)]).then(
    ([hist, rec]) => {
      const d = unpackGrafikDaily(hist as never, rec as never);
      if (d.k.length === 0) throw new Error(L('Bu sembol için veri yok', 'No data for this symbol'));
      return d;
    },
  );
  cache.set(sym, { at: Date.now(), p });
  p.catch(() => cache.delete(sym));
  return p;
}
