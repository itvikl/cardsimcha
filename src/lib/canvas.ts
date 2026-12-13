import { fitWording, type Box, type Frac } from './wordingFit';
import type { TextColors } from './wordingParts';
import type { BackgroundLayer, CanvasDoc, CanvasElement, Feature, Field, Fill, LayerName, Locks, TextElement, WordingPart } from './types';

export const PAGE_PRESETS = [
  { id: 'a4', label: 'A4 לאורך', width_mm: 210, height_mm: 297 },
  { id: 'a4l', label: 'A4 לרוחב', width_mm: 297, height_mm: 210 },
  { id: 'a5', label: 'A5 לאורך', width_mm: 148, height_mm: 210 },
  { id: 'square', label: 'ריבוע (לשיתוף)', width_mm: 200, height_mm: 200 },
  { id: 'story', label: 'סטורי 9:16', width_mm: 108, height_mm: 192 },
] as const;

export const LAYERS: LayerName[] = ['content', 'overlay'];

/** customers may do nothing with it */
export const LOCKED: Locks = { content: false, transform: false, delete: false, style: false };
/** a customer form field: change the text and its colour (design doc §4.3 defaults) */
export const FIELD_LOCKS: Locks = { content: true, transform: false, delete: false, style: true };

export const emptyDoc = (width_mm = 210, height_mm = 297): CanvasDoc => ({
  schema_version: 2,
  page: { width_mm, height_mm },
  layers: { background: { fill: { type: 'solid', color: '#FAF8F3' }, locks: LOCKED }, content: [], overlay: [] },
});

// ---- reading and changing a doc (pure; the editor and the agent share these) ------------

export const allElements = (d: CanvasDoc): CanvasElement[] => [...d.layers.content, ...d.layers.overlay];

export function findElement(d: CanvasDoc, id: string): { el: CanvasElement; layer: LayerName } | null {
  for (const layer of LAYERS) {
    const el = d.layers[layer].find((e) => e.id === id);
    if (el) return { el, layer };
  }
  return null;
}

export function updateElement(d: CanvasDoc, id: string, patch: Partial<CanvasElement>): CanvasDoc {
  const map = (els: CanvasElement[]) => els.map((e) => (e.id === id ? ({ ...e, ...patch } as CanvasElement) : e));
  return { ...d, layers: { ...d.layers, content: map(d.layers.content), overlay: map(d.layers.overlay) } };
}

/** puts `el` in place of element `id`, keeping its layer and position */
export function replaceElement(d: CanvasDoc, id: string, el: CanvasElement): CanvasDoc {
  const map = (els: CanvasElement[]) => els.map((e) => (e.id === id ? el : e));
  return { ...d, layers: { ...d.layers, content: map(d.layers.content), overlay: map(d.layers.overlay) } };
}

export function removeElement(d: CanvasDoc, id: string): CanvasDoc {
  const keep = (els: CanvasElement[]) => els.filter((e) => e.id !== id);
  return { ...d, layers: { ...d.layers, content: keep(d.layers.content), overlay: keep(d.layers.overlay) } };
}

export function addElement(d: CanvasDoc, el: CanvasElement, layer: LayerName = 'content'): CanvasDoc {
  return { ...d, layers: { ...d.layers, [layer]: [...d.layers[layer], el] } };
}

export function setBackground(d: CanvasDoc, patch: Partial<BackgroundLayer>): CanvasDoc {
  return { ...d, layers: { ...d.layers, background: { ...d.layers.background, ...patch } } };
}

/** reorders an element inside its own layer: a content element never goes under the background */
export function moveInLayer(d: CanvasDoc, id: string, dir: 'front' | 'back' | 'up' | 'down'): CanvasDoc {
  const at = findElement(d, id);
  if (!at) return d;
  const els = [...d.layers[at.layer]];
  const i = els.findIndex((e) => e.id === id);
  const [it] = els.splice(i, 1);
  const to = dir === 'front' ? els.length : dir === 'back' ? 0 : dir === 'up' ? Math.min(els.length, i + 1) : Math.max(0, i - 1);
  els.splice(to, 0, it);
  return { ...d, layers: { ...d.layers, [at.layer]: els } };
}

