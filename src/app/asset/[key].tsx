import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AssetIcon } from '@/components/asset-icon';
import { AssetAlerts } from '@/components/price-alerts';
import { Card, PrimaryButton, SectionTitle, StatRow } from '@/components/ui';
import { Font, pnlColor, useColors } from '@/constants/theme';
import { usePortfolio } from '@/context/portfolio-context';
import {
  allowsManualPrice,
  displaySymbol,
  isManualPriced,
  isTryCash,
  kindInfo,
  priceFactor,
  quantityUnit,
} from '@/lib/assets';
import {
  currencySymbol,
  formatMoney,
  formatPct,
  formatAssetPrice,
  formatNumber,
  formatQuantity,
  formatTrDate,
  parseDecimal,
  priceDecimals,
  toInputString,
  trUpper,
} from '@/lib/format';
import { DISPLAY_CURRENCIES } from '@/lib/portfolio';
import type { AssetKind, Currency, DisplayCurrency, Holding, Transaction } from '@/lib/types';
import { confirmAsync } from '@/lib/dialog';
import { ALL_PORTFOLIOS, portfolioOf } from '@/lib/portfolios';
import { formatPeriod } from '@/lib/xirr';

function confirm(title: string, message: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Vazgeç', style: 'cancel' },
    { text: 'Sil', style: 'destructive', onPress: onConfirm },
  ]);
}

