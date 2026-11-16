import type { DocumentData } from 'firebase-admin/firestore';
import type { FontFormat } from '../font-file';
import type { UploadedFont } from '../fonts';
import { col, iso } from './firestore';
import { allCanvases } from './projects';

// Uploaded fonts: fonts/{id} with family, familyKey (lower case, for "one spelling per family"),
// weight, style, fileKey, unicodeRanges, createdAt. Platform fonts are uploaded by an admin and
// offered to every card.

/** does a CSS unicode-range list cover the Hebrew letters א–ת? */
function coversHebrew(unicodeRanges: string | null | undefined) {
  if (!unicodeRanges) return false;
  return unicodeRanges.split(',').some((r) => {
    const [a, b = a] = r.replace(/^U\+/i, '').split('-').map((h) => parseInt(h, 16));
    return a <= 0x5d0 && b >= 0x5ea;
  });
}

const toFont = (id: string, f: DocumentData): UploadedFont => ({
  id,
  family: f.family,
  weight: f.weight,
  style: f.style === 'italic' ? 'italic' : 'normal',
  url: `/api/fonts/${id}`,
  hebrew: coversHebrew(f.unicodeRanges),
  createdAt: iso(f.createdAt),
});

export const fontFileKey = (id: string, format: FontFormat) => `fonts/platform/${id}.${format}`;

export async function listFonts(): Promise<UploadedFont[]> {
  const rows = (await col('fonts').get()).docs.map((d) => toFont(d.id, d.data()));
  return rows.sort((a, b) => a.family.localeCompare(b.family) || a.weight - b.weight || a.style.localeCompare(b.style));
}

/** the stored file of a platform font */
export async function fontFile(id: string): Promise<{ key: string; format: FontFormat } | null> {
  const f = await col('fonts').doc(id).get();
  const key: string | undefined = f.get('fileKey');
  if (!f.exists || !key) return null;
  return { key, format: key.slice(key.lastIndexOf('.') + 1) as FontFormat };
}

/** null when the family already has this weight and style */
export async function addFont(input: { id: string; family: string; weight: number; style: 'normal' | 'italic'; fileKey: string; unicodeRanges: string }): Promise<UploadedFont | null> {
  const fonts = col('fonts');
  const familyKey = input.family.toLowerCase();
  return fonts.firestore.runTransaction(async (tx) => {
    const family = (await tx.get(fonts.where('familyKey', '==', familyKey))).docs;
    if (family.some((d) => d.get('weight') === input.weight && d.get('style') === input.style)) return null;
    // one spelling per family: "guttman frank" joins an existing "Guttman Frank"
    const row = { ...input, family: family[0]?.get('family') ?? input.family, familyKey, createdAt: new Date() };
    delete (row as { id?: string }).id;
    tx.create(fonts.doc(input.id), row);
    return toFont(input.id, row);
  });
}

/** the file key of the deleted font, null when there was none */
export async function deleteFont(id: string): Promise<string | null> {
  const ref = col('fonts').doc(id);
  const f = await ref.get();
  if (!f.exists) return null;
  await ref.delete();
  return f.get('fileKey');
}

/** every font family a stored card uses, wherever it sits in the card */
function familiesIn(v: unknown, out: Set<string>) {
  if (Array.isArray(v)) v.forEach((x) => familiesIn(x, out));
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      if (k === 'font' && x && typeof x === 'object' && typeof (x as { family?: unknown }).family === 'string') out.add((x as { family: string }).family);
      familiesIn(x, out);
    }
  }
}

/** how many templates and customer designs use each family (reads every card: admin pages only) */
export async function fontUsage(families: string[]): Promise<Record<string, { templates: number; designs: number }>> {
  if (!families.length) return {};
  const usage = Object.fromEntries(families.map((f) => [f, { templates: 0, designs: 0 }]));
  for (const c of await allCanvases()) {
    const used = new Set<string>();
    familiesIn(c.canvas, used);
    for (const f of used) if (usage[f]) usage[f][c.kind === 'template' ? 'templates' : 'designs']++;
  }
  return usage;
}