/** puts an element at `index` of `layer`'s drawing order (0 is the bottom), from whichever layer it is in */
export function moveTo(d: CanvasDoc, id: string, layer: LayerName, index: number): CanvasDoc {
  const at = findElement(d, id);
  if (!at) return d;
  const without = removeElement(d, id);
  const els = [...without.layers[layer]];
  els.splice(Math.max(0, Math.min(els.length, index)), 0, at.el);
  return { ...without, layers: { ...without.layers, [layer]: els } };
}

/** moves an element to the top of the other layer */
export function moveToLayer(d: CanvasDoc, id: string, layer: LayerName): CanvasDoc {
  const at = findElement(d, id);
  if (!at || at.layer === layer) return d;
  return addElement(removeElement(d, id), at.el, layer);
}

/** what the customer sees as a form: elements whose content or colour they may change */
export const customerFields = (d: CanvasDoc) => allElements(d).filter((e) => e.locks.content || e.locks.style || features(e).length > 0);

// ---- features an author opens to customers (Locks.extra) ------------------------------------

/** an element the customer may change entirely, as the author does */
/** a sticker a customer added: theirs to move, resize, turn and remove */
export const CUSTOMER_STICKER_LOCKS: Locks = { content: false, transform: true, delete: true, style: false };
/** the most stickers a customer adds in one save */
const MAX_ADDED_STICKERS = 12;

export const OPEN: Locks = { content: true, transform: true, delete: true, style: true, extra: 'all' };
export const ALL_FEATURES: Feature[] = ['font', 'size', 'arc', 'align', 'spacing', 'effects', 'fill', 'corners', 'opacity', 'crop', 'mask'];
/** the features each kind of element has; the background has its fill */
export const FEATURES_OF: Record<CanvasElement['type'] | 'background', Feature[]> = {
  text: ['font', 'size', 'arc', 'align', 'spacing', 'effects'],
  shape: ['fill', 'corners', 'opacity'],
  image: ['crop', 'mask'],
  background: ['fill'],
};
export const FEATURE_LABELS: Record<Feature, string> = {
  font: 'גופן ומודגש',
  size: 'גודל הטקסט',
  arc: 'קשת',
  align: 'יישור',
  spacing: 'ריווח אותיות ושורות',
  effects: 'אפקטים (צל, קו מתאר, רדיד)',
  fill: 'מילוי ומעבר צבע',
  corners: 'פינות מעוגלות',
  opacity: 'אטימות',
  crop: 'חיתוך וקירוב',
  mask: 'צורת המסגרת',
};

/** the features of `e` its customer may change ('all' gives every feature its kind has) */
export function features(e: { type?: CanvasElement['type']; locks: Locks }): Feature[] {
  const kind = FEATURES_OF[e.type ?? 'background'];
  const x = e.locks.extra;
  return x === 'all' ? kind : (x ?? []).filter((f) => kind.includes(f));
}
export const allows = (e: { type?: CanvasElement['type']; locks: Locks }, f: Feature) => features(e).includes(f);

// ---- validation ----------------------------------------------------------------------------

const MAX_ELEMENTS = 300;
const isNum = (v: unknown, min = -5000, max = 5000): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
export const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;

/**
 * A swap source instead of a library category: the customer picks from the backgrounds filed
 * on the template's places in the occasion tree and the nodes above them (src/lib/data/tree.ts).
 */
export const TREE_SWAP = 'tree';
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';

function locks(v: unknown): Locks | null {
  const l = v as Locks | null;
  if (!l || !isBool(l.content) || !isBool(l.transform) || !isBool(l.delete) || !isBool(l.style)) return null;
  // open entirely: the four switches are on too, so code that only knows them still lets the customer in
  if (l.extra === 'all') return { ...OPEN };
  const out: Locks = { content: l.content, transform: l.transform, delete: l.delete, style: l.style };
  if (l.extra === undefined) return out;
  if (!Array.isArray(l.extra) || !l.extra.every((f) => ALL_FEATURES.includes(f))) return null;
  const extra = ALL_FEATURES.filter((f) => (l.extra as Feature[]).includes(f));
  return extra.length ? { ...out, extra } : out;
}

