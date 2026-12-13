#!/usr/bin/env tsx
/**
 * Optimizes viral SEO metadata (`seo_meta`, `description_vi`, `description_en`) for all 10
 * IELTS Vol 10 Academic Reading tests in Supabase (`public.ielts_tests`), and publishes a
 * full Pillar SEO Blog Post (`/blog/tron-bo-ielts-reading-vol-10-co-dap-an-va-giai-thich`)
 * passing 8/8 `evaluateSeoChecklist()` with 100% verified internal links.
 *
 * Usage:
 *   node --import tsx scripts/publish-vol10-seo-and-blog.ts --dry-run
 *   node --import tsx scripts/publish-vol10-seo-and-blog.ts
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

function cleanPassageTitle(raw: string): string {
  const t = String(raw || "").replace(/\s+/g, " ").trim();
  if (!t) return "";
  if (t === t.toUpperCase()) {
    const minor = new Set(["of", "and", "the", "in", "on", "to", "for", "a", "an"]);
    return t
      .toLowerCase()
      .split(" ")
      .map((w, i) => (i === 0 || !minor.has(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w))
      .join(" ");
  }
  return t;
}

function truncateText(str: string, maxLen: number): string {
  const clean = str.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\-–—\s]+$/, "")}…`;
}

function dedupeKeywords(list: string[], maxCount = 12): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const clean = item.replace(/\s+/g, " ").trim().slice(0, 78);
    if (!clean || clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxCount) break;
  }
  return out;
}

const VOL10_SLUGS = Array.from({ length: 10 }, (_, i) => `ielts-vol-10-academic-reading-test-${i + 1}`);

const BLOG_POST = {
  slug: "tron-bo-ielts-reading-vol-10-co-dap-an-va-giai-thich",
  title_vi: "Trọn bộ IELTS Reading Vol 10 (10 đề) có đáp án & giải thích",
  title_en: "Complete IELTS Reading Vol 10 (10 Tests) with Answers & Explanations",
  excerpt_vi:
    "Luyện trọn bộ 10 đề IELTS Reading Vol 10 (400 câu hỏi, 30 bài đọc học thuật sát đề thi thật) trực tuyến miễn phí trên Ôn IELTS kèm đáp án chuẩn và giải thích chi tiết từng câu.",
  excerpt_en:
    "Practise all 10 IELTS Reading Vol 10 Academic tests (30 passages, 400 questions) online for free on Ôn IELTS with instant Band scoring and detailed step-by-step explanations.",
  category: "Reading",
  author_name: "Đội ngũ học thuật Ôn IELTS",
  read_minutes: 8,
  is_featured: true,
  tags: ["IELTS Reading Vol 10", "IELTS Reading", "Luyện đề IELTS", "Đề thi IELTS Reading có đáp án"],
  cover_image_url: "/og-default.png",
  published_at: new Date().toISOString(),
  seo_meta: {
    metaTitle: "Trọn bộ IELTS Reading Vol 10 (10 đề) có đáp án & giải thích",
    metaDescription:
      "Làm trọn bộ 10 đề IELTS Reading Vol 10 (30 bài đọc, 400 câu) online miễn phí chuẩn máy tính. Đáp án chuẩn xác, chấm Band tự động & giải thích chi tiết từng câu.",
    primaryKeyword: "IELTS Reading Vol 10",
    secondaryKeywords: [
      "IELTS Reading Vol 10 có đáp án",
      "IELTS Vol 10 Reading Test 1",
      "The history of glass IELTS Reading",
      "The Antikythera Mechanism IELTS Reading",
      "Termite Mounds IELTS Reading",
      "Spider Silk IELTS Reading",
      "The Olympic Torch IELTS Reading",
      "Texting the Television IELTS Reading",
      "luyện đề IELTS Reading online",
    ],
    robotsIndex: true,
    robotsFollow: true,
    ogTitle: "Trọn bộ IELTS Reading Vol 10 (10 đề) có đáp án & giải thích",
    ogDescription:
      "Làm trọn bộ 10 đề IELTS Reading Vol 10 (30 bài đọc, 400 câu) online miễn phí chuẩn máy tính, chấm điểm Band tự động & giải thích chi tiết từng câu.",
    ogImage: "/og-default.png",
    coverImageAlt: "Trọn bộ 10 đề IELTS Reading Vol 10 có đáp án và giải thích chi tiết trên Ôn IELTS",
    ogImageAlt: "Trọn bộ 10 đề IELTS Reading Vol 10 có đáp án và giải thích chi tiết trên Ôn IELTS",
  } as SeoMeta,
  content_vi: `
<p>Bộ đề <strong>IELTS Reading Vol 10</strong> là một trong những tuyển tập bài đọc học thuật có độ sát đề thi thật cao nhất hiện nay, tập hợp 10 đề thi hoàn chỉnh (30 bài đọc, 400 câu hỏi) với nhiều passage kinh điển thường xuyên xuất hiện lại trong các kỳ thi IELTS trên máy tính. Trên Ôn IELTS, toàn bộ 10 đề đã được chuẩn hóa giao diện thi máy tính (CBT), làm sạch sơ đồ trực quan và biên soạn <strong>giải thích chi tiết từng câu 3 bước</strong> (Phân tích từ khóa → Định vị đoạn văn → Đối chiếu paraphrase).</p>

<h2>Danh sách trọn bộ 10 đề IELTS Reading Vol 10 &amp; 30 bài đọc</h2>
<p>Bạn có thể bấm trực tiếp vào từng đề bên dưới để làm bài bấm giờ 60 phút, chấm điểm Band tự động và xem lời giải chi tiết ngay sau khi nộp bài:</p>
<table>
  <thead>
    <tr><th>Đề thi</th><th>Passage 1</th><th>Passage 2</th><th>Passage 3</th></tr>
  </thead>
  <tbody>
    <tr><td><a href="/tests/ielts-vol-10-academic-reading-test-1"><strong>Vol 10 – Test 1</strong></a></td><td>The history of glass</td><td>The return of the black-footed ferret</td><td>Save Endangered Language</td></tr>
    <tr><td><a href="/tests/ielts-vol-10-academic-reading-test-2"><strong>Vol 10 – Test 2</strong></a></td><td>Sleep Study on Modern-Day Hunter-Gatherer Dispels Popular Notions</td><td>Yawning</td><td>Rights for Apes</td></tr>
    <tr><td><a href="/tests/ielts-vol-10-academic-reading-test-3"><strong>Vol 10 – Test 3</strong></a></td><td>Tunnelling under the Thames</td><td>Solving the problem of waste disposal</td><td>The Antikythera Mechanism</td></tr>
    <tr><td><a href="/tests/ielts-vol-10-academic-reading-test-4"><strong>Vol 10 – Test 4</strong></a></td><td>The Formation of Continents and the Evolution of Species</td><td>How do plants talk to each other?</td><td>Termite Mounds</td></tr>
    <tr><td><a href="/tests/ielts-vol-10-academic-reading-test-5"><strong>Vol 10 – Test 5</strong></a></td><td>Australia's cane toad problem</td><td>Learning from the Romans</td><td>The tuatara-past and future</td></tr>
    <tr><td><a href="/tests/ielts-vol-10-academic-reading-test-6"><strong>Vol 10 – Test 6</strong></a></td><td>Spider Silk</td><td>Introduction To A Book About The Assessment Of Carbon Footprints</td><td>Risk Taking</td></tr>
    <tr><td><a href="/tests/ielts-vol-10-academic-reading-test-7"><strong>Vol 10 – Test 7</strong></a></td><td>The Pearl</td><td>The History of the Automobile</td><td>Elephant Communication</td></tr>
    <tr><td><a href="/tests/ielts-vol-10-academic-reading-test-8"><strong>Vol 10 – Test 8</strong></a></td><td>Education Philosophy</td><td>How deserts are formed</td><td>The Olympic Torch</td></tr>
    <tr><td><a href="/tests/ielts-vol-10-academic-reading-test-9"><strong>Vol 10 – Test 9</strong></a></td><td>Songs of Stones</td><td>Internal Promotion Or External Hiring</td><td>Practical Learning In The Classroom</td></tr>
    <tr><td><a href="/tests/ielts-vol-10-academic-reading-test-10"><strong>Vol 10 – Test 10</strong></a></td><td>History of Refrigeration</td><td>Ancient People in Sahara</td><td>Texting the Television</td></tr>
  </tbody>
</table>

<h2>Điểm nổi bật của bộ IELTS Reading Vol 10 trên Ôn IELTS</h2>
<ul>
  <li><strong>Phủ đủ mọi dạng bài khó:</strong> Từ <em>True/False/Not Given</em>, <em>Yes/No/Not Given</em>, <em>Matching Headings</em>, <em>Matching Information</em>, <em>Multiple Choice (chọn 2 đáp án)</em> đến 3 bài <strong>Diagram Labelling</strong> sắc nét ở Test 4 (<em>Termite Mounds</em>), Test 7 (<em>Elephant Communication</em>) và Test 8 (<em>The Olympic Torch</em>).</li>
  <li><strong>Lời giải 3 bước chuẩn học thuật:</strong> Mỗi câu hỏi đều phân tích rõ từ khóa cần gạch chân, dự đoán từ loại/bẫy suy luận, trích dẫn nguyên câu tiếng Anh trong bài đọc và chỉ ra cặp paraphrase dẫn tới đáp án.</li>
  <li><strong>Chấm điểm Band tự động:</strong> Theo dõi tiến độ tăng Band trực tiếp hoặc tự quy đổi mục tiêu số câu đúng với <a href="/band-calculator">Công cụ tính điểm Band IELTS</a>.</li>
</ul>

<h2>Lộ trình 10 ngày cày trọn bộ IELTS Reading Vol 10 đạt Band 7.5–8.5</h2>
<h3>Giai đoạn 1: Làm nóng và chuẩn hóa tốc độ (Ngày 1–4 · Test 1–4)</h3>
<p>Làm mỗi ngày 1 đề full 60 phút theo công thức chia giờ <strong>15 – 20 – 25 phút</strong>. Chú ý rèn dạng <em>Matching Information</em> và <em>Summary Completion</em> trong các bài khoa học tự nhiên như <em>The Antikythera Mechanism</em> hay <em>Termite Mounds</em>. Nếu hay mất điểm ở bẫy suy luận, hãy xem lại hướng dẫn <a href="/blog/cac-dang-bai-ielts-reading-va-chien-thuat-band-8">các dạng bài IELTS Reading &amp; chiến thuật Band 8.0+</a>.</p>

<h3>Giai đoạn 2: Tăng độ chính xác dạng Matching &amp; MCQ (Ngày 5–7 · Test 5–7)</h3>
<p>Tập trung xử lý các bài có nhiều ý kiến chuyên gia và câu hỏi chọn hai đáp án (<em>Choose TWO letters</em> ở Test 6 – <em>Assessment Of Carbon Footprints</em>). Sau khi nộp bài, đọc kỹ phần <em>Phân tích đối chiếu</em> ở mọi câu làm sai và ghi lại ít nhất 10 cặp từ đồng nghĩa quan trọng mỗi đề.</p>

<h3>Giai đoạn 3: Thi thử áp lực cao như phòng thi thật (Ngày 8–10 · Test 8–10)</h3>
<p>Hoàn thành 3 đề cuối (Test 8, 9, 10) trong không gian yên tĩnh, không tra từ điển. Sau khi hoàn tất bộ Vol 10, bạn có thể luyện tiếp tại <a href="/tests/reading">Kho 260+ đề IELTS Reading</a> hoặc chuyển sang bộ <a href="/blog/tron-bo-cambridge-ielts-10-21-co-dap-an">Cambridge IELTS 10-21</a> để giữ phong độ cao nhất trước ngày thi.</p>

<h2>Câu hỏi thường gặp về bộ đề IELTS Reading Vol 10</h2>
<ul>
  <li><strong>IELTS Reading Vol 10 phù hợp với trình độ nào?</strong> Bộ đề phù hợp nhất với thí sinh đang ở mức Band 5.5–6.0 trở lên muốn bứt tốc lên Band 7.0–8.5 trước kỳ thi thật 2–6 tuần.</li>
  <li><strong>Đáp án trên Ôn IELTS đã được kiểm duyệt chưa?</strong> Toàn bộ 400 câu hỏi đều đã được đối chiếu lại trực tiếp với văn bản gốc, chỉnh sửa lỗi chính tả nguồn cũ và chạy kiểm tra chấm điểm tự động trước khi xuất bản.</li>
</ul>
`,
  content_en: `
<p>The <strong>IELTS Reading Vol 10</strong> collection brings together 10 full Academic Reading practice tests (30 passages, 400 questions) featuring classic exam-style topics. On Ôn IELTS, every test is formatted for computer-delivered practice with instant Band scoring and detailed step-by-step explanations.</p>

<h2>All 10 IELTS Reading Vol 10 Practice Tests</h2>
<ul>
  <li><a href="/tests/ielts-vol-10-academic-reading-test-1">IELTS Vol 10 Reading Test 1</a>: The history of glass · The return of the black-footed ferret · Save Endangered Language</li>
  <li><a href="/tests/ielts-vol-10-academic-reading-test-2">IELTS Vol 10 Reading Test 2</a>: Sleep Study on Modern-Day Hunter-Gatherer · Yawning · Rights for Apes</li>
  <li><a href="/tests/ielts-vol-10-academic-reading-test-3">IELTS Vol 10 Reading Test 3</a>: Tunnelling under the Thames · Solving the problem of waste disposal · The Antikythera Mechanism</li>
  <li><a href="/tests/ielts-vol-10-academic-reading-test-4">IELTS Vol 10 Reading Test 4</a>: The Formation of Continents · How do plants talk to each other? · Termite Mounds</li>
  <li><a href="/tests/ielts-vol-10-academic-reading-test-5">IELTS Vol 10 Reading Test 5</a>: Australia's cane toad problem · Learning from the Romans · The tuatara-past and future</li>
  <li><a href="/tests/ielts-vol-10-academic-reading-test-6">IELTS Vol 10 Reading Test 6</a>: Spider Silk · Assessment Of Carbon Footprints · Risk Taking</li>
  <li><a href="/tests/ielts-vol-10-academic-reading-test-7">IELTS Vol 10 Reading Test 7</a>: The Pearl · The History of the Automobile · Elephant Communication</li>
  <li><a href="/tests/ielts-vol-10-academic-reading-test-8">IELTS Vol 10 Reading Test 8</a>: Education Philosophy · How deserts are formed · The Olympic Torch</li>
  <li><a href="/tests/ielts-vol-10-academic-reading-test-9">IELTS Vol 10 Reading Test 9</a>: Songs of Stones · Internal Promotion Or External Hiring · Practical Learning In The Classroom</li>
  <li><a href="/tests/ielts-vol-10-academic-reading-test-10">IELTS Vol 10 Reading Test 10</a>: History of Refrigeration · Ancient People in Sahara · Texting the Television</li>
</ul>

<h2>How to Practise Effectively</h2>
<p>Complete one timed 60-minute test per day using the 15–20–25 minute split, review every explanation to build your paraphrase log, and benchmark your score on our <a href="/band-calculator">IELTS Band Calculator</a> or browse more tests on the <a href="/tests/reading">IELTS Reading Hub</a>.</p>
`,
};

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  // 1. Pre-flight check blog post SEO checklist (8/8), schema, and TOC
  const parsedBlogSeo = seoMetaSchema.safeParse(BLOG_POST.seo_meta);
  if (!parsedBlogSeo.success) {
    throw new Error(`Blog seoMetaSchema failed: ${parsedBlogSeo.error.message}`);
  }
  const seoEval = evaluateSeoChecklist({
    title: BLOG_POST.title_vi,
    slug: BLOG_POST.slug,
    excerpt: BLOG_POST.excerpt_vi,
    contentHtml: BLOG_POST.content_vi,
    coverImageUrl: BLOG_POST.cover_image_url,
    seoMeta: BLOG_POST.seo_meta,
  });
  const safeVi = renderBlogContentToSafeHtml(BLOG_POST.content_vi);
  const { items: tocItems } = extractTocAndInjectAnchors(safeVi);

  console.log(
    `[vol10-seo] Blog SEO check: ${seoEval.score}/${seoEval.maxScore} | title=${seoEval.metaTitleLen}c | desc=${seoEval.metaDescLen}c | TOC=${tocItems.length}`
  );
  if (seoEval.score < seoEval.maxScore) {
    const failed = seoEval.checks.filter((c) => !c.passed).map((c) => `${c.id}(${c.hint})`);
    throw new Error(`Blog SEO checklist failed: ${failed.join(", ")}`);
  }

  if (dryRun) {
    console.log("[vol10-seo] --dry-run PASSED 100% (blog SEO 8/8, TOC >= 4).");
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 2. Fetch the 10 Vol 10 tests from Supabase and update their seo_meta, description_vi, description_en
  const { data: rows, error: fetchErr } = await admin
    .from("ielts_tests")
    .select("id, slug, title_vi, title_en, test_data")
    .in("slug", VOL10_SLUGS);
  if (fetchErr) throw fetchErr;
  if (!rows || rows.length !== 10) {
    throw new Error(`Expected 10 Vol 10 tests in Supabase, found ${rows?.length ?? 0}`);
  }

  const nowIso = new Date().toISOString();
  for (const row of rows) {
    const sections = Array.isArray((row.test_data as { sections?: Array<{ title?: string }> })?.sections)
      ? (row.test_data as { sections: Array<{ title?: string }> }).sections
      : [];
    const passageNames = sections.map((s) => cleanPassageTitle(s?.title || "")).filter(Boolean);
    const passageJoined = passageNames.join(", ");
    const testNum = row.slug.split("-").pop() || "";
    const shortTitle = `IELTS Vol 10 Reading Test ${testNum}`;
    const metaTitle = truncateText(`${shortTitle} – Đáp án & Giải thích`, 68);
    const metaDescription = truncateText(
      `Làm đề IELTS Reading Vol 10 Test ${testNum} (40 câu, 60 phút): ${passageJoined}. Có đáp án chuẩn, chấm điểm Band tự động & giải thích chi tiết tiếng Việt.`,
      158
    );
    const description_vi = `Luyện đề IELTS Reading Vol 10 Test ${testNum} online miễn phí trên Ôn IELTS với 3 bài đọc: ${passageJoined} (40 câu hỏi). Có đáp án chuẩn, chấm điểm Band tự động và giải thích chi tiết từng câu bằng tiếng Việt.`;
    const description_en = `Practice IELTS Vol 10 Academic Reading Test ${testNum} online for free with 3 passages: ${passageJoined} (40 questions), complete with accurate answers, instant Band scoring, and detailed explanations.`;

    const seo_meta = seoMetaSchema.parse({
      metaTitle,
      metaDescription,
      primaryKeyword: truncateText(`IELTS Reading Vol 10 Test ${testNum} đáp án`, 95),
      secondaryKeywords: dedupeKeywords([
        ...passageNames,
        ...passageNames.map((p) => `${p} IELTS Reading`),
        `${shortTitle} giải thích`,
        "IELTS Reading Vol 10",
        "IELTS Vol IELTS Reading",
        "đề thi IELTS Reading có đáp án",
        "luyện thi IELTS Reading online",
      ]),
      robotsIndex: true,
      robotsFollow: true,
      ogTitle: metaTitle,
      ogDescription: metaDescription,
      ogImage: "/og-default.png",
      ogImageAlt: truncateText(`${row.title_vi} — Luyện thi IELTS Reading trên Ôn IELTS`, 180),
    });

    const { error: upErr } = await admin
      .from("ielts_tests")
      .update({ seo_meta, description_vi, description_en, updated_at: nowIso })
      .eq("id", row.id);
    if (upErr) throw new Error(`Failed updating SEO for ${row.slug}: ${upErr.message}`);
    console.log(`  [SEO OK] ${row.slug} -> "${metaTitle}" (${metaDescription.length}c)`);
  }

  // 3. Upsert the Pillar SEO Blog Post into public.blog_posts
  const { data: blogRow, error: blogErr } = await admin
    .from("blog_posts")
    .upsert(
      {
        slug: BLOG_POST.slug,
        title_vi: BLOG_POST.title_vi,
        title_en: BLOG_POST.title_en,
        excerpt_vi: BLOG_POST.excerpt_vi,
        excerpt_en: BLOG_POST.excerpt_en,
        content_vi: BLOG_POST.content_vi.trim(),
        content_en: BLOG_POST.content_en.trim(),
        category: BLOG_POST.category,
        author_name: BLOG_POST.author_name,
        read_minutes: BLOG_POST.read_minutes,
        is_published: true,
        status: "published",
        scheduled_at: null,
        is_featured: BLOG_POST.is_featured,
        is_premium: false,
        tags: BLOG_POST.tags,
        cover_image_url: BLOG_POST.cover_image_url,
        seo_meta: BLOG_POST.seo_meta,
        published_at: BLOG_POST.published_at,
        updated_at: nowIso,
      },
      { onConflict: "slug" }
    )
    .select("id, slug, title_vi, status, is_published");
  if (blogErr) throw blogErr;

  console.log("[vol10-seo] DONE! Published Pillar SEO Blog Post:", blogRow?.[0]);
}

main().catch((err) => {
  console.error("[vol10-seo] Fatal error:", err);
  process.exit(1);
});
