# Production deploy

Live UI: [versions.persidian.com](https://versions.persidian.com) (Netlify)  
Live API: [api.versions.persidian.com](https://api.versions.persidian.com) (`nuncio-vultr`)

**Only path:** `git push origin master` → (CI builds image) → `./scripts/deploy-remote.sh`

Never `scp` / `rsync` source onto the server. Secrets stay in gitignored
`.env` files. The VPS **pulls** `ghcr.io/thisyearnofear/versions:<sha>` — it does
not run `next build` (see [architecture-split.md](./architecture-split.md)).

## Laptop

```bash
git push origin master
# Wait for Actions “Docker image” (or let deploy.sh retry up to 15m)
./scripts/deploy-remote.sh
```

Override host/dir: `./scripts/deploy-remote.sh my-host` or
`VERSIONS_REMOTE_DIR=/path ./scripts/deploy-remote.sh`.

## Server

```bash
cd /home/linuxuser/versions && ./scripts/deploy.sh
```

`deploy.sh` requires a clean tree and `.env`, pulls `--ff-only`, **pulls the
CI image** for that commit, recreates the container, then gates on
`/api/health/live` and `/api/health/ready`. It prunes dangling images after a
healthy deploy. It deliberately does **not** modify the database schema.

Emergencies:

- `DEPLOY_ALLOW_DIRTY=1` — dirty server tree
- `DEPLOY_BUILD_ON_BOX=1` — build on the VPS (disk spike; avoid)
- Prefer `git reset --hard origin/master` instead of long-lived dirty trees

Hosting direction: [architecture-split.md](./architecture-split.md).

## Netlify UI deploys

The Netlify site is normally deployed manually after the API is healthy. Build
first, then deploy the **plugin-generated static root**, not raw `.next`:

```bash
netlify build --context production
netlify deploy --draft --no-build --dir .netlify/static --message "<deploy note>"
```

Deploying `--dir .next` (or accepting the configured `.next` publish directory)
can create HTML routes that return 200 while `/_next/static/*` assets return
404, leaving production unstyled. The correct static root is `.netlify/static`;
the already-generated Next server-handler function is still picked up from
`.netlify/functions` and its manifest. Always verify the draft by extracting a
referenced CSS and JS chunk from the draft HTML and requiring both to return
200 before promoting.

Direct production deploy creation may be forbidden on the current free team.
The supported path is to create a draft deploy, verify its HTML plus referenced
CSS/JS assets, then promote that draft through the API:

```bash
netlify api restoreSiteDeploy --data '{"site_id":"<site-id>","deploy_id":"<draft-id>"}'
```

If a bad publish reaches production, restore the previous known-good deploy
through the same endpoint before continuing diagnosis. Do not work around the
Free-plan “Powered by Netlify” badge with CSS or script injection; Netlify
controls it at the edge and unlocking the setting is a plan/account decision.

### Disk / uploads (box)

Object storage is **Grove** (Lens) — no Pinata JWT. Set `GROVE_CHAIN_ID=232`
(Lens mainnet) and `LOCAL_UPLOADS=0`, recreate the API container so new audio
never writes under `data/uploads`. Confirm with
`curl -sf https://api.versions.persidian.com/api/health/ready` →
`providers.uploads.localAllowed: false` and
`providers.ipfs.configured: true` (means Grove live, not mock).

Optional: set `SWEEP_ON_SSE=0` and rely on the daily
`POST /api/cron/sweep` job.

#### Residual `data/uploads` → Grove

After the Netlify/Grove cutover the box still held ~68 MB / ~22 local files
(seed + ccMixter leftovers). **New** uploads already go to Grove;
**legacy** paths need a one-shot rewrite of `submissions.audio_path` /
`listings.audio_path` from `data/uploads/…` → `lens://…`.

```bash
# From a machine with DATABASE_URL + network to Grove (dry-run first):
npx tsx scripts/migrate-uploads-to-grove.ts
npx tsx scripts/migrate-uploads-to-grove.ts --apply --delete-local
```

**Blocked until Neon is healthy again** (compute/storage quota exceeded
~2026-09-24; expect recovery in about a week). Do not run `--apply` while
the pooler returns quota errors. When Neon answers, dry-run → apply →
confirm `du -sh data/uploads` shrinks, then prune empty leftovers.

### Neon (production DB)

Live DB is Neon (pooled `DATABASE_URL` on the box).

**Resolved 2026-10-04.** The project hit a **quota limit** on **2026-09-24**
("exceeded the quota — upgrade your plan"). The outage ran **~10 days**, from
2026-09-24 until 2026-10-04. Diagnosis, in order:

1. **Immediate cause — quota.** While over quota, Neon served connections with
   an **empty `search_path`** (`show search_path` → `''`,
   `current_schema()` → `null`). Drizzle emits unqualified table names, so every
   query failed `42P01 relation does not exist` and every DB-backed route
   returned an empty catalog while still answering `200 {"degraded":true}`.
2. **Fixed by** `ALTER DATABASE neondb SET search_path TO public` once Neon
   accepted connections again — the setting had been dropped along with the
   role's defaults. Verified persisted in `pg_db_role_setting`; all 32 listings
   and both usage rows were intact and are serving again.

**What we could not date precisely.** Container logs were reset by the 2026-10-04
redeploy and `/api/v1/*` was rarely called, so there is no per-request log.
Bounding evidence: `versions-sweep.log` holds 1096 consecutive `500`s against
`POST /api/cron/sweep` (its last success is the line immediately before them),
and the daily `0 4 * * *` cron explains the file's span. Everything in the
database predates the outage (`listings` 2026-09-14, `usage_events` 2026-09-17),
so **no data was lost** — but any visitor between 2026-09-24 and 2026-10-04 saw
an empty `/discover`. `telemetry_events` holds only 38 client-side `page_view`
rows and no server-side read events, so it cannot say who consumed the empty
catalog. If that matters, add a server-side read event to the degraded path.

**Lesson — the blind spot was ours, not Neon's.** `/api/health/ready` reported
`ready` and `POST /api/cron/sweep` was already 500-ing for days; nothing alerted.
The per-minute monitor cron was healthy because it probes `/api/health/live`,
which returns a hardcoded `200` and **touches no DB** (deliberately — see the
CU-hr rule below). Three gaps, all now addressed or worth addressing:

- `/api/health/ready` now does a real DB round-trip and reports
  `providers.database.{reachable,searchPath,usable}`, `503` when unusable.
- `POST /api/cron/sweep` failing daily is an alarm condition; it is not
  monitored. Worth alerting on.
- The monitor only writes to its log on a **state change**, so a long silent
  outage looks identical to a healthy one. Consider logging heartbeats.

Do not point production at a second Neon project without a restore drill
([Database schema](#database-schema-production) backup steps).

## Database schema (production)

Production predates Drizzle's `__drizzle_migrations` ledger. It also contained
a historically partial application of release migration `0003`; the missing
catalog-provenance and settlement-lease changes were completed and verified on
2026-08-12. **Do not run `npm run db:migrate` against production.** Without a
verified ledger baseline, it would replay the full historical chain and can
fail on existing columns or leave another partial schema change.

Run these commands on `nuncio-vultr` from `/home/linuxuser/versions` in a
maintenance window. They never print `DATABASE_URL`; when it is not exported,
the helper reads it only in-process from the running `versions` container.

```bash
# 1. Read-only: confirms database connectivity and whether a Drizzle ledger exists.
npm run db:prod:status

# 2. Creates and validates a timestamped custom-format dump in
#    /home/linuxuser/backups/versions using a pg_dump client matching the server.
npm run db:prod:backup

# 3. Shows every SQL statement and requires an interactive confirmation.
#    Review the diff; never pass --force in production.
VERSIONS_DB_APPLY=1 npm run db:prod:push

# 4. Verify schema state and runtime readiness after the confirmed change.
npm run db:prod:status
curl -sf http://127.0.0.1:3000/api/health/ready
curl -sf https://versions.persidian.com/api/health/ready
```### Marketplace pivot — completed aggressively (`b925a3b5` → 2026-09-14)

Fresh start, solo developer, hard pivot — we were aggressive so the
foundation is clean. No drift, no deferred DDL, no vestigial legal surface.

- **2026-09-14 13:18 UTC — relabel.** Pre-cleanup backup
  `versions-before-schema-20260914T131841Z.dump` (146947 bytes). Then
  `published_versions`/`match_feedback` rows with `catalog_source =
  'authorized'` → `'live'` (`UPDATE 2`, verified `0` remaining — `demo|live`
  only). One-time `retire-authorized-provenance.{preview,apply}.sql` scripts
  were deleted after use — they were a one-shot migration, not product code.
- **2026-09-14 — additive tables.** 6 pivot tables created idempotently via
  `CREATE TABLE IF NOT EXISTS` (no `drizzle-kit push`): `listings` +
  `listing_embeddings`, `channels` + `channel_embeddings`, `slots` +
  `slot_legs`, `usage_events` — all `0` rows, indexes + CHECKs live.
  Probed: `GET /api/v1/listings → []`, `GET /api/v1/usage → summary 0`,
  `GET /api/health/ready → ready`.
- **2026-09-14 17:03 UTC — aggressive destructive cleanup (this commit).**
  Pre-drop backup `versions-before-schema-20260914T170314Z.dump` (169400
  bytes). Then one guarded `psql -v ON_ERROR_STOP=1` transaction:

  ```sql
  ALTER TABLE "submissions" DROP CONSTRAINT IF EXISTS "submissions_program_id_fkey";
  ALTER TABLE "submissions" DROP COLUMN IF EXISTS "program_id";
  ALTER TABLE "submissions" DROP COLUMN IF EXISTS "authorization_status";
  ALTER TABLE "submissions" DROP COLUMN IF EXISTS "authorized_at";
  ALTER TABLE "submissions" DROP COLUMN IF EXISTS "lineage";
  DROP TABLE IF EXISTS "version_programs";
  ALTER TABLE "published_versions" DROP CONSTRAINT IF EXISTS "published_versions_catalog_source_check";
  ALTER TABLE "published_versions" ADD CONSTRAINT "published_versions_catalog_source_check"
    CHECK ("catalog_source" IN ('demo','live'));
  ALTER TABLE "match_feedback" DROP CONSTRAINT IF EXISTS "match_feedback_catalog_source_check";
  ALTER TABLE "match_feedback" ADD CONSTRAINT "match_feedback_catalog_source_check"
    CHECK ("catalog_source" IN ('demo','live'));
  ```

  Verified: `to_regclass('public.version_programs') IS NULL = t`, 0 legacy
  columns on `submissions`, `submissions` retains only the
  `artist_wallet → users` FK, both CHECKs narrowed to `demo|live`, `counts:
  submissions=23 published_versions=21 listings/channels/slots/usage=0/0/0/0`,
  `GET /health/ready → ready` (Arc live, `channelProbe.canVerifyChannels:false`
  until `YOUTUBE_API_KEY`), `GET /listings` + `/usage` 200.

  **Ramifications — now clean (no deferred debt):**

  - ✅ Prod matches `src/lib/schema.ts` byte-for-byte — `drizzle-kit push --strict --verbose`
    is now a no-op (TTTY-interactive `push` is no longer blocked; it just reports
    `No changes detected`). No future `push` will re-propose the drop.
  - ✅ Pivot legally complete — no `version_programs` table, no per-program
    consent columns, no `authorized` in any CHECK. A diligence review sees one
    blanket agreement (`marketplace-1.0.0`), not bespoke consent surface.
  - ❌ Irreversible without restore — the single pilot row (`pilot-demo-0001 | Elena
    Voss | Midnight Chromatics`) + lineage on 2 submissions are gone. Recovery is
    `npm run db:prod:restore-drill -- /home/linuxuser/backups/versions/versions-before-schema-20260914T170314Z.dump`.
  - ⚠️ `ACCESS EXCLUSIVE` was sub-ms (1 row + 4 nullable cols) — no concurrent
    write was blocked in practice; still run such DDL in a quiet window.
  - 🧹 `scripts/sql-seed.js` (which `INSERT INTO version_programs …`) was deleted
    alongside the retire scripts — its failure post-drop is intentional. Any ad-hoc
    SQL still referencing those objects will now error, which is the desired guardrail.

  If you ever need to re-seed demo data, seed through the marketplace primitives
  (`POST /api/v1/listings`, `POST /api/v1/channels`) instead of legacy SQL.

### Demo re-seed + view_count schema catch-up (2026-09-17 · `379bbd52`/`f22de444`)

The beachhead channels/slots/usage had been wiped post-09-14 (listings
survived; likely cleared for the real-YouTube re-seed in `d895d03f` but the
re-run never landed — the seed's paid-proof block was gated on newly-created
listings, so it silently skipped). Fixed and re-seeded:

- **`channels.view_count` → `text` applied on prod.** `a4b432c6` changed the
  schema but prod still had `integer`; live verification died inserting Lofi
  Girl's 2.68B views (int32 overflow). ALTER on the empty table, instant.
  `drizzle-kit push` is NOT byte-clean of prod — this column was the drift;
  it is now aligned.
- **Duplicate purge:** the seed's `create` has no upsert — the re-run had
  duplicated all 32 listings (64 total). Deleted the 32 re-run rows + their
  embeddings (`created_at >= 2026-09-17`), snapshot at
  `~/backups/listings-precleanup-20260917.json`. Seed now dedupes on
  `(supplier_wallet, title)` before create.
- **Demo-scale pricing:** original 7 flat-fee listings repriced $12–40 →
  $1–3.5 via `jsonb_set` (matches the $1 license-fee convention; a full
  settle now costs the treasury ~$0.65).
- **Seed wired to real Arc:** `createArcAdapter` now gets env config, and
  `WALLETS.buyer`/`channelOwner` default to `PLATFORM_WALLET` — the inbound
  charge is a real platform→platform tx, so `payment_mock: false` end to end.

**Re-seed verification (run locally against prod `DATABASE_URL`):**
5 channels verified `platform_api` (Lofi Girl 15.8M subs / 2.68B views,
Chillhop 3.3M, NewRetroWave 1.4M, College Music 1.18M, MAJ 1.13M); slot
`b2d15fe8` flat $1 on "Analog Drift" → payment + 3 legs all `status: 0x1`
on Arc (txs in docs/demo-runbook.md); 2 usage_events (1 sponsored + 1
organic). Probes: `/api/v1/usage` summary live, `/t/:code` 302 → listing,
`/api/v1/marketplace/search` `mode: semantic`, `/api/health/ready` all
live. Treasury ~23.9 USDC after faucet drip.

### Beachhead wedge — channel-ethos ranking + living supply (`79f71ec` → `db2b1ac` · 2026-09-14)

One coherent slice (`lo-fi night drive / study / focus`) so browse feels tight
before the catalog scatters — 32 listings across both kinds now back the
personalized feed.

- **`79f71ec` beachhead:** `src/lib/catalog-embed-text.ts` (`buildListingEmbedText` /
  `buildChannelEmbedText`), `src/services/embeddings.ts` (`embedListing`,
  `embedChannel`, `embedAllMarketplace`), `src/services/marketplace.ts`
  (`GET /api/v1/marketplace/search` — semantic 70/30 tag hybrid, graceful
  fallback to `tag → recent`), fire-and-forget embeddings on
  `listings.create` / `channels.register|verify`,
  `GET /api/v1/embeddings/backfill?scope=marketplace|all`,
  `scripts/seed-marketplace.ts` (service-layer, idempotent — works against
  PGlite + Neon; 18 music + 14 placement + 4 channels + mock-verified paid
  slot + usage proof).
- **`db2b1ac` arc-adapter fix:** `src/adapters/arc.ts` `createArcAdapter({} = {})`
  — `createArcAdapter()` (no-arg, mock mode) threw
  `Cannot destructure property 'rpcUrl' of 'undefined'` and broke `seed:marketplace`
  on prod without `ARC_RPC_URL`. Now both `createArcAdapter()` and
  `createArcAdapter({})` are safe; aligns with `createChannelProbeAdapter()`.

**Prod deploy + seed verification (2026-09-14 17:45 UTC, `db2b1ac`):**

```bash
git push origin master              # 79f71ec → db2b1ac
./scripts/deploy-remote.sh          # build 95.4s, Ready ✓ (venice + openrouter, channelProbe mock:true)
DATABASE_URL="$(docker inspect …)" npm run seed:marketplace
```

- Seed: `32 listings` (18 music + 14 placement), `32 listing_embeddings`,
  `4 channels` (`pending`/`mock` — `YOUTUBE_API_KEY` unset) +
  `4 channel_embeddings`, `1 slot` (`flat`, budget 50) + `3 slot_legs`,
  `2 usage_events` (1 sponsored + 1 organic). Idempotent — second run skips 0.
- Probes (via Traefik `https://versions.persidian.com`):
  `GET /api/health/ready → ready` (Arc live `0x4cef52`, `llm venice-uncensored`,
  `embedding openrouter`, `channelProbe mock:true/canVerifyChannels:false`),
  `GET /api/v1/listings?limit=3 → 200`,
  `GET /api/v1/marketplace/search?q=night+drive&limit=5 → 200 mode:semantic` +
  `GET /api/v1/marketplace/search?q=lo-fi%20study → 200 mode:semantic`,
  `GET /api/v1/usage → { total_events:2, organic:1, sponsored:1, by_reporter:{channel:2}}`.
- Not yet: a `verified` external channel (`can_buy_slots:true` needs
  `YOUTUBE_API_KEY`) — channel-reported `usage_events` remain the only delivery
  proof until `platform_api` ingestion ships.

Rerun anytime: `DATABASE_URL="$(docker inspect …)" npm run seed:marketplace`
(or `npm run seed:all` for legacy + marketplace). Widen next with a second
ethos (e.g. thriller tension / morning routine) rather than scattering tags.

### Founding-pilot intake schema — applied 2026-12-28

The additive `pilot_applications` table was applied in production before the
application deploy so `/pilot` submissions never depend on a missing relation.
This table is CRM-only: it records consented supplier/channel/developer
interest and never creates listings, channels, usage events, or payments.

- Pre-change backup: `/home/linuxuser/backups/versions/versions-before-schema-20261228T060437Z.dump` (334954 bytes).
- Applied SQL: `drizzle/20261228060000_pilot_applications/migration.sql` only,
  piped through the production `psql` path in one transaction. `drizzle-kit push`
  was not used because the production database has no migration ledger and prior
  pushes exposed unrelated pre-existing drift.
- Post-change verification: `to_regclass('public.pilot_applications')` present,
  all three expected indexes present, and both role/status CHECK constraints
  present.
- Operational rule: deploys that introduce a schema-dependent public route must
  apply the reviewed additive schema first, then deploy the application image.

### Applied schema changes — `0008_nasty_calypso.sql` and `0009_furry_colonel_america.sql`

These additive changes were applied in production on 2026-08-17 after the
pre-change backup `versions-before-schema-20260817T002054Z.dump` was verified:

```sql
ALTER TABLE "agent_reviews" ADD COLUMN "detail" jsonb;      -- AgentDetail block
ALTER TABLE "agent_reviews" ADD COLUMN "fit_score" integer; -- 1-10 sync-fit per agent

CREATE TABLE "outbox_events" (
  "id" text PRIMARY KEY NOT NULL,
  "topic" text NOT NULL,
  "payload" jsonb NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "processed_at" timestamp
);
CREATE INDEX "idx_outbox_unprocessed" ON "outbox_events" USING btree ("processed_at","created_at");
```

The `agent_reviews` columns are nullable, so existing rows were unaffected and
no backfill was required. `outbox_events` is the replayable copy of the
canonical settlement/tip/play receipt stream; cron and SSE reconnect drains
replay receipts produced while a client was offline, with consumer deduplication.

During the same reconciliation, production's existing `ar_playlist_tracks` data
was checked (7 rows, no duplicate `(playlist_id, version_id)` pairs) and the
code-defined constraint was added without truncating data:

```sql
ALTER TABLE "ar_playlist_tracks"
  ADD CONSTRAINT "uq_playlist_track" UNIQUE ("playlist_id", "version_id");
```

Post-change verification passed: `npm run db:prod:status`, the local and public
`/api/health/ready` checks, both `agent_reviews` columns, the `outbox_events`
table, and its index. The Drizzle migration ledger remains intentionally absent;
do not run `npm run db:migrate` against production. A post-change recovery drill
is still required against a new post-change backup (see below).

`db:prod:push` always passes `--strict --verbose`; it refuses to run until
`VERSIONS_DB_APPLY=1` is explicitly set. A server/client PostgreSQL-major
mismatch makes `pg_dump` unusable, so the backup helper uses the official
`postgres:<server-major>` client image and verifies the dump with `pg_restore`.

## Recovery drill

Archive readability is not a recovery test. After every schema change and at
least monthly, restore the newest post-change archive into an isolated,
disposable PostgreSQL + pgvector container:

```bash
# Use the exact archive printed by db:prod:backup.
npm run db:prod:restore-drill -- /home/linuxuser/backups/versions/<backup>.dump
```

The drill never gives the temporary database network access or connects it to
the application network. It restores with `--exit-on-error`, verifies
`pgvector`, compares the restored public schema and constraints plus key
license/catalog row counts against the live source, then removes the temporary
container.

**Two bugs fixed 2026-10-04** (both pre-existing; the drill had been failing on
a healthy database):

1. **Readiness raced the TCP listener.** The loop probed `pg_isready` over the
   unix socket, which succeeds ~1s before Postgres listens on TCP — so
   `pg_restore` (connecting to `127.0.0.1` from a sibling container) failed with
   "connection refused". Now probes `-h 127.0.0.1`.
2. **`set -u` leaked the container.** `cleanup()` read `$container_id` without a
   default, so any earlier failure aborted *inside the `EXIT` trap* and the
   temporary database was left running. Now `${container_id:-}`. If you see
   `versions-restore-drill-*` containers on the host, an older run leaked one;
   `docker rm -f` them.

The first successful post-schema drill ran on 2026-08-12 against
`versions-before-schema-20260812T172055Z.dump` (91,548 bytes), restoring the
expected 8 release columns, 2 provenance constraints, and the then-current
3/7/2 license/published-version/feedback row counts. The earlier
pre-release archive also restored, but is not a current-schema recovery point.

Do not fabricate rows in `__drizzle_migrations`. Establishing a ledger baseline
requires a separately reviewed, hash-verified migration plan. Until then, keep
using the guarded status → backup → strict push workflow above.

**Drizzle-orm 1.0.0-rc.4 + drizzle-kit 1.0.0-rc.4 (2026-08-17).**
Both packages are pinned to the same RC tag — the rc needs the
matching drizzle-orm (the `1.0` series is a coordinated dual release).
`push --explain` against the live DB reports `No changes detected`
for our schema, so the upgrade is **net-zero** for prod: no
DDL is proposed, no migration-table upgrade is needed, and the
`0.31.10` introspection bugs (unique-constraint column order,
FK-identifier truncation) are gone. The previous column-order
workarounds in `schema.ts` were reverted; the constraint column
order in the file now matches what Postgres stores.

The rc.4 `drizzle()` API dropped the `schema` init arg:
```ts
// before: drizzle(pool, { schema })
// after:  drizzle({ client: pool })
```
Both `src/lib/db.ts` (node-postgres) and `tests/helpers/db.ts`
(PGlite) follow this. Per-query `.from(table)` keeps working
unchanged — the schema namespace was only needed at init for
RQB v1 (`db.query.*`), which we do not use.

**Migration table upgrade is intentionally deferred.** Our prod
`drizzle.__drizzle_migrations` still has the v0 columns
(`id, hash, created_at`); the v1 upgrade adds `name, applied_at`
and backfills existing rows. We only use `push`, which works
against either format, so the upgrade can wait. When we adopt
`generate` / `migrate` later, run `drizzle-kit up` on a non-prod
DB to validate the upgrade before applying it on prod.

### Post-deploy verification — 2026-08-17 @ `14dde36e`

The dual pre-release upgrade shipped to prod at `14dde36e`
(`revert(schema): restore unique-constraint column order after rc.4
upgrade`). Prod verification, run against
`https://versions.persidian.com`:

| Probe | Result |
|-------|--------|
| `GET /api/health/ready` | 200 `ready`; live (non-mock): `arc` (chain `0x4cef52`, signer configured, platform balance 18 060 200 micro-USDC), `llm` (openrouter / `gpt-oss-20b:free`), `embedding` (openrouter), `gateway`, `erc8183` (`0x0747…4583`). Mock/unset: `erc8004` (registry address set, adapter mock), `ipfs` (not configured), `ccmixter` (not configured) |
| `POST /api/cron/sweep` (with `x-cron-secret`) | 200; retention report clean, outbox 0 unprocessed |
| `POST /api/cron/sweep` (without secret) | 401 — auth guard live |
| `GET /api/v1/discover/brief?brief=warm piano vibraphone instrumental` | 200; 17 results (incl. Speck — "Lost Roamin'") — real-mode brief-search path (pg Pool + drizzle rc.4 + semantic ranking) exercised end-to-end |
| `GET /`, `/discover`, `/api/v1/feed`, `/api/v1/vitals` | all 200 |

Final state:

| Item | State |
|------|-------|
| drizzle-orm / drizzle-kit | `1.0.0-rc.4`, pinned exact (coordinated dual release) |
| Migration format | v3 folders (`drizzle/<ts>_<name>/{migration.sql,snapshot.json}`) |
| `push --explain` against prod | "No changes detected" ✅ |
| Schema workarounds | Reverted — column orders in `schema.ts` match prod exactly |
| FK-rename churn | None — the 0.31.10 identifier-truncation bug is gone in rc.4 |
| Unique-constraint phantom | None — rc.4 preserves declared column order |
| Prod schema | Untouched (pure code change, no DDL applied) |

The `0.31.10` column-order and FK-truncation bugs that drove the
prior workaround commits (`305a761`, `f4011ad`) are fixed in
`1.0.0-rc.4`. The pre-change backup
`versions-before-schema-20260817T002054Z.dump` remains the safe
restore point if anything ever drifts.

**Open items (carried forward, not regressions):**

- `SENTRY_DSN` — paste it when error reporting should go live; empty stays inert.
- Migration table v0→v1 upgrade — intentionally deferred; we only use `push`, which works against either format. Run `drizzle-kit up` on a non-prod DB when we adopt `generate` / `migrate`.
- `ar_playlist_tracks` drift — resolved in the earlier session (constraint enforced, rows distinct).

**Demo note (Arc Demos & Meetup, 2026-08).** The money path works
end-to-end on prod and the catalog now holds real licensable tracks:
two ElevenLabs-generated instrumentals (*Warm Keys at Dusk*,
*Redline Pursuit*) were ingested live via `npm run ingest:tracks`
(reviews by Venice, published `live`, embeddings backfilled), and a
full license → ERC-8183 job → USDC settlement cycle was verified
on-chain. The guided-demo ccMixter takes (`catalogSource: "demo"`)
still return `license_availability.status: "demo_preview"` and cannot
create a binding license. Licensing requires a signed-in wallet
session — guests can search and record verdicts, nothing more.
Test artifacts (smoke-test and settle-test submissions) were purged
from the DB and uploads dir after verification.

## Operational constraints

### Incident — 2026-10-04 — empty `search_path` blanked the whole catalog

**Onset was 2026-09-24, not 2026-10-04** — see
[Neon (production DB)](#neon-production-db) above for the full timeline. This
section records the mechanism and the fix; that one records the dating.

**Symptom.** Every DB-backed route silently returned an empty catalog while
still answering `200`:

```
GET /api/v1/listings          → 200 {"listings":[],"degraded":true}
GET /api/v1/marketplace/search → 200 {"total":0,"rows":[],"degraded":true}
GET /api/v1/usage             → 500
```

`/api/health/ready` reported **`ready`** throughout, which is why it went
unnoticed for ~10 days — even though `POST /api/cron/sweep` was already
500-ing nightly. The 32 listings were intact in the database — just
unreachable.

**Cause.** The Neon owner role was being served an **empty `search_path`**
(`show search_path` → `''`, `current_schema()` → `null`, confirmed both from a
workstation and from inside the running container) — a consequence of the
2026-09-24 quota event, not of anything in the repo. Drizzle emits unqualified
table names, so every query failed with `42P01 relation "x" does not exist`.

**Fix.** `ALTER DATABASE neondb SET search_path TO public;` — applied
server-side, so it covers every session with no per-connection cost. Verified
persisted in `pg_db_role_setting` as `{search_path=public}`, and a fresh
connection now reports `public`.

**Why not in code:**
- Neon **rejects** `options=-c search_path=...` as a startup parameter on
  pooled connections — `08P01 unsupported startup parameter in options`.
- A `pool.on('connect')` listener is racy: the event is synchronous, so pg
  interleaves the `SET` with the caller's first query ("Calling `client.query()`
  when the client is already executing a query", removed in `pg@9`) and a query
  can run before the path is pinned.

**Guard added.** `/api/health/ready` now does a real round-trip
(`SELECT current_setting('search_path')` + `SELECT 1 FROM listings LIMIT 1`)
and reports `providers.database.{reachable,searchPath,usable}`, returning
`503 degraded` when the path is empty or unusable. An adapter's `mock: true`
flag says nothing about reachability — only a query does.

**Verify after any Neon role/plan change** (the likeliest trigger):

```bash
psql "$DATABASE_URL" -XAtc "show search_path"     # must print: public
psql "$DATABASE_URL" -XAtc "select count(*) from listings"
curl -sf https://versions.persidian.com/api/health/ready | jq '.data.providers.database'
```

**Lesson.** `degraded: true` on a catalog route is a *response shape*, not a
*failure signal*. A total DB outage and a genuinely empty catalog are
indistinguishable from the outside unless something actually queries the
database. Health must assert on the dependency, not on the adapter's config.

**Slot reconciliation is a manual, read-only step.** `slots.pay()` deliberately
leaves a slot's `settlement_lease_id` **held** when payment throws, rather than
reopening a slot that may already have been charged. That is deliberate — the
alternative risks double-charging — but it means an interrupted payment needs a
human decision, not an automatic retry.

`npm run reconcile:slots` (`scripts/reconcile-slots.ts`) is the first step: it
lists every slot in an ambiguous state (lease held, paid-but-split-incomplete,
abandoned checkout) with the evidence needed to decide what happened. It is
**read-only by design** — no `--fix` flag, no retries, exit code always 0. Never
re-issue a transfer from a script; confirm the on-chain state first.

**Rate limits on money routes.** `POST /api/v1/usage`, `POST /api/v1/slots`,
and `POST /api/v1/slots/:id/pay` are rate-limited per IP by
`RATE_LIMIT_USAGE_MAX` (30), `RATE_LIMIT_SLOT_CREATE_MAX` (20), and
`RATE_LIMIT_SLOT_PAY_MAX` (10), all inside `RATE_LIMIT_WINDOW_MS` (60s). These
routes were unrated before. They use the in-memory limiter, so they share the
single-instance constraint below — in-memory only unless `UPSTASH_REDIS_*` is
set, and **fail open** on Upstash errors.

**Single instance — do not scale out horizontally.** The in-process
EventBus (SSE fan-out), TTL cache, in-memory rate limiter, outbox drain
mutex, and the settlement sweeper are all per-process. Running two app
containers would split the live event stream and double the sweep ticks.
To scale out, first move the bus to a broker (Upstash pub/sub or Redis),
the cache/limiter to Upstash Redis (env already supported by the limiter),
and the outbox claim into the DB (`claimed_at` column or
`pg_advisory_xact_lock`).

**Database.** The app uses a real `pg` Pool (`src/lib/db.ts`), not the
Neon HTTP driver — persistent pooled connections, real
`db.transaction()` blocks, no 1000-row result cap. Point `DATABASE_URL`
at the Neon **pooler** endpoint (`…:6432`) rather than the direct
endpoint for best throughput; tune `DB_POOL_MAX` (default 10) if you see
`connectionTimeoutMillis` (10s) failures under load.

**Sweep — traffic-driven, with a daily safety net.** The sweep body
(stuck-leg retry via the settlement sweeper, Morse evidence publication,
the authoritative outbox drain, retention pruning) runs from two places, not from a fast clock:

1. **Traffic-driven**: every SSE connect calls `maybeSweep()`
   (`src/services/sweep.ts`) — throttled in-process to at most once per
   `SWEEP_MIN_INTERVAL_MS` (default 30 min) and never overlapping. A crash
   mid-settlement heals when the next visitor opens a dashboard; an idle
   site touches the DB zero times.
2. **Daily safety net**: `POST /api/cron/sweep` (`0 4 * * *` on the server
   crontab) covers the no-visitor case. Retention windows are
   env-overridable days: `RETENTION_OUTBOX_DAYS` (14, processed rows only),
   `RETENTION_TELEMETRY_DAYS` (30), `RETENTION_SEARCHES_DAYS` (90),
   `RETENTION_AUDIT_DAYS` (365 — x402 proofs, play/listen events). Money
   state (`settlement_legs`, `slot_legs`, `licenses`, unprocessed outbox)
   is never pruned; Morse evidence rows are retained too.

> **Hard rule (learned 2026-09-21 — Neon CU-hr allowance exhausted):**
> never schedule any DB-touching job at an interval at or below Neon's
> scale-to-sleep idle window (5 min by default). A `*/5` sweep crontab kept
> the compute awake 24/7 and burned ~110 CU-hrs in 20 days, which archived
> the branch and took every DB-backed surface down. The monitor cron
> (`*/1`) is exempt — `/api/health/live` deliberately touches no DB.

**Protect the sweep endpoint.** Set `CRON_SECRET` in the server `.env` and
have the cron job send it as the `x-cron-secret` header:

```bash
curl -sf -X POST -H "x-cron-secret: $CRON_SECRET" \
  https://versions.persidian.com/api/cron/sweep
```

Until `CRON_SECRET` is set the route fails open (with a startup warning) so
an existing crontab keeps ticking; the moment it is set, requests without
the matching header are rejected 401. After setting it, update the crontab
line to include the header — otherwise the sweep silently stops.

**Error monitoring.** Sentry is env-gated: set `SENTRY_DSN` in the server
`.env` to enable (`instrumentation.ts` inits the SDK; wallet addresses are
redacted from events before they leave the process). Empty = inert.
`SENTRY_ORG`/`SENTRY_PROJECT` only if the build should upload source maps.

**CC demo catalog (optional).** Free Music Archive's API is shut down;
ccMixter's Query API 2.0 is the live, keyless, CC-licensed source. Ingest
real CC-BY tracks into the demo catalog (illustrative only, never
licensable):

```bash
CCMIXTER_API_URL=https://ccmixter.org/api/query \
  npx tsx scripts/ingest-ccmixter.ts 10
```

Without `CCMIXTER_API_URL` the script runs in deterministic mock mode
(no network). Files are Referer-protected, so they are downloaded
server-side (with a ccMixter referer) into the uploads dir; browsers
cannot stream them cross-origin. Idempotent: re-runs skip existing tracks
and backfill missing `version_embeddings` rows (same adapter resolution as
the server registry) so the tracks are searchable via the semantic
(pgvector) path, not just the structured-tag fallback. Adapter status
(`mock`/`configured`) is reported under `providers.ccmixter` in
`GET /api/health/ready`.

**Admin vitals.** `/admin/vitals` (API: `GET /api/v1/vitals?hours=24`) shows
the money-path vitals: supervisor search latency p50/p95 (client-observed,
sampled from logged brief searches — signed-in and guest device-id),
outbox depth + oldest backlog age, sweeper tick health, and the last
retention report. Aggregates only — no wallets or briefs.

**Demo prep — Arc Demos & Meetup (2026-08).** Three gates blocked a
live on-chain license/settlement demo on prod: (1) the only catalog was
guided-demo ccMixter ingest (`catalogSource: 'demo'` → `409
DEMO_CATALOG_ONLY` on license creation); (2) licensing requires a
signed-in supervisor wallet (guests 401); (3) the platform treasury
held ~18 USDC while license fees were $75–250. Fixes shipped:

- **License fees → $1.00** across all usage types (`src/lib/pricing.ts`,
  testnet demo pricing; revert for production economics).
- **Demo faucet** `POST /api/v1/demo/faucet {address}` — sends a fixed
  1.00 USDC from the platform treasury to fund a throwaway artist
  wallet (fee + gas). Rate-limited via `generalLimiter`; amount is a
  server constant, not caller-controlled.
- **LiveDemoButton live mode** — the homepage one-button loop now
  detects live Arc (`/api/v1/arc/info` → `mock: false`), funds the
  throwaway wallet via the faucet, pays the real submission fee
  on-chain (viem ERC-20 transfer → platform wallet), waits for
  confirmation, and verifies with the real tx hash. Mock mode keeps
  the synthetic-hash path. Review-polling timeout raised 60 s → 180 s
  for live LLM agents.
- **Helper scripts**: `npm run demo:signin` (pre-authenticate a
  supervisor session via NextAuth credentials; saves cookie to
  `.demo/cookies.txt`, wallet key to `.demo/wallet.json` — both
  gitignored) and `npm run ingest:tracks` (bulk-ingest local audio
  through the real artist pipeline: submit → faucet-fund → pay fee →
  agent review → publish as `live` catalogSource → embedding
  backfill). Real artist submissions publish with the schema default
  `catalogSource: 'live'` and are licensable; only cc-catalog/seed
  ingests are `'demo'`.
- **LLM provider fallback chain** — agent reviews walk an ordered
  chain (Venice → HF Qwen → TokenRouter → OpenRouter) before ever
  falling back to mock, after OpenRouter's free tier (50 req/day)
  silently mocked every review. `resolveLlmChain()` builds the chain
  from env (`VENICE_API_KEY`, `HF_QWEN_API_URL`, `TOKENROUTER_API_KEY`
  + `TOKENROUTER_API_URL`, `OPENROUTER_API_KEY`); each failed provider
  is logged with its error. Venice is the configured primary; Qwen's
  keyless public endpoint and the free-tier OpenRouter model stay as
  backups, so OpenRouter never needs funding.
- **ERC-8183 settle race fixed** — `setBudget`/`approve` were
  fire-and-forget, so `fund` ran before the allowance was mined,
  reverted silently, and the job stuck in `Open` until `submit`
  reverted and the route mock-fell-back. Every step now waits for a
  mined receipt and throws on on-chain revert; the settle route logs
  the failure instead of swallowing it. Verified live: job `180457`
  reached on-chain `Completed` with real create/complete/payment txs.

> **2026-09-21 update:** the landing `LiveDemoButton` is no longer the
> submit → pay → review → publish → tip loop (that flow predated the
> marketplace pivot). It is now a zero-write tour of the public rails:
> paid supply → logged usage with the by_reporter split → platform-verified
> reach → the slot's 60/30/10 legs → the unmodified attribution string.
> The faucet + live-fee path above still backs `npm run ingest:tracks`;
> there is nothing on the landing page that spends or signs.

Pre-demo checklist: deploy these changes (`git push origin master &&
./scripts/deploy-remote.sh`), ingest 2–3 real tracks
(`npm run ingest:tracks -- --dir <folder>`), pre-auth
(`npm run demo:signin`), and verify `/api/v1/demo/faucet` + the
LiveDemoButton live path on prod. Treasury math at $1: as of
`ba14093b` the platform wallet holds ~5.5 USDC (18 USDC minus the
verification settlements + faucet grants), covering ~5 demo license
settle cycles — top up from the Arc testnet faucet before a long
demo run.

### Post-deploy verification — 2026-08-17 @ `1d1bd517`

LLM fallback chain + ERC-8183 settle fix shipped. Verification
against `https://versions.persidian.com`:

| Probe | Result |
|-------|--------|
| `GET /api/health/ready` | `llm: provider=venice, model=venice-uncensored, fallbacks=[hfqwen, openrouter]`; arc/erc8183/gateway live; embedding still openrouter (vector space unchanged) |
| Venice JSON compliance | all three agent prompts return parseable reviews incl. full `placement_brief` shape; market-agent test verified locally before deploy |
| Fallback walk | broken primary URL → chain advances to next provider (verified locally); only when every provider fails does it mock, with all errors logged |
| Fresh ingest | `scripts/ingest-my-tracks.ts` → submit → faucet → fee → 3 Venice reviews → published `live` in ~7 s |
| License + settle | license `be26cd07…` (job `180457`): create/fund/submit/complete all mined (`0x1`), job status on-chain `Completed`, royalty USDC transfer confirmed on-chain, `payment_mock: false` |

Env additions (server `.env`): `VENICE_API_KEY`, `HF_QWEN_API_URL`,
`TOKENROUTER_API_KEY` (TokenRouter activates once `TOKENROUTER_API_URL`
is also set — its base URL is service-specific and was not published).

### Post-deploy verification — 2026-08-18 @ `5280a50d`

Pilot schema + audio-aware evaluation shipped. Verification:

| Probe | Result |
|-------|--------|
| `GET /api/health/ready` | `llm: mock=False provider=venice`; all services ready |
| DB: `version_programs` table | Created via direct SQL (drizzle conflict on existing `ar_playlist_tracks` unique constraint); check constraint `IN ('active','revoked','completed')` verified |
| DB: `submissions` columns | `program_id`, `authorization_status`, `authorized_at`, `lineage`, `audio_features` — all applied |
| DB: `published_versions` check | Extended to `IN ('demo','live','authorized')` |
| DB: `match_feedback` check | Extended to `IN ('demo','live','authorized')` |
| Agent prompts | All three now include audio features in the user prompt; when absent: `"Audio features not available (rating based on metadata only)."` |
| `GET /discover/brief` | `license_availability.clearance.status: 'cleared'` on `catalog_source: 'authorized'` rows |
| License route | 409 gates: `PROGRAM_NOT_FOUND` / `PROGRAM_NOT_ACTIVE` / `VERSION_NOT_APPROVED` |
| `scripts/extract-features.ts` | `npm run extract:features` available for post-pilot audio feature extraction |

Pilot agreement draft: `docs/pilot-agreement-draft.md` — structured template
for counsel review covering permitted transformations, attribution, royalty
waterfall, revocation, content standards, and a music counsel checklist.

**Open items:** TokenRouter base URL (DeepSeek backup stays dormant
until it is supplied); rotate the Venice/TokenRouter keys after the
demo (they passed through chat). CI's `npm ci` failure ("Missing:
zod@3.25.76 from lock file") was a toolchain mismatch, not lockfile
corruption — the lockfile is complete under npm 11; CI now runs Node
24 (npm 11) to match. Deploys were never affected (Docker uses
`npm install`, which is not strict about the lockfile).

Audio-features extraction: the `extractAudioFeatures` pipeline tries a
configured `EMBEDDING_API_URL` first (CLAP/ONNX model), then falls back
to a local ONNX chromagram extractor (BPM via onset autocorrelation, key
via Krumhansl-Schmuckler correlation on DFT chromagram, energy/loudness
from RMS), then to ffmpeg-only probe. Configure `EMBEDDING_API_URL` for
full feature extraction (danceability, acousticness, instrumentalness,
valence); the chromagram fallback provides tempo, key, energy, and
loudness automatically without any additional dependencies.

### Post-deploy verification — 2026-08-19 @ Phase 3 audio-aware + consent lineage

Audio-aware evaluation rewrite + consent lineage visualization shipped.
Verification against `https://versions.persidian.com`:

| Probe | Result |
|-------|--------|
| Typecheck (`tsc --noEmit`) | ✅ clean |
| Tests | ✅ 542 passed, 0 failed |
| `GET /api/health/ready` | `llm: mock=False provider=venice`; all services ready |
| Audio features extraction | 3-tier pipeline: API → chromagram (BPM, key, energy, loudness) → ffmpeg probe |
| `BriefSearchRow.program` | Populated on `catalog.source: 'authorized'` — program_id, consent_policy, splits, lineage, agent_scores, audio_features |
| `ConsentLineagePanel` | Renders consent → lineage → approval → audio features → agent scores → settlement waterfall |
| Feed enrichment | Batch fetches version_programs, submissions, agent_reviews for authorized results |
| Agent scoring | All three prompts include extracted audio features; fallback note when features absent |

Env additions: no new env vars required — the chromagram extractor runs
locally using existing ffmpeg. Set `EMBEDDING_API_URL` for full feature
set (danceability, acousticness, instrumentalness, valence).

### Post-deploy verification — 2026-08-18 @ Phase 2 version family grouping

Version family grouping shipped. Verification:

| Probe | Result |
|-------|--------|
| Typecheck (`tsc --noEmit`) | ✅ clean |
| Tests | ✅ 542 passed, 0 failed |
| `BriefSearchRow.family_id` | New optional field on search results |
| `DiscoverView` results | Rows grouped by `family_id` with expandable sibling panel |
| `MatchRow` props | Extended with `familyId` + `familyCount` for consent badge context |

### Post-deploy verification — 2026-08-18 @ Phase 1 UX improvements

Pipeline stepper + inline why_fits chips + hover-to-play snippets shipped.
Verification against `https://versions.persidian.com`:

| Probe | Result |
|-------|--------|
| Typecheck (`tsc --noEmit`) | ✅ clean |
| Lint (`eslint --max-warnings 0`) | ✅ 0 warnings |
| Tests | ✅ 542 passed, 0 failed |
| `MatchRow` collapsed | Top 2 `why_fits` render as chips below title/artist |
| `MatchRow` hover | 200ms-debounced snippet auto-plays on mouse enter; plays indicator with pulsing dot |
| `MatchRow` expanded | PipelineStepper renders above AudioPlayer showing lifecycle (status + ratingCount) |
| `MatchRow` expand | Auto-stops snippet so full listen is not interrupted |

`BriefSearchRow.status` is an optional field on the response type;
when the search API returns a submission status string, the PipelineStepper
derives live stage states (Submit → Pay → Review X/3 → Publish → Settle).

## Secrets

| Where | File |
|-------|------|
| Laptop | `.env.local` |
| Server | `/home/linuxuser/versions/.env` (`docker compose` `env_file`) |

Env-only (no code): edit server `.env`, then
`docker compose up -d --force-recreate app`.

## Smoke

```bash
curl -sf https://versions.persidian.com/api/health/ready
curl -sf -X POST https://versions.persidian.com/api/v1/embeddings/backfill
# Marketplace probes
curl -sf https://versions.persidian.com/api/v1/listings | head
curl -sf https://versions.persidian.com/api/v1/channels | head
curl -sf https://versions.persidian.com/api/v1/slots | head
```

Monitor: `scripts/monitor-versions.sh` (cron). Rollback: `git revert` on
master, then `./scripts/deploy-remote.sh`.

## Operational lessons (2026-12-13 mainnet run)

- **Scripts on the VPS must be git-committed first.** `deploy.sh` refuses a dirty
  tree; scp'd one-shot scripts both violate the git-only rule and break deploys.
  Commit, push, let the server pull, then run.
- **After `npm install` on a script-running host**, run
  `node scripts/patch-host-deps.mjs` — `@arcadiasystems/morse-sdk`'s exports map
  lacks a CJS condition, so tsx/node script entrypoints fail without the patch.
  (Next.js builds are unaffected.)
- **Never `source .env` for script runs** — unquoted values containing `&`
  (Neon DATABASE_URL) get truncated by bash. Scripts import `./load-env` first,
  which loads dotenv correctly.
- **Verify claims against the verifier before they enter a submission.** The
  mainnet proof showed `pending` until the sweep published the completion
  receipt; a pasted "10/10" was premature.
- **Sui public fullnodes retired JSON-RPC** — use gRPC/GraphQL transports
  (`SuiGrpcClient`); JSON-RPC methods return -32601.
- **npm version matters**: VPS npm 10.9.9 rejects the lockfile that npm 11
  accepts; use `npm install` on the host (or upgrade npm) — the lockfile itself
  is in sync.
