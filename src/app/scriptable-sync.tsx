import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { useNeAlayimProcessor } from '@/components/ne-alayim-sync';
import { Type, useColors } from '@/constants/theme';
import { usePortfolio } from '@/context/portfolio-context';
import { L } from '@/lib/i18n';

/**
 * Ne Alayım → GENIUS bağlantısının açtığı sayfa (…/scriptable-sync?ms=…&d=…). İşi useNeAlayimProcessor yapar
 * (aynı bağlantıyı kök düzendeki dinleyici de yakalar; kayıt bir kez işlenir), sonra ana sayfaya dönülür.
 */
export default function ScriptableSyncScreen() {
  const c = useColors();
  const { d, ms } = useLocalSearchParams<{ d?: string; ms?: string }>();
  const { ready } = usePortfolio();
  const process = useNeAlayimProcessor();
  const started = useRef(false);

  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    void process(ms, d).finally(() => router.replace('/'));
  }, [ready, d, ms, process]);

  return (
    <>
      <Stack.Screen options={{ title: L("Ne Alayım'dan", 'From Ne Alayım') }} />
      <View style={[styles.center, { backgroundColor: c.background }]}>
        <ActivityIndicator color={c.textSecondary} />
        <Text style={[Type.subhead, { color: c.textSecondary, marginTop: 10 }]}>
          {L("Ne Alayım'daki değişiklik işleniyor…", 'Applying the change from Ne Alayım…')}
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
});
