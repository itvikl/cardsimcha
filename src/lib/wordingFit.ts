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

/** how much a wording set in `src` is scaled to go into `tgt` (the most it shrinks, of its groups that move), or null */
export function wordingScale(src: Box[], tgt: Area[]): number | null {
  const moves = pairAreas(src, tgt).filter((m) => m.from !== m.to);
  return moves.length ? Math.min(...moves.map((m) => m.s)) : null;
}

/* ---------- each part into its own area ----------
 * A background whose areas the admin labelled (a title area, a body area, a closing area) takes each part of the
 * wording into the area for it: the header into the title area, and so on. A part with no area of its own goes into
 * the area for all of the wording, else the nearest part's. Every part is scaled alike (the title stays as much larger
 * than the body as designed), by the most any part must shrink to fit its area; but the body, rather than shrink to a
 * narrow area's width, breaks onto more lines (never larger than it is). Texts are measured without fonts, so the
 * editor and the server lay out the same card; the drawing shrinks a line that runs a little wide (fit: 'shrink').
 */

const PT_MM = 25.4 / 72;
/** an average Hebrew letter's width, as a share of the font size (an estimate: no font to measure with on the server) */
const LETTER = 0.5;
const lhOf = (t: TextElement) => t.font.line_height ?? 1.25;
const sizeMm = (t: TextElement, s: number) => t.font.size_pt * PT_MM * s;
/** how wide a line of a text runs at scale `s` (mm) */
const runW = (t: TextElement, line: string, s: number) => [...line].length * (sizeMm(t, s) * LETTER + (t.font.letter_spacing ?? 0) * PT_MM);
/** a text's lines without the breaks a narrow area put in */
const plainLines = (t: TextElement) => (t.soft_breaks ? [t.text.replace(/\n/g, ' ')] : t.text.split('\n'));
const heightOf = (t: TextElement, lines: number, s: number) => lines * sizeMm(t, s) * lhOf(t);
/** a text's box now, with its height */
const boxOf = (t: TextElement): Box => ({ x_mm: t.x_mm, y_mm: t.y_mm, w_mm: t.w_mm, h_mm: heightOf(t, t.text.split('\n').length, 1) });

/** a paragraph's words cut greedily into lines no wider than `w` at scale `s`; null when one word alone is wider */
function greedy(t: TextElement, words: string[], s: number, w: number): string[] | null {
  const out: string[] = [];
  let line = '';
  for (const word of words) {
    if (runW(t, word, s) > w) return null;
    const next = line ? `${line} ${word}` : word;
    if (line && runW(t, next, s) > w) {
      out.push(line);
      line = word;
    } else line = next;
  }
  out.push(line);
  return out;
}

/**
 * A text's words cut into lines no wider than `w` at scale `s`, each paragraph on as few lines as it needs, of about
 * even length (no word left alone on the last line); null when one word alone is wider.
 */
function wrapTo(t: TextElement, s: number, w: number): string[] | null {
  const out: string[] = [];
  for (const para of plainLines(t)) {
    const words = para.split(' ').filter(Boolean);
    const first = greedy(t, words, s, w);
    if (!first) return null;
    if (first.length < 2) {
      out.push(...first);
      continue;
    }
    // the narrowest width that still takes no more lines: the lines come out even
    let lo = 0;
    let hi = w;
    let best = first;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      const tried = greedy(t, words, s, mid);
      if (tried && tried.length <= first.length) (best = tried), (hi = mid);
      else lo = mid;
    }
    out.push(...best);
  }
  return out;
}

/** texts side by side (a date and a place on one line) are a row; the rest is one text a row */
function rowsOf(texts: TextElement[]): TextElement[][] {
  const rows: TextElement[][] = [];
  for (const t of [...texts].sort((a, b) => a.y_mm - b.y_mm)) {
    const last = rows.at(-1);
    const b = last && unionBox(last.map(boxOf));
    if (last && b && t.y_mm < b.y_mm + b.h_mm / 2) last.push(t);
    else rows.push([t]);
  }
  return rows;
}

type Laid = { t: TextElement; lines: string[]; x: number; y: number; w: number; wrapped: boolean };

/**
 * One area's texts laid out at scale `s`, top to bottom from 0, with the space between rows as designed (scaled). Texts
 * in `wrap` may break onto more lines in the area's width; the rest keep their lines, placed across as they were about
 * the group's middle. `ok`: every line fits the area's width.
 */
