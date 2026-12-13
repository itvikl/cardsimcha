/**
 * Checks of card format v2: validation, migrateV1 and what applyEdits lets each actor change.
 *   npm run test:canvas
 */
import assert from 'node:assert/strict';
import { applyEdits, emptyDoc, features, FIELD_LOCKS, findElement, LOCKED, moveInLayer, moveTo, OPEN, validateDoc, validateTextLook } from '../src/lib/canvas';
import { migrateV1, toV2, type CanvasDocV1 } from '../src/lib/canvas-v1';
import { DIVIDERS, newDivider } from '../src/lib/elements';
import type { CanvasDoc, ImageElement, ShapeElement, TextElement } from '../src/lib/types';
import { DARK_TEXT, fitWording, readableColor } from '../src/lib/wordingFit';
import { partsOf, swapWording, wordingParts, type WordingSource } from '../src/lib/wordingSwap';
import { colorsOfTexts } from '../src/lib/wordingParts';
import { composeTemplate } from '../src/lib/composeTemplate';
import { fitScore, labelAreas, shapeOf } from '../src/lib/wordingShape';

let n = 0;
function test(name: string, fn: () => void) {
  fn();
  n++;
  console.log('ok ', name);
}
const clone = <T,>(v: T): T => structuredClone(v);
const text = (d: CanvasDoc, id: string) => findElement(d, id)?.el as TextElement;

const assets = [
  { id: 'a-bg1', categoryId: 'c-bg' },
  { id: 'a-bg2', categoryId: 'c-bg' },
  { id: 'a-other', categoryId: 'c-other' },
];

// a v1 card like the imported wedding card: the signature was saved under the background
const v1: CanvasDocV1 = {
  schema_version: 1,
  page: { width_mm: 148, height_mm: 210, background: '#FAF8F3' },
  elements: [
    { id: 'sig', type: 'text', x_mm: 10, y_mm: 190, w_mm: 60, rotation: 0, z: 0, text: 'בברכה', align: 'center', font: { family: 'Heebo', weight: 400, size_pt: 12, color: '#000000' } },
    { id: 'bg', type: 'image', x_mm: 0, y_mm: 0, w_mm: 148, h_mm: 210, rotation: 0, z: 1, asset_id: 'a-bg1', swappable: true, swapCategoryId: 'c-bg', label: 'רקע' },
    { id: 'title', type: 'text', x_mm: 14, y_mm: 20, w_mm: 120, rotation: 0, z: 2, text: 'חתונה', align: 'center', font: { family: 'Heebo', weight: 700, size_pt: 30, color: '#1F3A2E' } },
    { id: 'groom', type: 'text', x_mm: 14, y_mm: 60, w_mm: 120, rotation: 0, z: 3, text: 'שם החתן', align: 'center', editable: true, label: 'שם החתן', font: { family: 'Heebo', weight: 700, size_pt: 20, color: '#1F3A2E' } },
    { id: 'box', type: 'rect', x_mm: 20, y_mm: 100, w_mm: 50, h_mm: 20, rotation: 0, z: 4, fill: '#E4ECE3' },
  ],
};

const doc = migrateV1(v1)!;

test('migrateV1: full-page image becomes the background, with its swap rules', () => {
  const bg = doc.layers.background;
  assert.equal(bg.fill.color, '#FAF8F3');
  assert.deepEqual(bg.image, { asset_id: 'a-bg1', fit: 'cover' });
  assert.equal(bg.locks.content, true);
  assert.equal(bg.swap_collection_id, 'c-bg');
  assert.equal(bg.field?.label, 'רקע');
});

test('migrateV1: the element saved under the background is now content above it', () => {
  assert.deepEqual(doc.layers.content.map((e) => e.id), ['sig', 'title', 'groom', 'box']);
  assert.equal(doc.layers.overlay.length, 0);
});

test('migrateV1: editable text → content/transform/style locks + field; others locked', () => {
  assert.deepEqual(text(doc, 'groom').locks, { content: true, transform: true, delete: false, style: true });
  assert.deepEqual(text(doc, 'groom').field, { label: 'שם החתן' });
  assert.deepEqual(text(doc, 'title').locks, LOCKED);
  assert.equal(text(doc, 'title').field, undefined);
});

test('migrateV1: rect → shape with a solid fill', () => {
  const box = findElement(doc, 'box')!.el;
  assert.equal(box.type, 'shape');
  assert.deepEqual(box.type === 'shape' && box.fill, { type: 'solid', color: '#E4ECE3' });
});

test('toV2: v2 passes through validation, junk is rejected', () => {
  assert.deepEqual(toV2(doc), doc);
  assert.equal(toV2({ schema_version: 3 }), null);
  assert.equal(toV2(null), null);
});

test('validateDoc: drops unknown properties, rejects duplicate ids and bad colours', () => {
  const d = clone(doc) as unknown as { layers: { content: Record<string, unknown>[] } };
  d.layers.content[0].evil = '<script>';
  assert.equal('evil' in validateDoc(d)!.layers.content[0], false);
  const dup = clone(doc);
  dup.layers.overlay.push(clone(dup.layers.content[0]));
  assert.equal(validateDoc(dup), null);
  const bad = clone(doc);
  bad.layers.background.fill.color = 'red';
  assert.equal(validateDoc(bad), null);
});

test('author: may change anything', () => {
  const inc = clone(doc);
  text(inc, 'title').text = 'מזל טוב';
  inc.layers.content.pop();
  const out = applyEdits(doc, inc, 'author')!;
  assert.equal(text(out, 'title').text, 'מזל טוב');
  assert.equal(findElement(out, 'box'), null);
});

test('customer: changes a field text, colour and position', () => {
  const inc = clone(doc);
  Object.assign(text(inc, 'groom'), { text: 'דן', x_mm: 30, y_mm: 70 });
  text(inc, 'groom').font.color = '#C9A24B';
  const out = applyEdits(doc, inc, 'customer', assets)!;
  const g = text(out, 'groom');
  assert.equal(g.text, 'דן');
  assert.equal(g.font.color, '#C9A24B');
  assert.deepEqual([g.x_mm, g.y_mm], [30, 70]);
});

test('customer: cannot change locked elements, size or font of a field', () => {
  const inc = clone(doc);
  text(inc, 'title').text = 'פריצה';
  text(inc, 'title').font.color = '#FF0000';
  text(inc, 'groom').font.size_pt = 200;
  text(inc, 'groom').font.family = 'Arial';
  const out = applyEdits(doc, inc, 'customer', assets)!;
  assert.equal(text(out, 'title').text, 'חתונה');
  assert.equal(text(out, 'title').font.color, '#1F3A2E');
  assert.equal(text(out, 'groom').font.size_pt, 20);
  assert.equal(text(out, 'groom').font.family, 'Heebo');
});

