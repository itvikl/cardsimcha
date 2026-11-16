import sharp, { type Metadata } from 'sharp';
import { readDesign } from '../agent/importDesign';
import type { Audience } from '../categories';
import { FIELD_LOCKS, LOCKED, PAGE_PRESETS, validateDoc } from '../canvas';
import { listFonts } from '../data/fonts';
import { newId } from '../data/ids';
import { addImage, assetFileKey, createCategory, listCategories } from '../data/library';
import { createTemplate, topicConflictFor } from '../data/projects';
import { claimJob, finishJob, type UploadJob } from '../data/uploadJobs';
import { files } from '../files';
import { BUILTIN_FONTS } from '../fonts';
import { cleanDesign } from '../importClean';
import type { TextElement } from '../types';

// The work behind an upload, the same wherever it runs: the Cloud Function (functions/) when the file lands in
// storage, or the app's own route (UPLOADS_WORKER=app). Each job is taken once (claimJob), so the two never both run it.

/** what each kind takes, checked when the upload starts and again here */
export const UPLOAD_RULES = {
  image: { types: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'], maxBytes: 40 * 1024 * 1024 },
  design: { types: ['image/png', 'image/jpeg', 'image/webp'], maxBytes: 40 * 1024 * 1024 },
} as const;

const EXT: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };

/** a failure the admin should read as it is (anything else is logged and reported in general words) */
export class UploadError extends Error {}

/** Runs one uploaded job to its end; the job records the result or the error. False when another worker had it. */
export async function runJob(jobId: string): Promise<boolean> {
  const job = await claimJob(jobId);
  if (!job) return false;
  try {
    const data = await files.get(job.fileKey);
    if (!data) throw new UploadError('הקובץ לא הגיע. נסו להעלות שוב.');
    const result = job.kind === 'image' ? await addLibraryImage(job, data) : await templateFromDesign(data, job);
    await finishJob(jobId, { result });
  } catch (e) {
    if (!(e instanceof UploadError)) console.error(`upload job ${jobId} failed`, e);
    await finishJob(jobId, { error: e instanceof UploadError ? e.message : 'העיבוד נכשל. נסו שוב.' });
  } finally {
    await files.remove([job.fileKey]).catch(() => undefined);
  }
  return true;
}

/** the size of a picture as it shows (a phone photo's rotation applied), or an UploadError */
async function sizeOf(data: Buffer): Promise<{ width: number; height: number }> {
  let meta: Metadata;
  try {
    meta = await sharp(data).metadata();
  } catch {
    throw new UploadError('הקובץ אינו תמונה תקינה');
  }
  if (!meta.width || !meta.height) throw new UploadError('הקובץ אינו תמונה תקינה');
  const turned = (meta.orientation ?? 1) >= 5;
  return turned ? { width: meta.height, height: meta.width } : { width: meta.width, height: meta.height };
}

/** an image into the library: stored as it came, measured here (the browser's word is not needed) */
async function addLibraryImage(job: UploadJob, data: Buffer): Promise<UploadJob['result']> {
  const ext = EXT[job.contentType];
  if (!ext || !job.categoryId) throw new UploadError('סוג קובץ לא נתמך (PNG, JPG, WebP, GIF)');
  const { width, height } = await sizeOf(data);
  const assetId = newId();
  const file = assetId + ext;
  await files.put(assetFileKey(file), data, job.contentType);
  const asset = await addImage({ id: assetId, categoryId: job.categoryId, name: job.name.replace(/\.[^.]+$/, '').slice(0, 100) || 'תמונה', file, width, height });
  if (!asset) {
    await files.remove([assetFileKey(file)]);
    throw new UploadError('הקטגוריה נמחקה');
  }
  return { assetId, file, width, height };
}

// ---- a finished design as a picture → a draft template ----------------------------------------------------

const PT_TO_MM = 25.4 / 72;
const CATEGORY = 'עיצובים מיובאים';
/** what the model sees and what is kept: enough to print a card, and less than an image request's limit */
const MODEL_SIDE = 1568;
const KEEP_SIDE = 3000;

/** the page: the preset of this shape, or a page of this shape 200 mm on its long side */
function pageFor(ratio: number) {
  const preset = PAGE_PRESETS.find((p) => Math.abs(p.width_mm / p.height_mm / ratio - 1) < 0.02);
  if (preset) return { width_mm: preset.width_mm, height_mm: preset.height_mm };
  return ratio >= 1 ? { width_mm: 200, height_mm: 200 / ratio } : { width_mm: 200 * ratio, height_mm: 200 };
}

/** the shared category that keeps imported backgrounds, made the first time */
async function importCategoryId(): Promise<string> {
  const made = await createCategory(CATEGORY, 'רקעים של עיצובים שיובאו מתמונה');
  if (made) return made.id;
  const found = (await listCategories()).find((c) => c.name === CATEGORY);
  if (!found) throw new Error('import category missing');
  return found.id;
}