export default function AssetScreen() {
  const c = useColors();
  const { key } = useLocalSearchParams<{ key: string }>();
  const { holdings, deleteTransaction, setManualPrice, portfolios, activePortfolio } = usePortfolio();
  // "Tümü" görünümünde işlemin hangi portföyde olduğu yazar
  const portfolioName = (t: Transaction) =>
    activePortfolio === ALL_PORTFOLIOS && portfolios.length > 1
      ? portfolios.find((p) => p.id === portfolioOf(t))?.name
      : undefined;
  const h = holdings.find((x) => x.key === key);
  const [editingPrice, setEditingPrice] = useState(false);
  const [priceInput, setPriceInput] = useState('');

  if (!h) {
    return (
      <View style={[styles.missing, { backgroundColor: c.background }]}>
        <Stack.Screen options={{ title: '' }} />
        <Text style={[styles.missingText, { color: c.textSecondary }]}>Bu varlık için işlem kalmadı.</Text>
        <PrimaryButton label="Portföye dön" onPress={() => router.back()} />
      </View>
    );
  }

  const info = kindInfo(h.kind);
  const title = displaySymbol(h.kind, h.symbol);

  function savePrice() {
    const p = parseDecimal(priceInput);
    if (!(p > 0) || !h) return;
    setManualPrice(h.kind, h.symbol, p);
    setEditingPrice(false);
  }

  function addMore(side: 'buy' | 'sell') {
    if (!h) return;
    router.push({ pathname: '/add', params: { kind: h.kind, symbol: h.symbol, side } });
  }

  return (
    <>
      <Stack.Screen options={{ title }} />
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <Card>
          <View style={styles.headRow}>
            <AssetIcon kind={h.kind} symbol={h.symbol} label={title} color={info.color} size={36} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.kind, { color: c.textSecondary }]}>{trUpper(info.label)}</Text>
              <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
                {h.name !== h.symbol && h.name !== title ? h.name : title}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[styles.price, { color: c.text }]}>
                {h.priceMissing ? 'Fiyat yok' : formatAssetPrice(h.kind, h.price, h.currency)}
              </Text>
              {h.dayChangePct != null && (
                <Text style={[styles.change, { color: pnlColor(c, h.dayChangePct) }]}>
                  {formatPct(h.dayChangePct)} bugün
                </Text>
              )}
            </View>
          </View>

          {/* Diğer varlıklarda her zaman; fonlarda yalnız TEFAS fiyatı gelmezse */}
          {(isManualPriced(h.kind) || (allowsManualPrice(h.kind) && (h.priceMissing || h.priceManual))) &&
            (editingPrice ? (
              <View style={styles.priceEdit}>
                <TextInput
                  value={priceInput}
                  onChangeText={setPriceInput}
                  keyboardType="decimal-pad"
                  autoFocus
                  placeholder={`Güncel fiyat (${currencySymbol(h.currency)})`}
                  placeholderTextColor={c.textTertiary}
                  style={[styles.input, { color: c.text, backgroundColor: c.background }]}
                  onSubmitEditing={savePrice}
                />
                <Pressable onPress={savePrice} style={[styles.smallButton, { backgroundColor: c.tint }]}>
                  <Text style={[styles.smallButtonText, { color: c.tintText }]}>Kaydet</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                onPress={() => {
                  setPriceInput(h.priceMissing ? '' : toInputString(h.price));
                  setEditingPrice(true);
                }}
                hitSlop={8}>
                <Text style={[styles.link, { color: c.link }]}>Fiyatı elle güncelle</Text>
              </Pressable>
            ))}
        </Card>

        <SectionTitle>Pozisyon</SectionTitle>
        <Card style={{ paddingVertical: 8 }}>
          <StatRow label={`Eldeki ${quantityUnit(h.kind, h.symbol)}`} value={formatQuantity(h.quantity)} />
          {h.quantity > 0 && (
            <>
              <StatRow
                label="Ortalama maliyet"
                value={
                  h.kind === 'eurobond'
                    ? formatAssetPrice(h.kind, h.avgCost, h.currency)
                    : formatMoney(h.avgCost, h.currency, { decimals: priceDecimals(h.avgCost) })
                }
              />
              <StatRow label="Toplam maliyet" value={formatMoney(h.costBasis, h.currency)} />
              <StatRow label="Güncel değer" value={formatMoney(h.marketValue, h.currency)} />
              <StatRow
                label="Kâr / Zarar"
                value={`${formatMoney(h.unrealizedPnl, h.currency, { signed: true })} (${formatPct(h.unrealizedPct)})`}
                valueColor={pnlColor(c, h.unrealizedPnl)}
              />
            </>
          )}
          {Math.abs(h.realizedPnl) > 0.005 && (
            <StatRow
              label="Gerçekleşen K/Z"
              value={formatMoney(h.realizedPnl, h.currency, { signed: true })}
              valueColor={pnlColor(c, h.realizedPnl)}
            />
          )}
          {h.dividends > 0 && (
            <StatRow
              label="Alınan temettü (net)"
              value={formatMoney(h.dividends, h.currency, { signed: true })}
              valueColor={c.positive}
            />
          )}
        </Card>

        {h.quantity > 0 && <CurrencyBreakdown holding={h} />}

        {!isTryCash(h.kind, h.symbol) && (
          <AssetAlerts kind={h.kind} symbol={h.symbol} price={h.priceMissing ? undefined : h.price} />
        )}

        <CorporateEvents holding={h} />

        <View style={styles.actions}>
          <View style={{ flex: 1 }}>
            <PrimaryButton label="Alış ekle" color={c.buy} onPress={() => addMore('buy')} />
          </View>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              label="Satış ekle"
              color={c.sell}
              disabled={h.quantity <= 0}
              onPress={() => addMore('sell')}
            />
          </View>
        </View>

        {portfolios.length > 1 && <MoveAsset holding={h} />}

        <SectionTitle right={<Text style={[styles.hintRight, { color: c.textTertiary }]}>Düzenlemek için dokun</Text>}>
          İşlemler
        </SectionTitle>
        <Card style={styles.listCard}>
          {[...h.transactions].reverse().map((t, i, arr) => (
            <TransactionRow
              key={t.id}
              tx={t}
              onPress={() => router.push({ pathname: '/add', params: { edit: t.id } })}
              portfolio={portfolioName(t)}
              currency={h.currency}
              kind={h.kind}
              last={i === arr.length - 1}
              onDelete={() =>
                confirm('İşlemi sil', `${formatTrDate(t.date)} tarihli işlem silinsin mi?`, () =>
                  deleteTransaction(t.id),
                )
              }
            />
          ))}
        </Card>
      </ScrollView>
    </>
  );
}

const CURRENCY_NAMES: Record<DisplayCurrency, string> = {
  TRY: 'TL bazında',
  USD: 'Dolar bazında',
  EUR: 'Euro bazında',
};

/** Elde tutulurken alınan temettüler ve bedelsiz/bölünmeler, yeniden eskiye. */
function CorporateEvents({ holding: h }: { holding: Holding }) {
  const c = useColors();
  const rows = [
    ...h.dividendEvents.map((d) => ({
      date: d.date,
      title: 'Temettü',
      detail: `${formatQuantity(d.quantity)} pay × ${formatMoney(d.perShare, h.currency, { decimals: 4 })} (net)`,
      value: formatMoney(d.amount, h.currency, { signed: true }),
      color: c.positive,
    })),
    ...h.splitEvents.map((s) => ({
      date: s.date,
      title: s.split > 1 ? `Bedelsiz / bölünme %${formatNumber((s.split - 1) * 100, 0, 2)}` : 'Birleşme',
      detail: `${formatQuantity(s.before)} → ${formatQuantity(s.after)} pay`,
      value: `×${formatNumber(s.split, 0, 4)}`,
      color: c.text,
    })),
  ].sort((a, b) => (a.date < b.date ? 1 : -1));
  if (rows.length === 0) return null;
  return (
    <>
      <SectionTitle>Temettü ve bedelsiz</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        {rows.map((r, i) => (
          <View
            key={`${r.date}-${r.title}`}
            style={[
              styles.fxRow,
              i < rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
            ]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.txMain, { color: c.text }]}>{r.title}</Text>
              <Text style={[styles.txSub, { color: c.textSecondary }]}>
                {formatTrDate(r.date)} · {r.detail}
              </Text>
            </View>
            <Text style={[styles.txTotal, { color: r.color }]}>{r.value}</Text>
          </View>
        ))}
      </Card>
    </>
  );
}

