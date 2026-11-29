# CONTEXT.md — Ôn IELTS (onielts.vn)

> Ghi chú bối cảnh dự án cho các phiên làm việc sau. Cập nhật lần cuối: 2026-11-30 (sau commit `121c7f0 Fix Magic Link login`).
> Nguồn: `PLAN.md`, `AGENTS.md`, `README.md`, `package.json`, `.env.example`, `supabase/`, `docs/`, `git log`, và đọc nhanh `src/lib/auth.ts`, `src/lib/db.ts`, `src/lib/supabase/*`, `src/app/auth/*`, `src/app/api/auth/session/route.ts`.

---

## 1. Dự án làm gì & stack

**Ôn IELTS** — nền tảng luyện thi IELTS cho người Việt, có AI: chấm Writing/Speaking, 8 công cụ AI (paraphrase, tóm tắt, dịch, ngữ pháp, TTS…), hội thoại AI, phòng thi máy tính 4 kỹ năng, đề thi mỗi ngày + bảng xếp hạng, flashcard SM-2, chép chính tả/shadowing, IPA, video, khóa học, blog, chatbot "Mentor", Premium trả phí qua PayOS (VietQR), referral, trang Admin.

| Lớp | Công nghệ |
|---|---|
| Framework | **Next.js 16.4.6** (App Router, Turbopack) + **React 19.3** + TypeScript 5 — ⚠️ AGENTS.md: API khác bản cũ, phải đọc `node_modules/next/dist/docs/` trước khi code (vd. `middleware.ts` → `proxy.ts`) |
| UI | Tailwind CSS v4, primitive kiểu shadcn (cva, clsx, tailwind-merge), lucide-react, next-themes, font Be Vietnam Pro, màu Emerald `#059669` |
| i18n | next-intl 4 (cookie locale, `vi` mặc định, `en`), `messages/vi.json`, `messages/en.json` |
| DB/Auth/Storage | Supabase (`@supabase/ssr` 0.12, `supabase-js` 2.119) — Email OTP/Magic Link + Google OAuth |
| AI | Google Gemini qua `@google/genai`, wrapper duy nhất `src/lib/ai.ts` (Zod + retry 1 lần, cache, log token) |
| Thanh toán | PayOS VietQR (`src/lib/payments/`), webhook HMAC-SHA256 |
| Validation / Test | Zod 4, Vitest 5 (28 test), ESLint 9 |
| Deploy | Vercel (dự kiến) |

**Chế độ MOCK**: khi thiếu env, app tự chạy giả lập — DB/Auth dùng `.local-data/store.json` (chỉ khi `NODE_ENV !== production`), Gemini dùng mock, PayOS sandbox (chỉ ngoài production), Turnstile → honeypot.

Lệnh: `npm run dev | build | lint | typecheck | test`. (Hiện chưa có `node_modules` — cần `npm install`.)

---

## 2. Cấu trúc thư mục chính

```
src/
  app/                 # App Router: ~30 trang (writing, speaking, tests/[slug], daily-exam,
                       # leaderboard, pricing, flashcards, dictation, pronunciation, videos,
                       # courses, blog, mentor, profile, progress, referral, admin, legal...)
    api/               # Route handlers: auth/session, writing, speaking, tools/[slug], tests/submit,
                       # daily-exam, checkout, webhooks/payos, admin, flashcards, mentor, ...
    auth/page.tsx      # Trang đăng nhập (Magic Link/OTP, Google, demo)
    auth/callback/     # Đổi code (PKCE) hoặc token_hash → session
  components/          # *-client.tsx (client components theo tính năng), ui/ (button, card, badge)
  i18n/request.ts      # cấu hình next-intl
  lib/
    ai.ts              # Gemini wrapper duy nhất
    auth.ts            # getCurrentUser(), demo auth, auto-provision profile
    db.ts              # ~3000 dòng: TẤT CẢ truy vấn DB (Supabase hoặc local store), auto-seed catalog
    store.ts           # Local JSON store (.local-data/)
    supabase/          # client.ts (browser), server.ts (server + service-role admin client)
    payments/          # PaymentProvider adapter, payos.ts, process-webhook.ts
    rate-limit.ts      # rate limit in-memory
    usage-limits.ts    # hạn mức Free/Premium
    bot-protection.ts, band-calculator.ts, test-grader.ts, srs.ts, seed-*.ts, tests-data/
supabase/
  migrations/0001_initial_schema.sql   # 27 bảng + RLS + storage buckets
  migrations/0002_seed_config.sql      # band tables, pricing plans, banner, promo code
  migrations/0003_auth_profile_trigger.sql  # trigger tạo profile khi signup
  tests/rls.test.sql                   # kiểm tra cấu trúc RLS (không test hành vi)
tests/                 # Vitest: band-calculator, payments, rls, security, srs-and-dictation, test-grader
messages/              # vi.json, en.json
public/audio/listening # 12 file MP3 (3 đề × 4 part), sinh bởi scripts/generate-listening-audio.py
scripts/               # generate-listening-audio.py, verify-phase.py (Playwright screenshot)
docs/screenshots/phase-1..8, 7a, 7b   # ảnh xác minh từng pha
```

