@AGENTS.md

# Project plan and current state (read before changing anything)

Last updated 2026-12-02. If something you find in the repo contradicts this section, this section wins. Ask Zvi (zvimoe) or Vitol (itvikl) before you go against it.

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
| `editor-port` | **Retired.** Last commit 2f4bdaa (2026-11-19) is already inside `staging`. Its code is still on Postgres/Prisma and **does not match the `v2_` data any more**: running it against Firestore breaks the data. Don't build on it. Move unpushed work from it onto `staging` and port data access to `src/lib/data/`. |
| `feature/business-ads`, `new-design`, `new-design-hebrew`, `design/festive-table`, `feature/editor-ai-agent` | Reference only. Port pieces onto `staging`. Don't merge them whole. |

Backup of the old `editor-port`-format `v2_` data (2026-11-23): on Zvi's PC under `cardsimcha-backups/v2-2026-11-23/`.

## What we are building now: templates from library parts

Templates are imported from **InDesign HTML5 exports** (`src/lib/indesignImport.ts`, `npm run import:indesign`). They are not read from a picture. Each template is a combination of parts from a library:

- **רקעים** (backgrounds), **נוסחים** (wordings / text formations), **מדבקות** (stickers). There is no "logo" kind: an imported logo is a sticker. A business's own logo is private and will live in the business area later.
- Each part is filed on one or more nodes of the occasion tree (`seed:tree`). A part shows on its node and on every node under it. Picking a category is mandatory when uploading an export, and it applies to every part that upload creates.
- A part belongs to one page **shape** (proportions). Customers swap parts only within the same shape (a larger size of the same shape is fine). Only the admin can allow an item on another shape.
- Each background has a **text area**, taken from where the texts sat in the export. A swapped-in wording goes there. An import saves one clean background. For each picture or line it finds, the admin picks: sticker, part of the background, part of the wording, or don't keep.
- Wordings are built from parts (header, body, footer). A customer can swap one part, or swap the whole wording in one click. Filled-in details stay, matched by field name.
- The ~160 older templates from `main` are **not** moved onto this model. The new site uses only imported templates.

Build order: library model (kinds + categories + shape) → import splits into parts → admin library page (one tab per kind) → customer swap panels (text colour set automatically by role) → wording swap.

## Working rules

- Run `npm run typecheck`, `npm run test:canvas` and `npm run test:data` before you push.
- To develop without credentials, put `DATA_DRIVER=local`, `FILES_DRIVER=local` and `AUTH_DISABLED=true` in `.env.local`.
- Scripts that write to Firestore (`migrate:v2`, `seed:tree`, `import:indesign`) write to the shared `v2_` data that the deployed site uses. Run with `--dry` first where the script supports it, and tell the other developer.
- Don't commit `tsconfig.tsbuildinfo` changes, `.rar` archives, WhatsApp images, `functions/lib`, `functions/node_modules` or `infra/` leftovers.
