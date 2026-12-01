import * as Clipboard from 'expo-clipboard';
import { Stack, router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/ui';
import { Radius, Type, useColors } from '@/constants/theme';
import { usePortfolio } from '@/context/portfolio-context';
import { pickJsonFiles } from '@/lib/backup-io';
import { confirmAsync, notify } from '@/lib/dialog';
import { formatPct, formatTrDate } from '@/lib/format';
import { BRIDGE_SCRIPT, BRIDGE_SCRIPT_NAME, bridgeUrl, NE_ALAYIM_SNIPPET } from '@/lib/scriptable-bridge';
import { SCRIPTABLE_EXPORT_SCRIPT } from '@/lib/scriptable-export-script';
import { describeCounts, parseScriptableTexts, withoutExisting, type ScriptableImport } from '@/lib/scriptable-import';
import { loadBridgeEnabled, saveBridgeEnabled } from '@/lib/storage';
import { appLink } from '@/lib/app-link';
import { L } from '@/lib/i18n';

const trDate = (iso?: string) => (iso ? formatTrDate(iso) : '');

/** Scriptable'daki Ne Alayım ve USD Getiri verilerini aktarma. */
export default function ImportScriptableScreen() {
  const c = useColors();
  const { transactions, importTransactions, usdTryOn } = usePortfolio();
  const [data, setData] = useState<ScriptableImport | null>(null);
  const [withTargets, setWithTargets] = useState(true);
  const [busy, setBusy] = useState(false);

  const copyScript = async () => {
    try {
      await Clipboard.setStringAsync(SCRIPTABLE_EXPORT_SCRIPT);
      notify(
        L('Kopyalandı', 'Copied'),
        L(
          "Scriptable'da sağ üstteki + ile yeni script aç, yapıştır ve ▶︎ ile çalıştır.",
          'In Scriptable, tap + at the top right for a new script, paste it and run it with ▶︎.',
        ),
      );
    } catch (e) {
      notify(L('Kopyalanamadı', 'Copy failed'), e instanceof Error ? e.message : String(e));
    }
  };

  const pick = async () => {
    setBusy(true);
    try {
      const texts = await pickJsonFiles();
      if (!texts) return;
      const parsed = parseScriptableTexts(texts, { usdTryOn });
      if (!parsed.ok) return notify(L('Aktarılamadı', 'Import failed'), parsed.error);
      if (parsed.data.transactions.length === 0 && Object.keys(parsed.data.targets).length === 0) {
        return notify(
          L('Aktarılacak bir şey yok', 'Nothing to import'),
          L('Dosyalarda lot ya da hedef oran bulunamadı.', 'No lots or target weights found in the files.'),
        );
      }
      setData(parsed.data);
    } catch (e) {
      notify(L('Aktarılamadı', 'Import failed'), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const run = async (mode: 'merge' | 'replace') => {
    if (!data) return;
    const n = data.transactions.length;
    if (mode === 'replace' && transactions.length > 0) {
      const ok = await confirmAsync(
        L('Portföyün yerine koy', 'Replace portfolio'),
        L(
          `Şu anki ${transactions.length} işlem silinip Scriptable'dan gelen ${n} işlem yüklenecek.`,
          `Your current ${transactions.length} transactions will be replaced by the ${n} from Scriptable.`,
        ),
        L('Yerine koy', 'Replace'),
        true,
      );
      if (!ok) return;
    }
    // Eklerken portföyde zaten olanlar (önceki aktarma, elle ya da köprüyle girilenler) atlanır
    const incoming = mode === 'merge' ? withoutExisting(data.transactions, transactions) : data.transactions;
    const dup = n - incoming.length;
    importTransactions(incoming, mode, withTargets ? data.targets : undefined);
    notify(
      L('Aktarıldı', 'Imported'),
      L(
        `${incoming.length} işlem ${mode === 'replace' ? 'yüklendi' : 'eklendi'}` +
          (dup > 0 ? ` (${dup} tanesi portföyde zaten vardı)` : '') +
          (withTargets && Object.keys(data.targets).length ? ', hedef oranlar alındı.' : '.'),
        `${incoming.length} transactions ${mode === 'replace' ? 'loaded' : 'added'}` +
          (dup > 0 ? ` (${dup} were already in the portfolio)` : '') +
          (withTargets && Object.keys(data.targets).length ? ', target weights imported.' : '.'),
      ),
    );
    router.dismissTo('/');
  };

  const targetEntries = data ? Object.entries(data.targets).sort((a, b) => b[1] - a[1]) : [];

  return (
    <>
      <Stack.Screen options={{ title: L("Scriptable'dan aktar", 'Import from Scriptable') }} />
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic">
        <Text style={[Type.body, { color: c.textSecondary }]}>
          {L(
            "Ne Alayım ve USD Getiri scriptlerindeki lotlarını, alım-satım geçmişini ve hedef oranlarını GENIUS'a taşı. Scriptlerine dokunulmaz, yalnız okunur.",
            'Move your lots, trade history and target weights from the Ne Alayım and USD Getiri scripts into GENIUS. Your scripts are only read, never changed.',
          )}
        </Text>

        <Step n={1} title={L('Aktarma scriptini kopyala', 'Copy the export script')}>
          <Text style={[Type.subhead, styles.stepText, { color: c.textSecondary }]}>
            {L(
              "Scriptable'da + ile yeni script aç, yapıştır ve çalıştır. Ne Alayım ile aynı Scriptable'da olmalı.",
              'In Scriptable, tap + for a new script, paste and run it. It must be in the same Scriptable as Ne Alayım.',
            )}
          </Text>
          <Pressable
            onPress={copyScript}
            accessibilityRole="button"
            style={({ pressed }) => [styles.ghost, { backgroundColor: c.tintSoft, opacity: pressed ? 0.7 : 1 }]}>
            <Text style={[Type.bodyStrong, { color: c.tint }]}>{L('Scripti kopyala', 'Copy script')}</Text>
          </Pressable>
        </Step>

        <Step n={2} title={L('Dosyayı kaydet', 'Save the file')}>
          <Text style={[Type.subhead, styles.stepText, { color: c.textSecondary }]}>
            {L(
              'Script "Kaydet" deyince açılan pencereden iCloud Drive\'ı (ya da iPhone\'umda bir klasörü) seç. GENIUS-scriptable-…json adlı dosya oluşur.',
              'When the script says "Kaydet" (save), pick iCloud Drive (or a folder on your iPhone). A file named GENIUS-scriptable-…json is created.',
            )}
          </Text>
        </Step>

        <Step n={3} title={L('Dosyayı seç', 'Pick the file')} last>
          <Text style={[Type.subhead, styles.stepText, { color: c.textSecondary }]}>
            {L(
              "Kaydettiğin dosyayı seç. Dosyalar uygulamasında ne_alayim.json, lot_log.json ve usd_getiri.json'u buluyorsan onları da doğrudan (birlikte) seçebilirsin.",
              'Pick the file you saved. If you can find ne_alayim.json, lot_log.json and usd_getiri.json in the Files app, you can pick those directly (together) too.',
            )}
          </Text>
          <Pressable
            onPress={busy ? undefined : pick}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.ghost,
              { backgroundColor: c.tintSoft, opacity: pressed || busy ? 0.7 : 1 },
            ]}>
            <Text style={[Type.bodyStrong, { color: c.tint }]}>{L('Dosyayı seç', 'Pick file')}</Text>
          </Pressable>
        </Step>

        {data && (
          <View style={[styles.preview, { backgroundColor: c.card }]}>
            <Text style={[Type.overline, { color: c.textSecondary }]}>{L('AKTARILACAKLAR', 'TO IMPORT')}</Text>
            <Text style={[Type.title, { color: c.text, marginTop: 6 }]}>
              {L(`${data.transactions.length} işlem`, `${data.transactions.length} transactions`)}
            </Text>
            {data.transactions.length > 0 && (
              <Text style={[Type.subhead, { color: c.textSecondary }]}>
                {describeCounts(data.counts)} · {trDate(data.firstDate)}
                {data.lastDate !== data.firstDate ? ` – ${trDate(data.lastDate)}` : ''}
              </Text>
            )}
            {targetEntries.length > 0 && (
              <>
                <Text style={[Type.overline, styles.previewHead, { color: c.textSecondary }]}>
                  {L('HEDEF ORANLAR', 'TARGET WEIGHTS')}
                </Text>
                <View style={styles.chips}>
                  {targetEntries.map(([k, v]) => (
                    <View key={k} style={[styles.chip, { backgroundColor: c.chip }]}>
                      <Text style={[Type.caption, { color: c.text }]}>
                        {k.split(':')[1] === 'XAUT' ? L('Altın (XAUT)', 'Gold (XAUT)') : k.split(':')[1]}{' '}
                        {formatPct(v, { signed: false, decimals: 1 })}
                      </Text>
                    </View>
                  ))}
                </View>
                <View style={styles.switchRow}>
                  <Text style={[Type.body, { color: c.text, flex: 1 }]}>
                    {L('Hedef oranları da al', 'Import target weights too')}
                  </Text>
                  <Switch
                    value={withTargets}
                    onValueChange={setWithTargets}
                    trackColor={{ true: c.tint }}
                    thumbColor="#FFFFFF"
                    accessibilityLabel={L('Hedef oranları da al', 'Import target weights too')}
                  />
                </View>
              </>
            )}
            <Text style={[Type.overline, styles.previewHead, { color: c.textSecondary }]}>{L('OKUNAN', 'READ')}</Text>
            {data.sources.map((s) => (
              <Text key={s} style={[Type.subhead, styles.line, { color: c.textSecondary }]}>
                • {s}
              </Text>
            ))}
            {data.notes.length > 0 && (
              <>
                <Text style={[Type.overline, styles.previewHead, { color: c.textSecondary }]}>
                  {L('NOTLAR', 'NOTES')}
                </Text>
                {data.notes.map((s) => (
                  <Text key={s} style={[Type.subhead, styles.line, { color: c.textSecondary }]}>
                    • {s}
                  </Text>
                ))}
              </>
            )}
            <View style={styles.actions}>
              {transactions.length === 0 ? (
                <PrimaryButton label={L('Aktar', 'Import')} onPress={() => run('replace')} />
              ) : (
                <>
                  <PrimaryButton label={L('Portföye ekle', 'Add to portfolio')} onPress={() => run('merge')} />
                  <Pressable onPress={() => run('replace')} accessibilityRole="button" hitSlop={6}>
                    <Text style={[Type.bodyStrong, styles.replace, { color: c.negative }]}>
                      {L('Portföyün yerine koy', 'Replace portfolio')}
                    </Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        )}
        {Platform.OS !== 'web' && <BridgeSection />}
      </ScrollView>
    </>
  );
}

/**
 * GENIUS → Ne Alayım / USD Getiri: GENIUS'ta kaydedilen alım/satım Scriptable'daki köprü scriptiyle Ne Alayım'a
 * ve USD Getiri'ye de işlenir (Ne Alayım'da "Aldım" demekle aynı).
 */
function BridgeSection() {
  const c = useColors();
  const [on, setOn] = useState(false);
  useEffect(() => {
    loadBridgeEnabled()
      .then(setOn)
      .catch(() => {});
  }, []);
  const copy = async (text: string, msg: string) => {
    await Clipboard.setStringAsync(text);
    notify(L('Kopyalandı', 'Copied'), msg);
  };
  const saveLink = () =>
    Linking.openURL(bridgeUrl(null, appLink('/'), appLink('scriptable-sync'))).catch(() =>
      notify(
        L('Scriptable açılamadı', 'Could not open Scriptable'),
        L(
          `Scriptable yüklü mü ve "${BRIDGE_SCRIPT_NAME}" scripti var mı?`,
          `Is Scriptable installed with the "${BRIDGE_SCRIPT_NAME}" script?`,
        ),
      ),
    );
  return (
    <View style={[styles.preview, { backgroundColor: c.card, marginTop: 28, gap: 6 }]}>
      <Text style={[Type.overline, { color: c.textSecondary }]}>
        {L('NE ALAYIM, USD GETİRİ VE GENIUS ARASINDA EŞİTLE', 'SYNC NE ALAYIM, USD GETIRI AND GENIUS')}
      </Text>
      <BridgeNote
        text={L(
          `1) Köprü scriptini kopyala; Scriptable'da + ile yeni script aç, yapıştır ve adını tam olarak "${BRIDGE_SCRIPT_NAME}" yap.`,
          `1) Copy the bridge script; in Scriptable tap + for a new script, paste it and name it exactly "${BRIDGE_SCRIPT_NAME}".`,
        )}
      />
      <BridgeButton
        label={L('Köprü scriptini kopyala', 'Copy bridge script')}
        onPress={() =>
          copy(
            BRIDGE_SCRIPT,
            L(
              `Scriptable'da yeni script aç, yapıştır ve adını "${BRIDGE_SCRIPT_NAME}" yap.`,
              `In Scriptable, open a new script, paste it and name it "${BRIDGE_SCRIPT_NAME}".`,
            ),
          )
        }
      />

      <Text style={[Type.headline, { color: c.text, marginTop: 14 }]}>Ne Alayım → GENIUS</Text>
      <BridgeNote
        text={L(
          "Ne Alayım'da Aldım / lotları güncelle dediğinde değişiklik USD Getiri'yle aynı anda GENIUS'a da işlenir: GENIUS açılır, alış ya da satışı seçili portföye ekler.",
          'When you update lots in Ne Alayım, the change is sent to GENIUS at the same time as USD Getiri: GENIUS opens and adds the buy or sale to the selected portfolio.',
        )}
      />
      <BridgeNote
        text={L(
          "2) Bağlantıyı kaydet: Scriptable bir an açılır, GENIUS'un adresini saklar ve geri döner.",
          "2) Save the link: Scriptable opens briefly, stores GENIUS's address and returns.",
        )}
      />
      <BridgeButton label={L("Bağlantıyı Scriptable'a kaydet", 'Save link to Scriptable')} onPress={saveLink} />
      <BridgeNote
        text={L(
          '3) "Ne Alayım ekini kopyala"ya bas. Scriptable\'da Ne Alayım scriptini (Portföy Dengeleme) düzenlemek için aç, kodun en altına in, son satırın altına yapıştır ve kaydet. Başka hiçbir yere dokunmana gerek yok.',
          '3) Tap "Copy Ne Alayım add-on". In Scriptable, open the Ne Alayım script for editing, scroll to the very end, paste below the last line and save. Nothing else needs to change.',
        )}
      />
      <BridgeButton
        label={L('Ne Alayım ekini kopyala', 'Copy Ne Alayım add-on')}
        onPress={() =>
          copy(
            NE_ALAYIM_SNIPPET,
            L(
              'Ne Alayım scriptinin en altına, son satırın altına yapıştır ve kaydet.',
              'Paste it at the very end of the Ne Alayım script, below the last line, and save.',
            ),
          )
        }
      />

      <Text style={[Type.headline, { color: c.text, marginTop: 14 }]}>
        {L('GENIUS → Ne Alayım ve USD Getiri', 'GENIUS → Ne Alayım and USD Getiri')}
      </Text>
      <BridgeNote
        text={L(
          "Açıkken GENIUS'ta kaydettiğin BIST, ABD, BES ve altın (XAUT) alım/satımları Ne Alayım'a ve USD Getiri'ye de işlenir.",
          'When on, BIST, US, pension fund and gold (XAUT) trades you save in GENIUS are also sent to Ne Alayım and USD Getiri.',
        )}
      />
      <View style={styles.switchRow}>
        <Text style={[Type.body, { color: c.text, flex: 1 }]}>
          {L("GENIUS'taki işlemleri Scriptable'a da işle", 'Send GENIUS trades to Scriptable too')}
        </Text>
        <Switch
          value={on}
          onValueChange={(v) => {
            setOn(v);
            saveBridgeEnabled(v).catch(() => {});
          }}
          trackColor={{ true: c.tint }}
          thumbColor="#FFFFFF"
          accessibilityLabel={L("GENIUS'taki işlemleri Scriptable'a da işle", 'Send GENIUS trades to Scriptable too')}
        />
      </View>
      <Text style={[Type.subhead, styles.stepText, { color: c.textTertiary }]}>
        {L(
          "Yalnız yeni alım ve satımlar gönderilir; düzenlenen ya da silinen işlemleri öbür tarafta elle düzeltmen gerekir. Bağlantı GENIUS güncellense de değişmez; Ne Alayım'dan gelmezse 2. adımı bir kez tekrarla.",
          'Only new buys and sales are sent; fix edited or deleted transactions on the other side by hand. The link stays the same when GENIUS updates; if trades from Ne Alayım stop arriving, repeat step 2 once.',
        )}
      </Text>
    </View>
  );
}

function BridgeButton({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.ghost, { backgroundColor: c.tintSoft, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={[Type.bodyStrong, { color: c.text }]}>{label}</Text>
    </Pressable>
  );
}

function BridgeNote({ text }: { text: string }) {
  const c = useColors();
  return <Text style={[Type.subhead, styles.stepText, { color: c.textSecondary }]}>{text}</Text>;
}

function Step({ n, title, children, last }: { n: number; title: string; children: ReactNode; last?: boolean }) {
  const c = useColors();
  return (
    <View style={styles.step}>
      <View style={styles.rail}>
        <View style={[styles.num, { backgroundColor: c.tint }]}>
          <Text style={[Type.bodyStrong, { color: c.tintText, fontSize: 14 }]}>{n}</Text>
        </View>
        {!last && <View style={[styles.railLine, { backgroundColor: c.border }]} />}
      </View>
      <View style={styles.stepBody}>
        <Text style={[Type.headline, { color: c.text }]}>{title}</Text>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 56 },
  step: { flexDirection: 'row', gap: 12, marginTop: 18 },
  rail: { alignItems: 'center', width: 28 },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  railLine: { width: 2, flex: 1, marginTop: 6, marginBottom: -12, borderRadius: 1 },
  stepBody: { flex: 1, gap: 6, paddingTop: 3 },
  stepText: { fontSize: 13, lineHeight: 19 },
  ghost: {
    alignSelf: 'flex-start',
    borderRadius: Radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 9,
    marginTop: 4,
  },
  preview: { borderRadius: Radius.lg, padding: 16, marginTop: 24 },
  previewHead: { marginTop: 16, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  switchRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 10 },
  line: { fontSize: 12.5, lineHeight: 18, marginBottom: 4 },
  actions: { marginTop: 18, gap: 12, alignItems: 'stretch' },
  replace: { textAlign: 'center', fontSize: 15 },
});
