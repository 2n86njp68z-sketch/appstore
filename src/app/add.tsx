import * as Haptics from 'expo-haptics';
import { createURL } from 'expo-linking';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { AssetIcon, CategoryIcon } from '@/components/asset-icon';
import { Font, pnlColor, Radius, Type, useColors } from '@/constants/theme';
import { usePortfolio } from '@/context/portfolio-context';
import {
  ASSET_KINDS,
  FX_OPTIONS,
  METAL_OPTIONS,
  assetCurrency,
  commodityInfo,
  displaySymbol,
  fixedName,
  isManualPriced,
  isTryCash,
  kindInfo,
  normalizeSymbol,
  priceFactor,
  quantityLabelFor,
  quantityUnit,
  quoteSymbolFor,
  unitLabel,
  USDTRY_SYMBOL,
} from '@/lib/assets';
import { applySplits } from '@/lib/corporate';
import {
  currencySymbol,
  formatAssetPrice,
  formatMoney,
  formatPct,
  formatQuantity,
  formatTrDate,
  parseDecimal,
  parseTrDate,
  todayIso,
  toInputString,
} from '@/lib/format';
import { MARKETS, searchStocks, stockInfo, type MarketKey, type MarketStock } from '@/lib/markets';
import { computePosition, firstOversell, resolveAssetQuote } from '@/lib/portfolio';
import { filterByPortfolio, portfolioOf, targetPortfolio } from '@/lib/portfolios';
import { confirmAsync, notify } from '@/lib/dialog';
import { fetchAnyQuotes } from '@/lib/prices';
import { bridgeTrade, bridgeUrl } from '@/lib/scriptable-bridge';
import { loadBridgeEnabled } from '@/lib/storage';
import type { AssetKind, RawQuote, Transaction, TransactionSide } from '@/lib/types';
import { L } from '@/lib/i18n';

const SYMBOL_PATTERN = /^[A-Z0-9.\-_^=]{1,20}$/;

/** Varlık türünün arama listesi (emtia ve döviz seçenekli, "diğer" serbest). */
const MARKET_OF: Partial<Record<AssetKind, MarketKey>> = Object.fromEntries(
  (Object.keys(MARKETS) as MarketKey[]).filter((k) => k !== 'metal').map((k) => [MARKETS[k].kind, k]),
);

/** "#RRGGBB" → saydamlıklı renk. */
function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return todayIso(d);
};

/** Tutarla girişte miktarı alım birimine aşağı yuvarlar (hisse ve eurobond tam sayı). */
function unitsForAmount(kind: AssetKind, amount: number, unitPrice: number): number {
  const raw = amount / (unitPrice * priceFactor(kind));
  if (!(raw > 0) || !Number.isFinite(raw)) return 0;
  if (kind === 'bist' || kind === 'eurobond') return Math.floor(raw + 1e-9);
  return Math.floor(raw * 1e6 + 1e-6) / 1e6;
}

