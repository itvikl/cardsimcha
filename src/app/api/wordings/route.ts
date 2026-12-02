import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { listWordings } from '@/lib/data/wordings';

export const dynamic = 'force-dynamic';

/** Admin: the library's wordings (נוסחים), newest first, each with its texts in place on its page */
export async function GET() {
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  return NextResponse.json(await listWordings());
}
