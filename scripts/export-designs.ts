// The designs scripts/make-export.ts writes as InDesign HTML exports: test and starter templates for the library.
// Positions are in mm on the page; texts are centred in their box unless they say otherwise.
import type { FontKey } from './make-export';
import { balloons, birthdayCake, gift, kiddushCup, shabbatCandles } from './props';

/** a picture from the library (by its name there) or drawn as SVG at w x h px */
export type Picture = { library: string; flip?: boolean } | { svg: (w: number, h: number) => string };
export type Design = {
  slug: string;
  title: string;
  page: { w_mm: number; h_mm: number };
  /** the background: its first picture fills the page, the others are drawn on it (a frame, a border) */
  background: { picture: Picture; x_mm?: number; y_mm?: number; w_mm?: number; h_mm?: number; fit?: 'fill' | 'contain' | 'cover' }[];
  stickers: { name: string; picture: Picture; x_mm: number; y_mm: number; w_mm: number; h_mm: number; rotation?: number }[];
  rules?: { x_mm: number; y_mm: number; w_mm: number; h_mm: number; color: string }[];
  texts: { text: string; x_mm: number; y_mm: number; w_mm: number; font: FontKey; size: number; color: string; align?: 'center' | 'right' | 'left'; leading?: number }[];
};

// ---- drawn pictures -------------------------------------------------------------------------------------------------

const gold = (id: string) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a6a2f"/><stop offset=".35" stop-color="#e9cf8a"/><stop offset=".55" stop-color="#c9a24b"/><stop offset=".8" stop-color="#f3dfa6"/><stop offset="1" stop-color="#a47931"/></linearGradient>`;

/** warm paper, a little lighter in the middle */
const creamPaper: Picture = {
  svg: (w, h) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><radialGradient id="p" cx=".5" cy=".42" r=".8"><stop offset="0" stop-color="#fdfaf3"/><stop offset=".7" stop-color="#f4ecdc"/><stop offset="1" stop-color="#e9dcc2"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#p)"/></svg>`,
};

/** deep night blue with small gold stars scattered (always the same stars) */
const night: Picture = {
  svg: (w, h) => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const dots = Array.from({ length: 140 }, () => {
      const r = (0.6 + rnd() * 2.2) * (w / 2480);
      return `<circle cx="${(rnd() * w).toFixed(1)}" cy="${(rnd() * h).toFixed(1)}" r="${(r * 3).toFixed(2)}" fill="#e9cf8a" opacity="${(0.25 + rnd() * 0.6).toFixed(2)}"/>`;
    }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><radialGradient id="n" cx=".5" cy=".38" r=".85"><stop offset="0" stop-color="#22345f"/><stop offset=".6" stop-color="#121d3d"/><stop offset="1" stop-color="#0a1128"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#n)"/>${dots}</svg>`;
  },
};

/** a double gold border with a small flourish at each corner, on a clear page */
const goldBorder: Picture = {
  svg: (w, h) => {
    const m = Math.min(w, h);
    const a = m * 0.045;
    const b = m * 0.062;
    const sw = m * 0.0035;
    const corner = (x: number, y: number, sx: number, sy: number) =>
      `<g transform="translate(${x},${y}) scale(${sx},${sy})"><path d="M0 ${m * 0.07} C0 ${m * 0.02} ${m * 0.02} 0 ${m * 0.07} 0" fill="none" stroke="url(#g)" stroke-width="${sw * 1.4}"/><circle cx="${m * 0.03}" cy="${m * 0.03}" r="${m * 0.008}" fill="url(#g)"/><path d="M${m * 0.012} ${m * 0.11} C${m * 0.012} ${m * 0.05} ${m * 0.05} ${m * 0.012} ${m * 0.11} ${m * 0.012}" fill="none" stroke="url(#g)" stroke-width="${sw * 0.8}"/></g>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs>${gold('g')}</defs><rect x="${a}" y="${a}" width="${w - 2 * a}" height="${h - 2 * a}" fill="none" stroke="url(#g)" stroke-width="${sw * 2}"/><rect x="${b}" y="${b}" width="${w - 2 * b}" height="${h - 2 * b}" fill="none" stroke="url(#g)" stroke-width="${sw}"/>${corner(b, b, 1, 1)}${corner(w - b, b, -1, 1)}${corner(b, h - b, 1, -1)}${corner(w - b, h - b, -1, -1)}</svg>`;
  },
};

