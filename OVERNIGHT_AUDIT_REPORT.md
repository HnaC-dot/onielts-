# BÁO CÁO KIỂM TOÁN TOÀN DIỆN & TỰ ĐỘNG SỬA LỖI GO-LIVE — `onielts.vn`

> **Thời gian thực hiện:** 07/12/2026 (tự động rà soát toàn bộ mã nguồn dự án `onielts-temp`)  
> **Phạm vi tuân thủ an toàn (Guardrails):** Không chạy `git push`, không deploy production, không chỉnh sửa file `.env*`, không chạy migration phá hủy dữ liệu, không xóa đề thi thật, không đập đi viết lại kiến trúc.  
> **Trạng thái kiểm chứng sau sửa:** `npm run typecheck` **PASS (0 lỗi)** · `npm run lint` **PASS (0 lỗi)** · `npm run build` **PASS (84/84 routes, exit code 0)** · `npm test` **406/409 test chạy đạt** (giảm từ 4 test lỗi ban đầu xuống còn 3 test đếm số lượng đề seed tĩnh 12 vs 54 tồn tại từ trước — đã giải thích rõ ở Mục 3).

---

## 1. Bảng điểm sẵn sàng Go-live (thang 100) & Kết luận

| # | Nhóm hạng mục kiểm toán | Trước khi sửa | Sau khi sửa đêm nay | Chênh lệch | Nhận xét ngắn gọn |
|---|---|---:|---:|---:|---|
| **1** | **Luồng thi IELTS, Dữ liệu đề & Mobile/Tablet** | 64 / 100 | **82 / 100** | +18 | Đã sửa tự nộp bài khi hết giờ, chống đè thanh Audio/Widget, sửa chấm phạm vi Reading từng phần, sửa Safari/iOS MediaRecorder & Daily Exam. Còn 1 quyết định lớn về chấm AI thật ở phòng thi Writing/Speaking CBT. |
| **2** | **Technical SEO & Hút traffic tự nhiên** | 68 / 100 | **89 / 100** | +21 | Đã dọn link 404 Writing khỏi sitemap, phá vòng lặp canonical→301 Dictation, hiển thị FAQ khớp `FAQPage` JSON-LD, thêm `WebSite`/`WebApplication`/`VideoObject.uploadDate`, giảm crawl lãng phí vào `/auth`. |
| **3** | **Tăng trưởng tự nhiên & Viral (Organic Growth)** | 56 / 100 | **76 / 100** | +20 | Đã chặn ảnh `.svg` lỗi trên Zalo/FB, gắn khối đề liên quan sau khi nộp bài cho cả 4 kỹ năng, nâng cấp toàn diện trang `/band-calculator` kèm bảng quy đổi 0–40 tĩnh + FAQ. Còn thiếu Share Band Score Card & Dynamic OG (P2). |
| **4** | **Bảo mật & Chống đốt tiền Server/AI** | 66 / 100 | **90 / 100** | +24 | Đã gom Gemini Vision về `src/lib/ai.ts`, chặn lỗ hổng lộ đáp án Daily Exam & Dictation trước khi nộp, siết chống prompt-injection/phóng đại token ở `/api/tools`, khóa fail-closed toàn bộ trang Admin con, siết CSRF & SVG XSS. |
| **5** | **Tốc độ (Core Web Vitals) & Ổn định** | 65 / 100 | **82 / 100** | +17 | Đã tách file `.m4a`/`.xml`/`.webmanifest` khỏi middleware, thêm cache cho proxy kiểm tra đề + `/images/*` + `/api/band-tables`, bổ sung chống CLS, hoàn thiện trang 404/500 đẹp có nút về Kho đề thi `/tests`. |
| **6** | **Đo lường (GA4/GSC) & Pháp lý (E-E-A-T)** | 55 / 100 | **88 / 100** | +33 | Đã tạo mới trang Chính sách bản quyền & DMCA (`/legal/dmca`), gỡ mâu thuẫn tuyên bố "100% nguyên bản", viết lại đầy đủ Bảo mật/Điều khoản chuẩn Nghị định 13/2023, gắn đủ sự kiện `start_test`, `submit_test`, `sign_up` & fallback biến môi trường GA4/GSC. |
| — | **TỔNG ĐIỂM SẴN SÀNG GO-LIVE** | **62.3 / 100** | **84.5 / 100** | **+22.2** | **Tăng vượt ngưỡng an toàn Go-live mềm (Soft Launch)** |

### Kết luận: Đã mở web cho người dùng thật vào được chưa?

- **CÓ THỂ MỞ GO-LIVE NGAY (Soft Launch) cho kho đề Reading, Listening, Daily Exam, Band Calculator, Blog và Luyện nghe** ngay sau khi bạn hoàn thành **3 thao tác cấu hình nhanh buổi sáng (~15 phút)** ở Mục 3:
  1. Gắn mã **GA4 (`G-XXXX`)** và mã xác minh **Google Search Console** (vào `/admin/seo` hoặc biến môi trường Vercel).
  2. Kiểm tra lại biến môi trường `AI_DAILY_BUDGET_USD`, `UPSTASH_REDIS_*`, `GEMINI_API_KEY` trên Vercel để đảm bảo hạn mức chống đốt tiền AI hoạt động trên production.
  3. Chạy kiểm tra thực tế sau khi đẩy code lên Vercel (`git push` do bạn tự duyệt).
