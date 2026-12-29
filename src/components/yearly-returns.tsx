import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Font, pnlColor, Radius, Type, useColors } from '@/constants/theme';
import { notify } from '@/lib/dialog';
import { formatMoney, formatPct, todayIso } from '@/lib/format';
import { L, shortDateLabel } from '@/lib/i18n';
import type { DisplayCurrency } from '@/lib/types';
import { calendarYearReturns, type ValueChart } from '@/lib/value-chart';

/**
 * Takvim yılı getirileri (1 Ocak – 31 Aralık): biten her yıl kendi satırında kalır, bu yıl en üstte "devam
 * ediyor" işaretiyle; 1 Ocak'ta yeni yıl sıfırdan başlar. "Bu yıl" kutusuyla aynı yöntem.
 */
export function YearlyReturnsCard({ chart, currency }: { chart: ValueChart; currency: DisplayCurrency }) {
  const c = useColors();
  const rows = calendarYearReturns(chart, todayIso());
  if (rows.length === 0) return null;
  const max = Math.max(...rows.map((r) => Math.abs(r.pct)), 1);

  const explain = () =>
    notify(
      L('Yıllık getiriler', 'Annual returns'),
      L(
        'Her takvim yılının (1 Ocak – 31 Aralık) getirisi. Yıl bitince o yılın sonucu burada kalır, 1 Ocak\'ta yeni yıl sıfırdan başlar.\n\n"Bu yıl" kutusuyla aynı hesap: yıl içinde eklediğin ya da çektiğin para portföyde kaldığı süreye göre sayılır; alınan temettüler ve satış kârları dahildir. XIRR gibi yıllığa çevrilmez; portföyün başladığı yıl ilk alıştan yıl sonuna kadardır.\n\nGeçmiş bir işlemi değiştirirsen o yılın sonucu da yeniden hesaplanır.',
        'The return of each calendar year (January 1 – December 31). When a year ends its result stays here, and the new year starts from zero on January 1.\n\nSame method as the "This year" box: money added or withdrawn counts for the time it was invested; dividends and realized gains are included. Not annualized like XIRR; the first year runs from your first buy.\n\nIf you edit a past transaction, that year is recalculated.',
      ),
    );

  return (
    <View style={[styles.card, { backgroundColor: c.card }]}>
      <View style={styles.head}>
        <Text style={[Type.overline, { color: c.textSecondary }]}>{L('Yıllık getiriler', 'Annual returns')}</Text>
        <Pressable onPress={explain} hitSlop={12} accessibilityRole="button" accessibilityLabel={L('Açıklama', 'Explanation')}>
          <Svg width={13} height={13} viewBox="0 0 24 24">
            <Path
              d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-5M12 8h.01"
              stroke={c.textTertiary}
              strokeWidth={2.2}
              fill="none"
              strokeLinecap="round"
            />
          </Svg>
        </Pressable>
      </View>
      <View style={styles.list}>
        {rows.map((r) => {
          const color = pnlColor(c, r.pct);
          return (
            <View
              key={r.year}
              style={styles.row}
              accessible
              accessibilityLabel={`${r.year}${r.current ? `, ${L('devam ediyor', 'in progress')}` : ''}${r.from ? `, ${L('başlangıç', 'from')} ${shortDateLabel(r.from)}` : ''}: ${formatPct(r.pct, { signed: true, decimals: 1 })}`}>
              <View style={styles.yearCol}>
                <Text style={[Type.body, styles.tabular, { color: c.text, fontFamily: Font.semibold }]}>{r.year}</Text>
                {r.current && (
                  <Text style={[Type.caption, { color: c.textTertiary }]}>{L('devam ediyor', 'in progress')}</Text>
                )}
                {/* Portföy bu yıl başladıysa: yüzde 1 Ocak'tan değil, ilk alıştan sayılır */}
                {r.from && (
                  <Text style={[Type.caption, { color: c.textTertiary }]} numberOfLines={1}>
                    {L(`başlangıç ${shortDateLabel(r.from, false)}`, `from ${shortDateLabel(r.from, false)}`)}
                  </Text>
                )}
              </View>
              <View style={[styles.track, { backgroundColor: c.chip }]}>
                <View
                  style={[
                    styles.fill,
                    { backgroundColor: color, width: `${Math.max(2, (Math.abs(r.pct) / max) * 100)}%` },
                  ]}
                />
              </View>
              <View style={styles.valueCol}>
                <Text style={[Type.body, styles.tabular, { color, fontFamily: Font.semibold }]}>
                  {formatPct(r.pct, { signed: true, decimals: 1 })}
                </Text>
                <Text style={[Type.caption, styles.tabular, { color: c.textTertiary }]} numberOfLines={1}>
                  {formatMoney(r.gain, currency, { signed: true, decimals: 0 })}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.lg, padding: 16, marginTop: 14 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  list: { marginTop: 12, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  yearCol: { width: 104 },
  valueCol: { width: 96, alignItems: 'flex-end' },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  tabular: { fontVariant: ['tabular-nums'] },
});
