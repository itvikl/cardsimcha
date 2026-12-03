import type { TextElement, WordingPart } from './types';

/**
 * The three parts of a wording (נוסח): its header, body and footer. A customer swaps one part or the whole wording
 * (wordingSwap.ts), and a background's text colours are given per part (wordingFit.ts).
 */

export const PART_NAMES: Record<WordingPart, string> = { header: 'כותרת', body: 'גוף', footer: 'סיום' };

/** a point in mm */
const PT = 0.3528;

/**
 * Each text's part: the one it is marked with, else guessed from the texts' order and sizes (an import doesn't mark
 * them). The header runs from the top through the largest text, and the large lines right under it ("שבת שלום" /
 * "ומבורך", with a small "בס״ד" above). The footer is the last line or two, after the widest space between lines there
 * (a signature: "באהבה," / "משפחת כהן"), when there are three texts or more. The rest is the body.
 */
export function partsOf(texts: TextElement[]): Map<string, WordingPart> {
  const out = new Map<string, WordingPart>();
  if (texts.some((t) => t.part)) {
    for (const t of texts) if (t.part) out.set(t.id, t.part);
    return out;
  }
  const order = [...texts].sort((a, b) => a.y_mm - b.y_mm);
  const n = order.length;
  const size = (t: TextElement) => t.font.size_pt;
  const sizes = order.map(size).sort((a, b) => a - b);
  // the size of the running text (the small lines), which a title is clearly larger than
  const usual = sizes[Math.floor(n / 4)] ?? 0;
  // the title is in the top half (an ad's large phone number at the bottom is not its header)
  const top = order.slice(0, Math.ceil(n / 2));
  const largest = top.findIndex((t) => size(t) === Math.max(...top.map(size)));
  // through the largest text, then while the lines stay clearly larger than the running text; one text at least is left below
  let header = Math.min(largest, n - 2);
  while (header + 1 < n - 1 && size(order[header + 1]) > usual * 1.15) header++;
  // the footer: the last line or two, after the widest space between lines below the header
  const bottom = (t: TextElement) => t.y_mm + t.text.split('\n').length * size(t) * PT * (t.font.line_height ?? 1.25);
  let footer = n;
  if (n >= 3) {
    let widest = -Infinity;
    for (let k = Math.max(header + 2, n - 2); k <= n - 1; k++) {
      const gap = order[k].y_mm - bottom(order[k - 1]);
      if (gap > widest) (widest = gap), (footer = k);
    }
  }
  order.forEach((t, i) => out.set(t.id, i <= Math.max(0, header) ? 'header' : i >= footer ? 'footer' : 'body'));
  return out;
}

/** a background's text colours, one per part: what a wording moved onto it is drawn in */
export type TextColors = Partial<Record<WordingPart, string>>;

/** the colour a part takes from a background's set: its own, else the nearest part's (the body's, then the header's) */
export function colorForPart(colors: TextColors | null | undefined, part: WordingPart | undefined): string | undefined {
  if (!colors) return undefined;
  const order: WordingPart[] = part === 'header' ? ['header', 'body', 'footer'] : part === 'footer' ? ['footer', 'body', 'header'] : ['body', 'header', 'footer'];
  for (const p of order) if (colors[p]) return colors[p];
  return undefined;
}

/** a page's own colours, per part (the colour of each part's largest text): an import gives them to its background */
export function colorsOfTexts(texts: TextElement[]): TextColors {
  const parts = partsOf(texts);
  const out: TextColors = {};
  const size: Partial<Record<WordingPart, number>> = {};
  for (const t of texts) {
    const p = parts.get(t.id);
    if (!p || (size[p] ?? -1) >= t.font.size_pt) continue;
    size[p] = t.font.size_pt;
    out[p] = (t.design_color ?? t.font.color).toUpperCase();
  }
  return out;
}
