// Puts the props (scripts/props.ts: candles, challah, cake, balloons, sheep...) in the library as stickers, filed on the
// given tree nodes, so customers of the templates there can add them. A prop already there is filed again, not doubled.
// Writes to the store DATA_DRIVER / FIRESTORE_PREFIX pick.
//
//   npm run add:props -- --places <node id,...> [--dry]
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { addImage, assetFileKey, createCategory, getImage, listCategories, refileImage } from '../src/lib/data/library';
import { stableId } from '../src/lib/data/ids';
import { files } from '../src/lib/files';
import { PROPS, propPng } from './props';

const argv = process.argv.slice(2);
const places = (argv.includes('--places') ? argv[argv.indexOf('--places') + 1] : '').split(',').map((p) => p.trim()).filter(Boolean);

async function main() {
  if (!places.length) throw new Error('give --places <tree node id,...>');
  const folder = (await createCategory('מדבקות', 'מדבקות ועיטורים')) ?? (await listCategories()).find((c) => c.name === 'מדבקות');
  if (!folder) throw new Error('no מדבקות folder');
  for (const p of PROPS) {
    // the same pixels the exports use for it, and the import's id for them, so a prop is kept once
    const png = await propPng(p);
    // as the import keeps a frame's picture (indesignImport.ts `stickers`): no larger than 2000 px, written as PNG
    const { data, info } = await sharp(png.data).resize(2000, 2000, { fit: 'inside', withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
    const w = info.width;
    const h = info.height;
    const id = stableId(`indesign-picture:${createHash('sha256').update(data).digest('hex')}`);
    if (argv.includes('--dry')) {
      console.log(`would save ${p.name} (${w}x${h})`);
      continue;
    }
    if (await getImage(id)) {
      await refileImage(id, { places, role: 'sticker' });
      console.log(`filed again: ${p.name}`);
      continue;
    }
    const file = `${id}.png`;
    await files.put(assetFileKey(file), data, 'image/png');
    await addImage({ id, categoryId: folder.id, name: p.name, file, width: w, height: h, places, role: 'sticker', metadata: { madeBy: 'scripts/props.ts' } });
    console.log(`saved: ${p.name}`);
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
