// Gives the backgrounds an InDesign import saved before backgrounds had text colours their designer's colours: for each
// template a wording was imported with, its background takes the page's own text colours per part (header, body,
// footer). Colours already set (by the admin) stay. Writes to the store DATA_DRIVER / FIRESTORE_PREFIX pick.
//
//   npm run backfill:text-colors -- [--dry]
import { getImage, setImageTextColors } from '../src/lib/data/library';
import { getProject } from '../src/lib/data/projects';
import { listWordings } from '../src/lib/data/wordings';
import type { TextElement } from '../src/lib/types';
import { colorsOfTexts } from '../src/lib/wordingParts';

const dry = process.argv.includes('--dry');

async function main() {
  for (const w of await listWordings()) {
    const t = w.templateId ? await getProject(w.templateId) : null;
    const bgId = t?.canvas.layers.background.image?.asset_id;
    const bg = bgId ? await getImage(bgId) : null;
    if (!bg || bg.role !== 'background') continue;
    if (bg.textColors) {
      console.log(`has colours: ${bg.name}`);
      continue;
    }
    const colors = colorsOfTexts(t!.canvas.layers.content.filter((e): e is TextElement => e.type === 'text'));
    console.log(`${dry ? 'would set' : 'set'}: ${bg.name} ${JSON.stringify(colors)}`);
    if (!dry) await setImageTextColors(bg.id, colors, true);
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
