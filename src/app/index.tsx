import * as Haptics from 'expo-haptics';
import { Stack, router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { AssetIcon, CategoryIcon } from '@/components/asset-icon';
import { BenchmarkCard } from '@/components/benchmark-card';
import { CompareButton } from '@/components/compare-button';
import { DonutChart } from '@/components/donut-chart';
import { EmptyPortfolio } from '@/components/empty-portfolio';
import { PortfolioSwitcher } from '@/components/portfolio-switcher';
import { ValueChartCard } from '@/components/value-chart';
import { Font, pnlColor, pnlSoft, Radius, Type, useColors } from '@/constants/theme';
import { useLang } from '@/context/lang-context';
import { usePrivacy } from '@/context/privacy-context';
import { usePortfolio } from '@/context/portfolio-context';
import { displaySymbol, kindInfo, quantityUnit } from '@/lib/assets';
import { buildChartData, type ChartAsset, type ChartCategory, type DonutHit } from '@/lib/donut';
import {
  currencySymbol,
  formatAssetPrice,
  formatMoney,
  formatPct,
  formatQuantity,
  formatTime,
  todayIso,
  trUpper,
} from '@/lib/format';
import { notify } from '@/lib/dialog';
import { L } from '@/lib/i18n';
import { SHOWN_CURRENCIES } from '@/lib/portfolio';
import type { AssetKind, DisplayCurrency, Holding } from '@/lib/types';
import { yearToDate } from '@/lib/value-chart';
import { formatPeriod, XIRR_MIN_DAYS, type XirrResult } from '@/lib/xirr';

function tick() {
  if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
}

export default function PortfolioScreen() {
  const c = useColors();
  const { lang, setLang } = useLang();
  const { width } = useWindowDimensions();
  const {
    ready,
    holdings,
    summary,
    benchmarks,
    refreshing,
    refresh,
    lastUpdated,
    error,
    displayCurrency,
    cycleDisplayCurrency,
    valueChart,
  } = usePortfolio();
  const [openKind, setOpenKind] = useState<AssetKind>();
  // Dağılım başlığındaki kâr/zarar: bugün ya da toplam (dokununca değişir); satırlar da ona göre
  // Dağılım listesinde açılmış kategoriler (hisseler satırın altında listelenir)
  const [expanded, setExpanded] = useState<Set<AssetKind>>(new Set());
  // Dağılım'da günlük ya da toplam kâr/zarar (başlıktaki Bugün | Toplam ile seçilir)
  const [pnlMode, setPnlMode] = useState<PnlMode>('day');
  const toggleExpanded = (kind: AssetKind) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  const [selectedAsset, setSelectedAsset] = useState<string>();

  const cur = displayCurrency;
  const totals = summary.totals[cur];
  const categories = useMemo(() => buildChartData(holdings, summary), [holdings, summary]);
  // Açık tür portföyden kalktıysa (ör. hepsi satıldıysa) kapalı say.
  const openCat = categories.find((x) => x.kind === openKind);
  const activeKind = openCat?.kind;
  const selected = openCat?.assets.find((a) => a.key === selectedAsset);
  const closed = holdings.filter((h) => h.quantity <= 0);
  const chartSize = Math.min(width - 16, 420);

  function openCategory(kind: AssetKind) {
    tick();
    setOpenKind(kind);
    setSelectedAsset(undefined);
  }

  function closeAll() {
    if (!activeKind) return;
    tick();
    setOpenKind(undefined);
    setSelectedAsset(undefined);
  }

  function onChartTap(hit: DonutHit) {
    if (hit.type === 'slice') {
      const s = hit.slice;
      if (s.kind !== activeKind) return openCategory(s.kind);
      if (s.assetKey) {
        tick();
        setSelectedAsset((prev) => (prev === s.assetKey ? undefined : s.assetKey));
      }
      return;
    }
    // Ortaya dokununca para birimi değişir (TL → $ → € → TL); dışarıya dokununca her şey kapanır.
    if (hit.type === 'center') {
      tick();
      cycleDisplayCurrency();
      return;
    }
    closeAll();
  }

  // Halkanın ortası: başlık, değer ve kâr/zarar rozeti (pay yüzdeleri halkanın kenarında).
  let center: { icon?: ReactNode; title: string; value?: number; pnl?: number; pnlPct?: number };
  if (selected) {
    const v = selected.holding.views[cur];
    center = {
      icon: (
        <AssetIcon
          kind={selected.kind}
          symbol={selected.holding.symbol}
          label={selected.label}
          color={selected.color}
          size={16}
        />
      ),
      title: selected.label,
      value: v?.value,
      pnl: positionPnl(v)?.amount,
      pnlPct: positionPnl(v)?.pct,
    };
  } else if (openCat) {
    const t = openCat.totals[cur];
    center = {
      icon: <CategoryIcon kind={openCat.kind} size={16} />,
      title: openCat.label,
      value: t?.value,
      pnl: positionPnl(t)?.amount,
      pnlPct: positionPnl(t)?.pct,
    };
  } else {
    // Üstteki kâr/zarar aracı kurumlardaki gibi: yalnız eldeki lotlar (satış kârı ve temettüler grafikte)
    center = {
      title: L('Toplam Değer', 'Total Value'),
      value: totals.value,
      pnl: positionPnl(totals)?.amount,
      pnlPct: positionPnl(totals)?.pct,
    };
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={styles.headerButtons}>
              <Pressable
                onPress={() => router.push('/settings')}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={L('Ayarlar', 'Settings')}
                style={({ pressed }) => [styles.gearButton, { backgroundColor: c.chip, opacity: pressed ? 0.7 : 1 }]}>
                <Svg width={18} height={18} viewBox="0 0 24 24">
                  <Path
                    d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
                    stroke={c.text}
                    strokeWidth={1.8}
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </Pressable>
            </View>
          ),
        }}
      />
      <View style={{ flex: 1, backgroundColor: c.background }}>
        <ScrollView
          style={{ backgroundColor: c.background }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
          <LangToggle lang={lang} onChange={setLang} />
          {ready && <PortfolioSwitcher />}
          {!ready ? (
            <ActivityIndicator style={{ marginTop: 48 }} />
          ) : holdings.length === 0 ? (
            <EmptyPortfolio />
          ) : (
            <>
              {(error || totals.incomplete) && (
                <View style={[styles.banner, { backgroundColor: c.warningBg }]}>
                  <Text style={[Type.subhead, { color: c.warning }]}>
                    {error ??
                      L(
                        'Kur alınamadığı için bazı varlıklar toplama dahil edilmedi.',
                        'Some assets are left out of the total because an exchange rate is missing.',
                      )}
                  </Text>
                </View>
              )}

              {categories.length > 0 && (
                <View style={styles.chartWrap}>
                  <DonutChart
                    categories={categories}
                    openKind={activeKind}
                    selectedAsset={selected?.key}
                    width={chartSize}
                    onTap={onChartTap}>
                    <View style={styles.centerTitleRow}>
                      {center.icon}
                      <Text style={[Type.overline, styles.centerTitle, { color: c.textSecondary }]} numberOfLines={1}>
                        {trUpper(center.title)}
                      </Text>
                    </View>
                    <Text
                      style={[Type.display, styles.centerValue, { color: c.text }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit>
                      {center.value != null ? formatMoney(center.value, cur, { decimals: 0 }) : '—'}
                    </Text>
                    {center.pnlPct != null && (
                      <View style={[styles.pnlPill, { backgroundColor: pnlSoft(c, center.pnl) }]}>
                        <Text style={[Type.caption, styles.tabular, { color: pnlColor(c, center.pnl) }]}>
                          {formatPct(center.pnlPct)}
                        </Text>
                      </View>
                    )}
                    <CenterSwitch active={cur} showCurrency={lang !== 'en'} />
                  </DonutChart>
                  {activeKind ? (
                    <Pressable
                      onPress={closeAll}
                      hitSlop={8}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.backPill,
                        { backgroundColor: c.chip, opacity: pressed ? 0.7 : 1 },
                      ]}>
                      <Text style={[Type.caption, { color: c.link, fontSize: 13 }]}>
                        {L('‹ Tüm portföy', '‹ Whole portfolio')}
                      </Text>
                    </Pressable>
                  ) : (
                    <Text style={[Type.subhead, styles.hint, { color: c.textTertiary }]}>
                      {lang === 'en' ? 'Tap a slice for details' : 'Ayrıntı için dilime, döviz için ortaya dokun'}
                    </Text>
                  )}
                </View>
              )}

              <View style={[styles.pnlCard, { backgroundColor: c.card }]}>
                <PnlCell
                  label={L('Bugün', 'Today')}
                  value={formatMoney(totals.dayChange, cur, { signed: true })}
                  pct={formatPct(totals.dayChangePct)}
                  tone={totals.dayChange}
                />
                <View style={[styles.pnlDivider, { backgroundColor: c.border }]} />
                <PnlCell
                  label={L('Toplam', 'Total')}
                  value={formatMoney(positionPnl(totals)!.amount, cur, { signed: true })}
                  pct={formatPct(positionPnl(totals)!.pct)}
                  tone={positionPnl(totals)!.amount}
                />
                <PriceOnlyInfo />
              </View>

              {!openCat && (
                <Pressable
                  onPress={() => router.push('/rebalance')}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.actionPill,
                    { backgroundColor: c.tintSoft, opacity: pressed ? 0.7 : 1 },
                  ]}>
                  <Svg width={16} height={16} viewBox="0 0 24 24">
                    <Path
                      d="M12 3v18M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"
                      stroke={c.tint}
                      strokeWidth={2}
                      fill="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                  <Text style={[Type.bodyStrong, { color: c.tint, fontSize: 14 }]}>
                    {L('Ne alayım?', 'What to buy?')}
                  </Text>
                  <Text style={[Type.subhead, { color: c.textSecondary, fontSize: 12 }]}>
                    {L('Hedef oranlarına göre', 'Based on your targets')}
                  </Text>
                </Pressable>
              )}

              <View style={styles.listHeader}>
                <Text style={[Type.title, { color: c.text }]}>
                  {openCat ? kindInfo(openCat.kind).label : L('Dağılım', 'Allocation')}
                </Text>
                {openCat ? (
                  <Pressable onPress={closeAll} hitSlop={10} accessibilityRole="button">
                    <Text style={[Type.bodyStrong, { color: c.link }]}>{L('‹ Tüm portföy', '‹ Whole portfolio')}</Text>
                  </Pressable>
                ) : (
                  <PnlSegment mode={pnlMode} onChange={setPnlMode} />
                )}
              </View>

              <View>
                {openCat
                  ? openCat.assets.map((a, i) => (
                      <AssetRow
                        key={a.key}
                        asset={a}
                        currency={cur}
                        mode={pnlMode}
                        highlighted={a.key === selected?.key}
                        last={i === openCat.assets.length - 1}
                      />
                    ))
                  : categories.map((cat, i) => {
                      const open = expanded.has(cat.kind);
                      return (
                        <View key={cat.kind}>
                          <CategoryRow
                            category={cat}
                            currency={cur}
                            mode={pnlMode}
                            last={i === categories.length - 1 && !open}
                            open={open}
                            onPress={() => toggleExpanded(cat.kind)}
                          />
                          {open && (
                            <View style={[styles.nested, { borderLeftColor: c.border }]}>
                              {cat.assets.map((a, j) => (
                                <AssetRow
                                  key={a.key}
                                  asset={a}
                                  currency={cur}
                                  mode={pnlMode}
                                  highlighted={false}
                                  last={j === cat.assets.length - 1 && i === categories.length - 1}
                                />
                              ))}
                            </View>
                          )}
                        </View>
                      );
                    })}
              </View>

              {!openCat && Math.abs(totals.realized + totals.dividends) >= 0.5 && (
                <Text style={[Type.subhead, styles.pnlNote, { color: c.textTertiary }]}>
                  {L(
                    `Kâr/zararlar aracı kurumlardaki gibi yalnız eldeki lotlarındır. Satışlardan gerçekleşen kâr ve alınan temettüler (${noBreak(formatMoney(totals.realized + totals.dividends, cur, { signed: true, decimals: 0 }))}) aşağıdaki portföy değeri grafiğine dahil.`,
                    `P/L is for the shares you hold, as at brokers. Realized gains from sales and dividends received (${noBreak(formatMoney(totals.realized + totals.dividends, cur, { signed: true, decimals: 0 }))}) are included in the portfolio value chart below.`,
                  )}
                </Text>
              )}

              {!openCat && <CompareButton />}

              {!openCat && <BenchmarkCard results={benchmarks} />}

              {!openCat && valueChart && valueChart.dates.length > 1 && (
                <ValueChartCard
                  chart={valueChart}
                  currency={cur}
                  aside={<YearlyCell result={totals.xirr} ytd={yearToDate(valueChart, todayIso())} cur={cur} />}
                />
              )}

              {closed.length > 0 && !openCat && (
                <>
                  <View style={styles.listHeader}>
                    <Text style={[Type.title, { color: c.text }]}>{L('Satılanlar', 'Sold')}</Text>
                  </View>
                  {closed.map((h, i) => (
                    <ClosedRow key={h.key} holding={h} currency={cur} last={i === closed.length - 1} />
                  ))}
                </>
              )}

              <Text style={[Type.subhead, styles.footer, { color: c.textTertiary }]}>
                {refreshing
                  ? L('Fiyatlar güncelleniyor…', 'Updating prices…')
                  : lastUpdated
                    ? `${L('Son güncelleme', 'Last updated')} ${formatTime(lastUpdated)}`
                    : L('Fiyat bekleniyor', 'Waiting for prices')}
                {cur !== 'TRY'
                  ? L(
                      '\nDöviz bazında kâr/zarar, alış günlerindeki kurla hesaplanır.',
                      '\nGains in dollars use the exchange rate of each purchase date.',
                    )
                  : ''}
                {'\n'}
                {L(
                  'Fiyatlar gecikmeli olabilir. Bu uygulama yatırım tavsiyesi vermez.',
                  'Prices may be delayed. This app does not give investment advice.',
                )}
              </Text>
            </>
          )}
        </ScrollView>
        {ready && <AddFab />}
      </View>
    </>
  );
}

