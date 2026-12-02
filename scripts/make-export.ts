// Writes an InDesign "Export HTML" (Publish Online) folder, zipped, from a design: the format the site's import reads
// (src/lib/indesignImport.ts), laid out the way an export should be for library parts:
// - the background art alone, as the page's own picture, at print resolution (300 ppi)
// - every sticker its own transparent PNG frame
// - divider lines as thin frames (the import draws them with the texts)
// - every text live, in the designer fonts, with the font files in font/
//
// The designs live in scripts/export-designs.ts. Pictures are taken from the library (data/files, a dev copy) or drawn
// as SVG.
//
//   npx tsx scripts/make-export.ts <out dir> [design slug ...]
import * as fontkit from 'fontkit';
import { zipSync } from 'fflate';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { DESIGNS, type Design, type Picture } from './export-designs';
import { PROPS, propPng } from './props';

const PT = 72 / 25.4; // pt per mm
const PPI = 300;
const px = (mm: number) => Math.max(1, Math.round((mm / 25.4) * PPI));
/** InDesign writes the letters 20 times their size and scales the frame's inner box down by 0.05 */
const INNER = 0.05;
const f2 = (v: number) => v.toFixed(2);

/** the designer fonts, from the site's font files (a dev copy's data/files) */
export const FONTS = {
  ploni: 'fonts/platform/617d31f5-09d9-4274-baba-caef8ea48be6.ttf',
  ploniMedium: 'fonts/platform/0d600c57-9cda-488e-9d91-2f3690c9d2d7.otf',
  ploniBold: 'fonts/platform/8235f500-9e40-4f5c-9f93-18a23b746319.otf',
  ploniBlack: 'fonts/platform/60b2e238-000b-471a-a16a-e64e25a750dd.otf',
  franknatan: 'fonts/platform/a081e839-f4d6-4707-bf8b-fb9da389211e.ttf',
  franknatanDecor: 'fonts/platform/2eb01cf2-ae8d-4fae-b3fc-675cfc097cff.ttf',
  shamaim: 'fonts/platform/7653d199-2ea9-412e-84a8-70efbf566468.ttf',
  batkol: 'fonts/platform/b9119569-c3f6-48a8-af38-9877c125e84c.ttf',
  adama: 'fonts/platform/d328a848-cdbe-4dfb-bcfb-3a80345a5779.ttf',
} as const;
export type FontKey = keyof typeof FONTS;

type LoadedFont = { key: FontKey; data: Buffer; font: fontkit.Font; family: string; weight: number; file: string };
const loaded = new Map<FontKey, LoadedFont>();
function font(key: FontKey): LoadedFont {
  const had = loaded.get(key);
  if (had) return had;
  const data = readFileSync(path.join('data/files', FONTS[key]));
  const f = fontkit.create(data) as fontkit.Font;
  const raw = (f as unknown as { 'OS/2'?: { usWeightClass: number } })['OS/2']?.usWeightClass ?? 400;
  const out = { key, data, font: f, family: f.familyName, weight: raw, file: `${f.familyName.replace(/[^\w -]/g, '')}${path.extname(FONTS[key])}` };
  loaded.set(key, out);
  return out;
}

/** a line's width in pt, as the import measures it */
function measure(text: string, key: FontKey, size: number) {
  const f = font(key).font;
  return (f.layout(text).positions.reduce((a, p) => a + p.xAdvance, 0) / f.unitsPerEm) * size;
}

/** the library's pictures by name (a dev copy's store) */
let store: { assets: Record<string, { name: string; fileKey: string; role?: string }> } | null = null;
function libraryFile(name: string): Buffer {
  store ??= JSON.parse(readFileSync('data/store.json', 'utf8'));
  const a = Object.values(store!.assets).find((x) => x.name === name && !x.role);
  if (!a) throw new Error(`no library picture named ${name}`);
  return readFileSync(path.join('data/files', a.fileKey));
}

/** a picture at w x h px: from the library, or drawn from SVG */
async function render(p: Picture, w: number, h: number, fit: 'cover' | 'fill' | 'contain' = 'cover'): Promise<Buffer> {
  const src = 'svg' in p ? Buffer.from(p.svg(w, h)) : libraryFile(p.library);
  let img = sharp(src, 'svg' in p ? { density: 300 } : {}).resize(w, h, { fit, background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: 'lanczos3' });
  if ('flip' in p && p.flip) img = img.flop();
  return img.png().toBuffer();
}

