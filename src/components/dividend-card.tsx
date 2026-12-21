import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { AssetIcon } from '@/components/asset-icon';
import { Font, Radius, Type, useColors } from '@/constants/theme';
import { displaySymbol } from '@/lib/assets';
import { notify } from '@/lib/dialog';
import { dividendSummary, yearStart } from '@/lib/dividends';
import { formatMoney, formatTrDate, todayIso } from '@/lib/format';
import { L } from '@/lib/i18n';
import type { DisplayCurrency, Holding } from '@/lib/types';

const SHOWN = 5;
const ICON = 32;

/**
 * Alınan net temettüler: sağ üstteki kutu "Bu yıl" ile "Tüm zamanlar" arasında geçer; altında hangi
 * hisseden ne kadar geldiği. Satılıp kapanan hisselerden elde tutulurken gelenler de dahil.
 */
export function DividendCard({ holdings, currency }: { holdings: Holding[]; currency: DisplayCurrency }) {
  const c = useColors();
  const [mode, setMode] = useState<'year' | 'all'>('year');
  const [expanded, setExpanded] = useState(false);
  const today = todayIso();
  const year = today.slice(0, 4);
  const all = useMemo(() => dividendSummary(holdings, currency), [holdings, currency]);
  const ytd = useMemo(() => dividendSummary(holdings, currency, yearStart(today)), [holdings, currency, today]);
  if (all.count === 0) return null;

  const sel = mode === 'year' ? ytd : all;
  const rows = expanded ? sel.rows : sel.rows.slice(0, SHOWN);
  const max = sel.rows[0]?.amount ?? 0;
  const money = (x: number) => formatMoney(x, currency, { decimals: 0 });

  const explain = () =>
    notify(
      L('Temettüler', 'Dividends'),
      L(
        `Hesabına yatan net tutarlar (stopaj düşülmüş). Hisse, hak kullanım gününden önce elindeyse o günkü adedine göre otomatik eklenir; sonradan sattığın hisselerden gelenler de dahil.\n\nBu yıl (${year}): ${money(ytd.total)} · ${ytd.count} ödeme\nTüm zamanlar: ${money(all.total)} · ${all.count} ödeme\n\nKutuya dokununca bu yıl ile tüm zamanlar arasında geçer.`,
        `Net amounts paid to you (after withholding tax). Added automatically using the shares you held before each ex-dividend date; includes shares you later sold.\n\nThis year (${year}): ${money(ytd.total)} · ${ytd.count} payments\nAll time: ${money(all.total)} · ${all.count} payments\n\nTap the box to switch between this year and all time.`,
      ),
    );

  return (
    <View style={[styles.card, { backgroundColor: c.card }]}>
      <View style={styles.valueRow}>
        <View style={{ flex: 1 }}>
          <Text style={[Type.overline, { color: c.textSecondary }]}>{L('Temettüler', 'Dividends')}</Text>
          <Text style={[Type.subhead, { color: c.textTertiary, fontSize: 12.5, marginTop: 4 }]}>
            {sel.count > 0
              ? L(
                  `${sel.rows.length} hisseden ${sel.count} ödeme · net`,
                  `${sel.count} payment${sel.count === 1 ? '' : 's'} from ${sel.rows.length} stock${sel.rows.length === 1 ? '' : 's'} · net`,
                )
              : L('Net, hesabına yatan tutarlar', 'Net amounts paid to you')}
          </Text>
        </View>
        <Pressable
          onPress={() => {
            setMode((m) => (m === 'year' ? 'all' : 'year'));
            setExpanded(false);
          }}
          accessibilityRole="button"
          accessibilityLabel={
            mode === 'year'
              ? L('Bu yıl alınan temettüler; dokununca tüm zamanlar', 'Dividends this year; tap for all time')
              : L('Tüm zamanlarda alınan temettüler; dokununca bu yıl', 'All-time dividends; tap for this year')
          }
          style={({ pressed }) => [styles.box, { backgroundColor: c.chip, opacity: pressed ? 0.6 : 1 }]}>
          <View style={styles.boxHead}>
            <Text style={[Type.overline, { color: c.textSecondary }]}>
              {mode === 'year' ? L('Bu yıl', 'This year') : L('Tüm zamanlar', 'All time')}
            </Text>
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
          <Text
            style={[Type.headline, styles.tabular, styles.boxValue, { color: sel.total > 0 ? c.positive : c.textSecondary }]}
            numberOfLines={1}
            adjustsFontSizeToFit>
            {money(sel.total)}
          </Text>
        </Pressable>
      </View>

      {sel.rows.length === 0 ? (
        <Text style={[Type.subhead, styles.empty, { color: c.textSecondary }]}>
          {L(`${year} yılında henüz temettü yatmadı.`, `No dividends received in ${year} yet.`)}
        </Text>
      ) : (
        <View style={styles.list}>
          {rows.map((r) => {
            const label = displaySymbol(r.kind, r.symbol);
            return (
              <Pressable
                key={r.key}
                onPress={() => router.push({ pathname: '/asset/[key]', params: { key: r.key } })}
                accessibilityRole="button"
                accessibilityLabel={`${label}, ${money(r.amount)}`}
                style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}>
                <AssetIcon kind={r.kind} symbol={r.symbol} label={label} color={c.textTertiary} size={ICON} />
                <View style={{ flex: 1, gap: 5 }}>
                  <View style={styles.rowTop}>
                    <Text style={[Type.body, { color: c.text, fontFamily: Font.semibold, flexShrink: 1 }]} numberOfLines={1}>
                      {label}
                    </Text>
                    <Text style={[Type.body, styles.tabular, { color: c.text, fontFamily: Font.semibold }]}>
                      {money(r.amount)}
                    </Text>
                  </View>
                  <View style={[styles.track, { backgroundColor: c.chip }]}>
                    <View
                      style={[
                        styles.fill,
                        { backgroundColor: c.positive, width: `${max > 0 ? Math.max(3, (r.amount / max) * 100) : 0}%` },
                      ]}
                    />
                  </View>
                  <Text style={[Type.caption, { color: c.textTertiary }]} numberOfLines={1}>
                    {L(`${r.count} ödeme · son ${formatTrDate(r.last)}`, `${r.count} payment${r.count === 1 ? '' : 's'} · last ${formatTrDate(r.last)}`)}
                  </Text>
                </View>
              </Pressable>
            );
          })}
          {sel.rows.length > SHOWN && (
            <Pressable onPress={() => setExpanded((e) => !e)} hitSlop={6} accessibilityRole="button" style={styles.more}>
              <Text style={[Type.subhead, { color: c.link, fontFamily: Font.semibold }]}>
                {expanded ? L('Daha az göster', 'Show less') : L(`Tümünü göster (${sel.rows.length})`, `Show all (${sel.rows.length})`)}
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.lg, padding: 16, marginTop: 14 },
  valueRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  box: { gap: 2, minWidth: 104, paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.md },
  boxHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  boxValue: { fontFamily: Font.serifSemibold, fontSize: 17 },
  tabular: { fontVariant: ['tabular-nums'] },
  empty: { marginTop: 14 },
  list: { marginTop: 14, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
  more: { alignSelf: 'flex-start', paddingVertical: 2 },
});
