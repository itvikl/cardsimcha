// Takes every published template off the site (status "draft"), and first writes the list of what was
// published, so it can be put back. Works on whichever store DATA_DRIVER / FIRESTORE_PREFIX pick.
//
//   npm run unpublish:all -- --dry
//   npm run unpublish:all -- --backup <file.json>
//   npm run unpublish:all -- --restore <file.json>     (publishes the listed templates again)
import { readFileSync, writeFileSync } from 'node:fs';
import { C, db } from '../src/lib/data/store';
import type { TemplateDoc } from '../src/lib/data/projects';

const argv = process.argv.slice(2);
const opt = (k: string) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : undefined);

async function main() {
  const restore = opt('--restore');
  if (restore) {
    const ids: string[] = JSON.parse(readFileSync(restore, 'utf8')).map((t: { id: string }) => t.id);
    for (const id of ids) await db.update(C.templates, id, { status: 'published' });
    console.log(`published again: ${ids.length}`);
    return;
  }
  const published = await db.pick<Pick<TemplateDoc, 'id' | 'name' | 'status' | 'publishedAt'>>(C.templates, ['name', 'status', 'publishedAt'], ['status', '==', 'published']);
  console.log(`published now: ${published.length}`);
  if (argv.includes('--dry')) return;
  const backup = opt('--backup');
  if (!backup) throw new Error('give --backup <file.json> (the list to put them back from)');
  writeFileSync(backup, JSON.stringify(published, null, 1));
  console.log(`list written to ${backup}`);
  for (const t of published) await db.update(C.templates, t.id, { status: 'draft' });
  const left = await db.pick(C.templates, ['id'], ['status', '==', 'published']);
  console.log(`unpublished ${published.length}; still published: ${left.length}`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
