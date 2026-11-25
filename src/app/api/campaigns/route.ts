import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import { composeAds, type DesignChoice } from '@/lib/agent/compose';
import { CAMPAIGN_TRADES, familyOf, sizeLabel, sizeRank } from '@/lib/campaign';
import { allElements } from '@/lib/canvas';
import { AGENT_ENABLED } from '@/lib/config';
import { listPublishedTemplates } from '@/lib/data/projects';
import { UNFINISHED } from '@/lib/designNames';
import type { CanvasDoc } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** one campaign at a time per person: the writer takes several seconds and costs money */
const WAIT_MS = 15_000;
const lastAsk = new Map<string, number>();

const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/** a design's own title and first line: what its theme is, for the writer to choose by */
const hintOf = (canvas: CanvasDoc) =>
  allElements(canvas)
    .filter((e) => e.type === 'text' && e.locks.content && ['כותרת', 'משפט משנה'].includes(e.field?.label ?? ''))
    .map((e) => (e.type === 'text' ? e.text.replace(/\s+/g, ' ') : ''))
    .join(' — ');

/**
 * A campaign from one sentence (the business pilot): { request, trade, brand: { name, phone } }.
 * The writer returns three ads from different angles and picks for each one of the trade's designs (a family: the same
 * ad in every size); or one question back when the sentence doesn't say what to advertise. The answer carries each
 * family's sizes with their canvases, so the page can draw the finished ads with the owner's details and colours.
 * Only facts the owner gave reach the words (composeAds keeps to them).
 */
export async function POST(req: Request) {
  // on a server with no model key the writer can't run: say so plainly rather than fail after a wait
  if (!AGENT_ENABLED) return NextResponse.json({ error: 'הכנת קמפיינים תיפתח כאן בקרוב.', closed: true }, { status: 503 });
  const user = await requireUser();
  if (user instanceof Response) return user;
  const body = await req.json().catch(() => null);
  const request = clip(body?.request, 400);
  const trade = clip(body?.trade, 60);
  const name = clip(body?.brand?.name, 60);
  const phone = clip(body?.brand?.phone, 30);
  if (!request) return NextResponse.json({ error: 'כתבו מה תרצו לפרסם' }, { status: 400 });
  if (!CAMPAIGN_TRADES.includes(trade)) return NextResponse.json({ error: 'לתחום הזה עוד אין קמפיינים' }, { status: 400 });

  const now = Date.now();
  if (now - (lastAsk.get(user.id) ?? 0) < WAIT_MS) return NextResponse.json({ error: 'רגע, הקמפיין הקודם עוד בהכנה' }, { status: 429 });
  lastAsk.set(user.id, now);

  const families = new Map<string, { id: string; name: string; width_mm: number; height_mm: number; canvas: CanvasDoc }[]>();
  for (const t of await listPublishedTemplates()) {
    if (t.topic !== trade || UNFINISHED.test(t.name)) continue;
    const key = familyOf(t.name);
    const size = { id: t.id, name: t.name, width_mm: t.canvas.page.width_mm, height_mm: t.canvas.page.height_mm, canvas: t.canvas };
    families.set(key, [...(families.get(key) ?? []), size]);
  }
  if (!families.size) return NextResponse.json({ error: 'עוד אין עיצובים לתחום הזה' }, { status: 404 });
  const designs: DesignChoice[] = [...families.entries()].map(([key, sizes]) => ({ key, hint: hintOf(sizes[0].canvas) }));

  const brief = [`שם העסק: ${name || 'לא נמסר'}`, `תחום: ${trade}`, phone && `טלפון: ${phone}`].filter(Boolean).join('\n');
  let composed;
  try {
    composed = await composeAds(request, brief, [], designs);
  } catch (e) {
    lastAsk.delete(user.id);
    console.error('campaign compose failed', e);
    return NextResponse.json({ error: 'לא הצלחנו להכין את הקמפיין. נסו שוב בעוד רגע.' }, { status: 502 });
  }
  if ('question' in composed) {
    lastAsk.delete(user.id);
    return NextResponse.json({ question: composed.question });
  }

  // each ad its own family when the writer's choice is missing or taken, so the campaign shows three designs
  const used = new Set<string>();
  const keys = [...families.keys()];
  const ads = composed.ads.map((ad) => {
    const key = ad.design && families.has(ad.design) && !used.has(ad.design) ? ad.design : (keys.find((k) => !used.has(k)) ?? keys[0]);
    used.add(key);
    const sizes = [...families.get(key)!]
      .sort((a, b) => sizeRank(a.width_mm, a.height_mm) - sizeRank(b.width_mm, b.height_mm))
      .map((s) => ({ ...s, label: sizeLabel(s.width_mm, s.height_mm) }));
    return { direction: ad.direction, headline: ad.headline, sub: ad.sub, points: ad.points, cta: ad.cta, family: key, sizes };
  });
  return NextResponse.json({ ads });
}