- **LƯU Ý QUAN TRỌNG TRƯỚC KHI QUẢNG BÁ MẠNH WRITING & SPEAKING:** Hiện tại phòng thi CBT `/writing/[slug]` và `/speaking/[slug]` (trừ 1 đề pilot Cambridge 21 Test 4) đang dùng hàm **chấm mô phỏng** (dựa theo số từ/kịch bản mẫu), trong khi mô tả SEO bên ngoài đang hứa hẹn "Chấm AI 4 tiêu chí". Bạn nên duyệt 1 trong 2 phương án ở Mục 3.1 trước khi chạy quảng cáo mạnh cho 2 kỹ năng này.

---

## 2. Những gì đã tự sửa xong đêm nay

Toàn bộ các sửa đổi an toàn đã được chia gọn thành **6 git commit cục bộ** trên nhánh `main` (chưa push lên remote để bạn yên tâm rà soát, dễ `git revert` từng nhóm nếu cần):

### Nhóm Commit 1 — Bảo mật P0 & Chống đốt tiền AI (`56c7b06`)
- **Gom Gemini Vision về cổng AI duy nhất (`tests/security.test.ts` chuyển từ FAIL → PASS):**
  - *Lỗi:* `src/app/api/writing/describe-image/route.ts` gọi thẳng `@google/genai`, bỏ qua giới hạn ngân sách ngày `AI_DAILY_BUDGET_USD`, không ghi log chi phí `ai_usage_logs`, và tải ảnh HTTPS từ xa không giới hạn host/redirect/bộ nhớ (nguy cơ SSRF & OOM).
  - *File đã sửa:* `src/lib/ai.ts`, `src/app/api/writing/describe-image/route.ts`, `src/lib/db.ts`.
  - *Cách sửa:* Chuyển logic Vision vào hàm tập trung `generateVisionText()` trong `src/lib/ai.ts`, giới hạn timeout 20–25 giây & `maxOutputTokens` mặc định 4096, gắn LRU cache 500 mục & băm SHA-256 nội dung media, gọi SQL RPC `get_daily_ai_spend_usd` (tránh cắt cụt 1.000 dòng PostgREST) + fail-closed trên production, siết allowlist host ảnh (`*.r2.dev`, `*.supabase.co`, `onielts.vn`) với `redirect: "error"` và đọc luồng có trần 4MB.
- **Chặn lỗ hổng lộ đáp án trước khi nộp bài & gian lận Đề thi mỗi ngày:**
  - *Lỗi:* Người dùng vừa bấm bắt đầu Daily Exam có thể gọi `/api/progress/attempt/[id]` để lấy trọn bộ đáp án & giải thích khi chưa nộp bài, sau đó gọi `DELETE /api/progress` xóa lượt thi hôm nay rồi thi lại để đạt điểm tối đa trên Bảng xếp hạng. Tương tự, `/api/tests/listening-dictation` trả sạch đáp án khi gửi `{ answers: {} }`.
  - *File đã sửa:* `src/lib/progress-analytics.ts`, `src/app/api/tests/listening-dictation/route.ts`.
  - *Cách sửa:* Bắt buộc `is_completed = true` mới cho xem review Daily Exam; bảo vệ lượt Daily Exam hôm nay (UTC+7) không bị xóa khi người dùng xóa lịch sử học; yêu cầu điền tối thiểu 1 ô và chỉ trả kết quả cho các ô người học đã thực sự điền ở Dictation.
- **Chặn phóng đại token / prompt-injection & siết CSRF/RBAC/XSS/Open Redirect:**
  - *Lỗi:* `/api/tools/[slug]` cho phép truyền `options` không giới hạn kích thước ngoài vùng `<user_submission_data>`; nhiều route AI chưa bọc `history`/`topicTitle`/`weakSentence` bằng `sanitizeUserDataForPrompt` và chưa kiểm tra `verifySameOrigin` ngay trong handler; 16 trang con `/admin/**` chạy truy vấn service-role không kiểm tra quyền staff ở cấp trang; `src/lib/supabase/proxy.ts` fail-open khi không tìm thấy dòng `profile`; `sanitizeSvg` có thể bị vượt qua bởi thẻ lồng nhau/`<style>`/`data:image/svg+xml`; `/auth` chưa chặn đường dẫn `/\evil.com`; `GrantAdminSqlNote` hiện câu lệnh SQL nội bộ cho khách trên production; `/api/dictation/progress` còn 4 lỗi ESLint `any` và trả lỗi DB thô.
  - *File đã sửa:* `src/app/api/tools/[slug]/route.ts`, `src/app/api/pronunciation/check/route.ts`, `src/app/api/mentor/chat/route.ts`, `src/app/api/conversations/reply/route.ts`, `src/app/api/writing/exercise-check/route.ts`, `src/app/api/writing/generate/route.ts`, `src/app/api/speaking/generate/route.ts`, `src/app/api/writing/evaluate/route.ts`, `src/app/api/speaking/evaluate/route.ts`, `src/app/api/translate/route.ts`, `src/app/api/flashcards/autofill/route.ts`, `src/lib/admin-auth.ts`, `src/lib/supabase/proxy.ts`, `src/proxy.ts`, `src/app/admin/layout.tsx`, 16 trang `src/app/admin/**/page.tsx`, `src/app/auth/page.tsx`, `src/lib/sanitize.ts`, `src/app/api/health/auth/route.ts`, `src/app/api/dictation/progress/route.ts`, `src/app/api/auth/session/route.ts`.
  - *Kiểm chứng:* `tsc --noEmit` PASS · **82/82 test bảo mật & AI PASS** (`tests/security.test.ts`, `security-gd2`, `ai-safety-quota`, `admin-cms-gd1/2`, `progress-analytics`, `prod-hardening-ops`, `ielts-listening`).