/** undefined: absent; null: invalid */
function field(v: unknown): Field | undefined | null {
  if (v === undefined) return undefined;
  const f = v as Field | null;
  if (!f || typeof f.label !== 'string' || f.label.length > 60) return null;
  if (f.variable !== undefined && (typeof f.variable !== 'string' || !/^[a-z_][a-z0-9_]{0,40}$/.test(f.variable))) return null;
  if (f.detail !== undefined && !isBool(f.detail)) return null;
  return { label: f.label, ...(f.variable && { variable: f.variable }), ...(f.detail && { detail: true }) };
}

function fill(v: unknown): Fill | null {
  const f = v as Record<string, unknown> | null;
  if (!f || !isColor(f.color)) return null;
  if (f.type === 'solid') return { type: 'solid', color: f.color };
  if (f.type === 'linear' && isColor(f.color2) && isNum(f.angle, -360, 360)) return { type: 'linear', color: f.color, color2: f.color2, angle: f.angle };
  return null;
}

const opt = <T,>(v: T | undefined) => (v === undefined ? {} : v);
const PARTS = ['header', 'body', 'footer'];
const MASKS = ['circle', 'rounded', 'arch'];

/**
 * The optional properties every element type may carry. `bad` is set when one is present but invalid,
 * so the whole doc is refused rather than quietly losing it.
 */
function common(e: Record<string, unknown>) {
  const out: { group?: string; hidden?: true; pinned?: true; part?: WordingPart; wording?: true } = {};
  const bad =
    (e.group !== undefined && !isId(e.group)) ||
    (e.hidden !== undefined && !isBool(e.hidden)) ||
    (e.pinned !== undefined && !isBool(e.pinned)) ||
    (e.part !== undefined && !PARTS.includes(e.part as string)) ||
    (e.wording !== undefined && !isBool(e.wording));
  if (!bad) {
    if (e.group !== undefined) out.group = e.group as string;
    if (e.hidden) out.hidden = true;
    if (e.pinned) out.pinned = true;
    if (e.part !== undefined) out.part = e.part as WordingPart;
    if (e.wording) out.wording = true;
  }
  return { out, bad };
}

/** the text-only extras (arc, fit, effects); null when one is invalid */
function textExtras(e: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  if (e.arc !== undefined) {
    if (!isNum(e.arc, -100, 100)) return null;
    if (e.arc !== 0) out.arc = e.arc;
  }
  if (e.fit !== undefined) {
    if (e.fit !== 'shrink') return null;
    out.fit = 'shrink';
  }
  if (e.shadow !== undefined) {
    if (!isBool(e.shadow)) return null;
    if (e.shadow) out.shadow = true;
  }
  if (e.stroke !== undefined) {
    const s = e.stroke as Record<string, unknown> | null;
    if (!s || !isColor(s.color) || !isNum(s.width_mm, 0.05, 5)) return null;
    out.stroke = { color: s.color, width_mm: s.width_mm };
  }
  if (e.foil !== undefined) {
    if (e.foil !== 'gold' && e.foil !== 'silver') return null;
    out.foil = e.foil;
  }
  if (e.design_color !== undefined) {
    if (!isColor(e.design_color)) return null;
    out.design_color = e.design_color;
  }
  if (e.design_size !== undefined) {
    if (!isNum(e.design_size, 4, 400)) return null;
    out.design_size = e.design_size;
  }
  if (e.soft_breaks !== undefined) {
    if (!isBool(e.soft_breaks)) return null;
    if (e.soft_breaks) out.soft_breaks = true;
  }
  return out;
}

