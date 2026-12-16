# Ôn IELTS — Production Platform Guide

Full-stack IELTS self-study and AI coaching platform for Vietnamese & English learners built with **Next.js 16 (App Router + `src/proxy.ts`)**, **React 19**, **Supabase (Postgres + Auth + Storage + RLS via `@supabase/ssr`)**, **DeepSeek AI**, **Azure AI Speech**, **Cloudflare R2**, **Resend**, **PayOS VietQR**, **Upstash Redis**, and **next-intl**.

---

## 1. Local Development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Next.js dev server |
| `npm run build` | Build production bundle (verifies TypeScript + `src/proxy.ts`) |
| `npm run lint` | Run ESLint across the codebase |
| `npm run typecheck` | Run strict TypeScript typecheck (`tsc --noEmit`) |
| `npm run check:imports` | Verify runtime module graph (zero circular / unresolved imports) |
| `npm test` | Run Vitest unit, schema & security test suite |
| `npm run test:rls` | Run static RLS verification + live Postgres RLS tests (when `SUPABASE_DB_URL` is set) |
| `npm run test:rls:docker` | Spin up an ephemeral `postgres:16-alpine` container, apply all migrations, and run live RLS integration tests |
| `npm run seed` | Safely seed missing catalog rows into Supabase (`ignoreDuplicates: true` — preserves admin-edited tests; `--dry-run` supported) |
| `python3 scripts/generate-listening-audio.py` | Reproducibly synthesize multi-speaker neural English MP3s for all 40 Listening parts (`--force` to rebuild) |

> **Cảnh báo an toàn dữ liệu (`npm run seed` & Migrations):**
> - `scripts/seed-supabase.ts` luôn dùng `ignoreDuplicates: true` cho `ielts_tests` và toàn bộ bảng catalog để **không ghi đè đề thi đã chỉnh sửa trong Admin CMS**. Không bao giờ xóa cờ `ignoreDuplicates: true` hoặc chạy lệnh `DELETE`/`TRUNCATE` trên bảng `ielts_tests` ở Production.
> - Trước khi chạy migration mới hoặc nâng cấp lớn: **sao lưu Supabase** (Snapshot / `pg_dump`), **thử migration trên Supabase branch / Vercel Preview trước**, và **đánh Git tag** mốc an toàn (VD `git tag pre-upgrade`).
> - Tuyệt đối không sửa các file migration cũ (`0001`–`0026`); chỉ thêm file migration mới dạng cộng thêm (additive).

---

## 2. Environment Variables

Copy `.env.example` to `.env.local` locally, and configure the same keys in **Vercel → Project Settings → Environment Variables**.

> **Security rule:** Never add the `NEXT_PUBLIC_` prefix to any server-only secret (`SUPABASE_SERVICE_ROLE_KEY`, `DEEPSEEK_API_KEY`, `AZURE_SPEECH_KEY`, `PAYOS_*`, `RESEND_API_KEY`, `R2_SECRET_ACCESS_KEY`, `CRON_SECRET`, `UPSTASH_REDIS_REST_TOKEN`, `TURNSTILE_SECRET_KEY`).

