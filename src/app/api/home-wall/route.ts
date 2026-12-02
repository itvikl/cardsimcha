import { NextResponse } from 'next/server';
import { listHomeWall } from '@/lib/data/library';

export const dynamic = 'force-dynamic';

/** The pictures the admin picked for the wall behind the home page's ring. Public: the home page shows them to every visitor. */
export async function GET() {
  const list = (await listHomeWall()).map((i) => ({ id: i.id, name: i.name, file: i.file, width: i.width, height: i.height }));
  return NextResponse.json(list);
}