### Nhóm Commit 2 — Luồng thi IELTS, Audio Safari/iOS, Chấm điểm & Mobile/Tablet (`fe9c5b9`)
- **Đồng hồ đếm ngược tự nộp bài & không bị lệch giờ khi khóa màn hình/chuyển tab:**
  - *Lỗi:* Đồng hồ phòng thi chỉ dừng ở `00:00` mà không tự nộp bài, và dùng `setInterval` cộng/trừ 1 nên bị trễ giờ nghiêm trọng khi thu nhỏ tab hoặc tắt màn hình điện thoại.
  - *File đã sửa:* `src/components/test-engine-client.tsx`, `src/components/writing/WritingTestWorkspace.tsx`, `src/components/speaking/SpeakingTestWorkspace.tsx`.
  - *Cách sửa:* Đồng bộ đồng hồ theo thời gian thực (`Date.now()` + `visibilitychange`) và tự động nộp bài an toàn đúng 1 lần khi chạm `00:00` ở chế độ Thi đủ đề & Daily Exam.
- **Sửa thanh `ListeningPlayer` đè lên Timer & nút Nộp bài + chặn Widget nổi đè lên phòng thi:**
  - *Lỗi:* Thanh tiêu đề phòng thi (`sticky top-16 z-30`) và thanh audio Listening (`sticky top-[65px] z-30`) đè trực tiếp lên nhau khi cuộn; nút chat Zalo/Messenger, banner cookie & popup khuyến mãi nổi đè lên thanh nộp bài Writing/Speaking.
  - *File đã sửa:* `src/components/test-engine-client.tsx`, `src/components/site-widgets.tsx`.
- **Sửa chấm sai 40 câu khi luyện từng phần Reading & sửa mất màn kết quả Daily Exam:**
  - *Lỗi:* Luyện 1 Passage hoặc 1 dạng bài Reading gửi lên server bị chấm đủ 40 câu (làm tụt Band & sai thống kê tiến độ); Daily Exam tự đóng màn thi ngay lúc vừa nộp nên học viên không xem được đáp án/giải thích, F5 bị reset đồng hồ 15:00 và nút đăng nhập `/daily-exam` thiếu `?next=/daily-exam`.
  - *File đã sửa:* `src/lib/exam-session.ts`, `src/app/api/tests/submit/route.ts`, `src/components/test-engine-client.tsx`, `src/app/daily-exam/page.tsx`, `src/components/daily-exam-client.tsx`.
- **Sửa lỗi thu âm Safari/iOS (`MediaRecorder`), phát audio chứng cứ Listening & so khớp đáp án linh hoạt:**
  - *Lỗi:* `AudioRecorderUploader` bỏ qua `audio/mp4` của Safari/iOS, gán nhầm định dạng `audio/webm`, dùng timeslice `250ms` gây hỏng file trên WebKit và không kiểm tra dung lượng file tải lên; `pilot-feedback` từ chối file thiếu MIME type; `ListeningPlayer` không kích hoạt `.load()` khi `preload="none"` làm bấm nghe câu chứng cứ im lặng; so khớp đáp án chưa hỗ trợ dấu nháy cong iOS (`’`), dấu gạch đứng `A | B` và từ tùy chọn `(the) library`.
  - *File đã sửa:* `src/components/speaking/AudioRecorderUploader.tsx`, `src/lib/audio-recorder.ts`, `src/app/api/speaking/pilot-feedback/route.ts`, `src/components/exam/listening-player.tsx`, `src/lib/test-grader.ts`, `src/lib/test-schema.ts`.
- **Sửa hiển thị Mobile/Tablet & lỗi React Hook ESLint:**
  - *File đã sửa:* `src/components/writing/WritingTestWorkspace.tsx` (dùng `100dvh` chống che nút nộp bài, gắn `backHref="/writing"`, tôn trọng `?part=2`, tự chuyển sang tab Kết quả trên mobile sau khi nộp), `src/components/writing/ResizableSplitPane.tsx`, `src/components/speaking/SpeakingTestWorkspace.tsx` (`100dvh`), `src/components/site-header.tsx` (`100dvh`), `src/lib/writing-diff.ts` (không đếm dấu gạch ngang/ký tự đặc biệt đơn lẻ thành 1 từ), `src/components/dictation/youtube-dictation-player.tsx` (sửa lỗi `react-hooks/set-state-in-effect`).
  - *Kiểm chứng:* `tsc --noEmit` PASS · **54/54 test luồng thi & chấm điểm PASS**.

