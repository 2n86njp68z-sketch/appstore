import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Radius, Type, useColors } from '@/constants/theme';
import { usePortfolio } from '@/context/portfolio-context';
import { fetchGrafikCatalog, portfolioCompareLink } from '@/lib/grafik';

/** Grafik'i uygulama içinde kendi başlığıyla açar (web sürümünde yeni sekmede). */
export function openGrafik(url: string, title: string, replace = false) {
  if (Platform.OS === 'web') void WebBrowser.openBrowserAsync(url);
  else if (replace) router.replace({ pathname: '/grafik', params: { url, title } });
  else router.push({ pathname: '/grafik', params: { url, title } });
}

/** Yükselen grafik oku (emoji değil, çizim). */
export function TrendUpIcon({ size = 20, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M3 17l6-6 4 4 8-8M15 7h6v6"
        stroke={color}
        strokeWidth={2}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * Dağılım'ın altındaki "Portföyümü karşılaştır" düğmesi: portföyün bugünkü hali tek bir sepet olarak Grafik'te
 * (uygulamanın içinde) açılır; temettü dahil, S&P 500 ve gram altınla (dönem orada seçilir).
 */
export function CompareButton() {
  const c = useColors();
  const { holdings } = usePortfolio();
  const [catalog, setCatalog] = useState<Set<string> | null>(null);
  useEffect(() => {
    let alive = true;
    fetchGrafikCatalog()
      .then((set) => alive && setCatalog(set))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const link = portfolioCompareLink(holdings, catalog);
  if (!link) return null;
  const share = link.coverage < 0.995 ? ` · portföyün %${Math.round(link.coverage * 100)}'i` : '';
  return (
    <Pressable
      onPress={async () => {
        const set = catalog ?? (await fetchGrafikCatalog().catch(() => null));
        const target = portfolioCompareLink(holdings, set);
        if (target) openGrafik(target.url, 'Portföy karşılaştırması');
      }}
      accessibilityRole="button"
      accessibilityLabel="Portföyümü karşılaştır"
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.7 : 1 },
      ]}>
      <View style={[styles.icon, { backgroundColor: c.tintSoft }]}>
        <TrendUpIcon color={c.accent} />
      </View>
      <View style={styles.text}>
        <Text style={[Type.bodyStrong, { color: c.text }]}>Portföyümü karşılaştır</Text>
        <Text style={[Type.subhead, { color: c.textSecondary, fontSize: 12 }]} numberOfLines={2}>
          Bugünkü ağırlıklarla, temettü dahil · S&P 500 ve altınla{share}
        </Text>
      </View>
      <Svg width={14} height={14} viewBox="0 0 24 24">
        <Path
          d="M9 5 L16 12 L9 19"
          stroke={c.textTertiary}
          strokeWidth={1.8}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 2 },
});
