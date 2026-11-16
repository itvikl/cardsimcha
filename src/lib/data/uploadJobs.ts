import type { Audience } from '../categories';
import { col, iso } from './firestore';
import { newId } from './ids';

// An upload goes straight from the admin's browser to Cloud Storage (files.uploadSession), then a worker processes it:
// the Cloud Function in functions/ when the file lands, or the app itself (UPLOADS_WORKER=app, the default locally).
// uploadJobs/{id}: kind, status, the request's details, the file's key, and the result or the error.

export type UploadKind = 'image' | 'design';
export type JobStatus = 'waiting' | 'working' | 'done' | 'failed';

export type UploadJob = {
  id: string;
  kind: UploadKind;
  status: JobStatus;
  /** image: the library category it goes into */
  categoryId?: string;
  /** the file's own name (an image's name in the library) or the template's name (a design) */
  name: string;
  /** design: the template's topic and door */
  topic?: string;
  audience?: Audience;
  contentType: string;
  size: number;
  /** where the browser uploads the file (a files.ts key) */
  fileKey: string;
  createdById: string;
  createdAt: string;
  /** image: the new library image; design: the new template, how many texts it read, how many sit on a busy background */
  result?: { assetId?: string; file?: string; width?: number; height?: number; templateId?: string; texts?: number; rough?: number };
  error?: string;
};

export const incomingKey = (jobId: string) => `incoming/${jobId}`;
/** a job id from an uploaded file's key, when it is an incoming upload */
export const jobIdOfKey = (key: string) => /^incoming\/([0-9a-f-]{36})$/.exec(key)?.[1] ?? null;

const toJob = (id: string, j: FirebaseFirestore.DocumentData): UploadJob => ({ ...(j as UploadJob), id, createdAt: iso(j.createdAt) });

export async function createJob(input: Omit<UploadJob, 'id' | 'status' | 'fileKey' | 'createdAt'>): Promise<UploadJob> {
  const id = newId();
  const row = { ...input, status: 'waiting' as const, fileKey: incomingKey(id), createdAt: new Date() };
  await col('uploadJobs').doc(id).create(row);
  return toJob(id, row);
}

export async function getJob(id: string): Promise<UploadJob | null> {
  const j = await col('uploadJobs').doc(id).get();
  return j.exists ? toJob(j.id, j.data()!) : null;
}

/** takes a waiting job for this worker; null when it is missing or another worker has it */
export async function claimJob(id: string): Promise<UploadJob | null> {
  const ref = col('uploadJobs').doc(id);
  return ref.firestore.runTransaction(async (tx) => {
    const j = await tx.get(ref);
    if (!j.exists || j.get('status') !== 'waiting') return null;
    tx.update(ref, { status: 'working', startedAt: new Date() });
    return toJob(j.id, { ...j.data(), status: 'working' });
  });
}

export async function finishJob(id: string, outcome: { result: UploadJob['result'] } | { error: string }) {
  await col('uploadJobs')
    .doc(id)
    .update({ ...outcome, status: 'error' in outcome ? 'failed' : 'done', finishedAt: new Date() });
}