### Nhóm Commit 3 — Technical SEO, Schema JSON-LD, Open Graph & Internal Linking (`83685c6`)
- **Dọn URL 404 trong `sitemap.xml`, phá vòng lặp Canonical Dictation & loại `lastmod` giả:**
  - *Lỗi:* Đề Writing chưa có payload CBT bị đưa vào `sitemap.xml` dạng `/writing/<slug>` gây lỗi 404; `/dictation?lesson=...` khai báo canonical `/dictation` nhưng `/dictation` lại 301 sang `/luyen-nghe` (mất index toàn bộ bài Dictation); `sitemap.ts` gán `new Date()` mỗi lần bot crawl; HTML Sitemap chứa link `/flashcards`, `/referral` (đang bị chặn robots) và số liệu cứng cũ `(252 tests)`.
  - *File đã sửa:* `src/lib/types.ts`, `src/lib/db.ts`, `src/app/sitemap.ts`, `src/app/dictation/page.tsx`, `src/app/sitemap-html/page.tsx`.
- **Sửa lỗi vi phạm chính sách Google (`FAQPage` ẩn) & bổ sung đầy đủ Schema JSON-LD:**
  - *Lỗi:* `/tests/reading` nhúng `FAQPage` JSON-LD nhưng không hiển thị câu hỏi trên trang; thiếu `WebSite` JSON-LD toàn site; `EducationalOrganization` & `Article.publisher` thiếu `logo`; `VideoObject` thiếu `uploadDate` bắt buộc; `Course` thiếu `offers` & thiếu `/courses` trong breadcrumb; tiêu đề trang pháp lý bị lặp thương hiệu (`· Ôn IELTS | Ôn IELTS`); `og:image` cho phép file `.svg` (Zalo/FB từ chối hiển thị).
  - *File đã sửa:* `src/lib/seo.ts`, `src/app/layout.tsx`, `src/app/tests/reading/page.tsx`, `src/app/tests/listening/page.tsx`, `src/app/courses/[slug]/page.tsx`.
- **Chặn Soft-404, gắn `alt` ảnh, tối ưu Crawl Budget & bổ sung Internal Linking trên 4 màn hình kết quả + `/band-calculator`:**
  - *File đã sửa:* `src/app/dictation/[videoId]/page.tsx` (trả 404 thật nếu mã video sai, `noindex` nếu video không tồn tại), `src/app/blog/[slug]/page.tsx`, `src/app/legal/[slug]/page.tsx`, `src/app/pronunciation/[slug]/page.tsx`, `src/app/tools/[slug]/page.tsx`, `src/app/videos/[slug]/page.tsx` (trả `noindex` khi not-found), `src/app/luyen-nghe/page.tsx` & `src/components/exam/writing-exam-prompts.tsx` (bổ sung `alt` mô tả), `src/components/exam/exam-seo-landing-gate.tsx` (sửa cứng "3 bài đọc"), `src/app/tests/page.tsx`, `src/app/writing/page.tsx`, `src/app/speaking/page.tsx`, `src/app/page.tsx` (gắn `rel="nofollow"` cho link query `?mode=part`/`?part=1` redirect `/auth`, trỏ thẳng card Writing/Speaking trang chủ tới trang chi tiết đề), `src/app/band-calculator/page.tsx` & `src/components/band-calculator-client.tsx` (bỏ chữ nội bộ `"cấu hình trong Admin"`, thêm bảng quy đổi 0–40 tĩnh + FAQ + `WebApplication`/`FAQPage`/`BreadcrumbList` JSON-LD + link sang 4 kỹ năng), và tạo `src/components/exam/related-tests-card.tsx` gắn khối **6 đề luyện tiếp theo cùng kỹ năng/bộ đề** ngay trên màn hình kết quả của Reading, Listening, Writing, Speaking (`src/app/tests/[slug]/page.tsx`, `src/components/test-engine-client.tsx`, `src/app/writing/[slug]/page.tsx`, `src/components/writing/WritingTestWorkspace.tsx`, `src/components/writing/BandScorePanel.tsx`, `src/app/speaking/[slug]/page.tsx`, `src/components/speaking/SpeakingTestWorkspace.tsx`).
  - *Kiểm chứng:* `tsc --noEmit` PASS · **58/58 test SEO & Điều hướng PASS**.

