import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { getJob } from '@/lib/data/uploadJobs';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

/** Admin: where an upload stands (waiting → working → done | failed), with its result or error. */
export async function GET(_req: Request, { params }: Ctx) {
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const job = await getJob((await params).id);
  if (!job) return NextResponse.json({ error: 'ההעלאה לא נמצאה' }, { status: 404 });
  return NextResponse.json(job);
}
