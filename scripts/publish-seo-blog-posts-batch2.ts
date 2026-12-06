#!/usr/bin/env tsx
/**
 * Publishes Batch 2 (8 additional High-Traffic Bilingual IELTS SEO Pillar Blog Posts)
 * to `public.blog_posts`, complementing Batch 1 with ZERO keyword cannibalization.
 *
 * Pre-flight quality gates (enforced before any DB write):
 *  1. Every post MUST score 8/8 on `evaluateSeoChecklist()` from `src/lib/seo.ts`
 *  2. Every post's `seo_meta` MUST pass `seoMetaSchema`
 *  3. Every post MUST generate >= 3 TOC headings via `extractTocAndInjectAnchors()`
 *  4. Every internal `/tests/<slug>`, `/writing/<slug>`, `/speaking/<slug>` link MUST exist
 *     and be `is_published = true` in Supabase `public.ielts_tests`
 *  5. Every internal `/blog/<slug>` link MUST exist in Batch 2 or live `public.blog_posts`
 *
 * Usage:
 *   npx tsx scripts/publish-seo-blog-posts-batch2.ts --dry-run
 *   npx tsx scripts/publish-seo-blog-posts-batch2.ts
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
  // 9. PILLAR: IELTS LISTENING FORECAST 2026 Q2 & Q3
  // =========================================================================
  {
    slug: "de-thi-ielts-listening-forecast-2026-co-dap-an",
    title_vi: "IELTS Listening Forecast 2026 Q2 & Q3 có đáp án & audio",
    title_en: "IELTS Listening Forecast 2026 Q2 & Q3 Practice Tests with Audio",
    excerpt_vi:
      "Tổng hợp 16 đề thi IELTS Listening Forecast 2026 Quý 2 và Quý 3 đầy đủ audio chuẩn phòng thi, transcript, đáp án chi tiết và mẹo tránh bẫy Section 1–4.",
    excerpt_en:
      "Practice all 16 IELTS Listening Forecast 2026 Q2 and Q3 tests online with native audio, full transcripts, automatic Band scoring, and section-by-section tips.",
    category: "Listening",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 7,
    is_featured: true,
    tags: ["IELTS Listening Forecast 2026", "IELTS Listening", "Forecast 2026", "Luyện đề IELTS"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-06T12:00:00.000Z",
    seo_meta: {
      metaTitle: "IELTS Listening Forecast 2026 Q2 & Q3 có đáp án & audio",
      metaDescription:
        "Tổng hợp 16 đề IELTS Listening Forecast 2026 Q2 & Q3 có audio chuẩn, transcript, đáp án và lời giải chi tiết. Luyện trực tuyến chấm điểm Band tự động.",
      primaryKeyword: "IELTS Listening Forecast 2026",
      secondaryKeywords: [
        "đề thi IELTS Listening Forecast Q3 2026",
        "đề thi IELTS Listening Forecast Q2 2026",
        "luyện nghe IELTS Forecast có đáp án",
        "IELTS Listening 2026 audio transcript",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Tổng hợp 16 đề thi IELTS Listening Forecast 2026 Q2 và Q3 trên Ôn IELTS",
      ogImageAlt: "Tổng hợp 16 đề thi IELTS Listening Forecast 2026 Q2 và Q3 trên Ôn IELTS",
    },
    content_vi: `
<p>Bộ <strong>IELTS Listening Forecast 2026</strong> gồm 16 bài thi hoàn chỉnh (640 câu hỏi) chia đều cho Quý 2 (tháng 5–8) và Quý 3 (tháng 9–12), phản ánh đúng tốc độ đọc, giọng Anh–Úc–Mỹ và cấu trúc bẫy phổ biến trong phòng thi máy tính năm 2026. Bạn có thể làm trực tiếp toàn bộ đề ngay tại <a href="/tests/listening">Kho đề IELTS Listening</a> với đồng hồ bấm giờ chuẩn và hệ thống tự quy đổi Band theo <a href="/blog/cach-tinh-diem-band-ielts-chuan-2026">bảng tính điểm IELTS 2026</a>.</p>

<h2>Danh sách 8 đề IELTS Listening Forecast 2026 Quý 3 (Tháng 9 – 12)</h2>
<p>Đây là nhóm đề mới nhất, xuất hiện nhiều dạng Map Labelling ở Part 2 và Multiple Choice nhiều lựa chọn gây nhiễu ở Part 3:</p>
<ul>
  <li><a href="/tests/forecast-ielts-academic-listening-test-1-q3-2026-september-december">Listening Forecast Q3 2026 – Test 1</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-2-q3-2026-september-december">Listening Forecast Q3 2026 – Test 2</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-3-q3-2026-september-december">Listening Forecast Q3 2026 – Test 3</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-4-q3-2026-september-december">Listening Forecast Q3 2026 – Test 4</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-5-q3-2026-september-december">Listening Forecast Q3 2026 – Test 5</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-6-q3-2026-september-december">Listening Forecast Q3 2026 – Test 6</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-7-q3-2026-september-december">Listening Forecast Q3 2026 – Test 7</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-8-q3-2026-september-december">Listening Forecast Q3 2026 – Test 8</a></li>
</ul>

<h2>Danh sách 8 đề IELTS Listening Forecast 2026 Quý 2 (Tháng 5 – 8)</h2>
<p>Các đề Quý 2 rất phù hợp để làm tăng cường nhịp phản xạ nghe nối âm và soát lỗi chính tả số ít/số nhiều ở Part 1 &amp; Part 4:</p>
<ul>
  <li><a href="/tests/forecast-ielts-academic-listening-test-1-q2-2026-may-august">Listening Forecast Q2 2026 – Test 1</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-2-q2-2026-may-august">Listening Forecast Q2 2026 – Test 2</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-3-q2-2026-may-august">Listening Forecast Q2 2026 – Test 3</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-4-q2-2026-may-august">Listening Forecast Q2 2026 – Test 4</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-5-q2-2026-may-august">Listening Forecast Q2 2026 – Test 5</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-6-q2-2026-may-august">Listening Forecast Q2 2026 – Test 6</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-7-q2-2026-may-august">Listening Forecast Q2 2026 – Test 7</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-8-q2-2026-may-august">Listening Forecast Q2 2026 – Test 8</a></li>
</ul>

<h2>4 lỗi mất điểm phổ biến nhất khi luyện đề Listening Forecast 2026</h2>
<table>
  <thead>
    <tr><th>Phần thi</th><th>Bẫy thường gặp trong đề 2026</th><th>Cách khắc phục ngay</th></tr>
  </thead>
  <tbody>
    <tr><td><strong>Part 1</strong></td><td>Đổi thông tin giờ hẹn, đánh vần tên họ có chữ lặp (double L / double S)</td><td>Ghi nháp mọi phương án và chờ tín hiệu sửa <em>actually / sorry, I meant</em></td></tr>
    <tr><td><strong>Part 2</strong></td><td>Bản đồ khu bảo tồn, khuôn viên trường xoay theo hướng người nói</td><td>Đánh dấu điểm xuất phát <em>You are here</em> và hướng Bắc–Nam trước khi băng chạy</td></tr>
    <tr><td><strong>Part 3</strong></td><td>Hai sinh viên cùng nêu ý kiến rồi phủ định lẫn nhau</td><td>Gạch chân tên người được hỏi và chú ý ngữ điệu đồng ý / lưỡng lự</td></tr>
    <tr><td><strong>Part 4</strong></td><td>Nghe hiểu ý nhưng gõ sai hậu tố <code>-s</code>, <code>-ed</code> hoặc vượt quá <em>ONE WORD ONLY</em></td><td>Dự đoán loại từ (danh từ đếm được/không đếm được) trong 30 giây đọc trước</td></tr>
  </tbody>
</table>

<h2>Cách kết hợp Listening Forecast với Chép chính tả và Reading Forecast</h2>
<ol>
  <li><strong>Bước 1 (Làm full 30 phút):</strong> Thi nghiêm túc 1 lần duy nhất, không tua lại audio.</li>
  <li><strong>Bước 2 (Nghe lại câu sai bằng Dictation):</strong> Với các đoạn Part 3–4 nghe bị trượt từ khóa, luyện tách câu theo hướng dẫn <a href="/blog/luyen-nghe-ielts-listening-chep-chinh-ta-hieu-qua">chép chính tả IELTS Listening</a> hoặc rèn hàng ngày tại <a href="/luyen-nghe">Phòng Luyện nghe Dictation</a>.</li>
  <li><strong>Bước 3 (Ghép cặp đề thi thật):</strong> Kết hợp làm liền 1 đề Listening Forecast + 1 đề <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">IELTS Reading Forecast 2026</a> để rèn sức bền 90 phút liên tục trên máy tính.</li>
</ol>
`,
    content_en: `
<p>The <strong>IELTS Listening Forecast 2026</strong> pack brings together 16 full tests across Q2 and Q3 2026 so you can train with realistic accents, distractors, and computer-delivered pacing inside the <a href="/tests/listening">IELTS Listening Hub</a>.</p>
<h2>Q3 2026 Listening Forecast Tests (Tests 1–8)</h2>
<ul>
  <li><a href="/tests/forecast-ielts-academic-listening-test-1-q3-2026-september-december">Listening Forecast Q3 2026 – Test 1</a> · <a href="/tests/forecast-ielts-academic-listening-test-2-q3-2026-september-december">Test 2</a> · <a href="/tests/forecast-ielts-academic-listening-test-3-q3-2026-september-december">Test 3</a> · <a href="/tests/forecast-ielts-academic-listening-test-4-q3-2026-september-december">Test 4</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-5-q3-2026-september-december">Listening Forecast Q3 2026 – Test 5</a> · <a href="/tests/forecast-ielts-academic-listening-test-6-q3-2026-september-december">Test 6</a> · <a href="/tests/forecast-ielts-academic-listening-test-7-q3-2026-september-december">Test 7</a> · <a href="/tests/forecast-ielts-academic-listening-test-8-q3-2026-september-december">Test 8</a></li>
</ul>
<h2>Q2 2026 Listening Forecast Tests (Tests 1–8)</h2>
<ul>
  <li><a href="/tests/forecast-ielts-academic-listening-test-1-q2-2026-may-august">Listening Forecast Q2 2026 – Test 1</a> · <a href="/tests/forecast-ielts-academic-listening-test-2-q2-2026-may-august">Test 2</a> · <a href="/tests/forecast-ielts-academic-listening-test-3-q2-2026-may-august">Test 3</a> · <a href="/tests/forecast-ielts-academic-listening-test-4-q2-2026-may-august">Test 4</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-5-q2-2026-may-august">Listening Forecast Q2 2026 – Test 5</a> · <a href="/tests/forecast-ielts-academic-listening-test-6-q2-2026-may-august">Test 6</a> · <a href="/tests/forecast-ielts-academic-listening-test-7-q2-2026-may-august">Test 7</a> · <a href="/tests/forecast-ielts-academic-listening-test-8-q2-2026-may-august">Test 8</a></li>
</ul>
<h2>High-Impact Review Routine</h2>
<p>After submitting each test, isolate missed items from Parts 3 and 4, drill connected speech in the <a href="/luyen-nghe">Dictation Lab</a>, and pair each session with an <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">IELTS Reading Forecast 2026</a> test to build real exam stamina.</p>
`,
  },

  // =========================================================================
  // 10. PILLAR: IELTS WRITING FORECAST 2026
  // =========================================================================
  {
    slug: "de-thi-ielts-writing-forecast-2026-va-bai-mau",
    title_vi: "IELTS Writing Forecast 2026 Q3: 18 đề thi & hướng dẫn",
    title_en: "IELTS Writing Forecast 2026: 18 Practice Prompts & Band 7+ Strategy",
    excerpt_vi:
      "Tổng hợp 18 đề IELTS Writing Forecast 2026 Task 1 & Task 2 mới nhất kèm cấu trúc lập dàn ý, nhóm chủ đề trọng tâm và phòng luyện viết chấm AI 4 tiêu chí.",
    excerpt_en:
      "Practice 18 IELTS Writing Forecast 2026 Task 1 and Task 2 tests with full outlines, high-frequency topics, and instant 4-criteria AI examiner feedback.",
    category: "Writing",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 8,
    is_featured: true,
    tags: ["IELTS Writing Forecast 2026", "IELTS Writing", "Forecast 2026", "Writing Task 2"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-06T11:30:00.000Z",
    seo_meta: {
      metaTitle: "IELTS Writing Forecast 2026 Q3: 18 đề thi & hướng dẫn",
      metaDescription:
        "Tổng hợp 18 đề IELTS Writing Forecast 2026 Task 1 & Task 2 mới nhất kèm dàn ý, bài mẫu và chấm chữa AI chi tiết 4 tiêu chí theo chuẩn giám khảo IELTS.",
      primaryKeyword: "IELTS Writing Forecast 2026",
      secondaryKeywords: [
        "đề thi IELTS Writing Forecast Q3 2026",
        "IELTS Writing Task 1 2026",
        "IELTS Writing Task 2 2026",
        "luyện viết IELTS chấm AI",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Bộ 18 đề thi IELTS Writing Forecast 2026 Task 1 và Task 2 trên Ôn IELTS",
      ogImageAlt: "Bộ 18 đề thi IELTS Writing Forecast 2026 Task 1 và Task 2 trên Ôn IELTS",
    },
    content_vi: `
<p>Bộ <strong>IELTS Writing Forecast 2026</strong> tập trung vào các dạng biểu đồ kết hợp (Mixed Charts, Process, Map) ở Task 1 và các chủ đề xã hội – công nghệ – giáo dục – môi trường nổi bật ở Task 2. Toàn bộ 18 đề dự đoán đã được đưa lên giao diện gõ chuẩn phòng thi máy tính có bộ đếm từ tự động và chấm chữa AI 4 tiêu chí tại <a href="/writing">Phòng luyện IELTS Writing</a>.</p>

<h2>8 đề IELTS Writing Forecast 2026 Quý 3 (Tháng 9 – 12)</h2>
<p>Bạn nên ưu tiên viết bấm giờ trọn vẹn 60 phút (20 phút Task 1 + 40 phút Task 2) cho nhóm đề Quý 3 trước ngày thi 2–3 tuần:</p>
<ul>
  <li><a href="/writing/forecast-ielts-academic-writing-test-1-q3-2026-september-december">Writing Forecast Q3 2026 – Test 1</a></li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-2-q3-2026-september-december">Writing Forecast Q3 2026 – Test 2</a></li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-3-q3-2026-september-december">Writing Forecast Q3 2026 – Test 3</a></li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-4-q3-2026-september-december">Writing Forecast Q3 2026 – Test 4</a></li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-5-q3-2026-september-december">Writing Forecast Q3 2026 – Test 5</a></li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-6-q3-2026-september-december">Writing Forecast Q3 2026 – Test 6</a></li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-7-q3-2026-september-december">Writing Forecast Q3 2026 – Test 7</a></li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-8-q3-2026-september-december">Writing Forecast Q3 2026 – Test 8</a></li>
</ul>

<h2>10 đề IELTS Writing Forecast Academic chọn lọc bổ sung</h2>
<p>Mở rộng kho ý tưởng và cấu trúc diễn đạt với 10 bộ đề Academic sát cấu trúc thi thật:</p>
<ul>
  <li><a href="/writing/ielts-forecast-academic-writing-test-1">IELTS Forecast Writing – Test 1</a> · <a href="/writing/ielts-forecast-academic-writing-test-2">Test 2</a> · <a href="/writing/ielts-forecast-academic-writing-test-3">Test 3</a> · <a href="/writing/ielts-forecast-academic-writing-test-4">Test 4</a> · <a href="/writing/ielts-forecast-academic-writing-test-5">Test 5</a></li>
  <li><a href="/writing/ielts-forecast-academic-writing-test-6">IELTS Forecast Writing – Test 6</a> · <a href="/writing/ielts-forecast-academic-writing-test-7">Test 7</a> · <a href="/writing/ielts-forecast-academic-writing-test-8">Test 8</a> · <a href="/writing/ielts-forecast-academic-writing-test-9">Test 9</a> · <a href="/writing/ielts-forecast-academic-writing-test-10">Test 10</a></li>
</ul>

<h2>5 nhóm chủ đề Writing Task 2 xuất hiện dày đặc năm 2026</h2>
<table>
  <thead>
    <tr><th>Chủ đề lớn</th><th>Góc độ ra đề hay gặp</th><th>Cặp ý tưởng ăn điểm Band 7.0+</th></tr>
  </thead>
  <tbody>
    <tr><td><strong>Công nghệ &amp; AI</strong></td><td>AI thay thế lao động, giáo dục trực tuyến, mạng xã hội</td><td>Nâng năng suất &amp; cá nhân hóa học tập vs. mất việc làm giản đơn &amp; giảm tư duy phản biện</td></tr>
    <tr><td><strong>Đô thị hóa &amp; Nhà ở</strong></td><td>Tắc đường, không gian xanh, chi phí sinh hoạt thành phố</td><td>Quy hoạch giao thông công cộng đồng bộ vs. giãn dân bằng hạ tầng vùng vệ tinh</td></tr>
    <tr><td><strong>Môi trường &amp; Năng lượng</strong></td><td>Thuế carbon, giao thông xanh, trách nhiệm chính phủ hay cá nhân</td><td>Chính sách vĩ mô tạo đòn bẩy kinh tế kết hợp thay đổi thói quen tiêu dùng</td></tr>
    <tr><td><strong>Giáo dục &amp; Nghề nghiệp</strong></td><td>Đại học vs. học nghề, kỹ năng mềm, áp lực điểm số</td><td>Phát triển tư duy nền tảng song hành với năng lực thích ứng thị trường lao động</td></tr>
    <tr><td><strong>Sức khỏe &amp; Lối sống</strong></td><td>Đồ ăn nhanh, ít vận động, cân bằng công việc – cuộc sống</td><td>Đánh thuế thực phẩm nhiều đường kết hợp đầu tư không gian thể chất cộng đồng</td></tr>
  </tbody>
</table>

<h2>Quy trình luyện Writing Forecast tăng 1.0 Band trong 4 tuần</h2>
<ol>
  <li><strong>Ôn khung viết chuẩn trước khi viết full bài:</strong> Nắm chắc cấu trúc Overview Task 1 và lập luận PEEL ở Task 2 trong bài <a href="/blog/cach-viet-ielts-writing-task-1-va-task-2-band-7-plus">Cách viết IELTS Writing Task 1 &amp; Task 2 Band 7.0+</a>.</li>
  <li><strong>Luyện bài tập tách kỹ năng:</strong> Nếu hay yếu đoạn Overview hoặc bị lặp từ, làm 15 phút mỗi ngày tại <a href="/writing/exercises">Bài tập luyện Writing theo kỹ năng</a>.</li>
  <li><strong>Viết lại lần 2 sau khi chấm chữa:</strong> Thay vì viết 18 đề vội vàng rồi bỏ đó, hãy chọn 8–10 đề, sửa lỗi ngữ pháp/collocation theo góp ý và viết lại phiên bản hoàn chỉnh.</li>
</ol>
`,
    content_en: `
<p>Our <strong>IELTS Writing Forecast 2026</strong> collection brings together 18 Task 1 &amp; Task 2 exam sets covering high-frequency 2026 topics—AI and employment, urban planning, sustainability, education, and public health—inside the <a href="/writing">IELTS Writing Lab</a>.</p>
<h2>Q3 2026 Writing Forecast Prompts (Tests 1–8)</h2>
<ul>
  <li><a href="/writing/forecast-ielts-academic-writing-test-1-q3-2026-september-december">Writing Forecast Q3 2026 – Test 1</a> · <a href="/writing/forecast-ielts-academic-writing-test-2-q3-2026-september-december">Test 2</a> · <a href="/writing/forecast-ielts-academic-writing-test-3-q3-2026-september-december">Test 3</a> · <a href="/writing/forecast-ielts-academic-writing-test-4-q3-2026-september-december">Test 4</a></li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-5-q3-2026-september-december">Writing Forecast Q3 2026 – Test 5</a> · <a href="/writing/forecast-ielts-academic-writing-test-6-q3-2026-september-december">Test 6</a> · <a href="/writing/forecast-ielts-academic-writing-test-7-q3-2026-september-december">Test 7</a> · <a href="/writing/forecast-ielts-academic-writing-test-8-q3-2026-september-december">Test 8</a></li>
</ul>
<h2>Additional Forecast Academic Writing Sets (Tests 1–10)</h2>
<ul>
  <li><a href="/writing/ielts-forecast-academic-writing-test-1">Forecast Writing Test 1</a> · <a href="/writing/ielts-forecast-academic-writing-test-2">Test 2</a> · <a href="/writing/ielts-forecast-academic-writing-test-3">Test 3</a> · <a href="/writing/ielts-forecast-academic-writing-test-4">Test 4</a> · <a href="/writing/ielts-forecast-academic-writing-test-5">Test 5</a></li>
  <li><a href="/writing/ielts-forecast-academic-writing-test-6">Forecast Writing Test 6</a> · <a href="/writing/ielts-forecast-academic-writing-test-7">Test 7</a> · <a href="/writing/ielts-forecast-academic-writing-test-8">Test 8</a> · <a href="/writing/ielts-forecast-academic-writing-test-9">Test 9</a> · <a href="/writing/ielts-forecast-academic-writing-test-10">Test 10</a></li>
</ul>
<h2>How to Maximize Your Score</h2>
<p>Pair timed 60-minute essays with targeted drills in <a href="/writing/exercises">Writing Exercises</a> and review our <a href="/blog/cach-viet-ielts-writing-task-1-va-task-2-band-7-plus">Band 7.0+ Writing Framework</a> after every submission.</p>
`,
  },

  // =========================================================================
  // 11. PILLAR: IELTS SPEAKING FORECAST 2026
  // =========================================================================
  {
    slug: "de-thi-ielts-speaking-forecast-2026-part-1-2-3",
    title_vi: "IELTS Speaking Forecast 2026 Part 1, 2, 3 mới nhất",
    title_en: "IELTS Speaking Forecast 2026: 18 Full Part 1, 2 & 3 Practice Tests",
    excerpt_vi:
      "Tổng hợp 18 bộ đề IELTS Speaking Forecast 2026 đầy đủ Part 1, Part 2 Cue Card và Part 3 kèm phòng thi giả lập AI chấm điểm 4 tiêu chí theo chuẩn giám khảo.",
    excerpt_en:
      "Practice 18 complete IELTS Speaking Forecast 2026 tests covering Part 1, Part 2 Cue Cards, and Part 3 discussions with AI pronunciation and fluency feedback.",
    category: "Speaking",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 7,
    is_featured: true,
    tags: ["IELTS Speaking Forecast 2026", "IELTS Speaking", "Forecast 2026", "Speaking Part 2"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-06T11:00:00.000Z",
    seo_meta: {
      metaTitle: "IELTS Speaking Forecast 2026 Part 1, 2, 3 mới nhất",
      metaDescription:
        "Bộ 18 đề IELTS Speaking Forecast 2026 đủ Part 1, Part 2 Cue Card và Part 3 kèm phòng thi giả lập AI chấm 4 tiêu chí Fluency, Vocabulary, Grammar, Phát âm.",
      primaryKeyword: "IELTS Speaking Forecast 2026",
      secondaryKeywords: [
        "đề thi Speaking Forecast Q3 2026",
        "Cue Card IELTS Speaking 2026",
        "luyện nói IELTS online có AI chấm",
        "IELTS Speaking Part 2 3 2026",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Bộ 18 đề IELTS Speaking Forecast 2026 Part 1 2 3 trên Ôn IELTS",
      ogImageAlt: "Bộ 18 đề IELTS Speaking Forecast 2026 Part 1 2 3 trên Ôn IELTS",
    },
    content_vi: `
<p>Không giống Reading hay Listening, ngân hàng câu hỏi Speaking được lặp lại theo chu kỳ 4 tháng/quý nên việc luyện kỹ bộ <strong>IELTS Speaking Forecast 2026</strong> giúp bạn giảm áp lực phòng thi và giữ độ trôi chảy tự nhiên ngay từ câu mở đầu. Bạn có thể bấm ghi âm luyện nói trực tiếp 18 bộ đề đầy đủ Part 1–2–3 tại <a href="/speaking">Phòng thi IELTS Speaking</a>.</p>

<h2>8 bộ đề IELTS Speaking Forecast 2026 Quý 3 (Tháng 9 – 12)</h2>
<p>Mỗi đề dưới đây đều giữ đúng định dạng phòng thi thật: 4–5 câu Part 1, 1 thẻ Cue Card Part 2 (1 phút chuẩn bị + 2 phút nói) và 4–6 câu thảo luận sâu ở Part 3:</p>
<ul>
  <li><a href="/speaking/forecast-ielts-academic-speaking-test-1-q3-2026-september-december">Speaking Forecast Q3 2026 – Test 1</a></li>
  <li><a href="/speaking/forecast-ielts-academic-speaking-test-2-q3-2026-september-december">Speaking Forecast Q3 2026 – Test 2</a></li>
  <li><a href="/speaking/forecast-ielts-academic-speaking-test-3-q3-2026-september-december">Speaking Forecast Q3 2026 – Test 3</a></li>
  <li><a href="/speaking/forecast-ielts-academic-speaking-test-4-q3-2026-september-december">Speaking Forecast Q3 2026 – Test 4</a></li>
  <li><a href="/speaking/forecast-ielts-academic-speaking-test-5-q3-2026-september-december">Speaking Forecast Q3 2026 – Test 5</a></li>
  <li><a href="/speaking/forecast-ielts-academic-speaking-test-6-q3-2026-september-december">Speaking Forecast Q3 2026 – Test 6</a></li>
  <li><a href="/speaking/forecast-ielts-academic-speaking-test-7-q3-2026-september-december">Speaking Forecast Q3 2026 – Test 7</a></li>
  <li><a href="/speaking/forecast-ielts-academic-speaking-test-8-q3-2026-september-december">Speaking Forecast Q3 2026 – Test 8</a></li>
</ul>

<h2>10 bộ đề IELTS Speaking Forecast tổng hợp (Test 1 – Test 10)</h2>
<p>Phủ thêm các nhóm đề tả người, tả trải nghiệm, đồ vật công nghệ và địa điểm quen thuộc để bạn gộp ý thông minh (grouping topics):</p>
<ul>
  <li><a href="/speaking/ielts-forecast-academic-speaking-test-1">IELTS Forecast Speaking – Test 1</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-2">Test 2</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-3">Test 3</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-4">Test 4</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-5">Test 5</a></li>
  <li><a href="/speaking/ielts-forecast-academic-speaking-test-6">IELTS Forecast Speaking – Test 6</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-7">Test 7</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-8">Test 8</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-9">Test 9</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-10">Test 10</a></li>
</ul>

<h2>Chiến thuật gộp đề Part 2 Cue Card (Nói 1 câu chuyện cho 5 đề)</h2>
<p>Sai lầm lớn nhất khi ôn bộ Forecast là học thuộc từng bài mẫu riêng lẻ, khiến giọng nói cứng và dễ bị giám khảo trừ điểm <em>Fluency &amp; Coherence</em>. Hãy xây 4 "câu chuyện lõi" có thật của chính bạn:</p>
<ol>
  <li><strong>1 nhân vật truyền cảm hứng:</strong> Dùng chung cho đề <em>Describe a person who helped you / someone creative / a good leader / an old person you admire</em>.</li>
  <li><strong>1 chuyến đi hoặc địa điểm yên tĩnh:</strong> Dùng chung cho đề <em>a place far from home / a memorable trip / a quiet place to study / a crowded place</em>.</li>
  <li><strong>1 dự án hoặc kỹ năng mới học:</strong> Dùng chung cho đề <em>a difficult goal / a skill you learned online / teamwork / something you felt proud of</em>.</li>
  <li><strong>1 món đồ công nghệ / cuốn sách:</strong> Dùng chung cho đề <em>an invention / a useful app / a gift you received / something you cannot live without</em>.</li>
</ol>

<h2>Kết hợp luyện phát âm và phản xạ Part 3</h2>
<p>Song song với việc bấm giờ nói đủ 11–14 phút trên bộ Forecast, bạn hãy sửa lỗi âm cuối, trọng âm từ tại <a href="/pronunciation">Phòng luyện phát âm IELTS</a> và đọc thêm khung trả lời 3 phần trong bài <a href="/blog/lo-trinh-tu-hoc-ielts-speaking-part-1-2-3-tai-nha">Lộ trình tự học IELTS Speaking Part 1, 2, 3 tại nhà</a>.</p>
`,
    content_en: `
<p>Because IELTS Speaking prompts rotate quarterly, practicing our 18 <strong>IELTS Speaking Forecast 2026</strong> sets inside the <a href="/speaking">IELTS Speaking Room</a> helps you build natural fluency across Part 1, Part 2 Cue Cards, and Part 3 discussions.</p>
<h2>Q3 2026 Speaking Forecast Sets (Tests 1–8)</h2>
<ul>
  <li><a href="/speaking/forecast-ielts-academic-speaking-test-1-q3-2026-september-december">Speaking Forecast Q3 2026 – Test 1</a> · <a href="/speaking/forecast-ielts-academic-speaking-test-2-q3-2026-september-december">Test 2</a> · <a href="/speaking/forecast-ielts-academic-speaking-test-3-q3-2026-september-december">Test 3</a> · <a href="/speaking/forecast-ielts-academic-speaking-test-4-q3-2026-september-december">Test 4</a></li>
  <li><a href="/speaking/forecast-ielts-academic-speaking-test-5-q3-2026-september-december">Speaking Forecast Q3 2026 – Test 5</a> · <a href="/speaking/forecast-ielts-academic-speaking-test-6-q3-2026-september-december">Test 6</a> · <a href="/speaking/forecast-ielts-academic-speaking-test-7-q3-2026-september-december">Test 7</a> · <a href="/speaking/forecast-ielts-academic-speaking-test-8-q3-2026-september-december">Test 8</a></li>
</ul>
<h2>Additional Forecast Speaking Tests (Tests 1–10)</h2>
<ul>
  <li><a href="/speaking/ielts-forecast-academic-speaking-test-1">Forecast Speaking Test 1</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-2">Test 2</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-3">Test 3</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-4">Test 4</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-5">Test 5</a></li>
  <li><a href="/speaking/ielts-forecast-academic-speaking-test-6">Forecast Speaking Test 6</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-7">Test 7</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-8">Test 8</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-9">Test 9</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-10">Test 10</a></li>
</ul>
<h2>Smart Topic Grouping</h2>
<p>Build 4 personal core stories instead of memorizing scripts, polish weak sounds in the <a href="/pronunciation">Pronunciation Trainer</a>, and follow our <a href="/blog/lo-trinh-tu-hoc-ielts-speaking-part-1-2-3-tai-nha">Self-Study Speaking Roadmap</a>.</p>
`,
  },

  // =========================================================================
  // 12. DEEP-DIVE: CAMBRIDGE IELTS 21 FULL 4 SKILLS
  // =========================================================================
  {
    slug: "giai-chi-tiet-cambridge-ielts-21-full-4-ky-nang",
    title_vi: "Giải chi tiết Cambridge IELTS 21 full 4 kỹ năng mới nhất",
    title_en: "Cambridge IELTS 21 Complete Guide & Practice Tests (All 4 Skills)",
    excerpt_vi:
      "Review độ khó, xu hướng ra đề mới nhất và mở nhanh trọn bộ 16 đề Cambridge IELTS 21 đủ Reading, Listening, Writing, Speaking kèm đáp án & lời giải Việt–Anh.",
    excerpt_en:
      "Explore our complete Cambridge IELTS 21 breakdown with direct links to all 16 Reading, Listening, Writing, and Speaking tests plus bilingual answer explanations.",
    category: "Luyện đề",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 8,
    is_featured: false,
    tags: ["Cambridge IELTS 21", "Giải đề Cambridge", "IELTS Reading", "IELTS Listening"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-06T10:30:00.000Z",
    seo_meta: {
      metaTitle: "Giải chi tiết Cambridge IELTS 21 full 4 kỹ năng mới nhất",
      metaDescription:
        "Review độ khó và giải chi tiết Cambridge IELTS 21 đủ 4 Test Reading, Listening, Writing, Speaking có đáp án, transcript và lời giải Việt–Anh chuẩn CBT.",
      primaryKeyword: "Cambridge IELTS 21",
      secondaryKeywords: [
        "Cambridge IELTS 21 Reading có đáp án",
        "Cambridge IELTS 21 Listening audio",
        "Cambridge IELTS 21 Writing Speaking",
        "giải chi tiết Cam 21",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Giải chi tiết Cambridge IELTS 21 đầy đủ 4 kỹ năng trên Ôn IELTS",
      ogImageAlt: "Giải chi tiết Cambridge IELTS 21 đầy đủ 4 kỹ năng trên Ôn IELTS",
    },
    content_vi: `
<p><strong>Cambridge IELTS 21</strong> là ấn phẩm mới nhất trong bộ sách luyện đề chuẩn của Cambridge, phản ánh chính xác nhất xu hướng ra đề thi IELTS trên máy tính hiện nay. Khác với các cuốn đời cũ, đề đọc và nghe trong cuốn 21 tăng cường độ paraphrase tự nhiên và giảm dần các từ khóa lộ liễu. Dưới đây là bản tổng hợp trọn bộ 16 bài thi kèm lời giải chi tiết Việt–Anh để bạn luyện ngay trên giao diện CBT.</p>

<h2>Trọn bộ 16 đề Cambridge IELTS 21 (Reading, Listening, Writing, Speaking)</h2>
<table>
  <thead>
    <tr><th>Test</th><th>Reading (60 phút)</th><th>Listening (30 phút)</th><th>Writing (60 phút)</th><th>Speaking (14 phút)</th></tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Test 1</strong></td>
      <td><a href="/tests/cambridge-ielts-21-academic-reading-test-1">Cam 21 Reading T1</a></td>
      <td><a href="/tests/cam21-academic-listening-test1">Cam 21 Listening T1</a></td>
      <td><a href="/writing/cambridge-ielts-21-academic-writing-test-1">Cam 21 Writing T1</a></td>
      <td><a href="/speaking/cambridge-ielts-21-academic-speaking-test-1">Cam 21 Speaking T1</a></td>
    </tr>
    <tr>
      <td><strong>Test 2</strong></td>
      <td><a href="/tests/cambridge-ielts-21-academic-reading-test-2">Cam 21 Reading T2</a></td>
      <td><a href="/tests/cam21-academic-listening-test2">Cam 21 Listening T2</a></td>
      <td><a href="/writing/cambridge-ielts-21-academic-writing-test-2">Cam 21 Writing T2</a></td>
      <td><a href="/speaking/cambridge-ielts-21-academic-speaking-test-2">Cam 21 Speaking T2</a></td>
    </tr>
    <tr>
      <td><strong>Test 3</strong></td>
      <td><a href="/tests/cambridge-ielts-21-academic-reading-test-3">Cam 21 Reading T3</a></td>
      <td><a href="/tests/cam21-academic-listening-test3">Cam 21 Listening T3</a></td>
      <td><a href="/writing/cambridge-ielts-21-academic-writing-test-3">Cam 21 Writing T3</a></td>
      <td><a href="/speaking/cambridge-ielts-21-academic-speaking-test-3">Cam 21 Speaking T3</a></td>
    </tr>
    <tr>
      <td><strong>Test 4</strong></td>
      <td><a href="/tests/cambridge-ielts-21-academic-reading-test-4">Cam 21 Reading T4</a></td>
      <td><a href="/tests/cambridge-ielts-21-academic-listening-test-4">Cam 21 Listening T4</a></td>
      <td><a href="/writing/cambridge-ielts-21-academic-writing-test-4">Cam 21 Writing T4</a></td>
      <td><a href="/speaking/cambridge-ielts-21-academic-speaking-test-4">Cam 21 Speaking T4</a></td>
    </tr>
  </tbody>
</table>

<h2>Review độ khó Cambridge IELTS 21 so với Cam 19 &amp; Cam 20</h2>
<ul>
  <li><strong>Reading:</strong> Passage 1 vẫn thiên về Note/Table Completion và True/False/Not Given giúp ăn chắc 11–13/13 câu; Passage 3 tập trung vào lập luận khoa học xã hội – nhận thức học yêu cầu đọc hiểu quan điểm tác giả (Yes/No/Not Given và Summary with Word Bank).</li>
  <li><strong>Listening:</strong> Phần 1 không còn đọc mẫu ví dụ như các cuốn Cam 10–13, vào thẳng câu 1 sau đoạn giới thiệu ngắn; Part 3 &amp; Part 4 có mật độ thông tin nhanh hơn và nhiều từ đồng nghĩa học thuật.</li>
  <li><strong>Writing &amp; Speaking:</strong> Đề Task 1 đa dạng biểu đồ so sánh theo thời gian kết hợp bản đồ/quy trình; câu hỏi Speaking Part 3 đòi hỏi phân tích đa chiều theo tác động xã hội dài hạn.</li>
</ul>

<h2>Thời điểm vàng để làm Cambridge IELTS 21</h2>
<p>Đừng mở cuốn 21 ngay ngày đầu mới ôn vì sẽ lãng phí nguồn đề sát thật nhất. Hãy làm theo trình tự sau:</p>
<ol>
  <li>Xây kỹ năng và độ chắc tay từ cuốn 14–19 trong bộ <a href="/blog/tron-bo-cambridge-ielts-10-21-co-dap-an">Trọn bộ Cambridge IELTS 10-21</a>.</li>
  <li>Trước ngày thi 3–4 tuần, làm cuốn 20 (<a href="/tests/cambridge-ielts-20-academic-reading-test-1">Cam 20 Reading Test 1</a>, <a href="/tests/cambridge-ielts-20-academic-listening-test-1">Cam 20 Listening Test 1</a>) để căn nhịp giờ.</li>
  <li>Trong 2 tuần cuối trước ngày thi thật, làm trọn bộ 4 Test của <strong>Cambridge IELTS 21</strong> như 4 buổi thi thử nghiêm túc (Mock Test liền mạch Listening → Reading → Writing), chấm Band ngay và mổ xẻ từng câu sai bằng phần giải thích song ngữ đi kèm.</li>
</ol>
`,
    content_en: `
<p><strong>Cambridge IELTS 21</strong> is the most up-to-date benchmark for computer-delivered IELTS, featuring realistic paraphrasing, modern Listening pacing, and balanced Writing and Speaking prompts.</p>
<h2>Direct Access to All 16 Cambridge IELTS 21 Tests</h2>
<ul>
  <li>Reading: <a href="/tests/cambridge-ielts-21-academic-reading-test-1">Test 1</a> · <a href="/tests/cambridge-ielts-21-academic-reading-test-2">Test 2</a> · <a href="/tests/cambridge-ielts-21-academic-reading-test-3">Test 3</a> · <a href="/tests/cambridge-ielts-21-academic-reading-test-4">Test 4</a></li>
  <li>Listening: <a href="/tests/cam21-academic-listening-test1">Test 1</a> · <a href="/tests/cam21-academic-listening-test2">Test 2</a> · <a href="/tests/cam21-academic-listening-test3">Test 3</a> · <a href="/tests/cambridge-ielts-21-academic-listening-test-4">Test 4</a></li>
  <li>Writing: <a href="/writing/cambridge-ielts-21-academic-writing-test-1">Test 1</a> · <a href="/writing/cambridge-ielts-21-academic-writing-test-2">Test 2</a> · <a href="/writing/cambridge-ielts-21-academic-writing-test-3">Test 3</a> · <a href="/writing/cambridge-ielts-21-academic-writing-test-4">Test 4</a></li>
  <li>Speaking: <a href="/speaking/cambridge-ielts-21-academic-speaking-test-1">Test 1</a> · <a href="/speaking/cambridge-ielts-21-academic-speaking-test-2">Test 2</a> · <a href="/speaking/cambridge-ielts-21-academic-speaking-test-3">Test 3</a> · <a href="/speaking/cambridge-ielts-21-academic-speaking-test-4">Test 4</a></li>
</ul>
<h2>When to Take Cambridge 21</h2>
<p>Save all four tests for your final two weeks before exam day as full timed mock tests after completing earlier volumes from our <a href="/blog/tron-bo-cambridge-ielts-10-21-co-dap-an">Cambridge IELTS 10–21 Guide</a>.</p>
`,
  },

  // =========================================================================
  // 13. PILLAR: IELTS RECENT ACTUAL TEST, VOL 1-9, PLUS, TRAINER, COLLINS
  // =========================================================================
  {
    slug: "bo-de-ielts-recent-actual-test-va-vol-1-9-co-dap-an",
    title_vi: "Bộ đề IELTS Recent Actual Test & Vol 1-9 có đáp án",
    title_en: "IELTS Recent Actual Tests, Vol 1-9, Plus & Trainer Practice Hub",
    excerpt_vi:
      "Hết sách Cambridge thì luyện gì tiếp? Tổng hợp bộ IELTS Recent Actual Test, IELTS Vol 1-9, Practice Test Plus, Collins, IELTS Trainer & Official Guide có đáp án.",
    excerpt_en:
      "Finished Cambridge IELTS? Keep improving with IELTS Recent Actual Tests, IELTS Vol 1-9, Practice Test Plus, Collins, IELTS Trainer, and Official Cambridge Guide online.",
    category: "Luyện đề",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 8,
    is_featured: false,
    tags: ["IELTS Recent Actual Test", "IELTS Vol 1-9", "IELTS Practice Test Plus", "Luyện đề IELTS"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-06T10:00:00.000Z",
    seo_meta: {
      metaTitle: "Bộ đề IELTS Recent Actual Test & Vol 1-9 có đáp án",
      metaDescription:
        "Tổng hợp bộ đề IELTS Recent Actual Test, IELTS Vol 1-9, Practice Test Plus, Collins và IELTS Trainer có đáp án & giải thích chi tiết chuẩn thi máy tính.",
      primaryKeyword: "IELTS Recent Actual Test",
      secondaryKeywords: [
        "bộ đề IELTS Vol 1-9 có đáp án",
        "IELTS Practice Test Plus online",
        "Official Cambridge Guide to IELTS",
        "IELTS Trainer 1 2 online",
        "Collins Practice Tests for IELTS",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Tổng hợp bộ đề IELTS Recent Actual Test và IELTS Vol 1-9 trên Ôn IELTS",
      ogImageAlt: "Tổng hợp bộ đề IELTS Recent Actual Test và IELTS Vol 1-9 trên Ôn IELTS",
    },
    content_vi: `
<p>Sau khi hoàn thành bộ <a href="/blog/tron-bo-cambridge-ielts-10-21-co-dap-an">Cambridge IELTS 10-21</a>, câu hỏi lớn nhất của các bạn mục tiêu Band 7.0–8.5 là nên luyện tiếp bộ sách nào để không bị hụt nguồn đề chất lượng. Trên Ôn IELTS, toàn bộ kho đề mở rộng gồm <strong>IELTS Recent Actual Test</strong>, <strong>IELTS Vol 1–9</strong>, <strong>Practice Test Plus</strong>, <strong>IELTS Trainer 1 &amp; 2</strong>, <strong>Collins</strong> và <strong>Official Cambridge Guide</strong> đều đã có sẵn bản thi máy tính kèm đáp án chi tiết.</p>

<h2>Bảng so sánh độ khó bộ IELTS Recent Actual Test &amp; các bộ luyện đề nâng cao</h2>
<table>
  <thead>
    <tr><th>Bộ đề trên Ôn IELTS</th><th>Độ khó so với đề thật</th><th>Điểm mạnh nổi bật</th><th>Phù hợp nhất cho</th></tr>
  </thead>
  <tbody>
    <tr><td><strong>Official Cambridge Guide &amp; Road to IELTS</strong></td><td>9.5/10 (Rất chuẩn)</td><td>Ra đề bởi chính Cambridge &amp; British Council</td><td>Band 5.5 – 7.5 cần bám sát phong cách đề gốc</td></tr>
    <tr><td><strong>IELTS Recent Actual Test</strong></td><td>10/10 (Sát đề thi thật)</td><td>Tổng hợp từ các bài thi thật nhiều đợt gần đây</td><td>Band 6.5 – 8.5 luyện tăng tốc trước kỳ thi</td></tr>
    <tr><td><strong>IELTS Vol 1 – Vol 9</strong></td><td>10–10.5/10 (Khó &amp; sâu)</td><td>Hơn 170 đề Reading &amp; Listening chuyên sâu</td><td>Người ôn lâu dài cần ngân hàng đề cực lớn</td></tr>
    <tr><td><strong>IELTS Trainer 1 &amp; 2</strong></td><td>10/10</td><td>Bẫy Reading sắc, phù hợp rèn kỹ năng đọc kỹ</td><td>Band 6.5 – 8.0 muốn bứt phá Passage 3</td></tr>
    <tr><td><strong>IELTS Practice Test Plus 1–3</strong></td><td>11/10 (Khó hơn đề thật)</td><td>Từ vựng học thuật dày, câu hỏi suy luận cao</td><td>Thí sinh nhắm Band 7.5 – 8.5+ muốn "ép trình"</td></tr>
    <tr><td><strong>Collins Practice Tests for IELTS</strong></td><td>9/10</td><td>Chủ đề đa dạng, hợp luyện tăng sức bền</td><td>Band 5.5 – 7.0 cần mở rộng chủ đề đọc–nghe</td></tr>
  </tbody>
</table>

<h2>Mở nhanh bộ đề IELTS Recent Actual Test &amp; Vol 1–9</h2>
<h3>IELTS Recent Actual Test (Reading, Listening, Writing, Speaking)</h3>
<ul>
  <li>Reading: <a href="/tests/ielts-recent-actual-test-1-academic-reading-test-1">Actual Reading Vol 1 – Test 1</a> · <a href="/tests/ielts-recent-actual-test-1-academic-reading-test-2">Test 2</a> · <a href="/tests/ielts-recent-actual-test-1-academic-reading-test-3">Test 3</a> · <a href="/tests/ielts-recent-actual-test-1-academic-reading-test-4">Test 4</a></li>
  <li>Listening: <a href="/tests/ielts-recent-actual-test-1-academic-listening-test-1">Actual Listening Vol 1 – Test 1</a> · <a href="/tests/ielts-recent-actual-test-1-academic-listening-test-2">Test 2</a> · <a href="/tests/ielts-recent-actual-test-1-academic-listening-test-3">Test 3</a></li>
  <li>Writing &amp; Speaking: <a href="/writing/ielts-recent-actual-test-1-academic-writing-test-1">Actual Writing Test 1</a> · <a href="/speaking/ielts-recent-actual-test-1-academic-speaking-test-1">Actual Speaking Test 1</a></li>
</ul>

<h3>Bộ đề IELTS Vol 1 – Vol 9 (Reading &amp; Listening)</h3>
<ul>
  <li>Reading Vol 1–5: <a href="/tests/ielts-vol-1-academic-reading-test-1">Vol 1 Test 1</a> · <a href="/tests/ielts-vol-2-academic-reading-test-1">Vol 2 Test 1</a> · <a href="/tests/ielts-vol-3-academic-reading-test-1">Vol 3 Test 1</a> · <a href="/tests/ielts-vol-4-academic-reading-test-1">Vol 4 Test 1</a> · <a href="/tests/ielts-vol-5-academic-reading-test-1">Vol 5 Test 1</a></li>
  <li>Reading Vol 6–9: <a href="/tests/ielts-vol-6-academic-reading-test-1">Vol 6 Test 1</a> · <a href="/tests/ielts-vol-7-academic-reading-test-1">Vol 7 Test 1</a> · <a href="/tests/ielts-vol-8-academic-reading-test-1">Vol 8 Test 1</a> · <a href="/tests/ielts-vol-9-academic-reading-test-1">Vol 9 Test 1</a></li>
  <li>Listening Vol 1–5: <a href="/tests/ielts-vol-1-academic-listening-test-1">Vol 1 Test 1</a> · <a href="/tests/ielts-vol-2-academic-listening-test-1">Vol 2 Test 1</a> · <a href="/tests/ielts-vol-3-academic-listening-test-1">Vol 3 Test 1</a> · <a href="/tests/ielts-vol-4-academic-listening-test-1">Vol 4 Test 1</a> · <a href="/tests/ielts-vol-5-academic-listening-test-1">Vol 5 Test 1</a></li>
</ul>

<h2>Các bộ sách kinh điển khác đã có sẵn bản thi máy tính</h2>
<ul>
  <li><strong>Official Cambridge Guide to IELTS:</strong> <a href="/tests/official-cambridge-guide-to-ielts-academic-reading-test-1">Reading Test 1</a> · <a href="/tests/official-cambridge-guide-to-ielts-academic-reading-test-2">Reading Test 2</a> · <a href="/tests/official-cambridge-guide-to-ielts-academic-listening-test-1">Listening Test 1</a></li>
  <li><strong>IELTS Trainer 1 &amp; 2:</strong> <a href="/tests/ielts-trainer-1-academic-reading-test-1">Trainer 1 Reading T1</a> · <a href="/tests/ielts-trainer-2-academic-reading-test-1">Trainer 2 Reading T1</a> · <a href="/tests/ielts-trainer-1-academic-listening-test-1">Trainer 1 Listening T1</a></li>
  <li><strong>IELTS Practice Test Plus:</strong> <a href="/tests/ielts-practice-test-plus-1-academic-reading-test-1">Plus 1 Reading T1</a> · <a href="/tests/ielts-practice-test-plus-1-academic-reading-test-2">Plus 1 Reading T2</a> · <a href="/tests/ielts-practice-test-plus-1-academic-listening-test-1">Plus 1 Listening T1</a></li>
  <li><strong>Collins &amp; Road to IELTS:</strong> <a href="/tests/collins-practice-tests-for-ielts-1-academic-reading-test-1">Collins 1 Reading T1</a> · <a href="/tests/road-to-ielts-academic-reading-test-1">Road to IELTS Reading T1</a></li>
</ul>

<h2>Thứ tự luyện đề tối ưu không bị quá tải</h2>
<p>Nếu mục tiêu 6.5–7.0, hãy đi theo trục <em>Official Cambridge Guide → Cambridge 14–19 → Recent Actual Test</em>. Nếu mục tiêu 7.5–8.5+, hãy thêm <em>IELTS Trainer 1–2 → IELTS Vol 6–9 → Practice Test Plus</em> rồi chốt giai đoạn cuối bằng <a href="/blog/giai-chi-tiet-cambridge-ielts-21-full-4-ky-nang">Cambridge IELTS 21</a> và bộ Forecast 2026 trên <a href="/tests/reading">Kho đề Reading</a> &amp; <a href="/tests/listening">Kho đề Listening</a>.</p>
`,
    content_en: `
<p>Once you finish <a href="/blog/tron-bo-cambridge-ielts-10-21-co-dap-an">Cambridge IELTS 10–21</a>, keep pushing your score with <strong>IELTS Recent Actual Test</strong>, <strong>IELTS Vol 1–9</strong>, <strong>Practice Test Plus</strong>, <strong>IELTS Trainer 1 &amp; 2</strong>, <strong>Collins</strong>, and the <strong>Official Cambridge Guide</strong>—all ready for computer-delivered practice on Ôn IELTS.</p>
<h2>Quick Launch Links</h2>
<ul>
  <li>Actual Tests: <a href="/tests/ielts-recent-actual-test-1-academic-reading-test-1">Actual Reading T1</a> · <a href="/tests/ielts-recent-actual-test-1-academic-listening-test-1">Actual Listening T1</a></li>
  <li>IELTS Vol Series: <a href="/tests/ielts-vol-1-academic-reading-test-1">Vol 1 Reading</a> · <a href="/tests/ielts-vol-5-academic-reading-test-1">Vol 5 Reading</a> · <a href="/tests/ielts-vol-9-academic-reading-test-1">Vol 9 Reading</a></li>
  <li>Official &amp; Advanced Books: <a href="/tests/official-cambridge-guide-to-ielts-academic-reading-test-1">Official Guide</a> · <a href="/tests/ielts-trainer-1-academic-reading-test-1">IELTS Trainer 1</a> · <a href="/tests/ielts-practice-test-plus-1-academic-reading-test-1">Practice Test Plus 1</a> · <a href="/tests/collins-practice-tests-for-ielts-1-academic-reading-test-1">Collins 1</a></li>
</ul>
<h2>Recommended Progression</h2>
<p>Work from Official Cambridge Guide and Cambridge 14–19 into Recent Actual Tests and IELTS Vol 6–9, then peak with <a href="/blog/giai-chi-tiet-cambridge-ielts-21-full-4-ky-nang">Cambridge IELTS 21</a> right before exam day.</p>
`,
  },

  // =========================================================================
  // 14. PILLAR: COMPUTER-DELIVERED IELTS 2026 (CBT)
  // =========================================================================
  {
    slug: "kinh-nghiem-thi-ielts-tren-may-tinh-2026",
    title_vi: "Kinh nghiệm thi IELTS trên máy tính 2026 (CBT) đạt điểm cao",
    title_en: "Computer-Delivered IELTS 2026 Guide: UI Tips, Timing & Strategy",
    excerpt_vi:
      "Trọn bộ kinh nghiệm thi IELTS trên máy tính 2026 tại British Council & IDP: tận dụng Highlight/Notes, mẹo Reading chia đôi màn hình, Writing đếm từ và One Skill Retake.",
    excerpt_en:
      "Master computer-delivered IELTS in 2026: split-screen Reading workflow, Listening 2-minute review strategy, Writing word-count advantages, and One Skill Retake rules.",
    category: "Kiến thức IELTS",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 7,
    is_featured: false,
    tags: ["Thi IELTS trên máy tính", "IELTS CBT 2026", "Kinh nghiệm thi IELTS", "One Skill Retake"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-06T09:30:00.000Z",
    seo_meta: {
      metaTitle: "Kinh nghiệm thi IELTS trên máy tính 2026 (CBT) đạt điểm cao",
      metaDescription:
        "Hướng dẫn chi tiết cách thi IELTS trên máy tính 2026 tại BC & IDP: thao tác highlight, đếm từ, One Skill Retake và cách luyện phòng thi CBT sát thật 100%.",
      primaryKeyword: "thi IELTS trên máy tính",
      secondaryKeywords: [
        "thi IELTS trên máy tính 2026",
        "kinh nghiệm thi IELTS CBT BC IDP",
        "IELTS One Skill Retake 2026",
        "phòng thi thử IELTS trên máy tính miễn phí",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Kinh nghiệm thi IELTS trên máy tính 2026 đạt điểm cao trên Ôn IELTS",
      ogImageAlt: "Kinh nghiệm thi IELTS trên máy tính 2026 đạt điểm cao trên Ôn IELTS",
    },
    content_vi: `
<p>Tại Việt Nam, hình thức <strong>thi IELTS trên máy tính</strong> (Computer-Delivered IELTS) đã trở thành tiêu chuẩn chính thức tại cả British Council và IDP nhờ trả điểm nhanh trong 1–5 ngày, lịch thi gần như mỗi ngày và hỗ trợ thi lại 1 kỹ năng (<em>One Skill Retake</em>). Tuy nhiên, nhiều thí sinh quen luyện trên sách giấy vẫn bị mất 0.5–1.0 Band khi vào phòng máy vì chưa quen thao tác chia đôi màn hình, kéo thả và căn giờ Listening.</p>

<h2>Điểm khác biệt cốt lõi khi thi IELTS trên máy tính 2026</h2>
<table>
  <thead>
    <tr><th>Kỹ năng</th><th>Đặc điểm trên máy tính (CBT)</th><th>Mẹo tận dụng để tăng điểm</th></tr>
  </thead>
  <tbody>
    <tr><td><strong>Listening (30 phút + 2 phút soát)</strong></td><td>Không có 10 phút chép đáp án như thi giấy; gõ trực tiếp khi đang nghe</td><td>Tập gõ chính xác ngay lần nghe đầu; dùng 2 phút cuối kiểm tra số ít/số nhiều &amp; giới hạn từ</td></tr>
    <tr><td><strong>Reading (60 phút)</strong></td><td>Màn hình chia 2 cột: bài đọc bên trái, câu hỏi bên phải, có Highlight &amp; Note</td><td>Bôi vàng câu chứa bằng chứng cho từng câu trả lời, giữ nguyên màn hình không cần lật trang</td></tr>
    <tr><td><strong>Writing (60 phút)</strong></td><td>Hiển thị Word Count tự động, hỗ trợ Cut/Copy/Paste (Ctrl+C/V)</td><td>Lập dàn ý trực tiếp trên khung gõ rồi triển khai đoạn, không tốn thời gian đếm từ thủ công</td></tr>
    <tr><td><strong>Speaking (11–14 phút)</strong></td><td>Thi trực tiếp 1-1 với giám khảo hoặc Video Call tại phòng riêng yên tĩnh</td><td>Giữ giao tiếp mắt tự nhiên, kiểm tra tai nghe &amp; micro trước khi bắt đầu Part 1</td></tr>
  </tbody>
</table>

<h2>5 thao tác phòng máy giúp tiết kiệm 10 phút làm bài</h2>
<ol>
  <li><strong>Dùng chuột phải Highlight có chọn lọc:</strong> Đừng bôi vàng cả đoạn văn. Chỉ highlight tên riêng, mốc năm, từ phủ định và các từ chốt quan điểm tác giả (<em>however, nevertheless, conversely</em>).</li>
  <li><strong>Gõ trực tiếp dàn ý Writing bằng gạch đầu dòng:</strong> Viết 3–4 gạch đầu dòng ý chính cho Body 1 &amp; Body 2 ngay trong ô bài làm, sau đó biến từng gạch đầu dòng thành câu hoàn chỉnh rồi xóa dấu gạch — nhanh và sạch hơn ghi giấy nháp rất nhiều.</li>
  <li><strong>Tận dụng tính năng Review / Flag câu chưa chắc:</strong> Đánh dấu câu phân vân ở Reading để quay lại trong 5 phút cuối thay vì dừng quá 2 phút cho 1 câu duy nhất.</li>
  <li><strong>Điều chỉnh cỡ chữ và độ tương phản ngay trước khi bấm Start:</strong> Đừng ngại đổi cỡ chữ Medium/Large để mắt không mỏi suốt 2 tiếng 40 phút nhìn màn hình.</li>
  <li><strong>Nắm rõ quy định One Skill Retake (OSR):</strong> Nếu chỉ hụt 0.5 Band ở đúng 1 kỹ năng, thí sinh thi máy tính có quyền đăng ký thi lại riêng kỹ năng đó trong vòng 60 ngày kể từ ngày thi gốc.</li>
</ol>

<h2>Luyện quen giao diện thi IELTS trên máy tính miễn phí tại nhà</h2>
<p>Ít nhất 3 tuần trước ngày thi, bạn nên chuyển hoàn toàn từ sách giấy sang làm bài trên trình duyệt máy tính để tạo phản xạ mắt và tay gõ:</p>
<ul>
  <li>Luyện giao diện chia đôi màn hình chuẩn CBT: <a href="/tests/reading">Kho đề IELTS Reading</a> (bắt đầu ngay với <a href="/tests/cambridge-ielts-18-academic-reading-test-1">Cam 18 Reading Test 1</a> hoặc <a href="/tests/cambridge-ielts-19-academic-reading-test-1">Cam 19 Reading Test 1</a>).</li>
  <li>Luyện gõ trực tiếp + 2 phút soát đáp án: <a href="/tests/listening">Kho đề IELTS Listening</a> (<a href="/tests/cambridge-ielts-18-academic-listening-test-1">Cam 18 Listening Test 1</a>).</li>
  <li>Luyện viết có Word Count &amp; chấm 4 tiêu chí: <a href="/writing">Phòng IELTS Writing</a> · Luyện nói giả lập: <a href="/speaking">Phòng IELTS Speaking</a>.</li>
  <li>Thi thử nhanh mỗi ngày để giữ nhịp: <a href="/daily-exam">Đề thi IELTS mỗi ngày</a> và ước lượng Band tức thì bằng <a href="/band-calculator">Công cụ tính điểm IELTS</a> (xem thêm <a href="/blog/cach-tinh-diem-band-ielts-chuan-2026">quy tắc làm tròn điểm 2026</a>).</li>
</ul>
`,
    content_en: `
<p><strong>Computer-Delivered IELTS (CBT)</strong> is now the standard format across British Council and IDP centers in Vietnam, offering faster 1–5 day results, flexible dates, and One Skill Retake eligibility.</p>
<h2>Key Differences on Computer-Delivered IELTS</h2>
<ul>
  <li><strong>Listening:</strong> Only 2 minutes at the end to review answers—type cleanly as you listen.</li>
  <li><strong>Reading:</strong> Split-screen layout with right-click Highlight &amp; Notes eliminates page flipping.</li>
  <li><strong>Writing:</strong> Live Word Count and Copy/Paste make outlining and editing dramatically faster.</li>
</ul>
<h2>Train on Realistic CBT Interfaces Before Test Day</h2>
<p>Switch to browser-based practice at least 3 weeks before your exam using our <a href="/tests/reading">Reading Hub</a>, <a href="/tests/listening">Listening Hub</a>, <a href="/writing">Writing Lab</a>, <a href="/speaking">Speaking Room</a>, and <a href="/daily-exam">Daily Exam</a>.</p>
`,
  },

  // =========================================================================
  // 15. DEEP-DIVE TACTIC: TRUE / FALSE / NOT GIVEN (IELTS READING)
  // =========================================================================
  {
    slug: "cach-phan-biet-true-false-not-given-ielts-reading",
    title_vi: "Cách phân biệt True False Not Given IELTS Reading chuẩn",
    title_en: "How to Master True / False / Not Given in IELTS Reading",
    excerpt_vi:
      "Hướng dẫn cách phân biệt True False Not Given và Yes No Not Given IELTS Reading không dính bẫy: quy tắc 3 bước kiểm chứng, bảng từ khóa tuyệt đối và bộ đề luyện tập.",
    excerpt_en:
      "Stop confusing False and Not Given in IELTS Reading. Learn our 3-step verification framework, extreme qualifier traps, and practice directly on real Cambridge passages.",
    category: "Reading",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 8,
    is_featured: false,
    tags: ["True False Not Given", "IELTS Reading", "Chiến thuật Reading", "Yes No Not Given"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-06T09:00:00.000Z",
    seo_meta: {
      metaTitle: "Cách phân biệt True False Not Given IELTS Reading chuẩn",
      metaDescription:
        "Hướng dẫn cách làm dạng True False Not Given và Yes No Not Given IELTS Reading không dính bẫy: quy tắc 3 bước, từ khóa tuyệt đối và đề luyện có giải thích.",
      primaryKeyword: "True False Not Given",
      secondaryKeywords: [
        "cách làm True False Not Given IELTS Reading",
        "phân biệt False và Not Given",
        "Yes No Not Given IELTS Reading",
        "mẹo làm Reading IELTS Band 8",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Cách phân biệt True False Not Given IELTS Reading chuẩn trên Ôn IELTS",
      ogImageAlt: "Cách phân biệt True False Not Given IELTS Reading chuẩn trên Ôn IELTS",
    },
    content_vi: `
<p><strong>True False Not Given</strong> (TFNG) và người anh em <em>Yes / No / Not Given</em> là dạng bài khiến thí sinh mất điểm nhiều nhất trong IELTS Reading — kể cả những bạn có vốn từ vựng khá. Nguyên nhân không phải vì không dịch được câu, mà do hay suy diễn thêm kiến thức bên ngoài hoặc nhầm lẫn ranh giới giữa <strong>FALSE</strong> (trái ngược trực tiếp) và <strong>NOT GIVEN</strong> (thiếu thông tin để kết luận).</p>

<h2>Quy tắc cốt lõi phân biệt True False Not Given trong 3 giây</h2>
<table>
  <thead>
    <tr><th>Đáp án</th><th>Điều kiện bắt buộc trong bài đọc</th><th>Dấu hiệu nhận biết nhanh</th></tr>
  </thead>
  <tbody>
    <tr><td><strong>TRUE</strong></td><td>100% ý của câu hỏi được khẳng định lại (thường bằng paraphrase) trong bài</td><td>Mọi vế (chủ ngữ + động từ + mức độ + thời gian) đều khớp với đoạn văn</td></tr>
    <tr><td><strong>FALSE</strong></td><td>Bài đọc nêu thông tin <strong>mâu thuẫn trực tiếp</strong> với ít nhất 1 vế của câu hỏi</td><td>Nếu câu hỏi đúng thì đoạn văn phải sai — bạn chỉ ra được đúng câu "bác bỏ" nó</td></tr>
    <tr><td><strong>NOT GIVEN</strong></td><td>Bài đọc không đủ dữ liệu để chứng minh câu hỏi đúng hay sai</td><td>Có nhắc cùng chủ đề nhưng thiếu yếu tố so sánh, nguyên nhân, mục đích hoặc đối tượng</td></tr>
  </tbody>
</table>

<h2>4 cái bẫy kinh điển khiến bạn chọn sai False thành Not Given (và ngược lại)</h2>
<ol>
  <li><strong>Bẫy từ khóa tuyệt đối (Extreme Qualifiers):</strong> Các từ như <em>all, only, always, never, exclusively, the first, the main reason</em> trong câu hỏi rất dễ biến thành <strong>FALSE</strong> khi bài đọc chỉ dùng <em>some, mostly, often, one of the reasons</em>.</li>
  <li><strong>Bẫy so sánh khống (Fake Comparisons):</strong> Câu hỏi viết <em>"Species A is larger than Species B"</em>, nhưng bài đọc chỉ nói Species A lớn và Species B sống ở vùng lạnh mà không hề so sánh kích thước hai loài → <strong>NOT GIVEN</strong>.</li>
  <li><strong>Bẫy thay đổi động từ chỉ khả năng (Modals):</strong> Bài đọc nói <em>"Scientists believe this may reduce pollution"</em> nhưng câu hỏi khẳng định <em>"This has proved to eliminate pollution"</em> → mâu thuẫn mức độ chắc chắn → <strong>FALSE</strong>.</li>
  <li><strong>Bẫy đảo ngược nguyên nhân – kết quả:</strong> Bài đọc nói X dẫn đến Y, câu hỏi đổi thành Y là nguyên nhân gây ra X → <strong>FALSE</strong>.</li>
</ol>

<h2>Quy trình 3 bước làm câu True/False/Not Given đạt 90%+ độ chính xác</h2>
<ul>
  <li><strong>Bước 1 — Tách câu hỏi thành 2 phần (Chủ đề định vị + Mệnh đề kiểm chứng):</strong> Dùng danh từ riêng, năm, thuật ngữ để định vị đoạn văn (nhớ rằng TFNG luôn đi <strong>theo đúng thứ tự từ trên xuống dưới</strong> trong bài!).</li>
  <li><strong>Bước 2 — Đọc kỹ câu trước và câu sau câu chứa từ khóa:</strong> Giám khảo rất hay đặt từ phủ định (<em>however, although, until recently</em>) ở ngay câu kế tiếp.</li>
  <li><strong>Bước 3 — Dùng phép thử "Phủ định câu hỏi":</strong> Tự viết câu ngược nghĩa với đề bài. Nếu đoạn văn khớp với câu ngược nghĩa đó → <strong>FALSE</strong>. Nếu đoạn văn chẳng khớp cả câu gốc lẫn câu ngược nghĩa → <strong>NOT GIVEN</strong>.</li>
</ul>

<h2>Chọn ngay 5 đề Reading nhiều câu TFNG/YNNG có lời giải song ngữ để luyện</h2>
<p>Lý thuyết chỉ thật sự thấm khi bạn làm bài rồi đối chiếu đúng câu bằng chứng trong bài đọc. Hãy luyện trực tiếp các đề sau (mỗi câu đều có giải thích tiếng Việt–Anh chỉ rõ bằng chứng):</p>
<ul>
  <li><a href="/tests/cambridge-ielts-17-academic-reading-test-1">Cambridge IELTS 17 – Reading Test 1</a> &amp; <a href="/tests/cambridge-ielts-17-academic-reading-test-2">Test 2</a></li>
  <li><a href="/tests/cambridge-ielts-18-academic-reading-test-2">Cambridge IELTS 18 – Reading Test 2</a> &amp; <a href="/tests/cambridge-ielts-19-academic-reading-test-3">Cambridge IELTS 19 – Reading Test 3</a></li>
  <li><a href="/tests/official-cambridge-guide-to-ielts-academic-reading-test-1">Official Cambridge Guide – Reading Test 1</a> &amp; <a href="/tests/ielts-trainer-2-academic-reading-test-1">IELTS Trainer 2 – Reading Test 1</a></li>
</ul>
<p>Để xử lý trọn vẹn cả Matching Headings và Summary Completion, xem thêm bài tổng hợp <a href="/blog/cac-dang-bai-ielts-reading-va-chien-thuat-band-8">Các dạng bài IELTS Reading &amp; chiến thuật đạt Band 8.0+</a> và thử sức với bộ <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">IELTS Reading Forecast 2026</a> tại <a href="/tests/reading">Kho đề IELTS Reading</a>.</p>
`,
    content_en: `
<p><strong>True False Not Given</strong> (and Yes/No/Not Given) causes more lost marks than any other IELTS Reading task because candidates confuse a direct contradiction (<strong>FALSE</strong>) with missing information (<strong>NOT GIVEN</strong>).</p>
<h2>The 3-Step Verification Method</h2>
<ol>
  <li><strong>Locate in order:</strong> TFNG questions always follow passage order—scan with names, dates, and technical nouns first.</li>
  <li><strong>Audit qualifiers &amp; comparisons:</strong> Watch extreme words (<em>only, all, first, never</em>) and unstated comparisons.</li>
  <li><strong>Apply the contradiction test:</strong> Write the opposite of the statement. If the text proves the opposite, choose <strong>FALSE</strong>; if the text proves neither, choose <strong>NOT GIVEN</strong>.</li>
</ol>
<h2>Practice Real TFNG Passages with Bilingual Explanations</h2>
<ul>
  <li><a href="/tests/cambridge-ielts-17-academic-reading-test-1">Cambridge 17 Reading T1</a> · <a href="/tests/cambridge-ielts-18-academic-reading-test-2">Cambridge 18 Reading T2</a> · <a href="/tests/cambridge-ielts-19-academic-reading-test-3">Cambridge 19 Reading T3</a></li>
  <li><a href="/tests/official-cambridge-guide-to-ielts-academic-reading-test-1">Official Cambridge Guide T1</a> · <a href="/tests/ielts-trainer-2-academic-reading-test-1">IELTS Trainer 2 T1</a></li>
</ul>
<p>Continue with our complete <a href="/blog/cac-dang-bai-ielts-reading-va-chien-thuat-band-8">IELTS Reading Question-Type Playbook</a> inside the <a href="/tests/reading">Reading Hub</a>.</p>
`,
  },

  // =========================================================================
  // 16. EVERGREEN PILLAR: IELTS VOCABULARY & PARAPHRASING
  // =========================================================================
  {
    slug: "cach-hoc-tu-vung-ielts-va-paraphrase-nho-lau",
    title_vi: "Cách học từ vựng IELTS & Paraphrase nhớ lâu đạt Band 7.5+",
    title_en: "How to Learn IELTS Vocabulary & Academic Paraphrasing for Band 7.5+",
    excerpt_vi:
      "Phương pháp học từ vựng IELTS theo ngữ cảnh, Flashcards lặp lại ngắt quãng (Spaced Repetition) và bảng Paraphrase học thuật giúp tăng điểm đồng đều cả 4 kỹ năng.",
    excerpt_en:
      "Build lasting IELTS Academic vocabulary through context, Spaced Repetition flashcards, and practical paraphrasing tables that directly lift Reading, Writing, and Speaking scores.",
    category: "Từ vựng",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 8,
    is_featured: false,
    tags: ["Từ vựng IELTS", "Paraphrase IELTS", "Flashcards IELTS", "Tự học IELTS"],
    cover_image_url: "/og-default.png",
    published_at: "2026-12-06T08:30:00.000Z",
    seo_meta: {
      metaTitle: "Cách học từ vựng IELTS & Paraphrase nhớ lâu đạt Band 7.5+",
      metaDescription:
        "Phương pháp học từ vựng IELTS theo ngữ cảnh, Spaced Repetition và bảng Paraphrase học thuật giúp tăng điểm Reading, Writing, Speaking bền vững từ 5.5 lên 7.5+.",
      primaryKeyword: "từ vựng IELTS",
      secondaryKeywords: [
        "học từ vựng IELTS hiệu quả",
        "bảng paraphrase IELTS Reading Writing",
        "flashcard từ vựng IELTS",
        "collocation IELTS Band 7.5",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/og-default.png",
      coverImageAlt: "Cách học từ vựng IELTS và Paraphrase nhớ lâu trên Ôn IELTS",
      ogImageAlt: "Cách học từ vựng IELTS và Paraphrase nhớ lâu trên Ôn IELTS",
    },
    content_vi: `
<p>Học thuộc danh sách 3.000 <strong>từ vựng IELTS</strong> rời rạc theo kiểu "1 từ tiếng Anh – 1 nghĩa tiếng Việt" là lý do lớn nhất khiến người học nhớ hôm trước quên hôm sau và vẫn không bật ra được khi viết Writing hay nói Speaking. Bản chất của bài thi IELTS kiểm tra <strong>khả năng nhận diện Paraphrase</strong> (ở Reading/Listening) và <strong>dùng đúng Collocation theo ngữ cảnh</strong> (ở Writing/Speaking).</p>

<h2>Nguyên tắc học từ vựng IELTS theo 2 nhóm: Thụ động và Chủ động</h2>
<ul>
  <li><strong>Từ vựng thụ động (Passive Vocabulary — cho Reading &amp; Listening):</strong> Bạn chỉ cần nhìn/nghe là hiểu nhanh nghĩa trong ngữ cảnh, không cần cố ép đưa các từ chuyên ngành như <em>paleontology, photosynthesis</em> vào bài viết Writing.</li>
  <li><strong>Từ vựng chủ động (Active Vocabulary — cho Writing &amp; Speaking):</strong> Tập trung học thật sâu 400–600 cụm từ học thuật đa năng (collocations) có thể tái sử dụng linh hoạt cho nhiều chủ đề: giáo dục, công nghệ, môi trường, kinh tế, sức khỏe.</li>
</ul>

<h2>Bảng 10 cặp Paraphrase học thuật xuất hiện liên tục trong IELTS</h2>
<table>
  <thead>
    <tr><th>Cách diễn đạt thông thường (Band 5.5–6.0)</th><th>Paraphrase học thuật (Band 7.0–8.0)</th><th>Kỹ năng hay gặp</th></tr>
  </thead>
  <tbody>
    <tr><td>cause serious problems</td><td>pose a severe threat to / give rise to detrimental consequences</td><td>Reading, Writing Task 2</td></tr>
    <tr><td>solve the problem</td><td>mitigate the issue / address the root cause effectively</td><td>Writing Task 2, Speaking Part 3</td></tr>
    <tr><td>spend more money on</td><td>allocate greater financial resources to / invest heavily in</td><td>Writing Task 1 &amp; Task 2</td></tr>
    <tr><td>increase sharply</td><td>experience a dramatic surge / climb markedly</td><td>Writing Task 1, Reading</td></tr>
    <tr><td>many people think that</td><td>it is widely contended that / a prevailing view is that</td><td>Writing Task 2</td></tr>
    <tr><td>important for society</td><td>indispensable to social cohesion / play a pivotal role in</td><td>Reading, Writing, Speaking</td></tr>
    <tr><td>bad effect on health</td><td>adverse impact on physical well-being</td><td>Reading, Listening Part 4</td></tr>
    <tr><td>change their lifestyle</td><td>adopt healthier daily habits / alter consumption patterns</td><td>Writing, Speaking</td></tr>
    <tr><td>lack of money</td><td>financial constraints / limited public funding</td><td>Reading, Writing Task 2</td></tr>
    <tr><td>new technology</td><td>technological breakthroughs / cutting-edge innovations</td><td>Reading, Speaking, Writing</td></tr>
  </tbody>
</table>

<h2>Chu trình 4 bước học từ vựng nhớ lâu bằng Spaced Repetition</h2>
<ol>
  <li><strong>Bước 1 — Khai thác trực tiếp từ bài đọc &amp; bài nghe vừa làm:</strong> Sau mỗi bài trên <a href="/tests/reading">Kho đề Reading</a> hoặc <a href="/luyen-nghe">Phòng Luyện nghe</a>, chỉ chọn ra tối đa 10–15 cụm từ khóa gây mất điểm để ghi chú (kèm câu gốc, không ghi từ đơn lẻ).</li>
  <li><strong>Bước 2 — Ôn lặp lại ngắt quãng với Flashcards:</strong> Dùng <a href="/flashcards">Bộ Flashcards từ vựng IELTS</a> ôn theo mốc ngày 1 – ngày 3 – ngày 7 – ngày 21 để chuyển từ trí nhớ ngắn hạn sang trí nhớ dài hạn.</li>
  <li><strong>Bước 3 — Ép dùng ngay trong ngữ cảnh viết &amp; nói:</strong> Chọn 5 collocation mới học hôm nay và bắt buộc chèn vào 1 đoạn văn luyện tại <a href="/writing/exercises">Bài tập Writing</a> hoặc 1 câu trả lời Speaking Part 2–3.</li>
  <li><strong>Bước 4 — Nghe lại phát âm &amp; ngữ điệu chuẩn:</strong> Kết hợp xem bài giảng ngắn tại <a href="/videos">Thư viện Video học IELTS</a> để nạp đồng thời mặt chữ, âm thanh và cách nối câu tự nhiên.</li>
</ol>

<h2>Đọc tiếp lộ trình áp dụng từ vựng vào từng kỹ năng</h2>
<p>Để biến vốn từ thành điểm số thật, hãy kết hợp bài học này với <a href="/blog/lo-trinh-tu-hoc-ielts-tu-0-den-7-0-cho-nguoi-moi">Lộ trình tự học IELTS 0–7.0</a>, <a href="/blog/cach-viet-ielts-writing-task-1-va-task-2-band-7-plus">Chiến thuật IELTS Writing Band 7.0+</a> và <a href="/blog/cac-dang-bai-ielts-reading-va-chien-thuat-band-8">Chiến thuật Reading Band 8.0+</a>.</p>
`,
    content_en: `
<p>Memorizing isolated lists of <strong>IELTS vocabulary</strong> rarely raises your Band score. IELTS rewards your ability to recognize <strong>paraphrasing</strong> in Reading and Listening and deploy natural <strong>collocations</strong> accurately in Writing and Speaking.</p>
<h2>Separate Passive vs. Active Vocabulary</h2>
<p>Recognize domain-specific Reading words passively, while mastering 400–600 versatile academic collocations actively for Writing and Speaking.</p>
<h2>4-Step Spaced Repetition Workflow</h2>
<ol>
  <li>Extract 10–15 high-value phrases from each test in the <a href="/tests/reading">Reading Hub</a> and <a href="/luyen-nghe">Dictation Lab</a>.</li>
  <li>Review on a 1–3–7–21 day schedule using <a href="/flashcards">IELTS Flashcards</a>.</li>
  <li>Activate 5 new collocations daily inside <a href="/writing/exercises">Writing Exercises</a> and Speaking practice.</li>
  <li>Reinforce pronunciation and usage with curated lessons in our <a href="/videos">Video Library</a>.</li>
</ol>
<p>Combine this routine with our <a href="/blog/lo-trinh-tu-hoc-ielts-tu-0-den-7-0-cho-nguoi-moi">IELTS 0 to 7.0 Roadmap</a> for consistent gains across all four skills.</p>
`,
  },
];

async function main() {
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const dryRun = process.argv.includes("--dry-run");
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Validate every post against evaluateSeoChecklist (8/8), seoMetaSchema, and TOC extraction
  const batchSlugs = new Set(POSTS.map((p) => p.slug));
  const referencedTestSlugs = new Set<string>();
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

    for (const html of [post.content_vi, post.content_en]) {
      for (const m of html.matchAll(/href="\/(?:tests|writing|speaking)\/([a-z0-9-]+)"/gi)) {
        const s = m[1].toLowerCase();
        if (s !== "reading" && s !== "listening" && s !== "exercises" && s !== "generator") {
          referencedTestSlugs.add(s);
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

  // 2. Verify 100% of referenced test slugs exist and are published in Supabase DB
  const testSlugArray = Array.from(referencedTestSlugs);
  if (testSlugArray.length > 0) {
    const { data: foundTests, error: qErr } = await admin
      .from("ielts_tests")
      .select("slug")
      .eq("is_published", true)
      .in("slug", testSlugArray);
    if (qErr) throw qErr;
    const foundSet = new Set((foundTests || []).map((r) => String(r.slug)));
    const missing = testSlugArray.filter((s) => !foundSet.has(s));
    if (missing.length > 0) {
      errors.push(`Broken internal test links: ${missing.join(", ")}`);
    } else {
      console.log(`[publish-blog-b2] Verified ${testSlugArray.length}/${testSlugArray.length} internal test links exist & are published!`);
    }
  }

  // 3. Verify 100% of cross-linked /blog/<slug> targets exist in Batch 2 or live blog_posts
  const blogSlugArray = Array.from(referencedBlogSlugs);
  if (blogSlugArray.length > 0) {
    const { data: liveBlogs, error: bErr } = await admin
      .from("blog_posts")
      .select("slug")
      .eq("is_published", true);
    if (bErr) throw bErr;
    const knownBlogSlugs = new Set<string>([
      ...batchSlugs,
      ...(liveBlogs || []).map((r) => String(r.slug)),
    ]);
    const brokenBlogs = blogSlugArray.filter((s) => !knownBlogSlugs.has(s));
    if (brokenBlogs.length > 0) {
      errors.push(`Broken internal blog links: ${brokenBlogs.join(", ")}`);
    } else {
      console.log(`[publish-blog-b2] Verified ${blogSlugArray.length}/${blogSlugArray.length} internal blog cross-links exist!`);
    }
  }

  if (errors.length > 0) {
    console.error("\n[publish-blog-b2] VALIDATION FAILED:");
    errors.forEach((e) => console.error("  -", e));
    process.exit(1);
  }

  if (dryRun) {
    console.log(`[publish-blog-b2] --dry-run PASSED 100% (${POSTS.length} posts, all 8/8 SEO score, 0 broken links).`);
    return;
  }

  // 4. Upsert all 8 Batch-2 SEO pillar blog posts into public.blog_posts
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

  console.log(`\n[publish-blog-b2] DONE! Published ${upserted?.length ?? 0} Batch-2 SEO pillar blog posts:`);
  for (const r of upserted || []) {
    console.log(`  - /blog/${r.slug} (${r.title_vi})`);
  }
}

main().catch((err) => {
  console.error("[publish-blog-b2] Fatal error:", err);
  process.exit(1);
});
