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
import { isEn, L } from '@/lib/i18n';

const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function confirm(title: string, message: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: L('Vazgeç', 'Cancel'), style: 'cancel' },
    { text: L('Sil', 'Delete'), style: 'destructive', onPress: onConfirm },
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
        <Text style={[styles.missingText, { color: c.textSecondary }]}>
          {L('Bu varlık için işlem kalmadı.', 'No transactions left for this asset.')}
        </Text>
        <PrimaryButton label={L('Portföye dön', 'Back to portfolio')} onPress={() => router.back()} />
      </View>
    );
  }

  const info = kindInfo(h.kind);
  const title = displaySymbol(h.kind, h.symbol);
  const usd = isEn() ? h.views.USD : undefined;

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
                {h.priceMissing ? L('Fiyat yok', 'No price') : formatAssetPrice(h.kind, h.price, h.currency)}
              </Text>
              {h.dayChangePct != null && (
                <Text style={[styles.change, { color: pnlColor(c, h.dayChangePct) }]}>
                  {formatPct(h.dayChangePct)} {L('bugün', 'today')}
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
                  placeholder={`${L('Güncel fiyat', 'Current price')} (${currencySymbol(h.currency)})`}
                  placeholderTextColor={c.textTertiary}
                  style={[styles.input, { color: c.text, backgroundColor: c.background }]}
                  onSubmitEditing={savePrice}
                />
                <Pressable onPress={savePrice} style={[styles.smallButton, { backgroundColor: c.tint }]}>
                  <Text style={[styles.smallButtonText, { color: c.tintText }]}>{L('Kaydet', 'Save')}</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                onPress={() => {
                  setPriceInput(h.priceMissing ? '' : toInputString(h.price));
                  setEditingPrice(true);
                }}
                hitSlop={8}>
                <Text style={[styles.link, { color: c.link }]}>
                  {L('Fiyatı elle güncelle', 'Update price manually')}
                </Text>
              </Pressable>
            ))}
        </Card>

        <SectionTitle>{L('Pozisyon', 'Position')}</SectionTitle>
        {usd ? (
          // İngilizce sürüm: pozisyon dolar bazında (alışlar kendi günlerindeki kurla)
          <Card style={{ paddingVertical: 8 }}>
            <StatRow label={capitalize(`${quantityUnit(h.kind, h.symbol)} held`)} value={formatQuantity(h.quantity)} />
            {h.quantity > 0 && (
              <>
                <StatRow
                  label="Average cost"
                  value={formatMoney(usd.cost / h.quantity, 'USD', {
                    decimals: usd.cost / h.quantity >= 1 ? 2 : priceDecimals(usd.cost / h.quantity),
                  })}
                />
                <StatRow label="Total cost" value={formatMoney(usd.cost, 'USD')} />
                <StatRow label="Market value" value={formatMoney(usd.value, 'USD')} />
                <StatRow
                  label="Profit / Loss"
                  value={`${formatMoney(usd.value - usd.cost, 'USD', { signed: true })} (${formatPct(usd.cost > 0 ? ((usd.value - usd.cost) / usd.cost) * 100 : 0)})`}
                  valueColor={pnlColor(c, usd.value - usd.cost)}
                />
                {usd.xirr && (
                  <StatRow
                    label="Annualized (XIRR)"
                    value={formatPct(usd.xirr.rate * 100, { signed: true, decimals: 1 })}
                    valueColor={pnlColor(c, usd.xirr.rate)}
                  />
                )}
              </>
            )}
            {Math.abs(usd.realized) > 0.005 && (
              <StatRow
                label="Realized P/L"
                value={formatMoney(usd.realized, 'USD', { signed: true })}
                valueColor={pnlColor(c, usd.realized)}
              />
            )}
            {usd.dividends > 0 && (
              <StatRow
                label="Dividends received (net)"
                value={formatMoney(usd.dividends, 'USD', { signed: true })}
                valueColor={c.positive}
              />
            )}
          </Card>
        ) : (
          <Card style={{ paddingVertical: 8 }}>
            <StatRow
              label={L(`Eldeki ${quantityUnit(h.kind, h.symbol)}`, `${quantityUnit(h.kind, h.symbol)} held`)}
              value={formatQuantity(h.quantity)}
            />
            {h.quantity > 0 && (
              <>
                <StatRow
                  label={L('Ortalama maliyet', 'Average cost')}
                  value={
                    h.kind === 'eurobond'
                      ? formatAssetPrice(h.kind, h.avgCost, h.currency)
                      : formatMoney(h.avgCost, h.currency, { decimals: priceDecimals(h.avgCost) })
                  }
                />
                <StatRow label={L('Toplam maliyet', 'Total cost')} value={formatMoney(h.costBasis, h.currency)} />
                <StatRow label={L('Güncel değer', 'Market value')} value={formatMoney(h.marketValue, h.currency)} />
                <StatRow
                  label={L('Kâr / Zarar', 'Profit / Loss')}
                  value={`${formatMoney(h.unrealizedPnl, h.currency, { signed: true })} (${formatPct(h.unrealizedPct)})`}
                  valueColor={pnlColor(c, h.unrealizedPnl)}
                />
              </>
            )}
            {Math.abs(h.realizedPnl) > 0.005 && (
              <StatRow
                label={L('Gerçekleşen K/Z', 'Realized P/L')}
                value={formatMoney(h.realizedPnl, h.currency, { signed: true })}
                valueColor={pnlColor(c, h.realizedPnl)}
              />
            )}
            {h.dividends > 0 && (
              <StatRow
                label={L('Alınan temettü (net)', 'Dividends received (net)')}
                value={formatMoney(h.dividends, h.currency, { signed: true })}
                valueColor={c.positive}
              />
            )}
          </Card>
        )}
        {usd && (
          <Text style={[styles.note, { color: c.textSecondary }]}>
            Dollar figures use the exchange rate on the date of each buy, sale and dividend.
          </Text>
        )}

        {h.quantity > 0 && !usd && <CurrencyBreakdown holding={h} />}

        {!isTryCash(h.kind, h.symbol) && (
          <AssetAlerts kind={h.kind} symbol={h.symbol} price={h.priceMissing ? undefined : h.price} />
        )}

        <View style={styles.actions}>
          <View style={{ flex: 1 }}>
            <PrimaryButton label={L('Alış ekle', 'Add buy')} color={c.buy} onPress={() => addMore('buy')} />
          </View>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              label={L('Satış ekle', 'Add sale')}
              color={c.sell}
              disabled={h.quantity <= 0}
              onPress={() => addMore('sell')}
            />
          </View>
        </View>

        {portfolios.length > 1 && <MoveAsset holding={h} />}

        <SectionTitle
          right={
            <Text style={[styles.hintRight, { color: c.textTertiary }]}>
              {L('Düzenlemek için dokun', 'Tap to edit')}
            </Text>
          }>
          {L('İşlemler', 'Transactions')}
        </SectionTitle>
        <Card style={styles.listCard}>
          {historyRows(h).map((r, i, arr) =>
            r.type === 'tx' ? (
              <TransactionRow
                key={r.tx.id}
                tx={r.tx}
                onPress={() => router.push({ pathname: '/add', params: { edit: r.tx.id } })}
                portfolio={portfolioName(r.tx)}
                currency={h.currency}
                kind={h.kind}
                last={i === arr.length - 1}
                onDelete={() =>
                  confirm(
                    L('İşlemi sil', 'Delete transaction'),
                    L(
                      `${formatTrDate(r.tx.date)} tarihli işlem silinsin mi?`,
                      `Delete the transaction on ${formatTrDate(r.tx.date)}?`,
                    ),
                    () => deleteTransaction(r.tx.id),
                  )
                }
              />
            ) : (
              <EventRow key={`${r.type}-${r.date}-${i}`} row={r} currency={h.currency} last={i === arr.length - 1} />
            ),
          )}
        </Card>
        {h.dividendEvents.length > 0 && (
          <Text style={[styles.note, { color: c.textSecondary }]}>
            {L(
              'Temettüler, hisse elindeyken yattığı tarihte kendiliğinden eklenir; tutarlar vergi kesintisi sonrası nettir.',
              'Dividends are added automatically on the date they were paid while you held the shares; amounts are net of withholding tax.',
            )}
          </Text>
        )}
      </ScrollView>
    </>
  );
}

