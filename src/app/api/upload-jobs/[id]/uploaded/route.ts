import { after, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { getJob } from '@/lib/data/uploadJobs';
import { runJob } from '@/lib/uploads/process';

export const runtime = 'nodejs';
export const maxDuration = 300;

type Ctx = { params: Promise<{ id: string }> };

/**
 * Admin: the browser's file is in storage. Where the Cloud Function is the worker (UPLOADS_WORKER=function) it already
 * started on its own, and this only answers. Otherwise (locally, by default) the app runs the job after answering.
 */
export async function POST(_req: Request, { params }: Ctx) {
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const id = (await params).id;
  const job = await getJob(id);
  if (!job) return NextResponse.json({ error: 'ההעלאה לא נמצאה' }, { status: 404 });
  if (process.env.UPLOADS_WORKER !== 'function' && job.status === 'waiting') {
    after(() => runJob(id).catch((e) => console.error(`upload job ${id}`, e)));
  }
  return NextResponse.json(job, { status: 202 });
}
