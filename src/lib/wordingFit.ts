import type { CanvasDoc, CanvasElement, TextElement, WordingPart } from './types';
import { colorForPart, partsOf, type TextColors } from './wordingParts';

/**
 * Moving a card's wording onto another background. A background knows its text areas (where texts go on it: an import
 * takes them from where the designer set the texts, the admin can draw them in the library) and its tone there (how light
 * the picture is under the texts). When the background is swapped, the wording (every text, the decoration drawn with
 * them, and the shaded panels under them) moves from the card's areas into the new background's, each group scaled to
 * fit its area, and each text takes the new background's colour for its part (header, body, footer: the admin sets them
 * in the library, an import takes the page's own), or, for a background without them, a colour that reads on it. Stickers
 * stay where they are, unless they sit in the wording. The customer may change a colour afterwards.
 *
 * The editor does this when a background is picked, and the server does the same again when a customer's design is
 * saved (it never takes a customer's positions on trust), so both give the same card.
 */

export type Box = { x_mm: number; y_mm: number; w_mm: number; h_mm: number };
/** a box as shares of the page (0 to 1): a background's areas, so they fit any page of its shape; `part` is the part of
 * the wording the area is for (none: any, or all of it) */
export type Frac = { x: number; y: number; w: number; h: number; part?: WordingPart };
/** a background's area in mm, with the part it is for */
export type Area = Box & { part?: WordingPart };
/** what a background knows about where its texts go */
export type BackgroundInfo = { textArea?: Box | null; textAreas?: Frac[] | null; tone?: number | null; textColors?: TextColors | null };

/** dark and light text, for a background the designer's colour doesn't read on */
export const DARK_TEXT = '#1B1F1C';
export const LIGHT_TEXT = '#FFFFFF';
/** the least contrast a text keeps on its background (WCAG's figure for large text) */
const MIN_CONTRAST = 3;

/** the relative luminance of a #RRGGBB colour (0 black, 1 white) */
export function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** the text's colour on a background of this tone: the designer's own when it reads, else dark or light, whichever reads better */
export function readableColor(designColor: string, tone: number): string {
  if (contrast(luminance(designColor), tone) >= MIN_CONTRAST) return designColor;
  return contrast(luminance(DARK_TEXT), tone) >= contrast(luminance(LIGHT_TEXT), tone) ? DARK_TEXT : LIGHT_TEXT;
}

const round = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 1e6) / 1e6;
/** the least the new area's height shrinks the wording (its width always fits) */
const MIN_HEIGHT_FIT = 0.85;
/** how far round the wording (a share of its size, each side) a sticker still counts as part of it */
const NEAR = 0.15;

type Page = { width_mm: number; height_mm: number };
const cx = (b: Box) => b.x_mm + b.w_mm / 2;
const cy = (b: Box) => b.y_mm + b.h_mm / 2;
const byTop = (a: Box, b: Box) => cy(a) - cy(b);

/** the box round several boxes */
export function unionBox(boxes: Box[]): Box {
  const x0 = Math.min(...boxes.map((b) => b.x_mm));
  const y0 = Math.min(...boxes.map((b) => b.y_mm));
  const x1 = Math.max(...boxes.map((b) => b.x_mm + b.w_mm));
  const y1 = Math.max(...boxes.map((b) => b.y_mm + b.h_mm));
  return { x_mm: round(x0), y_mm: round(y0), w_mm: round(x1 - x0), h_mm: round(y1 - y0) };
}

/** a background's text areas in mm on a page of this size: its drawn areas, else its one area from before */
export function areasOn(info: BackgroundInfo | undefined | null, p: Page): Area[] {
  if (info?.textAreas?.length)
    return info.textAreas.map((f) => ({
      x_mm: round(f.x * p.width_mm),
      y_mm: round(f.y * p.height_mm),
      w_mm: round(f.w * p.width_mm),
      h_mm: round(f.h * p.height_mm),
      ...(f.part && { part: f.part }),
    }));
  return info?.textArea ? [info.textArea] : [];
}