export default function AddTransactionScreen() {
  const c = useColors();
  const params = useLocalSearchParams<{ kind?: string; symbol?: string; side?: string; edit?: string }>();
  const {
    allTransactions,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    quotes,
    manualPrices,
    actionsByKey,
    portfolios,
    activePortfolio,
    usdTryOn,
  } = usePortfolio();
  // Düzenleme: varlık sayfasında bir işleme dokunulunca açılır (kimliği "edit" parametresinde)
  const [editing] = useState(() => (params.edit ? allTransactions.find((t) => t.id === params.edit) : undefined));
  const [portfolioId, setPortfolioId] = useState(editing ? portfolioOf(editing) : targetPortfolio(activePortfolio));
  const transactions = useMemo(() => filterByPortfolio(allTransactions, portfolioId), [allTransactions, portfolioId]);

  const paramKind = editing?.kind ?? params.kind;
  const paramSymbol = editing?.symbol ?? params.symbol;
  const initialKind = ASSET_KINDS.some((k) => k.kind === paramKind) ? (paramKind as AssetKind) : 'bist';
  const lockedAsset = Boolean(paramKind && paramSymbol);

  const [kind, setKind] = useState<AssetKind>(initialKind);
  const [symbolInput, setSymbolInput] = useState(paramSymbol ?? '');
  const [picked, setPicked] = useState(lockedAsset);
  const [fxSymbol, setFxSymbol] = useState(initialKind === 'fx' && paramSymbol ? paramSymbol : 'USD');
  const [metalSymbol, setMetalSymbol] = useState(initialKind === 'metal' && paramSymbol ? paramSymbol : 'GRAM_ALTIN');
  const [side, setSide] = useState<TransactionSide>(editing ? editing.side : params.side === 'sell' ? 'sell' : 'buy');
  const [byAmount, setByAmount] = useState(false);
  const [quantity, setQuantity] = useState(editing ? toInputString(editing.quantity) : '');
  const [amount, setAmount] = useState('');
  const [price, setPrice] = useState(editing ? toInputString(editing.price) : '');
  const [date, setDate] = useState(formatTrDate(editing?.date ?? todayIso()));
  const [error, setError] = useState<string>();
  const [fetchingPrice, setFetchingPrice] = useState(false);
  const [fresh, setFresh] = useState<Record<string, RawQuote>>({});

  const info = kindInfo(kind);
  const accent = info.color;
  const symbol = kind === 'fx' ? fxSymbol : kind === 'metal' ? metalSymbol : normalizeSymbol(kind, symbolInput);
  const currency = assetCurrency(kind, symbol);
  const factor = priceFactor(kind);
  const manual = isManualPriced(kind);
  const tryCash = isTryCash(kind, symbol);
  const listed = stockInfo(kind, symbol);
  const commodity = kind === 'metal' ? commodityInfo(symbol) : undefined;
  const market = MARKET_OF[kind];
  const hasAsset = kind === 'fx' || kind === 'metal' || (symbol !== '' && (picked || kind === 'other'));
  const live = symbol ? resolveAssetQuote(kind, symbol, { ...quotes, ...fresh }, manualPrices) : undefined;
  const liveChange =
    live?.previousClose != null && live.previousClose > 0
      ? ((live.price - live.previousClose) / live.previousClose) * 100
      : undefined;

  // Seçili portföydeki pozisyon (bedelsizler uygulanmış; düzenlenen işlem hariç)
  const actions = actionsByKey[`${kind}:${symbol}`] ?? [];
  const assetTxs = applySplits(
    transactions.filter((t) => t.kind === kind && t.symbol === symbol && t.id !== editing?.id),
    actions,
  );
  const position = computePosition(assetTxs);
  const held = position.quantity;

  const unitPrice = tryCash ? 1 : parseDecimal(price);
  const qty = byAmount && !tryCash ? unitsForAmount(kind, parseDecimal(amount), unitPrice) : parseDecimal(quantity);
  const total = qty > 0 && unitPrice > 0 ? qty * unitPrice * factor : undefined;

  // İşlem sonrası pozisyon ve satışta gerçekleşen kâr/zarar
  let after: (ReturnType<typeof computePosition> & { realized: number }) | undefined;
  if (qty > 0 && unitPrice > 0) {
    const next: Transaction = {
      id: 'yeni',
      kind,
      symbol,
      side,
      quantity: qty,
      price: unitPrice,
      date: '9999-12-31',
      createdAt: Number.MAX_SAFE_INTEGER,
    };
    const p = computePosition([...assetTxs, next]);
    after = { ...p, realized: p.realizedPnl - position.realizedPnl };
  }

  const suggestions = useMemo<MarketStock[]>(() => {
    if (lockedAsset || picked || !market || !symbolInput.trim()) return [];
    return searchStocks(symbolInput, MARKETS[market].stocks).slice(0, 6);
  }, [lockedAsset, picked, market, symbolInput]);

  async function fillCurrentPrice(k: AssetKind = kind, s: string = symbol) {
    setError(undefined);
    if (!s) {
      setError(L('Önce varlığı seç.', 'Pick an asset first.'));
      return;
    }
    const key = quoteSymbolFor(k, s);
    if (!key) return;
    const cur = assetCurrency(k, s);
    const needed = k === 'metal' && cur === 'TRY' ? [key, USDTRY_SYMBOL] : [key];
    setFetchingPrice(true);
    try {
      const got = await fetchAnyQuotes(needed);
      setFresh((prev) => ({ ...prev, ...got }));
      const q = resolveAssetQuote(k, s, { ...quotes, ...got }, {});
      if (q && needed.every((x) => got[x])) setPrice(toInputString(q.price));
      else
        setError(
          L(
            `"${displaySymbol(k, s)}" için fiyat bulunamadı. Kodu kontrol et.`,
            `No price found for "${displaySymbol(k, s)}". Check the code.`,
          ),
        );
    } finally {
      setFetchingPrice(false);
    }
  }

  // Menüden bir varlık seçilerek gelindiyse güncel fiyatı kendiliğinden doldur.
  useEffect(() => {
    if (!lockedAsset || editing || isManualPriced(kind) || isTryCash(kind, symbol)) return;
    const t = setTimeout(() => fillCurrentPrice(), 0);
    return () => clearTimeout(t);
    // Yalnız ilk açılışta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function chooseKind(k: AssetKind) {
    if (k === kind) return;
    setKind(k);
    setSymbolInput('');
    setPicked(false);
    setPrice('');
    setByAmount(false);
    setError(undefined);
    if (k === 'fx' && fxSymbol !== 'TRY') void fillCurrentPrice(k, fxSymbol);
    if (k === 'metal') void fillCurrentPrice(k, metalSymbol);
  }

  function pickStock(s: MarketStock) {
    setSymbolInput(s.code);
    setPicked(true);
    setError(undefined);
    if (!isManualPriced(kind)) void fillCurrentPrice(kind, normalizeSymbol(kind, s.code));
  }

  function pickOption(s: string) {
    if (kind === 'fx') setFxSymbol(s);
    else setMetalSymbol(s);
    setPrice('');
    if (!isTryCash(kind, s)) void fillCurrentPrice(kind, s);
  }

  function setShare(f: number) {
    if (!(held > 0)) return;
    setByAmount(false);
    const v = kind === 'bist' || kind === 'eurobond' ? Math.floor(held * f + 1e-9) : held * f;
    setQuantity(toInputString(Number(v.toFixed(6))));
  }

  function toggleAmountMode() {
    if (byAmount) {
      if (qty > 0) setQuantity(toInputString(qty));
    } else if (total != null) {
      setAmount(toInputString(Number(total.toFixed(2))));
    }
    setByAmount(!byAmount);
  }

  function save() {
    setError(undefined);
    if (!symbol) return setError(L('Önce varlığı seç.', 'Pick an asset first.'));
    if (kind === 'eurobond' && !/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(symbol)) {
      return setError(
        L(
          'Eurobond için 12 haneli ISIN kodunu gir (ör. US900123DF45).',
          'Enter the 12-character ISIN for the Eurobond (e.g. US900123DF45).',
        ),
      );
    }
    if ((kind === 'fund' || kind === 'bes') && !/^[A-Z0-9]{3}$/.test(symbol)) {
      return setError(L('Fon kodu 3 karakter olmalı (ör. AFT).', 'Fund codes have 3 characters (e.g. AFT).'));
    }
    if (kind !== 'other' && !SYMBOL_PATTERN.test(symbol))
      return setError(L('Kod yalnızca harf ve rakam içermeli.', 'Use only letters and digits in the code.'));
    if (!(unitPrice > 0))
      return setError(L('Birim fiyat sıfırdan büyük olmalı.', 'Unit price must be greater than zero.'));
    if (!(qty > 0)) {
      return setError(
        byAmount
          ? L('Bu tutar bir birim almaya yetmiyor.', 'This amount does not buy a single unit.')
          : L(
              `${quantityLabelFor(kind, symbol)} sıfırdan büyük olmalı.`,
              `${quantityLabelFor(kind, symbol)} must be greater than zero.`,
            ),
      );
    }
    const iso = parseTrDate(date);
    if (!iso) return setError(L('Tarihi GG.AA.YYYY biçiminde yaz.', 'Enter the date as MM/DD/YYYY.'));
    if (iso > todayIso()) return setError(L('Tarih ileri bir gün olamaz.', 'The date cannot be in the future.'));
    // Satışlar hiçbir tarihte eldekini aşmamalı (geriye tarihli ya da düzenlenen işlemler dahil)
    const candidate: Transaction = {
      id: editing?.id ?? 'yeni',
      kind,
      symbol,
      side,
      quantity: qty,
      price: unitPrice,
      date: iso,
      // Yeni işlem aynı gündekilerin en sonuna eklenir
      createdAt: editing?.createdAt ?? Number.MAX_SAFE_INTEGER,
    };
    const bad = firstOversell(applySplits([...assetTxs, candidate], actions));
    if (bad) {
      if (bad === candidate || bad.id === candidate.id) {
        const before = computePosition(
          applySplits(
            assetTxs.filter((t) => t.date < iso || (t.date === iso && t.createdAt < candidate.createdAt)),
            actions,
          ),
        ).quantity;
        return setError(
          before > 0
            ? L(
                `${formatTrDate(iso)} tarihinde en fazla ${formatQuantity(before)} satabilirsin.`,
                `You can sell at most ${formatQuantity(before)} on ${formatTrDate(iso)}.`,
              )
            : L('O tarihte elinde bu varlıktan yok.', 'You did not hold this asset on that date.'),
        );
      }
      return setError(
        L(
          `Bu işlemle ${formatTrDate(bad.date)} tarihli satış eldeki miktarı aşıyor.`,
          `With this change, the sale on ${formatTrDate(bad.date)} exceeds your holding.`,
        ),
      );
    }
    // Portföy değiştirilen alış, eski portföydeki sonraki satışları açıkta bırakmamalı
    if (editing && portfolioOf(editing) !== portfolioId) {
      const rest = allTransactions.filter(
        (t) => portfolioOf(t) === portfolioOf(editing) && t.kind === kind && t.symbol === symbol && t.id !== editing.id,
      );
      const left = firstOversell(applySplits(rest, actions));
      if (left)
        return setError(
          L(
            `Taşınırsa eski portföydeki ${formatTrDate(left.date)} tarihli satış açıkta kalır.`,
            `Moving it would leave the sale on ${formatTrDate(left.date)} uncovered in the old portfolio.`,
          ),
        );
    }
    if (editing) {
      updateTransaction(editing.id, { side, quantity: qty, price: unitPrice, date: iso, portfolioId });
      router.back();
      return;
    }
    addTransaction({ kind, symbol, side, quantity: qty, price: unitPrice, date: iso, portfolioId });
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    router.back();
    // Ne Alayım / USD Getiri köprüsü açıksa işlem Scriptable'a da işlenir
    if (Platform.OS !== 'web') {
      const trade = bridgeTrade(candidate, usdTryOn(iso));
      if (trade) {
        loadBridgeEnabled()
          .then((on) =>
            on ? Linking.openURL(bridgeUrl(trade, createURL('/'), createURL('scriptable-sync'))) : undefined,
          )
          .catch(() =>
            notify(
              L('Scriptable açılamadı', 'Could not open Scriptable'),
              L(
                'Scriptable yüklü mü ve "GENIUS Kaydet" scripti var mı?',
                'Is Scriptable installed with the "GENIUS Kaydet" script?',
              ),
            ),
          );
      }
    }
  }

  async function remove() {
    if (!editing) return;
    const ok = await confirmAsync(
      L('İşlemi sil', 'Delete transaction'),
      L(
        `${formatTrDate(editing.date)} tarihli ${editing.side === 'buy' ? 'alış' : 'satış'} silinsin mi?`,
        `Delete the ${editing.side === 'buy' ? 'buy' : 'sale'} on ${formatTrDate(editing.date)}?`,
      ),
      L('Sil', 'Delete'),
      true,
    );
    if (!ok) return;
    deleteTransaction(editing.id);
    router.back();
  }

  const unit = quantityUnit(kind, symbol);
  const buy = side === 'buy';
  const sideColor = buy ? c.buy : c.sell;
  const isoDate = parseTrDate(date);
  const name = commodity
    ? L(
        `${commodity.currency === 'USD' ? 'Dolar' : 'TL'} bazında · ${unitLabel(commodity.unit)} fiyatı`,
        `In ${commodity.currency === 'USD' ? 'USD' : 'TRY'} · price per ${unitLabel(commodity.unit)}`,
      )
    : kind === 'fx'
      ? (fixedName(kind, symbol) ?? symbol)
      : (listed?.name ?? (kind === 'other' ? L('Elle fiyatlanan varlık', 'Manually priced asset') : info.label));

  return (
    <>
      {editing && <Stack.Screen options={{ title: L('İşlemi düzenle', 'Edit transaction') }} />}
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets>
        {/* Varlık türü */}
        {!lockedAsset && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.kindRow}
            style={styles.kindScroll}
            keyboardShouldPersistTaps="handled">
            {ASSET_KINDS.map((k) => {
              const sel = k.kind === kind;
              return (
                <Pressable
                  key={k.kind}
                  onPress={() => chooseKind(k.kind)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: sel }}
                  style={({ pressed }) => [
                    styles.kindPill,
                    {
                      backgroundColor: sel ? alpha(k.color, 0.18) : c.card,
                      borderColor: sel ? k.color : c.border,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}>
                  <CategoryIcon kind={k.kind} size={22} />
                  <Text style={[Type.bodyStrong, { color: sel ? c.text : c.textSecondary, fontSize: 14 }]}>
                    {k.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {/* Varlık seçimi: arama / seçenekler */}
        {!lockedAsset && (kind === 'fx' || kind === 'metal') && (
          <View style={styles.optionGrid}>
            {(kind === 'fx' ? FX_OPTIONS : METAL_OPTIONS).map((o) => {
              const sel = symbol === o.symbol;
              return (
                <Pressable
                  key={o.symbol}
                  onPress={() => pickOption(o.symbol)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: sel }}
                  style={({ pressed }) => [
                    styles.option,
                    {
                      backgroundColor: sel ? alpha(accent, 0.16) : c.card,
                      borderColor: sel ? accent : c.border,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}>
                  <AssetIcon kind={kind} symbol={o.symbol} label={o.symbol} color={accent} size={26} />
                  <Text style={[Type.bodyStrong, { color: c.text, fontSize: 13.5, flex: 1 }]} numberOfLines={1}>
                    {o.name.replace(/\s*\(.*\)$/, '')}
                  </Text>
                  <Text style={[Type.caption, { color: c.textTertiary, fontFamily: Font.semibold }]}>
                    {currencySymbol(assetCurrency(kind, o.symbol))}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {!lockedAsset && kind !== 'fx' && kind !== 'metal' && (!picked || kind === 'other') && (
          <View>
            <View style={[styles.search, { backgroundColor: c.card, borderColor: symbolInput ? accent : c.border }]}>
              {kind !== 'other' && (
                <Svg width={18} height={18} viewBox="0 0 24 24">
                  <Path
                    d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3"
                    stroke={c.textTertiary}
                    strokeWidth={2.2}
                    fill="none"
                    strokeLinecap="round"
                  />
                </Svg>
              )}
              <TextInput
                value={symbolInput}
                onChangeText={(t) => {
                  setSymbolInput(t);
                  setPicked(false);
                }}
                placeholder={
                  kind === 'other'
                    ? L('Varlık adı (ör. Mevduat)', 'Asset name (e.g. Deposit)')
                    : kind === 'fund' || kind === 'bes'
                      ? L('Fon kodu ya da adı', 'Fund code or name')
                      : kind === 'eurobond'
                        ? L('ISIN ya da vade (ör. 2030)', 'ISIN or maturity (e.g. 2030)')
                        : L(`Kod ya da ad (ör. ${info.placeholder})`, `Code or name (e.g. ${info.placeholder})`)
                }
                placeholderTextColor={c.textTertiary}
                autoCapitalize={kind === 'other' ? 'sentences' : 'characters'}
                autoCorrect={false}
                accessibilityLabel={L('Varlık ara', 'Search assets')}
                style={[styles.searchInput, { color: c.text }]}
              />
            </View>
            {suggestions.length > 0 && (
              <View style={[styles.suggest, { backgroundColor: c.card, borderColor: c.border }]}>
                {suggestions.map((s, i) => (
                  <Pressable
                    key={s.code}
                    onPress={() => pickStock(s)}
                    accessibilityRole="button"
                    accessibilityLabel={`${s.code} ${s.name}`}
                    style={({ pressed }) => [
                      styles.suggestRow,
                      i < suggestions.length - 1 && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: c.border,
                      },
                      pressed && { backgroundColor: c.chip },
                    ]}>
                    <AssetIcon kind={kind} symbol={s.code} label={s.code} color={accent} size={34} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[Type.bodyStrong, { color: c.text, fontSize: 15 }]} numberOfLines={1}>
                        {displaySymbol(kind, s.code)}
                      </Text>
                      <Text style={[Type.subhead, { color: c.textSecondary, fontSize: 12 }]} numberOfLines={1}>
                        {s.name}
                      </Text>
                    </View>
                    <Svg width={14} height={14} viewBox="0 0 24 24">
                      <Path
                        d="M9 5l7 7-7 7"
                        stroke={c.textTertiary}
                        strokeWidth={2.6}
                        fill="none"
                        strokeLinecap="round"
                      />
                    </Svg>
                  </Pressable>
                ))}
              </View>
            )}
            {kind !== 'other' && symbolInput.trim().length >= 2 && suggestions.length === 0 && !picked && (
              <Pressable onPress={() => pickStock({ code: symbol, name: symbol })} style={styles.useTyped}>
                <Text style={[Type.subhead, { color: c.link, fontSize: 13 }]}>
                  {L(`Listede yok: "${symbol}" kodunu yine de kullan`, `Not listed: use "${symbol}" anyway`)}
                </Text>
              </Pressable>
            )}
          </View>
        )}

        {/* Varlık kartı */}
        {hasAsset && kind !== 'other' && (
          <View style={[styles.hero, { backgroundColor: c.card }]}>
            <AssetIcon kind={kind} symbol={symbol} label={symbol} color={accent} size={36} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[Type.bodyStrong, { color: c.text, fontSize: 16 }]} numberOfLines={1}>
                {displaySymbol(kind, symbol)}
              </Text>
              <Text style={[Type.subhead, { color: c.textSecondary, fontSize: 12 }]} numberOfLines={1}>
                {held > 0
                  ? `Elinde ${formatQuantity(held)} ${unit}${tryCash ? '' : ` · ort. ${formatAssetPrice(kind, position.avgCost, currency)}`}`
                  : name}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              {fetchingPrice && !live ? (
                <ActivityIndicator size="small" />
              ) : (
                <Text style={[styles.heroPrice, { color: c.text }]}>
                  {live ? formatAssetPrice(kind, live.price, currency) : '—'}
                </Text>
              )}
              {liveChange != null && !tryCash && (
                <Text style={[Type.caption, styles.tabular, { color: pnlColor(c, liveChange) }]}>
                  {formatPct(liveChange)}
                </Text>
              )}
            </View>
            {!lockedAsset && kind !== 'fx' && kind !== 'metal' && (
              <Pressable
                onPress={() => {
                  setPicked(false);
                  setPrice('');
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={L('Varlığı değiştir', 'Change asset')}>
                <Text style={[Type.caption, { color: c.link, fontFamily: Font.semibold }]}>
                  {L('Değiştir', 'Change')}
                </Text>
              </Pressable>
            )}
          </View>
        )}

        {hasAsset && (
          <>
            {/* Alış / satış */}
            <View style={[styles.sideToggle, { backgroundColor: c.card }]}>
              {(['buy', 'sell'] as const).map((s) => {
                const sel = side === s;
                const col = s === 'buy' ? c.buy : c.sell;
                return (
                  <Pressable
                    key={s}
                    onPress={() => setSide(s)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: sel }}
                    style={[styles.sideBtn, sel && { backgroundColor: col }]}>
                    <Svg width={16} height={16} viewBox="0 0 24 24">
                      <Path
                        d={s === 'buy' ? 'M12 5v14M6 13l6 6 6-6' : 'M12 19V5M6 11l6-6 6 6'}
                        stroke={sel ? '#FFFFFF' : c.textSecondary}
                        strokeWidth={2.6}
                        fill="none"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                    <Text style={[Type.headline, { color: sel ? '#FFFFFF' : c.textSecondary, fontSize: 16 }]}>
                      {s === 'buy' ? L('Alış', 'Buy') : L('Satış', 'Sell')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Miktar */}
            <View style={[styles.card, { backgroundColor: c.card }]}>
              <View style={styles.cardHead}>
                <Text style={[styles.label, { color: c.textSecondary }]}>
                  {tryCash
                    ? quantityLabelFor(kind, symbol)
                    : buy
                      ? L('Ne kadar alıyorsun?', 'How much are you buying?')
                      : L('Ne kadar satıyorsun?', 'How much are you selling?')}
                </Text>
                {!tryCash && unitPrice > 0 && (
                  <View style={[styles.modeSwitch, { backgroundColor: c.chip }]}>
                    {[false, true].map((m) => (
                      <Pressable
                        key={String(m)}
                        onPress={() => m !== byAmount && toggleAmountMode()}
                        accessibilityRole="button"
                        accessibilityState={{ selected: byAmount === m }}
                        style={[styles.modeBtn, byAmount === m && { backgroundColor: c.background }]}>
                        <Text
                          style={[
                            Type.caption,
                            { color: byAmount === m ? c.text : c.textSecondary, fontFamily: Font.semibold },
                          ]}>
                          {m ? L('Tutar', 'Amount') : quantityLabelFor(kind, symbol)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
              <View style={styles.bigRow}>
                {byAmount && (
                  <Text style={[styles.bigUnit, { color: c.textTertiary }]}>{currencySymbol(currency)}</Text>
                )}
                <TextInput
                  value={byAmount ? amount : quantity}
                  onChangeText={byAmount ? setAmount : setQuantity}
                  placeholder="0"
                  placeholderTextColor={c.textTertiary}
                  keyboardType="decimal-pad"
                  accessibilityLabel={byAmount ? L('Tutar', 'Amount') : quantityLabelFor(kind, symbol)}
                  style={[styles.bigInput, { color: c.text }]}
                />
                {!byAmount && <Text style={[styles.bigUnit, { color: c.textTertiary }]}>{unit}</Text>}
              </View>
              {byAmount && qty > 0 && (
                <Text style={[Type.subhead, { color: c.textSecondary }]}>
                  ≈ {formatQuantity(qty)} {unit}
                  {total != null && ` · ${formatMoney(total, currency)}`}
                </Text>
              )}
              {side === 'sell' && held > 0 && (
                <View style={styles.quickRow}>
                  {[
                    { f: 0.25, l: L('%25', '25%') },
                    { f: 0.5, l: L('%50', '50%') },
                    { f: 1, l: L('Tümü', 'All') },
                  ].map((q) => (
                    <Pressable
                      key={q.l}
                      onPress={() => setShare(q.f)}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.quick, { backgroundColor: c.chip, opacity: pressed ? 0.7 : 1 }]}>
                      <Text style={[Type.caption, { color: c.text, fontFamily: Font.semibold }]}>{q.l}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {side === 'sell' && held <= 0 && (
                <Text style={[Type.subhead, { color: c.textTertiary, fontSize: 12.5 }]}>
                  {L('Bu portföyde bu varlıktan yok.', 'You do not hold this asset in this portfolio.')}
                </Text>
              )}
            </View>

            {/* Fiyat */}
            {!tryCash && (
              <View style={[styles.card, { backgroundColor: c.card }]}>
                <View style={styles.cardHead}>
                  <Text style={[styles.label, { color: c.textSecondary }]}>
                    {kind === 'eurobond'
                      ? L(
                          `Fiyat (100 nominal, ${currencySymbol(currency)})`,
                          `Price (per 100 nominal, ${currencySymbol(currency)})`,
                        )
                      : L(
                          `${buy ? 'Alış' : 'Satış'} fiyatı (${currencySymbol(currency)})`,
                          `${buy ? 'Buy' : 'Sell'} price (${currencySymbol(currency)})`,
                        )}
                  </Text>
                  {!manual && (
                    <Pressable
                      onPress={() => fillCurrentPrice()}
                      disabled={fetchingPrice}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={L('Güncel fiyatı kullan', 'Use current price')}
                      style={[styles.livePill, { backgroundColor: alpha(accent, 0.16) }]}>
                      {fetchingPrice ? (
                        <ActivityIndicator size="small" />
                      ) : (
                        <Text style={[Type.caption, { color: c.text, fontFamily: Font.semibold }]}>
                          {live
                            ? `${L('Güncel', 'Now')} ${formatAssetPrice(kind, live.price, currency)}`
                            : L('Güncel fiyat', 'Current price')}{' '}
                          ↻
                        </Text>
                      )}
                    </Pressable>
                  )}
                </View>
                <View style={styles.bigRow}>
                  <Text style={[styles.midUnit, { color: c.textTertiary }]}>{currencySymbol(currency)}</Text>
                  <TextInput
                    value={price}
                    onChangeText={setPrice}
                    placeholder={L('0,00', '0.00')}
                    placeholderTextColor={c.textTertiary}
                    keyboardType="decimal-pad"
                    accessibilityLabel={L('Birim fiyat', 'Unit price')}
                    style={[styles.midInput, { color: c.text }]}
                  />
                </View>
                {(kind === 'fund' || kind === 'bes') && (
                  <Text style={[Type.subhead, { color: c.textTertiary, fontSize: 12.5 }]}>
                    {L(
                      "Fon fiyatları TEFAS'tan her gün gelir. İşlem gününün fon fiyatını gir.",
                      'Fund prices come from TEFAS daily. Enter the fund price of the trade date.',
                    )}
                  </Text>
                )}
              </View>
            )}

            {/* Tarih ve portföy */}
            <View style={[styles.card, { backgroundColor: c.card }]}>
              <Text style={[styles.label, { color: c.textSecondary }]}>{L('Tarih', 'Date')}</Text>
              <View style={styles.dateRow}>
                {[
                  { l: L('Bugün', 'Today'), d: daysAgo(0) },
                  { l: L('Dün', 'Yesterday'), d: daysAgo(1) },
                ].map((q) => {
                  const sel = isoDate === q.d;
                  return (
                    <Pressable
                      key={q.l}
                      onPress={() => setDate(formatTrDate(q.d))}
                      accessibilityRole="button"
                      accessibilityState={{ selected: sel }}
                      style={[styles.dateChip, { backgroundColor: sel ? alpha(sideColor, 0.18) : c.chip }]}>
                      <Text
                        style={[Type.caption, { color: sel ? c.text : c.textSecondary, fontFamily: Font.semibold }]}>
                        {q.l}
                      </Text>
                    </Pressable>
                  );
                })}
                <TextInput
                  value={date}
                  onChangeText={setDate}
                  placeholder={L('GG.AA.YYYY', 'MM/DD/YYYY')}
                  placeholderTextColor={c.textTertiary}
                  keyboardType="numbers-and-punctuation"
                  accessibilityLabel={L('Tarih (GG.AA.YYYY)', 'Date (MM/DD/YYYY)')}
                  style={[styles.dateInput, { color: c.text, borderColor: c.border, backgroundColor: c.background }]}
                />
              </View>
              {portfolios.length > 1 && (
                <>
                  <Text style={[styles.label, { color: c.textSecondary, marginTop: 14 }]}>
                    {L('Portföy', 'Portfolio')}
                  </Text>
                  <View style={styles.dateRow}>
                    {portfolios.map((p) => {
                      const sel = portfolioId === p.id;
                      return (
                        <Pressable
                          key={p.id}
                          onPress={() => setPortfolioId(p.id)}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: sel }}
                          style={[styles.dateChip, { backgroundColor: sel ? c.tint : c.chip }]}>
                          <Text
                            style={[
                              Type.caption,
                              { color: sel ? c.tintText : c.textSecondary, fontFamily: Font.semibold },
                            ]}>
                            {p.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              )}
            </View>

            {/* Özet */}
            {total != null && after && (
              <View
                style={[
                  styles.summary,
                  { borderColor: alpha(sideColor, 0.5), backgroundColor: alpha(sideColor, 0.08) },
                ]}>
                <SummaryLine
                  label={buy ? L('Ödenecek', 'You pay') : L('Alınacak', 'You receive')}
                  value={formatMoney(total, currency)}
                  strong
                  note={
                    tryCash
                      ? undefined
                      : `${formatQuantity(qty)} ${unit} × ${formatAssetPrice(kind, unitPrice, currency)}`
                  }
                />
                {buy ? (
                  <SummaryLine
                    label={L('İşlem sonrası', 'After trade')}
                    value={`${formatQuantity(after.quantity)} ${unit}`}
                    note={
                      tryCash
                        ? undefined
                        : `${L('ort. maliyet', 'avg. cost')} ${formatAssetPrice(kind, after.avgCost, currency)}`
                    }
                  />
                ) : (
                  <>
                    {!tryCash && (
                      <SummaryLine
                        label={L('Gerçekleşen kâr/zarar', 'Realized P/L')}
                        value={formatMoney(after.realized, currency, { signed: true })}
                        valueColor={pnlColor(c, after.realized)}
                        note={
                          position.avgCost > 0
                            ? formatPct((unitPrice / position.avgCost - 1) * 100, { signed: true, decimals: 1 })
                            : undefined
                        }
                      />
                    )}
                    <SummaryLine label={L('Kalan', 'Remaining')} value={`${formatQuantity(after.quantity)} ${unit}`} />
                  </>
                )}
              </View>
            )}

            {error && <Text style={[styles.error, { color: c.negative }]}>{error}</Text>}

            <Pressable
              onPress={save}
              accessibilityRole="button"
              accessibilityLabel={
                editing
                  ? L('Değişiklikleri kaydet', 'Save changes')
                  : buy
                    ? L('Alışı kaydet', 'Save buy')
                    : L('Satışı kaydet', 'Save sale')
              }
              style={({ pressed }) => [styles.saveBtn, { backgroundColor: sideColor, opacity: pressed ? 0.85 : 1 }]}>
              <Text style={[Type.headline, styles.saveText]}>
                {editing
                  ? L('Değişiklikleri kaydet', 'Save changes')
                  : buy
                    ? L('Alışı kaydet', 'Save buy')
                    : L('Satışı kaydet', 'Save sale')}
              </Text>
              {total != null && (
                <Text style={[Type.subhead, styles.saveSub]}>
                  {formatMoney(total, currency)}
                  {isoDate && isoDate !== todayIso() ? ` · ${formatTrDate(isoDate)}` : ''}
                </Text>
              )}
            </Pressable>
            {editing && (
              <Pressable onPress={remove} accessibilityRole="button" hitSlop={8} style={styles.deleteBtn}>
                <Text style={[Type.bodyStrong, { color: c.negative }]}>{L('İşlemi sil', 'Delete transaction')}</Text>
              </Pressable>
            )}
          </>
        )}

        {!hasAsset && (
          <Text style={[Type.subhead, styles.empty, { color: c.textTertiary }]}>
            {kind === 'other'
              ? L(
                  'Mevduat, gayrimenkul gibi fiyatını elle gireceğin bir varlık için ad yaz.',
                  'Type a name for an asset you price by hand, such as a deposit or real estate.',
                )
              : L(
                  `${info.label} listesinde ara ve eklemek istediğin varlığı seç.`,
                  `Search ${info.label} and pick the asset to add.`,
                )}
          </Text>
        )}
      </ScrollView>
    </>
  );
}

function SummaryLine({
  label,
  value,
  note,
  strong,
  valueColor,
}: {
  label: string;
  value: string;
  note?: string;
  strong?: boolean;
  valueColor?: string;
}) {
  const c = useColors();
  return (
    <View style={styles.sumLine}>
      <View style={{ flex: 1 }}>
        <Text style={[Type.subhead, { color: c.textSecondary, fontSize: 13 }]}>{label}</Text>
        {note ? <Text style={[Type.caption, { color: c.textTertiary, marginTop: 1 }]}>{note}</Text> : null}
      </View>
      <Text style={[strong ? styles.sumStrong : Type.bodyStrong, styles.tabular, { color: valueColor ?? c.text }]}>
        {value}
      </Text>
    </View>
  );
}

/** Web'de tarayıcının odak çerçevesi yerine kartın kendi kenarlığı. */
// Chrome odak halkasında genişliği yok sayar; stil türlerinde "none" olmadığı için dönüştürülür.
const NO_OUTLINE = (Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) as TextStyle;

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 48 },
  tabular: { fontVariant: ['tabular-nums'] },
  kindScroll: { marginHorizontal: -16 },
  kindRow: { gap: 8, paddingHorizontal: 16, paddingVertical: 2 },
  kindPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 7,
    paddingRight: 14,
    paddingVertical: 7,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  optionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: '48.5%',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  searchInput: { flex: 1, minWidth: 0, fontFamily: Font.semibold, fontSize: 17, paddingVertical: 14, ...NO_OUTLINE },
  suggest: { marginTop: 8, borderRadius: Radius.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  suggestRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10 },
  useTyped: { paddingTop: 10, paddingHorizontal: 4 },
  hero: {
    borderRadius: Radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroPrice: { fontFamily: Font.bold, fontSize: 16, fontVariant: ['tabular-nums'] },
  sideToggle: { flexDirection: 'row', borderRadius: Radius.pill, padding: 4, gap: 4 },
  sideBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: Radius.pill,
    paddingVertical: 12,
  },
  card: { borderRadius: Radius.lg, padding: 16, gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 26 },
  label: { fontSize: 13, fontFamily: Font.semibold, letterSpacing: 0.2 },
  modeSwitch: { flexDirection: 'row', borderRadius: Radius.pill, padding: 3 },
  modeBtn: { borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 4 },
  bigRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  bigInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: Font.serif,
    fontSize: 40,
    paddingVertical: 2,
    fontVariant: ['tabular-nums'],
    ...NO_OUTLINE,
  },
  bigUnit: { fontFamily: Font.semibold, fontSize: 18 },
  midInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: Font.serif,
    fontSize: 28,
    paddingVertical: 2,
    fontVariant: ['tabular-nums'],
    ...NO_OUTLINE,
  },
  midUnit: { fontFamily: Font.semibold, fontSize: 20 },
  quickRow: { flexDirection: 'row', gap: 8 },
  quick: { borderRadius: Radius.pill, paddingHorizontal: 14, paddingVertical: 7 },
  livePill: {
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    minHeight: 26,
    justifyContent: 'center',
  },
  dateRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  dateChip: { borderRadius: Radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  dateInput: {
    flex: 1,
    minWidth: 130,
    fontFamily: Font.semibold,
    fontSize: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  summary: { borderRadius: Radius.lg, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 6 },
  sumLine: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  sumStrong: { fontFamily: Font.serifSemibold, fontSize: 21 },
  error: { fontSize: 14.5, fontFamily: Font.medium, textAlign: 'center' },
  saveBtn: { borderRadius: Radius.lg, paddingVertical: 15, alignItems: 'center', gap: 2 },
  saveText: { color: '#FFFFFF', fontSize: 17 },
  saveSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12.5 },
  deleteBtn: { alignSelf: 'center', paddingVertical: 6 },
  empty: { textAlign: 'center', marginTop: 24, paddingHorizontal: 24, lineHeight: 20 },
});
