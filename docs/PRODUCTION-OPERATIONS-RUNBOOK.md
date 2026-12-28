# Ôn IELTS — Production Operations, Deployment & Backup Runbook

## 1. Pre-Deploy Database Migrations
Test the pending migrations on a separate database, take a verified production backup and check production migration history before applying pending files. A project with a pre-existing schema and incomplete migration history needs an explicit schema comparison before any automated migration push.

```bash
supabase migration list --remote="<verified-project-ref>"
supabase db push --remote="<verified-project-ref>" --dry-run
```

Then seed initial catalog data and promote an existing signed-up Admin account:
```bash
npm run seed
ADMIN_SEED_EMAIL=admin@onielts.vn npm run seed:admin
```

Verify RLS policies against a staging/local Postgres instance:
```bash
SUPABASE_DB_URL=postgresql://... npm run test:rls
```

## 2. Mandatory Production Integrations
1. **Custom SMTP for Supabase Auth OTP (CRITICAL):**
   - Supabase's built-in SMTP is rate-limited to ~2–4 emails/hour.
   - Verify your domain (`onielts.vn`) with SPF/DKIM/DMARC in **Resend** (or Postmark/SES).
   - Configure **Resend SMTP** in *Supabase Dashboard → Project Settings → Auth → SMTP Settings* so OTP login emails deliver reliably at scale.
   - Set `RESEND_API_KEY`, `EMAIL_FROM`, and `SUPPORT_ALERT_EMAIL` in Vercel Production env for PayOS receipts, contact alerts, newsletter welcomes, and Premium expiry reminders.
2. **Distributed Rate Limiting (Upstash Redis):**
   - Configure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (dedicated Production DB).
3. **PayOS VietQR Live Webhook:**
   - Register `https://onielts.vn/api/webhooks/payos` in PayOS Dashboard and copy live `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY`.
4. **Scheduled Cron Jobs (`vercel.json` + Supabase `pg_cron`/`pg_net` + `.github/workflows/ops-crons.yml` — Vercel Free compatible):**
   - Generate a 32-byte secret (`openssl rand -hex 32`) and save as `CRON_SECRET` in Vercel, GitHub Actions Secrets (along with `PRODUCTION_SITE_URL=https://onielts.vn`), and **Supabase Vault** (`ops_cron_secret`):
     ```sql
     -- One-time setup in Supabase Dashboard -> SQL Editor (after applying migration 0039):
     SELECT vault.create_secret('<CRON_SECRET>', 'ops_cron_secret', 'Bearer secret for /api/cron/*');
     ```
   - Active schedules:
     - **Vercel Cron (`vercel.json`, daily — fits Vercel Free 1-cron limit):**
       - `0 1 * * *` → `/api/cron/premium-reminders` (08:00 UTC+7 daily expiry reminders T-7d / T-1d; tune `RESEND_REMINDER_DAILY_CAP` for Resend Free)
     - **Supabase `pg_cron` + `pg_net` (primary, `supabase/migrations/0039_supabase_pg_cron_ops.sql`, every 30 min):**
       - `*/30 * * * *` (`onielts-publish-scheduled`) → `/api/cron/publish-scheduled` (promotes scheduled blog posts + revalidates cache)
       - `5,35 * * * *` (`onielts-expire-pending-orders`) → `/api/cron/expire-pending-orders` (expires abandoned pending orders > 2h)
     - **GitHub Actions (`.github/workflows/ops-crons.yml`, off-peak fallback `13,43 * * * *` + manual `workflow_dispatch`):**
       - Redundant trigger for both endpoints in case Supabase `pg_net` is temporarily unavailable (note: GitHub Actions `schedule` alone can experience 3–10h delays, so Supabase `pg_cron` is the primary SLA driver).
   - Verify Supabase cron execution:
     ```sql
     SELECT jobid, jobname, schedule, active FROM cron.job ORDER BY jobid;
     SELECT id, status_code, created FROM net._http_response ORDER BY id DESC LIMIT 10;
     ```
5. **Uptime & Error Monitoring:**
   - Point BetterStack / UptimeRobot to `GET https://onielts.vn/api/health` (checks real Postgres connectivity within 3s, returns `200` or `503`).
   - Set `SENTRY_DSN` in Vercel to automatically forward unhandled server errors via `src/instrumentation.ts` and `src/lib/logger.ts`.
6. **Listening Audio CDN Migration (9.5 MB MP3s):**
   ```bash
   npx tsx scripts/migrate-audio-to-storage.ts --update-db
   ```
   Once verified on Staging/Production, delete `public/audio/listening/` from Git.

## 3. Backup, Recovery Objectives (RTO/RPO) & Restore

