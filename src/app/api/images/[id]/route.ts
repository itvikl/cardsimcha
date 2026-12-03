import { requireAdmin } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { cleanTextAreas, cleanTextColors, deleteImage, renameImage, setHomeWall, setImageRole, setImageTextAreas, setImageTextColors } from '@/lib/data/library';
import { files } from '@/lib/files';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const auth = await requireAdmin();
  if (auth instanceof Response) return auth;
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (typeof body?.homeWall === 'boolean') {
    const img = await setHomeWall(id, body.homeWall);
    return img ? NextResponse.json(img) : NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  }
  // a background's text areas (the library page draws them): where a wording moved onto it goes
  if (body?.textAreas !== undefined) {
    const areas = cleanTextAreas(body.textAreas);
    if (!areas) return NextResponse.json({ error: 'אזורי טקסט לא תקינים' }, { status: 400 });
    const img = await setImageTextAreas(id, areas);
    return img ? NextResponse.json(img) : NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  }
  // a background's text colours per part (the library page): a wording moved onto it takes them
  if (body?.textColors !== undefined) {
    const img = await setImageTextColors(id, cleanTextColors(body.textColors));
    return img ? NextResponse.json(img) : NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  }
  // what it is in the library (the library page's tabs): a background or a sticker
  if (body?.role === 'background' || body?.role === 'sticker') {
    const img = await setImageRole(id, body.role);
    return img ? NextResponse.json(img) : NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  }
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 100) : '';
  if (!name) return NextResponse.json({ error: 'שם חובה' }, { status: 400 });
  const img = await renameImage(id, name);
  if (!img) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  return NextResponse.json(img);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const auth = await requireAdmin();
  if (auth instanceof Response) return auth;
  const { id } = await params;
  const key = await deleteImage(id);
  if (!key) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  await files.remove([key]);
  return NextResponse.json({ ok: true });
}