| Variable | Scope | Required (Prod) | Description | Where to get it |
| --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Client + Server | **Yes** | Primary canonical domain URL (`https://onielts.vn`) used for canonical, OG, sitemap, robots, JSON-LD, OAuth/OTP redirects & 301 host redirects | Your custom domain |
| `NEXT_PUBLIC_APP_URL` | Client + Server | Optional | Legacy fallback alias for `NEXT_PUBLIC_SITE_URL` | Your domain |
| `NEXT_PUBLIC_SUPABASE_URL` | Client + Server | **Yes** | Supabase project URL (`https://<project-ref>.supabase.co`) | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client + Server | **Yes** | Supabase public `anon` / publishable key | Supabase → Project Settings → API Keys |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** | **Yes** | Supabase `service_role` / secret key for admin queries, atomic PayOS webhooks, and atomic AI quota reservations | Supabase → Project Settings → API Keys |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Client + Server | Recommended | Google Identity Services (GIS) Web Client ID for One-Tap / `signInWithIdToken` on `/auth` | Google Cloud Console → Google Auth Platform |
| `DEEPSEEK_API_KEY` | **Server-only** | **Yes** (for AI) | DeepSeek API key (centralized strictly inside `src/lib/ai.ts`; fail-closed 503 if unset) | DeepSeek Platform |
| `DEEPSEEK_BASE_URL` | **Server-only** | Optional | Optional custom OpenAI-compatible DeepSeek endpoint (default: `https://api.deepseek.com`) | DeepSeek Platform |
| `AI_PREMIUM_DAILY_LIMIT` | **Server-only** | Optional | Daily fair-use AI call cap per feature bucket for paid Premium accounts (default: `20`, Vietnam UTC+7) | Vercel Env |
| `AI_DAILY_COST_ALERT_USD` | **Server-only** | Optional | Daily spend threshold (USD, UTC+7) that triggers `[ai.cost_alert]` warning logs | Vercel Env |
| `AI_DAILY_BUDGET_USD` | **Server-only** | Optional | Hard daily AI spend circuit-breaker cap (USD, UTC+7); returns 503 without deducting quota if reached | Vercel Env |
| `AZURE_SPEECH_KEY` / `AZURE_SPEECH_REGION` | **Server-only** | Optional (Speaking/IPA) | Azure AI Speech key & region (e.g. `southeastasia`) for real pronunciation assessment & neural TTS (`AZURE_TTS_USER_DAILY_CHARACTERS`, `AZURE_TTS_SITE_DAILY_CHARACTERS`) | Azure Portal |
| `PAYOS_CLIENT_ID` | **Server-only** | **Yes** (for payments) | PayOS Client ID | PayOS Dashboard → Channels |
| `PAYOS_API_KEY` | **Server-only** | **Yes** (for payments) | PayOS API Key | PayOS Dashboard → Channels |
| `PAYOS_CHECKSUM_KEY` | **Server-only** | **Yes** (for payments) | PayOS HMAC-SHA256 webhook verification key (fail-closed in production) | PayOS Dashboard → Channels |
| `UPSTASH_REDIS_REST_URL` | **Server-only** | Recommended | Upstash Redis REST endpoint (also auto-detects Vercel Marketplace `KV_REST_API_URL`) | Upstash Console / Vercel Marketplace |
| `UPSTASH_REDIS_REST_TOKEN` | **Server-only** | Recommended | Upstash Redis REST bearer token (also auto-detects `KV_REST_API_TOKEN`; falls back to bounded in-memory limiter locally) | Upstash Console / Vercel Marketplace |
| `RESEND_API_KEY` | **Server-only** | **Yes** (for emails) | Resend API key for receipts, contact alerts, newsletter welcomes, and Premium reminders (`EMAIL_FROM`, `SUPPORT_ALERT_EMAIL`, `RESEND_REMINDER_DAILY_CAP`) | Resend Dashboard |
| `CRON_SECRET` | **Server-only** | **Yes** | Random 32+ byte secret authorizing Vercel Cron (`vercel.json`) and GitHub Actions (`.github/workflows/ops-crons.yml`) | `openssl rand -hex 32` |
| `R2_PUBLIC_URL` (+ `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`) | Mixed (`R2_PUBLIC_URL` public, credentials server-only) | Optional (CDN) | Cloudflare R2 CDN base URL & S3 credentials for Listening audio, Writing charts, and Reading diagrams ($0 egress) | Cloudflare R2 Dashboard |
| `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` | Server / Client | Recommended | Sentry DSN for zero-SDK HTTP envelope error forwarding via `src/instrumentation.ts` and `src/lib/logger.ts` | Sentry Project Settings |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | Client / Server | Recommended | Cloudflare Turnstile bot protection keys (set both or neither; falls back to honeypot) | Cloudflare Dashboard |
| `SUPADATA_API_KEY` | **Server-only** | Optional | YouTube transcript fallback API key for Video Dictation | Supadata Dashboard |
| `ALLOW_AI_MOCK` / `PAYOS_SANDBOX` / `ENABLE_AUTO_SEED` | **Server-only** | Dev only | Local dev flags (`false` by default; `ALLOW_AI_MOCK` and `PAYOS_SANDBOX` are ignored in production) | Local `.env.local` |
| `ADMIN_SEED_EMAIL` | **Server-only** | Optional | Email of an existing signed-up user to promote via `npm run seed:admin` | Local / CI |
| `SUPABASE_DB_URL` | Test/CI only | Optional | Direct PostgreSQL connection string for running `tests/rls.integration.test.ts` | `supabase status` or local Docker |

