import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { setWordingPlaces } from '@/lib/data/tree';
import { deleteWording, renameWording } from '@/lib/data/wordings';

type Ctx = { params: Promise<{ id: string }> };

/** Admin: renames a wording (`{ name }`) or files it on the tree (`{ places }`, replacing where it was) */
export async function PATCH(req: Request, { params }: Ctx) {
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (Array.isArray(body?.places)) {
    const places = body.places.filter((p: unknown): p is string => typeof p === 'string').slice(0, 50);
    const r = await setWordingPlaces(id, places);
    if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json(r);
  }
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 100) : '';
  if (!name) return NextResponse.json({ error: 'שם חובה' }, { status: 400 });
  if (!(await renameWording(id, name))) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

/** Admin: takes a wording out of the library; cards made with it keep their texts */
export async function DELETE(_req: Request, { params }: Ctx) {
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const { id } = await params;
  if (!(await deleteWording(id))) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
