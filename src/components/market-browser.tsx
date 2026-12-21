import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ListViewToken,
  type TextStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { AssetIcon, CategoryIcon, FlagIcon, PairIcon } from '@/components/asset-icon';
import { openGrafik, TrendUpIcon } from '@/components/compare-button';
import { pnlColor, Radius, Type, useColors } from '@/constants/theme';
import { usePortfolio } from '@/context/portfolio-context';
import { commodityInfo, displaySymbol, unitLabel } from '@/lib/assets';
import { paletteFor } from '@/lib/donut';
import { formatAssetPrice, formatNumber, formatPct, formatPrice } from '@/lib/format';
import { GRAFIK_URL } from '@/lib/grafik';
import { MARKETS, searchStocks, type MarketKey, type MarketStock } from '@/lib/markets';
import {
  COMPARE_LINKS,
  OVERVIEW,
  searchLinks,
  searchOverview,
  type LinkItem,
  type OverviewItem,
  type OverviewKey,
} from '@/lib/overview';
import { resolveAssetQuote } from '@/lib/portfolio';
import { fetchAnyQuotes } from '@/lib/prices';
import type { AssetKind, AssetQuote, RawQuote } from '@/lib/types';
import { L } from '@/lib/i18n';

/**
 * Piyasalar: ana sayfanın altındaki "+" düğmesiyle açılan sayfanın içeriği. Arama, bölümler (Karşılaştır,
 * Borsa İstanbul, TEFAS, BES, Eurobond, NYSE ve NASDAQ, ABD ETF, Emtia, Kripto, Nakit) ve satırlar. Bir kaleme
 * dokununca işlem ekleme ekranı açılır.
 */

// ---------------------------------------------------------------------------
// Fiyatlar: yalnız ekranda görünen satırlar için, gruplar halinde

const QUOTE_TTL_MS = 2 * 60 * 1000;
/** Arama ya da bölüm açılışında fiyatı hemen istenen satır sayısı (ekranı dolduracak kadar). */
const FIRST_ROWS = 20;

