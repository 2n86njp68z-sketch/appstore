import { Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { useColors } from '@/constants/theme';
import { GRAFIK_URL } from '@/lib/grafik';
import { L } from '@/lib/i18n';

/**
 * Grafik sitesi (temettü dahil getiri grafikleri) uygulamanın içinde, kendi başlığıyla açılır; Safari
 * penceresindeki adres çubuğu görünmez. Yalnız Grafik'in sayfaları burada açılır, başka bağlantılar
 * tarayıcıda açılır.
 */
export default function GrafikScreen() {
  const c = useColors();
  const { url, title } = useLocalSearchParams<{ url?: string; title?: string }>();
  const target = url && url.startsWith(GRAFIK_URL) ? url : GRAFIK_URL;
  const [loading, setLoading] = useState(true);
  return (
    <>
      <Stack.Screen options={{ title: title || L('Karşılaştır', 'Compare') }} />
      <View style={[styles.fill, { backgroundColor: c.background }]}>
        <WebView
          source={{ uri: target }}
          style={[styles.fill, { backgroundColor: c.background }]}
          onLoadEnd={() => setLoading(false)}
          onShouldStartLoadWithRequest={(req) => {
            if (req.url.startsWith(GRAFIK_URL) || req.url === 'about:blank') return true;
            void WebBrowser.openBrowserAsync(req.url);
            return false;
          }}
          allowsBackForwardNavigationGestures
        />
        {loading && (
          <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
            <ActivityIndicator color={c.textSecondary} />
          </View>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