> **Supabase Free Constraint:** Automated daily backups and Point-in-Time Recovery (PITR) are **not** included on Supabase Free (`supabase.com/docs/guides/platform/backups`). Disaster recovery relies on `.github/workflows/nightly-backup.yml` plus off-site versioned archives.

- **Recovery Point Objective (RPO):** `<= 24 hours` for PostgreSQL, Supabase Storage (`cms-media`, `speaking-audio`, `writing-charts`), and Cloudflare R2 public exam media (`R2_PUBLIC_MEDIA_BUCKET` mirrored to a second versioned S3/B2 provider).
- **Recovery Time Objective (RTO):** `<= 4 hours` for full database + media restoration on a fresh Supabase/Postgres target; `< 10 minutes` for application-only rollback via Vercel.
- **PostgreSQL Major Version Pinning:** Set GitHub repository variable `BACKUP_POSTGRES_IMAGE` (e.g. `postgres:17-alpine`) to match `SELECT version();` on Production so `pg_dump` archives always restore cleanly.
- **Required GitHub Actions Secrets for `.github/workflows/nightly-backup.yml` (fail-closed — workflow fails intentionally if any mandatory secret is missing):**
  - Database & encryption: `SUPABASE_DIRECT_DB_URL`, `BACKUP_GPG_PASSPHRASE`
  - Offsite S3/R2 backup target: `BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ACCESS_KEY`, `BACKUP_S3_SECRET_KEY`
  - Supabase Storage S3 source: `SUPABASE_STORAGE_S3_ENDPOINT`, `SUPABASE_STORAGE_ACCESS_KEY`, `SUPABASE_STORAGE_SECRET_KEY`
  - Optional R2 public media secondary mirror: `R2_PUBLIC_MEDIA_BUCKET`, `R2_MEDIA_S3_ENDPOINT`, `R2_MEDIA_ACCESS_KEY`, `R2_MEDIA_SECRET_KEY`, `SECONDARY_MEDIA_BACKUP_BUCKET`, `SECONDARY_S3_ENDPOINT`, `SECONDARY_S3_ACCESS_KEY`, `SECONDARY_S3_SECRET_KEY`
- **Non-Destructive Mirroring & Retention:** Storage and R2 media syncs use `rclone sync --backup-dir .../archive/$stamp` (without `--size-only`) so accidental deletions or same-size corruptions are moved to timestamped archives instead of erasing the only backup copy. Configure a bucket lifecycle rule (30–90 days per DSAR policy) on both `snapshots/` and `*-archive/` prefixes.

For a restore drill, use an isolated Supabase/PostgreSQL instance on a matching major version. Disable outbound integrations in any restore target that contains copied data. Match the project's roles and extensions before importing. Keep Auth rows and Storage data private.

```bash
sha256sum -c SHA256SUMS
gpg --decrypt --output postgres.dump postgres.dump.gpg
pg_restore --list postgres.dump
pg_restore --single-transaction --exit-on-error --dbname="$STAGING_DB_URL" postgres.dump
```

Restore the bucket copies (`storage-mirror/` and `r2-media-mirror/`) into the isolated target buckets and verify checksums and referenced objects against the restored metadata. Test a representative learner session, published catalog data and an order record. Managed secrets and platform configuration, including OAuth, JWT and Vault key material, need their own recovery path. Test outbound settings using fixtures.

## 4. Operational checks & Production Rollback (< 10 minutes)

Use `/api/health/live` to check whether the app is responding. Use `/api/health` for database, cron freshness and PayOS reconciliation readiness (`HTTP 503` + `status: "degraded"` when DB fails, any ops cron is `stale`/`unavailable`, or `pendingPayosReconciliation === true`). Provider configuration flags describe configuration presence (`commit` exposes 7-char SHA when deployed on Vercel). Check GitHub Actions results for cron or backup failures and configure external alerts on `/api/health` non-200 responses.

### Fast Production Rollback Procedure (< 10 minutes)
1. **Application code rollback (zero downtime):**
   ```bash
   vercel rollback <previous-stable-deployment-url> --yes
   ```
   (Or promote the previous healthy deployment in Vercel Dashboard → Deployments.)
2. **Database migrations (expand-contract discipline):**
   Migrations `0031`–`0037` are strictly additive and backward-compatible (`CREATE OR REPLACE`, nullable columns, additive indexes/policies). Do **not** run destructive `DROP TABLE`/`DROP COLUMN` rollbacks on live data during an incident; instead roll back the app deployment first and fix forward with a new migration.
3. **Emergency containment:**
   Disable affected scheduled workflows or feature flags (`WRITING_DEMO_ENABLED`, `GA4_MP_API_SECRET`, etc.) and post a maintenance notice via Admin CMS Top Banner if needed.
4. **Post-rollback verification:**
   Run `SMOKE_BASE_URL=https://onielts.vn npm run test:smoke` and confirm `/api/health` returns `200 ok:true`.