export async function writeExport(d: Design, outDir: string) {
  const W = d.page.w_mm * PT;
  const H = d.page.h_mm * PT;
  const files: Record<string, Uint8Array> = {};
  const put = (p: string, data: Buffer | string) => (files[`${d.slug}/${p}`] = typeof data === 'string' ? Buffer.from(data, 'utf8') : data);

  // the background: its layers composed into the page's one picture, at 300 ppi
  const BW = px(d.page.w_mm);
  const BH = px(d.page.h_mm);
  const [base, ...over] = d.background;
  const layers = await Promise.all(
    over.map(async (l) => ({ input: await render(l.picture, px(l.w_mm ?? d.page.w_mm), px(l.h_mm ?? d.page.h_mm), l.fit ?? 'fill'), left: px(l.x_mm ?? 0), top: px(l.y_mm ?? 0) })),
  );
  const bg = await sharp(await render(base.picture, BW, BH, 'cover')).composite(layers).flatten({ background: '#ffffff' }).png().toBuffer();
  put(`publication-web-resources/image/${d.slug}-background.png`, bg);

  const css: string[] = [
    'body, div, p { margin:0; padding:0; border-width:0; }',
    'img._idGenObjectAttribute-1 {\n\theight:100.00%;\n\tmin-width:100%;\n\twidth:100.00%;\n}',
    'img._idGenObjectAttribute-2 {\n\tleft:0px;\n\tposition:absolute;\n\ttop:0px;\n}',
    'p.ParaOverride-1 {\n\tline-height:1;\n\twhite-space:nowrap;\n}',
  ];
  const html: string[] = [];
  let n = 0;
  const frame = (x: number, y: number, w: number, h: number, rot = 0) => {
    const id = `_idContainer${String(n++).padStart(3, '0')}`;
    const t = `translate(${x.toFixed(3)}px,${y.toFixed(3)}px) rotate(${rot.toFixed(3)}deg) skew(0.000deg) scale(1.000,1.000)`;
    css.push(`#${id} {\n\t-webkit-transform:${t};\n\t-webkit-transform-origin:0% 0%;\n\theight:${h.toFixed(2)}px;\n\tleft:0px;\n\tposition:absolute;\n\ttop:0px;\n\ttransform:${t};\n\ttransform-origin:0% 0%;\n\twidth:${w.toFixed(2)}px;\n}`);
    return id;
  };
  const picture = (file: string, x: number, y: number, w: number, h: number, rot = 0) => {
    const id = frame(x, y, w, h, rot);
    html.push(`\t\t\t<div id="${id}" class="Basic-Graphics-Frame _idGenObjectStyle-Disabled">\n\t\t\t\t<img class="_idGenObjectAttribute-1 _idGenObjectAttribute-2" src="../image/${file}" alt="" />\n\t\t\t</div>`);
  };

  picture(`${d.slug}-background.png`, 0, 0, W, H);

  // stickers: each its own transparent PNG, under the texts
  for (const [i, s] of d.stickers.entries()) {
    const file = `${s.name.replace(/\s+/g, '_')}.png`;
    // a prop is always the same PNG (props.ts), so the library keeps one of it however many designs use it
    const prop = PROPS.find((p) => p.picture === s.picture);
    if (!files[`${d.slug}/publication-web-resources/image/${file}`])
      put(`publication-web-resources/image/${file}`, prop ? (await propPng(prop)).data : await render(s.picture, px(s.w_mm), px(s.h_mm), 'contain'));
    picture(file, s.x_mm * PT, s.y_mm * PT, s.w_mm * PT, s.h_mm * PT, s.rotation ?? 0);
    void i;
  }

  // divider lines: thin frames, drawn with the texts by the import
  for (const r of d.rules ?? []) {
    const file = `rule-${r.color.slice(1)}-${n}.png`;
    put(`publication-web-resources/image/${file}`, await sharp({ create: { width: px(r.w_mm), height: Math.max(2, px(r.h_mm)), channels: 4, background: r.color } }).png().toBuffer());
    picture(file, r.x_mm * PT, r.y_mm * PT, r.w_mm * PT, r.h_mm * PT);
  }

  // texts: one frame per block, every line its own span, in the block's font, size and colour
  const styles = new Map<string, string>();
  let span = 0;
  for (const t of d.texts) {
    const f = font(t.font);
    const key = `${t.font}|${t.size}|${t.color}`;
    let cls = styles.get(key);
    if (!cls) {
      cls = `CharOverride-${styles.size + 1}`;
      styles.set(key, cls);
      const weight = f.weight >= 600 ? (f.weight === 700 ? 'bold' : String(Math.min(900, f.weight))) : 'normal';
      css.push(`span.${cls} {\n\tcolor:${t.color.toLowerCase()};\n\tfont-family:"${f.family}", serif;\n\tfont-size:${(t.size / INNER).toFixed(1)}px;\n\tfont-style:normal;\n\tfont-weight:${weight};\n}`);
    }
    const lead = t.size * (t.leading ?? 1.3);
    const fw = t.w_mm * PT;
    const lines = t.text.split('\n');
    const id = frame(t.x_mm * PT, t.y_mm * PT, fw, lead * lines.length);
    const spans = lines
      .map((line, i) => {
        const w = measure(line, t.font, t.size);
        const left = t.align === 'left' ? 0 : t.align === 'right' ? fw - w : (fw - w) / 2;
        const esc = line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        return `\t\t\t\t\t<p class="Basic-Paragraph ParaOverride-1"><span id="_idTextSpan${String(span++).padStart(3, '0')}" class="${cls}" style="position:absolute;top:${f2((i * lead) / INNER)}px;left:${f2(left / INNER)}px;">${esc}</span></p>`;
      })
      .join('\n');
    html.push(
      `\t\t\t<div id="${id}" class="Basic-Text-Frame">\n\t\t\t\t<div style="width:0px;height:0px;position:absolute;top:0px;left:0px;-webkit-transform-origin: 0% 0%; -webkit-transform: translate(0px,0px) rotate(0deg) scale(${INNER});transform-origin: 0% 0%; transform: translate(0px,0px) rotate(0deg) scale(${INNER});">\n${spans}\n\t\t\t\t</div>\n\t\t\t</div>`,
    );
  }

  const used = [...new Set(d.texts.map((t) => t.font))].map(font);
  const faces = used.map((f) => `@font-face {\n\tfont-family:"${f.family}";\n\tfont-style:normal;\n\tsrc : url("../../font/${f.file}");\n}`);
  for (const f of used) put(`font/${f.file}`, f.data);
  put('publication-web-resources/css/idGeneratedStyles.css', [...faces, ...css].join('\n'));
  put(
    'publication-web-resources/html/publication.html',
    `<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" lang="he-IL">\n\t<head>\n\t\t<meta charset="utf-8" />\n\t\t<title>publication</title>\n\t\t<link href="../css/idGeneratedStyles.css" rel="stylesheet" type="text/css" />\n\t</head>\n\t<body id="publication" style="width:${f2(W)}px;height:${f2(H)}px;background-color:transparent;">\n\t\t<div style="position:absolute;overflow:hidden;left:0px;top:0px;-webkit-transform:translate(0.00px,0.00px);-ms-transform:translate(0.00px,0.00px);transform:translate(0.00px,0.00px);width:${f2(W)}px;height:${f2(H)}px;background-color:white">\n${html.join('\n')}\n\t\t</div>\n\t</body>\n</html>\n`,
  );
  put('index.html', `<!DOCTYPE html>\n<html>\n\t<head><meta charset="utf-8" /><title>${d.title}</title></head>\n\t<body><iframe src="publication-web-resources/html/publication.html" style="width:100%;height:100vh;border:0"></iframe></body>\n</html>\n`);
  // a preview of the finished page, as InDesign writes one
  const preview = await sharp(bg).resize(Math.round(W), Math.round(H)).jpeg({ quality: 85 }).toBuffer();
  put('publication-web-resources/Thumbnails/publication.jpg', preview);

  mkdirSync(outDir, { recursive: true });
  const zip = path.join(outDir, `${d.slug}.zip`);
  writeFileSync(zip, zipSync(files, { level: 6 }));
  for (const [p, data] of Object.entries(files)) {
    const to = path.join(outDir, p);
    mkdirSync(path.dirname(to), { recursive: true });
    writeFileSync(to, data);
  }
  return zip;
}

if (process.argv[1]?.endsWith('make-export.ts')) {
  const [out, ...only] = process.argv.slice(2);
  if (!out) {
    console.error('usage: make-export <out dir> [design slug ...]');
    process.exit(1);
  }
  (async () => {
    for (const d of DESIGNS.filter((x) => !only.length || only.includes(x.slug))) console.log(await writeExport(d, out));
  })().then(
    () => process.exit(0),
    (e) => {
      console.error(e);
      process.exit(1);
    },
  );
}
