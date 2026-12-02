// Props: stickers a customer adds to a card (candles, a cake, balloons, a sheep, an umbrella...), drawn as SVG
// illustrations and rendered to transparent PNGs. Soft light from the top left, a darker shade underneath, no outlines.
import type { Picture } from './export-designs';

const svg = (vb: string, body: string, defs = '') => (w: number, h: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${vb}"><defs>${defs}</defs>${body}</svg>`;

const lin = (id: string, stops: [number, string][], x2 = 0, y2 = 1) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const rad = (id: string, stops: [number, string, number?][], cx = 0.5, cy = 0.5, r = 0.5) =>
  `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a ?? 1}"/>`).join('')}</radialGradient>`;

/** a candle flame with its glow, standing on (x, y) */
const flame = (x: number, y: number, s = 1) => `<g transform="translate(${x},${y}) scale(${s})">
  <circle cx="0" cy="-16" r="26" fill="url(#glow)"/>
  <path d="M0 -34 C7 -22 9 -14 9 -8 C9 -1 5 3 0 3 C-5 3 -9 -1 -9 -8 C-9 -14 -7 -22 0 -34 Z" fill="url(#flame)"/>
  <path d="M0 -20 C3 -14 4 -10 4 -7 C4 -3 2 -1 0 -1 C-2 -1 -4 -3 -4 -7 C-4 -10 -3 -14 0 -20 Z" fill="#fffbe6"/>
  <rect x="-1" y="0" width="2" height="6" rx="1" fill="#3a2c22"/></g>`;
const flameDefs = rad('glow', [[0, '#ffd77a', 0.75], [0.45, '#ffb84d', 0.25], [1, '#ffb84d', 0]]) + lin('flame', [[0, '#fff1b8'], [0.45, '#ffc247'], [1, '#ff7d1f']]);

/** two Shabbat candles in silver candlesticks */
export const shabbatCandles: Picture = {
  svg: svg(
    '0 0 240 300',
    `<ellipse cx="120" cy="288" rx="104" ry="9" fill="#000" opacity=".18"/>
    ${[70, 170]
      .map(
        (x) => `<g>
      <ellipse cx="${x}" cy="276" rx="40" ry="11" fill="url(#silverDark)"/>
      <path d="M${x - 40} 276 Q${x} 254 ${x + 40} 276 Q${x} 286 ${x - 40} 276 Z" fill="url(#silver)"/>
      <path d="M${x - 9} 262 C${x - 9} 230 ${x - 5} 214 ${x - 5} 196 L${x + 5} 196 C${x + 5} 214 ${x + 9} 230 ${x + 9} 262 Z" fill="url(#silver)"/>
      <ellipse cx="${x}" cy="224" rx="13" ry="7" fill="url(#silver)"/>
      <path d="M${x - 24} 172 L${x + 24} 172 L${x + 16} 196 L${x - 16} 196 Z" fill="url(#silver)"/>
      <ellipse cx="${x}" cy="172" rx="24" ry="6" fill="url(#silverDark)"/>
      <rect x="${x - 11}" y="64" width="22" height="110" rx="4" fill="url(#wax)"/>
      <ellipse cx="${x}" cy="64" rx="11" ry="3.5" fill="#fffdf6"/>
      <path d="M${x + 4} 66 C${x + 6} 74 ${x + 6} 80 ${x + 4} 86" stroke="#f1e7d2" stroke-width="3" fill="none" stroke-linecap="round"/>
      ${flame(x, 60, 1)}
    </g>`,
      )
      .join('')}`,
    flameDefs +
      lin('silver', [[0, '#f7f8fa'], [0.35, '#c9ced6'], [0.6, '#eef0f3'], [1, '#8e96a1']], 1, 0) +
      lin('silverDark', [[0, '#b9c0c9'], [1, '#6f7783']], 1, 0) +
      lin('wax', [[0, '#fffdf7'], [0.6, '#f6efe0'], [1, '#e2d6bd']], 1, 0),
  ),
};

/** a braided challah */
export const challah: Picture = {
  svg: svg(
    '0 0 300 170',
    `<ellipse cx="150" cy="150" rx="128" ry="12" fill="#000" opacity=".16"/>
    ${[
      [62, 112, 42, 34],
      [104, 92, 46, 40],
      [150, 84, 50, 44],
      [196, 92, 46, 40],
      [238, 112, 42, 34],
    ]
      .map(([cx, cy, rx, ry], i) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#crust)" transform="rotate(${i % 2 ? -14 : 14} ${cx} ${cy})"/><ellipse cx="${cx - 8}" cy="${cy - 14}" rx="${rx * 0.45}" ry="${ry * 0.28}" fill="#f6c77d" opacity=".55" transform="rotate(${i % 2 ? -14 : 14} ${cx} ${cy})"/>`)
      .join('')}
    ${Array.from({ length: 26 }, (_, i) => `<ellipse cx="${50 + ((i * 37) % 200)}" cy="${70 + ((i * 23) % 50)}" rx="2.2" ry="1.2" fill="#fff4dc" transform="rotate(${(i * 47) % 180} ${50 + ((i * 37) % 200)} ${70 + ((i * 23) % 50)})"/>`).join('')}`,
    rad('crust', [[0, '#e9a24b'], [0.6, '#c87a2c'], [1, '#8f4d17']], 0.4, 0.35, 0.7),
  ),
};

/** a silver kiddush cup with red wine */
export const kiddushCup: Picture = {
  svg: svg(
    '0 0 160 240',
    `<ellipse cx="80" cy="228" rx="56" ry="8" fill="#000" opacity=".18"/>
    <ellipse cx="80" cy="218" rx="46" ry="12" fill="url(#cupDark)"/>
    <path d="M34 218 Q80 196 126 218 Q80 230 34 218 Z" fill="url(#cup)"/>
    <path d="M72 206 L72 160 Q80 152 88 160 L88 206 Z" fill="url(#cup)"/>
    <ellipse cx="80" cy="166" rx="12" ry="6" fill="url(#cupDark)"/>
    <path d="M24 40 L136 40 C136 110 112 148 80 152 C48 148 24 110 24 40 Z" fill="url(#cup)"/>
    <ellipse cx="80" cy="40" rx="56" ry="10" fill="#7d0f22"/>
    <ellipse cx="80" cy="40" rx="56" ry="10" fill="url(#wine)" opacity=".8"/>
    <path d="M40 62 C42 96 52 124 66 136" stroke="#fff" stroke-width="6" opacity=".55" fill="none" stroke-linecap="round"/>
    <path d="M30 86 L130 86" stroke="#b9c0c9" stroke-width="3"/>`,
    lin('cup', [[0, '#f7f8fa'], [0.3, '#c9ced6'], [0.55, '#eef0f3'], [1, '#858d98']], 1, 0) +
      lin('cupDark', [[0, '#b9c0c9'], [1, '#6f7783']], 1, 0) +
      rad('wine', [[0, '#c4203d'], [1, '#5e0a18']], 0.35, 0.4, 0.8),
  ),
};

/** a two-tier birthday cake with three candles */
export const birthdayCake: Picture = {
  svg: svg(
    '0 0 240 260',
    `<ellipse cx="120" cy="248" rx="104" ry="9" fill="#000" opacity=".16"/>
    <ellipse cx="120" cy="238" rx="104" ry="14" fill="#e9e2d6"/>
    <rect x="30" y="160" width="180" height="76" rx="10" fill="url(#sponge)"/>
    <path d="M30 172 Q30 158 44 158 L196 158 Q210 158 210 172 L210 182 Q200 196 190 182 Q180 200 168 182 Q156 198 144 182 Q132 202 120 182 Q108 198 96 182 Q84 200 72 182 Q60 196 50 182 Q40 194 30 182 Z" fill="url(#icing)"/>
    <rect x="62" y="98" width="116" height="64" rx="9" fill="url(#sponge)"/>
    <path d="M62 110 Q62 96 76 96 L164 96 Q178 96 178 110 L178 118 Q170 130 160 118 Q150 134 140 118 Q130 132 120 118 Q110 134 100 118 Q90 132 80 118 Q70 130 62 118 Z" fill="url(#icing)"/>
    ${[44, 64, 84, 104, 124, 144, 164, 184, 196].map((x, i) => `<circle cx="${x}" cy="${212 + (i % 2) * 6}" r="4" fill="${['#e8758a', '#f3c64f', '#6cc3c9'][i % 3]}"/>`).join('')}
    ${[90, 120, 150]
      .map((x, i) => `<rect x="${x - 4}" y="62" width="8" height="36" rx="2" fill="${['#6cc3c9', '#e8758a', '#f3c64f'][i]}"/><path d="M${x - 4} 70 L${x + 4} 66 M${x - 4} 80 L${x + 4} 76 M${x - 4} 90 L${x + 4} 86" stroke="#fff" stroke-width="2" opacity=".7"/>${flame(x, 60, 0.7)}`)
      .join('')}`,
    flameDefs + lin('sponge', [[0, '#f6d7b0'], [1, '#e0b07c']]) + lin('icing', [[0, '#ffe6ee'], [1, '#f6bfd0']]),
  ),
};

/** three balloons on strings */
export const balloons: Picture = {
  svg: svg(
    '0 0 220 300',
    `${[
      [70, 90, '#e8758a', '#b8455b', -8],
      [150, 76, '#f3c64f', '#c99319', 8],
      [112, 120, '#6cc3c9', '#3a8f96', 0],
    ]
      .map(
        ([cx, cy, c1, c2, rot]) => `<path d="M${cx} ${(cy as number) + 58} C${(cx as number) - 10} ${(cy as number) + 110} ${(cx as number) + 14} ${(cy as number) + 150} 110 290" stroke="#8a7a68" stroke-width="2" fill="none"/>
      <g transform="rotate(${rot} ${cx} ${cy})"><ellipse cx="${cx}" cy="${cy}" rx="44" ry="54" fill="url(#b${(c1 as string).slice(1)})"/>
      <path d="M${(cx as number) - 6} ${(cy as number) + 52} L${(cx as number) + 6} ${(cy as number) + 52} L${cx} ${(cy as number) + 61} Z" fill="${c2}"/>
      <ellipse cx="${(cx as number) - 16}" cy="${(cy as number) - 22}" rx="10" ry="16" fill="#fff" opacity=".45" transform="rotate(-25 ${(cx as number) - 16} ${(cy as number) - 22})"/></g>`,
      )
      .join('')}`,
    rad('be8758a', [[0, '#f6a2b2'], [1, '#c24f66']], 0.38, 0.32, 0.75) +
      rad('bf3c64f', [[0, '#fbe08e'], [1, '#cf9a1d']], 0.38, 0.32, 0.75) +
      rad('b6cc3c9', [[0, '#a6e0e3'], [1, '#3b929a']], 0.38, 0.32, 0.75),
  ),
};

/** a wrapped gift with a bow */
export const gift: Picture = {
  svg: svg(
    '0 0 200 200',
    `<ellipse cx="100" cy="190" rx="80" ry="7" fill="#000" opacity=".16"/>
    <rect x="26" y="86" width="148" height="100" rx="6" fill="url(#box)"/>
    <rect x="18" y="66" width="164" height="30" rx="6" fill="url(#lid)"/>
    <rect x="90" y="66" width="20" height="120" fill="url(#ribbon)"/>
    <path d="M100 66 C70 30 40 40 52 58 C60 70 84 68 100 66 Z" fill="url(#ribbon)"/>
    <path d="M100 66 C130 30 160 40 148 58 C140 70 116 68 100 66 Z" fill="url(#ribbon)"/>
    <circle cx="100" cy="64" r="9" fill="#c9962e"/>`,
    lin('box', [[0, '#6cc3c9'], [1, '#3a8f96']], 1, 1) + lin('lid', [[0, '#8fd3d8'], [1, '#4ba4ab']], 1, 1) + lin('ribbon', [[0, '#f8db8a'], [1, '#c9962e']], 1, 1),
  ),
};

/** a fluffy sheep */
export const sheep: Picture = {
  svg: svg(
    '0 0 260 200',
    `<ellipse cx="130" cy="188" rx="96" ry="8" fill="#000" opacity=".15"/>
    ${[78, 112, 152, 184].map((x) => `<rect x="${x}" y="130" width="12" height="54" rx="6" fill="#3b3330"/>`).join('')}
    ${[
      [90, 96, 34], [124, 80, 38], [162, 88, 34], [190, 112, 28], [70, 120, 28], [104, 128, 32], [146, 130, 34], [178, 134, 26],
    ]
      .map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#wool)"/>`)
      .join('')}
    <g transform="rotate(-8 56 96)"><ellipse cx="56" cy="98" rx="26" ry="32" fill="#3b3330"/>
    <ellipse cx="34" cy="80" rx="14" ry="7" fill="#3b3330" transform="rotate(-30 34 80)"/><ellipse cx="78" cy="78" rx="14" ry="7" fill="#3b3330" transform="rotate(30 78 78)"/>
    <circle cx="47" cy="94" r="4.5" fill="#fff"/><circle cx="65" cy="94" r="4.5" fill="#fff"/><circle cx="48" cy="95" r="2.4" fill="#1a1412"/><circle cx="66" cy="95" r="2.4" fill="#1a1412"/>
    <ellipse cx="56" cy="114" rx="6" ry="3" fill="#e8a3a8"/>
    <circle cx="56" cy="66" r="12" fill="url(#wool)"/><circle cx="44" cy="70" r="9" fill="url(#wool)"/><circle cx="68" cy="70" r="9" fill="url(#wool)"/></g>`,
    rad('wool', [[0, '#ffffff'], [0.7, '#f1eee9'], [1, '#d6d0c7']], 0.38, 0.32, 0.7),
  ),
};

/** an open umbrella */
export const umbrella: Picture = {
  svg: svg(
    '0 0 240 260',
    `<path d="M120 112 L120 222 Q120 244 140 244 Q156 244 156 228" stroke="#5b4a3c" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M14 122 C14 70 62 40 120 40 C178 40 226 70 226 122 Q208 108 190 122 Q172 108 154 122 Q138 108 120 122 Q102 108 86 122 Q68 108 50 122 Q32 108 14 122 Z" fill="url(#canopy)"/>
    <path d="M120 40 C100 64 88 92 86 122 M120 40 C140 64 152 92 154 122 M120 40 C76 56 54 84 50 122 M120 40 C164 56 186 84 190 122" stroke="#7a2a22" stroke-opacity=".35" stroke-width="2" fill="none"/>
    <path d="M120 40 C100 64 88 92 86 122 Q102 108 120 122 Q138 108 154 122 C152 92 140 64 120 40 Z" fill="#fff" opacity=".16"/>
    <rect x="117" y="26" width="6" height="16" rx="3" fill="#5b4a3c"/>`,
    lin('canopy', [[0, '#f0866a'], [1, '#c4463a']], 1, 1),
  ),
};

/** a rain cloud with drops */
export const rainCloud: Picture = {
  svg: svg(
    '0 0 240 220',
    `${[[60, 96, 38], [106, 70, 48], [156, 82, 42], [188, 108, 30], [128, 112, 40], [84, 116, 32]]
      .map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#cloud)"/>`)
      .join('')}
    ${[[70, 160], [112, 176], [152, 160], [92, 200], [134, 204], [176, 188]]
      .map(([x, y]) => `<path d="M${x} ${y - 16} C${x + 6} ${y - 6} ${x + 7} ${y} ${x} ${y + 4} C${x - 7} ${y} ${x - 6} ${y - 6} ${x} ${y - 16} Z" fill="url(#drop)"/>`)
      .join('')}`,
    rad('cloud', [[0, '#ffffff'], [0.75, '#e3e9f1'], [1, '#bcc8d8']], 0.4, 0.3, 0.75) + lin('drop', [[0, '#a9d6f5'], [1, '#3c8fd0']]),
  ),
};

export const PROPS: { name: string; picture: Picture; ratio: number }[] = [
  { name: 'נרות שבת', picture: shabbatCandles, ratio: 240 / 300 },
  { name: 'חלה', picture: challah, ratio: 300 / 170 },
  { name: 'גביע קידוש', picture: kiddushCup, ratio: 160 / 240 },
  { name: 'עוגת יום הולדת', picture: birthdayCake, ratio: 240 / 260 },
  { name: 'בלונים', picture: balloons, ratio: 220 / 300 },
  { name: 'מתנה', picture: gift, ratio: 1 },
  { name: 'כבשה', picture: sheep, ratio: 260 / 200 },
  { name: 'מטריה', picture: umbrella, ratio: 240 / 260 },
  { name: 'ענן גשם', picture: rainCloud, ratio: 240 / 220 },
];

/**
 * A prop as one PNG, 1500 px on its long side: the same pixels wherever it is saved (an export's sticker, the library),
 * so the library keeps it once.
 */
export async function propPng(p: (typeof PROPS)[number]): Promise<{ data: Buffer; width: number; height: number }> {
  const { default: sharp } = await import('sharp');
  const width = p.ratio >= 1 ? 1500 : Math.round(1500 * p.ratio);
  const height = p.ratio >= 1 ? Math.round(1500 / p.ratio) : 1500;
  const data = await sharp(Buffer.from((p.picture as { svg: (w: number, h: number) => string }).svg(width, height)), { density: 300 }).resize(width, height).png().toBuffer();
  return { data, width, height };
}