test('customer: cannot delete, add or reorder; can delete only what the lock allows', () => {
  const inc = clone(doc);
  inc.layers.content = inc.layers.content.filter((e) => e.id !== 'groom').reverse();
  inc.layers.overlay.push({ ...clone(text(doc, 'groom')), id: 'new' });
  const out = applyEdits(doc, inc, 'customer', assets)!;
  assert.deepEqual(out.layers.content.map((e) => e.id), ['sig', 'title', 'groom', 'box']);
  assert.equal(out.layers.overlay.length, 0);

  const deletable = clone(doc);
  text(deletable, 'groom').locks = { ...FIELD_LOCKS, delete: true };
  const gone = applyEdits(deletable, { layers: { ...deletable.layers, content: deletable.layers.content.filter((e) => e.id !== 'groom') } }, 'customer', assets)!;
  assert.equal(findElement(gone, 'groom'), null);
});

test('customer: position is kept inside the page; a locked field does not move', () => {
  const inc = clone(doc);
  Object.assign(text(inc, 'groom'), { x_mm: 9999, y_mm: -50 });
  Object.assign(text(inc, 'title'), { x_mm: 0, y_mm: 0 });
  const out = applyEdits(doc, inc, 'customer', assets)!;
  assert.deepEqual([text(out, 'groom').x_mm, text(out, 'groom').y_mm], [148 - 5, 0]);
  assert.deepEqual([text(out, 'title').x_mm, text(out, 'title').y_mm], [14, 20]);
});

test('customer: swaps the background only within its collection, or picks a plain colour', () => {
  const swap = (image: object) => applyEdits(doc, { layers: { ...clone(doc.layers), background: { ...doc.layers.background, image } } }, 'customer', assets)!;
  assert.equal(swap({ asset_id: 'a-bg2' }).layers.background.image?.asset_id, 'a-bg2');
  assert.equal(swap({ asset_id: 'a-other' }).layers.background.image?.asset_id, 'a-bg1');
  assert.equal(swap({ asset_id: 'a-bg1', colorOverride: '#2F5D46' }).layers.background.image?.colorOverride, '#2F5D46');
  // the fill is not theirs to change (style lock off)
  const fill = applyEdits(doc, { layers: { ...clone(doc.layers), background: { ...doc.layers.background, fill: { type: 'solid', color: '#000000' } } } }, 'customer', assets)!;
  assert.equal(fill.layers.background.fill.color, '#FAF8F3');
});

test('customer: a locked background cannot be swapped', () => {
  const locked = clone(doc);
  locked.layers.background.locks = LOCKED;
  const out = applyEdits(locked, { layers: { ...clone(locked.layers), background: { ...locked.layers.background, image: { asset_id: 'a-bg2' } } } }, 'customer', assets)!;
  assert.equal(out.layers.background.image?.asset_id, 'a-bg1');
});

test('customer: an image swap needs the content lock and the right collection', () => {
  const d = clone(doc);
  const photo: ImageElement = { id: 'photo', type: 'image', x_mm: 0, y_mm: 0, w_mm: 40, h_mm: 40, rotation: 0, asset_id: 'a-bg1', locks: { ...LOCKED, content: true }, swap_collection_id: 'c-bg' };
  d.layers.overlay.push(photo);
  const send = (asset_id: string) => applyEdits(d, { layers: { ...clone(d.layers), overlay: [{ ...photo, asset_id }] } }, 'customer', assets)!;
  assert.equal((findElement(send('a-bg2'), 'photo')!.el as ImageElement).asset_id, 'a-bg2');
  assert.equal((findElement(send('a-other'), 'photo')!.el as ImageElement).asset_id, 'a-bg1');
});

test('moveInLayer: reordering never leaves the layer', () => {
  const d = clone(doc);
  d.layers.overlay.push({ ...clone(text(doc, 'groom')), id: 'top' });
  const out = moveInLayer(d, 'top', 'back');
  assert.deepEqual(out.layers.overlay.map((e) => e.id), ['top']);
  assert.deepEqual(moveInLayer(d, 'box', 'back').layers.content.map((e) => e.id), ['box', 'sig', 'title', 'groom']);
});

test('moveTo: puts an element at a place in either layer, and nowhere else', () => {
  const d = clone(doc);
  const into = moveTo(d, 'title', 'overlay', 0);
  assert.deepEqual(into.layers.overlay.map((e) => e.id), ['title']);
  assert.ok(!into.layers.content.some((e) => e.id === 'title'));
  assert.deepEqual(moveTo(d, 'box', 'content', 0).layers.content.map((e) => e.id), ['box', 'sig', 'title', 'groom']);
  assert.deepEqual(moveTo(d, 'sig', 'content', 99).layers.content.map((e) => e.id), ['title', 'groom', 'box', 'sig']);
  assert.equal(moveTo(d, 'nope', 'content', 0), d);
});

test('validateTextLook: keeps a look, drops words, place and customer rules, refuses a bad value', () => {
  const look = {
    font: { family: 'Heebo', weight: 700, size_pt: 24, color: '#14342C', letter_spacing: 2 },
    align: 'center',
    arc: 30,
    foil: 'gold',
    stroke: { color: '#FFFFFF', width_mm: 0.2 },
  };
  assert.deepEqual(validateTextLook({ ...look, text: 'שלום', x_mm: 9, locks: FIELD_LOCKS, field: { label: 'x' } }), look);
  assert.equal(validateTextLook({ ...look, arc: 500 }), null);
  assert.equal(validateTextLook({ ...look, font: { ...look.font, color: 'red' } }), null);
  assert.equal(validateTextLook({ align: 'center' }), null);
  assert.equal(validateTextLook(null), null);
});

test('emptyDoc is valid', () => {
  assert.ok(validateDoc(emptyDoc(148, 210)));
});

// ---- the editor-tool fields (editor port, step 2) ----

const toolDoc = (): CanvasDoc => {
  const d = clone(doc);
  const t = text(d, 'groom');
  Object.assign(t, {
    arc: 40, fit: 'shrink', shadow: true, stroke: { color: '#FFFFFF', width_mm: 0.3 }, foil: 'gold', design_color: '#1F3A2E',
    group: 'g1', part: 'header', field: { label: 'שם החתן', detail: true },
  });
  t.font = { ...t.font, line_height: 1.4, letter_spacing: 2 };
  const box = findElement(d, 'box')!.el;
  Object.assign(box, { fill: { type: 'linear', color: '#14342C', color2: '#2F5D46', angle: 90 }, corner_radius_mm: 4, opacity: 0.6, hidden: true, pinned: true });
  d.layers.overlay.push({ id: 'pic', type: 'image', x_mm: 10, y_mm: 10, w_mm: 30, h_mm: 30, rotation: 0, asset_id: 'a-bg1', locks: LOCKED, mask: 'circle', crop: { zoom: 1.5, x: 0.2, y: -0.4 } });
  d.layers.background.fill = { type: 'linear', color: '#FBF4E4', color2: '#EAD8B6', angle: 135 };
  d.guides = { x: [74], y: [10, 200] };
  return d;
};

