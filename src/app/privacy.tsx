import { Stack } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Type, useColors } from '@/constants/theme';
import { DATA_SOURCES, privacySections, sourceName, sourceUse } from '@/content/legal';
import { L } from '@/lib/i18n';

/** Gizlilik politikası (web'deki privacy.html ile aynı metin). */
export default function PrivacyScreen() {
  const c = useColors();
  return (
    <>
      <Stack.Screen options={{ title: L('Gizlilik politikası', 'Privacy policy') }} />
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic">
        {privacySections().map((s) => (
          <View key={s.title} style={styles.section}>
            <Text style={[Type.headline, styles.h, { color: c.text }]} accessibilityRole="header">
              {s.title}
            </Text>
            {s.paragraphs.map((p, i) => (
              <Text key={i} style={[Type.body, styles.p, { color: c.textSecondary }]}>
                {p}
              </Text>
            ))}
          </View>
        ))}
        <View style={styles.section}>
          <Text style={[Type.headline, styles.h, { color: c.text }]} accessibilityRole="header">
            {L('Veri kaynakları', 'Data sources')}
          </Text>
          {DATA_SOURCES.map((d) => (
            <Text key={d.name} style={[Type.body, styles.li, { color: c.textSecondary }]}>
              • {sourceName(d)}: {sourceUse(d)}
            </Text>
          ))}
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 56 },
  section: { marginTop: 16, gap: 8 },
  h: { fontSize: 17 },
  p: { fontSize: 14.5, lineHeight: 21 },
  li: { fontSize: 14, lineHeight: 20 },
});
