// A dev copy of the live data on this PC: the v2_ Firestore collections into data/store.json and the
// app's Cloud Storage files into data/files/, so the app runs on them with DATA_DRIVER=local and
// FILES_DRIVER=local. It only READS from Firebase: nothing live is changed.
//
//   npm run copy:dev            (overwrites data/store.json and the copied files)
//   npm run copy:dev -- --dry   (counts only)
//
// Left out: login sessions, main's own files (uploads/) and the old editor-port files (v2/).
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { bucket, firestore } from '../src/lib/firebase';
import { C } from '../src/lib/data/store';

const dry = process.argv.includes('--dry');
const PREFIX = process.env.FIRESTORE_PREFIX ?? 'v2_';
const root = path.join(process.cwd(), 'data');
const SKIP_COLS = new Set<string>([C.sessions]);
const SKIP_FILES = ['uploads/', 'v2/'];

async function main() {
  const out: Record<string, Record<string, unknown>> = {};
  for (const col of Object.values(C)) {
    if (SKIP_COLS.has(col)) continue;
    const snap = await firestore().collection(PREFIX + col).get();
    out[col] = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
    console.log(`${col}: ${snap.size}`);
  }
  const [files] = await bucket().getFiles();
  const wanted = files.filter((f) => !f.name.endsWith('/') && !SKIP_FILES.some((p) => f.name.startsWith(p)));
  const bytes = wanted.reduce((n, f) => n + Number(f.metadata.size ?? 0), 0);
  console.log(`files: ${wanted.length} (${(bytes / 1e6).toFixed(1)} MB)`);
  if (dry) return;

  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, 'store.json'), JSON.stringify(out));
  let copied = 0;
  for (const f of wanted) {
    const to = path.join(root, 'files', ...f.name.split('/'));
    await mkdir(path.dirname(to), { recursive: true });
    await f.download({ destination: to });
    if (++copied % 50 === 0) console.log(`  ${copied} files…`);
  }
  console.log(`written data/store.json, ${copied} files in data/files/`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