function element(e: Record<string, unknown> | null): CanvasElement | null {
  if (!e || !isId(e.id) || !isNum(e.x_mm) || !isNum(e.y_mm) || !isNum(e.rotation, -360, 360)) return null;
  const l = locks(e.locks);
  const f = field(e.field);
  const c = common(e);
  if (!l || f === null || c.bad) return null;
  const base = { id: e.id, x_mm: e.x_mm, y_mm: e.y_mm, rotation: e.rotation, locks: l, ...(f && { field: f }), ...c.out };

  if (e.type === 'text') {
    const font = e.font as Record<string, unknown> | null;
    if (typeof e.text !== 'string' || e.text.length > 2000 || !isNum(e.w_mm, 1, 2000)) return null;
    if (e.align !== 'right' && e.align !== 'center' && e.align !== 'left') return null;
    if (!font || typeof font.family !== 'string' || font.family.length > 60 || !isColor(font.color)) return null;
    if (!isNum(font.weight, 100, 900) || font.weight % 100 !== 0 || !isNum(font.size_pt, 4, 400)) return null;
    if (font.line_height !== undefined && !isNum(font.line_height, 0.5, 3)) return null;
    if (font.letter_spacing !== undefined && !isNum(font.letter_spacing, -20, 100)) return null;
    const extras = textExtras(e);
    if (!extras) return null;
    return {
      ...base,
      ...extras,
      type: 'text',
      w_mm: e.w_mm,
      text: e.text,
      align: e.align,
      font: {
        family: font.family,
        weight: font.weight,
        size_pt: font.size_pt,
        color: font.color,
        ...opt(font.line_height !== undefined ? { line_height: font.line_height as number } : undefined),
        ...opt(font.letter_spacing !== undefined ? { letter_spacing: font.letter_spacing as number } : undefined),
      },
    };
  }
  if (e.type === 'image') {
    if (!isNum(e.w_mm, 1, 5000) || !isNum(e.h_mm, 1, 5000) || !isId(e.asset_id)) return null;
    if (e.swap_collection_id !== undefined && !isId(e.swap_collection_id)) return null;
    if (e.colorOverride !== undefined && !isColor(e.colorOverride)) return null;
    if (e.mask !== undefined && !MASKS.includes(e.mask as string)) return null;
    let crop: { zoom: number; x: number; y: number } | undefined;
    if (e.crop !== undefined) {
      const k = e.crop as Record<string, unknown> | null;
      if (!k || !isNum(k.zoom, 1, 10) || !isNum(k.x, -1, 1) || !isNum(k.y, -1, 1)) return null;
      crop = { zoom: k.zoom, x: k.x, y: k.y };
    }
    return {
      ...base,
      type: 'image',
      w_mm: e.w_mm,
      h_mm: e.h_mm,
      asset_id: e.asset_id,
      ...(e.swap_collection_id !== undefined && { swap_collection_id: e.swap_collection_id as string }),
      ...(e.colorOverride !== undefined && { colorOverride: e.colorOverride as string }),
      ...(e.mask !== undefined && { mask: e.mask as 'circle' | 'rounded' | 'arch' }),
      ...(crop && { crop }),
    };
  }
  if (e.type === 'shape') {
    const fl = fill(e.fill);
    // a divider's line is thinner than a millimetre
    if (e.shape !== 'rect' || !isNum(e.w_mm, 0.1, 5000) || !isNum(e.h_mm, 0.1, 5000) || !fl) return null;
    if (e.corner_radius_mm !== undefined && !isNum(e.corner_radius_mm, 0, 2500)) return null;
    if (e.opacity !== undefined && !isNum(e.opacity, 0, 1)) return null;
    return {
      ...base,
      type: 'shape',
      shape: 'rect',
      w_mm: e.w_mm,
      h_mm: e.h_mm,
      fill: fl,
      ...(e.corner_radius_mm ? { corner_radius_mm: e.corner_radius_mm as number } : {}),
      ...(e.opacity !== undefined && e.opacity !== 1 && { opacity: e.opacity as number }),
    };
  }
  return null;
}

function background(v: unknown): BackgroundLayer | null {
  const b = v as Record<string, unknown> | null;
  if (!b) return null;
  const fl = fill(b.fill);
  const l = locks(b.locks);
  const f = field(b.field);
  if (!fl || !l || f === null) return null;
  if (b.swap_collection_id !== undefined && !isId(b.swap_collection_id)) return null;
  let image: BackgroundLayer['image'];
  if (b.image !== undefined) {
    const i = b.image as Record<string, unknown> | null;
    if (!i || !isId(i.asset_id) || (i.fit !== 'cover' && i.fit !== 'contain')) return null;
    if (i.colorOverride !== undefined && !isColor(i.colorOverride)) return null;
    image = { asset_id: i.asset_id, fit: i.fit, ...(i.colorOverride !== undefined && { colorOverride: i.colorOverride as string }) };
  }
  const box = (v: unknown): NonNullable<BackgroundLayer['text_area']> | null => {
    const a = v as Record<string, unknown> | null;
    const ok = (k: string) => typeof a?.[k] === 'number' && Number.isFinite(a[k] as number);
    if (!a || !['x_mm', 'y_mm', 'w_mm', 'h_mm'].every(ok) || (a.w_mm as number) <= 0 || (a.h_mm as number) <= 0) return null;
    return { x_mm: a.x_mm as number, y_mm: a.y_mm as number, w_mm: a.w_mm as number, h_mm: a.h_mm as number };
  };
  let text_area: BackgroundLayer['text_area'];
  if (b.text_area !== undefined) {
    text_area = box(b.text_area) ?? undefined;
    if (!text_area) return null;
  }
  // a wording set in several places (a title on top, the rest below): each area apart
  let text_areas: BackgroundLayer['text_areas'];
  if (b.text_areas !== undefined) {
    if (!Array.isArray(b.text_areas) || b.text_areas.length > 8) return null;
    const list = b.text_areas.map(box);
    if (list.some((x) => !x)) return null;
    text_areas = list as NonNullable<BackgroundLayer['text_areas']>;
  }
  return {
    fill: fl,
    locks: l,
    ...(image && { image }),
    ...(f && { field: f }),
    ...(b.swap_collection_id !== undefined && { swap_collection_id: b.swap_collection_id as string }),
    ...(text_area && { text_area }),
    ...(text_areas?.length && { text_areas }),
  };
}

