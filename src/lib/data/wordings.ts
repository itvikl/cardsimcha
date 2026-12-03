import { createHash } from 'node:crypto';
import type { CanvasElement } from '../types';
import type { Box } from '../wordingFit';
import { stableId } from './ids';
import { C, db, now } from './store';

/**
 * The library's wordings (נוסחים): a template's texts as one group, with the decoration drawn with them, as an InDesign
 * import found them. A wording is filed on the tree and made for one page shape, like the backgrounds it goes on; it
 * keeps the text area it was set in, so it can be moved into another background's (wordingFit.ts).
 */
export type WordingDoc = {
  id: string;
  workspaceId: string | null;
  name: string;
  /** where it is filed in the occasion tree */
  places: string[];
  /** the page's width over its height */
  aspect: number;
  page: { width_mm: number; height_mm: number };
  /** the box its texts were set in, in mm on that page */
  area: Box;
  /** the same, apart, when its texts were set in several places (a title far above the rest) */
  areas?: Box[];
  /** JSON text of its elements (the texts, and the decoration picture when there is one), in place on the page */
  elements: string;
  /** the template it was imported with */
  templateId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Wording = Omit<WordingDoc, 'elements' | 'workspaceId'> & { elements: CanvasElement[] };

export const toWording = (w: WordingDoc): Wording => {
  const { elements, workspaceId: _ws, ...rest } = w;
  let els: CanvasElement[] = [];
  try {
    els = JSON.parse(elements) as CanvasElement[];
  } catch {
    // a broken record shows as an empty wording
  }
  return { ...rest, elements: els };
};

/**
 * Saves a wording once: its id comes from its texts and their look, so the same wording from a re-import (or another page
 * with the same texts) is the one already there, filed again on these places.
 */
export async function saveWording(input: {
  name: string;
  places: string[];
  aspect: number;
  page: { width_mm: number; height_mm: number };
  area: Box;
  areas?: Box[];
  elements: CanvasElement[];
  templateId: string | null;
}): Promise<{ id: string; added: boolean }> {
  // ids and positions of the elements change from page to page; the words and their look are what makes it the same
  const key = input.elements.map((e) => (e.type === 'text' ? [e.text, e.font.family, e.font.weight, e.font.size_pt, e.font.color] : [e.type])).flat();
  const id = stableId(`wording:${createHash('sha256').update(JSON.stringify([key, input.aspect])).digest('hex')}`);
  return db.tx(async (t) => {
    const had = await t.get<WordingDoc>(C.wordings, id);
    const at = now();
    if (had) {
      t.update(C.wordings, id, { places: [...new Set([...had.places, ...input.places])], updatedAt: at });
      return { id, added: false };
    }
    const doc: WordingDoc = { id, workspaceId: null, ...input, elements: JSON.stringify(input.elements), createdAt: at, updatedAt: at };
    t.set(C.wordings, id, doc);
    return { id, added: true };
  });
}

/** the platform's wordings, newest first */
export async function listWordings(): Promise<Wording[]> {
  const rows = await db.find<WordingDoc>(C.wordings, ['workspaceId', '==', null]);
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(toWording);
}

/** renames a wording; false when it is missing */
export async function renameWording(id: string, name: string): Promise<boolean> {
  return db.tx(async (t) => {
    if (!(await t.get<WordingDoc>(C.wordings, id))) return false;
    t.update(C.wordings, id, { name, updatedAt: now() });
    return true;
  });
}

/** takes a wording out of the library (cards that use its texts keep them); false when it is missing */
export async function deleteWording(id: string): Promise<boolean> {
  return db.tx(async (t) => {
    if (!(await t.get<WordingDoc>(C.wordings, id))) return false;
    t.delete(C.wordings, id);
    return true;
  });
}

export async function getWording(id: string): Promise<Wording | null> {
  const w = await db.get<WordingDoc>(C.wordings, id);
  return w && w.workspaceId === null ? toWording(w) : null;
}