/** Varlığın TL, dolar ve euro bazında değeri ve kâr/zararı (alış günlerindeki kurla). */
function CurrencyBreakdown({ holding: h }: { holding: Holding }) {
  const c = useColors();
  const rows = DISPLAY_CURRENCIES.filter((cur) => cur !== 'EUR' && h.views[cur]);
  if (rows.length === 0) return null;
  return (
    <>
      <SectionTitle>Para birimine göre</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        {rows.map((cur, i) => {
          const v = h.views[cur]!;
          return (
            <View
              key={cur}
              style={[
                styles.fxRow,
                i < rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
              ]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.fxLabel, { color: c.text }]}>{CURRENCY_NAMES[cur]}</Text>
                <Text style={[styles.fxSub, { color: c.textSecondary }]}>Değer {formatMoney(v.value, cur)}</Text>
                {v.xirr && (
                  <Text style={[styles.fxSub, { color: c.textSecondary }]}>
                    Yıllık{' '}
                    <Text style={{ color: pnlColor(c, v.xirr.rate) }}>
                      {formatPct(v.xirr.rate * 100, { signed: true, decimals: 1 })}
                    </Text>
                  </Text>
                )}
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[styles.fxPnl, { color: pnlColor(c, v.pnl) }]}>
                  {formatMoney(v.pnl, cur, { signed: true })}
                </Text>
                <Text style={[styles.fxSub, { color: pnlColor(c, v.pnl) }]}>{formatPct(v.pnlPct)}</Text>
              </View>
            </View>
          );
        })}
      </Card>
      <Text style={[styles.note, { color: c.textSecondary }]}>
        Dolar bazında kâr/zarar, her alışın kendi tarihindeki kurla hesaplanır.
        {h.views.TRY?.xirr
          ? ` Yıllık getiri (XIRR) alış, satış ve temettülerin tarihlerine göre yıllık bileşik orandır (${formatPeriod(h.views.TRY.xirr.days)}).`
          : ''}
      </Text>
    </>
  );
}