/** what a saved text style carries: the look of a text, not its words, place or customer rules */
export type TextLook = Pick<TextElement, 'font' | 'align' | 'arc' | 'fit' | 'shadow' | 'stroke' | 'foil'>;
const LOOK_KEYS = ['font', 'align', 'arc', 'fit', 'shadow', 'stroke', 'foil'] as const;

/** A sanitized text look, or null: checked exactly as a text element's own fields are. */
export function validateTextLook(input: unknown): TextLook | null {
  const l = input as Record<string, unknown> | null;
  if (!l || typeof l !== 'object') return null;
  const probe = element({ id: 'look', type: 'text', x_mm: 0, y_mm: 0, w_mm: 100, rotation: 0, text: '', locks: LOCKED, ...pick(l, LOOK_KEYS) });
  if (!probe || probe.type !== 'text') return null;
  return pick(probe as unknown as Record<string, unknown>, LOOK_KEYS) as unknown as TextLook;
}

const pick = (o: Record<string, unknown>, keys: readonly string[]) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

/** Returns a sanitized v2 doc (unknown properties dropped), or null when the input is not valid. */
export function validateDoc(input: unknown): CanvasDoc | null {
  const d = input as { schema_version?: unknown; page?: Record<string, unknown>; layers?: Record<string, unknown>; guides?: unknown } | null;
  if (!d || d.schema_version !== 2 || !d.page || !d.layers) return null;
  const { width_mm, height_mm } = d.page;
  if (!isNum(width_mm, 20, 2000) || !isNum(height_mm, 20, 2000)) return null;
  const bg = background(d.layers.background);
  if (!bg) return null;
  const { content, overlay } = d.layers;
  if (!Array.isArray(content) || !Array.isArray(overlay) || content.length + overlay.length > MAX_ELEMENTS) return null;

  const ids = new Set<string>();
  const layer = (raw: unknown[]): CanvasElement[] | null => {
    const out: CanvasElement[] = [];
    for (const r of raw) {
      const el = element(r as Record<string, unknown> | null);
      if (!el || ids.has(el.id)) return null;
      ids.add(el.id);
      out.push(el);
    }
    return out;
  };
  const c = layer(content);
  const o = c && layer(overlay);
  if (!c || !o) return null;
  const g = guides(d.guides, width_mm, height_mm);
  if (g === null) return null;
  return { schema_version: 2, page: { width_mm, height_mm }, layers: { background: bg, content: c, overlay: o }, ...(g && { guides: g }) };
}

const MAX_GUIDES = 50;

/** undefined: none (or both lists empty); null: invalid */
function guides(v: unknown, W: number, H: number): { x: number[]; y: number[] } | undefined | null {
  if (v === undefined) return undefined;
  const g = v as { x?: unknown; y?: unknown } | null;
  if (!g || !Array.isArray(g.x) || !Array.isArray(g.y) || g.x.length > MAX_GUIDES || g.y.length > MAX_GUIDES) return null;
  if (!g.x.every((n) => isNum(n, 0, W)) || !g.y.every((n) => isNum(n, 0, H))) return null;
  return g.x.length || g.y.length ? { x: [...(g.x as number[])], y: [...(g.y as number[])] } : undefined;
}