const CURRENCY_NAMES = (): Record<DisplayCurrency, string> => ({
  TRY: L('TL bazında', 'In TRY'),
  USD: L('Dolar bazında', 'In USD'),
  EUR: L('Euro bazında', 'In EUR'),
});

type HistoryRow =
  | { type: 'tx'; date: string; tx: Transaction }
  | { type: 'dividend'; date: string; perShare: number; quantity: number; amount: number }
  | { type: 'split'; date: string; split: number; before: number; after: number };

/**
 * İşlem geçmişi: alış/satışlar, elde tutulurken yatan temettüler ve
 * bedelsiz/bölünmeler, yeniden eskiye. Aynı gündeki işlemler girildiği
 * sıranın tersiyle, temettü/bedelsiz o günün işlemlerinin üstünde durur.
 */
function historyRows(h: Holding): HistoryRow[] {
  const rows: (HistoryRow & { order: number })[] = [
    ...h.transactions.map((tx, i) => ({ type: 'tx' as const, date: tx.date, tx, order: i })),
    ...h.dividendEvents.map((d) => ({ type: 'dividend' as const, ...d, order: Infinity })),
    ...h.splitEvents.map((sp) => ({ type: 'split' as const, ...sp, order: Infinity })),
  ];
  return rows.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.order - a.order));
}