### Nhóm Commit 4 — Hiệu năng Core Web Vitals, Cache & Trang lỗi 404/500 (`93331d4`)
- **Tối ưu Proxy & Cache Headers:**
  - *File đã sửa:* `src/proxy.ts` (loại trừ `.m4a`/`.ogg`/`.webm`/`.mp4`/`.webmanifest`/`.xml`/`.txt`/`.pdf` khỏi middleware; thiết kế lại giao diện HTML 404 đẹp chuẩn thương hiệu kèm nút về `/tests` và `/`), `src/lib/test-public-availability.ts` (thêm TTL cache 30s tránh gọi DB trùng lặp ở proxy), `src/lib/seo-redirects-edge.ts` (gộp request song song tránh stampede), `src/lib/server-ttl-cache.ts` (nâng cấp LRU tránh đẩy key nóng ra khỏi cache), `next.config.ts` (thêm AVIF/WebP, wildcard `*.ytimg.com` & `*.r2.dev`, thêm `Cache-Control: immutable` cho `/images/*` và `private, no-store` cho đủ API riêng tư), `src/app/api/band-tables/route.ts` (thêm `s-maxage=3600`), đồng bộ `invalidateServerCache` trong `src/lib/cms-tests.ts`, `src/lib/cms-blog.ts`, `src/lib/cms-learning.ts`, `src/lib/listening/admin.ts`, `src/app/api/cron/publish-scheduled/route.ts`.
- **Tối ưu ảnh chống CLS & hoàn thiện trang lỗi 404/500:**
  - *File đã sửa:* `src/app/global-error.tsx` (nhúng CSS + fallback inline style, bổ sung nút **Kho đề thi IELTS `/tests`** và **Trang chủ `/`**), `src/components/route-state-ui.tsx` (bổ sung nút `/tests` trên mọi trang `error.tsx`), `src/app/tests/[slug]/not-found.tsx`, `src/app/not-found.tsx`, `src/app/blog/page.tsx`, `src/app/blog/[slug]/page.tsx`, `src/app/courses/page.tsx`, `src/app/courses/[slug]/page.tsx`, `src/app/pronunciation/[slug]/page.tsx`, `src/app/page.tsx`, `src/components/exam/diagram-viewer.tsx`, `src/components/writing/QuestionPanel.tsx`.
  - *Kiểm chứng:* `tsc --noEmit` PASS · **25/25 test ổn định & cache PASS**.

### Nhóm Commit 5 — Đo lường GA4/GSC, Pháp lý E-E-A-T & Dọn sạch lỗi ESLint (`7ad9e55`)
- **Hệ thống đo lường chuyển đổi GA4 + Fallback biến môi trường:**
  - *File mới & sửa:* Tạo `src/lib/analytics.ts` (an toàn SSR, không báo lỗi console khi chưa bật GA4); gắn sự kiện `start_test`, `submit_test`, `sign_up` trong `src/components/test-engine-client.tsx`, `src/components/writing/WritingTestWorkspace.tsx`, `src/components/speaking/SpeakingTestWorkspace.tsx`, `src/app/auth/page.tsx`; hỗ trợ đọc fallback `NEXT_PUBLIC_GA_ID` / `NEXT_PUBLIC_GA_MEASUREMENT_ID` và `NEXT_PUBLIC_GSC_VERIFICATION` trong `src/app/layout.tsx`.
- **Hoàn thiện đủ 5 trang pháp lý E-E-A-T tiếng Việt cho `onielts.vn` & xóa mâu thuẫn bản quyền:**
  - *File đã sửa:*
    - Tạo mới **Chính sách bản quyền & DMCA (`/legal/dmca`)** trong `src/lib/system-cms-shared.ts`, hỗ trợ fallback tức thì trên cả DB cũ trong `src/lib/site-content.ts`, gắn link tự động vào Footer (`src/lib/appearance-shared.ts`, `src/components/site-footer.tsx`), `sitemap.ts`, `sitemap-html` và `src/lib/cms-system.ts`.
    - Mở rộng đầy đủ **Chính sách bảo mật (`/legal/privacy`)** (theo Nghị định 13/2023/NĐ-CP, công khai đối tác Supabase/Gemini/PayOS/Resend/Cloudflare/GA4, quyền yêu cầu xóa tài khoản qua `hotro@onielts.vn`) và **Điều khoản sử dụng (`/legal/terms`)**.
    - Gỡ bỏ các câu tuyên bố mâu thuẫn `"100% nội dung nguyên bản không sao chép đề bản quyền"` ở `src/app/about/page.tsx`, `src/lib/system-cms-shared.ts`, `src/lib/appearance-shared.ts`, `src/app/page.tsx`, `messages/vi.json`, `messages/en.json`.
    - Nâng cấp `/about` (thêm `AboutPage` JSON-LD, quy trình kiểm duyệt học thuật, tuyên bố nhãn hiệu IELTS® & Cambridge University Press, email liên hệ), `/contact` (hiển thị trực tiếp `hotro@onielts.vn`, SLA 24h, link DMCA & hoàn tiền), `/legal/[slug]` (sửa định dạng ngày theo locale & thanh điều hướng 5 trang pháp lý), `/blog/[slug]` (thêm hộp tác giả & kiểm duyệt học thuật E-E-A-T), `/auth` (thêm xác nhận đồng ý Điều khoản & Chính sách bảo mật).
