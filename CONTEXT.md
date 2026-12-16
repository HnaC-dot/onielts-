# CONTEXT.md — Ôn IELTS (onielts.vn)

> Ghi chú bối cảnh dự án cho các phiên làm việc sau. Cập nhật lần cuối: 2026-12-16 (sau đợt Audit Tuần 2 & Waves 1–6).
> Nguồn: `README.md`, `AGENTS.md`, `package.json`, `.env.example`, `supabase/migrations/` (`0001`–`0026`), `docs/`, `src/`.

---

## 1. Dự án làm gì & stack

**Ôn IELTS (`https://onielts.vn`)** — nền tảng tự học & luyện thi IELTS toàn diện tích hợp trợ lý AI **Onie**: phòng thi máy tính 4 kỹ năng (Reading, Listening v1, Writing, Speaking), chấm điểm & sửa lỗi inline Writing/Speaking, 8 công cụ AI, hội thoại AI, đề thi mỗi ngày + bảng xếp hạng, flashcard SM-2 (kèm Free Dictionary + Google Translate), chép chính tả YouTube / shadowing, luyện phát âm IPA (Azure AI Speech), video, khóa học, blog, CMS Appearance & SEO, Mascot Onie (ẩn trong phòng thi), Premium trả phí qua PayOS VietQR, referral, và trang Admin CMS.

| Lớp | Công nghệ |
|---|---|
| Framework | **Next.js 16.4.6** (App Router, Turbopack, `src/proxy.ts`) + **React 19.3** + TypeScript 5 — ⚠️ AGENTS.md: đọc `node_modules/next/dist/docs/` khi cần tra cứu API Next 16 |
| UI | Tailwind CSS v4, primitive kiểu shadcn (cva, clsx, tailwind-merge), lucide-react, next-themes, font Be Vietnam Pro, màu Emerald `#059669`, CMS Appearance (`site_settings.appearance`) |
| i18n | `next-intl` 4 (cookie `onielts_locale`, `vi` mặc định, `en`), `messages/vi.json`, `messages/en.json` + CMS UI text overrides |
| DB/Auth/Storage | Supabase (`@supabase/ssr`, `supabase-js`) — Email OTP/Magic Link + Google Identity Services (`signInWithIdToken`) + PKCE fallback; 26 migrations (`0001`–`0026`) với RLS đầy đủ |
| Media CDN | Cloudflare R2 (`R2_PUBLIC_URL` — $0 egress) + Supabase Storage (signed upload URLs, không đẩy file > 4.5 MB qua Vercel Function) |
| AI & Speech | **DeepSeek** (`deepseek-chat` qua `src/lib/ai.ts`, có Zod validation, cache, budget/quota circuit-breaker) + **Azure AI Speech** (Pronunciation Assessment & Neural TTS) |
| Thanh toán & Email | **PayOS VietQR** (`src/lib/payments/`, webhook HMAC-SHA256 idempotent) + **Resend** (SMTP cho Auth OTP + transactional email & reminders) |
| Rate limit & Ops | **Upstash Redis** (distributed rate limiting), **Sentry** (zero-SDK HTTP envelope qua `src/instrumentation.ts` & `src/lib/logger.ts`), **Vercel Free** (1 daily cron) + **GitHub Actions** (`ops-crons.yml`, `nightly-backup.yml`) |
| Validation / Test | Zod 4, Vitest 5 (81 test files / 641+ unit tests + live Postgres RLS integration suite), ESLint 9, `npm run check:imports` |
| Deploy | Vercel Free (`https://onielts.vn`) + Supabase Free + Cloudflare R2 + Resend Free |

**Chế độ MOCK (chỉ ngoài production):** khi thiếu env ở môi trường dev, DB/Auth dùng `.local-data/store.json`, AI mock chỉ bật khi `ALLOW_AI_MOCK=true`, PayOS sandbox chỉ bật khi `PAYOS_SANDBOX=true`, Turnstile fallback sang honeypot. Ở Production, tất cả dịch vụ lõi đều fail-closed.

Lệnh chuẩn: `npm run dev | build | lint | typecheck | check:imports | test | test:rls | test:rls:docker`.

---

## 2. Cấu trúc thư mục chính

