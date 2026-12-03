// Gives the backgrounds an InDesign import saved before backgrounds kept their text areas and text colours what a new
// import gives them: for each template a wording was imported with, its background takes the template's text areas (as
// shares of the page) and the page's own text colours per part (header, body, footer). What is already set (the admin's)
// stays. Writes to the store DATA_DRIVER / FIRESTORE_PREFIX pick.
//
//   npm run backfill:backgrounds -- [--dry]
import { getImage, setImageTextAreas, setImageTextColors } from '../src/lib/data/library';
import { getProject } from '../src/lib/data/projects';
import { listWordings } from '../src/lib/data/wordings';
import type { TextElement } from '../src/lib/types';
import { toFracs } from '../src/lib/wordingFit';
import { colorsOfTexts } from '../src/lib/wordingParts';

const dry = process.argv.includes('--dry');

async function main() {
  for (const w of await listWordings()) {
    const t = w.templateId ? await getProject(w.templateId) : null;
    const bgLayer = t?.canvas.layers.background;
    const bg = bgLayer?.image ? await getImage(bgLayer.image.asset_id) : null;
    if (!t || !bgLayer || !bg || bg.role !== 'background') continue;
    const areas = bgLayer.text_areas?.length ? bgLayer.text_areas : bgLayer.text_area ? [bgLayer.text_area] : (w.areas ?? [w.area]);
    if (bg.textAreas?.length) console.log(`has areas: ${bg.name}`);
    else {
      const fracs = toFracs(areas, t.canvas.page);
      console.log(`${dry ? 'would set' : 'set'} areas: ${bg.name} ${JSON.stringify(fracs)}`);
      if (!dry) await setImageTextAreas(bg.id, fracs, true);
    }
    if (bg.textColors) console.log(`has colours: ${bg.name}`);
    else {
      const colors = colorsOfTexts(t.canvas.layers.content.filter((e): e is TextElement => e.type === 'text'));
      console.log(`${dry ? 'would set' : 'set'} colours: ${bg.name} ${JSON.stringify(colors)}`);
      if (!dry) await setImageTextColors(bg.id, colors, true);
    }
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