/** boxes in mm as shares of the page */
export const toFracs = (boxes: Area[], p: Page): Frac[] =>
  boxes.map((b) => ({ x: r4(b.x_mm / p.width_mm), y: r4(b.y_mm / p.height_mm), w: r4(b.w_mm / p.width_mm), h: r4(b.h_mm / p.height_mm), ...(b.part && { part: b.part }) }));

/**
 * Where a wording set in `src` goes on a background with these areas. Areas the admin gave a part each (a title area,
 * a body area, a closing area) hold one wording between them: a wording set in one place goes over all of them, not
 * into the largest alone. (Each part into its own area comes later.)
 */
export function targetsFor(src: Box[], tgt: Area[]): Box[] {
  if (src.length === 1 && tgt.length > 1 && tgt.every((a) => a.part)) return [unionBox(tgt)];
  return tgt;
}

/** how much a wording set in `src` is scaled to go into `tgt` (the most it shrinks, of its groups that move), or null */
export function wordingScale(src: Box[], tgt: Area[]): number | null {
  const moves = pairAreas(src, targetsFor(src, tgt)).filter((m) => m.from !== m.to);
  return moves.length ? Math.min(...moves.map((m) => m.s)) : null;
}

/** where a card's wording is now: its own areas (one picture can carry several pages, each set elsewhere), else its background's */
export function cardAreas(doc: CanvasDoc, from: BackgroundInfo | undefined): Box[] {
  const bg = doc.layers.background;
  if (bg.text_areas?.length) return bg.text_areas;
  if (bg.text_area) return [bg.text_area];
  return areasOn(from, doc.page);
}

/** a group of the wording that moves together: from its area on the card into one area of the new background */
type Move = { from: Box; to: Box; s: number };

/**
 * Pairs the card's areas with the new background's, top to bottom. From one area into several, the wording goes into the
 * largest; from several into as many or more, each takes the next one down. From more areas than the background has, the
 * largest go (top to bottom) and the small ones left over (a label in a corner) stay where they are.
 */
function pairAreas(src: Box[], tgt: Box[]): Move[] {
  const a = src.filter((b) => b.w_mm > 0 && b.h_mm > 0).sort(byTop);
  const b = tgt.filter((x) => x.w_mm > 0 && x.h_mm > 0).sort(byTop);
  if (!a.length || !b.length) return [];
  const size = (x: Box) => x.w_mm * x.h_mm;
  const pairs: [Box, Box][] = [];
  const stay: Box[] = [];
  if (a.length === 1) pairs.push([a[0], b.reduce((m, x) => (size(x) > size(m) ? x : m))]);
  else {
    const going = new Set([...a].sort((x, y) => size(y) - size(x)).slice(0, b.length));
    a.filter((x) => going.has(x)).forEach((x, i) => pairs.push([x, b[i]]));
    stay.push(...a.filter((x) => !going.has(x)));
  }
  // an area that stays is a move to where it is: its texts keep their place (and still take the new colours)
  const still = stay.map((x) => ({ from: x, to: x, s: 1 }));
  // the wording must fit the new area's width; its height may run past it a little (an area is only as tall as the
  // designer's own wording was, and the page around it is usually free), so the height shrinks it to 85% at most
  return [...pairs.map(([from, to]) => ({ from, to, s: Math.min(to.w_mm / from.w_mm, Math.max(to.h_mm / from.h_mm, MIN_HEIGHT_FIT)) })), ...still];
}

/**
 * The card with its wording moved from its text areas (the card's own, else the `from` background's) to the `to`
 * background's, and its texts recoloured for `to`. `isDecor` says which pictures are the decoration drawn with the texts
 * (they move with them). Nothing moves where either side doesn't know its text areas (a plain library picture), and
 * nothing is recoloured where `to` has no colours and no tone.
 */
