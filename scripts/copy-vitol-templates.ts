/**
 * One-off: copies Vitol's catalogue (the old site's collections in the same Firebase project) into this app's
 * v2_ collections and v2/ storage. His data is only read, never changed.
 *   npx tsx scripts/copy-vitol-templates.ts --dry   # only report
 *   npx tsx scripts/copy-vitol-templates.ts         # copy (safe to run again: everything is written by id)
 * Copies: templates (projects kind=template, converted to card format v2, thumbnails), image categories and
 * images (files into v2/assets/platform/), home-page topics (carousel order). Not users, designs or purchases.
 * A category whose name is already here is merged into the existing one (and the cards' swap lists follow).
 */
import { allTopics, topicId } from '../src/lib/data/topics';
import { assetFileKey } from '../src/lib/data/library';
import { bucket, col } from '../src/lib/data/firestore';
import { toV2 } from '../src/lib/canvas-v1';
import { allElements } from '../src/lib/canvas';
import { parseAudience } from '../src/lib/topics';
import type { Audience } from '../src/lib/categories';

const dry = process.argv.includes('--dry');
const db = col('users').firestore;
const ROOT = 'v2/';
const date = (v: unknown) => (v ? new Date(String(v)) : new Date());
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

async function copyFile(from: string, to: string) {
  const dest = bucket().file(ROOT + to);
  if ((await dest.exists())[0]) return true;
  const src = bucket().file(from);
  if (!(await src.exists())[0]) return false;
  if (!dry) await src.copy(dest);
  return true;
}

let ops: [FirebaseFirestore.DocumentReference, object][] = [];
async function flush() {
  if (!dry) for (let i = 0; i < ops.length; i += 400) {
    const b = db.batch();
    for (const [ref, data] of ops.slice(i, i + 400)) b.set(ref, data, { merge: true });
    await b.commit();
  }
  ops = [];
}

// --- categories: Vitol id -> our collection id (merged by name) ---
const ourCols = (await col('collections').get()).docs.map((d) => ({ id: d.id, name: d.get('name') as string }));
const colOf = new Map<string, string>();
for (const d of (await db.collection('categories').get()).docs) {
  const name = String(d.get('name'));
  const same = ourCols.find((c) => c.name === name);
  if (same) { colOf.set(d.id, same.id); continue; }
  ourCols.push({ id: d.id, name });
  colOf.set(d.id, d.id);
  ops.push([col('collections').doc(d.id), { name, description: d.get('description') ?? '', createdAt: date(d.get('createdAt')) }]);
}
const newCols = ops.length;
await flush();

// --- images ---
let imgs = 0, missingFiles: string[] = [];
for (const d of (await db.collection('images').get()).docs) {
  const v = d.data();
  if (!(await copyFile(`uploads/${v.file}`, assetFileKey(v.file)))) { missingFiles.push(`image ${v.file}`); continue; }
  ops.push([col('assets').doc(d.id), {
    collectionId: colOf.get(v.categoryId) ?? null, kind: 'image', name: v.name ?? '', fileKey: assetFileKey(v.file),
    width: v.width, height: v.height, createdAt: date(v.createdAt),
  }]);
  imgs++;
}
await flush();

// --- topics: our placed ones first, then Vitol's carousel in its order ---
const known = await allTopics();
const placed = known.filter((t) => t.sortOrder >= 0).sort((a, b) => a.sortOrder - b.sortOrder);
const slides = (await db.collection('carousel').get()).docs.map((d) => d.data()).sort((a, b) => a.order - b.order);
let order = placed.length;
const slideImage = (img: unknown) => (typeof img === 'string' && (img.startsWith('template:') || /^\/api\/uploads\/[0-9a-f-]{36}\.(png|jpg|webp|gif)$/.test(img)) ? img : null);
for (const s of slides) {
  const ours = known.find((t) => t.name === s.name);
  if (ours && ours.sortOrder >= 0) continue; // already on our home page: leave it where it is
  ops.push([col('topics').doc(ours?.id ?? topicId(s.name)), {
    name: s.name, audience: parseAudience(s.audience) ?? 'private', coverUrl: slideImage(s.image), hidden: !!s.hidden, sortOrder: order++,
  }]);
}
const topicNamesHere = new Set([...known.map((t) => t.name), ...slides.map((s) => s.name)]);
const topicCount = ops.length;
await flush();

// --- templates ---
let tpl = 0, thumbs = 0; const failed: string[] = [];
for (const d of (await db.collection('projects').where('kind', '==', 'template').get()).docs) {
  const v = d.data();
  const raw = typeof v.canvas === 'string' ? JSON.parse(v.canvas) : v.canvas;
  const canvas = toV2(raw);
  if (!canvas) { failed.push(`${d.id} ${v.name}`); continue; }
  // swap lists point at the merged categories
  const bg = canvas.layers.background;
  if (bg.swap_collection_id) bg.swap_collection_id = colOf.get(bg.swap_collection_id) ?? bg.swap_collection_id;
  for (const e of allElements(canvas)) if (e.type === 'image' && e.swap_collection_id) e.swap_collection_id = colOf.get(e.swap_collection_id) ?? e.swap_collection_id;

  let thumbnailKey: string | null = null;
  const file = typeof v.thumbnail === 'string' ? v.thumbnail.replace(/^\/api\/uploads\//, '').split('?')[0] : '';
  if (file && /^[\w.-]+\.(png|jpg|jpeg|webp|gif)$/.test(file)) {
    const key = `thumbnails/${d.id}.${file.split('.').pop()}`;
    if (await copyFile(`uploads/${file}`, key)) { thumbnailKey = key; thumbs++; } else missingFiles.push(`thumbnail ${file}`);
  }
  const topic: string = v.topic ?? '';
  if (topic && !topicNamesHere.has(topic)) {
    topicNamesHere.add(topic);
    ops.push([col('topics').doc(topicId(topic)), { name: topic, audience: 'private' as Audience, coverUrl: null, hidden: false, sortOrder: -1 }]);
  }
  ops.push([col('templates').doc(d.id), {
    name: v.name ?? 'תבנית', topicId: topic ? topicId(topic) : null, canvas, status: v.status === 'published' ? 'published' : 'draft',
    thumbnailKey, createdAt: date(v.createdAt), updatedAt: date(v.updatedAt), ...(v.status === 'published' && { publishedAt: date(v.updatedAt) }),
  }]);
  tpl++;
}
await flush();

console.log(dry ? 'dry run, nothing written:' : 'copied:', {
  newCategories: newCols, mergedCategories: colOf.size - newCols, images: imgs, topics: topicCount,
  templates: tpl, thumbnails: thumbs, unconvertible: failed.length, missingFiles: missingFiles.length,
});
for (const f of failed) console.log('  could not convert', f);
for (const f of missingFiles.slice(0, 20)) console.log('  missing file', f);
process.exit(0);