test('validateDoc: keeps every editor-tool field as it is', () => {
  const d = toolDoc();
  assert.deepEqual(validateDoc(d), d);
});

test('validateDoc: a bad editor-tool value refuses the whole doc', () => {
  const bad: [string, (d: CanvasDoc) => void][] = [
    ['arc past 100', (d) => Object.assign(text(d, 'groom'), { arc: 140 })],
    ['unknown foil', (d) => Object.assign(text(d, 'groom'), { foil: 'bronze' })],
    ['stroke without colour', (d) => Object.assign(text(d, 'groom'), { stroke: { width_mm: 1 } })],
    ['unknown part', (d) => Object.assign(text(d, 'groom'), { part: 'middle' })],
    ['gradient without a second colour', (d) => Object.assign(findElement(d, 'box')!.el, { fill: { type: 'linear', color: '#000000', angle: 0 } })],
    ['opacity above 1', (d) => Object.assign(findElement(d, 'box')!.el, { opacity: 2 })],
    ['crop off the picture', (d) => Object.assign(findElement(d, 'pic')!.el, { crop: { zoom: 1, x: 3, y: 0 } })],
    ['unknown mask', (d) => Object.assign(findElement(d, 'pic')!.el, { mask: 'star' })],
    ['guide off the page', (d) => (d.guides = { x: [500], y: [] })],
  ];
  for (const [name, spoil] of bad) {
    const d = toolDoc();
    spoil(d);
    assert.equal(validateDoc(d), null, name);
  }
});

test('validateDoc: defaults are dropped (arc 0, opacity 1, false flags, empty guides)', () => {
  const d = toolDoc();
  Object.assign(text(d, 'groom'), { arc: 0, shadow: false });
  Object.assign(findElement(d, 'box')!.el, { opacity: 1, hidden: false });
  d.guides = { x: [], y: [] };
  const out = validateDoc(d)!;
  assert.equal(text(out, 'groom').arc, undefined);
  assert.equal(text(out, 'groom').shadow, undefined);
  assert.equal((findElement(out, 'box')!.el as { opacity?: number }).opacity, undefined);
  assert.equal(findElement(out, 'box')!.el.hidden, undefined);
  assert.equal(out.guides, undefined);
});

test('customer: cannot change the author-only fields, even on a field they may edit', () => {
  const d = toolDoc();
  const sent = clone(d);
  Object.assign(text(sent, 'groom'), { arc: -80, foil: 'silver', part: 'footer', group: 'mine', hidden: true, text: 'נועם' });
  sent.guides = { x: [1], y: [1] };
  const out = applyEdits(d, sent, 'customer', assets)!;
  const g = text(out, 'groom');
  assert.equal(g.text, 'נועם');
  assert.equal(g.arc, 40);
  assert.equal(g.foil, 'gold');
  assert.equal(g.part, 'header');
  assert.equal(g.group, 'g1');
  assert.equal(g.hidden, undefined);
  assert.deepEqual(out.guides, { x: [74], y: [10, 200] });
});

test('validateDoc: every divider kind is valid (their lines are thinner than 1 mm)', () => {
  for (const kind of DIVIDERS) {
    const d = emptyDoc(148, 210);
    d.layers.content.push(...newDivider(d, kind.id));
    assert.ok(validateDoc(d), kind.id);
  }
});

test('migrateV1: the business-ads tool fields map onto v2', () => {
  const src: CanvasDocV1 = {
    schema_version: 1,
    page: { width_mm: 148, height_mm: 210, background: '#FBF4E4', background2: '#EAD8B6', backgroundAngle: 135 },
    elements: [
      {
        id: 't', type: 'text', x_mm: 10, y_mm: 20, w_mm: 120, rotation: 0, z: 1, text: 'בשעה טובה', align: 'center', editable: true, label: 'שמות', detail: true,
        font: { family: 'Heebo', weight: 700, size_pt: 20, color: '#7A5A1E' },
        arc: 50, letterSpacing: 3, lineHeight: 1.3, fit: 'shrink', shadow: true, stroke: { color: '#FFFFFF', width_mm: 0.2 }, foil: 'gold', designColor: '#7A5A1E', group: 'g', locked: true,
      },
      { id: 'r', type: 'rect', x_mm: 20, y_mm: 100, w_mm: 50, h_mm: 20, rotation: 0, z: 2, fill: '#14342C', fill2: '#2F5D46', angle: 90, cornerRadius_mm: 3, opacity: 0.5, hidden: true },
      { id: 'p', type: 'image', x_mm: 30, y_mm: 140, w_mm: 30, h_mm: 30, rotation: 0, z: 3, asset_id: 'a-bg1', mask: 'arch', crop: { zoom: 2, x: 0, y: 0.5 } },
    ],
  };
  const out = migrateV1(src)!;
  assert.deepEqual(out.layers.background.fill, { type: 'linear', color: '#FBF4E4', color2: '#EAD8B6', angle: 135 });
  const t = text(out, 't');
  assert.deepEqual(t.font, { family: 'Heebo', weight: 700, size_pt: 20, color: '#7A5A1E', line_height: 1.3, letter_spacing: 3 });
  assert.deepEqual(t.field, { label: 'שמות', detail: true });
  assert.equal(t.arc, 50);
  assert.equal(t.fit, 'shrink');
  assert.equal(t.shadow, true);
  assert.equal(t.foil, 'gold');
  assert.equal(t.design_color, '#7A5A1E');
  assert.equal(t.group, 'g');
  assert.equal(t.pinned, true);
  const r = findElement(out, 'r')!.el as { fill: unknown; corner_radius_mm?: number; opacity?: number; hidden?: boolean };
  assert.deepEqual(r.fill, { type: 'linear', color: '#14342C', color2: '#2F5D46', angle: 90 });
  assert.equal(r.corner_radius_mm, 3);
  assert.equal(r.opacity, 0.5);
  assert.equal(r.hidden, true);
  const p = findElement(out, 'p')!.el as ImageElement;
  assert.equal(p.mask, 'arch');
  assert.deepEqual(p.crop, { zoom: 2, x: 0, y: 0.5 });
});