Không có `middleware.ts`/`proxy.ts`, không có `vercel.json`. `README.md` vẫn là boilerplate create-next-app.

### Schema Supabase (tóm tắt, 27 bảng, RLS bật 100%)

| Nhóm | Bảng | RLS chính |
|---|---|---|
| Người dùng | `profiles` (role learner/admin, premium_expires_at, referral_code, referred_by, streak, email_verified) | xem/sửa của mình hoặc admin; không tự sửa `role`, `premium_expires_at` |
| Cấu hình | `band_conversion_tables`, `pricing_plans`, `promo_banners`, `promo_codes` | public đọc (promo_codes: cần đăng nhập), admin ghi |
| Thanh toán | `orders` (order_code unique, webhook_event_id unique, status) | user insert `pending` của mình, admin update |
| AI | `ai_usage_logs`, `ai_cache` | logs: user đọc/insert của mình; cache: chỉ admin |
| Thi | `ielts_tests` (JSON), `test_attempts`, `daily_exams`, `daily_exam_attempts` (unique exam+user) | đề: published public; attempts: FOR ALL của mình; daily attempts đã hoàn thành → public (leaderboard) |
| Bài nộp | `writing_submissions`, `speaking_submissions` (`is_public` mặc định FALSE), `ai_conversations` | của mình hoặc public |
| Học | `flashcard_sets`, `flashcards`, `courses`, `course_progress`, `dictation_lessons`, `pronunciation_sounds`, `learn_videos`, `blog_posts`, `testimonials` | nội dung: published public / admin ghi; tiến độ: của mình |
| Khác | `referrals`, `feature_requests`, `contact_messages` | referrals: referrer xem; feature/contact: ai cũng INSERT được |
| Storage | bucket private `speaking-audio` (10MB), `writing-charts` (5MB) | thư mục đầu tiên = `auth.uid()` |

Hàm: `is_admin()` (SECURITY DEFINER), `handle_updated_at()`, `handle_new_auth_user()` (trigger `on_auth_user_created`).

---

## 3. Tiến độ theo PLAN.md

### Đã xong (theo PLAN — tất cả checkbox Pha 1→8 đều `[x]`, 28/28 test, có screenshot)
- Pha 1: khung Next.js, thương hiệu, header/footer, trang chủ 6 khối, i18n, Dark mode, flashcard modal, auth (+demo), schema + RLS, trang pháp lý.
- Pha 2: `ai.ts`, rate limit, Band calculator, `<AiToolWorkbench/>`, 8 công cụ AI.
- Pha 3: Writing checker/generator/exercises, usage metering + paywall.
- Pha 4: audio recorder, Speaking checker/generator, Hội thoại AI.
- Pha 5: phòng thi 12 dạng câu, 12 đề gốc, daily exam, leaderboard.
- Pha 6: Pricing, PayOS adapter, webhook idempotent.
- Pha 7a/7b: Flashcards SM-2, dictation, IPA, video, khóa học, blog, Mentor.
- Pha 8: profile/progress, referral, chống bot, Admin, SEO.
- Ngoài PLAN (theo git, PLAN chưa ghi): `c7bb87f` — siết bảo mật, chuyển sang Supabase DB thật, đề 40 câu, MP3 Listening thật; migration `0003` trigger profile.

### Đang làm dở
- **Chạy thật trên production (Supabase + Vercel)**: commit mới nhất `121c7f0 Fix Magic Link login` cho thấy đang gỡ lỗi đăng nhập Magic Link; chưa có bằng chứng đã test end-to-end trên Vercel.
- Các dịch vụ còn **MOCKED** cho tới khi gắn khóa: Gemini, PayOS, Turnstile (Supabase có vẻ đã gắn).
- Referral: chỉ theo dõi, **chưa tự động trả thưởng**.
- Turnstile: mới "sẵn sàng cắm", fallback honeypot.