export function fitWording(doc: CanvasDoc, from: BackgroundInfo | undefined, to: BackgroundInfo | undefined, isDecor: (assetId: string) => boolean): CanvasDoc {
  const src = cardAreas(doc, from);
  const moves = pairAreas(src, targetsFor(src, areasOn(to, doc.page)));
  const tone = typeof to?.tone === 'number' ? to.tone : null;
  // the background's own colours, by the part each text is in
  const palette = to?.textColors && Object.values(to.textColors).some(Boolean) ? to.textColors : null;
  const parts = palette ? partsOf([...doc.layers.content, ...doc.layers.overlay].filter((e): e is TextElement => e.type === 'text')) : null;
  if (!moves.length && tone === null && !palette) return doc;

  // which group takes an element: the one whose area its middle is in (or just round), else the nearest; the decoration
  // drawn over the whole page goes with the largest. A sticker goes only when it sits in or just round an area.
  const largest = moves.reduce((m, x, i) => (x.from.w_mm * x.from.h_mm > moves[m].from.w_mm * moves[m].from.h_mm ? i : m), 0);
  const inArea = (x: number, y: number) =>
    moves.findIndex(({ from: a }) => {
      const px = a.w_mm * NEAR;
      const py = a.h_mm * NEAR;
      return x >= a.x_mm - px && x <= a.x_mm + a.w_mm + px && y >= a.y_mm - py && y <= a.y_mm + a.h_mm + py;
    });
  const nearest = (x: number, y: number) =>
    moves.reduce((m, mv, i) => (Math.hypot(cx(mv.from) - x, cy(mv.from) - y) < Math.hypot(cx(moves[m].from) - x, cy(moves[m].from) - y) ? i : m), 0);
  const moveOf = (e: CanvasElement): Move | null => {
    if (!moves.length) return null;
    if (e.type === 'image' && isDecor(e.asset_id)) return moves[largest];
    const h = e.type === 'text' ? e.font.size_pt * 0.3528 * Math.max(1, e.text.split('\n').length) : e.h_mm;
    const x = e.x_mm + e.w_mm / 2;
    const y = e.y_mm + h / 2;
    const i = inArea(x, y);
    if (i >= 0) return moves[i];
    // a sticker (or a shape of the card's own) away from the wording stays; a text or a panel of the wording goes with its nearest area
    if (e.type === 'image' || (e.type === 'shape' && !e.wording)) return null;
    return moves[nearest(x, y)];
  };
  const at = (m: Move, x: number, y: number) => ({ x_mm: round(cx(m.to) + (x - cx(m.from)) * m.s), y_mm: round(cy(m.to) + (y - cy(m.from)) * m.s) });

  const one = (e: CanvasElement): CanvasElement => {
    const m = moveOf(e);
    if (e.type === 'text') {
      let t: TextElement = e;
      if (m) {
        t = {
          ...t,
          ...at(m, t.x_mm, t.y_mm),
          w_mm: round(t.w_mm * m.s),
          font: { ...t.font, size_pt: round(t.font.size_pt * m.s) },
          ...(t.design_size !== undefined && { design_size: round(t.design_size * m.s) }),
          ...(t.stroke && { stroke: { ...t.stroke, width_mm: round(t.stroke.width_mm * m.s) } }),
        };
      }
      const own = palette ? colorForPart(palette, parts!.get(t.id)) : undefined;
      if (own) t = { ...t, font: { ...t.font, color: own } };
      else if (tone !== null) t = { ...t, font: { ...t.font, color: readableColor(t.design_color ?? t.font.color, tone) } };
      return t;
    }
    if (!m) return e;
    const moved = { ...e, ...at(m, e.x_mm, e.y_mm), w_mm: round(e.w_mm * m.s), h_mm: round(e.h_mm * m.s) };
    if (moved.type === 'shape' && moved.corner_radius_mm !== undefined) moved.corner_radius_mm = round(moved.corner_radius_mm * m.s);
    return moved;
  };

  // the card's areas are now where its wording landed, so the next swap moves it from there
  let background = doc.layers.background;
  if (moves.length) {
    const landed = moves.map((m) => ({ x_mm: round(cx(m.to) - (m.from.w_mm * m.s) / 2), y_mm: round(cy(m.to) - (m.from.h_mm * m.s) / 2), w_mm: round(m.from.w_mm * m.s), h_mm: round(m.from.h_mm * m.s) }));
    const { text_areas: _old, ...rest } = background;
    background = { ...rest, text_area: unionBox(landed), ...(landed.length > 1 && { text_areas: landed }) };
  }
  return { ...doc, layers: { background, content: doc.layers.content.map(one), overlay: doc.layers.overlay.map(one) } };
}
