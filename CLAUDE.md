@AGENTS.md

# Project plan and current state (read before changing anything)

Last updated 2026-12-02 (evening). If something you find in the repo contradicts this section, this section wins. Ask Zvi (zvimoe) or Vitol (itvikl) before you go against it.

## Data: Firebase only. No Postgres, no AWS

- The team decided on **2026-11-23** to stay on Firebase. **Postgres, Prisma, Docker Postgres, S3 and the AWS CDK stack (`infra/`) were removed** in commit `f86dc55`. Don't add them back, don't write Prisma migrations, and don't plan work around `DATABASE_URL`, RDS, S3, CloudFront or ECS.
- Firebase project: `simchacard-d87c1`.
- Data goes through `src/lib/data/store.ts` (Firestore, or one local JSON file with `DATA_DRIVER=local`) and the repositories beside it in `src/lib/data/`. Files go through `src/lib/files.ts` (`FILES_DRIVER=firebase`, or `local`).
- Collections are `v2_*` (the default `FIRESTORE_PREFIX`). Cards are stored as JSON text in `canvas`, dates as ISO strings, and each document has an `id` field. Queries filter on equality only and sort in memory, so no composite indexes are needed.
- `main`'s old collections (`projects`, `categories`, `users`, `images`, Storage `uploads/`) are **read only**: never write to them.
- Hosting: Firebase App Hosting, backend `cardsimcha` (`apphosting.yaml`), scales to zero. The admin side is meant to run on the admin's PC, and the customer site runs serverless.

### Outdated documents (history only, don't follow them)

