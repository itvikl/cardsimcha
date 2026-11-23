import { formatOfPage } from './adFormats';
import { allElements } from './canvas';
import type { CanvasDoc, Fill, ImageElement } from './types';

/**
 * A campaign from one sentence (the business pilot): the owner's details, the ads the writer sent back, and how one
 * ad's words and the business's colours go into a catalogue design. Shared by the page (previews, downloads) and the
 * server (the copy opened in the editor), so both show the same thing.
 */

/** the trades a campaign can be made for: their designs carry the fields fillCampaignAd writes (checked by hand) */
export const CAMPAIGN_TRADES = ['מיזוג אוויר', 'ייעוץ משכנתאות', 'ייעוץ עסקי'];

/** what the owner gives once; kept in their browser for the pilot */
export type CampaignBrand = { name: string; phone: string; primary: string; accent: string };

/** one ad's words, as the writer returns them */
export type CampaignWords = { headline: string; sub: string; points: string[]; cta: string };

/** a catalogue design's family: its name before the size ("התקנה · פוסט" → "התקנה"); one ad, every size */
export const familyOf = (name: string) => name.split('·')[0].trim();

/** the sizes in the order they are offered */
const SIZE_ORDER = ['פוסט', 'סטטוס', 'A4', 'A5', 'רבע עמוד'];
export const sizeLabel = (w: number, h: number) => formatOfPage(w, h)?.label ?? `${w}×${h}`;
export const sizeRank = (w: number, h: number) => {
  const i = SIZE_ORDER.indexOf(sizeLabel(w, h));
  return i < 0 ? SIZE_ORDER.length : i;
};

const hex = (c: string) => c.trim().toLowerCase();
/** a colour that carries no brand: near white, near black or grey */
function neutral(c: string) {
  const m = /^#([0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return true;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max - min < 30 || max < 40 || min > 225;
}

/** how light a colour looks, 0 (black) to 1 (white) */
function lightness(c: string) {
  const n = parseInt(c.replace('#', ''), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/**
 * The design's own two brand colours, the darker first: the two coloured fills it uses most. The catalogue's business
 * ads are built on one dark colour (bands, the words on white) and one accent (buttons, ticks), so the owner's main
 * colour takes the dark one's place and their second colour the accent's, whichever of the two is used more.
 */
export function brandColorsOf(doc: CanvasDoc): string[] {
  const count = new Map<string, number>();
  const add = (c: string | undefined, weight = 1) => {
    if (c && !neutral(c)) count.set(hex(c), (count.get(hex(c)) ?? 0) + weight);
  };
  add(doc.layers.background.fill.color, 2);
  for (const e of allElements(doc)) {
    if (e.type === 'shape') {
      add(e.fill.color, 2);
      if (e.fill.type === 'linear') add(e.fill.color2);
    } else if (e.type === 'text') add(e.font.color);
  }
  const top = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => c);
  return top.sort((a, b) => lightness(a) - lightness(b));
}

/**
 * The design's placeholder logo: the smaller of its pictures, set apart from the photograph. The catalogue marks it
 * by its look only, so this is a guess that holds for the business ads (a small square-ish picture).
 */
export function logoOf(doc: CanvasDoc): ImageElement | null {
  const pictures = allElements(doc).filter((e): e is ImageElement => e.type === 'image' && !e.hidden);
  if (!pictures.length) return null;
  // a design with no photograph has the logo as its only picture
  const small = [...pictures].sort((a, b) => a.w_mm * a.h_mm - b.w_mm * b.h_mm)[0];
  return small.w_mm < doc.page.width_mm * 0.5 ? small : null;
}

/** where each field's words come from, by the field's label */
function wordsFor(label: string, words: CampaignWords, brand: CampaignBrand): string | undefined {
  const l = label.trim();
  if (l === 'כותרת') return words.headline;
  if (l === 'משפט משנה') return words.sub;
  if (l === 'קריאה לפעולה') return words.cta;
  if (l === 'שם העסק') return brand.name || undefined;
  if (l === 'טלפון') return brand.phone || undefined;
  const point = /^נקודה\s*(\d)/.exec(l);
  if (point) return words.points[Number(point[1]) - 1];
  return undefined;
}

const recolor = (f: Fill, map: Map<string, string>): Fill =>
  f.type === 'linear'
    ? { ...f, color: map.get(hex(f.color)) ?? f.color, color2: map.get(hex(f.color2)) ?? f.color2 }
    : { ...f, color: map.get(hex(f.color)) ?? f.color };

/**
 * A copy of the design with the ad's words in its fields and the business's colours in place of the design's own.
 * A line that grew shrinks to its box rather than wrapping over what is under it.
 */
export function fillCampaignAd(source: CanvasDoc, words: CampaignWords, brand: CampaignBrand): CanvasDoc {
  const doc = structuredClone(source);
  const [from1, from2] = brandColorsOf(doc);
  const map = new Map<string, string>();
  if (from1 && brand.primary) map.set(from1, brand.primary);
  if (from2 && brand.accent) map.set(from2, brand.accent);
  doc.layers.background.fill = recolor(doc.layers.background.fill, map);
  for (const layer of ['content', 'overlay'] as const) {
    doc.layers[layer] = doc.layers[layer].map((e) => {
      if (e.type === 'shape') return { ...e, fill: recolor(e.fill, map) };
      if (e.type !== 'text') return e;
      const color = map.get(hex(e.font.color)) ?? e.font.color;
      const text = e.field && e.locks.content ? wordsFor(e.field.label, words, brand) : undefined;
      if (text === undefined || !text.trim()) return { ...e, font: { ...e.font, color } };
      const grew = text.length / Math.max(1, e.text.length);
      // the sentence under the title may wrap, but takes a smaller size when it is much longer than the design's
      if (e.field?.label === 'משפט משנה') {
        const size = grew > 1.25 ? Math.max(e.font.size_pt * 0.7, e.font.size_pt / Math.sqrt(grew)) : e.font.size_pt;
        return { ...e, text, font: { ...e.font, color, size_pt: size } };
      }
      return { ...e, text, fit: 'shrink' as const, font: { ...e.font, color } };
    });
  }
  return doc;
}

/** the same ad as a WhatsApp message, to send with the picture or on its own */
export function whatsappText(words: CampaignWords, brand: CampaignBrand) {
  return [
    `*${words.headline}*`,
    words.sub,
    '',
    ...words.points.filter(Boolean).map((p) => `✓ ${p}`),
    '',
    `${words.cta}${brand.phone ? `: ${brand.phone}` : ''}`,
    brand.name,
  ]
    .filter((l, i, all) => l !== '' || (all[i - 1] ?? '') !== '')
    .join('\n')
    .trim();
}

/** when to post each ad of a campaign, by its place */
export const WHEN = ['לפרסם היום', 'באמצע השבוע', 'לפני סוף המבצע'];

/** no words of the campaign's own: a design with only the business's details and colours in it (the live sample) */
export const NO_WORDS: CampaignWords = { headline: '', sub: '', points: [], cta: '' };
