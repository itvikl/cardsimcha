import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { AGENT_ENABLED } from '@/lib/config';
import { parseAudience } from '@/lib/topics';
import { templateFromDesign, UPLOAD_RULES, UploadError } from '@/lib/uploads/process';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

/**
 * Admin: a finished design as a picture ({ file, name, topic, audience }) in, a draft template out, in one request.
 * The admin pages upload through /api/upload-jobs instead (straight to storage, processed by the worker); this stays
 * for scripts and small files. The work itself is lib/uploads/process.ts.
 */
export async function POST(req: Request) {
  if (!AGENT_ENABLED) return NextResponse.json({ error: 'הקריאה האוטומטית לא זמינה כרגע' }, { status: 503 });
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'לא נשלח קובץ' }, { status: 400 });
  if (!(UPLOAD_RULES.design.types as readonly string[]).includes(file.type)) return NextResponse.json({ error: 'סוג קובץ לא נתמך (PNG, JPG, WebP)' }, { status: 400 });
  if (file.size > UPLOAD_RULES.design.maxBytes) return NextResponse.json({ error: 'הקובץ גדול מדי' }, { status: 400 });
  const text = (k: string, max: number) => {
    const v = form?.get(k);
    return typeof v === 'string' ? v.trim().slice(0, max) : '';
  };
  try {
    const r = await templateFromDesign(Buffer.from(await file.arrayBuffer()), {
      name: text('name', 100) || 'עיצוב מיובא',
      topic: text('topic', 60),
      audience: parseAudience(text('audience', 20)),
    });
    return NextResponse.json({ id: r!.templateId, texts: r!.texts, rough: r!.rough }, { status: 201 });
  } catch (e) {
    if (e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
