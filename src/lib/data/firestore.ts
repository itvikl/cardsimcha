import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { readFileSync } from 'node:fs';

/**
 * The data lives in Firebase: Firestore for the records, Cloud Storage for the files (files.ts).
 *
 * The project is shared with the site on main (Vitol's), whose records sit in collections named
 * categories, images, projects, users and the rest. Every collection of this app starts with
 * FIRESTORE_PREFIX (default "v2_"), and its files sit under "v2/" in the bucket, so the two never
 * touch each other's data until the move from one to the other is done on purpose.
 *
 * Credentials: FIREBASE_SERVICE_ACCOUNT_FILE (a service-account key) or Application Default Credentials
 * (on Firebase App Hosting / Cloud Run, the service's own account; locally `gcloud auth application-default login`).
 */
export const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID ?? 'simchacard-d87c1';
const BUCKET = process.env.FIREBASE_STORAGE_BUCKET ?? `${FIREBASE_PROJECT_ID}.firebasestorage.app`;
const PREFIX = process.env.FIRESTORE_PREFIX ?? 'v2_';

const globalForFirebase = globalThis as unknown as { cardsimchaFirebase?: { app: App; db: Firestore } };

function init() {
  if (globalForFirebase.cardsimchaFirebase) return globalForFirebase.cardsimchaFirebase;
  const keyFile = process.env.FIREBASE_SERVICE_ACCOUNT_FILE;
  const app =
    getApps().find((a) => a.name === 'cardsimcha') ??
    initializeApp(
      {
        credential: keyFile ? cert(JSON.parse(readFileSync(keyFile, 'utf8'))) : applicationDefault(),
        projectId: FIREBASE_PROJECT_ID,
        storageBucket: BUCKET,
      },
      'cardsimcha',
    );
  const db = getFirestore(app);
  // a card leaves optional properties unset; Firestore would refuse them as undefined
  db.settings({ ignoreUndefinedProperties: true });
  globalForFirebase.cardsimchaFirebase = { app, db };
  return globalForFirebase.cardsimchaFirebase;
}

export const db = () => init().db;
export const bucket = () => getStorage(init().app).bucket();

/** the app's collections, each under the prefix */
export const NAMES = ['users', 'sessions', 'topics', 'templates', 'creatives', 'collections', 'assets', 'fonts', 'textStyles', 'uploadJobs'] as const;
export const col = (name: (typeof NAMES)[number]) => db().collection(PREFIX + name);

/** a stored time (Timestamp) as a Date; ISO strings and Dates pass through */
export function dateOf(v: unknown): Date {
  if (v instanceof Timestamp) return v.toDate();
  if (v instanceof Date) return v;
  if (typeof v === 'string' || typeof v === 'number') return new Date(v);
  return new Date(0);
}
export const iso = (v: unknown) => dateOf(v).toISOString();