function lay(rows: TextElement[][], from: Box, to: Box, s: number, wrap: Set<string> | null): { items: Laid[]; h: number; ok: boolean } {
  const items: Laid[] = [];
  let y = 0;
  let ok = true;
  rows.forEach((row, i) => {
    if (i > 0) {
      const prev = unionBox(rows[i - 1].map(boxOf));
      y += (unionBox(row.map(boxOf)).y_mm - (prev.y_mm + prev.h_mm)) * s;
    }
    const t = row[0];
    const lines = row.length === 1 && wrap?.has(t.id) ? wrapTo(t, s, to.w_mm) : null;
    if (lines) {
      items.push({ t, lines, x: to.x_mm, y, w: to.w_mm, wrapped: lines.length > plainLines(t).length });
      y += heightOf(t, lines.length, s);
      return;
    }
    const top = Math.min(...row.map((o) => o.y_mm));
    let bottom = 0;
    // the words across the row must fit the area's width
    const words = row.map((o) => Math.min(o.w_mm, Math.max(...plainLines(o).map((l) => runW(o, l, 1)))));
    if (row.length === 1 ? words[0] * s > to.w_mm + 0.01 : unionBox(row.map(boxOf)).w_mm * s > to.w_mm + 0.01) ok = false;
    row.forEach((o, k) => {
      const own = plainLines(o);
      let w = o.w_mm * s;
      let x = cx(to) + (o.x_mm + o.w_mm / 2 - cx(from)) * s - w / 2;
      if (w > to.w_mm) (w = to.w_mm), (x = to.x_mm);
      else x = Math.min(Math.max(x, to.x_mm), to.x_mm + to.w_mm - w);
      // a text alone keeps its words' width inside the area even when its box is wider than them
      if (row.length === 1 && words[k] * s <= to.w_mm && w < words[k] * s) w = words[k] * s;
      const oy = y + (o.y_mm - top) * s;
      items.push({ t: o, lines: own, x, y: oy, w, wrapped: false });
      bottom = Math.max(bottom, oy + heightOf(o, own.length, s));
    });
    y = bottom;
  });
  return { items, h: y, ok };
}