/** a symmetrical gold scroll with a diamond in the middle, wide and low */
const flourish: Picture = {
  svg: (w, h) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 200 40"><defs>${gold('g')}</defs><g fill="none" stroke="url(#g)" stroke-width="1.6" stroke-linecap="round"><path d="M90 20 C75 20 70 8 58 8 C46 8 44 22 54 24 C62 26 64 16 58 15"/><path d="M110 20 C125 20 130 8 142 8 C154 8 156 22 146 24 C138 26 136 16 142 15"/><path d="M58 30 C40 34 22 26 4 20"/><path d="M142 30 C160 34 178 26 196 20"/></g><path d="M100 11 L109 20 L100 29 L91 20 Z" fill="url(#g)"/><circle cx="4" cy="20" r="2" fill="url(#g)"/><circle cx="196" cy="20" r="2" fill="url(#g)"/></svg>`,
};

/** two linked gold wedding rings */
const rings: Picture = {
  svg: (w, h) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 160 100"><defs>${gold('g')}<linearGradient id="hl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6d8" stop-opacity=".9"/><stop offset=".5" stop-color="#fff6d8" stop-opacity="0"/></linearGradient></defs><circle cx="60" cy="54" r="36" fill="none" stroke="url(#g)" stroke-width="9"/><circle cx="100" cy="46" r="36" fill="none" stroke="url(#g)" stroke-width="9"/><circle cx="60" cy="54" r="36" fill="none" stroke="url(#hl)" stroke-width="3"/><circle cx="100" cy="46" r="36" fill="none" stroke="url(#hl)" stroke-width="3"/><path d="M93 11 L100 2 L107 11 L100 16 Z" fill="#f7f3ff" stroke="#d6cfe8" stroke-width="1"/></svg>`,
};

/** a few gold stars, large and small */
const stars: Picture = {
  svg: (w, h) => {
    const star = (cx: number, cy: number, r: number) => {
      const pts = Array.from({ length: 10 }, (_, i) => {
        const rr = i % 2 ? r * 0.42 : r;
        const t = (Math.PI / 5) * i - Math.PI / 2;
        return `${(cx + rr * Math.cos(t)).toFixed(1)},${(cy + rr * Math.sin(t)).toFixed(1)}`;
      }).join(' ');
      return `<polygon points="${pts}" fill="url(#g)"/>`;
    };
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 180 140"><defs>${gold('g')}</defs>${star(110, 60, 38)}${star(45, 35, 18)}${star(40, 105, 12)}${star(160, 120, 10)}${star(150, 18, 8)}</svg>`;
  },
};


// ---- plain backgrounds in the site's colours (redesign tokens: ink #1E1A15, bronze #8A6A40/#B08A4E, gold #C9A874,
// cream #F6EFE3/#FBF7F0); no lettering, nothing that would fight a wording laid over them

/** soft round lights, blurred: `spots` as [x, y, r, colour, opacity] in shares of the page */
const lights = (w: number, h: number, spots: [number, number, number, string, number][], blur: number) =>
  `<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${blur}"/></filter><g filter="url(#soft)">${spots
    .map(([x, y, r, c, o]) => `<circle cx="${(x * w).toFixed(0)}" cy="${(y * h).toFixed(0)}" r="${(r * Math.min(w, h)).toFixed(0)}" fill="${c}" opacity="${o}"/>`)
    .join('')}</g>`;

/** deep ink, warming to a candle glow low in the middle */
const candleGlow: Picture = {
  svg: (w, h) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><radialGradient id="g" cx=".5" cy=".74" r=".72"><stop offset="0" stop-color="#7a5430"/><stop offset=".35" stop-color="#3a2a1d"/><stop offset="1" stop-color="#16120e"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/>${lights(
      w,
      h,
      [
        [0.18, 0.2, 0.05, '#C9A874', 0.22],
        [0.82, 0.14, 0.035, '#C9A874', 0.2],
        [0.7, 0.36, 0.06, '#B08A4E', 0.14],
        [0.12, 0.55, 0.045, '#B08A4E', 0.16],
        [0.9, 0.62, 0.05, '#C9A874', 0.14],
        [0.3, 0.9, 0.07, '#e9b86a', 0.12],
      ],
      w / 60,
    )}</svg>`,
};

/** cream at the top to a warm peach, with a few soft party lights round the edges */
const peachParty: Picture = {
  svg: (w, h) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FBF7F0"/><stop offset=".55" stop-color="#F8EADF"/><stop offset="1" stop-color="#F3D9C8"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/>${lights(
      w,
      h,
      [
        [0.08, 0.1, 0.08, '#f6a2b2', 0.35],
        [0.94, 0.08, 0.06, '#fbe08e', 0.45],
        [0.95, 0.45, 0.07, '#a6e0e3', 0.3],
        [0.05, 0.6, 0.06, '#fbe08e', 0.35],
        [0.88, 0.92, 0.09, '#f6a2b2', 0.3],
        [0.15, 0.95, 0.07, '#a6e0e3', 0.3],
      ],
      w / 45,
    )}</svg>`,
};

// ---- the designs --------------------------------------------------------------------------------------------------

const A4 = { w_mm: 210, h_mm: 297 };
const A5 = { w_mm: 148, h_mm: 210 };
const center = (x_mm: number, w_mm: number) => ({ x_mm, w_mm });

export const DESIGNS: Design[] = [
  {
    slug: 'shabbat-candles',
    title: 'שבת שלום · נרות',
    page: A5,
    background: [{ picture: candleGlow }],
    stickers: [
      { name: 'נרות שבת', picture: shabbatCandles, x_mm: 39, y_mm: 108, w_mm: 70, h_mm: 87.5 },
      { name: 'גביע קידוש', picture: kiddushCup, x_mm: 112, y_mm: 160, w_mm: 22, h_mm: 33 },
    ],
    texts: [
      { text: 'בס״ד', ...center(14, 120), y_mm: 14, font: 'ploni', size: 8, color: '#C9A874' },
      { text: 'שבת שלום', ...center(14, 120), y_mm: 26, font: 'franknatanDecor', size: 46, color: '#F6EFE3' },
      { text: 'ומבורך', ...center(14, 120), y_mm: 46, font: 'shamaim', size: 20, color: '#C9A874' },
      { text: 'שתזכו לשבת של מנוחה, שמחה ושלווה,\nבאור הנרות ובחום המשפחה', ...center(14, 120), y_mm: 62, font: 'ploni', size: 12, color: '#EDE3D2', leading: 1.5 },
      { text: 'באהבה,', ...center(14, 120), y_mm: 82, font: 'shamaim', size: 12, color: '#C9A874' },
      { text: 'משפחת כהן', ...center(14, 120), y_mm: 88, font: 'franknatan', size: 18, color: '#F6EFE3' },
    ],
  },
  {
    slug: 'birthday-blessing',
    title: 'ברכה ליום הולדת · עוגה ובלונים',
    page: A5,
    background: [{ picture: peachParty }],
    stickers: [
      { name: 'בלונים', picture: balloons, x_mm: 6, y_mm: 6, w_mm: 30, h_mm: 41 },
      { name: 'עוגת יום הולדת', picture: birthdayCake, x_mm: 44, y_mm: 128, w_mm: 60, h_mm: 65 },
      { name: 'מתנה', picture: gift, x_mm: 108, y_mm: 168, w_mm: 26, h_mm: 26 },
    ],
    texts: [
      { text: 'מזל טוב!', ...center(14, 120), y_mm: 36, font: 'adama', size: 44, color: '#8A6A40' },
      { text: 'ליום הולדתך', ...center(14, 120), y_mm: 56, font: 'shamaim', size: 20, color: '#B08A4E' },
      { text: 'לנחמה היקרה', ...center(14, 120), y_mm: 68, font: 'franknatan', size: 22, color: '#1E1A15' },
      { text: 'עד מאה ועשרים בבריאות, שמחה ונחת,\nושכל משאלות לבך יתמלאו לטובה', ...center(14, 120), y_mm: 84, font: 'ploni', size: 12, color: '#4A4036', leading: 1.5 },
      { text: 'באהבה, מכל המשפחה', ...center(14, 120), y_mm: 104, font: 'shamaim', size: 13, color: '#8A6A40' },
    ],
  },

  {
    slug: 'forest-wedding',
    title: 'הזמנה לחתונה · יער וזהב',
    page: A4,
    background: [{ picture: { library: 'רקע יער' } }, { picture: { library: 'מסגרת זהב' }, x_mm: 5, y_mm: 14, w_mm: 200, h_mm: 267 }],
    stickers: [
      { name: 'קישוט זהב', picture: flourish, x_mm: 80, y_mm: 64, w_mm: 50, h_mm: 10 },
      { name: 'טבעות זהב', picture: rings, x_mm: 89, y_mm: 194, w_mm: 32, h_mm: 20 },
    ],
    rules: [
      { x_mm: 90, y_mm: 130, w_mm: 30, h_mm: 0.35, color: '#C9A24B' },
      { x_mm: 90, y_mm: 171, w_mm: 30, h_mm: 0.35, color: '#C9A24B' },
    ],
    texts: [
      { text: 'בס״ד', ...center(20, 170), y_mm: 34, font: 'ploni', size: 9, color: '#C9A24B' },
      { text: 'הזמנה לחתונה', ...center(20, 170), y_mm: 48, font: 'franknatan', size: 24, color: '#E7C873' },
      { text: 'דוד ושרה', ...center(20, 170), y_mm: 80, font: 'franknatanDecor', size: 56, color: '#FAF8F3' },
      { text: 'מתכבדים להזמינכם לשמוח עמנו\nבחתונת ילדינו היקרים', ...center(20, 170), y_mm: 108, font: 'ploni', size: 14, color: '#E4ECE3', leading: 1.4 },
      { text: 'ביום חמישי, כ״ה בחשוון תשפ״ז', ...center(20, 170), y_mm: 136, font: 'ploniBold', size: 18, color: '#E7C873' },
      { text: 'קבלת פנים 19:00 · חופה 20:00', ...center(20, 170), y_mm: 146, font: 'ploni', size: 13, color: '#E4ECE3' },
      { text: 'אולמי הגן · ירושלים', ...center(20, 170), y_mm: 155, font: 'franknatan', size: 18, color: '#FAF8F3' },
      { text: 'משפחות כהן ולוי', ...center(20, 170), y_mm: 178, font: 'shamaim', size: 15, color: '#E7C873' },
    ],
  },
  {
    slug: 'wreath-barmitzvah',
    title: 'בר מצווה · זר עלים',
    page: A4,
    background: [{ picture: { library: 'רקע שמנת' } }],
    stickers: [
      { name: 'פינת עלים', picture: { library: 'פינת עלים' }, x_mm: 0, y_mm: 0, w_mm: 70, h_mm: 70 },
      { name: 'פינת עלים', picture: { library: 'פינת עלים' }, x_mm: 210, y_mm: 297, w_mm: 70, h_mm: 70, rotation: 180 },
      { name: 'זר עלים', picture: { library: 'זר עלים' }, x_mm: 40, y_mm: 58, w_mm: 130, h_mm: 130 },
    ],
    rules: [{ x_mm: 90, y_mm: 242, w_mm: 30, h_mm: 0.35, color: '#7FA37F' }],
    texts: [
      { text: 'בס״ד', ...center(20, 170), y_mm: 22, font: 'ploni', size: 10, color: '#4F6B52' },
      { text: 'בשמחה ובהודיה להשי״ת', ...center(20, 170), y_mm: 38, font: 'shamaim', size: 15, color: '#2F5D46' },
      { text: 'בר מצווה', ...center(20, 170), y_mm: 92, font: 'franknatan', size: 22, color: '#2F5D46' },
      { text: 'יונתן', ...center(20, 170), y_mm: 104, font: 'franknatanDecor', size: 60, color: '#1F3A2E' },
      { text: 'אנו שמחים להזמינכם להשתתף בשמחתנו\nבהגיע בננו לעול מצוות', ...center(20, 170), y_mm: 194, font: 'ploni', size: 14, color: '#1F3A2E', leading: 1.45 },
      { text: 'שתתקיים אי״ה ביום ראשון, ט״ו באלול תשפ״ו', ...center(20, 170), y_mm: 213, font: 'ploniBold', size: 14, color: '#2F5D46' },
      { text: 'תפילת שחרית 7:30 · קידוש 9:30', ...center(20, 170), y_mm: 222, font: 'ploni', size: 12, color: '#4F6B52' },
      { text: 'בבית הכנסת הגדול, רחובות', ...center(20, 170), y_mm: 230, font: 'franknatan', size: 16, color: '#1F3A2E' },
      { text: 'ההורים המאושרים', ...center(20, 170), y_mm: 247, font: 'ploni', size: 10, color: '#4F6B52' },
      { text: 'משה ורחל לוי', ...center(20, 170), y_mm: 252, font: 'franknatan', size: 15, color: '#1F3A2E' },
    ],
  },
  {
    slug: 'sage-blessing',
    title: 'ברכת מזל טוב · מרווה וזית',
    page: A4,
    background: [{ picture: { library: 'רקע מרווה' } }, { picture: { library: 'מסגרת מעוטרת' }, x_mm: 5, y_mm: 10, w_mm: 200, h_mm: 277 }],
    stickers: [
      { name: 'ענף זית', picture: { library: 'ענף זית' }, x_mm: 150, y_mm: 48, w_mm: 40, h_mm: 60 },
      { name: 'ענף זית הפוך', picture: { library: 'ענף זית', flip: true }, x_mm: 20, y_mm: 229, w_mm: 40, h_mm: 60 },
      { name: 'קישוט זהב', picture: flourish, x_mm: 80, y_mm: 137, w_mm: 50, h_mm: 10 },
    ],
    texts: [
      { text: 'מזל טוב!', ...center(30, 150), y_mm: 88, font: 'adama', size: 54, color: '#1F4D3A' },
      { text: 'לרגל השמחה במעונכם', ...center(30, 150), y_mm: 119, font: 'shamaim', size: 18, color: '#2F5D46' },
      { text: 'יהי רצון שתזכו לרוות נחת ושמחה\nמכל יוצאי חלציכם, מתוך בריאות,\nהרחבת הדעת וכל טוב', ...center(30, 150), y_mm: 154, font: 'ploni', size: 14, color: '#1F3A2E', leading: 1.5 },
      { text: 'בברכה חמה ובאהבה,', ...center(30, 150), y_mm: 192, font: 'shamaim', size: 14, color: '#2F5D46' },
      { text: 'משפחת כהן', ...center(30, 150), y_mm: 200, font: 'franknatan', size: 22, color: '#1F4D3A' },
    ],
  },
  {
    slug: 'night-blessing',
    title: 'ברכה לחנוכת הבית · לילה וזהב',
    page: A4,
    background: [{ picture: night }, { picture: goldBorder }],
    stickers: [
      { name: 'כוכבי זהב', picture: stars, x_mm: 140, y_mm: 71, w_mm: 45, h_mm: 35 },
      { name: 'קישוט זהב', picture: flourish, x_mm: 80, y_mm: 186, w_mm: 50, h_mm: 10 },
    ],
    texts: [
      { text: 'ברכה לחנוכת הבית', ...center(25, 160), y_mm: 107, font: 'franknatan', size: 22, color: '#E9CF8A' },
      { text: 'שלום בביתכם', ...center(25, 160), y_mm: 125, font: 'franknatanDecor', size: 48, color: '#F4EBDD' },
      { text: 'יהי רצון שתשרה שכינה במעשי ידיכם,\nויהיה ביתכם בית של תורה, חסד ושמחה', ...center(25, 160), y_mm: 155, font: 'ploni', size: 14, color: '#E8DFCC', leading: 1.5 },
      { text: 'באהבה,', ...center(25, 160), y_mm: 203, font: 'shamaim', size: 14, color: '#E9CF8A' },
      { text: 'משפחת לוי', ...center(25, 160), y_mm: 210, font: 'franknatan', size: 22, color: '#F4EBDD' },
    ],
  },
  {
    slug: 'cream-gold-sign',
    title: 'שלט כניסה · שמנת וזהב',
    page: A4,
    background: [{ picture: creamPaper }, { picture: goldBorder }],
    stickers: [
      { name: 'טבעות זהב', picture: rings, x_mm: 85, y_mm: 78, w_mm: 40, h_mm: 25 },
      { name: 'קישוט זהב', picture: flourish, x_mm: 75, y_mm: 190, w_mm: 60, h_mm: 12 },
    ],
    texts: [
      { text: 'ברוכים הבאים', ...center(25, 160), y_mm: 118, font: 'franknatan', size: 30, color: '#8A6A2F' },
      { text: 'לשמחת נישואי', ...center(25, 160), y_mm: 138, font: 'shamaim', size: 18, color: '#6B5A40' },
      { text: 'דוד ושרה', ...center(25, 160), y_mm: 152, font: 'franknatanDecor', size: 64, color: '#A47931' },
      { text: 'כ״ה בחשוון תשפ״ז', ...center(25, 160), y_mm: 208, font: 'ploniMedium', size: 16, color: '#6B5A40' },
    ],
  },
  {
    slug: 'cream-gold-thanks',
    title: 'כרטיס תודה · שמנת וזהב',
    page: { w_mm: 148, h_mm: 105 },
    background: [{ picture: creamPaper }, { picture: goldBorder }],
    stickers: [
      { name: 'טבעות זהב', picture: rings, x_mm: 64, y_mm: 12, w_mm: 20, h_mm: 12.5 },
      { name: 'קישוט זהב', picture: flourish, x_mm: 56, y_mm: 61, w_mm: 36, h_mm: 7 },
    ],
    texts: [
      { text: 'תודה שבאתם', ...center(14, 120), y_mm: 28, font: 'franknatanDecor', size: 30, color: '#A47931' },
      { text: 'לשמוח איתנו ביום המיוחד שלנו', ...center(14, 120), y_mm: 46, font: 'shamaim', size: 13, color: '#6B5A40' },
      { text: 'דוד ושרה', ...center(14, 120), y_mm: 72, font: 'franknatan', size: 20, color: '#8A6A2F' },
    ],
  },
];
