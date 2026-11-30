import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { ICONS, LineIcon, SettingsRow, settingsStyles } from '@/components/settings-row';
import { Type, useColors } from '@/constants/theme';
import { usePortfolio } from '@/context/portfolio-context';
import { backupFileName, parseBackup } from '@/lib/backup';
import { pickBackupFile, shareBackupFile } from '@/lib/backup-io';
import { confirmAsync, notify } from '@/lib/dialog';
import { formatTrDate } from '@/lib/format';
import { L } from '@/lib/i18n';

export default function SettingsScreen() {
  const c = useColors();
  const { allTransactions: transactions, exportBackup, importBackup } = usePortfolio();
  const [busy, setBusy] = useState(false);

  const doExport = async () => {
    if (transactions.length === 0)
      return notify(L('Yedek', 'Backup'), L('Portföyünde henüz işlem yok.', 'Your portfolio has no transactions yet.'));
    setBusy(true);
    try {
      await shareBackupFile(exportBackup(), backupFileName());
    } catch (e) {
      notify(L('Yedek alınamadı', 'Backup failed'), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const doImport = async (mode: 'replace' | 'merge') => {
    setBusy(true);
    try {
      const text = await pickBackupFile();
      if (text == null) return;
      const parsed = parseBackup(text);
      if (!parsed.ok) return notify(L('Geri yüklenemedi', 'Restore failed'), parsed.error);
      const n = parsed.data.transactions.length;
      const when = parsed.data.exportedAt ? ` (${formatTrDate(parsed.data.exportedAt.slice(0, 10))})` : '';
      const ok =
        mode === 'replace'
          ? await confirmAsync(
              L('Yedekten geri yükle', 'Restore from backup'),
              L(
                `Yedekte ${n} işlem var${when}. Şu anki ${transactions.length} işlem silinip yedektekiler yüklenecek.`,
                `The backup has ${n} transactions${when}. Your current ${transactions.length} transactions will be replaced.`,
              ),
              L('Geri yükle', 'Restore'),
              true,
            )
          : await confirmAsync(
              L('Yedeği ekle', 'Merge backup'),
              L(
                `Yedekteki ${n} işlemden portföyünde olmayanlar eklenecek.`,
                `Transactions among the ${n} in the backup that are not in your portfolio will be added.`,
              ),
              L('Ekle', 'Add'),
            );
      if (!ok) return;
      importBackup(parsed.data, mode);
      notify(
        L('Tamam', 'Done'),
        L(
          `${n} işlem ${mode === 'replace' ? 'yüklendi' : 'birleştirildi'}.` +
            (parsed.skipped ? ` Okunamayan ${parsed.skipped} kayıt atlandı.` : ''),
          `${n} transactions ${mode === 'replace' ? 'restored' : 'merged'}.` +
            (parsed.skipped ? ` Skipped ${parsed.skipped} unreadable records.` : ''),
        ),
      );
    } catch (e) {
      notify(L('Geri yüklenemedi', 'Restore failed'), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: L('Ayarlar', 'Settings') }} />
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic">
        <Text style={[Type.overline, styles.section, { color: c.textSecondary }]}>{L('ARAÇLAR', 'TOOLS')}</Text>
        <View style={[settingsStyles.card, { backgroundColor: c.card }]}>
          <SettingsRow
            icon={<LineIcon d={ICONS.folder} />}
            title={L('Portföyler', 'Portfolios')}
            subtitle={L(
              'Hesaplarını ayrı tut (uzun vade, BES, çocuk hesabı…); ana sayfada aralarında geç',
              'Keep accounts apart (long term, pension, kids…) and switch between them on the home screen',
            )}
            onPress={() => router.push('/portfolios')}
          />
          <SettingsRow
            icon={<LineIcon d={ICONS.scale} />}
            title={L('Portföy dengeleme (Ne alayım?)', 'Rebalancing (What to buy?)')}
            subtitle={L(
              'Hedef oranlarına göre nakit ekle, dengele ya da nakit çek önerileri',
              'Suggestions to add cash, rebalance or withdraw based on your target weights',
            )}
            onPress={() => router.push('/rebalance')}
          />
          <SettingsRow
            icon={<LineIcon d={ICONS.bell} />}
            title={L('Fiyat alarmları', 'Price alerts')}
            subtitle={L(
              'Fiyat belirlediğin seviyenin üstüne çıkınca ya da altına inince bildirim',
              'Get notified when a price rises above or falls below your level',
            )}
            onPress={() => router.push('/alerts')}
          />
          <SettingsRow
            icon={<LineIcon d={ICONS.import} />}
            title={L("Scriptable'dan aktar", 'Import from Scriptable')}
            subtitle={L(
              "Ne Alayım ve USD Getiri'deki geçmişi al; GENIUS'taki alım-satımları onlara da işle",
              'Bring in history from Ne Alayım and USD Getiri; send GENIUS trades to them too',
            )}
            onPress={() => router.push('/import-scriptable')}
            last
          />
        </View>

        <Text style={[Type.overline, styles.section, { color: c.textSecondary }]}>{L('YEDEKLEME', 'BACKUP')}</Text>
        <View style={[settingsStyles.card, { backgroundColor: c.card }]}>
          <SettingsRow
            icon={<LineIcon d={ICONS.upload} />}
            title={L('Yedeği dışa aktar', 'Export backup')}
            subtitle={L(
              "İşlemlerini dosya olarak kaydet: Dosyalar'a (iCloud Drive), AirDrop ya da mesajla",
              'Save your transactions as a file: to Files (iCloud Drive), AirDrop or Messages',
            )}
            onPress={busy ? undefined : doExport}
          />
          <SettingsRow
            icon={<LineIcon d={ICONS.download} />}
            title={L('Yedekten geri yükle', 'Restore from backup')}
            subtitle={L(
              'Seçtiğin yedek şu anki işlemlerin yerine geçer',
              'The selected backup replaces your current transactions',
            )}
            onPress={busy ? undefined : () => doImport('replace')}
          />
          <SettingsRow
            icon={<LineIcon d={ICONS.merge} />}
            title={L('Yedeği ekle (birleştir)', 'Merge backup')}
            subtitle={L(
              'Yedekteki işlemlerden portföyünde olmayanları ekler',
              'Adds transactions from the backup that are not in your portfolio',
            )}
            onPress={busy ? undefined : () => doImport('merge')}
            last
          />
        </View>
        <Text style={[Type.subhead, styles.note, { color: c.textTertiary }]}>
          {L(
            'Veriler yalnızca bu cihazda duruyor. Uygulamayı silersen ya da telefon değiştirirsen kaybolmaması için ara sıra yedek al.',
            'Your data stays on this device only. Back up now and then so nothing is lost if you delete the app or change phones.',
          )}
        </Text>

        <Text style={[Type.overline, styles.section, { color: c.textSecondary }]}>{L('HAKKINDA', 'ABOUT')}</Text>
        <View style={[settingsStyles.card, { backgroundColor: c.card }]}>
          <SettingsRow
            icon={<LineIcon d={ICONS.info} />}
            title={L('Hakkında', 'About')}
            subtitle={L(
              'Sürüm, veri kaynakları, yatırım tavsiyesi değildir uyarısı',
              'Version, data sources, not-investment-advice notice',
            )}
            onPress={() => router.push('/about')}
          />
          <SettingsRow
            icon={<LineIcon d={ICONS.shield} />}
            title={L('Gizlilik politikası', 'Privacy policy')}
            subtitle={L('Hesap yok, veriler yalnızca cihazında', 'No account; data stays on your device')}
            onPress={() => router.push('/privacy')}
            last
          />
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
    paddingBottom: 48,
  },
  section: {
    marginTop: 12,
    marginBottom: 8,
    marginLeft: 6,
  },
  note: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 8,
    paddingHorizontal: 6,
  },
});