test('locks.extra: a list keeps known features in order; junk is refused; all turns the four switches on', () => {
  const d = clone(doc);
  text(d, 'groom').locks = { ...FIELD_LOCKS, extra: ['arc', 'font'] };
  assert.deepEqual(text(validateDoc(d)!, 'groom').locks.extra, ['font', 'arc']);
  text(d, 'groom').locks = { ...FIELD_LOCKS, extra: [] };
  assert.equal('extra' in text(validateDoc(d)!, 'groom').locks, false);
  (text(d, 'groom').locks as unknown as { extra: unknown }).extra = ['hack'];
  assert.equal(validateDoc(d), null);
  text(d, 'title').locks = { ...LOCKED, extra: 'all' };
  text(d, 'groom').locks = FIELD_LOCKS;
  assert.deepEqual(text(validateDoc(d)!, 'title').locks, OPEN);
  assert.deepEqual(features(text(d, 'title')), ['font', 'size', 'arc', 'align', 'spacing', 'effects']);
  // a text has no crop: a feature of another kind opens nothing
  assert.deepEqual(features({ type: 'text', locks: { ...LOCKED, extra: ['crop'] } }), []);
});

test('customer: an opened arc and font change; size, still closed, does not', () => {
  const d = clone(doc);
  text(d, 'groom').locks = { ...FIELD_LOCKS, extra: ['arc', 'font'] };
  const inc = clone(d);
  Object.assign(text(inc, 'groom'), { arc: 40, shadow: true });
  Object.assign(text(inc, 'groom').font, { family: 'Arial', weight: 400, size_pt: 99 });
  const once = applyEdits(d, inc, 'customer', assets)!;
  const g = text(once, 'groom');
  assert.equal(g.arc, 40);
  assert.deepEqual([g.font.family, g.font.weight, g.font.size_pt], ['Arial', 400, 20]);
  assert.equal(g.shadow, undefined);
  // straightening it again: the arc is left out of what is sent
  const back = clone(inc);
  delete text(back, 'groom').arc;
  assert.equal(text(applyEdits(once, back, 'customer', assets)!, 'groom').arc, undefined);
  // an arc out of range is ignored, the rest still applies
  const bad = clone(inc);
  text(bad, 'groom').arc = 500;
  const b = text(applyEdits(d, bad, 'customer', assets)!, 'groom');
  assert.equal(b.arc, undefined);
  assert.equal(b.font.family, 'Arial');
});

test('customer: an element opened entirely changes like the author does, but not its rules', () => {
  const d = clone(doc);
  text(d, 'title').locks = OPEN;
  text(d, 'title').field = { label: 'כותרת' };
  const inc = clone(d);
  const t = text(inc, 'title');
  Object.assign(t, { text: 'בר מצווה', arc: -30, align: 'right', foil: 'gold', fit: 'shrink', x_mm: 5, part: 'header', group: 'g1' });
  Object.assign(t.font, { family: 'Arial', size_pt: 44, letter_spacing: 2 });
  t.locks = LOCKED;
  t.field = { label: 'פריצה', variable: 'x' };
  const o = text(applyEdits(d, inc, 'customer', assets)!, 'title');
  assert.deepEqual([o.text, o.arc, o.align, o.foil, o.fit, o.x_mm], ['בר מצווה', -30, 'right', 'gold', 'shrink', 5]);
  assert.deepEqual([o.font.family, o.font.size_pt, o.font.letter_spacing], ['Arial', 44, 2]);
  assert.deepEqual(o.locks, OPEN);
  assert.deepEqual(o.field, { label: 'כותרת' });
  assert.equal(o.part, undefined);
  assert.equal(o.group, undefined);
});

test('customer: an opened background fill takes a gradient; colour alone stays flat', () => {
  const d = clone(doc);
  d.layers.background.locks = { ...LOCKED, style: true };
  const inc = clone(d);
  inc.layers.background.fill = { type: 'linear', color: '#111111', color2: '#222222', angle: 45 };
  assert.deepEqual(applyEdits(d, inc, 'customer', assets)!.layers.background.fill, { type: 'solid', color: '#111111' });
  d.layers.background.locks = { ...LOCKED, style: true, extra: ['fill'] };
  assert.deepEqual(applyEdits(d, inc, 'customer', assets)!.layers.background.fill, { type: 'linear', color: '#111111', color2: '#222222', angle: 45 });
});

// ---- a background swapped: the wording moves into the new text area (wordingFit.ts) ----------------------------------

/** an imported card: background a-bg1 (text area 20,20 100x100, dark), a decoration layer, a sticker, two texts */
function imported(): CanvasDoc {
  const d = emptyDoc(210, 297);
  d.layers.background = { fill: { type: 'solid', color: '#FFFFFF' }, image: { asset_id: 'a-bg1', fit: 'cover' }, locks: { ...LOCKED, content: true }, swap_collection_id: 'tree' };
  const t = (id: string, y: number): TextElement => ({ id, type: 'text', x_mm: 20, y_mm: y, w_mm: 100, rotation: 0, text: id, align: 'center', locks: FIELD_LOCKS, field: { label: id }, font: { family: 'Heebo', weight: 400, size_pt: 20, color: '#F5D27A' }, design_color: '#F5D27A', design_size: 20 });
  d.layers.content = [
    { id: 'sticker', type: 'image', x_mm: 150, y_mm: 250, w_mm: 30, h_mm: 30, rotation: 0, asset_id: 'a-st', locks: { ...LOCKED, transform: true } } as ImageElement,
    { id: 'decor', type: 'image', x_mm: 0, y_mm: 0, w_mm: 210, h_mm: 297, rotation: 0, asset_id: 'a-dec', locks: LOCKED } as ImageElement,
    t('top', 20),
    t('bottom', 100),
  ];
  return d;
}
const swapAssets = [
  { id: 'a-bg1', categoryId: 'c', inTree: true, role: 'background', textArea: { x_mm: 20, y_mm: 20, w_mm: 100, h_mm: 100 }, tone: 0.02 },
  { id: 'a-bg2', categoryId: 'c', inTree: true, role: 'background', textArea: { x_mm: 100, y_mm: 150, w_mm: 50, h_mm: 50 }, tone: 0.9 },
  { id: 'a-plain', categoryId: 'c', inTree: true },
  { id: 'a-dec', categoryId: 'c', role: 'decor' },
  { id: 'a-st', categoryId: 'c', role: 'sticker' },
];
const swapInfo = new Map(swapAssets.map((a) => [a.id, a]));
const isDecor = (id: string) => swapInfo.get(id)?.role === 'decor';

test('fitWording: texts and decoration move and scale into the new text area; the sticker stays', () => {
  const out = fitWording(imported(), swapInfo.get('a-bg1'), swapInfo.get('a-bg2'), isDecor);
  const top = text(out, 'top');
  // half the size, centred on the new area: 125 + (20 - 70) / 2 = 100
  assert.deepEqual([top.x_mm, top.y_mm, top.w_mm, top.font.size_pt, top.design_size], [100, 150, 50, 10, 10]);
  const decor = findElement(out, 'decor')!.el as ImageElement;
  assert.deepEqual([decor.x_mm, decor.y_mm, decor.w_mm, decor.h_mm], [90, 140, 105, 148.5]);
  const sticker = findElement(out, 'sticker')!.el as ImageElement;
  assert.deepEqual([sticker.x_mm, sticker.y_mm, sticker.w_mm], [150, 250, 30]);
});

