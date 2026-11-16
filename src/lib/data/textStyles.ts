import type { DocumentData } from 'firebase-admin/firestore';
import { validateTextLook, type TextLook } from '../canvas';
import { col, iso } from './firestore';

// Saved text styles: textStyles/{id} with name, look, createdById, createdAt. Shared by every admin.

export type TextStyle = { id: string; name: string; look: TextLook; createdAt: string };

export const MAX_STYLES = 200;

/** a stored look that no longer validates (the format moved on) is left out rather than offered */
const toStyle = (id: string, r: DocumentData): TextStyle | null => {
  const look = validateTextLook(r.look);
  return look ? { id, name: r.name, look, createdAt: iso(r.createdAt) } : null;
};

export async function listTextStyles(): Promise<TextStyle[]> {
  const rows = await col('textStyles').orderBy('createdAt', 'desc').limit(MAX_STYLES).get();
  return rows.docs.map((d) => toStyle(d.id, d.data())).filter((s): s is TextStyle => s !== null);
}

/** null when the platform already holds MAX_STYLES styles */
export async function addTextStyle(input: { name: string; look: TextLook; createdById: string }): Promise<TextStyle | null> {
  const styles = col('textStyles');
  return styles.firestore.runTransaction(async (tx) => {
    if ((await tx.get(styles.count())).data().count >= MAX_STYLES) return null;
    const ref = styles.doc();
    const row = { ...input, createdAt: new Date() };
    tx.create(ref, row);
    return toStyle(ref.id, row);
  });
}

/** false when there was no such style */
export async function deleteTextStyle(id: string): Promise<boolean> {
  const ref = col('textStyles').doc(id);
  if (!(await ref.get()).exists) return false;
  await ref.delete();
  return true;
}
