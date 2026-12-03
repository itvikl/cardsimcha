import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import { canWrite } from '@/lib/access';
import { validateDoc } from '@/lib/canvas';
import { getImage } from '@/lib/data/library';
import { getProject, updateProject } from '@/lib/data/projects';
import { wordingsFor } from '@/lib/data/tree';
import { swapWording } from '@/lib/wordingSwap';
import type { CanvasDoc, WordingPart } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };

const PARTS: WordingPart[] = ['header', 'body', 'footer'];

/**
 * Swaps a card's wording for another its template offers (`{ wordingId, part? }`): the whole wording, or one part. The
 * server makes the new card and saves it (a customer's locks don't let a save add texts), and returns it.
 */
export async function POST(req: Request, { params }: Ctx) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const wordingId = typeof body?.wordingId === 'string' ? body.wordingId : '';
  const part = PARTS.includes(body?.part) ? (body.part as WordingPart) : undefined;
  const project = await getProject(id);
  if (!project || !canWrite(user, project)) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  const templateId = project.kind === 'template' ? project.id : project.templateId;
  const wording = templateId ? (await wordingsFor(templateId)).find((w) => w.id === wordingId) : undefined;
  if (!wording) return NextResponse.json({ error: 'הנוסח הזה לא מוצע בכרטיס הזה' }, { status: 404 });

  // the decoration drawn with a wording, and how light the card's background is under its texts
  const bgId = project.canvas.layers.background.image?.asset_id;
  const [bg, ...decor] = await Promise.all([
    bgId ? getImage(bgId) : null,
    ...wording.elements.map((e) => (e.type === 'image' ? getImage(e.asset_id) : null)),
  ]);
  const decorIds = new Set(decor.filter((d) => d?.role === 'decor').map((d) => d!.id));
  // the card's own decoration goes too, on a whole swap
  for (const e of [...project.canvas.layers.content, ...project.canvas.layers.overlay]) {
    if (e.type === 'image' && !decorIds.has(e.asset_id) && (await getImage(e.asset_id))?.role === 'decor') decorIds.add(e.asset_id);
  }

  let made: CanvasDoc | null = null;
  let error = '';
  const result = await updateProject(user, id, {
    canvas: (p) => {
      const next = swapWording(p.canvas, wording, { part, tone: bg?.tone ?? null, textColors: bg?.textColors ?? null, background: bg, isDecor: (a) => decorIds.has(a) });
      if ('error' in next) {
        error = next.error;
        return null;
      }
      made = validateDoc(next);
      return made;
    },
  });
  if (error) return NextResponse.json({ error }, { status: 400 });
  if (result === 'missing') return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  if (result === 'invalid' || !made) return NextResponse.json({ error: 'לא הצלחנו להחליף את הנוסח' }, { status: 400 });
  if ('conflict' in result) return NextResponse.json({ error: result.conflict }, { status: 400 });
  return NextResponse.json({ canvas: made, updatedAt: result.updatedAt });
}