test('fitWording: a light colour on a light background turns dark; the designer colour comes back on a dark one', () => {
  const light = fitWording(imported(), swapInfo.get('a-bg1'), swapInfo.get('a-bg2'), isDecor);
  assert.equal(text(light, 'top').font.color, DARK_TEXT);
  const back = fitWording(light, swapInfo.get('a-bg2'), swapInfo.get('a-bg1'), isDecor);
  assert.equal(text(back, 'top').font.color, '#F5D27A');
  assert.deepEqual([text(back, 'top').x_mm, text(back, 'top').y_mm, text(back, 'top').font.size_pt], [20, 20, 20]);
  assert.equal(readableColor('#000000', 0.9), '#000000');
});

test('fitWording: a plain picture (no text area, no tone) leaves the wording as it is', () => {
  const d = imported();
  assert.deepEqual(fitWording(d, swapInfo.get('a-bg1'), swapInfo.get('a-plain'), () => false), d);
});

test('customer: swapping the background moves the wording on the server, whatever positions the client sent', () => {
  const d = imported();
  const inc = clone(d);
  inc.layers.background.image = { asset_id: 'a-bg2', fit: 'cover' };
  (inc.layers.content[2] as TextElement).x_mm = 3; // not the customer's to move
  const out = applyEdits(d, inc, 'customer', swapAssets)!;
  assert.equal(out.layers.background.image?.asset_id, 'a-bg2');
  assert.deepEqual([text(out, 'top').x_mm, text(out, 'top').y_mm, text(out, 'top').font.color], [100, 150, DARK_TEXT]);
  // saving again on the same background moves nothing
  const again = applyEdits(out, clone(out), 'customer', swapAssets)!;
  assert.deepEqual([text(again, 'top').x_mm, text(again, 'top').y_mm], [100, 150]);
});

test("fitWording: the card's own text area wins over its background's, and follows the swap", () => {
  const d = imported();
  // this page of the picture set its texts lower than the picture's first page did
  d.layers.background.text_area = { x_mm: 20, y_mm: 120, w_mm: 100, h_mm: 100 };
  const out = fitWording(d, swapInfo.get('a-bg1'), swapInfo.get('a-bg2'), isDecor);
  // 'bottom' sat at y 100, 70 above the card's area's centre (170): half of that above the new centre (175)
  assert.equal(text(out, 'bottom').y_mm, 140);
  assert.deepEqual(out.layers.background.text_area, { x_mm: 100, y_mm: 150, w_mm: 50, h_mm: 50 });
  assert.deepEqual(validateDoc(out)?.layers.background.text_area, { x_mm: 100, y_mm: 150, w_mm: 50, h_mm: 50 });
});

test('fitWording: a sticker beside the wording moves with it; the height shrinks the wording to 85% at most', () => {
  const d = imported();
  // rings just under the wording (area 20..120): they belong to it
  d.layers.content.push({ id: 'rings', type: 'image', x_mm: 60, y_mm: 122, w_mm: 20, h_mm: 10, rotation: 0, asset_id: 'a-st', locks: { ...LOCKED, transform: true } } as ImageElement);
  // a wide, low area: the width allows 1.5, the height only 0.4, so the wording takes 0.85
  const low = { textArea: { x_mm: 30, y_mm: 100, w_mm: 150, h_mm: 40 } };
  const out = fitWording(d, swapInfo.get('a-bg1'), low, isDecor);
  assert.equal(text(out, 'top').font.size_pt, 17);
  const rings = findElement(out, 'rings')!.el as ImageElement;
  // centre 105,120; (60,122) is 10 left of and 52 below the old centre (70,70): 105 - 8.5, 120 + 44.2
  assert.deepEqual([rings.x_mm, rings.y_mm, rings.w_mm], [96.5, 164.2, 17]);
  assert.equal((findElement(out, 'sticker')!.el as ImageElement).y_mm, 250);
});

test('customer: adds an offered sticker (with sticker locks); one not offered, or not a picture, is dropped', () => {
  const d = imported();
  const inc = clone(d);
  const add = (id: string, asset: string) =>
    ({ id, type: 'image', x_mm: 40, y_mm: 40, w_mm: 50, h_mm: 50, rotation: 0, asset_id: asset, locks: OPEN, field: { label: 'x' } }) as ImageElement;
  inc.layers.content.push(add('cake', 'a-cake'), add('other', 'a-bg2'));
  inc.layers.overlay.push({ ...add('t', 'a-cake'), type: 'text' } as unknown as ImageElement);
  const assets = [...swapAssets, { id: 'a-cake', categoryId: 'c', role: 'sticker', sticker: true }];
  const out = applyEdits(d, inc, 'customer', assets)!;
  const cake = findElement(out, 'cake')?.el as ImageElement;
  assert.ok(cake);
  assert.deepEqual(cake.locks, { content: false, transform: true, delete: true, style: false });
  assert.equal(cake.field, undefined);
  assert.equal(findElement(out, 'other'), null);
  assert.equal(findElement(out, 't'), null);
  // and the customer can take it off again
  const without = clone(out);
  without.layers.content = without.layers.content.filter((e) => e.id !== 'cake');
  assert.equal(findElement(applyEdits(out, without, 'customer', assets)!, 'cake'), null);
});

// a wording from the library: three texts and its decoration, set in a 50 mm box at the top corner of an A4 page
function libraryWording(): WordingSource {
  const t = (id: string, y: number, label: string): TextElement => ({ id, type: 'text', x_mm: 10, y_mm: y, w_mm: 50, rotation: 0, text: id, align: 'center', locks: FIELD_LOCKS, field: { label }, font: { family: 'Heebo', weight: 400, size_pt: 10, color: '#F5D27A' }, design_color: '#F5D27A', design_size: 10 });
  return {
    page: { width_mm: 210, height_mm: 297 },
    area: { x_mm: 10, y_mm: 10, w_mm: 50, h_mm: 50 },
    elements: [
      { id: 'wdec', type: 'image', x_mm: 0, y_mm: 0, w_mm: 210, h_mm: 297, rotation: 0, asset_id: 'a-dec2', locks: LOCKED } as ImageElement,
      t('w1', 10, 'top'),
      t('w2', 30, 'ברכה'),
      t('w3', 50, 'חתימה'),
    ],
  };
}
const decorToo = (id: string) => id === 'a-dec' || id === 'a-dec2';
const cardWithArea = () => {
  const d = imported();
  d.layers.background.text_area = { x_mm: 20, y_mm: 20, w_mm: 100, h_mm: 100 };
  (d.layers.content[2] as TextElement).text = 'דנה';
  return d;
};

