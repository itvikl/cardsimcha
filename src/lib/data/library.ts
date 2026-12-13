import type { Category, ImageAsset } from '../types';
import type { Box, Frac } from '../wordingFit';
import type { TextColors } from '../wordingParts';
import { newId } from './ids';
import { C, db, now } from './store';

// The platform image library: collections (the admin's image "categories") and their
// images. Workspace libraries come with the business features; until then every document
// here has workspaceId null.

export type CollectionDoc = {
  id: string;
  workspaceId: string | null;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
};

export type AssetDoc = {
  id: string;
  workspaceId: string | null;
  collectionId: string | null;
  kind: 'image' | 'svg' | 'pattern' | 'sticker';
  name: string;
  fileKey: string;
  width: number;
  height: number;
  /** JSON text: what is kept with an image for looking into it later (Firestore takes no nested arrays) */
  metadata: string;
  /** where it is filed in the occasion tree */
  places: string[];
  /** when the admin picked it for the home page's wall (ISO), or null / missing */
  homeWallAt?: string | null;
  /**
   * What the picture is in a template (pictures an InDesign import saves): the page's background, a sticker on the card,
   * or the drawn decoration that goes with the texts (rules, quote marks). Missing: a plain library picture, offered as a
   * background where it is filed.
   */
  role?: AssetRole;
  /** the page's width over its height, for a background or a part made for one page shape (missing: any shape) */
  aspect?: number;
  /** a background's text area (where the designer set the texts), in mm on its page: a swapped-in wording goes there */
  textArea?: Box;
  /** how light the background is under its text area (relative luminance, 0 black to 1 white): the texts' colour follows */
  tone?: number;
  /** a background's text colours per wording part (header, body, footer): the admin sets them, an import takes the page's own */
  textColors?: TextColors;
  /** a background's text areas, as shares of the page (0 to 1): an import takes them from its texts, the admin draws them */
  textAreas?: Frac[];
  createdAt: string;
  updatedAt: string;
};

export type AssetRole = 'background' | 'sticker' | 'decor';

/** a page's proportions, as `aspect` keeps them */
export const aspectOf = (page: { width_mm: number; height_mm: number }) => Math.round((page.width_mm / page.height_mm) * 10000) / 10000;

/** the same page shape: a larger size in the same proportions is the same shape */
export const sameShape = (a: number | undefined, b: number | undefined) => a === undefined || b === undefined || Math.abs(a - b) / b < 0.015;

/** a part for the page's background: a plain picture, or one an import saved as a background */
export const isBackground = (a: Pick<AssetDoc, 'role'>) => !a.role || a.role === 'background';

const toCategory = (c: CollectionDoc): Category => ({ id: c.id, name: c.name, description: c.description, createdAt: c.createdAt });

const toImage = (a: AssetDoc): ImageAsset => ({
  id: a.id,
  categoryId: a.collectionId ?? '',
  name: a.name,
  file: a.fileKey.slice(a.fileKey.lastIndexOf('/') + 1),
  width: a.width,
  height: a.height,
  createdAt: a.createdAt,
  ...(a.homeWallAt ? { homeWall: true } : {}),
  ...(a.role && { role: a.role }),
  ...(a.textArea && { textArea: a.textArea }),
  ...(typeof a.tone === 'number' && { tone: a.tone }),
  ...(typeof a.aspect === 'number' && { aspect: a.aspect }),
  ...(a.textColors && Object.keys(a.textColors).length > 0 && { textColors: a.textColors }),
  ...(a.textAreas?.length && { textAreas: a.textAreas }),
});

const oldestFirst = (a: { createdAt: string }, b: { createdAt: string }) => a.createdAt.localeCompare(b.createdAt);

/** where a platform image is stored; its public name ("file") is the last part */
export const assetFileKey = (file: string) => `assets/platform/${file}`;

const platformCollections = () => db.find<CollectionDoc>(C.collections, ['workspaceId', '==', null]);

export async function listCategories(): Promise<Category[]> {
  return (await platformCollections()).sort(oldestFirst).map(toCategory);
}

export async function listImages(): Promise<ImageAsset[]> {
  const rows = await db.pick<AssetDoc>(
    C.assets,
    ['collectionId', 'name', 'fileKey', 'width', 'height', 'createdAt', 'homeWallAt', 'role', 'textArea', 'tone', 'aspect', 'textColors', 'textAreas'],
    ['workspaceId', '==', null],
    ['kind', '==', 'image'],
  );
  return rows.sort(oldestFirst).map(toImage);
}

export async function getImage(id: string): Promise<ImageAsset | null> {
  const a = await db.get<AssetDoc>(C.assets, id);
  return a && toImage(a);
}

const platformCollection = async (id: string) => {
  const c = await db.get<CollectionDoc>(C.collections, id);
  return c && c.workspaceId === null ? c : null;
};

export async function categoryExists(id: string): Promise<boolean> {
  return !!(await platformCollection(id));
}

