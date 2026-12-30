import { StyleSheet, Text, View } from 'react-native';

import { CommodityIcon, FlagIcon } from '@/components/asset-icon';
import { pnlColor, pnlSoft, Radius, Type, useColors } from '@/constants/theme';
import type { BenchKey, BenchmarkResult } from '@/lib/benchmarks';
import { formatMoney, formatPct } from '@/lib/format';
import { L, monthYearLabel } from '@/lib/i18n';

function monthLabel(ym?: string): string {
  return ym ? monthYearLabel(ym) : '';
}

const baseLabel = (r: BenchmarkResult) =>
  r.currency && r.currency !== 'TRY' ? L(`${r.currency} bazında`, `in ${r.currency}`) : L('TL bazında', 'in TRY');

type BenchInfo = { title: string; sub: (r: BenchmarkResult) => string; worth: string };
const INFO = (): Record<BenchKey, BenchInfo> => ({
  bist100: {
    title: 'BIST 100',
    sub: () => L('Getiri endeksi · temettüler dahil', 'Total return index · dividends included'),
    worth: L('BIST 100 alsaydın', 'Had you bought BIST 100'),
  },
  sp500tr: {
    title: 'S&P 500',
    sub: (r) => `Total Return · ${L('temettüler dahil', 'dividends included')} · ${baseLabel(r)}`,
    worth: L('S&P 500 alsaydın', 'Had you bought the S&P 500'),
  },
  gold: {
    title: L('Altın', 'Gold'),
    sub: (r) => `Total Return · ${L('ons altın', 'gold ounce')} · ${baseLabel(r)}`,
    worth: L('Altın alsaydın', 'Had you bought gold'),
  },
  cpi: {
    title: L('Enflasyon', 'Inflation (Turkey)'),
    sub: (r) =>
      L(
        `TÜİK TÜFE · ${monthLabel(r.asOf)} verisine kadar${r.partial ? ' (sonraki alışlar hariç)' : ''}`,
        `TurkStat CPI · data up to ${monthLabel(r.asOf)}${r.partial ? ' (later buys excluded)' : ''}`,
      ),
    worth: L('Enflasyon kadar artsaydı', 'Had it grown with inflation'),
  },
  rate: {
    title: L('Politika faizi', 'Policy rate (Turkey)'),
    sub: () => L('TCMB · brüt, aylık bileşik · mevduata yakın', 'CBRT · gross, compounded monthly · close to deposits'),
    worth: L('Faizde dursaydı', 'Had it earned the policy rate'),
  },
});

function BenchIcon({ k, size }: { k: BenchKey; size: number }) {
  if (k === 'bist100') return <FlagIcon code="TR" size={size} />;
  if (k === 'sp500tr') return <FlagIcon code="USD" size={size} />;
  if (k === 'gold') return <CommodityIcon look="gold" size={size} />;
  if (k === 'rate')
    return (
      <View style={[styles.cpiIcon, styles.rateIcon, { width: size, height: size, borderRadius: size / 2 }]}>
        <Text style={[Type.caption, { color: '#FFFFFF', fontSize: size * 0.46 }]}>₺</Text>
      </View>
    );
  return (
    <View style={[styles.cpiIcon, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[Type.caption, { color: '#FFFFFF', fontSize: size * 0.42 }]}>%</Text>
    </View>
  );
}

/**
 * Portföyün BIST 100, S&P 500 (temettüler dahil), altın, TÜFE ve TCMB politika faiziyle karşılaştırması.
 * Her alışta aynı tutar o gün ölçüte yatırılmış gibi hesaplanır; tutarlar seçili para biriminde.
 */
export function BenchmarkCard({ results }: { results: BenchmarkResult[] }) {
  const c = useColors();
  if (results.length === 0) return null;
  return (
    <View>
      <View style={styles.header}>
        <Text style={[Type.title, { color: c.text }]}>{L('Karşılaştırma', 'Benchmarks')}</Text>
        <Text style={[Type.subhead, { color: c.textTertiary }]}>
          {L('Aynı gün, aynı tutarla', 'Same days, same amounts')}
        </Text>
      </View>
      <View style={[styles.card, { backgroundColor: c.card }]}>
        {results.map((r, i) => {
          const info = INFO()[r.key];
          const color = pnlColor(c, r.diffPct);
          return (
            <View
              key={r.key}
              style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}>
              <BenchIcon k={r.key} size={30} />
              <View style={styles.main}>
                <Text style={[Type.bodyStrong, { color: c.text }]}>{info.title}</Text>
                <Text style={[Type.subhead, styles.sub, { color: c.textSecondary }]}>{info.sub(r)}</Text>
                {r.missing ? (
                  <Text style={[Type.subhead, styles.sub, { color: c.textTertiary }]}>
                    {r.key === 'cpi'
                      ? L(
                          'Alışların bu tarihten sonra; enflasyon verisi henüz yok',
                          'Your buys are after this date; no inflation data yet',
                        )
                      : L(
                          'Getiri endeksi verisi şu an alınamadı; yenileyince gelir',
                          'Index data could not be loaded; pull to refresh',
                        )}
                  </Text>
                ) : (
                  <Text style={[Type.subhead, styles.sub, styles.tabular, { color: c.textTertiary }]}>
                    {info.worth}: {formatMoney(r.value, r.currency ?? 'TRY', { decimals: 0 })}
                  </Text>
                )}
              </View>
              {!r.missing && (
                <View style={[styles.pill, { backgroundColor: pnlSoft(c, r.diffPct) }]}>
                  <Text style={[Type.caption, styles.tabular, { color }]}>{formatPct(r.diffPct)}</Text>
                </View>
              )}
            </View>
          );
        })}
      </View>
      <Text style={[Type.subhead, styles.note, { color: c.textTertiary }]}>
        {L(
          'Her alışın, aynı gün aynı tutarla bu ölçüte yatırılmış gibi hesaplanır. Yüzde, portföyünün ne kadar önde (+) ya da geride (−) olduğunu gösterir; TL ve dolarda aynıdır (ikisi de bugünkü kurla değerlenir), tutarlar seçili para biriminde.',
          'Each buy is treated as if the same amount had been invested in the benchmark on the same day. The percentage shows how far your portfolio is ahead (+) or behind (−).',
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 28,
    marginBottom: 8,
  },
  card: {
    borderRadius: Radius.lg,
    paddingHorizontal: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  main: {
    flex: 1,
    minWidth: 0,
  },
  sub: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 1,
  },
  pill: {
    borderRadius: Radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  rateIcon: { backgroundColor: '#2F7F86' },
  cpiIcon: {
    backgroundColor: '#B39342',
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 8,
    paddingHorizontal: 4,
  },
});