test("wording swap: the whole wording comes in, fitted to the card's area and recoloured; filled details stay", () => {
  const out = swapWording(cardWithArea(), libraryWording(), { tone: 0.9, isDecor: decorToo });
  assert.ok(!('error' in out));
  const texts = out.layers.content.filter((e): e is TextElement => e.type === 'text');
  assert.equal(texts.length, 3);
  // twice the size, centred on the card's area: 70 + (10 - 35) * 2 = 20
  assert.deepEqual([texts[0].x_mm, texts[0].y_mm, texts[0].w_mm, texts[0].font.size_pt], [20, 20, 100, 20]);
  assert.equal(texts[0].text, 'דנה');
  assert.equal(texts[1].text, 'w2');
  assert.equal(texts[0].font.color, DARK_TEXT);
  assert.deepEqual(texts.map((t) => t.part), ['header', 'body', 'footer']);
  // the old texts and decoration went, the sticker stayed, the new decoration came
  assert.equal(findElement(out, 'top'), null);
  assert.equal(findElement(out, 'decor'), null);
  assert.ok(findElement(out, 'sticker'));
  assert.equal(out.layers.content.filter((e) => e.type === 'image' && e.asset_id === 'a-dec2').length, 1);
  assert.deepEqual(out.layers.background.text_area, { x_mm: 20, y_mm: 20, w_mm: 100, h_mm: 100 });
  assert.ok(validateDoc(out));
});

test("wording swap: one part swaps only that part, and the card's other texts are marked with theirs", () => {
  const out = swapWording(cardWithArea(), libraryWording(), { part: 'header', tone: null, isDecor: decorToo });
  assert.ok(!('error' in out));
  const texts = out.layers.content.filter((e): e is TextElement => e.type === 'text');
  assert.deepEqual(texts.map((t) => [t.text, t.part]), [['דנה', 'header'], ['bottom', 'body']]);
  assert.equal(findElement(out, 'top'), null);
  assert.ok(findElement(out, 'decor'));
  assert.equal(texts[0].font.color, '#F5D27A');
  // a part the wording doesn't have is refused
  const two = libraryWording();
  two.elements = two.elements.slice(0, 3);
  assert.deepEqual(wordingParts(two.elements), ['header', 'body']);
  assert.ok('error' in swapWording(cardWithArea(), two, { part: 'footer', isDecor: decorToo }));
});

test('wording parts: a small line over the title and the title lines are the header; the signature is the footer', () => {
  const t = (id: string, y: number, size: number): TextElement => ({ id, type: 'text', x_mm: 10, y_mm: y, w_mm: 100, rotation: 0, text: id, align: 'center', locks: FIELD_LOCKS, font: { family: 'Heebo', weight: 400, size_pt: size, color: '#000000' } });
  const shabbat = [t('bsd', 10, 8), t('title', 20, 46), t('sub', 42, 20), t('blessing', 60, 12), t('love', 90, 12), t('family', 97, 18)];
  const parts = partsOf(shabbat);
  assert.deepEqual(shabbat.map((e) => parts.get(e.id)), ['header', 'header', 'header', 'body', 'footer', 'footer']);
  // marked parts win over the guess
  const marked = partsOf([{ ...shabbat[0], part: 'body' }, shabbat[1]]);
  assert.deepEqual([...marked.entries()], [['bsd', 'body']]);
});

test("background text colours: a swap colours each text by its part from the new background's set", () => {
  const to = { ...swapInfo.get('a-bg2')!, textColors: { header: '#123456', footer: '#ABCDEF' } };
  const out = fitWording(cardWithArea(), swapInfo.get('a-bg1'), to, isDecor);
  // two texts: the top one is the header, the other the body, which has no colour of its own and takes the header's
  assert.equal(text(out, 'top').font.color, '#123456');
  assert.equal(text(out, 'bottom').font.color, '#123456');
  // without a set, the dark/light choice as before
  assert.equal(text(fitWording(cardWithArea(), swapInfo.get('a-bg1'), swapInfo.get('a-bg2'), isDecor), 'top').font.color, DARK_TEXT);
  // a wording swap onto a background with a set: the footer takes its own colour
  const swapped = swapWording(cardWithArea(), libraryWording(), { tone: 0.9, textColors: { header: '#123456', body: '#222222', footer: '#ABCDEF' }, isDecor: decorToo });
  assert.ok(!('error' in swapped));
  const colors = swapped.layers.content.filter((e): e is TextElement => e.type === 'text').map((t) => t.font.color);
  assert.deepEqual(colors, ['#123456', '#222222', '#ABCDEF']);
  // an import gives its background the page's own colours, per part
  const page = libraryWording().elements.filter((e): e is TextElement => e.type === 'text');
  page[0].design_color = '#aa0000';
  assert.deepEqual(colorsOfTexts(page), { header: '#AA0000', body: '#F5D27A', footer: '#F5D27A' });
});

test('text areas: a title in its own area goes to the top area, the rest to the bottom one; a panel moves with its texts', () => {
  const d = imported();
  // a title at the top (y 20) and the rest below (y 100): two areas, with a shaded panel under the lower texts
  d.layers.background.text_areas = [
    { x_mm: 20, y_mm: 20, w_mm: 100, h_mm: 20 },
    { x_mm: 20, y_mm: 100, w_mm: 100, h_mm: 40 },
  ];
  d.layers.background.text_area = { x_mm: 20, y_mm: 20, w_mm: 100, h_mm: 120 };
  const panel: ShapeElement = { id: 'panel', type: 'shape', shape: 'rect', x_mm: 20, y_mm: 100, w_mm: 100, h_mm: 40, rotation: 0, fill: { type: 'solid', color: '#573C1E' }, opacity: 0.17, locks: LOCKED, wording: true };
  const own: ShapeElement = { id: 'own', type: 'shape', shape: 'rect', x_mm: 170, y_mm: 260, w_mm: 20, h_mm: 20, rotation: 0, fill: { type: 'solid', color: '#573C1E' }, locks: LOCKED };
  d.layers.content.splice(2, 0, panel, own);
  assert.ok(validateDoc(d));
  // the new background: a band at the top and a box lower down, each 50 mm wide
  const to = { textAreas: [{ x: 0.25, y: 0.05, w: 50 / 210, h: 20 / 297 }, { x: 0.25, y: 0.6, w: 50 / 210, h: 20 / 297 }] };
  const out = fitWording(d, undefined, to, isDecor);
  const top = text(out, 'top');
  const bottom = text(out, 'bottom');
  assert.ok(top.y_mm < 30, `title at ${top.y_mm}`);
  assert.ok(bottom.y_mm > 170, `body at ${bottom.y_mm}`);
  const p = findElement(out, 'panel')!.el as ShapeElement;
  assert.ok(p.y_mm > 170 && Math.abs(p.w_mm - 50) < 0.5, `panel ${p.x_mm},${p.y_mm} ${p.w_mm}`);
  // the card's own shape away from the wording stays; the card keeps both areas where the wording landed
  const o = findElement(out, 'own')!.el as ShapeElement;
  assert.deepEqual([o.x_mm, o.y_mm], [170, 260]);
  assert.equal(out.layers.background.text_areas?.length, 2);
  // into a background with one area, the larger group goes into it, and the small one (a label) stays where it was
  const one = fitWording(d, undefined, { textAreas: [{ x: 0.5, y: 0.5, w: 0.25, h: 0.2 }] }, isDecor);
  assert.equal(one.layers.background.text_areas?.length, 2);
  assert.deepEqual([text(one, 'top').x_mm, text(one, 'top').y_mm], [20, 20]);
  assert.ok(text(one, 'bottom').y_mm >= 148, `body at ${text(one, 'bottom').y_mm}`);
});

