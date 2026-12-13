import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { validateDoc } from '@/lib/canvas';
import { composeTemplate } from '@/lib/composeTemplate';
import { getImage, isBackground } from '@/lib/data/library';
import { createTemplate } from '@/lib/data/projects';
import { getWording } from '@/lib/data/wordings';
import type { ImageAsset } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ids = (v: unknown, max: number) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))].slice(0, max) : []);

/**
 * Admin: a new template from the library: `{ name, backgroundId, wordingId, stickerIds?, places }`. The wording goes into
 * the background's text areas in its colours (composeTemplate.ts); the template is a draft, filed on the places given.
 */
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const body = await req.json().catch(() => null);
  const name = typeof body?.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 100) : '';
  const places = ids(body?.places, 50);
  if (!name) return NextResponse.json({ error: 'צריך שם לתבנית' }, { status: 400 });
  if (!places.length) return NextResponse.json({ error: 'צריך לבחור מקום בעץ' }, { status: 400 });

  const [bg, wording] = await Promise.all([typeof body?.backgroundId === 'string' ? getImage(body.backgroundId) : null, typeof body?.wordingId === 'string' ? getWording(body.wordingId) : null]);
  if (!bg || !isBackground(bg)) return NextResponse.json({ error: 'הרקע לא נמצא' }, { status: 400 });
  if (!wording) return NextResponse.json({ error: 'הנוסח לא נמצא' }, { status: 400 });
  const stickers = (await Promise.all(ids(body?.stickerIds, 12).map(getImage))).filter((s): s is ImageAsset => !!s && s.role === 'sticker');

  // the decoration drawn with the wording comes with it
  const decor = await Promise.all(wording.elements.map((e) => (e.type === 'image' ? getImage(e.asset_id) : null)));
  const decorIds = new Set(decor.filter((d) => d?.role === 'decor').map((d) => d!.id));

  const made = composeTemplate({ background: bg, wording, stickers, isDecor: (a) => decorIds.has(a) });
  if ('error' in made) return NextResponse.json({ error: made.error }, { status: 400 });
  const canvas = validateDoc(made);
  if (!canvas) return NextResponse.json({ error: 'לא הצלחנו להרכיב את התבנית' }, { status: 400 });
  const result = await createTemplate({ name, topic: '', canvas, places });
  if ('conflict' in result) return NextResponse.json({ error: result.conflict }, { status: 400 });
  return NextResponse.json({ id: result.id }, { status: 201 });
}