See [`.env.example`](./.env.example) for the complete annotated list of optional analytics and feature-flag variables.

---

## 3. Supabase Migration Order

Run the SQL migrations in **exact ascending order** inside **Supabase → SQL Editor** (or via `supabase db push`):

1. `supabase/migrations/0001_initial_schema.sql` — Creates core tables (27 tables), `public.is_admin()`, triggers, storage buckets, and Row Level Security (RLS) policies.
2. `supabase/migrations/0002_seed_config.sql` — Seeds initial band conversion tables, pricing plans, promo banner, and promo codes (idempotent).
3. `supabase/migrations/0003_auth_profile_trigger.sql` — Auto-provisions `public.profiles` rows on new `auth.users` signup with safe defaults (`role = 'learner'`, `premium_expires_at = NULL`).
4. `supabase/migrations/0004_public_grants.sql` — Grants base schema/table/sequence/function privileges to `anon`, `authenticated`, and `service_role` so PostgREST evaluates RLS policies instead of throwing PostgreSQL `42501`.
5. `supabase/migrations/0005_admin_cms_schema.sql` — Adds Admin CMS tables (`admin_audit_logs`, `media_assets`, `conversation_topics`, `writing_exercises`, `static_pages`, `faqs`, `site_settings`, `seo_redirects`), `public.is_staff()`, and `cms-media` bucket.
6. `supabase/migrations/0006_progress_analytics.sql` — Adds `test_attempt_answers` and composite indexes for `/progress` analytics & `/admin/analytics`.
7. `supabase/migrations/0007_content_production.sql` — Adds `content_calendar_items`, `newsletter_subscribers`, and `blog_posts.updated_at`.
8. `supabase/migrations/0008_payments_ai_safety.sql` — Adds `orders.duration_months`, `order_code_seq`, atomic PayOS RPCs (`create_checkout_order_atomic`, `fulfill_paid_order_atomic`), `ai_usage_logs` reservation columns (`actor_key`, `quota_bucket`, `status`), and advisory-locked `reserve_ai_quota_atomic` RPC.
9. `supabase/migrations/0009_security_rls_hardening.sql` — Hardens column grants and RLS across `ielts_tests` (hides `test_data` from `anon`/`authenticated`), `daily_exam_attempts` (anti-cheating score lock + safe leaderboard view), `profiles` (locks streak/referral/verification columns), `site_settings` (whitelist public keys), `feature_requests`/`contact_messages`/`newsletter_subscribers` (service-role write only, hides PII columns), `promo_codes`, `flashcards` (set ownership check), `pronunciation_sounds`, `blog_posts`, `admin_audit_logs` (admin-only SELECT), and `cms-media` Storage (admin-only direct writes).
10. `supabase/migrations/0010_test_drafts_annotations.sql` — Adds `public.test_session_drafts` (per-user auto-saved exam answers, flags, notes, timer, active section, and passage annotations JSONB) with owner-only RLS (`auth.uid() = user_id`, `anon` denied).
11. `supabase/migrations/0011_blog_title_size.sql` → `0026_perf_indexes_and_security.sql` — Incremental additive migrations covering blog title sizing, YouTube dictation progress, Listening v1 import RPCs (`0013`), production RLS & ops hardening (`0014`–`0015`), Writing Task 2 guides (`0016`), Speaking SEO (`0017`), checkout & account guards (`0018`), atomic exam submissions & draft revisions (`0019`), auth completion analytics (`0020`), catalog card summaries (`0021`), ops task tracking (`0022`), attempt answer read grants (`0023`), atomic admin Premium grants (`0024`), Onie mascot feedback (`0025`), and performance indexes & security (`0026`).

### Running Real RLS Integration Tests

- **Option A — Ephemeral Docker Postgres (recommended for CI / local):**
  ```bash
  npm run test:rls:docker
  ```
- **Option B — Against Supabase Local (`supabase start`):**
  ```bash
  SUPABASE_DB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres" npm run test:rls
  ```
- **Option C — Native pgTAP suite (`supabase/tests/rls.test.sql`):**
  ```bash
  supabase test db
  ```

---

## 4. Google OAuth Setup