### Chưa làm
- `proxy.ts` (middleware) làm mới session Supabase.
- Rate limit/caching bền vững cho serverless (hiện in-memory).
- Test RLS hành vi thật (cross-user) trên DB Supabase; `tests/rls.test.ts` + `rls.test.sql` chỉ kiểm tra cấu trúc.
- Nâng cấp audio Supabase Storage/Admin upload; thanh toán VNPay/MoMo/Stripe.
- Cập nhật README, PLAN (đường dẫn `/home/antigravity/on-ielts` sai, mục "Known issues" về speechSynthesis đã lỗi thời, bảng `usage_metering` được nhắc nhưng không tồn tại trong schema).

---

## 4. Rủi ro / lỗi phát hiện

### A. Đăng nhập Magic Link
1. **Không có `proxy.ts`/middleware refresh session** → `createSupabaseServerClient()` trong Server Component nuốt lỗi `setAll`, token refresh không ghi lại cookie. Với refresh-token rotation, người dùng dễ bị **tự đăng xuất sau ~1 giờ** hoặc trạng thái đăng nhập chập chờn. (Next 16 dùng `proxy.ts` — đọc docs trong `node_modules/next/dist/docs/` trước khi viết.)
2. **PKCE cross-device**: Magic Link gửi từ browser client (`auth/page.tsx`) dùng PKCE → `code_verifier` nằm trong cookie trình duyệt gửi yêu cầu. Mở link trong app Gmail / trình duyệt khác / điện thoại khác → `exchangeCodeForSession` lỗi → `/auth?error=oauth_failed`. Callback đã hỗ trợ `token_hash`, nhưng **cần sửa Email Template trên Supabase** thành `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email` (và template "Confirm signup" tương tự với `type=signup`/`email`).
3. **Redirect URL**: client dùng `window.location.origin`, server dùng `NEXT_PUBLIC_APP_URL`. Nếu domain Vercel (production + `*.vercel.app` preview) không có trong **Supabase → Auth → URL Configuration → Redirect URLs**, Supabase sẽ chuyển về **Site URL** (hay bị để `http://localhost:3000`).
4. Hai đường gửi OTP song song (browser client và `/api/auth/session` server) → khó debug; nên thống nhất một đường.
5. `verify_otp` ép mã đúng **6 ký tự** — nếu project Supabase cấu hình OTP length 8 thì luôn lỗi.
6. Lỗi callback bị gộp chung thành `oauth_failed`, không log nguyên nhân.
7. **Referral bị mất**: trigger `0003` luôn tạo profile trước → nhánh auto-provision trong `getCurrentUser()` (nơi đọc cookie `onielts_ref`, ghi `referred_by` và bảng `referrals`) **không bao giờ chạy**.
8. Trigger đặt `email_verified` theo `email_confirmed_at` lúc INSERT (thường NULL với OTP) và không bao giờ cập nhật lại.
9. Supabase SMTP mặc định giới hạn rất thấp (vài email/giờ) → cần Custom SMTP (Resend/SES…) trước khi mở cho người dùng.

### B. RLS Supabase
1. **`db.ts` ưu tiên service-role client** (`getReadSupabase()` + 32 chỗ `createSupabaseAdminClient()`) → phần lớn truy vấn **bỏ qua RLS**; an toàn phụ thuộc hoàn toàn vào việc code truyền đúng `userId`. RLS chỉ còn bảo vệ khi ai đó gọi thẳng REST bằng anon key.
2. Nhưng anon key là public, nên các policy quá rộng **có thể bị khai thác trực tiếp qua PostgREST**:
   - `daily_exam_attempts` UPDATE của mình (kể cả sau khi hoàn thành) → **gian lận leaderboard** (sửa `raw_score`, `duration_seconds`, `is_completed`).
   - `test_attempts`, `writing_submissions`, `speaking_submissions` FOR ALL/UPDATE của mình → tự sửa band, ảnh hưởng `/progress` và bài public.
   - `profiles` UPDATE chỉ khóa `role` + `premium_expires_at`; user tự sửa được `email_verified`, `streak_count`, `referral_code`, `referred_by`, `current_band`, `email`.
   - `feature_requests` / `contact_messages` INSERT `WITH CHECK (TRUE)` (kể cả anon) → **bỏ qua honeypot/Turnstile**, spam được.
   - `orders` INSERT pending với `amount_vnd` tùy ý (vô hại chỉ khi webhook đối chiếu số tiền với PayOS — cần kiểm tra `fulfillPaidOrderIdempotent`).
   - `ai_usage_logs` user tự INSERT (chỉ hại chính mình, nhưng làm bẩn số liệu chi phí).
