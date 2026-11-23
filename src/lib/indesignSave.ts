import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { createExtractorFromData } from 'node-unrar-js';
import { addFont, fontFileKey, listFonts } from './data/fonts';
import { newId, stableId } from './data/ids';
import { addImage, assetFileKey, createCategory, getImage, listCategories } from './data/library';
import { createTemplate } from './data/projects';
import { files } from './files';
import { FONT_MIME, parseFont } from './font-file';
import { BUILTIN_FONTS } from './fonts';
import { ExportError, InDesignExport, exportFiles, exportPages, type Sticker } from './indesignImport';
import type { Audience } from './categories';
import { validateDoc } from './canvas';

/** the library folders an import files its pictures in (made the first time; the site's backgrounds folder is רקעים) */
const FOLDERS = {
  background: { name: 'רקעים', description: 'רקעים לעיצובים' },
  sticker: { name: 'מדבקות', description: 'מדבקות ועיטורים' },
  logo: { name: 'לוגואים', description: 'לוגואים מעיצובים שיובאו' },
} as const;

/** the files of a .zip or .rar, by path */
export async function unpack(data: Buffer, fileName: string): Promise<[string, Buffer][]> {
  const isZip = data[0] === 0x50 && data[1] === 0x4b;
  const isRar = data.subarray(0, 4).toString('latin1') === 'Rar!';
  if (isZip) {
    try {
      return Object.entries(unzipSync(new Uint8Array(data))).map(([p, d]) => [p, Buffer.from(d)]);
    } catch {
      throw new ExportError('קובץ ה-ZIP פגום');
    }
  }
  if (isRar) {
    try {
      const ex = await createExtractorFromData({ data: Uint8Array.from(data).buffer });
      const out: [string, Buffer][] = [];
      for (const f of ex.extract().files) if (!f.fileHeader.flags.directory && f.extraction) out.push([f.fileHeader.name, Buffer.from(f.extraction)]);
      return out;
    } catch {
      throw new ExportError('קובץ ה-RAR פגום או מוגן בסיסמה');
    }
  }
  throw new ExportError(`${fileName}: יש להעלות ZIP או RAR של ייצוא HTML מ-InDesign`);
}

/** a library folder by name, made the first time */
async function folderId(f: { name: string; description: string }): Promise<string> {
  const made = await createCategory(f.name, f.description);
  if (made) return made.id;
  const found = (await listCategories()).find((c) => c.name === f.name);
  if (!found) throw new Error(`library folder ${f.name} missing`);
  return found.id;
}

/**
 * A picture in the library, once: its id comes from its pixels, so the same picture in another page or another import
 * (a re-import of the same file) is the one already there.
 */
async function savePicture(
  s: Pick<Sticker, 'data' | 'ext' | 'mime' | 'width' | 'height'>,
  folder: string,
  name: string,
): Promise<{ id: string; added: boolean }> {
  const id = stableId(`indesign-picture:${createHash('sha256').update(s.data).digest('hex')}`);
  if (await getImage(id)) return { id, added: false };
  const file = `${id}.${s.ext}`;
  await files.put(assetFileKey(file), s.data, s.mime);
  if (!(await addImage({ id, categoryId: folder, name, file, width: s.width, height: s.height, metadata: { importedFrom: 'indesign-html' } }))) {
    await files.remove([assetFileKey(file)]);
    throw new Error('saving a picture failed');
  }
  return { id, added: true };
}

/**
 * An InDesign HTML export (its files) in, a draft template per page out. The export's fonts the texts use and the
 * site lacks are added as platform fonts first, so the templates show in the designer's letters.
 */
export async function importInDesign(
  entries: [string, Buffer][],
  input: { name: string; topic?: string; audience?: Audience; places?: string[]; labelId?: string | null },
): Promise<
  | { ids: string[]; texts: number; fontsAdded: string[]; missingFonts: string[]; stickers: number; logos: number; report: string[] }
  | { conflict: string }
> {
  const exported = exportFiles(entries);
  // every page first, so a page that doesn't read stops the import before anything is saved
  const pages = exportPages(exported)
    .map((ref) => new InDesignExport(exported, ref))
    .filter((p) => p.texts.length);
  if (!pages.length) throw new ExportError('לא נמצאו טקסטים בייצוא');

  const have = new Set((await listFonts()).map((f) => `${f.family}|${f.weight}`));
  const builtin = (family: string, weight: number) => BUILTIN_FONTS.some((f) => f.family === family && f.weights.includes(weight));
  const fontsAdded: string[] = [];
  const used = new Map(pages.flatMap((p) => p.fontsUsed()).map((f) => [`${f.family}|${f.weight}`, f]));
  for (const [key, f] of used) {
    if (have.has(key) || builtin(f.family, f.weight)) continue;
    let parsed;
    try {
      parsed = parseFont(f.data);
    } catch {
      continue; // its texts fall back to a built-in font
    }
    const id = newId();
    const fileKey = fontFileKey(id, parsed.format);
    await files.put(fileKey, f.data, FONT_MIME[parsed.format]);
    if (await addFont({ id, family: f.family, weight: f.weight, style: 'normal', fileKey, unicodeRanges: parsed.unicodeRanges })) {
      have.add(key);
      fontsAdded.push(`${f.family} ${f.weight}`);
    } else await files.remove([fileKey]);
  }

  const backgrounds = await folderId(FOLDERS.background);
  const ids: string[] = [];
  const report: string[] = [];
  const missingFonts = new Set<string>();
  const saved = { stickers: 0, logos: 0 };
  let texts = 0;
  let unnamed = 0;
  for (const [i, page] of pages.entries()) {
    const name = pages.length > 1 ? `${input.name} · ${i + 1}` : input.name;
    // the page's pictures: logos with the logos, the rest with the stickers, each one movable on the card
    const stickers = [];
    for (const s of await page.stickers()) {
      const folder = await folderId(s.logo ? FOLDERS.logo : FOLDERS.sticker);
      const { id, added } = await savePicture(s, folder, s.name || `${input.name} · ${++unnamed}`);
      if (added) saved[s.logo ? 'logos' : 'stickers']++;
      stickers.push({ assetId: id, places: s.places });
    }
    const bg = await page.background();
    const { id: assetId } = await savePicture({ ...bg, ext: 'jpg', mime: 'image/jpeg' }, backgrounds, name);
    const built = page.build({ assetId, newId, stickers, available: (family, weight) => have.has(`${family}|${weight}`) || builtin(family, weight) });
    built.missingFonts.forEach((f) => missingFonts.add(f));
    const canvas = validateDoc(built.canvas);
    if (!canvas) throw new ExportError(`לא הצלחנו לבנות תבנית מעמוד ${i + 1}`);
    const result = await createTemplate({
      name,
      topic: input.topic ?? '',
      canvas,
      ...(input.audience && { audience: input.audience }),
      places: input.places ?? [],
      labelId: input.labelId ?? null,
    });
    if ('conflict' in result) return result;
    ids.push(result.id);
    texts += canvas.layers.content.length;
    report.push(...(pages.length > 1 ? [`— ${name}`] : []), ...built.report);
  }
  return { ids, texts, fontsAdded, missingFonts: [...missingFonts], ...saved, report };
}