- `docs/design/v2-foundation.md` / `.he.md`: decisions D1 (Postgres) and D2 (AWS), the storage table, the Postgres migration script and the rollout steps are all **superseded**. Only the card-format v2 parts still apply (three layers, per-element locks, Vitol's field names).
- `overallplan`: its stack section (NestJS, Prisma, PostgreSQL, AWS S3/CloudFront) is superseded. The product phases still describe the direction.
- `README.md` sections below "אירוח" still describe `feature/business-ads` features. Some of them are parked in `legacy/business-ads/`.
- Any branch or agent memory that says "moving to Postgres" or "staging on AWS" is from before 2026-11-23.

## Branches

| Branch | Status |
|---|---|
| `staging` | **The working line.** All new work goes here (or on a short branch off it). It is Vitol's `editor-port` plus the move to Firestore. |
| `main` | The live site on the old Firebase format. `staging` replaces it later. |
| `dev` | Where changes are tried first, on a local copy of the live data (see Working rules). Merged into `staging` once checked. |
| `editor-port-firebase` | Zvi's local editor-port commits from 2026-11-16 that never reached GitHub: per-element customer features (`Locks.extra`, a9b56ab) and direct uploads through a Cloud Function (8e97b5c). **Not in `staging`.** Port a9b56ab when the customer editor is rebuilt (step 4). |
| `editor-port` | **Retired.** Last commit 2f4bdaa (2026-11-19) is already inside `staging`. Its code is still on Postgres/Prisma and **does not match the `v2_` data any more**: running it against Firestore breaks the data. Don't build on it. Move unpushed work from it onto `staging` and port data access to `src/lib/data/`. |
| `feature/business-ads`, `new-design`, `new-design-hebrew`, `design/festive-table`, `feature/editor-ai-agent` | Reference only. Port pieces onto `staging`. Don't merge them whole. |

Backup of the old `editor-port`-format `v2_` data (2026-11-23): on Zvi's PC under `cardsimcha-backups/v2-2026-11-23/`.

## What we are building now (decided 2026-12-02)

### The product

- **Customer site (לשמחה), three sections:** **איחולים / ברכות ואיחולים** (nice lines and blessings), **הזמנות** (invitations), **מיתוג אירועים** (party plans: a set for one event, such as placemat, sign, round sticker, thank-you card). **No shul / community section for now** (the redesign mockup's fourth section, קהילה ובית כנסת, is left out; decided 2026-12-02). The sections come from the **occasion tree** only. The old hard-coded topic list (`CATEGORIES` / `PRIVATE_GROUPS` in `src/lib/categories.ts`, "נושאים ישנים") goes away.
- **Business door (לעסק): a showcase only, parked for now.** It shows what a business can do (manage all its creatives, its logo and so on), with **no editing**. Editing comes after sign-in, with a free trial (for example 7 days). Not built yet.
- **Only imported templates are published.** The ~160 older templates from `main` are unpublished. They are not moved onto the new model.

### Templates come only from WinRAR/ZIP InDesign exports

- A **whole template** is made **only** by uploading an InDesign HTML export (.rar/.zip): `src/lib/indesignImport.ts`, `src/lib/indesignSave.ts`, `POST /api/templates/import`, `npm run import:indesign`. No blank "new template" and no picture-based import.
- Backgrounds and stickers may also be uploaded one by one into the library.
- One upload becomes **library parts**:
  - **רקע** (background): ONE clean picture, with nothing of the text, logo or decorations baked in. It carries a **text area**, taken from where the texts sat.
  - **נוסח** (wording): all the texts saved as **one text group**, with fonts, sizes and positions, parts marked (header / body / footer), and personal details (name, date, place) marked as fields. It is shown in the library on a blank page.
  - **מדבקות** (stickers): transparent PNGs. The admin chooses for each picture: sticker, part of the background, or drop. Slivers and lines are dropped automatically. An imported logo is a plain sticker.
- Every part is filed on tree nodes (required at upload, applied to all parts) and on a page **shape**. A node shows its own items and those filed above it. Customers swap only within the same shape. Only the admin can allow an item on another shape.
- Re-uploading the same export updates its parts and doesn't duplicate them.

### The customer editor

- **Background swap** on a finished template: the background replaces everything behind the wording, the wording moves into the new background's text area, and the text colour adjusts to the new background.
- **Wording swap:** the whole wording in one click, or one part only. Filled-in details stay, matched by field name.
- **Stickers:** add from the library (filed on the template's nodes), move, resize, remove.

### What the designer must send (the import can only separate what InDesign keeps separate)

- **The background art as its own placed picture**, with no text, logo or product baked into it. Whatever is inside the placed page picture stays in the background. Today's exports flatten the title, logo and product into one PNG (`Untitled-1.png`, `בת_עין_פז.png`).
- **All text live** (not outlined, not in Photoshop), with its fonts in the export's `font/` folder.
- **Each sticker, logo or ornament as a separate placed PNG** with transparency.
- **Higher-resolution pictures**, about 300 ppi for print. Today's are 794x1123 px for A4.

### Done so far (on `dev`, 2026-12-02)

- The import saves the background alone (`InDesignExport.background()`). Divider lines, short bars and quote marks go on one see-through decoration layer (`decorLayer()`, role `decor`, folder "עיטורי נוסח"), fixed above the background.
- Every part is filed on the chosen tree places, with `role` (background / sticker / decor) and `aspect` (page shape) on the asset. The background also keeps its `textArea` in its metadata. A category is required to import. Logos are plain stickers.
- The template's background is swappable by the customer (`swap_collection_id: 'tree'`). The picker (`backgroundsFor` / `backgroundGroupsFor`) offers only backgrounds of the same shape filed on the template's places.
- Tried with both exports on the dev copy: the swap keeps the texts, decoration and stickers.
- **Wording follows the background** (`src/lib/wordingFit.ts`): on a swap the texts and the decoration move from the card's `background.text_area` into the new background's `textArea`, scaled to fit, and each text takes its design colour, or dark or light, whichever reads on the new background's `tone`. The editor does it on the swap, and `applyEdits` redoes it on the server for a customer (it never trusts the client's positions). A plain picture without a text area moves nothing.
- **Each imported page's texts are saved as a wording** (`src/lib/data/wordings.ts`, collection `wordings`, `GET /api/wordings` for admins): the text elements and the decoration in place, the area they were set in, the page shape, filed on the import's places. A re-import refiles it instead of duplicating it.
- **Customers add stickers** (props filed on the card's places or above) from the editor's look tab; the server keeps only offered ones, with sticker locks.
- **Admin library page `/library`** (2026-12-03, on `dev`): tabs רקעים / נוסחים / מדבקות / לא ממוינות, filtered by tree place and page shape. Wordings are drawn on a blank page with their text area marked. Backgrounds and stickers are uploaded one by one, filed on the tree at upload (required). "לא ממוינות" sorts the old folders' pictures into background or sticker. The old folder page stays at `/categories`.
- **Customer wording panel** (2026-12-03, editor tab "נוסח"): the wordings filed on the card's places or above, same shape, each drawn cropped to its text area. "כל הנוסח" swaps all texts and the decoration; "רק הכותרת / הגוף / הסיום" swaps one part. The server makes and saves the new card (`POST /api/projects/[id]/wording`, `src/lib/wordingSwap.ts`), fitted into the card's text area and recoloured for its background; fields with the same name keep what the customer typed. Undo starts again after a swap. Imports don't mark parts yet, so `partsOf` guesses them (header: from the top through the title lines; footer: the closing signature lines).
- **Text colours per background** (decided 2026-12-03): every background keeps a colour for each wording part (`textColors`: header / body / footer), edited on its card in the library page and shown as sample words on the background. When a card moves onto a background (a background swap or a wording swap), each text takes its part's colour; a part left empty takes the nearest one's. A background with no colours falls back to dark or white by its tone. The customer can still change colours afterwards. An import gives the background its own page's colours.
- **Text areas per background** (2026-12-03): a background keeps a list of text areas (`textAreas`, shares of the picture, so they fit any page of its shape), drawn in the library page ("סימון אזורי טקסט": drag to draw, move, resize from the corner, × to remove; shown frosted on the card). An import makes one area per group of texts that sit together (within about a line and a half); a group set apart, like a title far above or a label in a corner, gets its own. On a swap the card's areas pair with the new background's top to bottom; with fewer target areas the largest groups move and small leftover ones stay put. The card keeps where its wording landed (`text_area` round it all, `text_areas` when several). `npm run backfill:backgrounds -- [--dry]` gives backgrounds imported before their areas and colours (never overwrites what is set).
- **Shaded panels are part of the wording**: a flat-colour box under texts in an export (InDesign writes it as a picture, e.g. בת עין's 17% brown box) is imported as a shape with `wording: true`, not a sticker. It moves and scales with the texts, goes with a whole-wording swap, and is saved in the נוסח.
- **No sign-in for customers** (decided 2026-12-03): opening a published card makes a guest account behind an ordinary session (`POST /api/auth/guest`, ported from `legacy/business-ads`). Admin pages still need an admin sign-in.
- **Templates from the library** (2026-12-13, step 3): "תבנית חדשה" (library page, and the templates page's button for the שמחה door) and "תבנית מהרקע הזה" on a background open a dialog: pick a background, a wording of the same shape and stickers, see it live, name it and file it on the tree. `POST /api/templates/compose` (`src/lib/composeTemplate.ts`) sets the wording in the background's text areas and colours, stickers along the bottom, and saves a draft that opens in the editor. The blank-template sheet stays only for the business door (parked).
- **Long texts wrap** (2026-12-13): a shrink-to-fit text that would drop below 70% on one line wraps onto two or three lines in the height the design gave it (`fittedSize` in `src/lib/nodeStyle.ts`).
- **Shape matching, steps 1 to 3** (2026-12-13; mockup on the redesign canvas, row "מבנה נוסח ורקע"): a background's text area may carry a part (`Frac.part`: header / body / footer; none = all of the wording), set in the area editor and by the import (an area holding one part only gets it, `labelAreas`). A wording's shape is computed from its texts (`shapeOf` in `src/lib/wordingShape.ts`: each part's width against the widest and share of the height, estimated without fonts) and shown on the library's wordings tab, with a filter by structure. `fitScore` is the size a wording comes out at on a card's background against its designed size; the new-template dialog sorts by it with a percentage, and the customer's wording tab sorts by it and hides those under 60%.
- **Dynamic wording, step 4** (2026-12-13): on a background with any area labelled by part, each part goes into its own area (`fitByParts` in `src/lib/wordingFit.ts`; a part with no area of its own goes into the area for all, else the nearest part's), centred in it. Each part takes the largest scale that fits its area, but at most 1.3 times the scale of the part shrunk the most (`SPREAD`), so the title stays larger than the body. The body, instead of shrinking to a narrow area's width, breaks onto more lines of even length (only ever at or below its size). The breaks are marked `soft_breaks` and come out again on a wider area. Texts are measured without fonts (0.5em a letter), so the editor and the server lay out the same card. Sizes never go below 4pt. Each text is marked with its part; the card keeps one `text_area` round it all. `fitScore` uses the same layout (`partScale`: the part shrunk the most). Background swaps, wording swaps (whole or one part) and new templates all go through it.
- **Next:** mark parts at import (or let the admin set them in the library), then the customer site's three sections.

### Build order

0. **Cleanup** (on `dev` first): unpublish the old templates; hide `/album`, `/reel`, `/carousel`, `/wall`, `/wall/business`, `/business/calendar`, `/home-wall` and the campaign tool; remove the "תבנית חדשה" blank-template button and the old topics; fix the freezes (below); customers work as guests without signing up (decided 2026-12-03, replaces the earlier "sign-in is required").
1. **Import rework:** clean background + text area, the texts saved as one נוסח, a pick for each picture, category and shape required, no duplicates.
2. **Library model + admin library page:** three tabs (רקעים, נוסחים, מדבקות), filed on the tree and on a shape. The current 16 picture folders are folded into these.
3. **Template = background + נוסח + stickers**, with the נוסח sitting in the background's text area.
4. **Customer editor:** background / נוסח / sticker panels, with text colour matched to the background. Port `Locks.extra` from `editor-port-firebase`.
5. **Customer site:** the three sections from the tree, imported templates only.
6. **Business showcase + sign-in trial** (later).

### Known problems (2026-12-02)

- **Resolution:** the HTML export's pictures come out at screen size (794x1123 px for A4; print needs about 2480x3508). Zvi is asking the designer for higher-resolution exports. Don't build around the low-res pictures.
- **Freezes:** the admin's "לא משויכות לעץ" group (templates page, `#unfiled`) and `/home-wall` freeze the browser.
- **Duplicates:** בת עין pages 1 and 2 were imported twice on the live data. Pages 1 and 2 also have no thumbnail.

## Working rules

- Run `npm run typecheck`, `npm run test:canvas` and `npm run test:data` before you push.
- **Try changes on dev first, not on the live data.** `npm run copy:dev` (on branch `dev`) copies the live `v2_` data into `data/store.json` and the files into `data/files/`, reading only. Then run with `DATA_DRIVER=local FILES_DRIVER=local AUTH_DISABLED=true`. Data changes such as publishing are made on the copy, checked, and only then repeated on the live data, after agreeing it with Zvi.
- Scripts that write to Firestore (`migrate:v2`, `seed:tree`, `import:indesign`) write to the shared `v2_` data that the deployed site uses. Run with `--dry` first where the script supports it, and tell the other developer.
- Don't commit `tsconfig.tsbuildinfo` changes, `.rar` archives, WhatsApp images, `functions/lib`, `functions/node_modules` or `infra/` leftovers.
