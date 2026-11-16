import type { DocumentData } from 'firebase-admin/firestore';
import type { Category, ImageAsset } from '../types';
import { col, iso } from './firestore';

// The platform image library: collections/{id} (the admin's image "categories": name, description,
// createdAt) and assets/{id} (collectionId, kind, name, fileKey, width, height, createdAt).

const toCategory = (id: string, c: DocumentData): Category => ({ id, name: c.name, description: c.description ?? '', createdAt: iso(c.createdAt) });

const toImage = (id: string, a: DocumentData): ImageAsset => ({
  id,
  categoryId: a.collectionId ?? '',
  name: a.name,
  file: String(a.fileKey).slice(String(a.fileKey).lastIndexOf('/') + 1),
  width: a.width,
  height: a.height,
  createdAt: iso(a.createdAt),
});

const byCreated = <T extends { createdAt: string }>(a: T, b: T) => a.createdAt.localeCompare(b.createdAt);

/** where a platform image is stored; its public name ("file") is the last part */
export const assetFileKey = (file: string) => `assets/platform/${file}`;

export async function listCategories(): Promise<Category[]> {
  return (await col('collections').get()).docs.map((d) => toCategory(d.id, d.data())).sort(byCreated);
}

export async function listImages(): Promise<ImageAsset[]> {
  return (await col('assets').where('kind', '==', 'image').get()).docs.map((d) => toImage(d.id, d.data())).sort(byCreated);
}

export async function getImage(id: string): Promise<ImageAsset | null> {
  const a = await col('assets').doc(id).get();
  return a.exists ? toImage(a.id, a.data()!) : null;
}

export async function categoryExists(id: string): Promise<boolean> {
  return (await col('collections').doc(id).get()).exists;
}

/** null when a category with this name exists */
export async function createCategory(name: string, description: string): Promise<Category | null> {
  const cols = col('collections');
  return cols.firestore.runTransaction(async (tx) => {
    if (!(await tx.get(cols.where('name', '==', name).limit(1))).empty) return null;
    const ref = cols.doc();
    const row = { name, description, createdAt: new Date() };
    tx.create(ref, row);
    return toCategory(ref.id, row);
  });
}

export async function updateCategory(id: string, patch: { name?: string; description?: string }): Promise<Category | 'missing' | 'duplicate'> {
  const cols = col('collections');
  return cols.firestore.runTransaction(async (tx) => {
    const ref = cols.doc(id);
    const cat = await tx.get(ref);
    if (!cat.exists) return 'missing' as const;
    if (patch.name) {
      const same = await tx.get(cols.where('name', '==', patch.name).limit(2));
      if (same.docs.some((d) => d.id !== id)) return 'duplicate' as const;
    }
    const data = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    tx.update(ref, data);
    return toCategory(id, { ...cat.data(), ...data });
  });
}

/** Deletes the category and its images; returns the file keys to remove, or null if missing. */
export async function deleteCategory(id: string): Promise<string[] | null> {
  const ref = col('collections').doc(id);
  if (!(await ref.get()).exists) return null;
  const assets = await col('assets').where('collectionId', '==', id).get();
  // a batch holds 500 writes
  for (let i = 0; i < assets.docs.length; i += 450) {
    const batch = ref.firestore.batch();
    assets.docs.slice(i, i + 450).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  await ref.delete();
  return assets.docs.map((d) => d.get('fileKey') as string);
}

/** null when the category was deleted meanwhile */
export async function addImage(input: { id: string; categoryId: string; name: string; file: string; width: number; height: number }): Promise<ImageAsset | null> {
  return col('assets').firestore.runTransaction(async (tx) => {
    if (!(await tx.get(col('collections').doc(input.categoryId))).exists) return null;
    const row = { collectionId: input.categoryId, kind: 'image', name: input.name, fileKey: assetFileKey(input.file), width: input.width, height: input.height, createdAt: new Date() };
    tx.create(col('assets').doc(input.id), row);
    return toImage(input.id, row);
  });
}

export async function renameImage(id: string, name: string): Promise<ImageAsset | null> {
  const ref = col('assets').doc(id);
  if (!(await ref.get()).exists) return null;
  await ref.update({ name });
  return getImage(id);
}

/** returns the file key to remove, or null if missing */
export async function deleteImage(id: string): Promise<string | null> {
  const ref = col('assets').doc(id);
  const a = await ref.get();
  if (!a.exists) return null;
  await ref.delete();
  return a.get('fileKey');
}

/** the stored key behind a public image name "<id>.<ext>", or null */
export async function fileKeyOfImage(file: string): Promise<string | null> {
  const id = file.slice(0, file.lastIndexOf('.'));
  if (!id || id.includes('/')) return null;
  const a = await col('assets').doc(id).get();
  const key: string | undefined = a.get('fileKey');
  return a.exists && key?.endsWith(`/${file}`) ? key : null;
}
