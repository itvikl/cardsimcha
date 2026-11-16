import type { DocumentData, Transaction } from 'firebase-admin/firestore';
import type { Audience } from '../categories';
import { toV2 } from '../canvas-v1';
import { canRead, canWrite } from '../access';
import { files } from '../files';
import { topicConflict } from '../topics';
import type { CanvasDoc, Project, User } from '../types';
import { col, dateOf, iso } from './firestore';
import { newId } from './ids';
import { allTopics, ensureTopic, topicDoors, topicNames } from './topics';
import { ensurePersonalWorkspace, personalWorkspaceId } from './users';

// Templates (the platform catalogue) and creatives (a customer's copy of a template) are two
// collections:
//   templates/{id}: name, topicId, canvas, status, thumbnailKey, createdAt, updatedAt, publishedAt
//   creatives/{id}: workspaceId, userId, templateId, name, canvas, thumbnailKey, createdAt, updatedAt
// The app sees both as a `Project` with `kind` 'template' | 'design'.

/** stored cards may still be format v1; they are converted on read */
function doc(v: unknown, id: string): CanvasDoc {
  const d = toV2(v);
  if (!d) throw new Error(`card ${id} has an invalid canvas`);
  return d;
}

/** thumbnails are served by /api/thumbnails/<id>; `v` changes the URL when the card is saved */
const thumbUrl = (id: string, key: string | null | undefined, updatedAt: unknown) =>
  key ? `/api/thumbnails/${id}?v=${dateOf(updatedAt).getTime()}` : undefined;

const fromTemplate = (id: string, t: DocumentData, topics: Map<string, string>): Project => ({
  id,
  kind: 'template',
  ownerId: '',
  status: t.status === 'published' ? 'published' : 'draft',
  name: t.name,
  topic: t.topicId ? topics.get(t.topicId) : undefined,
  canvas: doc(t.canvas, id),
  thumbnail: thumbUrl(id, t.thumbnailKey, t.updatedAt),
  createdAt: iso(t.createdAt),
  updatedAt: iso(t.updatedAt),
});

const fromCreative = (id: string, c: DocumentData): Project => ({
  id,
  kind: 'design',
  ownerId: c.userId,
  templateId: c.templateId ?? undefined,
  status: 'draft',
  name: c.name,
  canvas: doc(c.canvas, id),
  thumbnail: thumbUrl(id, c.thumbnailKey, c.updatedAt),
  createdAt: iso(c.createdAt),
  updatedAt: iso(c.updatedAt),
});

const byUpdatedDesc = (a: Project, b: Project) => b.updatedAt.localeCompare(a.updatedAt);

/** the stored record of a card, whichever collection holds it */
async function findRecord(id: string, tx?: Transaction) {
  const t = col('templates').doc(id);
  const ts = tx ? await tx.get(t) : await t.get();
  if (ts.exists) return { kind: 'template' as const, ref: t, data: ts.data()! };
  const c = col('creatives').doc(id);
  const cs = tx ? await tx.get(c) : await c.get();
  if (cs.exists) return { kind: 'design' as const, ref: c, data: cs.data()! };
  return null;
}

export async function getProject(id: string): Promise<Project | null> {
  const r = await findRecord(id);
  if (!r) return null;
  return r.kind === 'template' ? fromTemplate(id, r.data, await topicNames()) : fromCreative(id, r.data);
}

/** Admin: every catalogue template plus their own designs. Customer: their own designs. */
export async function listProjectsFor(user: User): Promise<Project[]> {
  const [templates, creatives, topics] = await Promise.all([
    user.role === 'admin' ? col('templates').get() : null,
    col('creatives').where('userId', '==', user.id).get(),
    topicNames(),
  ]);
  return [...(templates?.docs.map((d) => fromTemplate(d.id, d.data(), topics)) ?? []), ...creatives.docs.map((d) => fromCreative(d.id, d.data()))];
}

