import type { CanvasDoc, CanvasElement, TextElement } from './types';

/**
 * Moving a card's wording onto another background. A background an import saved knows its text area (where the designer
 * set the texts) and its tone there (how light the picture is under the texts). When the background is swapped, the
 * wording (every text and the decoration drawn with them) moves from the old text area into the new one, scaled to fit
 * it, and each text takes a colour that reads on the new background. Stickers stay where they are.
 *
 * The editor does this when a background is picked, and the server does the same again when a customer's design is
 * saved (it never takes a customer's positions on trust), so both give the same card.
 */

export type Box = { x_mm: number; y_mm: number; w_mm: number; h_mm: number };
/** what a background knows about where its texts go */
export type BackgroundInfo = { textArea?: Box | null; tone?: number | null };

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

/**
 * The card with its wording moved from the `from` background's text area to the `to` one's, and its texts recoloured
 * for `to`'s tone. `isDecor` says which pictures are the decoration drawn with the texts (they move with them). Nothing
 * changes where a background doesn't know its text area (a plain library picture), or its tone.
 */
export function fitWording(doc: CanvasDoc, from: BackgroundInfo | undefined, to: BackgroundInfo | undefined, isDecor: (assetId: string) => boolean): CanvasDoc {
  // where the wording is now: this card's own area (one picture can carry several pages, each set elsewhere), else the old background's
  const a = doc.layers.background.text_area ?? from?.textArea;
  const b = to?.textArea;
  const move = !!(a && b && a.w_mm > 0 && a.h_mm > 0);
  const s = move ? Math.min(b!.w_mm / a!.w_mm, b!.h_mm / a!.h_mm) : 1;
  const ax = move ? a!.x_mm + a!.w_mm / 2 : 0;
  const ay = move ? a!.y_mm + a!.h_mm / 2 : 0;
  const bx = move ? b!.x_mm + b!.w_mm / 2 : 0;
  const by = move ? b!.y_mm + b!.h_mm / 2 : 0;
  const at = (x: number, y: number) => ({ x_mm: round(bx + (x - ax) * s), y_mm: round(by + (y - ay) * s) });
  const tone = typeof to?.tone === 'number' ? to.tone : null;

  const one = (e: CanvasElement): CanvasElement => {
    if (e.type === 'text') {
      let t: TextElement = e;
      if (move) {
        t = {
          ...t,
          ...at(t.x_mm, t.y_mm),
          w_mm: round(t.w_mm * s),
          font: { ...t.font, size_pt: round(t.font.size_pt * s) },
          ...(t.design_size !== undefined && { design_size: round(t.design_size * s) }),
          ...(t.stroke && { stroke: { ...t.stroke, width_mm: round(t.stroke.width_mm * s) } }),
        };
      }
      if (tone !== null) t = { ...t, font: { ...t.font, color: readableColor(t.design_color ?? t.font.color, tone) } };
      return t;
    }
    if (move && e.type === 'image' && isDecor(e.asset_id)) return { ...e, ...at(e.x_mm, e.y_mm), w_mm: round(e.w_mm * s), h_mm: round(e.h_mm * s) };
    return e;
  };
  if (!move && tone === null) return doc;
  const background = move ? { ...doc.layers.background, text_area: { ...b! } } : doc.layers.background;
  return { ...doc, layers: { background, content: doc.layers.content.map(one), overlay: doc.layers.overlay.map(one) } };
}
