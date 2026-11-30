import { View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { LOGO_ACCENT, LOGO_FG, LOGO_SKEW, LOGO_VIEWBOX } from '@/components/genius-logo-paths';
import { useColors } from '@/constants/theme';

/** Yazının eğimi (derece): sol alttan sağ üste hafifçe yükselir. */
export const WORDMARK_TILT = -4;

// Çizim alanı dönmüş yazıyı tam içine alacak kadar büyütülür.
const [VX, VY, VW, VH] = LOGO_VIEWBOX.split(' ').map(Number);
const RAD = (Math.abs(WORDMARK_TILT) * Math.PI) / 180;
const BOX_W = VW * Math.cos(RAD) + VH * Math.sin(RAD);
const BOX_H = VW * Math.sin(RAD) + VH * Math.cos(RAD);
const CX = VX + VW / 2;
const CY = VY + VH / 2;
const TILTED_VIEWBOX = `${CX - BOX_W / 2} ${CY - BOX_H / 2} ${BOX_W} ${BOX_H}`;

/**
 * GENIUS logosu: hafif italik, kalın harfler mürekkep renginde; G'nin çubuğu ve yukarı ok şeklindeki I
 * pirinç (accent) renginde. Bütün yazı hafifçe yukarı doğru eğik. height: harflerin yüksekliği.
 */
export function GeniusLogo({ height = 26 }: { height?: number }) {
  const c = useColors();
  const scale = height / VH;
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="GENIUS" style={{ paddingHorizontal: 4 }}>
      <Svg width={BOX_W * scale} height={BOX_H * scale} viewBox={TILTED_VIEWBOX}>
        <G transform={`translate(${CX} ${CY}) rotate(${WORDMARK_TILT}) translate(${-CX} ${-CY})`}>
          <G transform={`skewX(${LOGO_SKEW})`}>
            <Path d={LOGO_FG} fill={c.text} />
            <Path d={LOGO_ACCENT} fill={c.accent} />
          </G>
        </G>
      </Svg>
    </View>
  );
}