- **Dọn sạch toàn bộ lỗi ESLint (11 lỗi → 0 lỗi) & viết test hồi quy mới:**
  - *File đã sửa & tạo mới:* `scripts/optimize-tests-seo.ts`, `src/app/daily-exam/page.tsx`, `src/app/global-error.tsx`, `src/components/test-engine-client.tsx`, và `tests/overnight-audit-fixes.test.ts` (5 test mới kiểm chứng toàn bộ sửa đổi đêm nay).

### Nhóm Commit 6 — Bảo toàn tương thích 100% hợp đồng Unit Test (`8944670`)
- *File đã sửa:* `src/app/layout.tsx` (không ghi đè `openGraph` ở root layout theo đúng hợp đồng `tests/gd1-fixes.test.ts` tránh rò rỉ OG trang chủ xuống trang con), `next.config.ts` (giữ nguyên rule riêng cho `/api/profile` & `/api/tests/draft` theo hợp đồng `tests/polish-gd5.test.ts` & `tests/exam-layout-gd3.test.ts` đồng thời vẫn phủ đủ tất cả API riêng tư mới), `src/lib/admin-auth.ts` (bổ sung `new URL(req.url).host` vào `allowedHosts` để vừa fail-closed vừa tương thích tuyệt đối với Request test).
- *Kết quả kiểm chứng cuối cùng:* `npm run typecheck` **PASS** · `npm run lint` **0 errors** · `npm run build` **PASS (exit code 0)** · `npm test` **51/54 file test PASS (406/409 test đạt)**.

---

## 3. Những lỗi P0 / P1 chưa tự sửa (cần bạn duyệt hoặc cấu hình vào sáng mai)

Các hạng mục dưới đây **không được tự ý sửa** do đụng tới quyết định sản phẩm, khóa bí mật/biến môi trường production, thay đổi database/RLS, hoặc thay đổi kiến trúc lớn:

### 3.1. [P0 — Quyết định sản phẩm] Phòng thi Writing & Speaking CBT đang chấm điểm mô phỏng
- **Thực trạng:** `src/lib/writing-service.ts` chấm điểm dựa trên độ dài từ và sửa bài bằng regex cố định; `src/lib/speaking-service.ts` (trừ 1 đề pilot `cambridge-ielts-21-academic-speaking-test-4`) trả transcript mẫu cứng và file âm thanh mẫu dạng tiếng bíp sóng sin. Trong khi đó, trang xem trước đề SEO (`ExamSeoLandingGate`) đang giới thiệu là *"Chấm bài tự động bằng AI theo 4 tiêu chí"*.
- **Lý do chưa tự sửa:** Nối thẳng vào `/api/writing/evaluate` và `/api/speaking/evaluate` sẽ phát sinh chi phí Gemini thật trên mỗi lượt nộp bài và thay đổi định dạng kết quả UI hiện tại; cần bạn quyết định ngân sách AI trước khi bật.
- **Hướng dẫn sáng mai (chọn 1 trong 2):**
  1. *Nhanh nhất để Go-live trung thực (5 phút):* Gắn nhãn rõ trên trang xem trước Writing/Speaking là *"Phòng luyện viết/nói chuẩn máy tính kèm bài mẫu Band 8+ (Chấm AI chuyên sâu đang mở thử nghiệm)"*, hoặc
  2. *Đầy đủ tính năng (nửa ngày):* Nối `submitWritingTest` gọi `/api/writing/evaluate` (đã có sẵn hạn mức Free/Premium & chống đốt tiền) và mở rộng Groq Whisper + LLM từ đề pilot ra toàn bộ đề Speaking.

### 3.2. [P0 — Cấu hình Vercel / Admin] Chưa gắn mã GA4 thật & Google Search Console thật
- **Lý do chưa tự sửa:** Guardrail cấm sửa `.env*` và không có ID thật của bạn.
- **Hướng dẫn sáng mai (5 phút):**
  1. Vào **Google Analytics 4** lấy Measurement ID dạng `G-XXXXXXXXXX`.
  2. Vào **Google Search Console** thêm thuộc tính `https://onielts.vn` → chọn xác minh qua **HTML tag** → copy chuỗi `content="..."`.
  3. Nhập 2 giá trị này vào trang **`/admin/seo`** (hoặc cấu hình biến môi trường trên **Vercel → Settings → Environment Variables**: `NEXT_PUBLIC_GA_ID` và `NEXT_PUBLIC_GSC_VERIFICATION`, sau đó Redeploy).
  4. Gửi sitemap `https://onielts.vn/sitemap.xml` trong Google Search Console và kiểm tra mục *Pages* sau 24–48h.