/**
 * Halkanın ortasındaki tek parça gösterge: "₺ $" (seçili olan vurgulanır; ortaya dokunmak para birimini
 * değiştirir) ve aynı kapsülün sonunda "***" (tutarları gizler/gösterir, yüzdeler görünür kalır).
 */
function CenterSwitch({ active, showCurrency }: { active: DisplayCurrency; showCurrency: boolean }) {
  const c = useColors();
  const { masked, toggleMasked } = usePrivacy();
  return (
    <View style={[styles.switchRow, { backgroundColor: c.chip }]}>
      {showCurrency &&
        SHOWN_CURRENCIES.map((k) => (
          <View key={k} style={[styles.switchItem, k === active && { backgroundColor: c.tint }]}>
            <Text style={[Type.caption, { color: k === active ? c.tintText : c.textSecondary }]}>
              {currencySymbol(k)}
            </Text>
          </View>
        ))}
      <Pressable
        onPress={() => {
          if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
          toggleMasked();
        }}
        hitSlop={8}
        accessibilityRole="switch"
        accessibilityState={{ checked: masked }}
        accessibilityLabel={L('Tutarları gizle', 'Hide amounts')}
        style={({ pressed }) => [styles.maskItem, masked && { backgroundColor: c.tint }, pressed && { opacity: 0.7 }]}>
        <Text style={[Type.caption, styles.maskText, { color: masked ? c.tintText : c.textSecondary }]}>***</Text>
      </Pressable>
    </View>
  );
}

