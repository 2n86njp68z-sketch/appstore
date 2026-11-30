import { View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { LOGO_ACCENT, LOGO_ASPECT, LOGO_FG, LOGO_SKEW, LOGO_VIEWBOX } from '@/components/genius-logo-paths';
import { useColors } from '@/constants/theme';

/**
 * GENIUS logosu: hafif italik, kalın harfler mürekkep renginde; G'nin çubuğu ve yukarı ok şeklindeki I
 * pirinç (accent) renginde.
 */
export function GeniusLogo({ height = 28 }: { height?: number }) {
  const c = useColors();
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="GENIUS" style={{ paddingHorizontal: 4 }}>
      <Svg width={height * LOGO_ASPECT} height={height} viewBox={LOGO_VIEWBOX}>
        <G transform={`skewX(${LOGO_SKEW})`}>
          <Path d={LOGO_FG} fill={c.text} />
          <Path d={LOGO_ACCENT} fill={c.accent} />
        </G>
      </Svg>
    </View>
  );
}