test('wording swap: the new wording brings its shaded panel, and the old one goes', () => {
  const card = cardWithArea();
  const old: ShapeElement = { id: 'oldpanel', type: 'shape', shape: 'rect', x_mm: 20, y_mm: 60, w_mm: 100, h_mm: 20, rotation: 0, fill: { type: 'solid', color: '#000000' }, opacity: 0.2, locks: LOCKED, wording: true };
  card.layers.content.push(old);
  const w = libraryWording();
  w.elements.push({ id: 'wpanel', type: 'shape', shape: 'rect', x_mm: 10, y_mm: 28, w_mm: 50, h_mm: 10, rotation: 0, fill: { type: 'solid', color: '#573C1E' }, opacity: 0.17, locks: LOCKED, wording: true });
  const out = swapWording(card, w, { isDecor: decorToo });
  assert.ok(!('error' in out));
  assert.equal(findElement(out, 'oldpanel'), null);
  const panels = out.layers.content.filter((e): e is ShapeElement => e.type === 'shape' && !!e.wording);
  assert.equal(panels.length, 1);
  // twice the size, as the texts: 70 + (10 - 35) * 2 = 20, 70 + (28 - 35) * 2 = 56
  assert.deepEqual([panels[0].x_mm, panels[0].y_mm, panels[0].w_mm, panels[0].h_mm, panels[0].opacity], [20, 56, 100, 20, 0.17]);
  // one part leaves the panels
  const part = swapWording(card, w, { part: 'header', isDecor: decorToo });
  assert.ok(!('error' in part) && findElement(part, 'oldpanel'));
});

test("a template from the library: the wording in the background's area and colours, stickers along the bottom", () => {
  const bg = {
    id: 'a-violin', categoryId: 'c-bg', name: 'כינור', file: 'v.jpg', width: 1130, height: 1600, createdAt: '', role: 'background' as const,
    aspect: 210 / 297, textAreas: [{ x: 0.2, y: 0.3, w: 0.6, h: 0.3 }], textColors: { header: '#8A6A40', body: '#4A4036', footer: '#8A6A40' },
  };
  const sticker = { id: 'a-star', categoryId: 'c-st', name: 'כוכב', file: 's.png', width: 200, height: 100, createdAt: '', role: 'sticker' as const };
  const out = composeTemplate({ background: bg, wording: { ...libraryWording(), aspect: 210 / 297 }, stickers: [sticker], isDecor: decorToo });
  assert.ok(!('error' in out));
  assert.ok(validateDoc(out));
  assert.deepEqual(out.page, { width_mm: 210, height_mm: 297 });
  assert.equal(out.layers.background.image?.asset_id, 'a-violin');
  assert.equal(out.layers.background.swap_collection_id, 'tree');
  const texts = out.layers.content.filter((e): e is TextElement => e.type === 'text');
  assert.equal(texts.length, 3);
  // inside the area: 42 to 168 across, from 89.1 down
  for (const t of texts) assert.ok(t.x_mm >= 41.9 && t.x_mm + t.w_mm <= 168.1 && t.y_mm >= 89, `${t.id} at ${t.x_mm},${t.y_mm}`);
  for (const t of texts) assert.ok(['#8A6A40', '#4A4036'].includes(t.font.color), t.font.color);
  // the decoration comes with the wording; the sticker sits at the bottom, centred, its own shape
  assert.ok(out.layers.content.some((e) => e.type === 'image' && e.asset_id === 'a-dec2'));
  const st = out.layers.content.find((e): e is ImageElement => e.type === 'image' && e.asset_id === 'a-star')!;
  assert.ok(st && st.locks.transform && st.locks.delete && !st.locks.content);
  assert.equal(Math.round(st.w_mm / st.h_mm), 2);
  assert.ok(Math.abs(st.y_mm + st.h_mm - 289) < 0.1 && Math.abs(st.x_mm + st.w_mm / 2 - 105) < 0.1);
  // a wording of another shape doesn't go on it
  const square = composeTemplate({ background: bg, wording: { ...libraryWording(), page: { width_mm: 200, height_mm: 200 }, aspect: 1 }, isDecor: decorToo });
  assert.ok('error' in square);
});

// a wording like the birthday card's: a wide two-line head, a narrower body, a wide signature
function birthdayWording(): WordingSource & { aspect: number } {
  const t = (id: string, y: number, size: number, text: string, w = 120): TextElement => ({
    id, type: 'text', x_mm: (148 - w) / 2, y_mm: y, w_mm: w, rotation: 0, text, align: 'center', locks: FIELD_LOCKS, field: { label: id },
    font: { family: 'Heebo', weight: 700, size_pt: size, color: '#8A6A40' }, design_size: size,
  });
  return {
    page: { width_mm: 148, height_mm: 210 }, aspect: 148 / 210,
    area: { x_mm: 14, y_mm: 30, w_mm: 120, h_mm: 80 },
    elements: [
      t('h1', 30, 36, 'מזל טוב!'),
      t('h2', 46, 28, 'ליום הולדתך'),
      t('b1', 66, 10, 'עד מאה ועשרים בבריאות, שמחה ונחת,\nושכל משאלות לבך יתמלאו לטובה', 44),
      t('f1', 100, 16, 'באהבה רבה, מכל המשפחה'),
    ],
  };
}

// the birthday wording's background, with an area for each part: a title area, a narrow body column, a closing line
const partAreas = (bodyW: number) => [
  { x: 0.2, y: 0.25, w: 0.6, h: 0.1, part: 'header' as const },
  { x: 0.5 - bodyW / 2, y: 0.37, w: bodyW, h: 0.3, part: 'body' as const },
  { x: 0.2, y: 0.69, w: 0.6, h: 0.08, part: 'footer' as const },
];
const partBg = (textAreas: { x: number; y: number; w: number; h: number; part?: 'header' | 'body' | 'footer' }[]) =>
  ({ id: 'a-v', categoryId: 'c', name: 'v', file: 'v', width: 148, height: 210, createdAt: '', role: 'background' as const, aspect: 148 / 210, textAreas });