export async function listPublishedTemplates(): Promise<Project[]> {
  const [rows, topics] = await Promise.all([col('templates').where('status', '==', 'published').get(), topicNames()]);
  return rows.docs.map((d) => fromTemplate(d.id, d.data(), topics)).sort(byUpdatedDesc);
}

export async function getPublishedTemplate(id: string): Promise<Project | null> {
  const t = await col('templates').doc(id).get();
  if (!t.exists || t.get('status') !== 'published') return null;
  return fromTemplate(t.id, t.data()!, await topicNames());
}

/** thumbnail URL of a catalogue template (the carousel can use it as a cover) */
export async function templateThumbnail(id: string): Promise<string | null> {
  const t = await col('templates').doc(id).get();
  return (t.exists && thumbUrl(id, t.get('thumbnailKey'), t.get('updatedAt'))) || null;
}

/**
 * The caller's own design as a copy of a template (customers: published templates only;
 * admins may copy any template to test it). `edit` may change the copy's canvas first.
 */
export async function createDesignFromTemplate(user: User, templateId: string, edit: (canvas: CanvasDoc) => void): Promise<string | null> {
  const t = await col('templates').doc(templateId).get();
  if (!t.exists || (t.get('status') !== 'published' && user.role !== 'admin')) return null;
  const workspaceId = await ensurePersonalWorkspace(user);
  const canvas = doc(t.get('canvas'), t.id);
  edit(canvas);
  const id = newId();
  // the copy starts with the template's thumbnail until its first save
  const thumbnailKey = t.get('thumbnailKey') ? await copyThumbnail(t.get('thumbnailKey'), id) : null;
  const now = new Date();
  await col('creatives').doc(id).create({ workspaceId, userId: user.id, templateId: t.id, name: t.get('name'), canvas, thumbnailKey, createdAt: now, updatedAt: now });
  return id;
}

/** a new blank catalogue template; with `audience` its topic must belong to that door */
export async function createTemplate(input: { name: string; topic: string; canvas: CanvasDoc; audience?: Audience }) {
  return col('templates').firestore.runTransaction(async (tx): Promise<{ id: string } | { conflict: string }> => {
    const known = await allTopics(tx);
    if (input.audience) {
      const why = topicConflict(known, input.topic, input.audience);
      if (why) return { conflict: why };
    }
    const topicId = input.topic ? ensureTopic(tx, known, input.topic, input.audience) : null;
    const ref = col('templates').doc(newId());
    const now = new Date();
    tx.create(ref, { name: input.name, topicId, canvas: input.canvas, status: 'draft', thumbnailKey: null, createdAt: now, updatedAt: now });
    return { id: ref.id };
  });
}

/** a fast early check, before work the request would waste (createTemplate checks again) */
export async function topicConflictFor(topic: string, audience: Audience) {
  return topicConflict(await topicDoors(), topic, audience);
}

export type ProjectPatch = {
  /** turns the sent canvas into the one to store, or null when it is not acceptable */
  canvas?: (current: Project) => CanvasDoc | null;
  name?: string;
  thumbnail?: { data: Buffer; ext: 'png' | 'jpg' };
  status?: 'draft' | 'published';
  topic?: string;
  audience?: Audience;
};

export type PatchResult = 'missing' | 'invalid' | { conflict: string } | { id: string; updatedAt: string };

