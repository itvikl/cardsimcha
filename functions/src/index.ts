/**
 * The upload worker. When the admin's browser has put a file into storage (under v2/incoming/<job id>, by
 * /api/upload-jobs), this runs the job: an image goes into the library, a design is read into a draft template.
 * The work is the app's own (src/lib/uploads/process.ts), bundled in by build.mjs, so the app and the function
 * never differ. It scales to zero: nothing runs, and nothing is paid, between uploads.
 *
 * It runs where the bucket is (us-east1): a storage trigger must. Firestore (eur3) is reached from there.
 */
import { onObjectFinalized } from 'firebase-functions/v2/storage';
import { jobIdOfKey } from '../../src/lib/data/uploadJobs';
import { runJob } from '../../src/lib/uploads/process';

// the AI reading (the Claude Agent SDK) keeps its files in HOME; on Cloud Functions only /tmp is writable
process.env.HOME = '/tmp';

const ROOT = 'v2/';

export const processUpload = onObjectFinalized(
  {
    region: 'us-east1',
    bucket: process.env.UPLOAD_BUCKET ?? 'simchacard-d87c1.firebasestorage.app',
    // sharp on a 40 MB picture, and the design's clean-up, want room
    memory: '2GiB',
    cpu: 2,
    // a design takes a minute or two; this is the longest a storage trigger may run
    timeoutSeconds: 540,
    concurrency: 4,
    maxInstances: 5,
    // the AI reading of a design needs the key; the app's App Hosting uses the same secret:
    //   npx firebase-tools apphosting:secrets:set ANTHROPIC_API_KEY --project simchacard-d87c1
    // then uncomment and deploy the function again:
    // secrets: ['ANTHROPIC_API_KEY'],
  },
  async (event) => {
    const name = event.data.name ?? '';
    if (!name.startsWith(ROOT)) return;
    const id = jobIdOfKey(name.slice(ROOT.length));
    if (!id) return;
    const ran = await runJob(id);
    console.log(`upload job ${id}: ${ran ? 'ran' : 'taken already'}`);
  },
);
