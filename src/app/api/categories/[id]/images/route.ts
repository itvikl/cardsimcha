import { requireAdmin } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { addImage, assetFileKey, categoryExists, deleteImage } from '@/lib/data/library';
import { setAssetPlaces } from '@/lib/data/tree';
import { newId } from '@/lib/data/ids';
import { files } from '@/lib/files';

type Ctx = { params: Promise<{ id: string }> };

const MAX_BYTES = 25 * 1024 * 1024;
const TYPES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

export async function POST(req: Request, { params }: Ctx) {
  const auth = await requireAdmin();
  if (auth instanceof Response) return auth;
  const { id } = await params;
  if (!(await categoryExists(id))) {
    return NextResponse.json({ error: 'התיקייה לא נמצאה' }, { status: 404 });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'לא נשלח קובץ' }, { status: 400 });
  const ext = TYPES[file.type];
  if (!ext) return NextResponse.json({ error: 'סוג קובץ לא נתמך (PNG, JPG, WebP, GIF)' }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'הקובץ גדול מ-25MB' }, { status: 400 });

  const width = Math.round(Number(form?.get('width')));
  const height = Math.round(Number(form?.get('height')));
  if (!(width > 0 && height > 0 && width < 20000 && height < 20000)) {
    return NextResponse.json({ error: 'מידות התמונה חסרות' }, { status: 400 });
  }

  // from the library page: what it is, and where it is filed (both optional)
  const roleField = form?.get('role');
  const role = roleField === 'background' || roleField === 'sticker' ? roleField : undefined;
  let places: string[] = [];
  try {
    const raw = JSON.parse(String(form?.get('places') ?? '[]'));
    if (Array.isArray(raw)) places = raw.filter((p): p is string => typeof p === 'string').slice(0, 50);
  } catch {
    return NextResponse.json({ error: 'שיוך לעץ לא תקין' }, { status: 400 });
  }

  const assetId = newId();
  const fileName = assetId + ext;
  await files.put(assetFileKey(fileName), Buffer.from(await file.arrayBuffer()), file.type);

  const name = file.name.replace(/\.[^.]+$/, '').slice(0, 100) || 'תמונה';
  // null when the category was deleted while the file was uploading
  // a background is made for its own proportions; a sticker goes on any shape
  const aspect = role === 'background' ? Math.round((width / height) * 10000) / 10000 : undefined;
  const asset = await addImage({ id: assetId, categoryId: id, name, file: fileName, width, height, role, aspect });
  if (!asset) {
    await files.remove([assetFileKey(fileName)]);
    return NextResponse.json({ error: 'התיקייה נמחקה' }, { status: 404 });
  }
  if (places.length) {
    const filed = await setAssetPlaces(assetId, places);
    if ('error' in filed) {
      await deleteImage(assetId);
      await files.remove([assetFileKey(fileName)]);
      return NextResponse.json({ error: filed.error }, { status: filed.status });
    }
  }
  return NextResponse.json(asset, { status: 201 });
}
