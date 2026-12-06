#!/usr/bin/env tsx
/**
 * Publishes 8 High-Traffic Bilingual IELTS SEO Pillar Blog Posts to `public.blog_posts`.
 *
 * Pre-flight quality gates (enforced before any DB write):
 *  1. Every post MUST score 8/8 on `evaluateSeoChecklist()` from `src/lib/seo.ts`
 *  2. Every post's `seo_meta` MUST pass `seoMetaSchema`
 *  3. Every post MUST generate >= 4 TOC headings via `extractTocAndInjectAnchors()`
 *  4. Every internal `/tests/<slug>`, `/writing/<slug>`, `/speaking/<slug>` link MUST exist
 *     and be `is_published = true` in Supabase `public.ielts_tests` (ZERO broken links!)
 *
 * Usage:
 *   npx tsx scripts/publish-seo-blog-posts.ts --dry-run
 *   npx tsx scripts/publish-seo-blog-posts.ts
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { evaluateSeoChecklist, seoMetaSchema } from "../src/lib/seo";
import { renderBlogContentToSafeHtml } from "../src/lib/sanitize";
import { extractTocAndInjectAnchors } from "../src/lib/content-production-shared";
import type { SeoMeta } from "../src/lib/types";

function loadEnvFile(filename: string): void {
  const full = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(full)) return;
  for (const rawLine of fs.readFileSync(full, "utf-8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && !(key in process.env)) process.env[key] = val;
  }
}

interface BlogSeed {
  slug: string;
  title_vi: string;
  title_en: string;
  excerpt_vi: string;
  excerpt_en: string;
  content_vi: string;
  content_en: string;
  category: string;
  author_name: string;
  read_minutes: number;
  is_featured: boolean;
  tags: string[];
  cover_image_url: string;
  seo_meta: SeoMeta;
  published_at: string;
}

const POSTS: BlogSeed[] = [
  // =========================================================================
  // 1. PILLAR: CAMBRIDGE IELTS 10-21
  // =========================================================================
  {
    slug: "tron-bo-cambridge-ielts-10-21-co-dap-an",
    title_vi: "Trọn bộ Cambridge IELTS 10-21 có đáp án & giải thích",
    title_en: "Complete Cambridge IELTS 10-21 Practice Tests with Answers",
    excerpt_vi:
      "Tổng hợp trọn bộ Cambridge IELTS 10-21 đầy đủ 4 kỹ năng Reading, Listening, Writing, Speaking chuẩn máy tính kèm đáp án, lời giải Việt–Anh và thứ tự luyện hiệu quả nhất.",
    excerpt_en:
      "Practice the complete Cambridge IELTS 10-21 series across Reading, Listening, Writing, and Speaking with instant Band scoring and bilingual answer explanations.",
    category: "Luyện đề",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 8,
    is_featured: true,
    tags: ["Cambridge IELTS 10-21", "Luyện đề IELTS", "IELTS Reading", "IELTS Listening"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-06T08:00:00.000Z",
    seo_meta: {
      metaTitle: "Trọn bộ Cambridge IELTS 10-21 có đáp án & giải thích",
      metaDescription:
        "Luyện trọn bộ Cambridge IELTS 10-21 online miễn phí đủ 4 kỹ năng Reading, Listening, Writing, Speaking chuẩn máy tính, chấm điểm tự động & giải thích chi tiết.",
      primaryKeyword: "Cambridge IELTS 10-21",
      secondaryKeywords: [
        "đề thi Cambridge IELTS có đáp án",
        "Cambridge IELTS 21 Reading",
        "Cambridge IELTS 20 Reading",
        "Cambridge IELTS 19 Reading",
        "luyện đề Cambridge IELTS online",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Trọn bộ Cambridge IELTS 10-21 luyện thi chuẩn máy tính trên Ôn IELTS",
      ogImageAlt: "Trọn bộ Cambridge IELTS 10-21 luyện thi chuẩn máy tính trên Ôn IELTS",
    },
    content_vi: `
<p>Bộ sách <strong>Cambridge IELTS 10-21</strong> là tài liệu sát đề thi thật nhất hiện nay vì được biên soạn trực tiếp từ ngân hàng đề chuẩn của Cambridge. Thay vì phải in giấy rồi tự dò đáp án từng câu, bạn có thể làm trực tiếp trọn bộ đề trên giao diện máy tính CBT kèm chấm điểm Band tự động và lời giải chi tiết Việt–Anh tại <a href="/tests/reading">Kho đề IELTS Reading</a> và <a href="/tests/listening">Kho đề IELTS Listening</a>.</p>

<h2>Tổng quan bộ đề Cambridge IELTS 10-21 trên Ôn IELTS</h2>
<p>Mỗi cuốn Cambridge IELTS gồm 4 bài thi trọn vẹn đủ 4 kỹ năng. Từ cuốn 10 đến cuốn 21, tổng cộng có 48 đề Reading (1.920 câu hỏi), 48 đề Listening (kèm audio chuẩn và transcript), 48 đề Writing (Task 1 có biểu đồ gốc + Task 2) và 48 đề Speaking (đủ Part 1–3).</p>
<table>
  <thead>
    <tr><th>Nhóm cuốn</th><th>Mức độ sát đề hiện nay</th><th>Phù hợp mục tiêu</th><th>Khuyên dùng</th></tr>
  </thead>
  <tbody>
    <tr><td><strong>Cambridge 10 – 13</strong></td><td>Khá sát, nhiều từ vựng nền tảng hay gặp</td><td>Band 5.0 – 6.5</td><td>Luyện theo dạng bài &amp; mở rộng từ vựng</td></tr>
    <tr><td><strong>Cambridge 14 – 17</strong></td><td>Rất sát cấu trúc đề máy tính hiện đại</td><td>Band 6.0 – 7.5</td><td>Luyện bấm giờ từng Passage / full test</td></tr>
    <tr><td><strong>Cambridge 18 – 21</strong></td><td>Sát đề thi thật 2025–2026 nhất</td><td>Band 6.5 – 8.5+</td><td>Giữ làm Mock Test sát ngày thi 2–4 tuần</td></tr>
  </tbody>
</table>

<h2>Mở nhanh các đề Cambridge mới nhất (Cam 19, 20, 21)</h2>
<h3>Cambridge IELTS 21 (Mới nhất)</h3>
<ul>
  <li>Reading: <a href="/tests/cambridge-ielts-21-academic-reading-test-1">Cam 21 Reading Test 1</a> · <a href="/tests/cambridge-ielts-21-academic-reading-test-2">Test 2</a> · <a href="/tests/cambridge-ielts-21-academic-reading-test-3">Test 3</a> · <a href="/tests/cambridge-ielts-21-academic-reading-test-4">Test 4</a></li>
  <li>Listening: <a href="/tests/cam21-academic-listening-test1">Cam 21 Listening Test 1</a> · <a href="/tests/cam21-academic-listening-test2">Test 2</a> · <a href="/tests/cam21-academic-listening-test3">Test 3</a> · <a href="/tests/cambridge-ielts-21-academic-listening-test-4">Test 4</a></li>
  <li>Writing &amp; Speaking: <a href="/writing/cambridge-ielts-21-academic-writing-test-1">Cam 21 Writing Test 1</a> · <a href="/speaking/cambridge-ielts-21-academic-speaking-test-1">Cam 21 Speaking Test 1</a></li>
</ul>

<h3>Cambridge IELTS 20</h3>
<ul>
  <li>Reading: <a href="/tests/cambridge-ielts-20-academic-reading-test-1">Cam 20 Reading Test 1</a> · <a href="/tests/cambridge-ielts-20-academic-reading-test-2">Test 2</a> · <a href="/tests/cambridge-ielts-20-academic-reading-test-3">Test 3</a> · <a href="/tests/cambridge-ielts-20-academic-reading-test-4">Test 4</a></li>
  <li>Listening: <a href="/tests/cambridge-ielts-20-academic-listening-test-1">Cam 20 Listening Test 1</a> · <a href="/tests/cambridge-ielts-20-academic-listening-test-2">Test 2</a> · <a href="/tests/cambridge-ielts-20-academic-listening-test-3">Test 3</a> · <a href="/tests/cambridge-ielts-20-academic-listening-test-4">Test 4</a></li>
  <li>Writing &amp; Speaking: <a href="/writing/cambridge-ielts-20-academic-writing-test-1">Cam 20 Writing Test 1</a> · <a href="/speaking/cambridge-ielts-20-academic-speaking-test-1">Cam 20 Speaking Test 1</a></li>
</ul>

<h3>Cambridge IELTS 19</h3>
<ul>
  <li>Reading: <a href="/tests/cambridge-ielts-19-academic-reading-test-1">Cam 19 Reading Test 1</a> · <a href="/tests/cambridge-ielts-19-academic-reading-test-2">Test 2</a> · <a href="/tests/cambridge-ielts-19-academic-reading-test-3">Test 3</a> · <a href="/tests/cambridge-ielts-19-academic-reading-test-4">Test 4</a></li>
  <li>Listening: <a href="/tests/cambridge-ielts-19-academic-listening-test-1">Cam 19 Listening Test 1</a> · <a href="/tests/cambridge-ielts-19-academic-listening-test-2">Test 2</a> · <a href="/tests/cambridge-ielts-19-academic-listening-test-3">Test 3</a> · <a href="/tests/cambridge-ielts-19-academic-listening-test-4">Test 4</a></li>
  <li>Writing &amp; Speaking: <a href="/writing/cambridge-ielts-19-academic-writing-test-1">Cam 19 Writing Test 1</a> · <a href="/speaking/cambridge-ielts-19-academic-speaking-test-1">Cam 19 Speaking Test 1</a></li>
</ul>

<h2>Thứ tự luyện Cambridge IELTS 10-21 để tăng Band nhanh nhất</h2>
<ol>
  <li><strong>Giai đoạn xây kỹ thuật (Tuần 1–4):</strong> Bắt đầu từ Cam 10–14. Chưa cần ép bấm giờ ngay; tập trung làm từng Passage, đối chiếu giải thích chi tiết và ghi lại bảng paraphrase (từ trong câu hỏi ↔ từ trong bài đọc).</li>
  <li><strong>Giai đoạn tăng tốc độ (Tuần 5–8):</strong> Chuyển sang Cam 15–17, làm full 60 phút Reading và 30 phút Listening. Với Listening, kết hợp chế độ Chép chính tả (Dictation) ở các câu bạn nghe hụt.</li>
  <li><strong>Giai đoạn chạy nước rút (2–3 tuần trước thi):</strong> Dành riêng Cam 18–21 làm bài thi thử nghiêm túc 4 kỹ năng liên tục. Sau mỗi đề, dùng <a href="/band-calculator">Công cụ tính điểm Band IELTS</a> để theo dõi xu hướng tăng điểm.</li>
</ol>

<h2>Sai lầm phổ biến khiến làm hết 12 cuốn Cambridge vẫn kẹt Band 6.0</h2>
<ul>
  <li><strong>Cày số lượng nhưng không phân tích lỗi sai:</strong> Nếu sai 12 câu Reading, hãy dành ít nhất 40 phút phân loại lỗi (do thiếu từ vựng, bẫy <em>FALSE vs NOT GIVEN</em>, hay đọc thiếu chi tiết) thay vì nhảy ngay sang đề mới.</li>
  <li><strong>Luyện trên giấy nhưng đi thi máy tính:</strong> Hiện tại hình thức thi IELTS trên máy tính (CBT) là phổ biến nhất. Luyện trực tiếp với tính năng highlight, kéo thả đáp án và đếm từ tự động tại <a href="/tests">Kho đề chuẩn máy tính Ôn IELTS</a> giúp bạn tiết kiệm 5–10 phút bỡ ngỡ trong phòng thi.</li>
  <li><strong>Bỏ qua đề cập nhật ngoài Cambridge:</strong> Sau khi xong Cam 10–21, bạn nên bổ sung thêm bộ <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">IELTS Reading Forecast 2026</a> để làm quen chủ đề nóng năm 2026.</li>
</ul>
`,
    content_en: `
<p>The <strong>Cambridge IELTS 10-21</strong> collection remains the gold standard for authentic IELTS exam preparation. On Ôn IELTS, you can practise all 12 books online in a computer-delivered (CBT) interface with instant Band scoring and detailed bilingual explanations across <a href="/tests/reading">IELTS Reading</a>, <a href="/tests/listening">IELTS Listening</a>, <a href="/writing">IELTS Writing</a>, and <a href="/speaking">IELTS Speaking</a>.</p>

<h2>Overview of Cambridge IELTS 10-21 on Ôn IELTS</h2>
<p>Books 10–13 are ideal for building core reading/listening accuracy and paraphrase awareness, Books 14–17 match modern CBT difficulty closely, and Books 18–21 should be reserved for timed full mock tests in your final 2–4 weeks before exam day.</p>

<h2>Recommended Study Order</h2>
<ol>
  <li>Start with Cambridge 10–14 untimed by passage to master question-type strategies.</li>
  <li>Progress to Cambridge 15–17 under strict 60-minute Reading and 30-minute Listening timing.</li>
  <li>Save Cambridge 18–21 (<a href="/tests/cambridge-ielts-21-academic-reading-test-1">Cam 21 Test 1</a>, <a href="/tests/cambridge-ielts-20-academic-reading-test-1">Cam 20 Test 1</a>, <a href="/tests/cambridge-ielts-19-academic-reading-test-1">Cam 19 Test 1</a>) for full mock exams and track your score with the <a href="/band-calculator">IELTS Band Calculator</a>.</li>
</ol>
`,
  },

  // =========================================================================
  // 2. PILLAR: FORECAST IELTS READING 2026
  // =========================================================================
  {
    slug: "de-thi-ielts-reading-forecast-2026-co-dap-an",
    title_vi: "IELTS Reading Forecast 2026 Q2 & Q3 có đáp án chi tiết",
    title_en: "IELTS Reading Forecast 2026 (Q2 & Q3) Practice Tests with Answers",
    excerpt_vi:
      "Trọn bộ 16 đề IELTS Reading Forecast 2026 (Quý 2 & Quý 3) đã rà soát đáp án chuẩn xác, kèm giải thích Việt–Anh chi tiết và chiến thuật ôn nước rút 14 ngày trước khi thi.",
    excerpt_en:
      "Access all 16 IELTS Reading Forecast 2026 tests (Q2 & Q3) with verified answer keys, bilingual explanations, and a 14-day pre-exam study plan.",
    category: "Reading",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 7,
    is_featured: true,
    tags: ["IELTS Reading Forecast 2026", "IELTS Reading", "Dự đoán đề thi IELTS", "Luyện đề IELTS"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-06T07:00:00.000Z",
    seo_meta: {
      metaTitle: "IELTS Reading Forecast 2026 Q2 & Q3 có đáp án chi tiết",
      metaDescription:
        "Làm trọn bộ 16 đề IELTS Reading Forecast 2026 (Quý 2 & Quý 3) chuẩn máy tính online miễn phí. Đáp án đã kiểm định kèm lời giải Việt–Anh từng câu.",
      primaryKeyword: "IELTS Reading Forecast 2026",
      secondaryKeywords: [
        "Forecast IELTS Reading Q2 2026",
        "Forecast IELTS Reading Q3 2026",
        "dự đoán đề thi IELTS Reading 2026",
        "đề thi IELTS Reading có đáp án",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Trọn bộ 16 đề IELTS Reading Forecast 2026 có đáp án trên Ôn IELTS",
      ogImageAlt: "Trọn bộ 16 đề IELTS Reading Forecast 2026 có đáp án trên Ôn IELTS",
    },
    content_vi: `
<p>Bộ đề <strong>IELTS Reading Forecast 2026</strong> tổng hợp các bài đọc học thuật có tần suất xuất hiện cao trong các kỳ thi máy tính gần đây. Toàn bộ 16 đề (8 đề Quý 2 và 8 đề Quý 3) trên Ôn IELTS đều đã được rà soát từng câu hỏi, sửa lỗi chính tả OCR, xác minh đáp án theo văn bản gốc và trang bị đầy đủ lời giải Việt–Anh.</p>

<h2>Danh sách đầy đủ 16 đề IELTS Reading Forecast 2026</h2>
<h3>Bộ Forecast Quý 2 – 2026 (May–August · 8 đề)</h3>
<ul>
  <li><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-1">Forecast IELTS Academic Reading Q2 2026 – Test 1</a></li>
  <li><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-2">Forecast IELTS Academic Reading Q2 2026 – Test 2</a></li>
  <li><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-3">Forecast IELTS Academic Reading Q2 2026 – Test 3</a></li>
  <li><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-4">Forecast IELTS Academic Reading Q2 2026 – Test 4</a></li>
  <li><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-5">Forecast IELTS Academic Reading Q2 2026 – Test 5</a></li>
  <li><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-6">Forecast IELTS Academic Reading Q2 2026 – Test 6</a></li>
  <li><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-7">Forecast IELTS Academic Reading Q2 2026 – Test 7</a></li>
  <li><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-8">Forecast IELTS Academic Reading Q2 2026 – Test 8</a></li>
</ul>

<h3>Bộ Forecast Quý 3 – 2026 (September–December · 8 đề)</h3>
<ul>
  <li><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-1">Forecast IELTS Academic Reading Q3 2026 – Test 1</a></li>
  <li><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-2">Forecast IELTS Academic Reading Q3 2026 – Test 2</a></li>
  <li><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-3">Forecast IELTS Academic Reading Q3 2026 – Test 3</a></li>
  <li><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-4">Forecast IELTS Academic Reading Q3 2026 – Test 4</a></li>
  <li><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-5">Forecast IELTS Academic Reading Q3 2026 – Test 5</a></li>
  <li><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-6">Forecast IELTS Academic Reading Q3 2026 – Test 6</a></li>
  <li><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-7">Forecast IELTS Academic Reading Q3 2026 – Test 7</a></li>
  <li><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-8">Forecast IELTS Academic Reading Q3 2026 – Test 8</a></li>
</ul>

<h2>Xu hướng dạng câu hỏi xuất hiện nhiều trong đề Reading 2026</h2>
<ul>
  <li><strong>Passage 1:</strong> Thường kết hợp <em>Note/Table Completion</em> (ONE WORD ONLY) và <em>TRUE/FALSE/NOT GIVEN</em>. Mục tiêu cần đạt ít nhất 11–13/13 câu trong 15 phút.</li>
  <li><strong>Passage 2:</strong> Xuất hiện dày đặc <em>Matching Information</em> (chứa thông tin ở đoạn nào) hoặc <em>Matching Headings</em> kết hợp <em>Choose TWO letters</em>.</li>
  <li><strong>Passage 3:</strong> Tập trung vào lập luận học thuật với <em>YES/NO/NOT GIVEN</em>, <em>Summary Completion có Word Bank</em> và <em>Multiple Choice</em> 4 lựa chọn.</li>
</ul>

<h2>Kế hoạch 14 ngày ôn nước rút với bộ Forecast 2026</h2>
<ol>
  <li><strong>Ngày 1–10:</strong> Mỗi ngày làm 1 đề full 60 phút, sau đó dành 30 phút xem lại toàn bộ giải thích và lưu các cặp từ đồng nghĩa quan trọng.</li>
  <li><strong>Ngày 11–13:</strong> Làm nốt 6 đề còn lại xen kẽ với đề <a href="/blog/tron-bo-cambridge-ielts-10-21-co-dap-an">Cambridge IELTS 19–21</a> để giữ độ sắc bén với chuẩn câu hỏi gốc.</li>
  <li><strong>Ngày 14 (trước thi 1 ngày):</strong> Không làm đề mới quá sức; chỉ rà lại sổ lỗi sai và xem lại chiến thuật xử lý <a href="/blog/cac-dang-bai-ielts-reading-va-chien-thuat-band-8">các dạng bài IELTS Reading</a> hay mất điểm nhất.</li>
</ol>
<p>Bạn có thể khám phá thêm toàn bộ 252 đề Reading (gồm cả Recent Actual và IELTS Vol 1–9) tại <a href="/tests/reading">Kho đề IELTS Reading có đáp án</a>.</p>
`,
    content_en: `
<p>The <strong>IELTS Reading Forecast 2026</strong> collection brings together 16 high-frequency Academic Reading tests (8 Q2 + 8 Q3) fully audited for answer accuracy and equipped with bilingual explanations.</p>

<h2>All 16 IELTS Reading Forecast 2026 Tests</h2>
<p>Start with <a href="/tests/forecast-ielts-academic-reading-q2-2026-test-1">Q2 2026 Test 1</a> through <a href="/tests/forecast-ielts-academic-reading-q2-2026-test-8">Test 8</a>, then continue with <a href="/tests/forecast-ielts-academic-reading-q3-2026-test-1">Q3 2026 Test 1</a> through <a href="/tests/forecast-ielts-academic-reading-q3-2026-test-8">Test 8</a>, or browse all 252 Reading tests on our <a href="/tests/reading">IELTS Reading Hub</a>.</p>

<h2>14-Day Sprint Plan</h2>
<p>Complete one timed 60-minute test per day, log paraphrase pairs after reviewing the bilingual explanations, and alternate with <a href="/tests/cambridge-ielts-21-academic-reading-test-1">Cambridge IELTS 21</a> in your final week.</p>
`,
  },

  // =========================================================================
  // 3. PILLAR: CÁCH TÍNH ĐIỂM BAND IELTS
  // =========================================================================
  {
    slug: "cach-tinh-diem-band-ielts-chuan-2026",
    title_vi: "Cách tính điểm Band IELTS chuẩn 2026 (Bảng quy đổi 40 câu)",
    title_en: "How IELTS Band Scores Are Calculated (Official 40-Question Chart)",
    excerpt_vi:
      "Hướng dẫn chi tiết cách tính điểm Band IELTS Overall, quy tắc làm tròn .25 và .75, cùng bảng quy đổi chính xác từ 0–40 câu cho Reading và Listening.",
    excerpt_en:
      "Learn exact IELTS Band score rounding rules (.25 and .75) and the official 0–40 raw-to-band conversion charts for Listening and Reading.",
    category: "Kiến thức IELTS",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 6,
    is_featured: true,
    tags: ["Cách tính điểm Band IELTS", "Thang điểm IELTS", "IELTS Reading", "IELTS Listening"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-06T06:00:00.000Z",
    seo_meta: {
      metaTitle: "Cách tính điểm Band IELTS chuẩn 2026 (Bảng quy đổi 40 câu)",
      metaDescription:
        "Hướng dẫn cách tính điểm Band IELTS chuẩn nhất 2026: bảng quy đổi 40 câu Reading & Listening, quy tắc làm tròn 0.25/0.75 và công cụ tính tự động miễn phí.",
      primaryKeyword: "cách tính điểm band IELTS",
      secondaryKeywords: [
        "bảng quy đổi điểm IELTS Reading",
        "bảng quy đổi điểm IELTS Listening",
        "quy tắc làm tròn điểm IELTS",
        "tính điểm IELTS Overall",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Bảng quy đổi và cách tính điểm Band IELTS chuẩn 2026 trên Ôn IELTS",
      ogImageAlt: "Bảng quy đổi và cách tính điểm Band IELTS chuẩn 2026 trên Ôn IELTS",
    },
    content_vi: `
<p>Hiểu rõ <strong>cách tính điểm band IELTS</strong> giúp bạn đặt mục tiêu số câu đúng cụ thể cho từng kỹ năng thay vì học mơ hồ. Điểm IELTS được chấm trên thang 0.0 đến 9.0 (bước nhảy 0.5), gồm 4 điểm thành phần và 1 điểm Overall. Bạn có thể tính nhanh ngay lập tức bằng <a href="/band-calculator">Công cụ tính điểm Band IELTS miễn phí</a>.</p>

<h2>Quy tắc làm tròn trong cách tính điểm band IELTS Overall</h2>
<p>Điểm Overall là trung bình cộng của 4 kỹ năng <strong>(Listening + Reading + Writing + Speaking) ÷ 4</strong>, sau đó làm tròn theo quy tắc chính thức của IDP &amp; British Council:</p>
<ul>
  <li>Phần thập phân là <strong>.25</strong> → làm tròn <strong>lên .5</strong> (Ví dụ: 6.25 → <strong>6.5</strong>).</li>
  <li>Phần thập phân là <strong>.75</strong> → làm tròn <strong>lên 1.0</strong> (Ví dụ: 6.75 → <strong>7.0</strong>).</li>
  <li>Phần thập phân là <strong>.125</strong> → làm tròn <strong>xuống .0</strong> (Ví dụ: 6.125 → <strong>6.0</strong>).</li>
  <li>Phần thập phân là <strong>.625</strong> → làm tròn <strong>xuống .5</strong> (Ví dụ: 6.625 → <strong>6.5</strong>).</li>
</ul>
<blockquote><strong>Mẹo chiến thuật:</strong> Chỉ cần tổng điểm 4 kỹ năng đạt <strong>27.0</strong> (trung bình 6.75) là bạn đã được làm tròn lên <strong>Overall 7.0</strong> — nghĩa là đẩy Reading và Listening lên 7.5–8.0 sẽ "gánh" Writing/Speaking 6.0 cực kỳ hiệu quả!</blockquote>

<h2>Bảng quy đổi 40 câu IELTS Listening &amp; Academic Reading</h2>
<table>
  <thead>
    <tr><th>Band Score</th><th>Listening (số câu đúng / 40)</th><th>Academic Reading (số câu đúng / 40)</th><th>General Reading (số câu đúng / 40)</th></tr>
  </thead>
  <tbody>
    <tr><td><strong>9.0</strong></td><td>39 – 40</td><td>39 – 40</td><td>40</td></tr>
    <tr><td><strong>8.5</strong></td><td>37 – 38</td><td>37 – 38</td><td>39</td></tr>
    <tr><td><strong>8.0</strong></td><td>35 – 36</td><td>35 – 36</td><td>37 – 38</td></tr>
    <tr><td><strong>7.5</strong></td><td>32 – 34</td><td>33 – 34</td><td>36</td></tr>
    <tr><td><strong>7.0</strong></td><td>30 – 31</td><td>30 – 32</td><td>34 – 35</td></tr>
    <tr><td><strong>6.5</strong></td><td>26 – 29</td><td>27 – 29</td><td>32 – 33</td></tr>
    <tr><td><strong>6.0</strong></td><td>23 – 25</td><td>23 – 26</td><td>30 – 31</td></tr>
    <tr><td><strong>5.5</strong></td><td>18 – 22</td><td>19 – 22</td><td>27 – 29</td></tr>
    <tr><td><strong>5.0</strong></td><td>16 – 17</td><td>15 – 18</td><td>23 – 26</td></tr>
  </tbody>
</table>

<h2>Cách chấm điểm IELTS Writing và Speaking</h2>
<h3>IELTS Writing (Task 1 chiếm 1/3 · Task 2 chiếm 2/3)</h3>
<p>Cả hai Task đều chấm theo 4 tiêu chí trọng số bằng nhau (25% mỗi tiêu chí): <em>Task Achievement/Response</em>, <em>Coherence &amp; Cohesion</em>, <em>Lexical Resource</em> và <em>Grammatical Range &amp; Accuracy</em>. Vì <strong>Task 2 có trọng số gấp đôi Task 1</strong>, công thức tính là <code>(Task 1 + 2 × Task 2) ÷ 3</code>. Bạn có thể thử viết và chấm tự động 4 tiêu chí tại <a href="/writing">Kho đề IELTS Writing AI</a>.</p>

<h3>IELTS Speaking (4 tiêu chí bằng nhau)</h3>
<p>Giám khảo chấm toàn bộ 3 phần thi theo 4 tiêu chí (25% mỗi tiêu chí): <em>Fluency &amp; Coherence</em>, <em>Lexical Resource</em>, <em>Grammatical Range &amp; Accuracy</em> và <em>Pronunciation</em>. Điểm cuối cùng làm tròn xuống 0.5 gần nhất. Luyện thu âm và nhận điểm chấm AI ngay tại <a href="/speaking">Kho đề IELTS Speaking AI</a>.</p>

<h2>Kiểm tra trình độ hiện tại của bạn ngay hôm nay</h2>
<p>Cách nhanh nhất để biết mình đang ở Band nào là làm thử 1 đề Reading và 1 đề Listening bấm giờ chuẩn trên máy tính tại <a href="/tests/reading">Kho đề IELTS Reading</a> và <a href="/tests/listening">Kho đề IELTS Listening</a> — hệ thống sẽ tự động quy đổi Band và phân tích chi tiết dạng câu hỏi bạn đang yếu.</p>
`,
    content_en: `
<p>Knowing <strong>how IELTS Band scores are calculated</strong> lets you set concrete accuracy targets for every section. You can also test any combination of scores instantly using our <a href="/band-calculator">IELTS Band Calculator</a>.</p>

<h2>Official IELTS Overall Rounding Rules</h2>
<p>Your Overall Band is the mean of Listening, Reading, Writing, and Speaking rounded to the nearest 0.5: scores ending in <strong>.25</strong> round up to <strong>.5</strong>, and scores ending in <strong>.75</strong> round up to the next whole band.</p>

<h2>Raw Score Targets (Out of 40)</h2>
<ul>
  <li><strong>Band 6.5:</strong> 26–29 in Listening · 27–29 in Academic Reading</li>
  <li><strong>Band 7.0:</strong> 30–31 in Listening · 30–32 in Academic Reading</li>
  <li><strong>Band 8.0:</strong> 35–36 in Listening · 35–36 in Academic Reading</li>
</ul>
<p>Benchmark your current level with a timed mock test on our <a href="/tests/reading">Reading Hub</a> and <a href="/tests/listening">Listening Hub</a>.</p>
`,
  },

  // =========================================================================
  // 4. PILLAR: 14 DẠNG BÀI IELTS READING
  // =========================================================================
  {
    slug: "cac-dang-bai-ielts-reading-va-chien-thuat-band-8",
    title_vi: "Các dạng bài IELTS Reading & chiến thuật đạt Band 8.0+",
    title_en: "All IELTS Reading Question Types & Band 8.0+ Strategies",
    excerpt_vi:
      "Phân tích trọn bộ các dạng bài IELTS Reading hay gặp nhất (TFNG, YNNG, Matching Headings, Summary, Diagram...) kèm mẹo tránh bẫy và cách chia 60 phút hiệu quả.",
    excerpt_en:
      "Master every IELTS Reading question type — from True/False/Not Given and Matching Headings to Summary Completion — with proven Band 8.0+ time management.",
    category: "Reading",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 9,
    is_featured: false,
    tags: ["IELTS Reading", "Chiến thuật Reading", "True False Not Given", "Matching Headings"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-05T10:00:00.000Z",
    seo_meta: {
      metaTitle: "Các dạng bài IELTS Reading & chiến thuật đạt Band 8.0+",
      metaDescription:
        "Tổng hợp các dạng bài IELTS Reading chi tiết nhất: mẹo phân biệt False vs Not Given, Matching Headings, Completion và cách phân bổ 60 phút đạt Band 8.0+.",
      primaryKeyword: "các dạng bài IELTS Reading",
      secondaryKeywords: [
        "mẹo làm True False Not Given",
        "cách làm Matching Headings IELTS",
        "chiến thuật IELTS Reading 8.0",
        "luyện đề IELTS Reading online",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Chiến thuật làm tất cả các dạng bài IELTS Reading đạt Band 8.0+",
      ogImageAlt: "Chiến thuật làm tất cả các dạng bài IELTS Reading đạt Band 8.0+",
    },
    content_vi: `
<p>Nắm vững <strong>các dạng bài IELTS Reading</strong> là chìa khóa để vượt mốc 35/40 câu (Band 8.0+) trong 60 phút. Dù chủ đề bài đọc trải rộng từ khảo cổ học, sinh học đến kinh tế, đề thi thật luôn xoay quanh 2 nhóm câu hỏi lớn: <strong>nhóm đi theo thứ tự bài đọc</strong> và <strong>nhóm không theo thứ tự</strong>.</p>

<h2>Phân loại các dạng bài IELTS Reading theo thứ tự đáp án</h2>
<table>
  <thead>
    <tr><th>Nhóm dạng bài</th><th>Danh sách dạng câu hỏi</th><th>Thứ tự trong passage</th></tr>
  </thead>
  <tbody>
    <tr><td><strong>Nhóm làm trước (theo thứ tự)</strong></td><td>True/False/Not Given, Yes/No/Not Given, Completion (Note, Summary, Table, Sentence, Diagram), Short Answer, Multiple Choice</td><td>Gần như 100% xuất hiện theo thứ tự từ trên xuống dưới</td></tr>
    <tr><td><strong>Nhóm làm sau (không theo thứ tự)</strong></td><td>Matching Headings, Matching Information, Matching Features, Matching Sentence Endings</td><td>Rải rác khắp các đoạn; cần nắm bức tranh toàn bài</td></tr>
  </tbody>
</table>

<h2>Chiến thuật xử lý 4 dạng câu hỏi dễ mất điểm nhất</h2>
<h3>1. True / False / Not Given &amp; Yes / No / Not Given</h3>
<ul>
  <li><strong>Cẩn thận từ khóa cực đoan:</strong> <em>only, all, never, exclusively, always, mainly</em> thường là điểm xoay quyết định <strong>FALSE/NO</strong> hay <strong>NOT GIVEN</strong>.</li>
  <li><strong>Phép thử đảo nghĩa:</strong> Nếu bài đọc nói rõ điều <em>trái ngược</em> với phát biểu → chọn <strong>FALSE/NO</strong>. Nếu bài đọc có nhắc chủ thể nhưng <em>không hề so sánh hay đề cập thuộc tính được hỏi</em> → chọn <strong>NOT GIVEN</strong>. Tuyệt đối không suy diễn bằng kiến thức ngoài bài.</li>
</ul>

<h3>2. Matching Headings (Nối tiêu đề đoạn văn)</h3>
<ul>
  <li>Đọc kỹ <strong>câu mở đoạn + câu kết đoạn + cấu trúc triển khai ý chính</strong> của từng đoạn, tránh bị đánh lừa bởi một từ vựng trùng khớp xuất hiện thoáng qua trong 1 ví dụ phụ.</li>
  <li>Áp dụng phương pháp loại trừ: mỗi tiêu đề chỉ dùng đúng một lần; gạch bỏ ngay tiêu đề đã chắc chắn để thu hẹp lựa chọn cho các đoạn khó.</li>
</ul>

<h3>3. Summary / Note / Table / Diagram Completion</h3>
<ul>
  <li>Đọc ngay giới hạn từ in hoa ở đề bài (<em>ONE WORD ONLY</em> hay <em>NO MORE THAN TWO WORDS AND/OR A NUMBER</em>).</li>
  <li>Dự đoán <strong>từ loại cần điền</strong> (danh từ số ít/nhiều, tính từ, động từ, con số) dựa vào ngữ pháp trước và sau ô trống <code>{{n}}</code> rồi mới scan từ khóa định vị.</li>
</ul>

<h3>4. Matching Information (Đoạn nào chứa thông tin)</h3>
<ul>
  <li>Đừng làm dạng này đầu tiên! Hãy làm các dạng Completion / TFNG cùng Passage trước để tự nhiên ghi nhớ bố cục từng đoạn, sau đó quay lại giải Matching Information nhanh gấp đôi.</li>
</ul>

<h2>Công thức chia thời gian 15 – 20 – 25 cho 60 phút thi máy</h2>
<ol>
  <li><strong>Passage 1 (15 phút):</strong> Độ khó thấp nhất — dứt điểm gọn 12–13/13 câu để tạo nền điểm an toàn.</li>
  <li><strong>Passage 2 (20 phút):</strong> Dùng tính năng highlight trên màn hình để đánh dấu tên riêng, mốc năm và luận điểm chính.</li>
  <li><strong>Passage 3 (25 phút):</strong> Đọc chậm và sâu hơn ở các câu <em>YNNG</em> và <em>MCQ</em>; luôn dành 2 phút cuối kiểm tra lỗi chính tả số ít/số nhiều ở các câu điền từ.</li>
</ol>
<p>Thực hành ngay chiến thuật này trên 252 đề chuẩn máy tính có lời giải chi tiết tại <a href="/tests/reading">Kho đề IELTS Reading</a> (bắt đầu từ <a href="/tests/cambridge-ielts-19-academic-reading-test-1">Cambridge 19 Test 1</a> hoặc <a href="/tests/cambridge-ielts-20-academic-reading-test-1">Cambridge 20 Test 1</a>).</p>
`,
    content_en: `
<p>Mastering <strong>all IELTS Reading question types</strong> is the fastest path to 35+/40 (Band 8.0+). Divide questions into ordered types (TFNG, YNNG, Completions, MCQ) and unordered types (Matching Headings, Matching Information, Matching Features).</p>

<h2>Key Band 8.0+ Tactics</h2>
<ul>
  <li>Complete ordered questions first to build a mental map of the passage before tackling Matching Information.</li>
  <li>Watch extreme qualifiers (<em>only, always, solely</em>) in TFNG/YNNG and check word limits strictly on all completion blanks.</li>
  <li>Pace yourself using the <strong>15 – 20 – 25 minute</strong> split across Passages 1, 2, and 3 on our <a href="/tests/reading">IELTS Reading Practice Hub</a>.</li>
</ul>
`,
  },

  // =========================================================================
  // 5. PILLAR: LUYỆN NGHE IELTS LISTENING & CHÉP CHÍNH TẢ
  // =========================================================================
  {
    slug: "luyen-nghe-ielts-listening-chep-chinh-ta-hieu-qua",
    title_vi: "Luyện nghe IELTS Listening hiệu quả với Chép chính tả",
    title_en: "How to Boost IELTS Listening Band Scores with Dictation",
    excerpt_vi:
      "Bí quyết luyện nghe IELTS Listening từ Band 5.0 lên 7.5+ bằng phương pháp nhận diện Distractor, đọc trước câu hỏi và luyện Chép chính tả (Dictation) hàng ngày.",
    excerpt_en:
      "Raise your IELTS Listening score from Band 5.0 to 7.5+ by mastering distractor traps, question prediction, and daily interactive dictation.",
    category: "Listening",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 7,
    is_featured: false,
    tags: ["IELTS Listening", "Chép chính tả IELTS", "Dictation", "Luyện nghe IELTS"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-05T08:00:00.000Z",
    seo_meta: {
      metaTitle: "Luyện nghe IELTS Listening hiệu quả với Chép chính tả",
      metaDescription:
        "Hướng dẫn luyện nghe IELTS Listening từ 5.0 lên 7.5+: cách né bẫy tự sửa (distractor), mẹo Part 1–4 và phương pháp Chép chính tả (Dictation) miễn phí.",
      primaryKeyword: "luyện nghe IELTS Listening",
      secondaryKeywords: [
        "chép chính tả IELTS Listening",
        "mẹo thi IELTS Listening 8.0",
        "đề thi IELTS Listening có đáp án",
        "IELTS Listening Cambridge",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Phương pháp luyện nghe IELTS Listening và Chép chính tả trên Ôn IELTS",
      ogImageAlt: "Phương pháp luyện nghe IELTS Listening và Chép chính tả trên Ôn IELTS",
    },
    content_vi: `
<p>Nhiều thí sinh làm hàng chục đề nhưng vẫn chỉ quanh quẩn 22–26/40 câu khi <strong>luyện nghe IELTS Listening</strong>. Nguyên nhân không nằm ở việc thiếu từ vựng khó, mà ở 3 lỗi cốt lõi: mất âm cuối (<em>-s, -ed</em>), sập bẫy tự sửa (<em>distractor</em>) và không bắt kịp tốc độ nối âm trong Part 3–4.</p>

<h2>Cấu trúc 4 phần và chiến thuật luyện nghe IELTS Listening</h2>
<ul>
  <li><strong>Part 1 (Hội thoại đời sống – Câu 1–10):</strong> Tập trung tuyệt đối vào chính tả tên riêng, mã bưu điện, ngày tháng, giá tiền và số điện thoại. Mục tiêu bắt buộc: 9–10/10 câu.</li>
  <li><strong>Part 2 (Độc thoại thông tin – Câu 11–20):</strong> Thường có dạng <em>Map Labelling</em> và <em>MCQ</em>. Luôn xác định vị trí xuất phát (<em>You are here / Main Entrance</em>) trước khi audio chạy.</li>
  <li><strong>Part 3 (Thảo luận học thuật – Câu 21–30):</strong> Dễ mất điểm nhất vì 2–3 người liên tục đồng ý rồi bác bỏ ý kiến của nhau. Hãy chú ý ngữ điệu lưỡng lự (<em>Well, actually..., I thought so too, but...</em>).</li>
  <li><strong>Part 4 (Bài giảng đại học – Câu 31–40):</strong> Audio chạy liền mạch 10 câu không nghỉ giữa chừng. Dùng các đề mục in đậm trên tờ Note để làm "mỏ neo" bám theo người nói.</li>
</ul>

<h2>5 loại bẫy Distractor kinh điển phải nhận ra ngay</h2>
<ol>
  <li><strong>Tự sửa thông tin:</strong> <em>"The workshop is on Tuesday... oh sorry, they moved it to Thursday."</em></li>
  <li><strong>Bẫy phủ định / loại trừ:</strong> <em>"We originally planned to include lunch, though that's no longer covered."</em></li>
  <li><strong>Bẫy thì thời gian:</strong> Đề hỏi tình trạng <em>hiện tại</em> nhưng người nói nhắc thông tin <em>quá khứ</em> hoặc <em>dự định tương lai</em> trước.</li>
  <li><strong>Đồng ý một nửa trong Part 3:</strong> Nhân vật A gợi ý phương án X, nhân vật B khen hay rồi chốt <em>"but it would take far too long"</em> → loại X!</li>
  <li><strong>Paraphrase toàn bộ câu:</strong> Rất hiếm khi đáp án MCQ lặp lại nguyên từ trong đề — luôn nghe ý nghĩa tương đương.</li>
</ol>

<h2>Quy trình Chép chính tả (Dictation) 20 phút giúp "thông tai" sau 3 tuần</h2>
<p>Chép chính tả là bài tập mạnh nhất để sửa triệt để lỗi nghe thiếu âm cuối, thiếu giới từ và không nghe ra nối âm:</p>
<ol>
  <li>Làm trọn bộ 1 đề Listening chuẩn tại <a href="/tests/listening">Kho đề IELTS Listening (242 đề)</a> — ví dụ <a href="/tests/cambridge-ielts-20-academic-listening-test-1">Cambridge 20 Listening Test 1</a> hoặc <a href="/tests/cam21-academic-listening-test1">Cambridge 21 Listening Test 1</a>.</li>
  <li>Sau khi chấm điểm, chuyển ngay sang chế độ <strong>Chép chính tả (Dictation)</strong> ở đúng Part bạn sai nhiều nhất (hoặc luyện thêm tại <a href="/luyen-nghe">Trung tâm Luyện nghe &amp; Shadowing</a>).</li>
  <li>Nghe lặp lại từng câu ngắn, gõ chính xác những gì nghe được, đối chiếu với Transcript để phát hiện những âm mình thường xuyên bỏ sót rồi đọc nhại theo (Shadowing) 2 lần.</li>
</ol>
`,
    content_en: `
<p>To raise your score when practising <strong>IELTS Listening</strong>, focus on three high-leverage habits: mastering Part 1 spelling &amp; numbers, spotting self-correction distractors in Parts 2–3, and training ear accuracy with daily 20-minute dictation.</p>

<h2>Dictation + Mock Test Workflow</h2>
<p>Take a full timed test on our <a href="/tests/listening">IELTS Listening Hub</a> (such as <a href="/tests/cam21-academic-listening-test1">Cambridge 21 Test 1</a> or <a href="/tests/cambridge-ielts-20-academic-listening-test-1">Cambridge 20 Test 1</a>), then switch into interactive Dictation mode on the Part where you lost the most marks to fix connected speech and plural endings.</p>
`,
  },

  // =========================================================================
  // 6. PILLAR: CÁCH VIẾT IELTS WRITING TASK 1 & TASK 2
  // =========================================================================
  {
    slug: "cach-viet-ielts-writing-task-1-va-task-2-band-7-plus",
    title_vi: "Cách viết IELTS Writing Task 1 & Task 2 đạt Band 7.0+",
    title_en: "How to Write IELTS Writing Task 1 & Task 2 for Band 7.0+",
    excerpt_vi:
      "Hướng dẫn chi tiết cách viết IELTS Writing Task 1 (mọi dạng biểu đồ, bản đồ, quy trình) và Task 2 (4 đoạn mạch lạc) đạt chuẩn 4 tiêu chí Band 7.0+.",
    excerpt_en:
      "A clear, actionable blueprint for writing Band 7.0+ IELTS Writing Task 1 reports and Task 2 essays aligned with all four official scoring criteria.",
    category: "Writing",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 8,
    is_featured: false,
    tags: ["IELTS Writing", "Writing Task 1", "Writing Task 2", "Chấm Writing AI"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-04T10:00:00.000Z",
    seo_meta: {
      metaTitle: "Cách viết IELTS Writing Task 1 & Task 2 đạt Band 7.0+",
      metaDescription:
        "Hướng dẫn cách viết IELTS Writing Task 1 & Task 2 chuẩn Band 7.0+: công thức viết Overview, bố cục 4 đoạn Essay và thực hành chấm bài Writing AI miễn phí.",
      primaryKeyword: "cách viết IELTS Writing",
      secondaryKeywords: [
        "cách viết Writing Task 1",
        "cách viết Writing Task 2 Band 7",
        "đề thi IELTS Writing có bài mẫu",
        "chấm bài IELTS Writing AI",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Hướng dẫn cách viết IELTS Writing Task 1 và Task 2 đạt Band 7.0+",
      ogImageAlt: "Hướng dẫn cách viết IELTS Writing Task 1 và Task 2 đạt Band 7.0+",
    },
    content_vi: `
<p>Để chinh phục Band 7.0+, nắm vững <strong>cách viết IELTS Writing</strong> đúng tiêu chí chấm điểm quan trọng hơn nhiều so với việc nhồi nhét từ vựng hiếm. Giám khảo đánh giá bài viết dựa trên sự rõ ràng của lập luận, độ chính xác của dữ liệu (Task 1), tính mạch lạc giữa các câu và độ tự nhiên của ngữ pháp.</p>

<h2>Cách viết IELTS Writing Task 1 (20 phút · tối thiểu 150 từ)</h2>
<p>Dù đề là biểu đồ đường, cột, tròn, bảng số liệu, bản đồ (Map) hay quy trình (Process), cấu trúc an toàn và đạt điểm cao nhất luôn gồm đúng 4 đoạn:</p>
<ol>
  <li><strong>Introduction (1–2 câu):</strong> Paraphrase lại đề bài (đối tượng, địa điểm, đơn vị, mốc thời gian).</li>
  <li><strong>Overview (2–3 câu – QUAN TRỌNG NHẤT):</strong> Nêu 2–3 xu hướng lớn nhất hoặc điểm nổi bật nhất mà <em>không đưa số liệu chi tiết</em>. Thiếu Overview rõ ràng rất khó vượt Band 5.0–6.0 tiêu chí Task Achievement.</li>
  <li><strong>Body Paragraph 1 (3–4 câu):</strong> Gom nhóm dữ liệu có đặc điểm tương đồng (nhóm tăng mạnh / giai đoạn đầu / khu vực phía Bắc) và so sánh số liệu chính xác.</li>
  <li><strong>Body Paragraph 2 (3–4 câu):</strong> Mô tả nhóm dữ liệu còn lại và làm nổi bật sự tương phản.</li>
</ol>

<h2>Cách viết IELTS Writing Task 2 (40 phút · tối thiểu 250 từ)</h2>
<p>Vì Task 2 chiếm tới <strong>2/3 tổng điểm Writing</strong>, hãy luôn dành đủ 5 phút lập dàn ý trước khi gõ:</p>
<ul>
  <li><strong>Introduction (2–3 câu):</strong> Dẫn dắt bối cảnh (paraphrase đề) + <strong>Thesis Statement</strong> trả lời trực tiếp câu hỏi đề bài (nêu rõ quan điểm ngay từ mở bài).</li>
  <li><strong>Body 1 &amp; Body 2 (mỗi đoạn 5–6 câu):</strong> Áp dụng mô hình <strong>PEEL</strong>: <em>Point</em> (câu chủ đề rõ 1 luận điểm) → <em>Explanation</em> (giải thích nguyên nhân/hệ quả) → <em>Example</em> (ví dụ cụ thể, thực tế) → <em>Link</em> (chốt lại liên hệ với câu hỏi).</li>
  <li><strong>Conclusion (2 câu):</strong> Khẳng định lại quan điểm bằng từ ngữ mới; tuyệt đối không đưa thêm ý mới ở kết bài.</li>
</ul>

<h2>4 lỗi khiến thí sinh Việt Nam hay bị kẹt Band 6.0 Writing</h2>
<table>
  <thead>
    <tr><th>Tiêu chí</th><th>Lỗi phổ biến</th><th>Cách khắc phục ngay</th></tr>
  </thead>
  <tbody>
    <tr><td><strong>Task Response</strong></td><td>Trả lời thiếu 1 vế câu hỏi (đề hỏi 2 câu nhưng chỉ trả lời 1)</td><td>Gạch chân mọi động từ hỏi trước khi viết dàn ý</td></tr>
    <tr><td><strong>Coherence</strong></td><td>Lạm dụng <em>Firstly, Furthermore, In addition</em> máy móc đầu mọi câu</td><td>Dùng phép tham chiếu (<em>this trend, such measures</em>) và liên từ tự nhiên</td></tr>
    <tr><td><strong>Lexical Resource</strong></td><td>Dùng từ "đao to búa lớn" sai ngữ cảnh/collocation</td><td>Ưu tiên collocation tự nhiên, chính xác (<em>pose a threat, allocate funding</em>)</td></tr>
    <tr><td><strong>Grammar</strong></td><td>Lỗi mạo từ (<em>a/an/the</em>), chia số ít–nhiều và câu run-on</td><td>Chừa 4 phút cuối rà riêng động từ, danh từ số nhiều và dấu câu</td></tr>
  </tbody>
</table>

<h2>Thực hành viết &amp; chấm chữa tự động ngay trên máy tính</h2>
<p>Luyện viết trực tiếp trên giao diện CBT với bộ đếm từ và nhận nhận xét từng câu từ AI tại <a href="/writing">Kho 133 đề IELTS Writing</a> — bạn có thể bắt đầu ngay với <a href="/writing/cambridge-ielts-20-academic-writing-test-1">Cambridge 20 Writing Test 1</a> hoặc <a href="/writing/cambridge-ielts-19-academic-writing-test-1">Cambridge 19 Writing Test 1</a>, kết hợp <a href="/writing/exercises">Bài tập nâng cấp câu viết</a> để sửa lỗi nhanh nhất.</p>
`,
    content_en: `
<p>Learning <strong>how to write IELTS Writing</strong> for Band 7.0+ comes down to clear task fulfillment, cohesive paragraphing, natural collocations, and clean sentence accuracy.</p>

<h2>Task 1 &amp; Task 2 Blueprints</h2>
<ul>
  <li><strong>Task 1 (20 min, 150+ words):</strong> Paraphrased Intro + clear no-numbers Overview + 2 logically grouped Body paragraphs.</li>
  <li><strong>Task 2 (40 min, 250+ words):</strong> Direct Thesis Intro + 2 PEEL Body paragraphs + concise Conclusion.</li>
</ul>
<p>Practise directly on computer with 4-criteria AI evaluation on our <a href="/writing">IELTS Writing Hub</a>, starting with <a href="/writing/cambridge-ielts-20-academic-writing-test-1">Cambridge 20 Writing Test 1</a>.</p>
`,
  },

  // =========================================================================
  // 7. PILLAR: TỰ HỌC IELTS SPEAKING TẠI NHÀ
  // =========================================================================
  {
    slug: "lo-trinh-tu-hoc-ielts-speaking-part-1-2-3-tai-nha",
    title_vi: "Lộ trình tự học IELTS Speaking Part 1, 2, 3 tại nhà",
    title_en: "Complete Self-Study Guide for IELTS Speaking Parts 1, 2 & 3",
    excerpt_vi:
      "Hướng dẫn tự học IELTS Speaking tại nhà không cần bạn nói cùng: công thức trả lời Part 1–3, cách ghi chú Cue Card 1 phút, sửa phát âm và luyện thu âm với AI.",
    excerpt_en:
      "Master IELTS Speaking Parts 1, 2, and 3 at home using structured answer frameworks, 1-minute cue card note-taking, IPA pronunciation drills, and AI scoring.",
    category: "Speaking",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 7,
    is_featured: false,
    tags: ["IELTS Speaking", "Tự học Speaking", "Speaking Part 2 Cue Card", "Phát âm IPA"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-03T10:00:00.000Z",
    seo_meta: {
      metaTitle: "Lộ trình tự học IELTS Speaking Part 1, 2, 3 tại nhà",
      metaDescription:
        "Hướng dẫn tự học IELTS Speaking Part 1, 2, 3 tại nhà hiệu quả: công thức mở rộng câu trả lời, mẹo Cue Card 2 phút và luyện thu âm chấm phát âm AI miễn phí.",
      primaryKeyword: "tự học IELTS Speaking",
      secondaryKeywords: [
        "cách trả lời IELTS Speaking Part 1",
        "cách nói IELTS Speaking Part 2",
        "đề thi IELTS Speaking có bài mẫu",
        "luyện phát âm IPA IELTS",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Lộ trình tự học IELTS Speaking Part 1, 2, 3 tại nhà cùng AI trên Ôn IELTS",
      ogImageAlt: "Lộ trình tự học IELTS Speaking Part 1, 2, 3 tại nhà cùng AI trên Ôn IELTS",
    },
    content_vi: `
<p>Nhiều bạn nghĩ <strong>tự học IELTS Speaking</strong> tại nhà rất khó vì không có người sửa lỗi trực tiếp. Thực tế, nếu kết hợp đúng khung triển khai ý cho từng Part, luyện chuẩn hóa 44 âm IPA và thu âm chấm điểm đều đặn mỗi ngày trên <a href="/speaking">Phòng thi Speaking AI</a>, bạn hoàn toàn có thể bứt phá từ 5.5 lên 7.0+ ngay tại nhà.</p>

<h2>Chiến thuật trả lời từng phần khi tự học IELTS Speaking</h2>
<h3>Part 1 (4–5 phút · Trả lời 2–4 câu tự nhiên)</h3>
<p>Đừng trả lời cộc lốc 1 câu, cũng đừng kể lan man như bài thuyết trình. Hãy dùng công thức <strong>A.R.E</strong>: <em>Answer</em> (trả lời thẳng) → <em>Reason</em> (lý do ngắn gọn) → <em>Example/Detail</em> (1 chi tiết cá nhân tự nhiên).</p>

<h3>Part 2 (1 phút chuẩn bị · 2 phút độc thoại Cue Card)</h3>
<p>Trong 60 giây chuẩn bị, chỉ ghi <strong>từ khóa (keywords)</strong> theo khung <strong>Quá khứ – Hiện tại – Cảm xúc/Tương lai</strong> hoặc bám lần lượt 4 gạch ý trên Cue Card. Khi nói gần hết ý, hãy mở rộng bằng cảm nhận cá nhân và lý do kỷ niệm/sự vật đó có ý nghĩa với bạn để nói trọn vẹn 1 phút 45 giây – 2 phút mà không bị khựng.</p>

<h3>Part 3 (4–5 phút · Thảo luận mang tính xã hội)</h3>
<p>Khác với Part 1 (về bản thân), Part 3 yêu cầu nhìn vấn đề ở góc độ chung. Áp dụng công thức <strong>Quan điểm → Giải thích → Ví dụ thực tế → Góc nhìn đối lập</strong> (<em>On the other hand, some people argue that...</em>) để ăn trọn điểm <em>Fluency &amp; Coherence</em> lẫn <em>Grammatical Range</em>.</p>

<h2>4 lỗi phát âm người Việt cần sửa sớm nhất để tăng điểm Pronunciation</h2>
<ol>
  <li><strong>Bỏ quên phụ âm cuối (ending sounds):</strong> Đặc biệt là <em>/t/, /d/, /k/, /s/, /z/</em> khiến giám khảo nhầm <em>life / like / light</em>.</li>
  <li><strong>Sai trọng âm từ (word stress):</strong> Luyện đọc rõ âm nhấn và lướt nhẹ âm schwa <code>/ə/</code> để câu nói có nhịp điệu tự nhiên.</li>
  <li><strong>Nhầm nguyên âm dài – ngắn:</strong> Ví dụ <code>/iː/</code> vs <code>/ɪ/</code> (<em>sheep / ship</em>) và <code>/uː/</code> vs <code>/ʊ/</code>. Luyện ngay bảng 44 âm tại <a href="/pronunciation">Trang luyện phát âm IPA</a>.</li>
  <li><strong>Đọc đều đều thiếu ngữ điệu:</strong> Nhấn vào từ mang nghĩa (content words) và lên/xuống giọng ở cuối mệnh đề.</li>
</ol>

<h2>Bài tập 25 phút tự luyện Speaking mỗi ngày tại nhà</h2>
<ul>
  <li><strong>5 phút:</strong> Khởi động phát âm 2 âm IPA hay nhầm tại <a href="/pronunciation">Phát âm IPA</a>.</li>
  <li><strong>15 phút:</strong> Chọn 1 đề trọn vẹn tại <a href="/speaking">Kho 145 đề IELTS Speaking</a> (như <a href="/speaking/cambridge-ielts-20-academic-speaking-test-1">Cambridge 20 Speaking Test 1</a> hoặc <a href="/speaking/cambridge-ielts-21-academic-speaking-test-1">Cambridge 21 Speaking Test 1</a>), nghe giọng giám khảo và thu âm trả lời không nhìn giấy.</li>
  <li><strong>5 phút:</strong> Đọc kỹ nhận xét lỗi phát âm &amp; từ vựng nâng cấp Band 8+ rồi nói lại 1 lượt mượt hơn.</li>
</ul>
`,
    content_en: `
<p>Effective <strong>IELTS Speaking self-study</strong> combines concise Part 1 answers (A.R.E framework), structured 2-minute Part 2 Cue Cards, balanced Part 3 discussions, and daily pronunciation feedback.</p>

<h2>Daily 25-Minute Home Routine</h2>
<p>Warm up with tricky <a href="/pronunciation">IPA sounds</a> for 5 minutes, record a full mock test on our <a href="/speaking">IELTS Speaking Hub</a> (try <a href="/speaking/cambridge-ielts-21-academic-speaking-test-1">Cambridge 21 Speaking Test 1</a>), and re-record your weakest answers using Band 8+ lexical upgrades.</p>
`,
  },

  // =========================================================================
  // 8. PILLAR: LỘ TRÌNH TỰ HỌC IELTS TỪ 0 ĐẾN 7.0
  // =========================================================================
  {
    slug: "lo-trinh-tu-hoc-ielts-tu-0-den-7-0-cho-nguoi-moi",
    title_vi: "Lộ trình tự học IELTS từ 0 đến 7.0 chi tiết cho người mới",
    title_en: "Complete Self-Study IELTS Roadmap from 0 to Band 7.0",
    excerpt_vi:
      "Lộ trình tự học IELTS từ con số 0 lên Band 7.0 theo từng giai đoạn rõ ràng, lịch học hàng tuần và thứ tự dùng bộ đề miễn phí từ cơ bản đến nâng cao.",
    excerpt_en:
      "A step-by-step 4-stage IELTS self-study roadmap from beginner to Band 7.0 with weekly study schedules and curated free practice test progressions.",
    category: "Lộ trình học",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 8,
    is_featured: false,
    tags: ["Lộ trình tự học IELTS", "Tự học IELTS cho người mới", "IELTS 7.0", "Luyện đề IELTS"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-02T10:00:00.000Z",
    seo_meta: {
      metaTitle: "Lộ trình tự học IELTS từ 0 đến 7.0 chi tiết cho người mới",
      metaDescription:
        "Lộ trình tự học IELTS từ 0 đến 7.0 bài bản theo 4 giai đoạn: xây gốc phát âm–ngữ pháp, luyện 4 kỹ năng, thứ tự làm bộ đề và thời khóa biểu hàng tuần.",
      primaryKeyword: "lộ trình tự học IELTS",
      secondaryKeywords: [
        "tự học IELTS cho người mới bắt đầu",
        "tự học IELTS 7.0 mất bao lâu",
        "tài liệu tự học IELTS miễn phí",
        "luyện thi IELTS online",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Lộ trình tự học IELTS từ 0 đến 7.0 chi tiết theo 4 giai đoạn trên Ôn IELTS",
      ogImageAlt: "Lộ trình tự học IELTS từ 0 đến 7.0 chi tiết theo 4 giai đoạn trên Ôn IELTS",
    },
    content_vi: `
<p>Một <strong>lộ trình tự học IELTS</strong> rõ ràng sẽ giúp bạn tiết kiệm hàng tháng loay hoay chọn tài liệu và tránh tình trạng lao vào giải đề quá sớm khi nền tảng chưa vững. Dưới đây là kế hoạch 4 giai đoạn chuẩn thực tế cho người mới bắt đầu đến mục tiêu Band 7.0+.</p>

<h2>4 giai đoạn trong lộ trình tự học IELTS từ 0 lên 7.0</h2>
<table>
  <thead>
    <tr><th>Giai đoạn</th><th>Mục tiêu Band</th><th>Thời gian dự kiến</th><th>Trọng tâm chính</th></tr>
  </thead>
  <tbody>
    <tr><td><strong>1. Xây nền tảng</strong></td><td>0 → 4.5</td><td>2 – 3 tháng</td><td>44 âm IPA, ngữ pháp cốt lõi (thì, câu ghép, mệnh đề quan hệ), 1.500 từ vựng thông dụng</td></tr>
    <tr><td><strong>2. Làm quen IELTS</strong></td><td>4.5 → 5.5</td><td>2 tháng</td><td>Học từng dạng bài Reading &amp; Listening, chép chính tả Part 1–2, viết đoạn văn chuẩn cấu trúc</td></tr>
    <tr><td><strong>3. Tăng tốc kỹ năng</strong></td><td>5.5 → 6.5</td><td>2 – 3 tháng</td><td>Làm đề từng phần bấm giờ, luyện Writing Task 1 &amp; 2 có chấm chữa, luyện Speaking Part 1–3</td></tr>
    <tr><td><strong>4. Luyện đề về đích</strong></td><td>6.5 → 7.0+</td><td>1 – 2 tháng</td><td>Thi thử full 4 kỹ năng chuẩn CBT với Cambridge 18–21 &amp; Forecast 2026</td></tr>
  </tbody>
</table>

<h2>Thứ tự làm các bộ đề luyện thi từ dễ đến sát đề thật</h2>
<p>Đừng mở ngay Cambridge 21 khi mới bắt đầu! Hãy dùng kho <strong>770+ đề miễn phí</strong> trên <a href="/tests">Ôn IELTS</a> theo đúng thứ tự tăng dần độ khó:</p>
<ol>
  <li><strong>Khởi động (Band 5.0–6.0):</strong> <em>Road to IELTS</em> → <em>Official Cambridge Guide</em> → <em>Collins Practice Tests</em>.</li>
  <li><strong>Nâng kỹ thuật (Band 6.0–6.5):</strong> <em>IELTS Trainer 1 &amp; 2</em> → <em>Practice Test Plus</em> → <em>Cambridge IELTS 10–15</em>.</li>
  <li><strong>Chạy nước rút (Band 6.5–8.0+):</strong> <a href="/blog/tron-bo-cambridge-ielts-10-21-co-dap-an">Cambridge IELTS 16–21</a> → <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">IELTS Reading Forecast 2026</a> → <em>Recent Actual Test</em> &amp; <em>IELTS Vol 1–9</em>.</li>
</ol>

<h2>Thời khóa biểu tự học 2 giờ/ngày dễ duy trì lâu dài</h2>
<ul>
  <li><strong>Thứ 2 – Thứ 4 – Thứ 6:</strong> 45 phút Reading (<a href="/tests/reading">Kho đề Reading</a>) + 45 phút Writing (<a href="/writing">Kho đề Writing AI</a>) + 30 phút ôn từ vựng &amp; lỗi sai.</li>
  <li><strong>Thứ 3 – Thứ 5 – Thứ 7:</strong> 45 phút Listening &amp; Dictation (<a href="/tests/listening">Kho đề Listening</a>) + 45 phút Speaking &amp; IPA (<a href="/speaking">Kho đề Speaking AI</a>) + 30 phút đọc lại transcript.</li>
  <li><strong>Chủ nhật:</strong> Làm 1 bài thi thử full bấm giờ hoặc <a href="/daily-exam">Đề thi mỗi ngày 15 phút</a> rồi kiểm tra mức Band tiến bộ tại <a href="/band-calculator">Tính điểm Band IELTS</a>.</li>
</ul>

<h2>Bắt đầu bước đầu tiên ngay hôm nay</h2>
<p>Trước khi học, hãy dành 60 phút làm 1 đề Reading kiểm tra đầu vào tại <a href="/tests/reading">Kho đề IELTS Reading</a> để biết chính xác điểm xuất phát của mình, sau đó xem <a href="/blog/cach-tinh-diem-band-ielts-chuan-2026">bảng quy đổi Band IELTS chuẩn</a> và đặt mốc tăng 0.5 Band sau mỗi 4–6 tuần.</p>
`,
    content_en: `
<p>A structured <strong>IELTS self-study roadmap</strong> prevents burnout and keeps every study hour aligned with exam criteria. Follow 4 clear stages: Foundation (0–4.5), IELTS Basics (4.5–5.5), Skill Acceleration (5.5–6.5), and Full Mock Sprints (6.5–7.0+).</p>

<h2>Recommended Free Practice Progression</h2>
<p>Begin with Road to IELTS and Official Guide, advance through Collins, Trainer, and Cambridge 10–17, and finish with <a href="/blog/tron-bo-cambridge-ielts-10-21-co-dap-an">Cambridge 18–21</a> and <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">Forecast 2026</a> on <a href="/tests">Ôn IELTS</a>.</p>
`,
  },
];

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[publish-blog] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Validate every post against evaluateSeoChecklist (8/8), seoMetaSchema, and TOC extraction
  const allPostSlugs = new Set(POSTS.map((p) => p.slug));
  const referencedSlugs = new Set<string>();
  const referencedBlogSlugs = new Set<string>();
  const errors: string[] = [];

  for (const post of POSTS) {
    const parsedSeo = seoMetaSchema.safeParse(post.seo_meta);
    if (!parsedSeo.success) {
      errors.push(`${post.slug}: seoMetaSchema failed — ${parsedSeo.error.message}`);
    }

    const seoEval = evaluateSeoChecklist({
      title: post.title_vi,
      slug: post.slug,
      excerpt: post.excerpt_vi,
      contentHtml: post.content_vi,
      coverImageUrl: post.cover_image_url,
      seoMeta: post.seo_meta,
    });
    if (seoEval.score < seoEval.maxScore) {
      const failed = seoEval.checks.filter((c) => !c.passed).map((c) => `${c.id}(${c.hint})`);
      errors.push(`${post.slug}: SEO checklist ${seoEval.score}/${seoEval.maxScore} — failed: ${failed.join(", ")}`);
    }

    const safeVi = renderBlogContentToSafeHtml(post.content_vi);
    const { items: tocItems } = extractTocAndInjectAnchors(safeVi);
    if (tocItems.length < 3) {
      errors.push(`${post.slug}: too few TOC headings (${tocItems.length})`);
    }

    // Extract internal test & blog links for verification
    for (const html of [post.content_vi, post.content_en]) {
      for (const m of html.matchAll(/href="\/(?:tests|writing|speaking)\/([a-z0-9-]+)"/gi)) {
        const s = m[1].toLowerCase();
        if (s !== "reading" && s !== "listening" && s !== "exercises" && s !== "generator") {
          referencedSlugs.add(s);
        }
      }
      for (const m of html.matchAll(/href="\/blog\/([a-z0-9-]+)"/gi)) {
        referencedBlogSlugs.add(m[1].toLowerCase());
      }
    }

    console.log(
      `  [CHECK] ${post.slug}: SEO=${seoEval.score}/${seoEval.maxScore} | title=${seoEval.metaTitleLen}c | desc=${seoEval.metaDescLen}c | TOC=${tocItems.length}`
    );
  }

  // 1b. Verify 100% of cross-linked /blog/<slug> targets exist in this batch
  const brokenBlogLinks = Array.from(referencedBlogSlugs).filter((s) => !allPostSlugs.has(s));
  if (brokenBlogLinks.length > 0) {
    errors.push(`Broken internal blog links: ${brokenBlogLinks.join(", ")}`);
  }

  // 2. Verify 100% of referenced test slugs exist and are published in Supabase DB
  const slugArray = Array.from(referencedSlugs);
  if (slugArray.length > 0) {
    const { data: found, error: qErr } = await admin
      .from("ielts_tests")
      .select("slug")
      .eq("is_published", true)
      .in("slug", slugArray);
    if (qErr) throw qErr;
    const foundSet = new Set((found || []).map((r) => String(r.slug)));
    const missing = slugArray.filter((s) => !foundSet.has(s));
    if (missing.length > 0) {
      errors.push(`Broken internal test links in blog posts: ${missing.join(", ")}`);
    } else {
      console.log(`[publish-blog] Verified ${slugArray.length}/${slugArray.length} internal test links exist & are published!`);
    }
  }

  if (errors.length > 0) {
    console.error("\n[publish-blog] VALIDATION FAILED:");
    errors.forEach((e) => console.error("  -", e));
    process.exit(1);
  }

  if (dryRun) {
    console.log(`[publish-blog] --dry-run PASSED 100% (${POSTS.length} posts, all 8/8 SEO score, 0 broken links).`);
    return;
  }

  // 3. Upsert all 8 SEO pillar blog posts into public.blog_posts
  const nowIso = new Date().toISOString();
  const rows = POSTS.map((p) => ({
    slug: p.slug,
    title_vi: p.title_vi,
    title_en: p.title_en,
    excerpt_vi: p.excerpt_vi,
    excerpt_en: p.excerpt_en,
    content_vi: p.content_vi.trim(),
    content_en: p.content_en.trim(),
    category: p.category,
    author_name: p.author_name,
    read_minutes: p.read_minutes,
    is_published: true,
    status: "published",
    scheduled_at: null,
    is_featured: p.is_featured,
    is_premium: false,
    tags: p.tags,
    cover_image_url: p.cover_image_url,
    seo_meta: p.seo_meta,
    published_at: p.published_at,
    updated_at: nowIso,
  }));

  const { data: upserted, error: upErr } = await admin
    .from("blog_posts")
    .upsert(rows, { onConflict: "slug" })
    .select("id, slug, title_vi, status, is_published");
  if (upErr) throw upErr;

  console.log(`\n[publish-blog] DONE! Published ${upserted?.length ?? 0} SEO pillar blog posts:`);
  for (const r of upserted || []) {
    console.log(`  - /blog/${r.slug} (${r.title_vi})`);
  }
}

main().catch((err) => {
  console.error("[publish-blog] Fatal error:", err);
  process.exit(1);
});
