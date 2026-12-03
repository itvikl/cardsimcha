import type { CanvasDoc, CanvasElement, TextElement, WordingPart } from './types';
import { fitWording, type Box } from './wordingFit';
import { uid } from './uid';

/**
 * A customer swapping a card's wording (נוסח) for another from the library: the whole wording, or one of its parts
 * (header, body, footer). The new texts go where the card's wording is now (its text area), scaled to fit as on a
 * background swap (wordingFit.ts), and take the colour that reads on the card's background. Details the customer filled
 * in (a field of the same name) stay. Runs on the server, which saves the card it makes.
 */

/** what a wording brings: its texts (and its decoration) in place on its page, and the box they were set in */
export type WordingSource = { page: { width_mm: number; height_mm: number }; area: Box; elements: CanvasElement[] };

export const PART_NAMES: Record<WordingPart, string> = { header: 'כותרת', body: 'גוף', footer: 'סיום' };

/** a point in mm */
const PT = 0.3528;

/**
 * Each text's part: the one it is marked with, else guessed from the texts' order and sizes (an import doesn't mark
 * them). The header runs from the top through the largest text, and the large lines right under it ("שבת שלום" /
 * "ומבורך", with a small "בס״ד" above). The footer is the last text and the lines just above it in the same size (a
 * signature: "באהבה," / "משפחת כהן"), when there are three texts or more. The rest is the body.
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

const textsOf = (els: CanvasElement[]) => els.filter((e): e is TextElement => e.type === 'text');
/** the name a filled-in detail is known by */
const fieldKey = (t: TextElement) => (t.field ? (t.field.variable || t.field.label).trim() : '');

/** the parts a wording has, top to bottom */
export function wordingParts(elements: CanvasElement[]): WordingPart[] {
  const have = new Set(partsOf(textsOf(elements)).values());
  return (['header', 'body', 'footer'] as const).filter((p) => have.has(p));
}

export function swapWording(
  doc: CanvasDoc,
  wording: WordingSource,
  opts: { part?: WordingPart; tone?: number | null; isDecor: (assetId: string) => boolean },
): CanvasDoc | { error: string } {
  const { part, isDecor } = opts;
  const all = [...doc.layers.content, ...doc.layers.overlay];
  const cardTexts = textsOf(all);
  const cardParts = partsOf(cardTexts);
  const newParts = partsOf(textsOf(wording.elements));

  // what comes in: the whole wording (its texts and decoration), or one part's texts
  const incoming = wording.elements.filter((e) =>
    part ? e.type === 'text' && newParts.get(e.id) === part : e.type === 'text' || (e.type === 'image' && isDecor(e.asset_id)),
  );
  if (!incoming.some((e) => e.type === 'text')) return { error: part ? `בנוסח הזה אין ${PART_NAMES[part]}` : 'בנוסח הזה אין טקסטים' };

  // where it goes: the card's own text area, else where the wording's area falls on this page
  const sx = doc.page.width_mm / wording.page.width_mm;
  const sy = doc.page.height_mm / wording.page.height_mm;
  const target: Box = doc.layers.background.text_area ?? {
    x_mm: wording.area.x_mm * sx,
    y_mm: wording.area.y_mm * sy,
    w_mm: wording.area.w_mm * sx,
    h_mm: wording.area.h_mm * sy,
  };
  // moved and recoloured as a background swap does it: from the wording's area into the target, for the card's tone
  const staged: CanvasDoc = {
    schema_version: 2,
    page: doc.page,
    layers: { background: { ...doc.layers.background, text_area: wording.area }, content: incoming, overlay: [] },
  };
  const fitted = fitWording(staged, undefined, { textArea: target, tone: opts.tone ?? null }, isDecor);

  // the details the customer filled in, by name
  const filled = new Map(cardTexts.filter((t) => fieldKey(t)).map((t) => [fieldKey(t), t.text]));
  const added: CanvasElement[] = fitted.layers.content.map((e) => {
    if (e.type !== 'text') return { ...e, id: uid() };
    const keep = filled.get(fieldKey(e));
    return { ...e, id: uid(), part: newParts.get(e.id), ...(keep !== undefined && fieldKey(e) && { text: keep }) };
  });

  // what goes: every text and the decoration, or that part's texts
  const goes = (e: CanvasElement) => (part ? e.type === 'text' && cardParts.get(e.id) === part : e.type === 'text' || (e.type === 'image' && isDecor(e.asset_id)));
  // the card's own texts keep the part they had, so the next part swap finds them
  const marked = (e: CanvasElement): CanvasElement => (e.type === 'text' && !e.part && cardParts.has(e.id) ? { ...e, part: cardParts.get(e.id) } : e);
  // the new texts take the place of the first one they replace (stickers above the wording stay above it)
  const at = doc.layers.content.findIndex(goes);
  const kept = doc.layers.content.filter((e) => !goes(e)).map(marked);
  const index = at < 0 ? kept.length : doc.layers.content.slice(0, at).filter((e) => !goes(e)).length;
  const content = [...kept.slice(0, index), ...added, ...kept.slice(index)];
  const overlay = doc.layers.overlay.filter((e) => !goes(e)).map(marked);

  return {
    ...doc,
    layers: {
      // a whole new wording sits where it landed; one part leaves the area as it was
      background: { ...doc.layers.background, text_area: part ? target : fitted.layers.background.text_area },
      content,
      overlay,
    },
  };
}