/** Pay başına temettü için 2–4 ondalık: 3,66 → 3,66; 3,188 → 3,188. */
function perShareDecimals(x: number): number {
  const frac = String(Number(x.toFixed(4))).split('.')[1] ?? '';
  return Math.min(4, Math.max(2, frac.length));
}

/** Temettü ya da bedelsiz satırı; otomatik hesaplandığı için düzenlenemez/silinemez. */
function EventRow({
  row,
  currency,
  last,
}: {
  row: Exclude<HistoryRow, { type: 'tx' }>;
  currency: Currency;
  last: boolean;
}) {
  const c = useColors();
  const div = row.type === 'dividend';
  const title = div
    ? `${formatQuantity(row.quantity)} × ${formatMoney(row.perShare, currency, { decimals: perShareDecimals(row.perShare) })}`
    : row.split > 1
      ? L(
          `Bedelsiz / bölünme %${formatNumber((row.split - 1) * 100, 0, 2)}`,
          `Bonus issue / split ${formatNumber((row.split - 1) * 100, 0, 2)}%`,
        )
      : L('Birleşme', 'Reverse split');
  const sub = div
    ? L('Temettü (net)', 'Dividend (net)')
    : `${formatQuantity(row.before)} → ${formatQuantity(row.after)} ${L('pay', 'shares')}`;
  return (
    <View
      accessible
      accessibilityLabel={`${div ? L('Temettü', 'Dividend') : title} ${formatTrDate(row.date)}`}
      style={[styles.txRow, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }]}>
      <View style={[styles.txBadge, { backgroundColor: div ? c.positiveSoft : c.chip }]}>
        <Text style={[styles.txBadgeText, { color: div ? c.positive : c.textSecondary }]}>
          {div ? L('TMT', 'DIV') : L('BDL', 'SPL')}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.txMain, { color: c.text }]}>{title}</Text>
        <Text style={[styles.txSub, { color: c.textSecondary }]}>
          {formatTrDate(row.date)} · {sub}
        </Text>
      </View>
      <Text style={[styles.txTotal, { color: div ? c.positive : c.text }]}>
        {div ? formatMoney(row.amount, currency, { signed: true }) : `×${formatNumber(row.split, 0, 4)}`}
      </Text>
    </View>
  );
}

