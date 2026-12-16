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
4. **Scheduled Cron Jobs (`vercel.json` + `.github/workflows/ops-crons.yml` — Vercel Free compatible):**
   - Generate a 32-byte secret (`openssl rand -hex 32`) and save as `CRON_SECRET` in Vercel and GitHub Actions Secrets (along with `PRODUCTION_SITE_URL=https://onielts.vn`).
   - Active schedules:
     - **Vercel Cron (`vercel.json`, daily — fits Vercel Free 1-cron limit):**
       - `0 1 * * *` → `/api/cron/premium-reminders` (08:00 UTC+7 daily expiry reminders T-7d / T-1d; tune `RESEND_REMINDER_DAILY_CAP` for Resend Free)
     - **GitHub Actions (`.github/workflows/ops-crons.yml`, every 30 min):**
       - `*/30 * * * *` → `/api/cron/publish-scheduled` (promotes scheduled blog posts + revalidates cache)
       - `*/30 * * * *` → `/api/cron/expire-pending-orders` (expires abandoned pending orders > 2h)
5. **Uptime & Error Monitoring:**
   - Point BetterStack / UptimeRobot to `GET https://onielts.vn/api/health` (checks real Postgres connectivity within 3s, returns `200` or `503`).
   - Set `SENTRY_DSN` in Vercel to automatically forward unhandled server errors via `src/instrumentation.ts` and `src/lib/logger.ts`.
6. **Listening Audio CDN Migration (9.5 MB MP3s):**
   ```bash
   npx tsx scripts/migrate-audio-to-storage.ts --update-db
   ```
   Once verified on Staging/Production, delete `public/audio/listening/` from Git.

## 3. Backup and restore

The nightly GitHub workflow archives PostgreSQL (including Auth and Storage metadata) to a versioned off-site path and incrementally syncs the three app buckets via `rclone sync --size-only` against a persistent `storage-mirror/` prefix to avoid exhausting Supabase Free monthly Uncached Egress. It writes `latest-complete.json` after the encrypted database archive checksum and Storage mirror sync succeed. A separate scheduled job fails if the last completed snapshot is more than 30 hours old.

Configure the database URL, backup passphrase, off-site S3 credentials and source Storage credentials in the workflow secrets. The backup uses the supplied database TLS settings. Configure a dedicated destination bucket or account and retain the decryption passphrase separately. The workflow keeps versioned snapshots so retention can be set on the storage destination after an isolated restore succeeds.

For a restore drill, use an isolated Supabase/PostgreSQL instance on a compatible version. Disable outbound integrations in any restore target that contains copied data. Match the project's roles and extensions before importing. Keep Auth rows and Storage data private.

```bash
sha256sum -c SHA256SUMS
gpg --decrypt --output postgres.dump postgres.dump.gpg
pg_restore --list postgres.dump
pg_restore --single-transaction --exit-on-error --dbname="$STAGING_DB_URL" postgres.dump
```

Restore the bucket copies into the isolated project's equivalent buckets and verify referenced objects against the restored metadata. Test a representative learner session, published catalog data and an order record. Managed secrets and platform configuration, including OAuth, JWT and Vault key material, need their own recovery path. Test outbound settings using fixtures.

## 4. Operational checks

Use `/api/health/live` to check whether the app is responding. Use `/api/health` for database readiness and monitor `checks.cron` for stale jobs and PayOS reconciliation backlog. Provider configuration flags describe configuration presence. Check the GitHub Actions results for cron or backup failures and use an external alert on the relevant job status.
