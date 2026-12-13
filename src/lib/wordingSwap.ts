import type { CanvasDoc, CanvasElement, TextElement, WordingPart } from './types';
import { areasOn, cardAreas, fitWording, toFracs, unionBox, type Area, type BackgroundInfo, type Box } from './wordingFit';
import { uid } from './uid';
import { PART_NAMES, partsOf, type TextColors } from './wordingParts';

export { PART_NAMES, partsOf };

/**
 * A customer swapping a card's wording (נוסח) for another from the library: the whole wording, or one of its parts
 * (header, body, footer). The new texts go where the card's wording is now (its text area), scaled to fit as on a
 * background swap (wordingFit.ts), and take the colour that reads on the card's background. Details the customer filled
 * in (a field of the same name) stay. Runs on the server, which saves the card it makes.
 */

/** what a wording brings: its texts (and its decoration) in place on its page, and the box they were set in */
export type WordingSource = { page: { width_mm: number; height_mm: number }; area: Box; areas?: Box[]; elements: CanvasElement[] };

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
  opts: { part?: WordingPart; tone?: number | null; textColors?: TextColors | null; background?: BackgroundInfo | null; isDecor: (assetId: string) => boolean },
): CanvasDoc | { error: string } {
  const { part, isDecor } = opts;
  const all = [...doc.layers.content, ...doc.layers.overlay];
  const cardTexts = textsOf(all);
  const cardParts = partsOf(cardTexts);
  const newParts = partsOf(textsOf(wording.elements));

  // what comes in: the whole wording (its texts and decoration), or one part's texts
  // the wording's own drawing: its decoration picture and the shaded panels under its texts
  const drawn = (e: CanvasElement) => (e.type === 'image' && isDecor(e.asset_id)) || (e.type === 'shape' && !!e.wording);
  const incoming = wording.elements
    .filter((e) => (part ? e.type === 'text' && newParts.get(e.id) === part : e.type === 'text' || drawn(e)))
    // each text knows its part from here on, so its colour (and a later part swap) goes by it
    .map((e) => (e.type === 'text' ? { ...e, part: newParts.get(e.id) } : e));
  if (!incoming.some((e) => e.type === 'text')) return { error: part ? `בנוסח הזה אין ${PART_NAMES[part]}` : 'בנוסח הזה אין טקסטים' };

  // where it goes: the card's own text areas (else its background's), else where the wording's areas fall on this page
  const sx = doc.page.width_mm / wording.page.width_mm;
  const sy = doc.page.height_mm / wording.page.height_mm;
  const own = wording.areas?.length ? wording.areas : [wording.area];
  const onCard = cardAreas(doc, opts.background ?? undefined);
  // a background with areas for each part takes each part into its own (wordingFit.ts)
  const labelled = areasOn(opts.background ?? undefined, doc.page);
  const target: Area[] = labelled.some((a) => a.part)
    ? labelled
    : onCard.length
      ? onCard
      : own.map((a) => ({ x_mm: a.x_mm * sx, y_mm: a.y_mm * sy, w_mm: a.w_mm * sx, h_mm: a.h_mm * sy }));
  // moved and recoloured as a background swap does it: from the wording's areas into the card's, for the card's background
  const staged: CanvasDoc = {
    schema_version: 2,
    page: doc.page,
    layers: { background: { ...doc.layers.background, text_area: unionBox(own), text_areas: own.length > 1 ? own : undefined }, content: incoming, overlay: [] },
  };
  if (!staged.layers.background.text_areas) delete staged.layers.background.text_areas;
  const fitted = fitWording(staged, undefined, { textAreas: toFracs(target, doc.page), tone: opts.tone ?? null, textColors: opts.textColors }, isDecor);

  // the details the customer filled in, by name
  const filled = new Map(cardTexts.filter((t) => fieldKey(t)).map((t) => [fieldKey(t), t.text]));
  const added: CanvasElement[] = fitted.layers.content.map((e) => {
    if (e.type !== 'text') return { ...e, id: uid() };
    const keep = filled.get(fieldKey(e));
    return { ...e, id: uid(), ...(keep !== undefined && fieldKey(e) && { text: keep }) };
  });

  // what goes: every text and the wording's drawing, or that part's texts
  const goes = (e: CanvasElement) => (part ? e.type === 'text' && cardParts.get(e.id) === part : e.type === 'text' || drawn(e));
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
      // a whole new wording sits where it landed; one part leaves the areas as they were
      background: part ? { ...doc.layers.background, text_area: doc.layers.background.text_area ?? unionBox(target) } : withAreas(doc.layers.background, fitted.layers.background),
      content,
      overlay,
    },
  };
}

/** the card's background with the areas the wording landed in */
function withAreas(bg: CanvasDoc['layers']['background'], landed: CanvasDoc['layers']['background']): CanvasDoc['layers']['background'] {
  const { text_areas: _old, ...rest } = bg;
  return { ...rest, ...(landed.text_area && { text_area: landed.text_area }), ...(landed.text_areas?.length && { text_areas: landed.text_areas }) };
}