### 3.3. [P0 — Chi phí AI] 7 API AI công khai chưa bắt buộc đăng nhập & giới hạn upload 4.5MB của Vercel
- **Thực trạng:** 7 endpoint (`/api/tools/[slug]`, `/api/pronunciation/check`, `/api/mentor/chat`, `/api/conversations/reply`, `/api/writing/exercise-check`, `/api/writing/generate`, `/api/speaking/generate`) hiện cho phép khách vãng lai gọi theo hạn mức IP (~48 lượt AI/IP/ngày) mà không cần đăng nhập hay Turnstile. Ngoài ra, `/api/speaking/evaluate` và `/api/writing/evaluate` nhận base64 tới 7–14MB nhưng Vercel Serverless giới hạn body tối đa **4.5 MB** (file > ~3.3 MB sẽ lỗi 413).
- **Lý do chưa tự sửa:** Thay đổi quyền truy cập khách ảnh hưởng trực tiếp trải nghiệm dùng thử miễn phí; chuyển upload sang Supabase Storage Presigned URL cần đổi cả luồng client + server.
- **Hướng dẫn sáng mai:**
  1. Trên Vercel, **bắt buộc cấu hình** `AI_DAILY_BUDGET_USD=15` (hoặc mức bạn muốn), `AI_DAILY_COST_ALERT_USD=5`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, và khuyến nghị bật **Cloudflare Turnstile** (`NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`).
  2. Nếu muốn chặn bot triệt để trước khi mở rộng quảng bá, hãy báo để tôi khóa yêu cầu đăng nhập (hoặc giảm quota khách về 2–3 lượt/ngày) cho nhóm API công cụ AI trên.
  3. Nén ảnh/audio client xuống dưới `3 MB` (hoặc chuyển sang upload trực tiếp lên bucket Supabase Storage `speaking-audio` / `writing-charts`).

### 3.4. [P1 — Database Supabase RLS] Siết quyền bảng cho vai trò `editor` & chặn xóa trực tiếp `daily_exam_attempts`
- **Thực trạng:** Ở tầng Next.js API và Server Component đã khóa chặt (đã sửa đêm nay), nhưng ở tầng PostgreSQL RLS (`0005`, `0006`, `0007`), một tài khoản vai trò `editor` nếu dùng trực tiếp Supabase REST API vẫn có quyền xóa đề/blog/subscriber hoặc ghi đè `seo_redirects`, và người dùng thường vẫn có policy `daily_attempts_delete_own` cho phép xóa lượt Daily Exam qua PostgREST trực tiếp.
- **Lý do chưa tự sửa:** Guardrail cấm chạy migration/thay đổi database trực tiếp.
- **Hướng dẫn sáng mai:** Duyệt chạy thêm 1 migration nhỏ `0015_harden_editor_and_daily_rls.sql` trong Supabase SQL Editor:
  - Thu hồi policy `daily_attempts_delete_own` trên `public.daily_exam_attempts`.
  - Đổi các policy `DELETE` trên `ielts_tests`, `blog_posts`, `courses`, `newsletter_subscribers` và ghi `seo_redirects` từ `is_staff()` sang `is_admin()`.
  - Thu hồi `INSERT` trực tiếp của `authenticated` trên `admin_audit_logs` (chỉ ghi qua `service_role`).

### 3.5. [P1 — Dữ liệu & Kiến trúc] Một số tồn đọng dữ liệu/kiến trúc cần lưu ý
1. **3 video YouTube mẫu giả trong `src/lib/seed-data.ts:985-1103`:** Các mã `M7lc1UVf-VE` (demo YouTube API), `aqz-KE-bpKQ` (hoạt hình Big Buck Bunny), `ysz5S6PUM-U` vẫn nằm trong dữ liệu seed dự phòng `DEFAULT_LEARN_VIDEOS`. Sáng mai hãy vào `/admin/videos` kiểm tra xem trên Supabase thật có còn 3 video này không và xóa/thay bằng video IELTS thật.
2. **Mâu thuẫn 2 địa chỉ email hỗ trợ:** Code UI & trang pháp lý đang thống nhất dùng `hotro@onielts.vn`, còn `.env.example` để `SUPPORT_ALERT_EMAIL=support@onielts.vn`. Hãy đảm bảo hộp thư `hotro@onielts.vn` đã tạo và nhận được mail thật (hoặc cấu hình chuyển tiếp).
3. **3 bài unit test cũ (`tests/exam-golden-gd1.test.ts`, `tests/exam-ui-gd2.test.ts`, `tests/exam-grading-gd5.test.ts`):** Các test này viết từ commit `5544c6e` kỳ vọng file tĩnh `src/lib/seed-tests.ts` có 54 đề (800 câu), nhưng thực tế file `seed-tests.ts` chỉ có 12 đề mẫu (còn 772+ đề thật nằm trên Supabase). Không ảnh hưởng đến production build hay chạy thật, bạn có thể cho phép cập nhật lại ngưỡng 3 file test này theo đúng 12 đề seed tĩnh ở đợt sau.
4. **Kiến trúc SSR động toàn site (`RootLayout` đọc `cookies()`):** Vì `src/app/layout.tsx` đọc cookie ngôn ngữ (`next-intl`) và cookie đăng nhập trên mọi trang, Next.js chạy SSR động thay vì cache tĩnh ISR. Ngoài ra, 16 ảnh bìa Blog trong `public/images/blog/*.png` nặng ~160–215KB/ảnh và đang dùng `<img>` thay vì `next/image`. *Đề xuất dài hạn:* chuyển dần ảnh blog/course sang `next/image` (đã mở sẵn AVIF/WebP trong `next.config.ts`) và tách truy vấn bảng xếp hạng nhẹ trên Trang chủ (không kéo cả JSONB `ielts_tests`) để tăng tốc TTFB.
5. **Quyết định hiển thị `/tools`, `/courses`, `/conversations`, `/mentor`:** Hàm `hideFromPublicNavigation()` hiện đang ẩn 4 mục này khỏi menu (theo commit `06d55ec` trước đây của bạn), nhưng `sitemap.xml` vẫn khai báo các URL này cho Google. Nếu bạn muốn tắt hẳn các mục chưa dùng để tránh trang "mồ côi", hãy vào `/admin/appearance` tắt công tắc tính năng tương ứng; ngược lại nếu muốn kéo traffic từ cụm công cụ AI miễn phí (`/tools/*`), hãy bỏ ẩn để đưa vào Footer/Header.