/** Alt ortadaki "+" düğmesi: piyasalar ve arama sayfasını açar. */
function AddFab() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.fabWrap, { bottom: insets.bottom + 18 }]}>
      <Pressable
        onPress={() => router.push('/markets')}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={L('Ekle', 'Add')}
        style={({ pressed }) => [
          styles.fab,
          { backgroundColor: c.tint, shadowColor: c.tint },
          pressed && { transform: [{ scale: 0.94 }], opacity: 0.9 },
        ]}>
        <View style={[styles.fabH, { backgroundColor: c.tintText }]} />
        <View style={[styles.fabV, { backgroundColor: c.tintText }]} />
      </Pressable>
    </View>
  );
}

/** Kâr/zarar kartındaki tek sütun: küçük başlık, altında tutar ve yüzde yan yana. */
function PnlCell({ label, value, pct, tone }: { label: string; value: string; pct: string; tone: number }) {
  const c = useColors();
  const color = pnlColor(c, tone);
  return (
    <View style={styles.pnlCell}>
      <View style={styles.pnlLine}>
        <Text style={[Type.overline, { color: c.textSecondary, fontSize: 10 }]}>{trUpper(label)}</Text>
        <Text style={[Type.caption, styles.tabular, { color }]}>{pct}</Text>
      </View>
      <Text style={[Type.headline, styles.tabular, styles.pnlValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

/** Bugün/Toplam K/Z'nin yalnız fiyat değişimi olduğunu anlatan (i) düğmesi. */
function PriceOnlyInfo() {
  const c = useColors();
  return (
    <Pressable
      onPress={() =>
        notify(
          L('Bugün ve Toplam', 'Today and Total'),
          L(
            'Buradaki rakamlar yalnız fiyat değişimine göredir (fiyat endeksi gibi); asıl getirin değildir. Aracı kurumlardaki gibi sadece eldeki lotların alış fiyatına göre farkını gösterir. Alınan temettüler ve satışlardan gerçekleşen kâr bu rakamlara dahil değildir.\n\nTemettüler dahil asıl getirin için aşağıdaki portföy değeri grafiğine ve sağ üstündeki yıllık getiri (BU YIL / XIRR) kutusuna bak.',
            'These figures reflect price changes only (like a price index); they are not your actual return. As at brokers, they show the gain on the shares you hold versus their cost. Dividends received and realized gains from sales are not included.\n\nFor your actual return including dividends, see the portfolio value chart below and the annual return box (THIS YEAR / XIRR) at its top right.',
          ),
        )
      }
      hitSlop={14}
      accessibilityRole="button"
      accessibilityLabel={L('Bu rakamlar hakkında', 'About these figures')}
      style={({ pressed }) => [styles.pnlInfo, { opacity: pressed ? 0.5 : 1 }]}>
      <Svg width={16} height={16} viewBox="0 0 24 24">
        <Path
          d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-5M12 8h.01"
          stroke={c.textTertiary}
          strokeWidth={2.2}
          fill="none"
          strokeLinecap="round"
        />
      </Svg>
    </Pressable>
  );
}

const CURRENCY_WORD = (): Record<DisplayCurrency, string> => ({ TRY: 'TL', USD: L('dolar', 'dollar'), EUR: 'euro' });

/** Yıllık getiri (XIRR) hücresi; dokununca ne olduğu anlatılır. */
function YearlyCell({
  result,
  ytd,
  cur,
}: {
  result?: XirrResult;
  ytd: { gain: number; pct: number; days: number } | null;
  cur: DisplayCurrency;
}) {
  const c = useColors();
  // Dokununca "Bu yıl" (yılbaşından bugüne) ile XIRR (tüm dönem, yıllık) arasında geçer
  const [mode, setMode] = useState<'ytd' | 'xirr'>('ytd');
  const pct = mode === 'ytd' ? ytd?.pct : result ? result.rate * 100 : undefined;
  const color = pct == null ? c.textSecondary : pnlColor(c, pct);
  const explain = () =>
    notify(
      mode === 'ytd' ? L('Bu yıl', 'This year') : L('Yıllık getiri (XIRR)', 'Annual return (XIRR)'),
      mode === 'ytd'
        ? L(
            `1 Ocak'tan (portföy bu yıl başladıysa ilk alıştan) bugüne ${CURRENCY_WORD()[cur]} bazında getiri${ytd ? `: ${formatPct(ytd.pct, { signed: true, decimals: 1 })} (${formatMoney(ytd.gain, cur, { signed: true, decimals: 0 })}, ${formatPeriod(ytd.days)})` : ''}. Her yıl 1 Ocak'ta sıfırlanır. Yıl içinde eklediğin ya da çektiğin para, portföyde kaldığı süreye göre hesaba girer; alınan temettüler ve satış kârları dahildir.\n\nKutuya dokununca tüm dönemin yıllık getirisi (XIRR) görünür.`,
            `Return in ${CURRENCY_WORD()[cur]}s since January 1 (or your first buy, if the portfolio started this year)${ytd ? `: ${formatPct(ytd.pct, { signed: true, decimals: 1 })} (${formatMoney(ytd.gain, cur, { signed: true, decimals: 0 })}, ${formatPeriod(ytd.days)})` : ''}. Resets every January 1. Money added or withdrawn during the year counts for the time it was invested; dividends and realized gains are included.\n\nTap the box to see the annual return over the whole period (XIRR).`,
          )
        : (result
            ? L(
                `Portföyün ${CURRENCY_WORD()[cur]} bazında yıllık bileşik getirisi: ${formatPct(result.rate * 100, { signed: true, decimals: 1 })} (${formatPeriod(result.days)}).\n\n`,
                `Your portfolio's compound annual return in ${CURRENCY_WORD()[cur]}s: ${formatPct(result.rate * 100, { signed: true, decimals: 1 })} (${formatPeriod(result.days)}).\n\n`,
              )
            : L(
                `Hesap için en az ${XIRR_MIN_DAYS} günlük geçmiş gerekir.\n\n`,
                `At least ${XIRR_MIN_DAYS} days of history are needed.\n\n`,
              )) +
            L(
              'İlk işleminden bugüne her alış, satış ve temettü kendi tarihiyle hesaba girer; mevduat faizi gibi yıllık oranlarla kıyaslanabilir. Satılıp kapanan varlıklar dahildir.',
              'From your first trade to today, every buy, sale and dividend counts on its own date; comparable with annual rates such as deposit interest. Closed positions are included.',
            ) +
            (result && result.days < 365
              ? L(
                  '\n\nDönem 1 yıldan kısa olduğu için oran yıllığa çevrildi; kısa sürede çok dalgalanabilir.',
                  '\n\nThe period is shorter than a year, so the rate is annualized and can swing a lot.',
                )
              : ''),
    );
  return (
    <Pressable
      onPress={() => setMode((m) => (m === 'ytd' ? 'xirr' : 'ytd'))}
      accessibilityRole="button"
      accessibilityLabel={
        mode === 'ytd'
          ? L('Bu yılın getirisi; dokununca XIRR', 'Return this year; tap for XIRR')
          : L('Yıllık getiri (XIRR); dokununca bu yıl', 'Annual return (XIRR); tap for this year')
      }
      style={({ pressed }) => [styles.yearBox, { backgroundColor: c.chip, opacity: pressed ? 0.6 : 1 }]}>
      <View style={styles.pnlLine}>
        <Text style={[Type.overline, { color: c.textSecondary, fontSize: 10 }]}>
          {mode === 'ytd' ? L('BU YIL', 'THIS YEAR') : 'XIRR'}
        </Text>
        {/* Köşedeki (i): kaç günlük olduğu ve açıklama */}
        <Pressable
          onPress={explain}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={L('Açıklama', 'Explanation')}>
          <Svg width={11} height={11} viewBox="0 0 24 24">
            <Path
              d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-5M12 8h.01"
              stroke={c.textTertiary}
              strokeWidth={2.4}
              fill="none"
              strokeLinecap="round"
            />
          </Svg>
        </Pressable>
      </View>
      <Text style={[Type.headline, styles.tabular, styles.pnlValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>
        {pct == null ? '—' : formatPct(pct, { signed: true, decimals: 1 })}
      </Text>
    </Pressable>
  );
}

function Row({
  icon,
  title,
  subtitle,
  pct,
  value,
  change,
  changeColor,
  last,
  highlighted,
  onPress,
  footer,
}: {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  pct?: string;
  value: string;
  change: string;
  changeColor: string;
  last: boolean;
  highlighted?: boolean;
  onPress: () => void;
  /** Satırın altında, başlık hizasında ek bilgi (kategorilerde günlük ve toplam kâr/zarar). */
  footer?: ReactNode;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.rowWrap, (pressed || highlighted) && { backgroundColor: c.card }]}>
      {!last && <View style={[styles.separator, { backgroundColor: c.border }]} />}
      <View style={styles.row}>
        {icon}
        <View style={styles.rowMain}>
          <Text style={[Type.headline, { color: c.text }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[Type.subhead, styles.rowSub, { color: c.textSecondary }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {pct ? (
          <View style={[styles.weight, { backgroundColor: c.chip }]}>
            <Text style={[Type.caption, styles.tabular, { color: c.textSecondary }]}>{pct}</Text>
          </View>
        ) : null}
        <View style={styles.rowRight}>
          <Text style={[Type.number, styles.rowValue, { color: c.text }]}>{value}</Text>
          {change ? (
            <Text style={[Type.caption, styles.tabular, styles.rowChange, { color: changeColor }]}>{change}</Text>
          ) : null}
        </View>
      </View>
      {footer ? <View style={styles.rowFooter}>{footer}</View> : null}
    </Pressable>
  );
}

type PnlMode = 'day' | 'total';

/** Dağılım başlığının sağı: "Bugün" ya da "Toplam"; dokununca diğerine geçer, satırlardaki kâr/zarar değişir. */
function PnlSegment({ mode, onChange }: { mode: PnlMode; onChange: (m: PnlMode) => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => onChange(mode === 'day' ? 'total' : 'day')}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityHint={L('Bugün ve toplam kâr/zarar arasında geçer', 'Switches between today and total gain')}
      style={({ pressed }) => [styles.pnlSegment, { backgroundColor: c.chip, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={[Type.caption, { color: c.text, fontFamily: Font.semibold }]}>
        {mode === 'day' ? L('Bugün', 'Today') : L('Toplam', 'Total')}
        <Text style={{ color: c.textTertiary }}> ⇅</Text>
      </Text>
    </Pressable>
  );
}

/** Seçili kâr/zarar: "−₺1.448 (−%0,9)" ve rengi için tutar. */
function pnlText(
  v: { value: number; cost: number; dayChange?: number } | undefined,
  mode: PnlMode,
  currency: DisplayCurrency,
): { text: string; amount?: number } {
  if (!v) return { text: '' };
  if (mode === 'total') {
    const p = positionPnl(v)!;
    return {
      text: `${formatMoney(p.amount, currency, { signed: true, decimals: 0 })} (${formatPct(p.pct, { signed: true, decimals: 1 })})`,
      amount: p.amount,
    };
  }
  if (v.dayChange == null) return { text: '—' };
  const base = v.value - v.dayChange;
  const pct = base > 0 ? (v.dayChange / base) * 100 : undefined;
  return {
    text: `${formatMoney(v.dayChange, currency, { signed: true, decimals: 0 })}${pct != null ? ` (${formatPct(pct, { signed: true, decimals: 1 })})` : ''}`,
    amount: v.dayChange,
  };
}

const ICON_SIZE = 40;

/** Tutar satır sonunda bölünmesin ("+" ile "₺" arası dahil). */
const noBreak = (t: string) => t.split('').join('\u2060');

/**
 * Pozisyon kâr/zararı (aracı kurumlardaki gibi): bugünkü değer − eldeki lotların maliyeti. Satışlardan
 * gerçekleşen kâr ve temettüler dahil değil (onlar üstteki Toplam'da ve grafikte).
 */
function positionPnl(v: { value: number; cost: number } | undefined): { amount: number; pct: number } | undefined {
  if (!v) return undefined;
  const amount = v.value - v.cost;
  return { amount, pct: v.cost > 0 ? (amount / v.cost) * 100 : 0 };
}

/** Dil seçici (ayarlar düğmesinin hemen altında): TR | EN. İngilizcede her şey dolar bazlıdır. */
function LangToggle({ lang, onChange }: { lang: 'tr' | 'en'; onChange: (l: 'tr' | 'en') => void }) {
  const c = useColors();
  return (
    <View style={[styles.langWrap, { backgroundColor: c.chip }]} accessibilityRole="radiogroup">
      {(['tr', 'en'] as const).map((l) => {
        const sel = l === lang;
        return (
          <Pressable
            key={l}
            onPress={() => !sel && onChange(l)}
            accessibilityRole="radio"
            accessibilityState={{ selected: sel }}
            accessibilityLabel={l === 'tr' ? 'Türkçe' : 'English'}
            hitSlop={6}
            style={[styles.langBtn, sel && { backgroundColor: c.tint }]}>
            <Text style={[Type.caption, { color: sel ? c.tintText : c.textSecondary, fontFamily: Font.semibold }]}>
              {l.toUpperCase()}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function CategoryRow({
  category: cat,
  currency,
  mode,
  last,
  open,
  onPress,
}: {
  category: ChartCategory;
  currency: DisplayCurrency;
  mode: PnlMode;
  last: boolean;
  open: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const t = cat.totals[currency];
  const pnl = pnlText(t, mode, currency);
  return (
    <Row
      icon={<CategoryIcon kind={cat.kind} size={ICON_SIZE} />}
      title={`${kindInfo(cat.kind).label} ${open ? '▾' : '▸'}`}
      subtitle={`${cat.assets.length} ${L('varlık', cat.assets.length === 1 ? 'asset' : 'assets')}`}
      pct={formatPct(cat.pct, { signed: false, decimals: 1 })}
      value={t ? formatMoney(t.value, currency, { decimals: 0 }) : '—'}
      change={pnl.text}
      changeColor={pnlColor(c, pnl.amount)}
      last={last}
      onPress={onPress}
    />
  );
}

function AssetRow({
  asset: a,
  currency,
  mode,
  highlighted,
  last,
}: {
  asset: ChartAsset;
  currency: DisplayCurrency;
  mode: PnlMode;
  highlighted: boolean;
  last: boolean;
}) {
  const c = useColors();
  const h = a.holding;
  const v = h.views[currency];
  const pnl = pnlText(v, mode, currency);
  return (
    <Row
      icon={<AssetIcon kind={h.kind} symbol={h.symbol} label={a.label} color={a.color} size={ICON_SIZE} ring />}
      title={a.label}
      subtitle={`${formatQuantity(h.quantity)} ${quantityUnit(h.kind, h.symbol)} · ${
        h.priceMissing ? L('fiyat yok', 'no price') : formatAssetPrice(h.kind, h.price, h.currency)
      }`}
      pct={formatPct(a.pct, { signed: false, decimals: 1 })}
      value={v ? formatMoney(v.value, currency, { decimals: 0 }) : '—'}
      // Seçili kâr/zarar: tutar ve yüzde (ör. +₺130 (+%1,2))
      change={pnl.text}
      changeColor={pnlColor(c, pnl.amount)}
      last={last}
      highlighted={highlighted}
      onPress={() => router.push({ pathname: '/asset/[key]', params: { key: a.key } })}
    />
  );
}

function ClosedRow({ holding: h, currency, last }: { holding: Holding; currency: DisplayCurrency; last: boolean }) {
  const c = useColors();
  const realized = h.views[currency]?.realized;
  const label = displaySymbol(h.kind, h.symbol);
  return (
    <Row
      icon={<AssetIcon kind={h.kind} symbol={h.symbol} label={label} color={c.textTertiary} size={ICON_SIZE} />}
      title={label}
      subtitle={`${kindInfo(h.kind).label} · ${L('gerçekleşen', 'realized')}`}
      value={
        realized != null
          ? formatMoney(realized, currency, { signed: true })
          : formatMoney(h.realizedPnl, h.currency, { signed: true })
      }
      change=""
      changeColor={c.textSecondary}
      last={last}
      onPress={() => router.push({ pathname: '/asset/[key]', params: { key: h.key } })}
    />
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 120,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    borderRadius: Radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginTop: 12,
  },
  headerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  gearButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  fab: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  fabH: {
    position: 'absolute',
    width: 22,
    height: 3,
    borderRadius: 2,
  },
  fabV: {
    position: 'absolute',
    width: 3,
    height: 22,
    borderRadius: 2,
  },
  banner: {
    borderRadius: Radius.md,
    padding: 12,
    marginBottom: 8,
  },
  chartWrap: {
    alignItems: 'center',
    gap: 6,
  },
  hint: {
    textAlign: 'center',
  },
  backPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radius.pill,
  },
  centerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  centerTitle: {
    flexShrink: 1,
  },
  centerValue: {
    marginTop: 4,
  },
  pnlPill: {
    borderRadius: Radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
    marginTop: 4,
  },
  switchRow: {
    flexDirection: 'row',
    borderRadius: Radius.pill,
    padding: 2,
    marginTop: 10,
  },
  maskItem: {
    minWidth: 32,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  maskText: {
    fontSize: 13,
    lineHeight: 16,
    letterSpacing: 1,
    marginTop: 3,
  },
  switchItem: {
    width: 28,
    height: 20,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pnlCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.md,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginTop: 18,
  },
  pnlCell: {
    flex: 1,
    gap: 3,
  },
  yearBox: {
    gap: 2,
    minWidth: 92,
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.md,
  },
  pnlInfo: {
    alignSelf: 'center',
    marginLeft: 12,
  },
  pnlDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    marginHorizontal: 14,
  },
  pnlLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  pnlValue: {
    fontFamily: Font.serifSemibold,
    fontSize: 17,
  },
  pnlSegment: {
    alignSelf: 'center',
    borderRadius: Radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  langWrap: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    borderRadius: Radius.pill,
    padding: 2,
    marginTop: -4,
    marginBottom: 4,
  },
  langBtn: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: Radius.pill },
  nested: {
    marginLeft: 18,
    paddingLeft: 10,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 28,
    marginBottom: 6,
  },
  pnlNote: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 10,
    paddingHorizontal: 2,
  },
  rowWrap: {
    paddingVertical: 12,
    paddingHorizontal: 6,
    marginHorizontal: -6,
    borderRadius: Radius.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowFooter: {
    marginTop: 8,
    marginLeft: ICON_SIZE + 12,
  },
  catPnl: {
    flexDirection: 'row',
    gap: 10,
  },
  catPnlCell: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  catPnlLabel: {
    fontSize: 9.5,
  },
  catPnlValue: {
    fontSize: 12.5,
  },
  separator: {
    position: 'absolute',
    left: 6 + ICON_SIZE + 12,
    right: 6,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
  },
  rowSub: {
    marginTop: 2,
  },
  weight: {
    borderRadius: Radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  rowRight: {
    alignItems: 'flex-end',
    minWidth: 88,
  },
  rowValue: {
    fontSize: 15,
  },
  rowChange: {
    marginTop: 3,
  },
  footer: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 28,
    lineHeight: 18,
  },
});
