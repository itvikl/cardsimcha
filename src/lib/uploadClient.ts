'use client';

import type { UploadJob } from './data/uploadJobs';

/** where an upload stands, for a progress line: the file going up (0–1), then the worker on it */
export type UploadStage = { stage: 'uploading'; progress: number } | { stage: 'processing' };

type Start = { kind: 'image'; categoryId: string } | { kind: 'design'; name?: string; topic?: string; audience?: string };

async function json<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'שגיאה לא צפויה');
  return data as T;
}

/** the file to its one-time address in storage, with progress (fetch has none for uploads) */
function put(url: string, file: File, onProgress: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error('ההעלאה נכשלה. נסו שוב.')));
    xhr.onerror = () => reject(new Error('ההעלאה נכשלה. בדקו את החיבור ונסו שוב.'));
    xhr.send(file);
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One file, straight from the browser to storage, then processed by the worker (a library image, or a design read
 * into a template). Resolves with the job's result; rejects with a message for the admin.
 */
export async function uploadFile(file: File, start: Start, onStage?: (s: UploadStage) => void): Promise<NonNullable<UploadJob['result']>> {
  const { job, uploadUrl } = await json<{ job: UploadJob; uploadUrl: string }>(
    await fetch('/api/upload-jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...start, file: { name: file.name, type: file.type, size: file.size } }),
    }),
  );
  onStage?.({ stage: 'uploading', progress: 0 });
  await put(uploadUrl, file, (progress) => onStage?.({ stage: 'uploading', progress }));
  onStage?.({ stage: 'processing' });
  await json(await fetch(`/api/upload-jobs/${job.id}/uploaded`, { method: 'POST' }));

  // an image takes a second or two, a design a minute or two; ten minutes is the most a worker runs
  const until = Date.now() + 10 * 60 * 1000;
  for (let delay = 700; Date.now() < until; delay = Math.min(delay * 1.4, 4000)) {
    await wait(delay);
    const j = await json<UploadJob>(await fetch(`/api/upload-jobs/${job.id}`));
    if (j.status === 'done') return j.result ?? {};
    if (j.status === 'failed') throw new Error(j.error || 'העיבוד נכשל. נסו שוב.');
  }
  throw new Error('העיבוד לוקח יותר מדי זמן. בדקו שוב בעוד כמה דקות.');
}

/** many files, a few at a time; each one's error is kept and the rest go on */
export async function uploadMany(
  list: File[],
  start: Start,
  onEach?: (file: File, s: UploadStage | { stage: 'done' } | { stage: 'failed'; error: string }) => void,
  together = 3,
): Promise<{ done: number; errors: string[] }> {
  const errors: string[] = [];
  let done = 0;
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const file = list[next++];
      try {
        await uploadFile(file, start, (s) => onEach?.(file, s));
        done++;
        onEach?.(file, { stage: 'done' });
      } catch (e) {
        errors.push(`${file.name}: ${(e as Error).message}`);
        onEach?.(file, { stage: 'failed', error: (e as Error).message });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(together, list.length) }, worker));
  return { done, errors };
}
