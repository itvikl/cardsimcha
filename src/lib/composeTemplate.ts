import { emptyDoc, TREE_SWAP } from './canvas';
import type { CanvasDoc, ImageAsset, ImageElement } from './types';
import { uid } from './uid';
import { swapWording, type WordingSource } from './wordingSwap';

/**
 * A template put together from the library: a background, a wording (נוסח) and stickers. The wording goes into the
 * background's text areas, scaled to fit, in the background's colours, as when a customer swaps a wording
 * (wordingSwap.ts); a background without areas keeps the wording where it was set. Stickers start along the bottom
 * of the page, for the admin to place in the editor. The page is the wording's (the background is made for its shape).
 */

/** a customer may swap the background picture, and nothing else about it (as an import sets it) */
const BACKGROUND_LOCKS = { content: true, transform: false, delete: false, style: false };
/** a customer may move, resize, turn and remove a sticker, not swap or recolour it */
const STICKER_LOCKS = { content: false, transform: true, delete: true, style: false };
/** a sticker's starting width, as a share of the page's */
const STICKER_W = 0.22;
/** how far in from the page's edge stickers start (mm) */
const EDGE = 8;

const round = (v: number) => Math.round(v * 100) / 100;
/** the same page shape, within 1.5% (as the library matches them); a picture without a shape goes on any */
const sameShape = (a: number | undefined, b: number) => a === undefined || Math.abs(a - b) / b < 0.015;

export function composeTemplate(input: {
  background: ImageAsset;
  wording: WordingSource & { aspect?: number };
  stickers?: ImageAsset[];
  isDecor: (assetId: string) => boolean;
}): CanvasDoc | { error: string } {
  const { background: bg, wording } = input;
  const page = wording.page;
  if (!sameShape(bg.aspect, wording.aspect ?? page.width_mm / page.height_mm)) return { error: 'הרקע והנוסח לא באותה צורת דף' };

  const base = emptyDoc(page.width_mm, page.height_mm);
  base.layers.background = {
    fill: { type: 'solid', color: '#FFFFFF' },
    image: { asset_id: bg.id, fit: 'cover' },
    locks: BACKGROUND_LOCKS,
    // the customer may swap it for another background filed on the template's places, of the same shape
    swap_collection_id: TREE_SWAP,
  };
  const doc = swapWording(base, wording, { tone: bg.tone ?? null, textColors: bg.textColors ?? null, background: bg, isDecor: input.isDecor });
  if ('error' in doc) return doc;

  // stickers side by side along the bottom, from the right; each its picture's shape
  const stickers = input.stickers ?? [];
  // each in an equal slot of the bottom, centred in it
  const slot = (page.width_mm - 2 * EDGE) / Math.max(1, stickers.length);
  const placed: ImageElement[] = stickers.map((s, i) => {
    const ratio = s.width && s.height ? s.height / s.width : 1;
    const h = Math.min(Math.min(page.width_mm * STICKER_W, slot * 0.9) * ratio, page.height_mm * STICKER_W);
    const w = h / ratio;
    const x = page.width_mm - EDGE - slot * (i + 0.5) - w / 2;
    return { id: uid(), type: 'image', x_mm: round(x), y_mm: round(page.height_mm - EDGE - h), w_mm: round(w), h_mm: round(h), rotation: 0, asset_id: s.id, locks: STICKER_LOCKS };
  });
  // stickers under the wording, as an import puts them
  return { ...doc, layers: { ...doc.layers, content: [...placed, ...doc.layers.content] } };
}
