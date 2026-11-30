import { Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { Font, pnlColor, Radius, Type, useColors } from '@/constants/theme';
import { usePortfolio } from '@/context/portfolio-context';
import { displaySymbol } from '@/lib/assets';
import {
  basketParts,
  buildBasket,
  CASH_PART,
  COMPARE_RANGES,
  compareLines,
  rangeStart,
  toTry,
  tryToUsd,
  type BasketPart,
  type DaySeries,
  type GrafikDaily,
} from '@/lib/basket';
import { formatPct } from '@/lib/format';
import { fetchGrafikCatalog } from '@/lib/grafik';
import { fetchGrafikDaily } from '@/lib/grafik-data';
import { BIST100_TR_CODE, fetchBistIndex, fetchTurkeyCpi } from '@/lib/prices';
import type { FxSeries, Holding } from '@/lib/types';

/**
 * Portföy karşılaştırması (uygulamanın kendi ekranı): portföyün bugünkü hali, geçmişte her gün aynı ağırlıklarla
 * yeniden dengelenmiş tek bir çizgi (temettüler dahil) ve ölçütler: S&P 500 Total Return, BIST 100 getiri
 * endeksi, ons altın ve TÜFE. Dönem ve TL/USD seçilebilir; grafiğe dokunup kaydırınca o günün değerleri yazar.
 */

type LineKey = 'portfolio' | 'sp500' | 'bist100' | 'gold' | 'cpi';

const LABELS: Record<LineKey, string> = {
  portfolio: 'Portföyüm',
  sp500: 'S&P 500 (TR)',
  bist100: 'BIST 100 (getiri)',
  gold: 'Altın',
  cpi: 'Enflasyon (TÜFE)',
};
const COLORS: Record<'light' | 'dark', Record<LineKey, string>> = {
  light: { portfolio: '#1C1A17', sp500: '#2E5A87', bist100: '#B5432F', gold: '#B07F22', cpi: '#8A4F6E' },
  dark: { portfolio: '#EEE9DF', sp500: '#7FA6D1', bist100: '#E07A5F', gold: '#D9A25B', cpi: '#C98DAE' },
};
const ORDER: LineKey[] = ['portfolio', 'sp500', 'bist100', 'gold', 'cpi'];

const H = 240;
const PAD_TOP = 14;
const PAD_BOTTOM = 22;
const PAD_RIGHT = 52;
const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const shortDate = (k: string) => {
  const [y, m, d] = k.split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
};

const fromFx = (s: FxSeries): DaySeries => ({ k: s.dates, v: s.rates });

interface Loaded {
  parts: BasketPart[];
  coverage: number;
  excluded: Holding[];
  missing: string[];
  /** TL seriler: portföy ve ölçütler. */
  tl: Partial<Record<LineKey, DaySeries>>;
  usdTry?: DaySeries;
}

/** Eksen adımları: 1, 2, 2,5, 5 × 10ⁿ. */
function niceTicks(min: number, max: number, maxLines = 4): number[] {
  if (!(max > min)) return [min];
  const pow = 10 ** Math.floor(Math.log10((max - min) / maxLines));
  const step = [1, 2, 2.5, 5, 10, 20].map((m) => m * pow).find((s) => (max - min) / s <= maxLines) ?? max - min;
  const out: number[] = [];
  for (let t = Math.ceil(min / step) * step; t <= max + 1e-9; t += step) out.push(t);
  return out;
}

async function load(holdings: Holding[]): Promise<Loaded> {
  const catalog = await fetchGrafikCatalog().catch(() => null);
  const { parts, coverage, excluded } = basketParts(holdings, catalog);
  const symbols = parts.filter((p) => p.symbol !== CASH_PART).map((p) => p.symbol);
  const wanted = [...new Set([...symbols, 'TRY=X', '^SP500TR', 'GC=F'])];
  const got = await Promise.allSettled(wanted.map((s) => fetchGrafikDaily(s)));
  const data: Record<string, GrafikDaily> = {};
  wanted.forEach((s, i) => {
    const r = got[i];
    if (r.status === 'fulfilled') data[s] = r.value;
  });
  // Dolar ve TL dışındaki paralar için kurlar ("EUR=X": 1 dolar kaç euro)
  const fxNeeded = [...new Set(Object.values(data).map((d) => d.currency))].filter((c) => c !== 'USD' && c !== 'TRY');
  const fxGot = await Promise.allSettled(fxNeeded.map((c) => fetchGrafikDaily(`${c}=X`)));
  const fx: Record<string, DaySeries> = {};
  if (data['TRY=X']) fx['TRY=X'] = data['TRY=X'];
  fxNeeded.forEach((c, i) => {
    const r = fxGot[i];
    if (r.status === 'fulfilled') fx[`${c}=X`] = r.value;
  });

  const missing: string[] = [];
  const basketInput: { series?: DaySeries; w: number }[] = [];
  for (const p of parts) {
    if (p.symbol === CASH_PART) {
      basketInput.push({ w: p.weight });
      continue;
    }
    const d = data[p.symbol];
    const tl = d ? toTry(d, fx) : null;
    if (!tl || tl.k.length === 0) missing.push(p.symbol);
    else basketInput.push({ series: tl, w: p.weight });
  }
  const tl: Loaded['tl'] = {};
  if (basketInput.some((b) => b.series)) tl.portfolio = buildBasket(basketInput);
  const sp = data['^SP500TR'] ? toTry(data['^SP500TR'], fx) : null;
  if (sp) tl.sp500 = sp;
  const gold = data['GC=F'] ? toTry(data['GC=F'], fx) : null;
  if (gold) tl.gold = gold;

  // BIST 100 getiri endeksi ve TÜFE: son 10 yıl (Borsa İstanbul ve TCMB)
  const now = new Date();
  const from = `${now.getUTCFullYear() - 10}-01-01`;
  const [bist, cpi] = await Promise.allSettled([
    fetchBistIndex(BIST100_TR_CODE, from),
    fetchTurkeyCpi(now.getUTCFullYear() - 11),
  ]);
  if (bist.status === 'fulfilled' && bist.value.dates.length) tl.bist100 = fromFx(bist.value);
  if (cpi.status === 'fulfilled' && cpi.value.dates.length) tl.cpi = fromFx(cpi.value);

  return { parts, coverage, excluded, missing, tl, usdTry: fx['TRY=X'] };
}

export default function CompareScreen() {
  const c = useColors();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colors = COLORS[scheme];
  const { holdings, displayCurrency } = usePortfolio();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState('5Y');
  const [cur, setCur] = useState<'TRY' | 'USD'>(displayCurrency === 'USD' ? 'USD' : 'TRY');
  const [hidden, setHidden] = useState<Partial<Record<LineKey, boolean>>>({ cpi: true });
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    load(holdings)
      .then((l) => alive && setLoaded(l))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
    // Ekran açılırken bir kez yüklenir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Seçili para birimindeki seriler (dolarda enflasyon gösterilmez: TÜFE TL'nin satın alma gücüdür)
  const series = useMemo(() => {
    const out: Partial<Record<LineKey, DaySeries>> = {};
    if (!loaded) return out;
    for (const k of ORDER) {
      const s = loaded.tl[k];
      if (!s) continue;
      if (cur === 'TRY') out[k] = s;
      else if (k !== 'cpi' && loaded.usdTry) out[k] = tryToUsd(s, loaded.usdTry);
    }
    return out;
  }, [loaded, cur]);

  const view = useMemo(() => {
    const p = series.portfolio;
    if (!p || p.k.length < 2) return null;
    const last = p.k[p.k.length - 1];
    const months = COMPARE_RANGES.find((r) => r.label === range)?.months ?? null;
    const start = rangeStart(last, months);
    const shown: Record<string, DaySeries> = {};
    for (const k of ORDER) if (series[k] && !(k !== 'portfolio' && hidden[k])) shown[k] = series[k]!;
    // Portföyün başlangıcından önceki günler çizilmez
    const from = start && start > p.k[0] ? start : p.k[0];
    return { ...compareLines(shown, from, last), from };
  }, [series, range, hidden]);

  const plotW = Math.max(0, width - PAD_RIGHT);
  const plotH = H - PAD_TOP - PAD_BOTTOM;
  const n = view?.dates.length ?? 0;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: (e) => setActive(pick(e.nativeEvent.locationX, plotW, n)),
        onPanResponderMove: (e) => setActive(pick(e.nativeEvent.locationX, plotW, n)),
        onPanResponderRelease: () => setActive(null),
        onPanResponderTerminate: () => setActive(null),
        onPanResponderTerminationRequest: () => true,
      }),
    [plotW, n],
  );

  const title = <Stack.Screen options={{ title: 'Portföy karşılaştırması' }} />;
  if (error || (loaded && !view)) {
    return (
      <>
        {title}
        <View style={[styles.center, { backgroundColor: c.background }]}>
          <Text style={[Type.body, { color: c.textSecondary, textAlign: 'center' }]}>
            {error
              ? `Veriler alınamadı (${error}). İnternet bağlantını kontrol edip tekrar dene.`
              : 'Portföyündeki varlıkların geçmiş fiyatı bulunamadı.'}
          </Text>
        </View>
      </>
    );
  }
  if (!loaded || !view) {
    return (
      <>
        {title}
        <View style={[styles.center, { backgroundColor: c.background }]}>
          <ActivityIndicator color={c.textSecondary} />
          <Text style={[Type.subhead, { color: c.textSecondary, marginTop: 10 }]}>Fiyat geçmişleri yükleniyor…</Text>
        </View>
      </>
    );
  }

  const keys = ORDER.filter((k) => view.lines[k]);
  const values = keys.flatMap((k) => view.lines[k].pct).filter((v): v is number => v != null);
  let lo = Math.min(0, ...values);
  let hi = Math.max(0, ...values);
  if (!(hi > lo)) hi = lo + 1;
  const pad = (hi - lo) * 0.08;
  lo -= pad;
  hi += pad;
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * plotW : 0);
  const y = (v: number) => PAD_TOP + plotH - ((v - lo) / (hi - lo)) * plotH;
  const ticks = niceTicks(lo, hi);
  const path = (pct: (number | null)[]) => {
    let d = '';
    let pen = false;
    pct.forEach((v, i) => {
      if (v == null) {
        pen = false;
        return;
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const idx = active ?? n - 1;
  const valueAt = (k: LineKey) => (active == null ? view.lines[k]?.total : view.lines[k]?.pct[idx]);
  const available = ORDER.filter((k) => series[k]);

  return (
    <>
      {title}
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic">
        <View style={styles.controls}>
          <View style={[styles.seg, { backgroundColor: c.chip }]}>
            {COMPARE_RANGES.map((r) => {
              const sel = r.label === range;
              return (
                <Pressable
                  key={r.label}
                  onPress={() => {
                    setRange(r.label);
                    setActive(null);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: sel }}
                  accessibilityLabel={`Dönem: ${r.a11y}`}
                  style={[styles.segBtn, sel && { backgroundColor: c.card }]}>
                  <Text style={[Type.caption, { color: sel ? c.text : c.textSecondary, fontFamily: Font.semibold }]}>
                    {r.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={[styles.seg, { backgroundColor: c.chip, alignSelf: 'flex-start' }]}>
            {(['TRY', 'USD'] as const).map((k) => (
              <Pressable
                key={k}
                onPress={() => setCur(k)}
                accessibilityRole="button"
                accessibilityState={{ selected: cur === k }}
                style={[styles.curBtn, cur === k && { backgroundColor: c.card }]}>
                <Text
                  style={[Type.caption, { color: cur === k ? c.text : c.textSecondary, fontFamily: Font.semibold }]}>
                  {k === 'TRY' ? '₺ TL' : '$ USD'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: c.card }]}>
          <Text style={[Type.caption, { color: c.textSecondary }]}>
            {active == null
              ? `${shortDate(view.dates[0])} – ${shortDate(view.dates[n - 1])}`
              : shortDate(view.dates[idx])}
          </Text>
          <View
            style={{ height: H, marginTop: 6 }}
            onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
            {...pan.panHandlers}
            accessible
            accessibilityLabel="Portföy karşılaştırma grafiği">
            {width > 0 && (
              <Svg width={width} height={H}>
                {ticks.map((t) => (
                  <Line
                    key={`g${t}`}
                    x1={0}
                    x2={plotW}
                    y1={y(t)}
                    y2={y(t)}
                    stroke={t === 0 ? c.textTertiary : c.border}
                    strokeWidth={StyleSheet.hairlineWidth}
                  />
                ))}
                {ticks.map((t) => (
                  <SvgText
                    key={`l${t}`}
                    x={width - 2}
                    y={y(t) + 4}
                    fontSize={10}
                    fill={c.textTertiary}
                    textAnchor="end"
                    fontFamily={Font.medium}>
                    {formatPct(t, { decimals: Math.abs(hi - lo) < 10 ? 1 : 0 })}
                  </SvgText>
                ))}
                {[...keys].reverse().map((k) => (
                  <Path
                    key={k}
                    d={path(view.lines[k].pct)}
                    stroke={colors[k]}
                    strokeWidth={k === 'portfolio' ? 2.2 : 1.5}
                    fill="none"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                ))}
                {active != null && (
                  <>
                    <Line
                      x1={x(idx)}
                      x2={x(idx)}
                      y1={PAD_TOP}
                      y2={PAD_TOP + plotH}
                      stroke={c.textTertiary}
                      strokeWidth={1}
                    />
                    {keys.map((k) => {
                      const v = view.lines[k].pct[idx];
                      return v == null ? null : (
                        <Circle key={k} cx={x(idx)} cy={y(v)} r={4} fill={colors[k]} stroke={c.card} strokeWidth={2} />
                      );
                    })}
                  </>
                )}
              </Svg>
            )}
          </View>

          {/* Gösterge: dönem getirisi (dokunurken o güne kadar); ölçütler dokununca açılır/kapanır */}
          <View style={styles.legend}>
            {available.map((k) => {
              const off = k !== 'portfolio' && !!hidden[k];
              const v = off ? undefined : valueAt(k);
              return (
                <Pressable
                  key={k}
                  disabled={k === 'portfolio'}
                  onPress={() => setHidden((h) => ({ ...h, [k]: !h[k] }))}
                  accessibilityRole={k === 'portfolio' ? undefined : 'switch'}
                  accessibilityState={k === 'portfolio' ? undefined : { checked: !off }}
                  style={[styles.legendRow, { opacity: off ? 0.45 : 1 }]}>
                  <View style={[styles.dot, { backgroundColor: colors[k] }]} />
                  <Text style={[Type.bodyStrong, { color: c.text, flex: 1 }]} numberOfLines={1}>
                    {LABELS[k]}
                    {view.lines[k]?.late ? <Text style={{ color: c.textTertiary }}> · daha geç başlıyor</Text> : null}
                  </Text>
                  <Text
                    style={[Type.bodyStrong, styles.tabular, { color: v == null ? c.textTertiary : pnlColor(c, v) }]}>
                    {off ? 'kapalı' : v == null ? '—' : formatPct(v)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Text style={[Type.overline, styles.section, { color: c.textSecondary }]}>PORTFÖYÜN BİLEŞİMİ</Text>
        <View style={[styles.card, { backgroundColor: c.card }]}>
          {loaded.parts.map((p, i) => (
            <View
              key={p.symbol}
              style={[styles.partRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}>
              <Text style={[Type.body, { color: c.text, flex: 1 }]} numberOfLines={1}>
                {p.symbol === CASH_PART ? 'Nakit (TL)' : displaySymbol(p.holdings[0].kind, p.holdings[0].symbol)}
                {loaded.missing.includes(p.symbol) ? (
                  <Text style={{ color: c.textTertiary }}> · geçmiş fiyatı yok</Text>
                ) : null}
              </Text>
              <Text style={[Type.body, styles.tabular, { color: c.textSecondary }]}>
                {formatPct(p.weight * 100, { signed: false, decimals: 1 })}
              </Text>
            </View>
          ))}
        </View>
        <Text style={[Type.subhead, styles.note, { color: c.textTertiary }]}>
          Portföyün bugünkü ağırlıkları geçmişte her gün korunmuş (her gün yeniden dengelenmiş) gibi hesaplanır; hisse
          ve ETF&apos;lerde temettüler dahil (toplam getiri), fon fiyatları getiriyi zaten içerir, nakit TL sabit kalır.
          Geçmiş fiyatı olmayan varlıkların ağırlığı diğerlerine dağıtılır; bir varlık dönem başından sonra işlem
          görmeye başladıysa o güne kadar ağırlığı diğerlerine dağıtılır.
          {loaded.excluded.length
            ? ` Hesaba girmeyenler (eurobond, elle girilenler): ${loaded.excluded
                .map((h) => displaySymbol(h.kind, h.symbol))
                .join(', ')}; sepet portföyün %${Math.round(loaded.coverage * 100)}'i.`
            : ''}
          {cur === 'USD' ? ' Dolar bazında her gün o günün kuruyla çevrilir; enflasyon (TL) gösterilmez.' : ''}
          {'\n'}Fiyat geçmişleri: Yahoo Finance, İş Yatırım (BIST temettü ve sermaye artırımları), TEFAS, Borsa
          İstanbul, TCMB.
        </Text>
      </ScrollView>
    </>
  );
}

function pick(locX: number, plotW: number, n: number): number | null {
  if (n < 2 || plotW <= 0) return null;
  return Math.round((Math.min(Math.max(locX, 0), plotW) / plotW) * (n - 1));
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  controls: { gap: 10, marginBottom: 12 },
  seg: { flexDirection: 'row', borderRadius: Radius.md, padding: 3, gap: 2 },
  segBtn: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: Radius.sm },
  curBtn: { alignItems: 'center', paddingVertical: 7, paddingHorizontal: 14, borderRadius: Radius.sm },
  card: { borderRadius: Radius.lg, padding: 14 },
  legend: { marginTop: 8, gap: 2 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  tabular: { fontVariant: ['tabular-nums'] },
  section: { marginTop: 22, marginBottom: 8, marginLeft: 4 },
  partRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, gap: 10 },
  note: { fontSize: 11.5, lineHeight: 16, marginTop: 10, paddingHorizontal: 4 },
});