// ---- edits by actor (design doc §4.3) ---------------------------------------------------------

export type Actor = 'author' | 'customer';

/**
 * The doc to store when `actor` sends `incoming` over `stored`. An author may change
 * anything (the doc is only validated). For a customer, every stored element takes from
 * the incoming doc only what its locks allow; new elements and reordering are ignored, but for stickers (props) the
 * customer added from the ones offered for this card (`sticker` on the asset),
 * and a missing element is removed only when its `delete` lock allows it. The server
 * never trusts the client, and the AI assistant goes through the same function.
 */
export function applyEdits(
  stored: CanvasDoc,
  incoming: unknown,
  actor: Actor,
  assets: { id: string; categoryId: string; inTree?: boolean; sticker?: boolean; role?: string; textArea?: Box; tone?: number; textColors?: TextColors; textAreas?: Frac[] }[] = [],
): CanvasDoc | null {
  if (actor === 'author') return validateDoc(incoming);
  const inc = incoming as { layers?: Record<string, unknown> } | null;
  if (!inc?.layers) return null;

  const sent = new Map<string, Record<string, unknown>>();
  for (const name of LAYERS) {
    const els = inc.layers[name];
    if (!Array.isArray(els)) continue;
    for (const e of els) if (e && typeof e === 'object' && typeof e.id === 'string') sent.set(e.id, e);
  }
  const { width_mm: W, height_mm: H } = stored.page;
  const swapOk = (asset: unknown, collection?: string) =>
    typeof asset === 'string' &&
    assets.some((a) => a.id === asset && (collection === TREE_SWAP ? a.inTree : !collection || a.categoryId === collection));

  const edit = (e: CanvasElement): CanvasElement | null => {
    const s = sent.get(e.id);
    if (!s) return e.locks.delete ? null : e;
    let out: CanvasElement = e;
    if (e.locks.transform) {
      // position stays inside the page; anything that is not a finite number is ignored
      const num = (v: unknown, a: number, b: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : d);
      out = { ...out, x_mm: num(s.x_mm, 0, W - 5, e.x_mm), y_mm: num(s.y_mm, 0, H - 5, e.y_mm), rotation: num(s.rotation, -360, 360, e.rotation) };
      if ('w_mm' in out) out = { ...out, w_mm: num(s.w_mm, 1, 2000, out.w_mm) };
      if (out.type !== 'text') out = { ...out, h_mm: num(s.h_mm, 1, 2000, out.h_mm) };
    }
    if (e.locks.content) {
      if (out.type === 'text' && typeof s.text === 'string') out = { ...out, text: s.text.slice(0, 500) };
      if (out.type === 'text') {
        // the size only shrinks, to fit longer words (fitText.ts): from the designed size down to 40% of it
        const base = out.design_size ?? out.font.size_pt;
        const sent = (s.font as { size_pt?: unknown } | undefined)?.size_pt;
        const size = isNum(sent, base * 0.4, base) ? sent : base;
        out = { ...out, font: { ...out.font, size_pt: size }, ...(size !== base || out.design_size !== undefined ? { design_size: base } : {}) };
      }
      if (out.type === 'image') out = swap(out, s, swapOk(s.asset_id, out.swap_collection_id));
    }
    if (e.locks.style) {
      // only the colour; the font and family stay as designed
      const color = out.type === 'text' ? (s.font as { color?: unknown } | undefined)?.color : (s.fill as { color?: unknown } | undefined)?.color;
      if (isColor(color) && out.type === 'text') out = { ...out, font: { ...out.font, color } };
      if (isColor(color) && out.type === 'shape') out = { ...out, fill: { type: 'solid', color } };
    }
    return takeFeatures(out, s);
  };

  let bg = stored.layers.background;
  const sb = inc.layers.background as { fill?: { color?: unknown }; image?: Record<string, unknown> } | undefined;
  if (sb && bg.locks.content && sb.image) {
    const img = sb.image;
    const ok = swapOk(img.asset_id, bg.swap_collection_id);
    const asset_id = ok ? (img.asset_id as string) : bg.image?.asset_id;
    if (asset_id) {
      bg = {
        ...bg,
        image: { asset_id, fit: bg.image?.fit ?? 'cover', ...(isColor(img.colorOverride) && { colorOverride: img.colorOverride }) },
      };
    }
  }
  if (sb && allows(bg, 'fill') && fill(sb.fill)) bg = { ...bg, fill: fill(sb.fill)! };
  else if (sb && bg.locks.style && isColor(sb.fill?.color)) bg = { ...bg, fill: { type: 'solid', color: sb.fill.color } };

  const keep = (els: CanvasElement[]) => els.map(edit).filter((e): e is CanvasElement => e !== null);
  // the stickers the customer added: only pictures offered as stickers for this card, as a sticker (moved, resized and
  // removed by the customer, never swapped or restyled), a few at a time
  const had = new Set([...stored.layers.content, ...stored.layers.overlay].map((e) => e.id));
  const offered = new Set(assets.filter((a) => a.sticker).map((a) => a.id));
  const added: CanvasElement[] = [];
  for (const [id, s] of sent) {
    if (had.has(id) || added.length >= MAX_ADDED_STICKERS || s.type !== 'image' || !offered.has(s.asset_id as string)) continue;
    const { field: _f, swap_collection_id: _s, colorOverride: _c, locks: _l, ...rest } = s;
    const el = element({ ...rest, locks: CUSTOMER_STICKER_LOCKS });
    if (el?.type === 'image' && el.w_mm <= stored.page.width_mm * 2 && el.h_mm <= stored.page.height_mm * 2) added.push(el);
  }
  let doc: CanvasDoc = { ...stored, layers: { background: bg, content: [...keep(stored.layers.content), ...added], overlay: keep(stored.layers.overlay) } };
  // a swapped background: the wording moves into its text area in a colour that reads on it, worked out here from the
  // stored card (the customer may not move or resize the texts themselves)
  const was = stored.layers.background.image?.asset_id;
  const now = bg.image?.asset_id;
  if (now && now !== was) {
    const info = new Map(assets.map((a) => [a.id, a]));
    doc = fitWording(doc, was ? info.get(was) : undefined, info.get(now), (id) => info.get(id)?.role === 'decor');
  }
  return validateDoc(doc);
}

