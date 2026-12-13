import type { CanvasDoc, CanvasElement, TextElement, WordingPart } from './types';
import { areasOn, cardAreas, partScale, unionBox, wordingScale, type Area, type BackgroundInfo, type Box } from './wordingFit';
import { partsOf } from './wordingParts';

/**
 * The shape of a wording (נוסח) and how well it fits a background. A wording's shape comes from its texts alone: how
 * wide its header, body and footer run against one another and how much of its height each takes ("a wide head, a
 * narrow body, a wide signature"). A background's shape is its text areas, each for a part or for all of it. How well a
 * wording fits is the size it comes out at there, against the size its designer gave it: the part shrunk the most
 * decides. Pure: the library page, the new-template dialog and the customer's wording panel share it.
 */

const PT_MM = 25.4 / 72;
/** an average Hebrew letter's width, as a share of the font size (estimated without a font to measure with) */
const LETTER = 0.5;
/** below this fit a wording comes out too small to offer (a share of its designed size) */
export const MIN_FIT = 0.6;
/** from this fit on, a wording fits well */
export const GOOD_FIT = 0.85;

const PARTS: WordingPart[] = ['header', 'body', 'footer'];
const textsOf = (els: CanvasElement[]) => els.filter((e): e is TextElement => e.type === 'text' && !e.hidden);

/** a text's lines, its height and how wide its words run (its box may be wider than the words in it), in mm */
function measure(t: TextElement) {
  const lines = t.text.split('\n');
  const size = t.font.size_pt * PT_MM;
  const longest = Math.max(...lines.map((l) => [...l].length));
  const w = Math.min(t.w_mm, longest * size * LETTER);
  const h = size * (t.font.line_height ?? 1.25) * Math.max(1, lines.length);
  return { lines: lines.length, w, h };
}

/** where a text's words are: its box narrowed to their width, about its alignment */
function wordsBox(t: TextElement): Box {
  const m = measure(t);
  const x = t.align === 'left' ? t.x_mm : t.align === 'center' ? t.x_mm + (t.w_mm - m.w) / 2 : t.x_mm + t.w_mm - m.w;
  return { x_mm: x, y_mm: t.y_mm, w_mm: m.w, h_mm: m.h };
}

export type PartShape = {
  part: WordingPart;
  /** its width, as a share of the widest part's */
  w: number;
  /** its height, as a share of the whole wording's */
  h: number;
  lines: number;
  /** where its words are on the wording's page */
  box: Box;
};
/** what the shape is like, for sorting and filtering by: a column of even width, a head and foot wider than the body
 * (an hourglass), a head wider than the rest, or one part only */
export type ShapeKind = 'column' | 'hourglass' | 'wide-head' | 'single' | 'other';
export type WordingShape = { parts: PartShape[]; kind: ShapeKind; label: string; separate: boolean };

const widthWord = (w: number) => (w >= 0.9 ? 'רחב' : w >= 0.7 ? 'בינוני' : 'צר');
const PART_WORD: Record<WordingPart, string> = { header: 'ראש', body: 'גוף', footer: 'סיום' };

/** a wording's shape, from its texts (and whether it was set in several places apart) */
export function shapeOf(elements: CanvasElement[], areas?: Box[] | null): WordingShape {
  const texts = textsOf(elements);
  const parts = partsOf(texts);
  const found = PARTS.map((part) => {
    const mine = texts.filter((t) => (parts.get(t.id) ?? 'body') === part);
    if (!mine.length) return null;
    return { part, box: unionBox(mine.map(wordsBox)), lines: mine.reduce((n, t) => n + measure(t).lines, 0) };
  }).filter((p): p is NonNullable<typeof p> => !!p);
  const widest = Math.max(1, ...found.map((p) => p.box.w_mm));
  const total = found.reduce((n, p) => n + p.box.h_mm, 0) || 1;
  const shaped: PartShape[] = found.map((p) => ({ part: p.part, w: round2(p.box.w_mm / widest), h: round2(p.box.h_mm / total), lines: p.lines, box: p.box }));
  const separate = (areas?.length ?? 0) > 1;

  const by = (p: WordingPart) => shaped.find((s) => s.part === p);
  const body = by('body');
  let kind: ShapeKind = 'other';
  let label: string;
  if (shaped.length < 2) {
    kind = 'single';
    label = 'חלק אחד';
  } else if (shaped.every((p) => p.w >= 0.85)) {
    kind = 'column';
    label = 'עמודה אחידה' + (body && body.h >= 0.6 ? ' · גוף ארוך' : '');
  } else {
    const head = by('header');
    const foot = by('footer');
    if (body && head && head.w - body.w >= 0.15 && (!foot || foot.w - body.w >= 0.15)) kind = 'hourglass';
    else if (head && head.w >= 0.9 && shaped.filter((p) => p !== head).every((p) => p.w < 0.85)) kind = 'wide-head';
    label = shaped.map((p) => `${PART_WORD[p.part]} ${widthWord(p.w)}`).join(' · ');
  }
  if (separate) label += ' · כותרת נפרדת';
  return { parts: shaped, kind, label, separate };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * The parts each text area of an import holds: the area takes a part when only that part's texts are in it (a title
 * set apart, a closing line in a corner); an area with several parts in it is for all of the wording.
 */
export function labelAreas(areas: Box[], texts: TextElement[]): Area[] {
  const parts = partsOf(texts);
  return areas.map((a) => {
    const inside = new Set<WordingPart>();
    for (const t of texts) {
      const b = wordsBox(t);
      const x = b.x_mm + b.w_mm / 2;
      const y = b.y_mm + b.h_mm / 2;
      if (x >= a.x_mm && x <= a.x_mm + a.w_mm && y >= a.y_mm && y <= a.y_mm + a.h_mm) inside.add(parts.get(t.id) ?? 'body');
    }
    return inside.size === 1 && areas.length > 1 ? { ...a, part: [...inside][0] } : a;
  });
}

/** what a wording brings, for fitting it */
export type FitSource = { page: { width_mm: number; height_mm: number }; area: Box; areas?: Box[] | null; elements?: CanvasElement[] };

/**
 * How well a wording fits a card with this background: the size it comes out at, against the size its designer gave
 * it for a page of the card's size (1: as designed, or larger). Where the card or its background knows no text area,
 * the wording keeps its own place, and fits as designed.
 */
export function fitScore(doc: CanvasDoc, wording: FitSource, background: BackgroundInfo | null | undefined): number {
  // the size it would have on a page of the card's size, set as designed
  const natural = Math.min(doc.page.width_mm / wording.page.width_mm, doc.page.height_mm / wording.page.height_mm);
  // a background with areas for each part: each part goes into its own, the body rewrapped
  const labelled = areasOn(background, doc.page);
  if (wording.elements && labelled.some((a) => a.part)) {
    const s = partScale(wording.elements, labelled);
    if (s !== null) return Math.min(1, round2(s / natural));
  }
  const own = wording.areas?.length ? wording.areas : [wording.area];
  const target = cardAreas(doc, background ?? undefined);
  if (!target.length) return 1;
  const s = wordingScale(own, target);
  if (s === null) return 1;
  return Math.min(1, round2(s / natural));
}

/** a fit in words, for the admin */
export const fitWords = (fit: number) => (fit >= GOOD_FIT ? 'מתאים' : fit >= MIN_FIT ? 'מוקטן קצת' : 'קטן מדי');