3. `rls.test.sql` chỉ kiểm tra "bảng có bật RLS/có policy", **không test truy cập chéo giữa 2 user**.

### C. Biến môi trường Vercel
1. `NEXT_PUBLIC_*` được **inline lúc build** → đổi `NEXT_PUBLIC_SUPABASE_URL/ANON_KEY/APP_URL` trên Vercel phải **Redeploy** mới có hiệu lực.
2. `NEXT_PUBLIC_APP_URL` mặc định `localhost:3000` → nếu quên đặt trên Vercel: sai `emailRedirectTo` (server), sai return URL PayOS (`api/checkout`), sitemap/robots/OpenGraph trỏ localhost. Cần giá trị riêng cho Production và Preview.
3. Thiếu `SUPABASE_SERVICE_ROLE_KEY` trên Vercel → `db.ts` rơi về client cookie (RLS) — nhiều thao tác hệ thống (seed catalog, webhook, admin) sẽ âm thầm thất bại. Có key → bỏ qua RLS (xem B.1). Tuyệt đối không đặt prefix `NEXT_PUBLIC_`.
4. Thiếu Supabase env trên production → demo auth bị khóa, không ai đăng nhập được; store JSON ghi vào filesystem read-only của Vercel bị nuốt lỗi.
5. Thiếu `GEMINI_API_KEY` / `PAYOS_*` trên production → AI chạy mock (người dùng nhận kết quả giả); PayOS sandbox bị tắt ở production nên checkout lỗi.
6. Rate limit + AI cache **in-memory** → vô hiệu trên serverless nhiều instance; dễ bị lạm dụng tốn tiền Gemini.
7. `maxDuration = 60` cho route AI — kiểm tra giới hạn gói Vercel.
8. `.gitignore` chặn `.env*` (giữ `.env.example`) — tốt. Danh sách env đầy đủ: xem `.env.example`.

---

## 5. Ba việc nên làm tiếp (ưu tiên)

1. **Hoàn tất & ổn định đăng nhập trên production**
   - Thêm `proxy.ts` refresh session theo hướng dẫn `@supabase/ssr` (đọc docs Next 16 trước).
   - Supabase Dashboard: Site URL = domain production; Redirect URLs gồm production, `https://*-<team>.vercel.app/**`, `http://localhost:3000/**`; Email Template dùng `token_hash`; bật Custom SMTP.
   - Thống nhất một luồng gửi OTP; log rõ lỗi callback.
   - Sửa trigger `0003` (migration mới) để ghi `referred_by`/`referrals` và cập nhật `email_verified` khi xác nhận email.
   - Test E2E: Magic Link cùng/khác thiết bị, mã OTP, Google OAuth, đăng xuất, sau 1 giờ vẫn còn đăng nhập.
2. **Siết RLS (migration `0004_harden_rls.sql`) + test RLS hành vi thật**
   - Bỏ quyền UPDATE trực tiếp của user trên `daily_exam_attempts`, `test_attempts`, điểm của submissions (chỉ server/service-role ghi điểm); chỉ cho user đổi `is_public`.
   - Giới hạn cột user được sửa trên `profiles` (trigger/column privileges).
   - Chuyển INSERT `feature_requests`/`contact_messages` sang chỉ qua API (service-role) hoặc yêu cầu đăng nhập.
   - Giảm phạm vi service-role trong `db.ts`: dữ liệu theo user dùng client cookie (RLS), service-role chỉ cho webhook/seed/admin.
   - Viết test pgTAP/script với 2 user giả lập kiểm tra truy cập chéo.
3. **Chuẩn hóa triển khai Vercel & tài liệu**
   - Checklist env cho Production/Preview (kể cả `NEXT_PUBLIC_APP_URL`), redeploy sau khi đổi; fail-fast khi production thiếu env bắt buộc thay vì âm thầm mock.
   - Rate limit bền vững (Upstash Redis hoặc bảng Postgres) cho route AI/OTP.
   - Viết lại README (setup, migration, env, deploy) và cập nhật PLAN.md (đường dẫn, known issues, những gì commit `c7bb87f`/`121c7f0` đã làm).

---

## Lịch sử git
```
121c7f0 Fix Magic Link login
c7bb87f Update security, Supabase DB, 40Q tests and MP3 audio
bbe89eb init: On IELTS
```
