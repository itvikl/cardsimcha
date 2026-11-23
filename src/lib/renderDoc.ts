import { arcBox, drawArc, hasArc } from './arcText';
import { allElements } from './canvas';
import { loadFont, registerUploadedFonts } from './fonts-client';
import { cropOf, fillLook, maskPath, shapeLook, textLook } from './nodeStyle';
import type { CanvasDoc } from './types';

/**
 * A card drawn off screen into a picture, with the editor's own drawing rules (nodeStyle.ts): for showing and
 * downloading designs nobody has opened yet, such as a campaign's ads. Browser only; Konva is loaded on first use.
 * Covers what the catalogue's designs use: the page's fill and picture, shapes, pictures with crop and mask, and texts
 * straight or on an arc.
 */

/** canvas pixels per mm, as in the editor */
const PX = 3;
const fontStyle = (w: number) => (w === 400 ? 'normal' : String(w));

const pictures = new Map<string, Promise<HTMLImageElement | null>>();
/** a picture, loaded once per address; null when it can't be loaded */
function picture(src: string | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  let p = pictures.get(src);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
    pictures.set(src, p);
  }
  return p;
}

let fontsReady: Promise<unknown> | null = null;

export type RenderOptions = {
  /** asset id → the address of its file */
  files: Map<string, string>;
  /** element id → a picture drawn in its place, fitted inside its box (a business's own logo) */
  replace?: Map<string, string>;
  /** the picture's width in pixels */
  width?: number;
  type?: 'image/png' | 'image/jpeg';
};

export async function renderDoc(doc: CanvasDoc, o: RenderOptions): Promise<string> {
  const Konva = (await import('konva')).default;
  fontsReady ??= registerUploadedFonts().catch(() => []);
  await fontsReady;
  await Promise.all(allElements(doc).flatMap((e) => (e.type === 'text' ? [loadFont(e.font.family, e.font.weight)] : [])));

  const W = doc.page.width_mm * PX;
  const H = doc.page.height_mm * PX;
  const stage = new Konva.Stage({ container: document.createElement('div'), width: W, height: H });
  const layer = new Konva.Layer();
  stage.add(layer);
  try {
    const bg = doc.layers.background;
    layer.add(new Konva.Rect({ x: 0, y: 0, width: W, height: H, ...fillLook(bg.fill, W, H) }));
    if (bg.image?.colorOverride) layer.add(new Konva.Rect({ x: 0, y: 0, width: W, height: H, fill: bg.image.colorOverride }));
    else if (bg.image) {
      const img = await picture(o.files.get(bg.image.asset_id));
      if (img) {
        const iw = img.naturalWidth;
        const ih = img.naturalHeight;
        if (bg.image.fit === 'cover') {
          const s = Math.max(W / iw, H / ih);
          layer.add(new Konva.Image({ x: 0, y: 0, width: W, height: H, image: img, crop: { x: (iw - W / s) / 2, y: (ih - H / s) / 2, width: W / s, height: H / s } }));
        } else {
          const s = Math.min(W / iw, H / ih);
          layer.add(new Konva.Image({ x: (W - iw * s) / 2, y: (H - ih * s) / 2, width: iw * s, height: ih * s, image: img }));
        }
      }
    }

    for (const el of [...doc.layers.content, ...doc.layers.overlay]) {
      if (el.hidden) continue;
      const place = { x: el.x_mm * PX, y: el.y_mm * PX, rotation: el.rotation };
      if (el.type === 'shape') {
        layer.add(new Konva.Rect({ ...place, width: el.w_mm * PX, height: el.h_mm * PX, ...shapeLook(el, PX) }));
      } else if (el.type === 'image') {
        const w = el.w_mm * PX;
        const h = el.h_mm * PX;
        const mask = el.mask;
        const group = new Konva.Group({ ...place, width: w, height: h, clipFunc: mask ? (ctx) => maskPath(ctx._context, mask, w, h) : undefined });
        const own = o.replace?.get(el.id);
        if (el.colorOverride && !own) group.add(new Konva.Rect({ width: w, height: h, fill: el.colorOverride }));
        else {
          const img = await picture(own ?? o.files.get(el.asset_id));
          if (img && own) {
            // someone's own picture keeps its proportions, centred in the box
            const s = Math.min(w / img.naturalWidth, h / img.naturalHeight);
            group.add(new Konva.Image({ x: (w - img.naturalWidth * s) / 2, y: (h - img.naturalHeight * s) / 2, width: img.naturalWidth * s, height: img.naturalHeight * s, image: img }));
          } else if (img) group.add(new Konva.Image({ width: w, height: h, image: img, crop: cropOf(el, img.naturalWidth, img.naturalHeight) }));
        }
        layer.add(group);
      } else if (hasArc(el)) {
        const box = arcBox(el, PX);
        layer.add(new Konva.Shape({ ...place, width: box.width, height: box.height, sceneFunc: (ctx) => drawArc(ctx._context, el, PX) }));
      } else {
        layer.add(
          new Konva.Text({
            ...place,
            width: el.w_mm * PX,
            text: el.text,
            align: el.align,
            direction: 'rtl',
            fontFamily: el.font.family,
            fontStyle: fontStyle(el.font.weight),
            fill: el.font.color,
            ...textLook(el, PX),
            wrap: 'word',
          }),
        );
      }
    }
    layer.draw();
    const type = o.type ?? 'image/jpeg';
    return stage.toDataURL({ pixelRatio: (o.width ?? 600) / W, mimeType: type, quality: 0.9 });
  } finally {
    stage.destroy();
  }
}