function CurrencyBreakdown({ holding: h }: { holding: Holding }) {
  const c = useColors();
  const rows = DISPLAY_CURRENCIES.filter((cur) => cur !== 'EUR' && (!isEn() || cur === 'USD') && h.views[cur]);
  if (rows.length === 0) return null;
  return (
    <>
      <SectionTitle>{L('Para birimine göre', 'In US dollars')}</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        <View style={[styles.totalHead, { borderBottomColor: c.border }]}>
          <Text style={[styles.fxLabel, { color: c.text }]}>{L('Toplam K/Z', 'Total P/L')}</Text>
          <Text style={[styles.fxSub, { color: c.textSecondary, fontStyle: 'italic' }]}>
            {L('açık poz. + satışlar + temettüler', 'open position + sales + dividends')}
          </Text>
        </View>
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
                <Text style={[styles.fxLabel, { color: c.text }]}>{CURRENCY_NAMES()[cur]}</Text>
                <Text style={[styles.fxSub, { color: c.textSecondary }]}>
                  {L('Değer', 'Value')} {formatMoney(v.value, cur)}
                </Text>
                {v.xirr && (
                  <Text style={[styles.fxSub, { color: c.textSecondary }]}>
                    {v.xirr.days < 365 ? L('Yıllığa çevrilmiş', 'Annualized') : L('Yıllık', 'Annualized')}{' '}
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
                <Text style={[styles.fxSub, { color: pnlColor(c, v.pnl) }]}>
                  {formatPct(v.period ? v.period.rate * 100 : v.pnlPct)}
                  {v.period ? L(' getiri', ' return') : ''}
                </Text>
              </View>
            </View>
          );
        })}
      </Card>
      <Text style={[styles.note, { color: c.textSecondary }]}>
        {L(
          'Tutarlara satışlardan gerçekleşen kâr ve alınan temettüler dahildir; dolar bazında her işlem kendi tarihindeki kurla hesaplanır. Getiri yüzdesi, kârın yatırdığın paraya oranıdır: her alışın parası hissede kaldığı süre kadar sayılır, satıp kâr aldığın lotlar da hesapta.',
          'Amounts include realized gains and dividends; in dollars every trade uses the exchange rate on its own date. The return percentage is the profit relative to the money you put in, counting each buy for as long as it stayed invested, sold lots included.',
        )}
        {h.views.TRY?.xirr
          ? L(
              ` Yıllık getiri (XIRR) alış, satış ve temettülerin tarihlerine göre yıllık bileşik orandır (${formatPeriod(h.views.TRY.xirr.days)}).${h.views.TRY.xirr.days < 365 ? ' Süre 1 yıldan kısa olduğu için yıllığa çevrilmiş hâli şişkin görünebilir; kıyaslarken getiri yüzdesine bak.' : ''}`,
              ` Annualized return (XIRR) is the compound yearly rate based on the dates of buys, sales and dividends (${formatPeriod(h.views.TRY.xirr.days)}).${h.views.TRY.xirr.days < 365 ? ' The period is shorter than a year, so the annualized figure can look inflated; use the return percentage to compare.' : ''}`,
            )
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
      L('Portföye taşı', 'Move to portfolio'),
      L(
        `${displaySymbol(h.kind, h.symbol)} varlığının ${n} işlemi "${name}" portföyüne taşınsın mı?`,
        `Move ${n} transactions of ${displaySymbol(h.kind, h.symbol)} to "${name}"?`,
      ),
      L('Taşı', 'Move'),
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
          <Text style={[styles.fxSub, { color: c.textSecondary }]}>{L('Portföy', 'Portfolio')}</Text>
          <Text style={[styles.fxLabel, { color: c.text }]} numberOfLines={1}>
            {names}
          </Text>
        </View>
        <Pressable onPress={() => setOpen(!open)} hitSlop={8} accessibilityRole="button">
          <Text style={[styles.link, { color: c.link }]}>
            {open ? L('Vazgeç', 'Cancel') : L('Başka portföye taşı', 'Move to another portfolio')}
          </Text>
        </Pressable>
      </View>
      {open && (
        <View style={styles.moveChips}>
          {targets.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => move(p.id, p.name)}
              accessibilityRole="button"
              accessibilityLabel={L(`${p.name} portföyüne taşı`, `Move to ${p.name}`)}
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
      accessibilityLabel={L(
        `${buy ? 'Alış' : 'Satış'} ${formatTrDate(tx.date)}, düzenle`,
        `${buy ? 'Buy' : 'Sale'} ${formatTrDate(tx.date)}, edit`,
      )}
      style={({ pressed }) => [
        styles.txRow,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
        pressed && { opacity: 0.6 },
      ]}>
      <View style={[styles.txBadge, { backgroundColor: buy ? c.positiveSoft : c.negativeSoft }]}>
        <Text style={[styles.txBadgeText, { color: buy ? c.positive : c.negative }]}>
          {buy ? L('AL', 'BUY') : L('SAT', 'SELL')}
        </Text>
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
      <Pressable
        onPress={onDelete}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={L('İşlemi sil', 'Delete transaction')}>
        <Text style={[styles.delete, { color: c.negative }]}>{L('Sil', 'Delete')}</Text>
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
  totalHead: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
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