1. **Google Cloud Console → Google Auth Platform** (`https://console.cloud.google.com/auth/overview`):
   - Create/select a project and complete **Get started** (`Audience: External`, support & developer contact email).
   - Under **Branding**: set Application home page to `https://onielts.vn` and Authorized domains to `onielts.vn` and `<project-ref>.supabase.co`.
   - Under **Audience**: click **Publish App** for public learners (or add your email under **Test users** while testing).
   - Under **Clients → Create client → Web application**:
     - **Authorized JavaScript origins**: `https://onielts.vn`
     - **Authorized redirect URIs**: `https://<project-ref>.supabase.co/auth/v1/callback`
   - Copy the generated **Client ID** and **Client Secret**.
   - Set `NEXT_PUBLIC_GOOGLE_CLIENT_ID` in Vercel & `.env.local` so `/auth` uses Google Identity Services (GIS) One-Tap / `signInWithIdToken` cleanly alongside the PKCE OAuth fallback.
2. **Supabase → Authentication → Sign In / Providers → Google**:
   - Toggle **Enable Sign in with Google** ON.
   - Paste **Client ID** and **Client Secret**, then click **Save**.
3. **Supabase → Authentication → URL Configuration**:
   - **Site URL**: `https://onielts.vn`
   - **Redirect URLs**: add both:
     - `https://onielts.vn/auth/callback`
     - `https://onielts.vn/auth/callback**`
   - Click **Save**.

---

## 5. PayOS Setup

1. Create a channel in the **PayOS Dashboard** and copy `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, and `PAYOS_CHECKSUM_KEY`.
2. Add all three as **server-only** env vars in Vercel (ensure `PAYOS_SANDBOX=false` in production).
3. Configure the PayOS webhook URL to:
   ```text
   https://onielts.vn/api/webhooks/payos
   ```
   - `src/proxy.ts` explicitly excludes `/api/webhooks/*` from session proxy execution.
   - `src/app/api/webhooks/payos/route.ts` verifies the HMAC-SHA256 signature fail-closed (rejects requests when `PAYOS_CHECKSUM_KEY` is missing or signature mismatches) and uses unique `webhook_event_id` for idempotency.

---

## 6. How to Grant Admin Access

Never auto-grant admin in application code. To promote an account to `admin`:

1. Sign in once at `https://onielts.vn/auth` so your user exists in `auth.users` and `public.profiles`.
2. Find your exact UUID in **Supabase → Authentication → Users** (note: signing in with Google vs Email OTP can create separate `auth.users` UUIDs if not linked — always use the UUID of the login method you actually use; visiting `/admin` while signed in also prints your active UUID).
3. Run in **Supabase → SQL Editor**:
   ```sql
   update public.profiles set role='admin' where id='<auth user uuid>';
   ```
4. Refresh `https://onielts.vn/admin`. Ensure `SUPABASE_SERVICE_ROLE_KEY` is set on Vercel so admin tables (`listAllProfiles`, `listOrders`, `listAiUsageLogs`) can load.

---

## 7. Vercel Deploy Checklist

- [ ] All required environment variables set for **Production** (and **Preview** if desired), with zero server secrets prefixed with `NEXT_PUBLIC_`.
- [ ] All 26 Supabase SQL migrations (`0001`–`0026`) executed in order.
- [ ] Google Identity Services (`NEXT_PUBLIC_GOOGLE_CLIENT_ID`) & Supabase Google provider saved, with `https://<domain>/auth/callback**` added to Supabase **Redirect URLs**.
- [ ] Upstash Redis (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`), Resend SMTP, and GitHub Actions ops secrets (`PRODUCTION_SITE_URL`, `CRON_SECRET`) configured.
- [ ] Redeploy triggered after any env var change.
- [ ] Verify `GET https://<domain>/api/health` returns HTTP `200` (`"ok": true`, `"database": "ok"`).
- [ ] Verify `GET https://<domain>/api/health/auth` returns:
  ```json
  {
    "supabaseConfigured": true,
    "serviceRoleKeyPresent": true,
    "appUrlSet": true,
    "authenticated": true,
    "profileRowFound": true,
    "role": "admin"
  }
  ```
- [ ] Verify `/profile`, `/admin`, `/leaderboard`, and `/tests` load cleanly without console or server errors.
