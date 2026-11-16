import type { Transaction } from 'firebase-admin/firestore';
import { audienceOf, type Audience } from '../categories';
import type { CarouselSlide } from '../types';
import type { TopicDoor } from '../topics';
import { col } from './firestore';
import { stableId } from './ids';

// Home-page topics (categories): topics/{id} with name, audience, coverUrl, hidden, sortOrder.
// One record per topic in use: the carousel settings of the admin plus every topic a template has.
// A topic the admin never placed on the carousel page has sortOrder -1 and is not part of the
// carousel setup. A topic's id comes from its name, so the name is unique.

const UNPLACED = -1;
export const topicId = (name: string) => stableId(`topic:${name}`);

type Row = { name: string; audience: Audience; coverUrl: string | null; hidden: boolean; sortOrder: number };

async function all(tx?: Transaction): Promise<(Row & { id: string })[]> {
  const q = tx ? await tx.get(col('topics')) : await col('topics').get();
  return q.docs.map((d) => ({ id: d.id, ...(d.data() as Row) }));
}

/** every topic with its door, for the rules in src/lib/topics.ts */
export async function topicDoors(tx?: Transaction): Promise<TopicDoor[]> {
  return (await all(tx)).map((t) => ({ name: t.name, audience: t.audience }));
}

/** the carousel setup, in the admin's order */
export async function listSlides(tx?: Transaction): Promise<CarouselSlide[]> {
  return (await all(tx))
    .filter((t) => t.sortOrder >= 0)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((t) => ({ id: t.id, name: t.name, image: t.coverUrl ?? null, hidden: !!t.hidden, order: t.sortOrder, audience: t.audience }));
}

/**
 * The topic for a template's topic, created when missing. With `door` (the admin is working
 * behind it) a new topic is placed on the carousel for that door; without it a new topic gets
 * the built-in default. In a transaction, `known` is the topics it already read: Firestore
 * wants every read before the first write.
 */
export function ensureTopic(tx: Transaction, known: (Row & { id: string })[], name: string, door?: Audience): string {
  const id = topicId(name);
  if (known.some((t) => t.id === id)) return id;
  const sortOrder = door ? known.filter((t) => t.sortOrder >= 0).length : UNPLACED;
  const row: Row = { name, audience: door ?? audienceOf(name), coverUrl: null, hidden: false, sortOrder };
  tx.set(col('topics').doc(id), row);
  known.push({ id, ...row });
  return id;
}
export { all as allTopics };

/**
 * Replaces the carousel setup with `slides`, in order. Topics the page did not send keep
 * their record (e.g. a business topic whose templates are all drafts, so it doesn't lose its
 * door) and go after them.
 */
export async function replaceSlides(slides: { name: string; image: string | null; hidden: boolean; audience?: Audience }[]) {
  await col('topics').firestore.runTransaction(async (tx) => {
    const sent = new Set(slides.map((s) => s.name));
    const rest = (await listSlides(tx)).filter((s) => !sent.has(s.name));
    let order = 0;
    for (const s of slides) {
      const data = { name: s.name, coverUrl: s.image, hidden: s.hidden, sortOrder: order++, audience: s.audience ?? audienceOf(s.name) };
      tx.set(col('topics').doc(topicId(s.name)), data, { merge: true });
    }
    for (const s of rest) tx.update(col('topics').doc(s.id), { sortOrder: order++ });
  });
  return listSlides();
}

/** a topic's name by id */
export async function topicNames(): Promise<Map<string, string>> {
  return new Map((await all()).map((t) => [t.id, t.name]));
}