function useVisibleQuotes(seed: Record<string, RawQuote>) {
  const [quotes, setQuotes] = useState<Record<string, RawQuote>>({});
  const quotesRef = useRef(quotes);
  const pending = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seedRef = useRef(seed);
  useEffect(() => {
    seedRef.current = seed;
  }, [seed]);
  useEffect(() => {
    quotesRef.current = quotes;
  }, [quotes]);

  const request = useCallback((symbols: string[]) => {
    const now = Date.now();
    for (const sym of symbols) {
      const have = quotesRef.current[sym] ?? seedRef.current[sym];
      if (!have || now - have.fetchedAt > QUOTE_TTL_MS) pending.current.add(sym);
    }
    if (timer.current || pending.current.size === 0) return;
    timer.current = setTimeout(async () => {
      timer.current = null;
      const batch = [...pending.current];
      pending.current.clear();
      const got = await fetchAnyQuotes(batch, undefined, 16).catch(() => ({}));
      if (Object.keys(got).length) setQuotes((prev) => ({ ...prev, ...got }));
    }, 250);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return { quotes, request };
}

// ---------------------------------------------------------------------------
// Bölümler

interface StockItem {
  key: string;
  market: MarketKey;
  stock: MarketStock;
}

/** Nakit satırı (Türk lirası, dolar, euro). */
interface OverviewRowItem {
  key: string;
  overview: OverviewItem;
}

/** Karşılaştır bölümündeki site bağlantısı. */
type ListItem = StockItem | OverviewRowItem;

interface MarketSection {
  key: string;
  title: string;
  subtitle: string;
  /** Grup adı; yalnız grubun görünen ilk bölümünde üstte yazar. */
  group: string;
  showGroup?: boolean;
  icon: ReactNode;
  available: boolean;
  expanded: boolean;
  market?: MarketKey;
  /** Başlıkta görünen kalem sayısı. */
  total?: number;
  /** Açılır liste yerine doğrudan bir ekran açan bölüm (Grafik). */
  open?: () => void;
  data: ListItem[];
}

type SectionDef = { subtitle: string; group: string } & (
  | {
      key: string;
      title: string;
      kind: AssetKind;
      market: MarketKey;
      overview?: undefined;
      links?: undefined;
      route?: undefined;
    }
  | {
      key: OverviewKey;
      title: string;
      overview: OverviewKey;
      kind?: undefined;
      market?: undefined;
      links?: undefined;
      route?: undefined;
    }
  | {
      key: 'compare';
      title: string;
      links: true;
      kind?: undefined;
      market?: undefined;
      overview?: undefined;
      route?: undefined;
    }
  | {
      key: 'rebalance';
      title: string;
      route: '/rebalance';
      links?: undefined;
      kind?: undefined;
      market?: undefined;
      overview?: undefined;
    }
);

/** "Ne alayım?" aramada bu kelimelerle de bulunur. */
const REBALANCE_WORDS = ['ne alayım', 'ne alayim', 'dengele', 'hedef', 'what to buy', 'rebalance'];
const rebalanceMatches = (q: string) => {
  const t = q.trim().toLocaleLowerCase('tr');
  return t.length > 0 && REBALANCE_WORDS.some((w) => w.includes(t) || t.includes(w));
};

const SECTION_DEFS: SectionDef[] = [
  {
    key: 'compare',
    title: 'Grafik',
    links: true,
    get group() {
      return L('Araçlar', 'Tools');
    },
    get subtitle() {
      return COMPARE_LINKS.items[0].name;
    },
  },
  {
    key: 'rebalance',
    route: '/rebalance',
    get title() {
      return L('Ne alayım?', 'What to buy?');
    },
    get group() {
      return L('Araçlar', 'Tools');
    },
    get subtitle() {
      return L('Hedef oranlarına göre ne alacağını söyler', 'Suggests buys based on your target weights');
    },
  },
  {
    key: 'bist',
    get title() {
      return MARKETS.bist.title;
    },
    kind: 'bist',
    market: 'bist',
    get group() {
      return L('Türkiye', 'Turkey');
    },
    get subtitle() {
      return L('Türk hisseleri', 'Turkish stocks');
    },
  },
  {
    key: 'fund',
    title: 'TEFAS',
    kind: 'fund',
    market: 'fund',
    get group() {
      return L('Türkiye', 'Turkey');
    },
    get subtitle() {
      return L('Yatırım fonları', 'Mutual funds');
    },
  },
  {
    key: 'bes',
    title: 'BES',
    kind: 'bes',
    market: 'bes',
    get group() {
      return L('Türkiye', 'Turkey');
    },
    get subtitle() {
      return L('Emeklilik fonları', 'Pension funds');
    },
  },
  {
    key: 'eurobond',
    title: 'Eurobond',
    kind: 'eurobond',
    market: 'eurobond',
    get group() {
      return L('Türkiye', 'Turkey');
    },
    get subtitle() {
      return L('T.C. Hazine tahvilleri', 'Turkish Treasury bonds');
    },
  },
  {
    key: 'us',
    get title() {
      return MARKETS.us.title;
    },
    kind: 'us',
    market: 'us',
    get group() {
      return L('ABD', 'United States');
    },
    get subtitle() {
      return L('ABD hisseleri', 'US stocks');
    },
  },
  {
    key: 'etf',
    get title() {
      return MARKETS.etf.title;
    },
    kind: 'etf',
    market: 'etf',
    get group() {
      return L('ABD', 'United States');
    },
    get subtitle() {
      return L('Borsa yatırım fonları', 'Exchange-traded funds');
    },
  },
  {
    key: 'metal',
    get title() {
      return MARKETS.metal.title;
    },
    kind: 'metal',
    market: 'metal',
    get group() {
      return L('Emtia ve kripto', 'Commodities & crypto');
    },
    get subtitle() {
      return L('Altın, gümüş, platin, petrol', 'Gold, silver, platinum, oil');
    },
  },
  {
    key: 'crypto',
    get title() {
      return MARKETS.crypto.title;
    },
    kind: 'crypto',
    market: 'crypto',
    get group() {
      return L('Emtia ve kripto', 'Commodities & crypto');
    },
    subtitle: 'Bitcoin, Ethereum, Solana',
  },
  {
    key: 'cash',
    get title() {
      return OVERVIEW.cash.title;
    },
    overview: 'cash',
    get group() {
      return L('Nakit ve döviz', 'Cash & FX');
    },
    get subtitle() {
      return L('Türk lirası, dolar ve euro', 'Turkish lira, dollar and euro');
    },
  },
];

const MARKET_KEYS = SECTION_DEFS.flatMap((d) => (d.market ? [d.market] : []));

const OVERVIEW_ROWS = Object.fromEntries(
  (Object.keys(OVERVIEW) as OverviewKey[]).map((k) => [
    k,
    OVERVIEW[k].items.map((o) => ({ key: `${k}:${o.quoteKey}`, overview: o })),
  ]),
) as Record<OverviewKey, OverviewRowItem[]>;

/** Her piyasanın satır nesneleri bir kez oluşturulur (arama sonuçları da aynı nesneleri kullanır). */
const itemCache = new Map<MarketKey, { list: StockItem[]; byCode: Map<string, StockItem> }>();

function itemsFor(market: MarketKey) {
  let entry = itemCache.get(market);
  if (!entry) {
    const list = MARKETS[market].stocks.map((stock) => ({ key: `${market}:${stock.code}`, market, stock }));
    entry = { list, byCode: new Map(list.map((i) => [i.stock.code, i])) };
    itemCache.set(market, entry);
  }
  return entry;
}

const PALETTES = Object.fromEntries(MARKET_KEYS.map((m) => [m, paletteFor(MARKETS[m].kind)])) as Record<
  MarketKey,
  string[]
>;

/** Logosu olmayan hisseler için koddan sabit bir rozet rengi. */
function colorFor(market: MarketKey, code: string): string {
  let h = 0;
  for (let i = 0; i < code.length; i++) h = (h * 31 + code.charCodeAt(i)) >>> 0;
  const palette = PALETTES[market];
  return palette[h % palette.length];
}

const changeOf = (q?: { price: number; previousClose?: number }) =>
  q?.previousClose != null && q.previousClose > 0 ? ((q.price - q.previousClose) / q.previousClose) * 100 : undefined;

/** Web'de tarayıcının odak çerçevesi görünmesin. */
const NO_OUTLINE = (Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) as TextStyle;

export function MarketBrowser() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { quotes: portfolioQuotes, manualPrices } = usePortfolio();
  const { quotes, request } = useVisibleQuotes(portfolioQuotes);
  const [query, setQuery] = useState('');
  // Bölümler kapalı başlar; dokunulan açılır (aynı anda tek bölüm açık).
  const [expanded, setExpanded] = useState<string | null>(null);

  const allQuotes = useMemo(() => ({ ...portfolioQuotes, ...quotes }), [portfolioQuotes, quotes]);
  const searching = query.trim().length > 0;
  // Arama tüm piyasalarda birden yapılır.
  const results = useMemo<Record<MarketKey, MarketStock[]> | null>(
    () =>
      searching
        ? (Object.fromEntries(MARKET_KEYS.map((m) => [m, searchStocks(query, MARKETS[m].stocks)])) as Record<
            MarketKey,
            MarketStock[]
          >)
        : null,
    [query, searching],
  );
  const overviewResults = useMemo<Record<OverviewKey, OverviewItem[]> | null>(
    () => (searching ? { cash: searchOverview(query, OVERVIEW.cash.items) } : null),
    [query, searching],
  );
  const linkResults = useMemo(() => (searching ? searchLinks(query, COMPARE_LINKS.items) : null), [query, searching]);
  const noResults =
    results != null &&
    MARKET_KEYS.every((m) => results[m].length === 0) &&
    overviewResults != null &&
    overviewResults.cash.length === 0 &&
    linkResults != null &&
    linkResults.length === 0 &&
    !rebalanceMatches(query);

  const sections: MarketSection[] = SECTION_DEFS.filter((d) => {
    if (!results || !overviewResults || !linkResults) return true;
    if (d.links) return linkResults.length > 0;
    if (d.route) return rebalanceMatches(query);
    return d.market ? results[d.market].length > 0 : overviewResults[d.overview].length > 0;
  }).map((d) => {
    const base = {
      key: d.key,
      title: d.title,
      subtitle: d.subtitle,
      group: d.group,
      expanded: searching || expanded === d.key,
    };
    if (d.route) {
      const route = d.route;
      return {
        ...base,
        available: true,
        icon: <RebalanceMark size={34} />,
        expanded: false,
        open: () => router.replace(route),
        data: [],
      };
    }
    if (d.links) {
      return {
        ...base,
        available: true,
        icon: <GrafikMark size={34} />,
        expanded: false,
        open: () => openLink(COMPARE_LINKS.items[0]),
        data: [],
      };
    }
    if (d.overview) {
      const found = overviewResults?.[d.overview];
      const rows = OVERVIEW_ROWS[d.overview];
      return {
        ...base,
        available: true,
        icon: <CategoryIcon kind="fx" size={34} />,
        total: found ? found.length : rows.length,
        data: found ? rows.filter((r) => found.includes(r.overview)) : expanded === d.key ? rows : [],
      };
    }
    const m = d.market;
    let data: StockItem[] = [];
    if (m && results) {
      const { byCode } = itemsFor(m);
      data = results[m].map((stock) => byCode.get(stock.code)!);
    } else if (m && expanded === d.key) {
      data = itemsFor(m).list;
      // Eurobondlar getiriye göre (en yüksekten en düşüğe); getirisi bilinmeyenler sonda
      if (m === 'eurobond') {
        // Satırda gösterilen getiriyle aynı kaynak (portföydeki eurobondların fiyatı dahil)
        const y = (it: StockItem) =>
          resolveAssetQuote('eurobond', it.stock.code, allQuotes, manualPrices)?.yieldPct ?? -Infinity;
        data = [...data].sort((a, b) => y(b) - y(a));
      }
    }
    return {
      ...base,
      available: m != null,
      market: m,
      icon: <CategoryIcon kind={d.kind} size={34} />,
      total: m ? (results ? results[m].length : MARKETS[m].stocks.length) : undefined,
      data,
    };
  });
  // Grup adı, grubun görünen ilk bölümünün üstünde yazar.
  sections.forEach((sec, i) => {
    sec.showGroup = i === 0 || sections[i - 1].group !== sec.group;
  });

  const requestRef = useRef(request);
  useEffect(() => {
    requestRef.current = request;
  }, [request]);
  // FlatList bu geri çağırmanın hiç değişmemesini ister.
  const onViewable = useCallback(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const symbols: string[] = [];
    for (const v of viewableItems) {
      // Bölüm başlıklarının kaydında satır yerine bölüm nesnesi gelir: yalnız satırlar alınır.
      const item = v.item as Partial<StockItem & OverviewRowItem> | undefined;
      if (item?.overview) {
        if (item.overview.fixedPrice == null) symbols.push(item.overview.quoteKey);
      } else if (item?.stock && item.market) symbols.push(...MARKETS[item.market].quoteKeys(item.stock.code));
    }
    if (symbols.length) requestRef.current(symbols);
  }, []);

  // Arama sonucu değişince ya da bir bölüm açılınca ilk satırların fiyatı hemen istenir: liste verisi
  // değiştiğinde görünürlük bildirimi her zaman gelmiyor (özellikle web'de).
  useEffect(() => {
    const defs = results ? SECTION_DEFS : SECTION_DEFS.filter((d) => d.key === expanded);
    const symbols: string[] = [];
    for (const d of defs) {
      if (d.overview) {
        const items = overviewResults ? overviewResults[d.overview] : OVERVIEW[d.overview].items;
        symbols.push(...items.filter((i) => i.fixedPrice == null).map((i) => i.quoteKey));
      }
    }
    const lists = defs.flatMap((d) =>
      d.market && !MARKETS[d.market].manual
        ? [[d.market, results ? results[d.market] : MARKETS[d.market].stocks] as const]
        : [],
    );
    let budget = FIRST_ROWS;
    for (const [m, list] of lists) {
      for (const stock of list.slice(0, budget)) symbols.push(...MARKETS[m].quoteKeys(stock.code));
      budget -= Math.min(budget, list.length);
      if (budget === 0) break;
    }
    // Eurobondlar getiriye göre sıralandığı için hepsinin fiyatı birden istenir
    if (!results && expanded === 'eurobond') {
      for (const stock of MARKETS.eurobond.stocks) symbols.push(...MARKETS.eurobond.quoteKeys(stock.code));
    }
    if (symbols.length) request(symbols);
  }, [results, overviewResults, expanded, request]);

  // Kripto açılınca tüm listenin fiyatı bir kerede (100'lük gruplarla) alınır; CoinGecko'nun ücretsiz
  // servisi dakikalık istek sınırı uyguladığı için kaydırdıkça ayrı ayrı istemekten daha güvenli.
  const cryptoVisible = expanded === 'crypto' || (results != null && results.crypto.length > 0);
  useEffect(() => {
    if (!cryptoVisible) return;
    request(MARKETS.crypto.stocks.flatMap((s) => MARKETS.crypto.quoteKeys(s.code)));
  }, [cryptoVisible, request]);

  // Bu sayfa yerine işlem ekleme ekranı açılır (kaydedince ana sayfaya dönülür).
  const openStock = useCallback((market: MarketKey, code: string) => {
    router.replace({ pathname: '/add', params: { kind: MARKETS[market].kind, symbol: code } });
  }, []);
  const openOverview = useCallback((o: OverviewItem) => {
    if (!o.asset) return;
    router.replace({ pathname: '/add', params: { kind: o.asset.kind, symbol: o.asset.symbol } });
  }, []);

  // Listede olmayan bir kod yazıldıysa yine de eklenebilsin.
  const fallbackCode = query
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9.]/g, '');
  const fallbackMarkets = noResults
    ? (['bist', 'us'] as MarketKey[]).filter((m) =>
        m === 'bist' ? /^[A-Z0-9]{3,6}$/.test(fallbackCode) : /^[A-Z]{1,5}(\.[A-Z])?$/.test(fallbackCode),
      )
    : [];

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={[styles.search, { backgroundColor: c.chip }]}>
        <Svg width={18} height={18} viewBox="0 0 24 24">
          <Circle cx={10.5} cy={10.5} r={6.5} stroke={c.textSecondary} strokeWidth={2.2} fill="none" />
          <Path d="M15.5 15.5 L20 20" stroke={c.textSecondary} strokeWidth={2.2} strokeLinecap="round" />
        </Svg>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={L('Ara: hisse, fon, kripto, döviz…', 'Search: stocks, funds, crypto, FX…')}
          placeholderTextColor={c.textTertiary}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          clearButtonMode="while-editing"
          style={[Type.body, styles.searchInput, { color: c.text }, NO_OUTLINE]}
          accessibilityLabel={L('Ara', 'Search')}
        />
        {searching && Platform.OS !== 'ios' && (
          <Pressable
            onPress={() => setQuery('')}
            hitSlop={10}
            accessibilityLabel={L('Aramayı temizle', 'Clear search')}>
            <Text style={[Type.bodyStrong, { color: c.textSecondary }]}>✕</Text>
          </Pressable>
        )}
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(item) => item.key}
        stickySectionHeadersEnabled
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={14}
        maxToRenderPerBatch={16}
        windowSize={7}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 10, minimumViewTime: 150 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        renderSectionHeader={({ section }) => (
          <SectionHeader
            section={section as MarketSection}
            onPress={() => {
              if ((section as MarketSection).open) return (section as MarketSection).open!();
              if (!section.available || searching) return;
              setExpanded((prev) => (prev === section.key ? null : section.key));
            }}
          />
        )}
        renderItem={({
          item,
          index,
          section,
        }: {
          item: ListItem;
          index: number;
          section: { data: readonly ListItem[] };
        }) => {
          const last = index === section.data.length - 1;
          let row: ReactNode;
          if ('overview' in item) {
            row = (
              <OverviewRow
                item={item.overview}
                quote={
                  item.overview.fixedPrice != null
                    ? { price: item.overview.fixedPrice, previousClose: item.overview.fixedPrice, fetchedAt: 0 }
                    : allQuotes[item.overview.quoteKey]
                }
                onPress={openOverview}
              />
            );
          } else {
            const def = MARKETS[item.market];
            // Görünen satırların fiyatları + portföyde zaten olanlar; emtia kurla hesaplanır, fonlar elle girilir.
            const q = resolveAssetQuote(def.kind, item.stock.code, allQuotes, manualPrices);
            row = <StockRow item={item} quote={q} onPress={openStock} />;
          }
          return (
            <View
              style={[
                styles.rowWrap,
                { backgroundColor: c.card },
                last && styles.rowLast,
                index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}>
              {row}
            </View>
          );
        }}
        ListFooterComponent={
          noResults ? (
            <View style={styles.fallback}>
              <Text style={[Type.body, { color: c.textSecondary }]}>{L('Sonuç bulunamadı.', 'No results.')}</Text>
              {fallbackMarkets.map((m) => (
                <Pressable key={m} onPress={() => openStock(m, fallbackCode)} hitSlop={6} accessibilityRole="button">
                  <Text style={[Type.bodyStrong, styles.fallbackLink, { color: c.link }]}>
                    {L(
                      `${fallbackCode} kodunu ${MARKETS[m].title}'e ekle ›`,
                      `Add ${fallbackCode} to ${MARKETS[m].title} ›`,
                    )}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : undefined
        }
      />
    </View>
  );
}

/** Bölüm satırı: sade kart; açılınca altındaki satırlarla tek kart gibi birleşir. */
function SectionHeader({ section, onPress }: { section: MarketSection; onPress: () => void }) {
  const c = useColors();
  const open = section.expanded && section.data.length > 0;
  return (
    <View style={[styles.sectionWrap, { backgroundColor: c.background, paddingTop: section.showGroup ? 18 : 8 }]}>
      {section.showGroup && (
        <Text style={[Type.overline, styles.groupLabel, { color: c.textTertiary }]}>{section.group}</Text>
      )}
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${section.title}, ${section.subtitle}${section.total != null ? `, ${section.total}` : ''}`}
        accessibilityState={section.open ? undefined : { expanded: section.expanded }}
        style={({ pressed }) => [
          styles.sectionCard,
          { backgroundColor: c.card },
          open && styles.sectionOpen,
          open && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
          pressed && { opacity: 0.7 },
        ]}>
        {section.icon}
        <View style={styles.sectionText}>
          <Text style={[Type.bodyStrong, { color: c.text, fontSize: 16 }]} numberOfLines={1}>
            {section.title}
          </Text>
          <Text style={[Type.subhead, { color: c.textSecondary, fontSize: 12.5 }]} numberOfLines={1}>
            {section.subtitle}
          </Text>
        </View>
        {section.total != null && (
          <Text style={[Type.caption, styles.tabular, { color: c.textTertiary }]}>
            {formatNumber(section.total, 0, 0)}
          </Text>
        )}
        <Svg
          width={14}
          height={14}
          viewBox="0 0 24 24"
          style={{ transform: [{ rotate: section.expanded && !section.open ? '90deg' : '0deg' }] }}>
          <Path
            d="M9 5 L16 12 L9 19"
            stroke={c.textTertiary}
            strokeWidth={2.6}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </Pressable>
    </View>
  );
}

/** Satırın sağındaki fiyat ve günlük değişim (renkli yazı, rozet yok). */
function PriceCell({ value, change, note }: { value?: string; change?: number; note?: string }) {
  const c = useColors();
  return (
    <View style={styles.priceCol}>
      <Text style={[Type.number, styles.price, { color: value ? c.text : c.textTertiary }]} numberOfLines={1}>
        {value ?? '—'}
      </Text>
      {note ? (
        <Text style={[Type.caption, styles.tabular, { color: c.textSecondary }]}>{note}</Text>
      ) : (
        <Text style={[Type.caption, styles.tabular, { color: change != null ? pnlColor(c, change) : c.textTertiary }]}>
          {change != null ? formatPct(change) : '—'}
        </Text>
      )}
    </View>
  );
}

/** Site bağlantısı: Grafik uygulama içinde, diğerleri uygulama içi tarayıcıda (iOS'ta Safari penceresi) açılır. */
function openLink(item: LinkItem) {
  if (item.url.startsWith(GRAFIK_URL)) openGrafik(item.url, item.code, true);
  else void WebBrowser.openBrowserAsync(item.url);
}

/** "Ne alayım?" simgesi: terazi, Grafik simgesiyle aynı yuvarlak zemin. */
function RebalanceMark({ size }: { size: number }) {
  const c = useColors();
  const icon = Math.round(size * 0.5);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: c.tintSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Svg width={icon} height={icon} viewBox="0 0 24 24">
        <Path
          d="M12 3v18M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"
          stroke={c.accent}
          strokeWidth={2}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

/** Grafik simgesi: ana sayfadaki "Portföyümü karşılaştır" düğmesiyle aynı, uygulamanın renklerinde. */
function GrafikMark({ size }: { size: number }) {
  const c = useColors();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: c.tintSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <TrendUpIcon size={Math.round(size * 0.53)} color={c.accent} />
    </View>
  );
}

const OverviewRow = memo(function OverviewRow({
  item,
  quote,
  onPress,
}: {
  item: OverviewItem;
  quote?: RawQuote;
  onPress: (item: OverviewItem) => void;
}) {
  const c = useColors();
  const value = quote
    ? item.currency
      ? formatPrice(quote.price, item.currency)
      : formatNumber(quote.price, 2, 2)
    : undefined;
  return (
    <Pressable
      onPress={() => onPress(item)}
      disabled={!item.asset}
      accessibilityRole={item.asset ? 'button' : 'text'}
      accessibilityLabel={`${item.code} ${item.name}`}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      {'flag' in item.icon ? (
        <FlagIcon code={item.icon.flag} size={34} />
      ) : (
        <PairIcon main={item.icon.pair[0]} second={item.icon.pair[1]} size={34} />
      )}
      <View style={styles.rowMain}>
        <Text style={[Type.bodyStrong, { color: c.text, fontSize: 15 }]} numberOfLines={1}>
          {item.code}
        </Text>
        <Text style={[Type.subhead, { color: c.textSecondary, fontSize: 12 }]} numberOfLines={1}>
          {item.name}
        </Text>
      </View>
      <PriceCell
        value={value}
        change={item.fixedPrice != null ? undefined : changeOf(quote)}
        note={item.fixedPrice != null ? 'sabit' : undefined}
      />
    </Pressable>
  );
});

const StockRow = memo(function StockRow({
  item,
  quote,
  onPress,
}: {
  item: StockItem;
  quote?: AssetQuote;
  onPress: (market: MarketKey, code: string) => void;
}) {
  const c = useColors();
  const { stock, market } = item;
  const def = MARKETS[market];
  const commodity = market === 'metal' ? commodityInfo(stock.code) : undefined;
  const subtitle = commodity
    ? L(
        `${commodity.currency === 'USD' ? 'Dolar' : 'TL'} bazında · ${unitLabel(commodity.unit)}`,
        `In ${commodity.currency === 'USD' ? 'USD' : 'TRY'} · per ${unitLabel(commodity.unit)}`,
      )
    : stock.name;
  return (
    <Pressable
      onPress={() => onPress(market, stock.code)}
      accessibilityRole="button"
      accessibilityLabel={`${stock.code} ${stock.name}`}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      <AssetIcon
        kind={def.kind}
        symbol={stock.code}
        label={stock.code}
        color={colorFor(market, stock.code)}
        size={34}
      />
      <View style={styles.rowMain}>
        <Text style={[Type.bodyStrong, { color: c.text, fontSize: 15 }]} numberOfLines={1}>
          {market === 'metal' || market === 'eurobond' ? displaySymbol(def.kind, stock.code) : stock.code}
        </Text>
        <Text style={[Type.subhead, { color: c.textSecondary, fontSize: 12 }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {/* Fonlarda fiyat yoksa sütun gizlenir, ad tam görünür; eurobondda günlük değişim yerine getiri. */}
      {(!def.manual || quote) && (
        <PriceCell
          value={quote ? formatAssetPrice(def.kind, quote.price, def.currencyOf(stock.code)) : undefined}
          change={def.manual ? undefined : changeOf(quote)}
          note={
            market === 'eurobond' && quote?.yieldPct != null
              ? `getiri %${formatNumber(quote.yieldPct, 2, 2)}`
              : def.manual
                ? ' '
                : undefined
          }
        />
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: Radius.md,
  },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 0, height: 44 },
  sectionWrap: { paddingHorizontal: 16 },
  groupLabel: { marginLeft: 4, marginBottom: 8 },
  sectionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: Radius.lg,
  },
  sectionOpen: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  sectionText: { flex: 1, minWidth: 0, gap: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  rowWrap: { marginHorizontal: 16 },
  rowLast: { borderBottomLeftRadius: Radius.lg, borderBottomRightRadius: Radius.lg, marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  rowMain: { flex: 1, minWidth: 0 },
  priceCol: { alignItems: 'flex-end', gap: 2 },
  price: { fontSize: 14, textAlign: 'right' },
  fallback: { paddingHorizontal: 20, paddingVertical: 16, gap: 10 },
  fallbackLink: { fontSize: 14 },
});