/**
 * A finished design as a picture in, a draft template out. The model reads its texts, they are wiped from the
 * picture, and they come back as live text over it: the clean picture is the background layer, each text a customer
 * field in the content layer. A first draft for the admin to go over in the editor: the fonts are the closest it
 * found, and over a photograph a wiped place shows (`rough` counts those).
 */
export async function templateFromDesign(original: Buffer, opts: { name: string; topic?: string; audience?: Audience }): Promise<UploadJob['result']> {
  const topic = opts.topic ?? '';
  if (opts.audience) {
    const why = await topicConflictFor(topic, opts.audience);
    if (why) throw new UploadError(why);
  }
  await sizeOf(original);

  const fonts = [...new Set([...BUILTIN_FONTS.map((f) => f.family), ...(await listFonts()).map((f) => f.family)])];
  const forModel = await sharp(original).rotate().resize({ width: MODEL_SIDE, height: MODEL_SIDE, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  let texts;
  try {
    texts = await readDesign(forModel, 'image/jpeg', fonts);
  } catch (e) {
    console.error('reading a design failed', e);
    throw new UploadError('לא הצלחנו לקרוא את העיצוב. נסו שוב.');
  }

  const kept = await sharp(original).rotate().resize({ width: KEEP_SIDE, height: KEEP_SIDE, fit: 'inside', withoutEnlargement: true }).toBuffer();
  // each box snaps to its ink and only the ink is repainted (the ad-import tool's steps, lib/importClean)
  const { data, refined, rough } = await cleanDesign(kept, texts);
  const { width, height } = await sharp(data).metadata();
  if (!width || !height) throw new UploadError('לא הצלחנו לבנות תבנית מהעיצוב. נסו תמונה אחרת.');
  const page = pageFor(width / height);

  const seen = new Set<string>();
  const content = texts.map((t, i): TextElement => {
    let label = t.label.trim() || 'טקסט';
    if (seen.has(label)) label = `${label} ${i + 1}`;
    seen.add(label);
    const fit = refined[i];
    const lines = Math.max(1, t.text.split('\n').length);
    // the model's line height, checked against the ink: Hebrew letters stand about 0.78 of the font size tall
    const fromModel = ((t.lineHeight / 100) * page.height_mm) / 1.25;
    const fromInk = ((fit.h / 100) * page.height_mm) / lines / 0.78;
    const size_mm = Math.abs(fromModel / fromInk - 1) <= 0.25 ? fromModel : fromInk;
    // the text box: a little wider than the ink so the line never wraps, anchored where its alignment holds it
    const inkX = (fit.x / 100) * page.width_mm;
    const inkW = (fit.w / 100) * page.width_mm;
    const w_mm = Math.max(5, inkW * 1.08 + size_mm * 0.3);
    const x_mm = t.align === 'right' ? inkX + inkW - w_mm : t.align === 'left' ? inkX : inkX + inkW / 2 - w_mm / 2;
    // centred on the ink: the drawn block is `lines` lines of 1.25 × the size
    const y_mm = ((fit.y + fit.h / 2) / 100) * page.height_mm - (lines * size_mm * 1.25) / 2;
    const color = (fit.color ?? t.color).toUpperCase();
    return {
      id: newId(),
      type: 'text',
      x_mm: Math.max(0, x_mm),
      y_mm: Math.max(0, y_mm),
      w_mm: Math.min(w_mm, page.width_mm),
      rotation: 0,
      text: t.text,
      align: t.align,
      locks: FIELD_LOCKS,
      field: { label: label.slice(0, 60) },
      // the line height is what was measured; a text's size is that over the 1.25 it is drawn at
      font: {
        family: fonts.includes(t.font) ? t.font : 'Heebo',
        weight: t.bold ? 700 : 400,
        size_pt: Math.min(400, Math.max(4, size_mm / PT_TO_MM)),
        color,
      },
      design_color: color,
    };
  });

  const assetId = newId();
  const fileName = `${assetId}.jpg`;
  const canvas = validateDoc({
    schema_version: 2,
    page,
    layers: { background: { fill: { type: 'solid', color: '#FFFFFF' }, image: { asset_id: assetId, fit: 'cover' }, locks: LOCKED }, content, overlay: [] },
  });
  if (!canvas) throw new UploadError('לא הצלחנו לבנות תבנית מהעיצוב. נסו תמונה אחרת.');

  await files.put(assetFileKey(fileName), data, 'image/jpeg');
  const asset = await addImage({ id: assetId, categoryId: await importCategoryId(), name: opts.name, file: fileName, width, height });
  if (!asset) {
    await files.remove([assetFileKey(fileName)]);
    throw new UploadError('שמירת התמונה נכשלה. נסו שוב.');
  }
  const made = await createTemplate({ name: opts.name, topic, canvas, ...(opts.audience && { audience: opts.audience }) });
  if ('conflict' in made) throw new UploadError(made.conflict);
  return { templateId: made.id, texts: texts.length, rough };
}