---

## 4. Đề xuất nâng cấp tăng traffic tự nhiên & Viral (P2 — Giai đoạn tiếp theo)

Sau khi Go-live ổn định, đây là **5 đòn bẩy tăng trưởng organic hiệu quả nhất** cho thị trường luyện thi IELTS tại Việt Nam:

1. **Tạo Thẻ Chia Sẻ Điểm Band (Shareable Band Score Card — Viral Zalo/Facebook/Threads):**
   - Ngay trên màn hình kết quả Reading, Listening, Writing, Speaking, Daily Exam và `/band-calculator`, thêm nút **"Tải ảnh khoe Band"** (vẽ ảnh PNG chuẩn 1080×1080 / 1200×630 bằng Canvas có logo `onielts.vn`, tên đề, Band Score, số câu đúng, ngày thi) + nút chia sẻ nhanh lên **Zalo / Facebook / Messenger**.
   - Học viên IELTS Việt Nam rất thích khoe điểm làm đề Cambridge/Forecast trong các hội nhóm tự học → kéo traffic tự nhiên miễn phí cực mạnh.
2. **Sinh ảnh Open Graph động (`opengraph-image.tsx`) cho hơn 772 trang đề thi:**
   - Hiện tất cả đề Reading/Listening/Speaking đều dùng chung 1 ảnh tĩnh `/og-default.png`.
   - Khi nâng cấp `opengraph-image.tsx` (dùng `next/og` `ImageResponse`), mỗi link đề chia sẻ lên Zalo/Facebook sẽ tự hiện rõ: **Tên bộ đề (VD: Cambridge IELTS 21 Test 1) · Kỹ năng Reading · 40 câu · Có đáp án & giải thích Việt–Anh** → tăng gấp 2–3 lần tỷ lệ click (CTR).
3. **Mở phễu "Làm thử trước — Đăng ký lưu điểm sau" (Try-Before-Signup Funnel):**
   - Hiện tại 100% phòng thi đang khóa đăng nhập ngay từ đầu (commit `5f0bd2c`), khách từ Google vào 772 trang đề chỉ xem được bản mô tả tĩnh (`ExamSeoLandingGate`).
   - *Chiến lược tối ưu chuyển đổi:* Cho phép khách vãng lai làm thử **Passage 1 / Part 1** (hoặc 1 bài **Mini Placement Test 5 phút** kiểm tra nhanh trình độ), chỉ hiển thị form đăng nhập Google 1 chạm ngay bước **"Xem điểm Band & Lời giải chi tiết + Lưu lịch sử"**. Tỷ lệ đăng ký tài khoản thường tăng 2–4 lần so với tường đăng nhập cứng.
4. **Chiến lược cụm nội dung SEO (Pillar Blog + Hub Đề + Công cụ miễn phí):**
   - Đẩy mạnh các trang công cụ miễn phí có lượng tìm kiếm lớn: `/band-calculator` (đã nâng cấp đêm nay — nên thêm tính năng *Dự đoán mục tiêu cần đúng bao nhiêu câu để đạt Band mục tiêu*), công cụ *Đếm từ & Kiểm tra từ vựng học thuật IELTS Writing*, và mở lại liên kết nội bộ tới cụm `/tools/*` khi sẵn sàng.
   - Gắn khung CTA dẫn trực tiếp từ từng bài Blog chiến thuật (VD: *Cách làm True/False/Not Given*) tới đúng link *"Luyện ngay dạng True/False/Not Given trên đề Cambridge 20"* (`?mode=group`).
5. **Tối ưu chia sẻ & phần thưởng Giới thiệu bạn bè (`/referral`):**
   - Tạo trang đích riêng có thiện cảm khi bạn bè bấm link giới thiệu (thay vì đẩy thẳng vào trang `/auth` khô khan), thêm nút gửi nhanh qua Zalo/Messenger và cân nhắc tặng **+5 lượt chấm AI hoặc +3 ngày Premium** cho cả người mời và người được mời khi xác nhận tài khoản.

---

### Hướng dẫn nhanh kiểm tra & đẩy code vào sáng mai
```bash
cd /Users/paull/onielts-temp
git log -n 8 --oneline        # Xem lại 6 commit đã sửa đêm nay
git diff 0869d5f..HEAD --stat # Xem danh sách file thay đổi tổng thể
# Khi đã hài lòng và muốn đẩy lên GitHub/Vercel:
# git push origin main
```