```
src/
  proxy.ts             # Next.js 16 session refresh, canonical 301 redirect, preview noindex, admin guard
  instrumentation.ts   # Startup env validation + onRequestError (awaited Sentry envelope)
  app/                 # App Router pages (Reading/Listening/Writing/Speaking, Daily Exam, Leaderboard,
                       # Pricing, Flashcards, Dictation, Pronunciation, Videos, Courses, Blog, Tools,
                       # Demo Writing, Profile, Progress, Referral, Admin CMS, Legal...)
    api/               # Route handlers: auth/session, writing/*, speaking/*, pronunciation/*, tools/[slug],
                       # tests/*, daily-exam, checkout, webhooks/payos, cron/*, admin/*, flashcards/*, ...
  components/          # Feature client components, exam/*, writing/*, speaking/*, admin/*, ui/*
  i18n/request.ts      # next-intl loader + CMS uiTexts overrides
  lib/
    ai.ts              # DeepSeek wrapper duy nhất (deadline-aware, cost/quota circuit breaker)
    auth.ts            # getAuthState(), getCurrentUser(), GIS/OTP session helpers
    db.ts              # Truy vấn DB cốt lõi + cache TTL/unstable_cache + local-store fallback
    cms-*.ts           # Admin CMS services (appearance, tests, blog, seo, system, speaking, writing)
    appearance-runtime.ts / appearance-shared.ts  # Tách runtime nhẹ (không kéo zod vào root bundle)
    payments/          # PaymentProvider adapter, payos.ts, process-webhook.ts
    rate-limit.ts      # Upstash Redis + bounded in-memory fallback
    logger.ts          # Structured JSON logger, recursive redaction, zero-SDK Sentry reporter
    listening/         # Listening v1 schema, importer, playback/skip-intro, evidence helpers
supabase/
  migrations/0001..0026  # 26 additive SQL migrations (RLS, atomic RPCs, catalog summaries, indexes)
  tests/rls.test.sql     # Native pgTAP RLS tests
schemas/               # JSON schemas cho Reading, Listening v1, Writing, Speaking imports
tests/                 # 81 Vitest suites (unit, security, RLS, Free Tier egress, Waves 1–6)
messages/              # vi.json, en.json
.github/workflows/     # ops-crons.yml (30-min blog publish & order expiry), nightly-backup.yml
```

---

## 3. Lưu ý vận hành Free Tier (Vercel / Supabase / Resend / R2)

1. **Vercel Free:**
   - Giới hạn request body **4.5 MB** → mọi upload ảnh/audio/tài liệu lớn dùng **signed URL trực tiếp** tới Supabase Storage / Cloudflare R2 (audio Speaking/Pronunciation nén WAV ≤ 3.5 MB).
   - Giới hạn 1 Cron job/ngày trên `vercel.json` (`/api/cron/premium-reminders` lúc `0 1 * * *` UTC); các cron tần suất cao hơn (`/api/cron/publish-scheduled`, `/api/cron/expire-pending-orders`) chạy qua `.github/workflows/ops-crons.yml`.
   - `VERCEL_ENV === "preview"` tự động chặn index (`robots.ts`, `layout.tsx`, `X-Robots-Tag: noindex, nofollow`).
2. **Supabase Free (5 GB/tháng Uncached Egress):**
   - Dùng `unstable_cache` + `withServerTtlCache` và `select` cột hẹp cho các truy vấn nóng (Homepage leaderboard, catalog cards, site settings/pages/FAQs, `React.cache()` cho trang đề Speaking/Writing).
   - `nightly-backup.yml` dùng `rclone sync --size-only` tăng dần vào `storage-mirror/` thay vì tải full bucket mỗi ngày.
   - `ENABLE_AUTO_SEED` phải tắt (`false` / không đặt) ở Production sau khi bootstrap lần đầu.
3. **Resend Free (100 email/ngày):**
   - `RESEND_REMINDER_DAILY_CAP` (mặc định `90`, cấu hình `1..90`) giữ dư ngân sách email cho Auth OTP và biên lai PayOS.
4. **Cloudflare R2:**
   - Audio Listening, biểu đồ Writing Task 1 và sơ đồ Reading phân phát trực tiếp từ `R2_PUBLIC_URL` ($0 egress).

---

## 4. Ghi chú kiểm thử & tài liệu liên quan

- Chi tiết kiểm tra tổng thể Tuần 2 & danh mục dọn dẹp: xem `WEEK2_AUDIT_CLEANUP_REPORT.md`.
- Hướng dẫn vận hành, sao lưu và phục hồi: xem `docs/PRODUCTION-OPERATIONS-RUNBOOK.md`.
- Đặc tả JSON Listening v1: xem `docs/ielts-listening-schema.md` và `schemas/ielts-listening.schema.json`.