/** Varlığın bu görünümdeki bütün işlemlerini başka bir portföye taşır. */
function MoveAsset({ holding: h }: { holding: Holding }) {
  const c = useColors();
  const { portfolios, activePortfolio, moveTransactions } = usePortfolio();
  const [open, setOpen] = useState(false);
  const inPortfolios = [...new Set(h.transactions.map((t) => portfolioOf(t)))];
  const names = inPortfolios.map((id) => portfolios.find((p) => p.id === id)?.name ?? id).join(', ');
  const targets = portfolios.filter((p) => !(inPortfolios.length === 1 && inPortfolios[0] === p.id));
  const move = async (id: string, name: string) => {
    const n = h.transactions.length;
    const ok = await confirmAsync(
      'Portföye taşı',
      `${displaySymbol(h.kind, h.symbol)} varlığının ${n} işlemi "${name}" portföyüne taşınsın mı?`,
      'Taşı',
    );
    if (!ok) return;
    moveTransactions(
      h.transactions.map((t) => t.id),
      id,
    );
    setOpen(false);
    // Seçili görünümden çıktıysa ana sayfaya dön
    if (activePortfolio !== ALL_PORTFOLIOS && activePortfolio !== id) router.back();
  };
  return (
    <Card style={styles.moveCard}>
      <View style={styles.moveHead}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.fxSub, { color: c.textSecondary }]}>Portföy</Text>
          <Text style={[styles.fxLabel, { color: c.text }]} numberOfLines={1}>
            {names}
          </Text>
        </View>
        <Pressable onPress={() => setOpen(!open)} hitSlop={8} accessibilityRole="button">
          <Text style={[styles.link, { color: c.link }]}>{open ? 'Vazgeç' : 'Başka portföye taşı'}</Text>
        </Pressable>
      </View>
      {open && (
        <View style={styles.moveChips}>
          {targets.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => move(p.id, p.name)}
              accessibilityRole="button"
              accessibilityLabel={`${p.name} portföyüne taşı`}
              style={({ pressed }) => [styles.moveChip, { backgroundColor: c.chip, opacity: pressed ? 0.7 : 1 }]}>
              <Text style={[styles.moveChipText, { color: c.text }]}>{p.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </Card>
  );
}

function TransactionRow({
  tx,
  onPress,
  portfolio,
  currency,
  kind,
  last,
  onDelete,
}: {
  tx: Transaction;
  onPress: () => void;
  portfolio?: string;
  currency: Currency;
  kind: AssetKind;
  last: boolean;
  onDelete: () => void;
}) {
  const c = useColors();
  const buy = tx.side === 'buy';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${buy ? 'Alış' : 'Satış'} ${formatTrDate(tx.date)}, düzenle`}
      style={({ pressed }) => [
        styles.txRow,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
        pressed && { opacity: 0.6 },
      ]}>
      <View style={[styles.txBadge, { backgroundColor: buy ? c.positiveSoft : c.negativeSoft }]}>
        <Text style={[styles.txBadgeText, { color: buy ? c.positive : c.negative }]}>{buy ? 'AL' : 'SAT'}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.txMain, { color: c.text }]}>
          {formatQuantity(tx.quantity)} × {formatAssetPrice(kind, tx.price, currency)}
        </Text>
        <Text style={[styles.txSub, { color: c.textSecondary }]}>
          {formatTrDate(tx.date)}
          {portfolio ? ` · ${portfolio}` : ''}
        </Text>
      </View>
      <Text style={[styles.txTotal, { color: c.text }]}>
        {formatMoney(tx.quantity * tx.price * priceFactor(kind), currency)}
      </Text>
      <Pressable onPress={onDelete} hitSlop={10} accessibilityRole="button" accessibilityLabel="İşlemi sil">
        <Text style={[styles.delete, { color: c.negative }]}>Sil</Text>
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hintRight: { fontSize: 12, fontFamily: Font.medium },
  moveCard: { paddingVertical: 12, gap: 10 },
  moveHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  moveChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  moveChip: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  moveChipText: { fontSize: 14, fontFamily: Font.semibold },
  content: {
    padding: 16,
    paddingBottom: 48,
    gap: 8,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  fxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  fxLabel: {
    fontSize: 15,
    fontFamily: Font.semibold,
  },
  fxSub: {
    fontFamily: Font.medium,
    fontSize: 13,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  fxPnl: {
    fontSize: 15,
    fontFamily: Font.bold,
    fontVariant: ['tabular-nums'],
  },
  note: {
    fontFamily: Font.medium,
    fontSize: 12,
    marginTop: 6,
    paddingHorizontal: 4,
  },
  kind: {
    fontSize: 11,
    fontFamily: Font.bold,
    letterSpacing: 1.1,
  },
  name: {
    fontFamily: Font.semibold,
    fontSize: 15,
    marginTop: 2,
  },
  price: {
    fontSize: 19,
    fontFamily: Font.serifSemibold,
    fontVariant: ['tabular-nums'],
  },
  change: {
    fontSize: 12.5,
    fontFamily: Font.semibold,
    marginTop: 1,
  },
  link: {
    fontSize: 15,
    fontFamily: Font.semibold,
    marginTop: 12,
  },
  priceEdit: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  input: {
    flex: 1,
    fontFamily: Font.medium,
    fontSize: 17,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  smallButton: {
    borderRadius: 10,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  smallButtonText: {
    fontFamily: Font.bold,
    fontSize: 15,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  listCard: {
    padding: 0,
    overflow: 'hidden',
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  txBadge: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    minWidth: 38,
    alignItems: 'center',
  },
  txBadgeText: {
    fontSize: 11,
    letterSpacing: 0.4,
    fontFamily: Font.extrabold,
  },
  txMain: {
    fontSize: 15,
    fontFamily: Font.medium,
    fontVariant: ['tabular-nums'],
  },
  txSub: {
    fontFamily: Font.medium,
    fontSize: 13,
    marginTop: 2,
  },
  txTotal: {
    fontSize: 15,
    fontFamily: Font.semibold,
    fontVariant: ['tabular-nums'],
  },
  delete: {
    fontSize: 14,
    fontFamily: Font.semibold,
  },
  missing: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    gap: 16,
  },
  missingText: {
    fontFamily: Font.medium,
    fontSize: 16,
    textAlign: 'center',
  },
});
