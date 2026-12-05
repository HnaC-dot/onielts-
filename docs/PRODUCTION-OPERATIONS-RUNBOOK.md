# Ôn IELTS — Production Operations, Deployment & Backup Runbook

## 1. Pre-Deploy Database Migrations (Ordered `0001` → `0014`)
Run all SQL migrations in order against your **Production Supabase Project** (separate from Dev/Staging):

```bash
supabase db push
# Or apply 0001_initial_schema.sql through 0014_prod_hardening_rls_rpcs_and_ops.sql via psql
```

Then seed initial catalog data and promote your first Admin account:
```bash
npm run seed
ADMIN_SEED_EMAIL=admin@onielts.vn ADMIN_SEED_CREATE_IF_MISSING=true npm run seed:admin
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
4. **Vercel Cron Jobs (`vercel.json`):**
   - Generate a 32-byte secret (`openssl rand -hex 32`) and save as `CRON_SECRET` in Vercel.
   - Active schedules:
     - `*/15 * * * *` → `/api/cron/publish-scheduled` (promotes scheduled blog posts + revalidates cache)
     - `0 * * * *` → `/api/cron/expire-pending-orders` (expires abandoned pending orders > 2h)
     - `0 1 * * *` → `/api/cron/premium-reminders` (08:00 UTC+7 daily expiry reminders T-7d / T-1d)
5. **Uptime & Error Monitoring:**
   - Point BetterStack / UptimeRobot to `GET https://onielts.vn/api/health` (checks real Postgres connectivity within 3s, returns `200` or `503`).
   - Set `SENTRY_DSN` in Vercel to automatically forward unhandled server errors via `src/instrumentation.ts` and `src/lib/logger.ts`.
6. **Listening Audio CDN Migration (9.5 MB MP3s):**
   ```bash
   npx tsx scripts/migrate-audio-to-storage.ts --update-db
   ```
   Once verified on Staging/Production, delete `public/audio/listening/` from Git.

## 3. Backup & Restore Strategy (Supabase Postgres + Storage)
1. **Supabase Pro PITR (Point-in-Time Recovery):** Enable Daily Backups + WAL PITR in Supabase Production (RPO < 5 minutes).
2. **Off-site Nightly Encrypted Backup (`.github/workflows/nightly-backup.yml`):**
   - Dumps `public` schema via `pg_dump --format=custom`, encrypts with GPG AES-256, uploads to Cloudflare R2 / S3, retains 30 days.
   - Syncs Supabase Storage buckets (`cms-media`, `speaking-audio`, `writing-charts`) via `rclone` (remember: `pg_dump` does **not** include Storage files!).
3. **Quarterly Restore Drill:**
   ```bash
   gpg --decrypt --output restore.dump onielts_YYYY-MM-DD.dump.gpg
   pg_restore --clean --if-exists --no-owner --dbname="$STAGING_DB_URL" restore.dump
   SUPABASE_DB_URL="$STAGING_DB_URL" npm run test:rls
   ```