/** null when a category with this name exists */
export async function createCategory(name: string, description: string): Promise<Category | null> {
  return db.tx(async (t) => {
    const same = await t.find<CollectionDoc>(C.collections, ['workspaceId', '==', null], ['name', '==', name]);
    if (same.length) return null;
    const at = now();
    const c: CollectionDoc = { id: newId(), workspaceId: null, name, description, createdAt: at, updatedAt: at };
    t.set(C.collections, c.id, c);
    return toCategory(c);
  });
}

export async function updateCategory(
  id: string,
  patch: { name?: string; description?: string },
): Promise<Category | 'missing' | 'duplicate'> {
  return db.tx(async (t) => {
    const cat = await t.get<CollectionDoc>(C.collections, id);
    if (!cat || cat.workspaceId !== null) return 'missing' as const;
    if (patch.name) {
      const same = await t.find<CollectionDoc>(C.collections, ['workspaceId', '==', null], ['name', '==', patch.name]);
      if (same.some((c) => c.id !== id)) return 'duplicate' as const;
    }
    const next = { ...cat, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)), updatedAt: now() };
    t.set(C.collections, id, next);
    return toCategory(next);
  });
}

/** Deletes the category and its images; returns the file keys to remove, or null if missing. */
export async function deleteCategory(id: string): Promise<string[] | null> {
  return db.tx(async (t) => {
    const cat = await t.get<CollectionDoc>(C.collections, id);
    if (!cat || cat.workspaceId !== null) return null;
    const assets = await t.pick<Pick<AssetDoc, 'id' | 'fileKey'>>(C.assets, ['fileKey'], ['collectionId', '==', id]);
    for (const a of assets) t.delete(C.assets, a.id);
    t.delete(C.collections, id);
    return assets.map((a) => a.fileKey);
  });
}

/** null when the category was deleted meanwhile */
export async function addImage(input: {
  id: string;
  categoryId: string;
  name: string;
  file: string;
  width: number;
  height: number;
  /** kept with the image, for looking into it later (a design import keeps what the model read) */
  metadata?: Record<string, unknown>;
  /** where it is filed in the occasion tree */
  places?: string[];
  role?: AssetRole;
  aspect?: number;
  textArea?: Box;
  tone?: number;
}): Promise<ImageAsset | null> {
  return db.tx(async (t) => {
    const cat = await t.get<CollectionDoc>(C.collections, input.categoryId);
    if (!cat || cat.workspaceId !== null) return null;
    const at = now();
    const a: AssetDoc = {
      id: input.id,
      workspaceId: null,
      collectionId: input.categoryId,
      kind: 'image',
      name: input.name,
      fileKey: assetFileKey(input.file),
      width: input.width,
      height: input.height,
      metadata: JSON.stringify(input.metadata ?? {}),
      places: input.places ?? [],
      ...(input.role && { role: input.role }),
      ...(input.aspect !== undefined && { aspect: input.aspect }),
      ...(input.textArea && { textArea: input.textArea }),
      ...(input.tone !== undefined && { tone: input.tone }),
      createdAt: at,
      updatedAt: at,
    };
    t.set(C.assets, a.id, a);
    return toImage(a);
  });
}

export async function renameImage(id: string, name: string): Promise<ImageAsset | null> {
  return db.tx(async (t) => {
    const a = await t.get<AssetDoc>(C.assets, id);
    if (!a) return null;
    t.update(C.assets, id, { name, updatedAt: now() });
    return toImage({ ...a, name });
  });
}

/**
 * What a picture is in the library: a background (made for its own proportions, unless it already knows its page shape)
 * or a sticker (any shape). Null when it is missing.
 */
export async function setImageRole(id: string, role: 'background' | 'sticker'): Promise<ImageAsset | null> {
  return db.tx(async (t) => {
    const a = await t.get<AssetDoc>(C.assets, id);
    if (!a) return null;
    const patch: Partial<AssetDoc> = { role, updatedAt: now() };
    if (role === 'background' && a.aspect === undefined && a.width > 0 && a.height > 0) patch.aspect = Math.round((a.width / a.height) * 10000) / 10000;
    t.update(C.assets, id, patch);
    return toImage({ ...a, ...patch });
  });
}

/**
 * A background's text colours, one per part (#RRGGBB; a part left out takes the nearest one's). `onlyIfNone` leaves
 * colours already set (an import never overwrites the admin's). Null when it is missing.
 */
export async function setImageTextColors(id: string, colors: TextColors, onlyIfNone = false): Promise<ImageAsset | null> {
  return db.tx(async (t) => {
    const a = await t.get<AssetDoc>(C.assets, id);
    if (!a) return null;
    if (onlyIfNone && a.textColors && Object.keys(a.textColors).length) return toImage(a);
    const textColors = cleanTextColors(colors);
    t.update(C.assets, id, { textColors, updatedAt: now() });
    return toImage({ ...a, textColors });
  });
}

