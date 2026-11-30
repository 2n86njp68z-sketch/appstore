import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { LOCKUP_VIEWBOX, lockupSvg, MASCOT_COLORS } from '@/components/mascot-art';
import { useColors } from '@/constants/theme';

/**
 * Uygulamanın tam logosu: pirinç madalyon içinde bilge yatırımcı karakteri, altında GENIUS yazısı.
 * Yazı gündüz mürekkep, gece krem renginde.
 */
export function GeniusMark({ width = 150 }: { width?: number }) {
  const c = useColors();
  const xml = lockupSvg({ fg: c.text, accent: c.accent, disc: MASCOT_COLORS.BRASS });
  const height = (width * LOCKUP_VIEWBOX.height) / LOCKUP_VIEWBOX.width;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="GENIUS logosu">
      <SvgXml xml={xml} width={width} height={height} />
    </View>
  );
}
