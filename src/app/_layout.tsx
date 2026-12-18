// Yalnız kullanılan kalınlıklar (paket kökünden almak 7 kalınlığın hepsini uygulamaya ekler).
import { IBMPlexSans_400Regular } from '@expo-google-fonts/ibm-plex-sans/400Regular';
import { IBMPlexSans_500Medium } from '@expo-google-fonts/ibm-plex-sans/500Medium';
import { IBMPlexSans_600SemiBold } from '@expo-google-fonts/ibm-plex-sans/600SemiBold';
import { IBMPlexSans_700Bold } from '@expo-google-fonts/ibm-plex-sans/700Bold';
import { IBMPlexSerif_400Regular } from '@expo-google-fonts/ibm-plex-serif/400Regular';
import { IBMPlexSerif_500Medium } from '@expo-google-fonts/ibm-plex-serif/500Medium';
import { IBMPlexSerif_600SemiBold } from '@expo-google-fonts/ibm-plex-serif/600SemiBold';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { NeAlayimListener } from '@/components/ne-alayim-sync';
import { OtaUpdates } from '@/components/ota-updates';
import { GeniusLogo } from '@/components/genius-logo';
import { Colors, Font } from '@/constants/theme';
import { LangProvider, useLang } from '@/context/lang-context';
import { PrivacyProvider, usePrivacy } from '@/context/privacy-context';
import { PortfolioProvider } from '@/context/portfolio-context';
import { L } from '@/lib/i18n';
// Fiyat alarmı arka plan görevi uygulama açılırken tanımlanmalı
import '@/lib/alert-task';

// Yazı tipi yüklenene kadar açılış ekranı kalsın.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  return (
    <LangProvider>
      <PrivacyProvider>
        <AppLayout />
      </PrivacyProvider>
    </LangProvider>
  );
}

function AppLayout() {
  const { lang, loaded: langLoaded } = useLang();
  const { masked, loaded: privacyLoaded } = usePrivacy();
  const scheme = useColorScheme();
  const [fontsLoaded, fontError] = useFonts({
    IBMPlexSans_400Regular,
    IBMPlexSans_500Medium,
    IBMPlexSans_600SemiBold,
    IBMPlexSans_700Bold,
    IBMPlexSerif_400Regular,
    IBMPlexSerif_500Medium,
    IBMPlexSerif_600SemiBold,
  });
  const ready = (fontsLoaded || fontError != null) && langLoaded && privacyLoaded;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return null;

  const dark = scheme === 'dark';
  const c = Colors[dark ? 'dark' : 'light'];
  const base = dark ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: {
      ...base.colors,
      background: c.background,
      card: c.background,
      text: c.text,
      primary: c.link,
      border: c.border,
    },
    fonts: {
      regular: { fontFamily: Font.regular, fontWeight: '400' as const },
      medium: { fontFamily: Font.medium, fontWeight: '500' as const },
      bold: { fontFamily: Font.bold, fontWeight: '700' as const },
      heavy: { fontFamily: Font.extrabold, fontWeight: '800' as const },
    },
  };

  return (
    <PortfolioProvider>
      {/* Ne Alayım'dan gelen bağlantılar hangi sayfa açılırsa açılsın işlenir */}
      <NeAlayimListener />
      <OtaUpdates />
      <ThemeProvider value={theme}>
        <Stack
          // Dil ya da gizleme değişince ekranlar yeniden kurulur (tutarlar yeni biçimle yazılır)
          key={`${lang}${masked ? '-gizli' : ''}`}
          screenOptions={{
            headerBackTitle: L('Geri', 'Back'),
            // Başlık saydam olmasın: iOS 26'da içerik başlığın altına girip üstteki öğeler (arama, ilk satırlar)
            // görünmez ve dokunulamaz hale geliyordu.
            headerTransparent: false,
            headerStyle: { backgroundColor: c.background },
            headerShadowVisible: false,
            headerTitleStyle: { fontFamily: Font.serif, fontSize: 18 },
            headerLargeTitleStyle: { fontFamily: Font.serif },
            headerBackTitleStyle: { fontFamily: Font.medium },
            contentStyle: { backgroundColor: c.background },
          }}>
          <Stack.Screen name="index" options={{ title: 'GENIUS', headerTitle: () => <GeniusLogo /> }} />
          <Stack.Screen name="add" options={{ title: L('İşlem Ekle', 'Add Transaction'), presentation: 'modal' }} />
          <Stack.Screen name="markets" options={{ title: L('Ekle', 'Add'), presentation: 'modal' }} />
          <Stack.Screen name="scriptable-sync" options={{ title: L("Ne Alayım'dan", 'From Ne Alayım') }} />
          <Stack.Screen name="compare" options={{ title: L('Portföy karşılaştırması', 'Portfolio comparison') }} />
          <Stack.Screen name="grafik" options={{ title: L('Karşılaştır', 'Compare'), presentation: 'modal' }} />
          <Stack.Screen name="asset/[key]" options={{ title: '' }} />
          <Stack.Screen name="settings" options={{ title: L('Ayarlar', 'Settings') }} />
          <Stack.Screen name="rebalance" options={{ title: L('Ne alayım?', 'What to buy?') }} />
          <Stack.Screen
            name="import-scriptable"
            options={{ title: L("Scriptable'dan aktar", 'Import from Scriptable') }}
          />
          <Stack.Screen name="alerts" options={{ title: L('Fiyat alarmları', 'Price alerts') }} />
          <Stack.Screen name="portfolios" options={{ title: L('Portföyler', 'Portfolios') }} />
          <Stack.Screen name="about" options={{ title: L('Hakkında', 'About') }} />
          <Stack.Screen name="privacy" options={{ title: L('Gizlilik politikası', 'Privacy policy') }} />
        </Stack>
        <StatusBar style="auto" />
      </ThemeProvider>
    </PortfolioProvider>
  );
}