/** the largest scale (up to `max`) at which the texts fit the area, by halving */
function bestScale(rows: TextElement[][], from: Box, to: Box, wrap: Set<string> | null, max = 4): number {
  const fits = (s: number) => {
    const l = lay(rows, from, to, s, wrap);
    return l.ok && l.h <= to.h_mm + 0.01;
  };
  if (fits(max)) return max;
  let lo = 0;
  let hi = max;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** the area a part goes into: its own, else the one for all of the wording (the largest), else the nearest part's */
function areaFor(part: WordingPart, tgt: Area[]): Area {
  const own = tgt.find((a) => a.part === part);
  if (own) return own;
  const free = tgt.filter((a) => !a.part);
  if (free.length) return free.reduce((m, a) => (a.w_mm * a.h_mm > m.w_mm * m.h_mm ? a : m));
  const order: WordingPart[] = part === 'header' ? ['body', 'footer'] : part === 'footer' ? ['body', 'header'] : ['header', 'footer'];
  for (const p of order) {
    const a = tgt.find((x) => x.part === p);
    if (a) return a;
  }
  return tgt[0];
}

type PartGroup = { to: Area; texts: TextElement[]; rows: TextElement[][]; from: Box; wrap: Set<string> | null; s: number };
/** `s`: the scale of the part shrunk the most (how well the wording fits); each group takes its own, up to SPREAD times that */
type PartPlan = { groups: PartGroup[]; s: number };
/** how much larger than the most shrunk part another may come out (so a cramped title area doesn't shrink the rest as
 * much, and the title still stays about as much larger than the body as designed) */
const SPREAD = 1.3;
/** the smallest a text gets (pt), as the card format allows */
const MIN_PT = 4;
const pt = (v: number) => Math.max(MIN_PT, round(v));

/** which texts go into which area, and the scale they all take; null when the areas have no parts */
function planParts(texts: TextElement[], parts: Map<string, WordingPart>, tgt: Area[]): PartPlan | null {
  const areas = tgt.filter((a) => a.w_mm > 0 && a.h_mm > 0);
  if (!texts.length || !areas.some((a) => a.part)) return null;
  const by = new Map<Area, TextElement[]>();
  for (const t of texts) {
    const a = areaFor(parts.get(t.id) ?? 'body', areas);
    by.set(a, [...(by.get(a) ?? []), t]);
  }
  const groups: PartGroup[] = [];
  for (const [to, ts] of by) {
    const rows = rowsOf(ts);
    const from = unionBox(ts.map(boxOf));
    // the body's lines with spaces in them may break onto more lines
    const body = ts.filter((t) => parts.get(t.id) === 'body' && plainLines(t).some((l) => l.trim().includes(' ')));
    const wrap = body.length ? new Set(body.map((t) => t.id)) : null;
    const plain = bestScale(rows, from, to, null);
    // breaking lines never makes the body larger than it is (only a roomier area does that, as for the other parts)
    const own = wrap ? Math.max(plain, bestScale(rows, from, to, wrap, 1)) : plain;
    groups.push({ to, texts: ts, rows, from, wrap, s: Math.max(0.05, Math.floor(own * 1000) / 1000) });
  }
  const s = Math.min(...groups.map((g) => g.s));
  return { groups: groups.map((g) => ({ ...g, s: Math.min(g.s, Math.floor(s * SPREAD * 1000) / 1000) })), s };
}

/** the scale a wording's texts take into a background's labelled areas (as fitWording would set them), or null */
export function partScale(elements: CanvasElement[], tgt: Area[]): number | null {
  const texts = elements.filter((e): e is TextElement => e.type === 'text' && !e.hidden);
  return planParts(texts, partsOf(texts), tgt)?.s ?? null;
}

/** a text in the background's colour for its part, else one that reads on its tone */
type Recolor = (t: TextElement) => TextElement;

/** the card with each part of its wording in the area for it (see above); null when the areas have no parts */
function fitByParts(doc: CanvasDoc, tgt: Area[], recolor: Recolor, isDecor: (assetId: string) => boolean): CanvasDoc | null {
  const all = [...doc.layers.content, ...doc.layers.overlay];
  const texts = all.filter((e): e is TextElement => e.type === 'text' && !e.hidden);
  const parts = partsOf(texts);
  const plan = planParts(texts, parts, tgt);
  if (!plan) return null;
  const placed = new Map<string, TextElement>();
  const moves: Move[] = [];
  for (const g of plan.groups) {
    const { s } = g;
    // the body breaks onto more lines only when it doesn't fit as it is
    const asIs = lay(g.rows, g.from, g.to, s, null);
    const l = g.wrap && !(asIs.ok && asIs.h <= g.to.h_mm + 0.01) ? lay(g.rows, g.from, g.to, s, g.wrap) : asIs;
    // the group sits in the middle of its area, top to bottom
    const top = cy(g.to) - l.h / 2;
    const boxes: Box[] = [];
    for (const it of l.items) {
      const t = it.t;
      const { soft_breaks: _soft, ...rest } = t;
      const moved: TextElement = {
        ...rest,
        x_mm: round(it.x),
        y_mm: round(top + it.y),
        w_mm: round(it.w),
        text: it.lines.join('\n'),
        ...(it.wrapped && { soft_breaks: true }),
        // each text keeps the part it went in as, so a later swap or guess finds it there
        part: parts.get(t.id) ?? 'body',
        font: { ...t.font, size_pt: pt(t.font.size_pt * s) },
        ...(t.design_size !== undefined && { design_size: pt(t.design_size * s) }),
        ...(t.stroke && { stroke: { ...t.stroke, width_mm: Math.max(0.05, round(t.stroke.width_mm * s)) } }),
      };
      placed.set(t.id, moved);
      boxes.push({ x_mm: it.x, y_mm: top + it.y, w_mm: it.w, h_mm: heightOf(t, it.lines.length, s) });
    }
    moves.push({ from: g.from, to: unionBox(boxes), s });
  }
  // the whole wording, from where it was to where it landed: what is drawn round all of it goes this way
  const whole: Move = { from: unionBox(moves.map((m) => m.from)), to: unionBox(moves.map((m) => m.to)), s: plan.s };
  const near = (a: Box, x: number, y: number) =>
    x >= a.x_mm - a.w_mm * NEAR && x <= a.x_mm + a.w_mm * (1 + NEAR) && y >= a.y_mm - a.h_mm * NEAR && y <= a.y_mm + a.h_mm * (1 + NEAR);
  // a group's centre goes to the middle of where it landed
  const at = (m: Move, x: number, y: number) => ({
    x_mm: round(cx(m.to) + (x - cx(m.from)) * m.s),
    y_mm: round(cy(m.to) + (y - cy(m.from)) * m.s),
  });

  const one = (e: CanvasElement): CanvasElement => {
    if (e.type === 'text') return recolor(placed.get(e.id) ?? e);
    const x = e.x_mm + e.w_mm / 2;
    const y = e.y_mm + e.h_mm / 2;
    let m: Move | null = null;
    // the decoration drawn over the page goes with the whole wording
    if (e.type === 'image' && isDecor(e.asset_id)) m = whole;
    else {
      const inside = moves.filter((mv) => near(mv.from, x, y));
      // a shaded panel under one part's texts goes with them; one under several, with all of it
      if (e.type === 'shape' && e.wording) {
        m = inside.length === 1 ? inside[0] : whole;
        // a panel round its texts stays round them, however they were laid out again
        const covers = e.x_mm <= m.from.x_mm + 1 && e.y_mm <= m.from.y_mm + 1 && e.x_mm + e.w_mm >= m.from.x_mm + m.from.w_mm - 1 && e.y_mm + e.h_mm >= m.from.y_mm + m.from.h_mm - 1;
        if (covers) {
          const box = {
            x_mm: round(m.to.x_mm - (m.from.x_mm - e.x_mm) * m.s),
            y_mm: round(m.to.y_mm - (m.from.y_mm - e.y_mm) * m.s),
            w_mm: round(m.to.w_mm + (e.w_mm - m.from.w_mm) * m.s),
            h_mm: round(m.to.h_mm + (e.h_mm - m.from.h_mm) * m.s),
          };
          return { ...e, ...box, ...(e.corner_radius_mm !== undefined && { corner_radius_mm: round(e.corner_radius_mm * m.s) }) };
        }
      } else if (inside.length) m = inside[0];
    }
    // a sticker away from the wording stays where it is
    if (!m) return e;
    const moved = { ...e, ...at(m, e.x_mm + e.w_mm / 2, e.y_mm + e.h_mm / 2), w_mm: round(e.w_mm * m.s), h_mm: round(e.h_mm * m.s) };
    moved.x_mm = round(moved.x_mm - moved.w_mm / 2);
    moved.y_mm = round(moved.y_mm - moved.h_mm / 2);
    if (moved.type === 'shape' && moved.corner_radius_mm !== undefined) moved.corner_radius_mm = round(moved.corner_radius_mm * m.s);
    return moved;
  };

  // the card's wording is now round where it landed (one area: the parts' areas belong to the background)
  const { text_areas: _old, ...bg } = doc.layers.background;
  return { ...doc, layers: { background: { ...bg, text_area: whole.to }, content: doc.layers.content.map(one), overlay: doc.layers.overlay.map(one) } };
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
  const tone = typeof to?.tone === 'number' ? to.tone : null;
  // the background's own colours, by the part each text is in
  const palette = to?.textColors && Object.values(to.textColors).some(Boolean) ? to.textColors : null;
  const parts = palette ? partsOf([...doc.layers.content, ...doc.layers.overlay].filter((e): e is TextElement => e.type === 'text')) : null;
  const recolor: Recolor = (t) => {
    const own = palette ? colorForPart(palette, t.part ?? parts!.get(t.id)) : undefined;
    if (own) return { ...t, font: { ...t.font, color: own } };
    if (tone !== null) return { ...t, font: { ...t.font, color: readableColor(t.design_color ?? t.font.color, tone) } };
    return t;
  };

  // areas labelled by part: each part into its own
  const byParts = fitByParts(doc, areasOn(to, doc.page), recolor, isDecor);
  if (byParts) return byParts;

  const src = cardAreas(doc, from);
  const moves = pairAreas(src, areasOn(to, doc.page));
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
          font: { ...t.font, size_pt: pt(t.font.size_pt * m.s) },
          ...(t.design_size !== undefined && { design_size: pt(t.design_size * m.s) }),
          ...(t.stroke && { stroke: { ...t.stroke, width_mm: round(t.stroke.width_mm * m.s) } }),
        };
      }
      return recolor(t);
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
