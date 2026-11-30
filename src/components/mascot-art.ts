// Maskot: özgün "bilge yatırımcı" karakteri (gerçek bir kişiye dayanmaz). Uygulama simgesi
// (scripts/build-app-icons.mjs bu dosyadaki MASCOT_ART metnini okur) ve uygulama içi logo aynı çizimi kullanır.
// Çizim 400×400 kutuda; büst alttan kesiktir. Renkler {AD} yer tutucularıyla verilir.
import { LOGO_ACCENT, LOGO_FG, LOGO_SKEW, LOGO_VIEWBOX } from './genius-logo-paths';

export const MASCOT_COLORS = {
  INK: '#1C1A17',
  CREAM: '#F2EDE3',
  BRASS: '#D9A25B',
  NAVY: '#2E4A6B',
  SKIN: '#EDC7A2',
  SKIN2: '#DDB089',
  HAIR: '#F7F3EC',
  TERRA: '#C8553D',
};

export const MASCOT_ART = `
<path d="M40 440 C44 344 100 312 152 304 L248 304 C300 312 356 344 360 440 Z" fill="{NAVY}" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M170 300 L200 350 L230 300 Z" fill="{CREAM}" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M193 318 L207 318 L216 440 L184 440 Z" fill="{BRASS}" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M189 302 L211 302 L207 319 L193 319 Z" fill="{BRASS}" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M152 304 L178 352 L172 362 L192 440" stroke="{INK}" stroke-width="4.8999999999999995" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
<path d="M248 304 L222 352 L228 362 L208 440" stroke="{INK}" stroke-width="4.8999999999999995" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
<path d="M176 262 L176 304 L224 304 L224 262 Z" fill="{SKIN2}" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M150 112 C128 104 108 116 110 136 C94 142 90 164 100 178 C92 190 98 206 112 210 L150 196 Z" fill="{HAIR}" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M250 112 C272 104 292 116 290 136 C306 142 310 164 300 178 C308 190 302 206 288 210 L250 196 Z" fill="{HAIR}" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<ellipse cx="116" cy="206" rx="19" ry="25" fill="{SKIN}" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<ellipse cx="284" cy="206" rx="19" ry="25" fill="{SKIN}" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M200 88 C258 88 286 128 286 190 C286 254 250 292 200 292 C150 292 114 254 114 190 C114 128 142 88 200 88 Z" fill="{SKIN}" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M150 104 C164 80 206 72 232 84 C250 92 254 104 246 112 C236 104 220 100 206 104 C192 92 170 94 150 104 Z" fill="{HAIR}" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M176 134 C190 128 210 128 224 134" stroke="{INK}" stroke-width="4.8999999999999995" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
<path d="M184 148 C194 144 206 144 216 148" stroke="{INK}" stroke-width="4.8999999999999995" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
<path d="M142 162 C152 154 170 154 180 160" fill="none" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M220 160 C230 154 248 154 258 162" fill="none" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="162" cy="202" r="29" fill="#FFFFFF" fill-opacity="0.62" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="238" cy="202" r="29" fill="#FFFFFF" fill-opacity="0.62" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M190 200 C195 192 205 192 210 200" fill="none" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M133 198 L118 194" fill="none" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M267 198 L282 194" fill="none" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M146 200 L160 186 M152 212 L172 192" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round" fill="none"/>
<path d="M222 200 L236 186 M228 212 L248 192" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round" fill="none"/>
<path d="M128 214 L120 218 M130 222 L124 228" stroke="{INK}" stroke-width="4.8999999999999995" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
<path d="M272 214 L280 218 M270 222 L276 228" stroke="{INK}" stroke-width="4.8999999999999995" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
<path d="M200 212 C194 224 187 233 191 239 C196 243 206 242 210 238" fill="none" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="144" cy="246" r="13" fill="{TERRA}" fill-opacity="0.25"/>
<circle cx="256" cy="246" r="13" fill="{TERRA}" fill-opacity="0.25"/>
<path d="M178 271 C190 282 210 282 222 271" fill="none" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M200 252 C188 246 168 248 160 260 C170 266 188 264 200 258 C212 264 230 266 240 260 C232 248 212 246 200 252 Z" fill="{HAIR}" stroke="{INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
`;

/** GENIUS yazısının eğimi (derece): sol alttan sağ üste hafifçe yükselir. */
export const WORDMARK_TILT = -4;

/** Madalyon + GENIUS yazısı tek logo (viewBox 0 0 600 680). */
export const LOCKUP_VIEWBOX = { width: 600, height: 680 };

export function lockupSvg({ fg, accent, disc }: { fg: string; accent: string; disc: string }): string {
  const art = MASCOT_ART.replace(/\{(\w+)\}/g, (_, k: string) => MASCOT_COLORS[k as keyof typeof MASCOT_COLORS] ?? k);
  const [vx, vy, vw, vh] = LOGO_VIEWBOX.split(' ').map(Number);
  // Yazı madalyonun altında ortalanır ve kendi merkezi etrafında hafifçe döndürülür
  const ww = 320;
  const k = ww / vw;
  const wh = vh * k;
  const cy = 628;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 680">
<defs><clipPath id="genius-disc"><circle cx="300" cy="290" r="280"/></clipPath></defs>
<circle cx="300" cy="290" r="280" fill="${disc}"/>
<g clip-path="url(#genius-disc)"><g transform="translate(10 -25.5) scale(1.45)">${art}</g></g>
<g transform="translate(300 ${cy}) rotate(${WORDMARK_TILT}) translate(${-ww / 2} ${-wh / 2}) scale(${k}) translate(${-vx} ${-vy})"><g transform="skewX(${LOGO_SKEW})"><path d="${LOGO_FG}" fill="${fg}"/><path d="${LOGO_ACCENT}" fill="${accent}"/></g></g>
</svg>`;
}