/**
 * A background's text areas (shares of the page). `onlyIfNone` leaves areas already set (an import never overwrites the
 * admin's). Null when it is missing.
 */
export async function setImageTextAreas(id: string, areas: Frac[], onlyIfNone = false): Promise<ImageAsset | null> {
  return db.tx(async (t) => {
    const a = await t.get<AssetDoc>(C.assets, id);
    if (!a) return null;
    if (onlyIfNone && a.textAreas?.length) return toImage(a);
    t.update(C.assets, id, { textAreas: areas, updatedAt: now() });
    return toImage({ ...a, textAreas: areas });
  });
}

/** boxes that lie on the page (shares 0 to 1, a little room for rounding), at most eight */
export function cleanTextAreas(v: unknown): Frac[] | null {
  if (!Array.isArray(v) || v.length > 8) return null;
  const out: Frac[] = [];
  for (const b of v) {
    const n = (k: string) => (b && typeof b[k] === 'number' && Number.isFinite(b[k]) ? Math.round(b[k] * 1e6) / 1e6 : NaN);
    const f = { x: n('x'), y: n('y'), w: n('w'), h: n('h') };
    if ([f.x, f.y, f.w, f.h].some(Number.isNaN) || f.w <= 0.01 || f.h <= 0.01 || f.x < -0.01 || f.y < -0.01 || f.x + f.w > 1.01 || f.y + f.h > 1.01) return null;
    const part = b.part;
    out.push(part === 'header' || part === 'body' || part === 'footer' ? { ...f, part } : f);
  }
  return out;
}

/** the parts' colours that are real #RRGGBB colours, upper case */
export function cleanTextColors(v: unknown): TextColors {
  const out: TextColors = {};
  if (!v || typeof v !== 'object') return out;
  for (const p of ['header', 'body', 'footer'] as const) {
    const c = (v as Record<string, unknown>)[p];
    if (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)) out[p] = c.toUpperCase();
  }
  return out;
}

/** returns the file key to remove, or null if missing */
export async function deleteImage(id: string): Promise<string | null> {
  return db.tx(async (t) => {
    const a = await t.get<AssetDoc>(C.assets, id);
    if (!a) return null;
    t.delete(C.assets, id);
    return a.fileKey;
  });
}

/** the stored key behind a public image name "<id>.<ext>", or null */
export async function fileKeyOfImage(file: string): Promise<string | null> {
  const id = file.slice(0, file.lastIndexOf('.'));
  if (!id) return null;
  const a = await db.get<AssetDoc>(C.assets, id);
  return a && a.fileKey.endsWith(`/${file}`) ? a.fileKey : null;
}

/** the images the admin picked for the wall behind the home page's ring, in the order they were picked */
export async function listHomeWall(): Promise<ImageAsset[]> {
  const rows = await db.pick<AssetDoc>(
    C.assets,
    ['collectionId', 'name', 'fileKey', 'width', 'height', 'createdAt', 'homeWallAt', 'role', 'textArea', 'tone', 'aspect', 'textColors', 'textAreas'],
    ['workspaceId', '==', null],
    ['kind', '==', 'image'],
  );
  return rows
    .filter((a) => a.homeWallAt)
    .sort((a, b) => a.homeWallAt!.localeCompare(b.homeWallAt!))
    .map(toImage);
}

/** picks an image for the wall, or takes it off; null when it is missing */
export async function setHomeWall(id: string, on: boolean): Promise<ImageAsset | null> {
  return db.tx(async (t) => {
    const a = await t.get<AssetDoc>(C.assets, id);
    if (!a) return null;
    const homeWallAt = on ? (a.homeWallAt ?? now()) : null;
    t.update(C.assets, id, { homeWallAt, updatedAt: now() });
    return toImage({ ...a, homeWallAt });
  });
}

/**
 * A picture saved before (the same pixels from another page or a re-import) filed again: its places grow by these, and its
 * role, shape and metadata become these. Null when it is missing.
 */
export async function refileImage(
  id: string,
  input: { places: string[]; role?: AssetRole; aspect?: number; textArea?: Box; tone?: number; metadata?: Record<string, unknown> },
): Promise<ImageAsset | null> {
  return db.tx(async (t) => {
    const a = await t.get<AssetDoc>(C.assets, id);
    if (!a) return null;
    const places = [...new Set([...(a.places ?? []), ...input.places])];
    const metadata = input.metadata ? JSON.stringify({ ...JSON.parse(a.metadata || '{}'), ...input.metadata }) : a.metadata;
    t.update(C.assets, id, {
      places,
      metadata,
      ...(input.role && { role: input.role }),
      ...(input.aspect !== undefined && { aspect: input.aspect }),
      // the area and tone it was first saved with stay: the same picture on another page sets its texts elsewhere
      ...(input.textArea && !a.textArea && { textArea: input.textArea }),
      ...(input.tone !== undefined && a.tone === undefined && { tone: input.tone }),
      updatedAt: now(),
    });
    return toImage({ ...a, places });
  });
}