export async function updateProject(user: User, id: string, patch: ProjectPatch): Promise<PatchResult> {
  const result = await col('templates').firestore.runTransaction(async (tx): Promise<PatchResult> => {
    const r = await findRecord(id, tx);
    const known = r?.kind === 'template' ? await allTopics(tx) : [];
    if (!r) return 'missing';
    const p = r.kind === 'template' ? fromTemplate(id, r.data, new Map(known.map((t) => [t.id, t.name]))) : fromCreative(id, r.data);
    if (!canWrite(user, p)) return 'missing';
    const template = r.kind === 'template';
    // checked before anything changes: a template only takes a topic of the admin's current door
    if (patch.topic !== undefined && template && patch.audience) {
      const why = topicConflict(known, patch.topic, patch.audience);
      if (why) return { conflict: why };
    }
    let canvas: CanvasDoc | undefined;
    if (patch.canvas) {
      const next = patch.canvas(p);
      if (!next) return 'invalid';
      canvas = next;
    }
    const updatedAt = new Date();
    const data: Record<string, unknown> = { updatedAt, ...(canvas && { canvas }), ...(patch.name && { name: patch.name }) };
    if (template) {
      if (patch.topic !== undefined) data.topicId = patch.topic ? ensureTopic(tx, known, patch.topic, patch.audience) : null;
      if (patch.status) {
        data.status = patch.status;
        if (patch.status === 'published' && p.status !== 'published') data.publishedAt = updatedAt;
      }
    }
    tx.update(r.ref, data);
    return { id, updatedAt: updatedAt.toISOString() };
  });

  if (typeof result === 'object' && 'updatedAt' in result && patch.thumbnail) {
    const updatedAt = await saveThumbnail(id, patch.thumbnail);
    if (updatedAt) result.updatedAt = updatedAt;
  }
  return result;
}

export async function deleteProject(user: User, id: string): Promise<boolean> {
  const r = await findRecord(id);
  if (!r) return false;
  const p = r.kind === 'template' ? fromTemplate(id, r.data, new Map()) : fromCreative(id, r.data);
  if (!canWrite(user, p)) return false;
  await r.ref.delete();
  if (r.data.thumbnailKey) await files.remove([r.data.thumbnailKey]);
  return true;
}

// --- thumbnails ---

const thumbKey = (id: string, ext: string) => `thumbnails/${id}.${ext}`;
const IMAGE_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };

async function copyThumbnail(fromKey: string, toId: string): Promise<string | null> {
  const data = await files.get(fromKey);
  if (!data) return null;
  const key = thumbKey(toId, fromKey.slice(fromKey.lastIndexOf('.') + 1));
  await files.put(key, data, IMAGE_TYPES[key.slice(key.lastIndexOf('.'))] ?? 'image/jpeg');
  return key;
}

async function saveThumbnail(id: string, t: { data: Buffer; ext: 'png' | 'jpg' }): Promise<string | null> {
  const key = thumbKey(id, t.ext);
  await files.put(key, t.data, t.ext === 'png' ? 'image/png' : 'image/jpeg');
  const r = await findRecord(id);
  if (!r) return null;
  const updatedAt = new Date();
  await r.ref.update({ thumbnailKey: key, updatedAt });
  // the previous file, when it had another extension (a migrated card may have .webp)
  if (r.data.thumbnailKey && r.data.thumbnailKey !== key) await files.remove([r.data.thumbnailKey]);
  return updatedAt.toISOString();
}

/** the stored thumbnail of a card the user may see, or null */
export async function readThumbnail(user: User | null, id: string): Promise<{ data: Buffer; contentType: string } | null> {
  const r = await findRecord(id);
  if (!r) return null;
  const p = r.kind === 'template' ? fromTemplate(id, r.data, new Map()) : fromCreative(id, r.data);
  const visible = (p.kind === 'template' && p.status === 'published') || (user && canRead(user, p));
  const key: string | null | undefined = r.data.thumbnailKey;
  if (!visible || !key) return null;
  const data = await files.get(key);
  return data && { data, contentType: IMAGE_TYPES[key.slice(key.lastIndexOf('.'))] ?? 'image/jpeg' };
}

/** every stored card, for counting what uses a font (admin only) */
export async function allCanvases(): Promise<{ kind: 'template' | 'design'; canvas: unknown }[]> {
  const [t, c] = await Promise.all([col('templates').select('canvas').get(), col('creatives').select('canvas').get()]);
  return [...t.docs.map((d) => ({ kind: 'template' as const, canvas: d.get('canvas') })), ...c.docs.map((d) => ({ kind: 'design' as const, canvas: d.get('canvas') }))];
}

export { personalWorkspaceId };
