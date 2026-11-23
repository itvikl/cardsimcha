import { NextResponse } from 'next/server';
import { allElements } from '@/lib/canvas';
import { familyOf, sizeLabel } from '@/lib/campaign';
import { listPublishedTemplates } from '@/lib/data/projects';
import { listImages } from '@/lib/data/library';
import { SHOWCASE_SIZES, showcaseOf } from '@/lib/showcase';
import type { CanvasDoc } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * The business door's showcase designs, open to every visitor (published designs are public anyway):
 * GET ?trade=… → { ads: [{ family, sizes: { סטטוס, פוסט, A4 } }], designs, files }.
 * `designs` is how many ads the trade has in the catalogue; `files` the pictures the canvases use (asset id → address),
 * so the page can draw them without the signed-in library.
 */
export async function GET(req: Request) {
  const show = showcaseOf(new URL(req.url).searchParams.get('trade') ?? '');
  const mine = (await listPublishedTemplates()).filter((t) => t.topic === show.trade);
  const wanted = new Set<string>(SHOWCASE_SIZES);
  const ads = show.ads.map((ad) => {
    const sizes: Record<string, CanvasDoc> = {};
    for (const t of mine) {
      if (familyOf(t.name) !== ad.family) continue;
      const label = sizeLabel(t.canvas.page.width_mm, t.canvas.page.height_mm);
      if (wanted.has(label) && !sizes[label]) sizes[label] = t.canvas;
    }
    return { family: ad.family, sizes };
  });

  const used = new Set<string>();
  for (const ad of ads)
    for (const doc of Object.values(ad.sizes)) {
      if (doc.layers.background.image?.asset_id) used.add(doc.layers.background.image.asset_id);
      for (const e of allElements(doc)) if (e.type === 'image') used.add(e.asset_id);
    }
  const files: Record<string, string> = {};
  for (const i of await listImages()) if (used.has(i.id)) files[i.id] = `/api/uploads/${i.file}`;

  return NextResponse.json(
    { trade: show.trade, ads, designs: new Set(mine.map((t) => familyOf(t.name))).size, files },
    { headers: { 'Cache-Control': 'public, max-age=300' } },
  );
}