const textH = (t: TextElement) => t.text.split('\n').length * t.font.size_pt * 0.3528 * 1.25;

test('each part into its own area: the head in the title area, the body in its column, the signature below', () => {
  const out = composeTemplate({ background: partBg(partAreas(0.5)), wording: birthdayWording(), isDecor: () => false });
  assert.ok(!('error' in out));
  assert.ok(validateDoc(out));
  const texts = out.layers.content.filter((e): e is TextElement => e.type === 'text');
  const by = (l: string) => texts.find((t) => t.field?.label === l)!;
  // in mm on 148x210: title 52.5 to 73.5, body 77.7 to 140.7, closing 144.9 to 161.7
  const inside = (t: TextElement, y0: number, y1: number) => assert.ok(t.y_mm >= y0 - 0.05 && t.y_mm + textH(t) <= y1 + 0.05, `${t.field?.label} at ${t.y_mm}..${t.y_mm + textH(t)}`);
  inside(by('h1'), 52.5, 73.5);
  inside(by('h2'), 52.5, 73.5);
  inside(by('b1'), 77.7, 140.7);
  inside(by('f1'), 144.9, 161.7);
  // the two-line head shrinks the most (28.35mm tall into 21mm); the rest may come out larger, by 1.3 times at most, so
  // the head stays clearly larger than the body
  const ratio = by('h1').font.size_pt / by('b1').font.size_pt;
  assert.ok(ratio >= 3.6 / 1.3 - 0.01 && ratio <= 3.6 + 0.01, String(ratio));
  assert.ok(by('h1').font.size_pt > 26 && by('h1').font.size_pt < 27, String(by('h1').font.size_pt));
  // each text knows its part from here on; the card keeps one area round all of it
  assert.deepEqual(texts.map((t) => t.part), ['header', 'header', 'body', 'footer']);
  assert.ok(out.layers.background.text_area && !out.layers.background.text_areas);
  // a body column wide enough: the body keeps its own lines
  assert.ok(!by('b1').soft_breaks);
});

test('a body column narrower than the body: it breaks onto more lines instead of shrinking', () => {
  const out = composeTemplate({ background: partBg(partAreas(0.2)), wording: birthdayWording(), isDecor: () => false });
  assert.ok(!('error' in out));
  assert.ok(validateDoc(out));
  const texts = out.layers.content.filter((e): e is TextElement => e.type === 'text');
  const b1 = texts.find((t) => t.field?.label === 'b1')!;
  const h1 = texts.find((t) => t.field?.label === 'h1')!;
  // as large as beside the wide column: no smaller than the head's shrink lets it
  assert.ok(h1.font.size_pt / b1.font.size_pt <= 3.6 / 1.3 + 0.01, String(h1.font.size_pt / b1.font.size_pt));
  // in the column's width (29.6mm), on more lines than its two
  assert.deepEqual([b1.x_mm, b1.w_mm], [59.2, 29.6]);
  assert.ok(b1.soft_breaks && b1.text.split('\n').length > 2, b1.text);
  // the fit score says the same as the layout
  assert.equal(fitScore(emptyDoc(148, 210), birthdayWording(), partBg(partAreas(0.2))), Math.round((h1.font.size_pt / 36) * 100) / 100);
  // onto a background with a wide body area the breaks it was given come out again
  const wide = fitWording(out, partBg(partAreas(0.2)), partBg(partAreas(0.6)), () => false);
  const b2 = wide.layers.content.find((e): e is TextElement => e.type === 'text' && e.field?.label === 'b1')!;
  assert.ok(!b2.soft_breaks && !b2.text.includes('\n'), b2.text);
  // onto a background without parts the wording moves as one again
  const plain = fitWording(out, partBg(partAreas(0.2)), partBg([{ x: 0.1, y: 0.2, w: 0.8, h: 0.6 }]), () => false);
  assert.ok(plain.layers.content.every((e) => e.type !== 'text' || (e.x_mm >= 14.7 && e.x_mm + e.w_mm <= 133.3)));
});

test("a wording's shape comes from its texts: a wide head and signature over a narrower body", () => {
  const shape = shapeOf(birthdayWording().elements);
  assert.deepEqual(shape.parts.map((p) => p.part), ['header', 'body', 'footer']);
  const [head, body, foot] = shape.parts;
  assert.ok(body.w < head.w - 0.15 && body.w < foot.w - 0.15, JSON.stringify(shape.parts.map((p) => p.w)));
  assert.equal(shape.kind, 'hourglass');
  assert.equal(body.lines, 2);
  assert.ok(Math.abs(head.h + body.h + foot.h - 1) < 0.02);
  assert.ok(shape.label.includes('ראש') && shape.label.includes('גוף'));
  // even widths: a column
  const column = shapeOf(birthdayWording().elements.map((e) => (e.type === 'text' ? { ...e, x_mm: 14, w_mm: 120, text: 'א'.repeat(200) } : e)));
  assert.equal(column.kind, 'column');
});

test('an import labels an area that holds one part only; an area with several parts is for all of the wording', () => {
  const texts = birthdayWording().elements.filter((e): e is TextElement => e.type === 'text');
  const areas = [{ x_mm: 10, y_mm: 25, w_mm: 128, h_mm: 34 }, { x_mm: 10, y_mm: 62, w_mm: 128, h_mm: 50 }];
  const labelled = labelAreas(areas, texts);
  assert.equal(labelled[0].part, 'header');
  assert.equal(labelled[1].part, undefined);
  // one area: for all of it
  assert.equal(labelAreas([areas[0]], texts)[0].part, undefined);
});

test('how well a wording fits: the size it comes out at against its designed size; no areas, as designed', () => {
  const w = birthdayWording();
  const page = emptyDoc(148, 210);
  // an area as wide as its own: as designed
  assert.equal(fitScore(page, w, { textAreas: [{ x: 14 / 148, y: 30 / 210, w: 120 / 148, h: 80 / 210 }] }), 1);
  // a narrow column of half its width: half its size
  assert.equal(fitScore(page, w, { textAreas: [{ x: 0.3, y: 0.2, w: 60 / 148, h: 0.6 }] }), 0.5);
  // no areas anywhere: it keeps its place
  assert.equal(fitScore(page, w, {}), 1);
  // on an A4 card the same column fits as on A5: the score is against the page's size
  const a4 = emptyDoc(210, 297);
  assert.equal(fitScore(a4, w, { textAreas: [{ x: 0.3, y: 0.2, w: 60 / 148, h: 0.6 }] }), 0.5);
});

console.log(`\n${n} passed`);
