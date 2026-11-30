import { useId, type ReactNode } from 'react';
import { Platform, Text, View } from 'react-native';

import { CompanyLogo } from '@/components/company-logo';
import { Font, useColors } from '@/constants/theme';
import { assetCurrency, commodityInfo, isTryCash, kindInfo, type CommodityLook } from '@/lib/assets';
import { stockInfo } from '@/lib/markets';
import Svg, { Circle, ClipPath, Defs, G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';

import type { AssetKind } from '@/lib/types';

/*
 * Yuvarlak simgeler (bayraklar, külçeler, harf rozetleri). Hepsi 100×100 alanda çizilir ve
 * daireye kırpılır; böylece her boyutta keskin görünür.
 */

function starPoints(cx: number, cy: number, r: number, rotation = -Math.PI / 2): string {
  const pts: string[] = [];
  for (let k = 0; k < 10; k++) {
    const a = rotation + (k * Math.PI) / 5;
    const rad = k % 2 === 0 ? r : r * 0.382;
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

/** Daireye kırpılmış 100×100 çizim alanı. */
function Round({ size, children, label }: { size: number; children: ReactNode; label?: string }) {
  const id = 'c' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel={label}>
      <Defs>
        <ClipPath id={id}>
          <Circle cx={50} cy={50} r={50} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${id})`}>{children}</G>
    </Svg>
  );
}

function TurkeyFlag() {
  // Resmi oranlar (bayrak yüksekliği G): dış ay çapı G/2, iç ay çapı 0,4G, aralarındaki kayma G/16,
  // yıldız çapı G/4. Ay-yıldız dairenin ortasına gelecek şekilde ölçeklendi.
  const s = 50 / 23000;
  const x = (v: number) => 50 + (v - 35500) * s;
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill="#E30A17" />
      <Circle cx={x(30000)} cy={50} r={15000 * s} fill="#FFFFFF" />
      <Circle cx={x(33750)} cy={50} r={12000 * s} fill="#E30A17" />
      <Polygon points={starPoints(x(49250), 50, 7500 * s, Math.PI)} fill="#FFFFFF" />
    </>
  );
}

function UsaFlag() {
  const h = 100 / 13;
  const stars: ReactNode[] = [];
  for (let row = 0; row < 5; row++) {
    const cols = row % 2 === 0 ? 5 : 4;
    for (let col = 0; col < cols; col++) {
      const cx = (row % 2 === 0 ? 7 : 12) + col * 10;
      const cy = 8 + row * 9.5;
      stars.push(<Polygon key={`${row}-${col}`} points={starPoints(cx, cy, 3)} fill="#FFFFFF" />);
    }
  }
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill="#FFFFFF" />
      {Array.from({ length: 7 }, (_, i) => (
        <Rect key={i} x={0} y={i * 2 * h} width={100} height={h} fill="#B22234" />
      ))}
      <Rect x={0} y={0} width={54} height={7 * h} fill="#3C3B6E" />
      {stars}
    </>
  );
}

function EuFlag() {
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill="#003399" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i * Math.PI) / 6;
        return <Polygon key={i} points={starPoints(50 + 30 * Math.sin(a), 50 - 30 * Math.cos(a), 6)} fill="#FFCC00" />;
      })}
    </>
  );
}

function UkFlag() {
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill="#012169" />
      <Line x1={0} y1={0} x2={100} y2={100} stroke="#FFFFFF" strokeWidth={20} />
      <Line x1={100} y1={0} x2={0} y2={100} stroke="#FFFFFF" strokeWidth={20} />
      <Line x1={0} y1={0} x2={100} y2={100} stroke="#C8102E" strokeWidth={7} />
      <Line x1={100} y1={0} x2={0} y2={100} stroke="#C8102E" strokeWidth={7} />
      <Rect x={0} y={35} width={100} height={30} fill="#FFFFFF" />
      <Rect x={35} y={0} width={30} height={100} fill="#FFFFFF" />
      <Rect x={0} y={41} width={100} height={18} fill="#C8102E" />
      <Rect x={41} y={0} width={18} height={100} fill="#C8102E" />
    </>
  );
}

function SwissFlag() {
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill="#DA291C" />
      <Rect x={40} y={20} width={20} height={60} fill="#FFFFFF" />
      <Rect x={20} y={40} width={60} height={20} fill="#FFFFFF" />
    </>
  );
}

/*
 * Emtia simgeleri: koyu zemin üstünde düz renkli, üç boyutlu külçeler (ön, üst ve yan yüz). Tek varlıkta
 * ön yüzünde element simgesi olan tek büyük külçe, Emtia bölümünde üç külçelik yığın.
 */
const METALS = {
  gold: { top: '#FBE08A', front: '#EDB93F', side: '#D29A24', edge: '#8F5E0E', shine: '#FFF3C4', bg: '#3A2A14' },
  silver: { top: '#F7F8FA', front: '#CDD2D8', side: '#AEB5BE', edge: '#5F6771', shine: '#FFFFFF', bg: '#3B424A' },
  platinum: { top: '#EAF0F7', front: '#B9C8D9', side: '#98AAC0', edge: '#46597A', shine: '#FFFFFF', bg: '#1F2D44' },
  palladium: { top: '#F3EEE8', front: '#D2C6BA', side: '#B5A698', edge: '#6E5F52', shine: '#FFFFFF', bg: '#43352B' },
} as const;
type Metal = keyof typeof METALS;
const METAL_SYMBOL: Record<Metal, string> = { gold: 'Au', silver: 'Ag', platinum: 'Pt', palladium: 'Pd' };

const SVG_FONT = Platform.select({ ios: 'Helvetica', android: 'sans-serif', default: 'Arial, Helvetica, sans-serif' });

/** Bilinmeyen kodlar için düz zemin üstünde harf. */
function Glyph({ bg, text, fontSize = 52 }: { bg: string; text: string; fontSize?: number }) {
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill={bg} />
      <SvgText
        x={50}
        y={50 + fontSize * 0.35}
        fontSize={fontSize}
        fontFamily={SVG_FONT}
        fontWeight="700"
        fill="#FFFFFF"
        textAnchor="middle">
        {text}
      </SvgText>
    </>
  );
}

/** Bir külçe: cx ortası, b alt kenarı, w alt genişliği, h ön yüz yüksekliği, d üst yüz derinliği. */
function Ingot({
  metal,
  cx,
  b,
  w,
  h,
  d,
  stroke,
  symbol,
}: {
  metal: Metal;
  cx: number;
  b: number;
  w: number;
  h: number;
  d: number;
  stroke: number;
  symbol?: boolean;
}) {
  const m = METALS[metal];
  const t = w * 0.7;
  const fl = cx - w / 2;
  const fr = cx + w / 2;
  const tl = cx - t / 2;
  const tr = cx + t / 2;
  const inset = d * 0.55;
  return (
    <G>
      <Polygon
        points={`${tl},${b - h} ${tr},${b - h} ${tr - inset},${b - h - d} ${tl + inset},${b - h - d}`}
        fill={m.top}
        stroke={m.edge}
        strokeWidth={stroke}
        strokeLinejoin="round"
      />
      <Polygon
        points={`${fl},${b} ${fr},${b} ${tr},${b - h} ${tl},${b - h}`}
        fill={m.front}
        stroke={m.edge}
        strokeWidth={stroke}
        strokeLinejoin="round"
      />
      <Polygon points={`${fr},${b} ${tr},${b - h} ${tr - w * 0.1},${b - h} ${fr - w * 0.17},${b}`} fill={m.side} />
      <Path
        d={`M${tl + inset + 1} ${b - h - d * 0.6} L${tr - w * 0.2} ${b - h - d * 0.6}`}
        stroke={m.shine}
        strokeWidth={stroke * 1.1}
        strokeLinecap="round"
      />
      {symbol && (
        <SvgText
          x={cx - 3}
          y={b - h * 0.27}
          fontSize={h * 0.58}
          fontFamily={SVG_FONT}
          fontWeight="700"
          fill={m.edge}
          textAnchor="middle">
          {METAL_SYMBOL[metal]}
        </SvgText>
      )}
    </G>
  );
}

/** Tek varlık: ön yüzünde element simgesi olan büyük külçe. */
function MetalIngot({ metal }: { metal: Metal }) {
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill={METALS[metal].bg} />
      <Ingot metal={metal} cx={47} b={71} w={76} h={30} d={10} stroke={2.4} symbol />
    </>
  );
}

/** Emtia bölümü: üç külçelik yığın. */
function BullionStack({ metal = 'gold' }: { metal?: Metal }) {
  const bar = { metal, w: 34, h: 13, d: 4.5, stroke: 1.6 } as const;
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill={METALS[metal].bg} />
      <G transform="translate(50 56) scale(1.22) translate(-50 -56)">
        <Ingot {...bar} cx={31} b={72} />
        <Ingot {...bar} cx={69} b={72} />
        <Ingot {...bar} cx={50} b={54.5} />
      </G>
    </>
  );
}

/** Brent petrol: kehribar zemin üstünde parlak siyah damla. */
function OilDrop() {
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill="#D98A2B" />
      <G transform="translate(-4 -3)">
        <Path d="M50 17 C50 17 26 45 26 61 C26 75 37 85 50 85 C63 85 74 75 74 61 C74 45 50 17 50 17 Z" fill="#1B1714" />
        <Path
          d="M37 62 C37 54 41 47 45 42"
          stroke="#FFFFFF"
          strokeOpacity={0.6}
          strokeWidth={5}
          strokeLinecap="round"
          fill="none"
        />
        <Circle cx={38} cy={70} r={2.6} fill="#FFFFFF" fillOpacity={0.6} />
      </G>
    </>
  );
}

/** Emtia simgesi: külçe ya da petrol damlası. */
export function CommodityArt({ look }: { look: CommodityLook }) {
  return look === 'oil' ? <OilDrop /> : <MetalIngot metal={look} />;
}

/** Bitcoin: turuncu zemin üstünde çizilmiş ₿ (yazı tipine bağlı değil). */
function CryptoMark() {
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill="#F7931A" />
      <G transform="rotate(14 50 50)" fill="#FFFFFF">
        <Rect x={42} y={20} width={5} height={10} rx={1} />
        <Rect x={53} y={20} width={5} height={10} rx={1} />
        <Rect x={42} y={70} width={5} height={10} rx={1} />
        <Rect x={53} y={70} width={5} height={10} rx={1} />
        <Path
          fillRule="evenodd"
          d="M35 28 L56 28 C66 28 71 33 71 40 C71 45 68 48.5 64 49.5 C69 50.5 73 54.5 73 60.5 C73 68 67 73 57 73 L35 73 L35 67 L40 67 L40 34 L35 34 Z M48 35 L48 47 L55 47 C60 47 63 45 63 41 C63 37 60 35 55 35 Z M48 54 L48 66 L56 66 C61.5 66 65 64 65 60 C65 56 61.5 54 56 54 Z"
        />
      </G>
    </>
  );
}

/* Bölüm işaretleri: türün renginde zemin, beyaz düz çizim. */
const WHITE_LINE = {
  stroke: '#FFFFFF',
  strokeWidth: 6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  fill: 'none',
} as const;

/** Yatırım fonu: pasta grafik. */
function FundGlyph({ bg }: { bg: string }) {
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill={bg} />
      <Path d="M47 27 A24 24 0 1 0 71 51 L47 51 Z" fill="#FFFFFF" />
      <Path d="M54 22 A24 24 0 0 1 76 44 L54 44 Z" fill="#FFFFFF" fillOpacity={0.6} />
    </>
  );
}

/** Emeklilik (BES): şemsiye. */
function BesGlyph({ bg }: { bg: string }) {
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill={bg} />
      <Path d="M22 50 A28 26 0 0 1 78 50 Q71 45 64 50 Q57 45 50 50 Q43 45 36 50 Q29 45 22 50 Z" fill="#FFFFFF" />
      <Path d="M50 50 L50 72 Q50 79 43 79 Q37 79 37 73" {...WHITE_LINE} />
      <Path d="M50 21 L50 25" {...WHITE_LINE} />
    </>
  );
}

/** Tahvil (eurobond): mühürlü belge. */
function BondGlyph({ bg }: { bg: string }) {
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill={bg} />
      <Path d="M28 24 L64 24 L74 34 L74 76 L28 76 Z" fill="#FFFFFF" />
      <Path d="M64 24 L64 34 L74 34" fill="#FFFFFF" fillOpacity={0.6} />
      <Path d="M37 38 L58 38 M37 47 L64 47 M37 56 L52 56" stroke={bg} strokeWidth={4.5} strokeLinecap="round" />
      <Circle cx={62} cy={64} r={8} fill={bg} />
    </>
  );
}

/** Borsa yatırım fonu (ETF): üst üste katmanlar (sepet). */
function EtfGlyph({ bg }: { bg: string }) {
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill={bg} />
      <Path d="M50 26 L76 39 L50 52 L24 39 Z" fill="#FFFFFF" />
      <Path d="M24 50 L50 63 L76 50" {...WHITE_LINE} strokeOpacity={0.8} />
      <Path d="M24 61 L50 74 L76 61" {...WHITE_LINE} strokeOpacity={0.6} />
    </>
  );
}

/** Diğer varlıklar (mevduat, elle girilenler): evrak çantası. */
function OtherGlyph({ bg }: { bg: string }) {
  return (
    <>
      <Rect x={0} y={0} width={100} height={100} fill={bg} />
      <Rect x={24} y={36} width={52} height={38} rx={6} fill="#FFFFFF" />
      <Path d="M40 36 L40 30 Q40 26 44 26 L56 26 Q60 26 60 30 L60 36" {...WHITE_LINE} />
      <Path d="M24 52 L76 52" stroke={bg} strokeWidth={4} />
    </>
  );
}

const FLAGS: Record<string, () => ReactNode> = {
  TR: TurkeyFlag,
  USD: UsaFlag,
  EUR: EuFlag,
  GBP: UkFlag,
  CHF: SwissFlag,
};

/** Tek bir bayrak simgesi. code: TR, USD, EUR, GBP, CHF */
export function FlagIcon({ code, size }: { code: string; size: number }) {
  const Flag = FLAGS[code];
  return <Round size={size}>{Flag ? <Flag /> : <Glyph bg="#8A8175" text={code.slice(0, 1)} />}</Round>;
}

/** Karşılaştır bölümü simgesi: koyu daire üstünde iki ayrı getiri çizgisi. */
export function CompareMark({ size }: { size: number }) {
  return (
    <Round size={size} label="Karşılaştır">
      <Rect x={0} y={0} width={100} height={100} fill="#3A3631" />
      <Path
        d="M22 70 L40 52 L54 60 L78 32"
        stroke="#FFFFFF"
        strokeWidth={8}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M22 78 L42 68 L58 72 L78 56"
        stroke="#FFFFFF"
        strokeOpacity={0.55}
        strokeWidth={8}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Round>
  );
}

/** TradingView'deki döviz çiftleri gibi: büyük bayrak ve sağ altta küçük ikinci bayrak. */
export function PairIcon({ main, second, size }: { main: string; second: string; size: number }) {
  const c = useColors();
  const small = Math.round(size * 0.5);
  return (
    <View style={{ width: size, height: size }}>
      <FlagIcon code={main} size={Math.round(size * 0.86)} />
      <View
        style={{
          position: 'absolute',
          right: -1,
          bottom: -1,
          borderRadius: small,
          borderWidth: 1.5,
          borderColor: c.background,
        }}>
        <FlagIcon code={second} size={small} />
      </View>
    </View>
  );
}

/**
 * Sağ altında küçük bayrak rozeti olan yuvarlak simge (TradingView'deki gibi: neyin, hangi para birimi ya da
 * ülkede olduğu). Rozet çok küçük boyutlarda gösterilmez.
 */
function Badged({ size, badge, children }: { size: number; badge?: string; children: ReactNode }) {
  const c = useColors();
  if (!badge || size < 24) return <Round size={size}>{children}</Round>;
  const small = Math.round(size * 0.4);
  return (
    <View style={{ width: size, height: size }}>
      <Round size={Math.round(size * 0.94)}>{children}</Round>
      <View
        style={{
          position: 'absolute',
          right: -1,
          bottom: -1,
          borderRadius: small,
          borderWidth: 1.5,
          borderColor: c.background,
        }}>
        <FlagIcon code={badge} size={small} />
      </View>
    </View>
  );
}

/**
 * Varlık türü simgesi: hisselerde ülke bayrağı; fon, BES, eurobond ve ETF'de kendi işareti ve ülke rozeti;
 * emtiada külçe yığını, kriptoda bitcoin.
 */
export function CategoryIcon({ kind, size }: { kind: AssetKind; size: number }) {
  const bg = kindInfo(kind).color;
  switch (kind) {
    case 'bist':
      return <FlagIcon code="TR" size={size} />;
    case 'us':
      return <FlagIcon code="USD" size={size} />;
    case 'metal':
      return (
        <Round size={size}>
          <BullionStack />
        </Round>
      );
    case 'crypto':
      return (
        <Round size={size}>
          <CryptoMark />
        </Round>
      );
    // Nakit: Türk lirası ve döviz
    case 'fx':
      return <PairIcon main="TR" second="USD" size={size} />;
    case 'etf':
      return (
        <Badged size={size} badge="USD">
          <EtfGlyph bg={bg} />
        </Badged>
      );
    case 'fund':
      return (
        <Badged size={size} badge="TR">
          <FundGlyph bg={bg} />
        </Badged>
      );
    case 'bes':
      return (
        <Badged size={size} badge="TR">
          <BesGlyph bg={bg} />
        </Badged>
      );
    // T.C. Hazine'nin döviz cinsinden tahvilleri
    case 'eurobond':
      return (
        <Badged size={size} badge="TR">
          <BondGlyph bg={bg} />
        </Badged>
      );
    case 'other':
      return (
        <Round size={size}>
          <OtherGlyph bg={bg} />
        </Round>
      );
  }
}

/**
 * Tek bir varlığın simgesi. Emtiada külçe ya da petrol (para birimi rozetiyle), dövizlerde bayrak; hisse ve kriptolarda
 * dilim rengiyle harf rozeti.
 */
export function AssetIcon({
  kind,
  symbol,
  label,
  color,
  size,
  ring,
}: {
  kind: AssetKind;
  symbol: string;
  label: string;
  color: string;
  size: number;
  /** Logo/bayrak/külçe simgelerinin etrafına dilim rengiyle halka çizer. */
  ring?: boolean;
}) {
  const info = stockInfo(kind, symbol);
  const website = info?.website;
  const logoUrl = info?.logo;
  const logo = website != null || logoUrl != null;
  const commodity = kind === 'metal' ? commodityInfo(symbol) : undefined;
  // Eurobond: Türk bayrağı ve sağ altta döviz cinsinin bayrağı (USD/EUR)
  const bond = kind === 'eurobond';
  // Türk lirası nakit: yalnız Türk bayrağı
  if (isTryCash(kind, symbol)) {
    return ring ? (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 2,
          borderColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <FlagIcon code="TR" size={size - 7} />
      </View>
    ) : (
      <FlagIcon code="TR" size={size} />
    );
  }
  const pictured = logo || commodity != null || bond || (kind === 'fx' && FLAGS[symbol] != null);
  if (pictured) {
    const inner = ring ? size - 7 : size;
    const icon = logo ? (
      <CompanyLogo website={website} logoUrl={logoUrl} label={label} color={color} size={inner} />
    ) : commodity ? (
      <Badged size={inner} badge={commodity.currency === 'TRY' ? 'TR' : 'USD'}>
        <CommodityArt look={commodity.look} />
      </Badged>
    ) : bond ? (
      <PairIcon main="TR" second={assetCurrency(kind, symbol)} size={inner} />
    ) : (
      <PairIcon main={symbol} second="TR" size={inner} />
    );
    if (!ring) return icon;
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 2,
          borderColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {icon}
      </View>
    );
  }
  const letter = (label.match(/[A-Za-z0-9ÇĞİÖŞÜçğıöşü]/)?.[0] ?? '?').toLocaleUpperCase('tr-TR');
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ color: '#FFFFFF', fontSize: size * 0.44, fontFamily: Font.bold }}>{letter}</Text>
    </View>
  );
}