/** what each feature lets the customer send: properties of the element, and of a text's font */
const FEATURE_KEYS: Record<Feature, { top?: string[]; font?: string[] }> = {
  font: { font: ['family', 'weight'] },
  size: { font: ['size_pt'], top: ['fit'] },
  arc: { top: ['arc'] },
  align: { top: ['align'] },
  spacing: { font: ['line_height', 'letter_spacing'] },
  effects: { top: ['shadow', 'stroke', 'foil'] },
  fill: { top: ['fill'] },
  corners: { top: ['corner_radius_mm'] },
  opacity: { top: ['opacity'] },
  crop: { top: ['crop'] },
  mask: { top: ['mask'] },
};

/**
 * Takes from the sent element what each opened feature covers. A property the client left out was
 * turned off (JSON drops what is unset). A feature whose values do not pass validation is ignored.
 */
function takeFeatures(e: CanvasElement, s: Record<string, unknown>): CanvasElement {
  let out = e;
  for (const f of features(e)) {
    const keys = FEATURE_KEYS[f];
    const next = { ...out } as Record<string, unknown>;
    for (const k of keys.top ?? []) {
      if (s[k] === undefined) delete next[k];
      else next[k] = s[k];
    }
    if (keys.font && out.type === 'text') {
      const sf = s.font as Record<string, unknown> | undefined;
      if (!sf || typeof sf !== 'object') continue;
      const font = { ...out.font } as Record<string, unknown>;
      for (const k of keys.font) {
        if (sf[k] === undefined) delete font[k];
        else font[k] = sf[k];
      }
      next.font = font;
    }
    const checked = element(next);
    if (checked && checked.type === out.type) out = checked;
  }
  return out;
}

/** a flat colour replaces the image; picking an image again (no colour sent) clears it */
function swap<T extends { asset_id: string; colorOverride?: string }>(el: T, s: Record<string, unknown>, assetOk: boolean): T {
  const { colorOverride: _old, ...rest } = el;
  void _old;
  return {
    ...(rest as T),
    asset_id: assetOk ? (s.asset_id as string) : el.asset_id,
    ...(isColor(s.colorOverride) && { colorOverride: s.colorOverride }),
  };
}

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
