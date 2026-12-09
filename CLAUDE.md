@AGENTS.md

# THIS BRANCH IS RETIRED (2026-12-02)

Don't build on `editor-port`. Work on **`staging`** (`git fetch && git checkout staging`) and read its CLAUDE.md first.

- On 2026-11-23 the team decided to stay on **Firebase** (Firestore + Cloud Storage). Postgres, Prisma, S3 and the AWS CDK (`infra/`) are gone on `staging`.
- This branch's code still uses Postgres/Prisma and **does not match the live `v2_` Firestore data**. Don't run its scripts or app against Firebase.
- Everything pushed here (up to 2f4bdaa) is already in `staging`. Move unpushed work onto `staging` and port data access to `src/lib/data/` (store.ts and the repositories).

