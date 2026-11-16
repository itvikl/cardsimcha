import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { AGENT_ENABLED } from '@/lib/config';
import { categoryExists } from '@/lib/data/library';
import { topicConflictFor } from '@/lib/data/projects';
import { createJob, type UploadKind } from '@/lib/data/uploadJobs';
import { files } from '@/lib/files';
import { parseAudience } from '@/lib/topics';
import { UPLOAD_RULES } from '@/lib/uploads/process';

export const runtime = 'nodejs';

/**
 * Admin: starts an upload. { kind: 'image', categoryId, file } or { kind: 'design', name, topic, audience, file },
 * where file is { name, type, size }. Answers { job, uploadUrl }: the browser PUTs the file to uploadUrl, straight
 * into storage, then POSTs /api/upload-jobs/<id>/uploaded and follows GET /api/upload-jobs/<id> until it is done.
 */
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const body = await req.json().catch(() => null);
  const kind = body?.kind as UploadKind;
  if (kind !== 'image' && kind !== 'design') return NextResponse.json({ error: 'סוג העלאה לא מוכר' }, { status: 400 });
  const f = body?.file;
  const type = typeof f?.type === 'string' ? f.type : '';
  const size = Number(f?.size);
  const fileName = typeof f?.name === 'string' ? f.name.slice(0, 200) : '';
  const rules = UPLOAD_RULES[kind];
  if (!(rules.types as readonly string[]).includes(type)) {
    return NextResponse.json({ error: kind === 'image' ? 'סוג קובץ לא נתמך (PNG, JPG, WebP, GIF)' : 'סוג קובץ לא נתמך (PNG, JPG, WebP)' }, { status: 400 });
  }
  if (!(size > 0) || size > rules.maxBytes) return NextResponse.json({ error: `הקובץ גדול מ-${rules.maxBytes / 1024 / 1024}MB` }, { status: 400 });
  if (!files.uploadSession) return NextResponse.json({ error: 'העלאה ישירה דורשת FILES_DRIVER=firebase' }, { status: 501 });

  let details: { categoryId?: string; name: string; topic?: string; audience?: ReturnType<typeof parseAudience> };
  if (kind === 'image') {
    const categoryId = typeof body?.categoryId === 'string' ? body.categoryId : '';
    if (!categoryId || !(await categoryExists(categoryId))) return NextResponse.json({ error: 'הקטגוריה לא נמצאה' }, { status: 404 });
    details = { categoryId, name: fileName || 'תמונה' };
  } else {
    if (!AGENT_ENABLED) return NextResponse.json({ error: 'הקריאה האוטומטית לא זמינה כרגע' }, { status: 503 });
    const topic = typeof body?.topic === 'string' ? body.topic.trim().slice(0, 60) : '';
    const audience = parseAudience(body?.audience);
    // before the upload and the model's minute are spent (the worker checks again)
    if (audience) {
      const why = await topicConflictFor(topic, audience);
      if (why) return NextResponse.json({ error: why }, { status: 400 });
    }
    const name = typeof body?.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 100) : fileName.replace(/\.[^.]+$/, '') || 'עיצוב מיובא';
    details = { name, topic, ...(audience && { audience }) };
  }

  const job = await createJob({ kind, ...details, contentType: type, size, createdById: admin.id });
  const uploadUrl = await files.uploadSession(job.fileKey, type, req.headers.get('origin'));
  return NextResponse.json({ job, uploadUrl }, { status: 201 });
}
