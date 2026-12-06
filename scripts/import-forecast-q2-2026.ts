#!/usr/bin/env tsx
/**
 * Forecast IELTS Academic Q2 2026 (May–August) — Clean, Optimize, Upload to Cloudflare R2 & Import to Supabase
 *
 * Reusable pipeline for Writing (8 tests) & Speaking (8 tests):
 *  1. Downloads Writing Task 1 charts, converts to crisp WebP via sharp (preserving chart text clarity),
 *     and uploads to Cloudflare R2 (`onielts-media` -> `writing/images/{slug}-task-1.webp`).
 *  2. Cleans Writing prompts (strips redundant `WRITING TASK 1/2`, time/word-count lines already shown by UI).
 *  3. Cleans Speaking parts (maps Part 2 cueCard -> `promptParagraphs` tuple, strips mismatched Part 3 lead-ins,
 *     populates Part 1–3 topics & exact `Answer questions X-Y` announcements).
 *  4. Applies tailored SEO metadata (`metaTitle` ~59–60 chars with ` | Ôn IELTS`, `metaDescription` ~147–155 chars,
 *     descriptive Vietnamese `imageAlt`, `ogImage` on R2 for Writing, `robotsIndex/Follow: true`).
 *  5. Validates 100% against `writingExamSchema`, `speakingExamSchema`, `cmsTestFormSchema`,
 *     `validateTestForPublish`, and `seoMetaSchema`.
 *  6. Upserts safely by `slug` into `public.ielts_tests` (never deletes or alters existing tests).
 *
 * Usage:
 *   npx tsx scripts/import-forecast-q2-2026.ts --dry-run
 *   npx tsx scripts/import-forecast-q2-2026.ts --dry-run --cache-dir /tmp/forecast-q2-charts
 *   npx tsx scripts/import-forecast-q2-2026.ts
 *   npx tsx scripts/import-forecast-q2-2026.ts --skip-upload
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import {
  type WritingExam,
  writingExamImportSchema,
  writingExamSchema,
} from "../src/lib/writing-exam-schema";
import {
  type SpeakingExam,
  countSpeakingQuestions,
  speakingExamImportSchema,
  speakingExamSchema,
} from "../src/lib/speaking-exam-schema";
import { cmsTestFormSchema, validateTestForPublish } from "../src/lib/test-cms-shared";
import { seoMetaSchema } from "../src/lib/seo";
import type { Task1VisualType, WritingTask } from "../src/lib/writing.types";
import type { SpeakingPartGroup, SpeakingQuestion } from "../src/lib/speaking.types";
import type { IeltsTest, SeoMeta } from "../src/lib/types";

// =============================================================================
// Input Types (Engnovate Export Format)
// =============================================================================

interface RawWritingTask {
  id: string;
  taskNumber: 1 | 2;
  title: string;
  instruction: string;
  minWords: 150 | 250;
  recommendedMinutes: 20 | 40;
  prompt: string;
  images?: string[];
}

interface RawWritingTest {
  slug: string;
  skill: "writing";
  module: "academic";
  title_vi: string;
  title_en: string;
  duration_minutes: number;
  sourceUrl?: string;
  tasks: RawWritingTask[];
}

interface RawWritingFile {
  set: string;
  total: number;
  warnings: unknown[];
  results: RawWritingTest[];
}

interface RawSpeakingQuestion {
  id: string;
  number: number;
  prompt: string;
  minRecordingSeconds: number;
  maxRecordingSeconds: number;
  cueCard?: {
    topic: string;
    bullets: string[];
  };
}

interface RawSpeakingPart {
  id: string;
  partNumber: 1 | 2 | 3;
  title: string;
  questionCount: number;
  questions: RawSpeakingQuestion[];
}

interface RawSpeakingTest {
  slug: string;
  skill: "speaking";
  module: "academic";
  title_vi: string;
  title_en: string;
  questionCount: number;
  sourceUrl?: string;
  parts: RawSpeakingPart[];
}

interface RawSpeakingFile {
  set: string;
  total: number;
  warnings: unknown[];
  results: RawSpeakingTest[];
}

interface R2Config {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicUrl: string;
}

interface CuratedWritingSeo {
  visualType: Exclude<Task1VisualType, "none">;
  imageAlt: string;
  metaTitle: string;
  metaDescription: string;
  descriptionVi: string;
  descriptionEn: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
}

interface CuratedSpeakingSeo {
  partTopics: [string, string, string];
  metaTitle: string;
  metaDescription: string;
  descriptionVi: string;
  descriptionEn: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
}

// =============================================================================
// Curated SEO & Metadata for Forecast Academic Q2 2026 (16 Tests)
// =============================================================================

const WRITING_SEO_MAP: Record<string, CuratedWritingSeo> = {
  "forecast-ielts-academic-writing-test-1-q2-2026-may-august": {
    visualType: "bar_chart",
    imageAlt:
      "Biểu đồ cột phần trăm hộ gia đình sở hữu và thuê nhà tại Anh và xứ Wales 1918–2011 - IELTS Writing Task 1 Forecast Q2 2026 Test 1",
    metaTitle: "IELTS Writing Forecast Q2 2026 Test 1 (Academic)",
    metaDescription:
      "Luyện đề IELTS Writing Forecast Q2 2026 Test 1 miễn phí: biểu đồ nhà ở Anh–Wales 1918–2011 (Task 1) & ngày không xe cộ (Task 2), chấm AI 4 tiêu chí.",
    descriptionVi:
      "Đề Forecast IELTS Academic Writing Test 1 - Q2 2026 (May–August) chuẩn máy tính (60 phút): Task 1 biểu đồ tỷ lệ sở hữu và thuê nhà tại Anh & xứ Wales 1918–2011; Task 2 bài luận về ngày không phương tiện cá nhân (vehicle-free days). Chấm AI 4 tiêu chí & gợi ý nâng Band 8+.",
    descriptionEn:
      "Computer-delivered Forecast IELTS Academic Writing Test 1 - Q2 2026 (May–August): Task 1 bar chart on owned vs rented households in England and Wales (1918–2011) and Task 2 essay on vehicle-free days, with instant 4-criteria AI Band scoring.",
    primaryKeyword: "IELTS Writing Forecast Q2 2026 Test 1",
    secondaryKeywords: [
      "Forecast IELTS Academic Writing Q2 2026",
      "households in owned and rented accommodation England and Wales",
      "vehicle-free days IELTS Writing Task 2",
      "IELTS Writing Forecast Q2 2026 Test 1 bài mẫu",
      "đề thi IELTS Writing Forecast 2026",
      "chấm bài IELTS Writing AI",
    ],
  },
  "forecast-ielts-academic-writing-test-2-q2-2026-may-august": {
    visualType: "mixed",
    imageAlt:
      "Bảng số liệu và biểu đồ tròn ngân sách cảnh sát năm 2017–2018 tại một khu vực ở Anh - IELTS Writing Task 1 Forecast Q2 2026 Test 2",
    metaTitle: "IELTS Writing Forecast Q2 2026 Test 2 (Academic)",
    metaDescription:
      "Luyện đề IELTS Writing Forecast Q2 2026 Test 2 miễn phí: ngân sách cảnh sát Anh 2017–2018 (Task 1) & toàn cầu hóa tiêu dùng (Task 2), chấm AI 4 tiêu chí.",
    descriptionVi:
      "Đề Forecast IELTS Academic Writing Test 2 - Q2 2026 (May–August) chuẩn máy tính (60 phút): Task 1 bảng và biểu đồ tròn ngân sách cảnh sát Anh năm 2017–2018; Task 2 bài luận về việc các quốc gia ngày càng giống nhau do tiêu dùng toàn cầu. Chấm AI 4 tiêu chí.",
    descriptionEn:
      "Computer-delivered Forecast IELTS Academic Writing Test 2 - Q2 2026 (May–August): Task 1 table and pie charts on police budget in Britain (2017–2018) and Task 2 essay on globalization of consumer products, with instant AI Band scoring.",
    primaryKeyword: "IELTS Writing Forecast Q2 2026 Test 2",
    secondaryKeywords: [
      "Forecast IELTS Academic Writing Q2 2026",
      "police budget 2017 and 2018 Britain IELTS Task 1",
      "countries are becoming more and more similar IELTS Task 2",
      "IELTS Writing Forecast Q2 2026 Test 2 bài mẫu",
      "đề thi IELTS Writing Forecast 2026",
      "chấm bài IELTS Writing AI",
    ],
  },
  "forecast-ielts-academic-writing-test-3-q2-2026-may-august": {
    visualType: "pie_chart",
    imageAlt:
      "Biểu đồ tròn tỷ lệ chi tiêu trung bình của sinh viên tại một trường đại học năm 2000 và 2010 - IELTS Writing Task 1 Forecast Q2 2026 Test 3",
    metaTitle: "IELTS Writing Forecast Q2 2026 Test 3 (Academic)",
    metaDescription:
      "Luyện đề IELTS Writing Forecast Q2 2026 Test 3 miễn phí: tỷ lệ chi tiêu sinh viên 2000–2010 (Task 1) & khoa học công nghệ hay nghệ thuật (Task 2), chấm AI.",
    descriptionVi:
      "Đề Forecast IELTS Academic Writing Test 3 - Q2 2026 (May–August) chuẩn máy tính (60 phút): Task 1 biểu đồ tròn tỷ lệ chi tiêu trung bình của sinh viên đại học năm 2000 và 2010; Task 2 bài luận so sánh giảng dạy khoa học công nghệ với nghệ thuật – nhân văn.",
    descriptionEn:
      "Computer-delivered Forecast IELTS Academic Writing Test 3 - Q2 2026 (May–August): Task 1 pie charts on average student university expenditure in 2000 and 2010 and Task 2 essay on science and technology vs arts and humanities in schools.",
    primaryKeyword: "IELTS Writing Forecast Q2 2026 Test 3",
    secondaryKeywords: [
      "Forecast IELTS Academic Writing Q2 2026",
      "proportion of expenditure by students 2000 2010",
      "science and technology rather than arts and humanities IELTS",
      "IELTS Writing Forecast Q2 2026 Test 3 bài mẫu",
      "đề thi IELTS Writing Forecast 2026",
      "chấm bài IELTS Writing AI",
    ],
  },
  "forecast-ielts-academic-writing-test-4-q2-2026-may-august": {
    visualType: "bar_chart",
    imageAlt:
      "Biểu đồ cột lý do học tập của sinh viên theo nhóm tuổi và mức hỗ trợ từ nhà tuyển dụng - IELTS Writing Task 1 Forecast Q2 2026 Test 4",
    metaTitle: "IELTS Writing Forecast Q2 2026 Test 4 (Academic)",
    metaDescription:
      "Luyện đề IELTS Writing Forecast Q2 2026 Test 4 miễn phí: lý do học tập theo độ tuổi & hỗ trợ từ công ty (Task 1), phỏng vấn tuyển dụng (Task 2), chấm AI.",
    descriptionVi:
      "Đề Forecast IELTS Academic Writing Test 4 - Q2 2026 (May–August) chuẩn máy tính (60 phút): Task 1 biểu đồ cột lý do học tập của sinh viên theo độ tuổi và mức hỗ trợ từ công ty; Task 2 bài luận về độ tin cậy của phỏng vấn tuyển dụng.",
    descriptionEn:
      "Computer-delivered Forecast IELTS Academic Writing Test 4 - Q2 2026 (May–August): Task 1 bar charts on reasons for study by age group and employer support and Task 2 essay on whether job interviews are a reliable selection method.",
    primaryKeyword: "IELTS Writing Forecast Q2 2026 Test 4",
    secondaryKeywords: [
      "Forecast IELTS Academic Writing Q2 2026",
      "main reasons for study students different age groups employer support",
      "interviews reliable method choosing whom to employ IELTS",
      "IELTS Writing Forecast Q2 2026 Test 4 bài mẫu",
      "đề thi IELTS Writing Forecast 2026",
      "chấm bài IELTS Writing AI",
    ],
  },
  "forecast-ielts-academic-writing-test-5-q2-2026-may-august": {
    visualType: "bar_chart",
    imageAlt:
      "Biểu đồ cột tổng số phút gọi điện thoại (tỷ phút) tại Anh theo 3 loại từ 1995 đến 2002 - IELTS Writing Task 1 Forecast Q2 2026 Test 5",
    metaTitle: "IELTS Writing Forecast Q2 2026 Test 5 (Academic)",
    metaDescription:
      "Luyện đề IELTS Writing Forecast Q2 2026 Test 5 miễn phí: cuộc gọi điện thoại tại Anh 1995–2002 (Task 1) & trách nhiệm xã hội doanh nghiệp (Task 2).",
    descriptionVi:
      "Đề Forecast IELTS Academic Writing Test 5 - Q2 2026 (May–August) chuẩn máy tính (60 phút): Task 1 biểu đồ cột tổng thời lượng cuộc gọi điện thoại tại Anh giai đoạn 1995–2002; Task 2 bài luận về trách nhiệm xã hội của doanh nghiệp bên cạnh lợi nhuận.",
    descriptionEn:
      "Computer-delivered Forecast IELTS Academic Writing Test 5 - Q2 2026 (May–August): Task 1 bar chart on UK telephone call minutes across three categories (1995–2002) and Task 2 essay on corporate social responsibility.",
    primaryKeyword: "IELTS Writing Forecast Q2 2026 Test 5",
    secondaryKeywords: [
      "Forecast IELTS Academic Writing Q2 2026",
      "telephone calls in the UK 1995 2002 IELTS Task 1",
      "businesses responsibility towards society IELTS Task 2",
      "IELTS Writing Forecast Q2 2026 Test 5 bài mẫu",
      "đề thi IELTS Writing Forecast 2026",
      "chấm bài IELTS Writing AI",
    ],
  },
  "forecast-ielts-academic-writing-test-6-q2-2026-may-august": {
    visualType: "mixed",
    imageAlt:
      "Biểu đồ cột và biểu đồ tròn về các khóa đào tạo nội bộ trong một công ty tài chính lớn - IELTS Writing Task 1 Forecast Q2 2026 Test 6",
    metaTitle: "IELTS Writing Forecast Q2 2026 Test 6 (Academic)",
    metaDescription:
      "Luyện đề IELTS Writing Forecast Q2 2026 Test 6 miễn phí: khóa đào tạo nội bộ công ty tài chính (Task 1) & truyền thống hay tự do cá nhân (Task 2), chấm AI.",
    descriptionVi:
      "Đề Forecast IELTS Academic Writing Test 6 - Q2 2026 (May–August) chuẩn máy tính (60 phút): Task 1 biểu đồ hỗn hợp về khóa đào tạo nội bộ tại một công ty tài chính lớn; Task 2 bài luận về người trẻ nên theo truyền thống hay tự do thể hiện bản thân.",
    descriptionEn:
      "Computer-delivered Forecast IELTS Academic Writing Test 6 - Q2 2026 (May–August): Task 1 mixed chart on in-house training courses in a financial company and Task 2 essay on young people following traditions vs individual freedom.",
    primaryKeyword: "IELTS Writing Forecast Q2 2026 Test 6",
    secondaryKeywords: [
      "Forecast IELTS Academic Writing Q2 2026",
      "in-house training courses large financial company IELTS",
      "young people follow traditions free to behave as themselves IELTS",
      "IELTS Writing Forecast Q2 2026 Test 6 bài mẫu",
      "đề thi IELTS Writing Forecast 2026",
      "chấm bài IELTS Writing AI",
    ],
  },
  "forecast-ielts-academic-writing-test-7-q2-2026-may-august": {
    visualType: "mixed",
    imageAlt:
      "Biểu đồ đường và cột lượng mưa, nhiệt độ trung bình hàng tháng tại một khu vực Đông Phi - IELTS Writing Task 1 Forecast Q2 2026 Test 7",
    metaTitle: "IELTS Writing Forecast Q2 2026 Test 7 (Academic)",
    metaDescription:
      "Luyện đề IELTS Writing Forecast Q2 2026 Test 7 miễn phí: lượng mưa và nhiệt độ Đông Phi (Task 1) & thực phẩm nhập khẩu tại siêu thị (Task 2), chấm AI.",
    descriptionVi:
      "Đề Forecast IELTS Academic Writing Test 7 - Q2 2026 (May–August) chuẩn máy tính (60 phút): Task 1 biểu đồ đường và cột lượng mưa – nhiệt độ hàng tháng tại một vùng Đông Phi; Task 2 bài luận về thực phẩm nhập khẩu toàn cầu tại siêu thị.",
    descriptionEn:
      "Computer-delivered Forecast IELTS Academic Writing Test 7 - Q2 2026 (May–August): Task 1 combined line graph and bar chart on East Africa monthly rainfall and temperature and Task 2 essay on global supermarket food imports.",
    primaryKeyword: "IELTS Writing Forecast Q2 2026 Test 7",
    secondaryKeywords: [
      "Forecast IELTS Academic Writing Q2 2026",
      "average monthly rainfall and temperature East Africa IELTS",
      "buy food produced all over the world supermarket IELTS",
      "IELTS Writing Forecast Q2 2026 Test 7 bài mẫu",
      "đề thi IELTS Writing Forecast 2026",
      "chấm bài IELTS Writing AI",
    ],
  },
  "forecast-ielts-academic-writing-test-8-q2-2026-may-august": {
    visualType: "mixed",
    imageAlt:
      "Biểu đồ tròn nguyên nhân suy thoái đất nông nghiệp và bảng tác động tại 3 khu vực thập niên 1990 - IELTS Writing Task 1 Forecast Q2 2026 Test 8",
    metaTitle: "IELTS Writing Forecast Q2 2026 Test 8 (Academic)",
    metaDescription:
      "Luyện đề IELTS Writing Forecast Q2 2026 Test 8 miễn phí: nguyên nhân suy thoái đất nông nghiệp (Task 1) & đánh thuế cao đồ ăn nhanh (Task 2), chấm AI.",
    descriptionVi:
      "Đề Forecast IELTS Academic Writing Test 8 - Q2 2026 (May–August) chuẩn máy tính (60 phút): Task 1 biểu đồ tròn nguyên nhân suy thoái đất nông nghiệp và bảng số liệu tại 3 khu vực thập niên 1990; Task 2 bài luận về đánh thuế cao thức ăn nhanh.",
    descriptionEn:
      "Computer-delivered Forecast IELTS Academic Writing Test 8 - Q2 2026 (May–August): Task 1 pie chart and table on agricultural land degradation causes in the 1990s and Task 2 essay on higher taxes on fast food.",
    primaryKeyword: "IELTS Writing Forecast Q2 2026 Test 8",
    secondaryKeywords: [
      "Forecast IELTS Academic Writing Q2 2026",
      "agricultural land becomes less productive 1990s IELTS",
      "higher tax on fast food IELTS Writing Task 2",
      "IELTS Writing Forecast Q2 2026 Test 8 bài mẫu",
      "đề thi IELTS Writing Forecast 2026",
      "chấm bài IELTS Writing AI",
    ],
  },
};

const SPEAKING_SEO_MAP: Record<string, CuratedSpeakingSeo> = {
  "forecast-ielts-academic-speaking-test-1-q2-2026-may-august": {
    partTopics: [
      "Future Plans & Career",
      "A Difficult Task You Succeeded In",
      "Family Parties & National Celebrations",
    ],
    metaTitle: "IELTS Speaking Forecast Q2 2026 Test 1 (Academic)",
    metaDescription:
      "Luyện đề IELTS Speaking Forecast Q2 2026 Test 1 miễn phí: Cue Card nhiệm vụ khó đã hoàn thành (Part 2), kế hoạch tương lai (Part 1) & lễ hội (Part 3).",
    descriptionVi:
      "Đề Forecast IELTS Academic Speaking Test 1 - Q2 2026 (May–August) đầy đủ Part 1 (Future Plans & Career), Cue Card Part 2 (A Difficult Task You Succeeded In) và Part 3 (Family Parties & National Celebrations). Luyện nói trực tuyến, thu âm và chấm AI chi tiết.",
    descriptionEn:
      "Full IELTS Speaking mock test Forecast Q2 2026 Test 1 (May–August): Part 1 Future Plans & Career, Part 2 Cue Card on a difficult task you succeeded in, and Part 3 Family Parties & National Celebrations, with live recording and AI Band evaluation.",
    primaryKeyword: "IELTS Speaking Forecast Q2 2026 Test 1",
    secondaryKeywords: [
      "Forecast IELTS Speaking Q2 2026",
      "Describe a very difficult task that you succeeded in doing",
      "Future Plans IELTS Speaking Part 1",
      "Family Parties National Celebrations IELTS Part 3",
      "đề thi IELTS Speaking Forecast 2026",
      "luyện nói IELTS AI",
    ],
  },
  "forecast-ielts-academic-speaking-test-2-q2-2026-may-august": {
    partTopics: [
      "Animals & Wildlife",
      "An Important Decision You Made",
      "Daily Routines & Schedules",
    ],
    metaTitle: "IELTS Speaking Forecast Q2 2026 Test 2 (Academic)",
    metaDescription:
      "Luyện đề IELTS Speaking Forecast Q2 2026 Test 2 miễn phí: Cue Card quyết định quan trọng (Part 2), động vật (Part 1) & lịch trình hàng ngày (Part 3).",
    descriptionVi:
      "Đề Forecast IELTS Academic Speaking Test 2 - Q2 2026 (May–August) đầy đủ Part 1 (Animals & Wildlife), Cue Card Part 2 (An Important Decision You Made) và Part 3 (Daily Routines & Schedules). Luyện nói trực tuyến, thu âm và chấm AI chi tiết.",
    descriptionEn:
      "Full IELTS Speaking mock test Forecast Q2 2026 Test 2 (May–August): Part 1 Animals & Wildlife, Part 2 Cue Card on an important decision you had to make, and Part 3 Daily Routines & Schedules, with live recording and AI scoring.",
    primaryKeyword: "IELTS Speaking Forecast Q2 2026 Test 2",
    secondaryKeywords: [
      "Forecast IELTS Speaking Q2 2026",
      "Describe an important decision you had to make",
      "Animals and Wildlife IELTS Speaking Part 1",
      "Daily Routines Schedules IELTS Speaking Part 3",
      "đề thi IELTS Speaking Forecast 2026",
      "luyện nói IELTS AI",
    ],
  },
  "forecast-ielts-academic-speaking-test-3-q2-2026-may-august": {
    partTopics: [
      "Photography & Photos",
      "A Memorable Journey",
      "Letters, Email & Communication",
    ],
    metaTitle: "IELTS Speaking Forecast Q2 2026 Test 3 (Academic)",
    metaDescription:
      "Luyện đề IELTS Speaking Forecast Q2 2026 Test 3 miễn phí: Cue Card chuyến đi đáng nhớ (Part 2), chụp ảnh (Part 1) & thư tay, giao tiếp hiện đại (Part 3).",
    descriptionVi:
      "Đề Forecast IELTS Academic Speaking Test 3 - Q2 2026 (May–August) đầy đủ Part 1 (Photography & Photos), Cue Card Part 2 (A Memorable Journey) và Part 3 (Letters, Email & Communication). Luyện nói trực tuyến, thu âm và chấm phát âm AI.",
    descriptionEn:
      "Full IELTS Speaking mock test Forecast Q2 2026 Test 3 (May–August): Part 1 Photography & Photos, Part 2 Cue Card on a memorable journey, and Part 3 Letters, Email & Communication, with examiner audio and AI scoring.",
    primaryKeyword: "IELTS Speaking Forecast Q2 2026 Test 3",
    secondaryKeywords: [
      "Forecast IELTS Speaking Q2 2026",
      "Describe a journey you remember well",
      "Photos IELTS Speaking Part 1",
      "Letters and Communication IELTS Speaking Part 3",
      "đề thi IELTS Speaking Forecast 2026",
      "luyện nói IELTS AI",
    ],
  },
  "forecast-ielts-academic-speaking-test-4-q2-2026-may-august": {
    partTopics: [
      "Studying & Working with Others",
      "An Enjoyable Sports Match",
      "Role Models & Influential People",
    ],
    metaTitle: "IELTS Speaking Forecast Q2 2026 Test 4 (Academic)",
    metaDescription:
      "Luyện đề IELTS Speaking Forecast Q2 2026 Test 4 miễn phí: Cue Card trận đấu thể thao (Part 2), làm việc nhóm (Part 1) & hình mẫu truyền cảm hứng (Part 3).",
    descriptionVi:
      "Đề Forecast IELTS Academic Speaking Test 4 - Q2 2026 (May–August) đầy đủ Part 1 (Studying & Working with Others), Cue Card Part 2 (An Enjoyable Sports Match) và Part 3 (Role Models & Influential People). Luyện nói trực tuyến và chấm AI.",
    descriptionEn:
      "Full IELTS Speaking mock test Forecast Q2 2026 Test 4 (May–August): Part 1 Studying & Working with Others, Part 2 Cue Card on an enjoyable sports match, and Part 3 Role Models & Influential People, with AI pronunciation scoring.",
    primaryKeyword: "IELTS Speaking Forecast Q2 2026 Test 4",
    secondaryKeywords: [
      "Forecast IELTS Speaking Q2 2026",
      "Describe a sports match which you saw and found enjoyable",
      "Working with others IELTS Speaking Part 1",
      "Role models teachers IELTS Speaking Part 3",
      "đề thi IELTS Speaking Forecast 2026",
      "luyện nói IELTS AI",
    ],
  },
  "forecast-ielts-academic-speaking-test-5-q2-2026-may-august": {
    partTopics: [
      "Walking & Daily Exercise",
      "An Important Life Choice",
      "Hobbies & Personal Interests",
    ],
    metaTitle: "IELTS Speaking Forecast Q2 2026 Test 5 (Academic)",
    metaDescription:
      "Luyện đề IELTS Speaking Forecast Q2 2026 Test 5 miễn phí: Cue Card lựa chọn quan trọng (Part 2), thói quen đi bộ (Part 1) & sở thích cá nhân (Part 3).",
    descriptionVi:
      "Đề Forecast IELTS Academic Speaking Test 5 - Q2 2026 (May–August) đầy đủ Part 1 (Walking & Daily Exercise), Cue Card Part 2 (An Important Life Choice) và Part 3 (Hobbies & Personal Interests). Luyện nói trực tuyến và chấm điểm AI.",
    descriptionEn:
      "Full IELTS Speaking mock test Forecast Q2 2026 Test 5 (May–August): Part 1 Walking & Daily Exercise, Part 2 Cue Card on an important life choice, and Part 3 Hobbies & Personal Interests, with live recording and AI Band scoring.",
    primaryKeyword: "IELTS Speaking Forecast Q2 2026 Test 5",
    secondaryKeywords: [
      "Forecast IELTS Speaking Q2 2026",
      "Describe an important choice you had to make in your life",
      "Walking IELTS Speaking Part 1",
      "Hobbies and Interests IELTS Speaking Part 3",
      "đề thi IELTS Speaking Forecast 2026",
      "luyện nói IELTS AI",
    ],
  },
  "forecast-ielts-academic-speaking-test-6-q2-2026-may-august": {
    partTopics: [
      "Favourite Places to Visit",
      "A Natural Talent to Improve",
      "Tourism & Popular Attractions",
    ],
    metaTitle: "IELTS Speaking Forecast Q2 2026 Test 6 (Academic)",
    metaDescription:
      "Luyện đề IELTS Speaking Forecast Q2 2026 Test 6 miễn phí: Cue Card năng khiếu muốn cải thiện (Part 2), địa điểm yêu thích (Part 1) & du lịch (Part 3).",
    descriptionVi:
      "Đề Forecast IELTS Academic Speaking Test 6 - Q2 2026 (May–August) đầy đủ Part 1 (Favourite Places to Visit), Cue Card Part 2 (A Natural Talent to Improve) và Part 3 (Tourism & Popular Attractions). Luyện nói trực tuyến và chấm điểm AI.",
    descriptionEn:
      "Full IELTS Speaking mock test Forecast Q2 2026 Test 6 (May–August): Part 1 Favourite Places to Visit, Part 2 Cue Card on a natural talent you want to improve, and Part 3 Tourism & Popular Attractions, with AI scoring.",
    primaryKeyword: "IELTS Speaking Forecast Q2 2026 Test 6",
    secondaryKeywords: [
      "Forecast IELTS Speaking Q2 2026",
      "Describe a natural talent that you want to improve",
      "Favourite places to visit IELTS Speaking Part 1",
      "Tourism and tourist attractions IELTS Speaking Part 3",
      "đề thi IELTS Speaking Forecast 2026",
      "luyện nói IELTS AI",
    ],
  },
  "forecast-ielts-academic-speaking-test-7-q2-2026-may-august": {
    partTopics: [
      "International Food & Cooking",
      "A Special Festival or Event",
      "Career Choices & Work-Life Balance",
    ],
    metaTitle: "IELTS Speaking Forecast Q2 2026 Test 7 (Academic)",
    metaDescription:
      "Luyện đề IELTS Speaking Forecast Q2 2026 Test 7 miễn phí: Cue Card lễ hội đặc biệt (Part 2), ẩm thực quốc tế (Part 1) & định hướng nghề nghiệp (Part 3).",
    descriptionVi:
      "Đề Forecast IELTS Academic Speaking Test 7 - Q2 2026 (May–August) đầy đủ Part 1 (International Food & Cooking), Cue Card Part 2 (A Special Festival or Event) và Part 3 (Career Choices & Work-Life Balance). Luyện nói trực tuyến và chấm điểm AI.",
    descriptionEn:
      "Full IELTS Speaking mock test Forecast Q2 2026 Test 7 (May–August): Part 1 International Food & Cooking, Part 2 Cue Card on a special festival or event in your country, and Part 3 Career Choices & Work-Life Balance.",
    primaryKeyword: "IELTS Speaking Forecast Q2 2026 Test 7",
    secondaryKeywords: [
      "Forecast IELTS Speaking Q2 2026",
      "Describe a special event festival celebration in your country",
      "Food from other countries IELTS Speaking Part 1",
      "Career choices work-life balance IELTS Speaking Part 3",
      "đề thi IELTS Speaking Forecast 2026",
      "luyện nói IELTS AI",
    ],
  },
  "forecast-ielts-academic-speaking-test-8-q2-2026-may-august": {
    partTopics: [
      "Television Programmes",
      "A Wild Animal",
      "Sharing Problems & Workplace Communication",
    ],
    metaTitle: "IELTS Speaking Forecast Q2 2026 Test 8 (Academic)",
    metaDescription:
      "Luyện đề IELTS Speaking Forecast Q2 2026 Test 8 miễn phí: Cue Card động vật hoang dã (Part 2), chương trình TV (Part 1) & giao tiếp công sở (Part 3).",
    descriptionVi:
      "Đề Forecast IELTS Academic Speaking Test 8 - Q2 2026 (May–August) đầy đủ Part 1 (Television Programmes), Cue Card Part 2 (A Wild Animal) và Part 3 (Sharing Problems & Workplace Communication). Luyện nói trực tuyến và chấm phát âm AI.",
    descriptionEn:
      "Full IELTS Speaking mock test Forecast Q2 2026 Test 8 (May–August): Part 1 Television Programmes, Part 2 Cue Card on a wild animal, and Part 3 Sharing Problems & Workplace Communication, with examiner audio and AI Band scoring.",
    primaryKeyword: "IELTS Speaking Forecast Q2 2026 Test 8",
    secondaryKeywords: [
      "Forecast IELTS Speaking Q2 2026",
      "Describe a wild animal IELTS Speaking Part 2",
      "TV programmes IELTS Speaking Part 1",
      "Workplace communication skills IELTS Speaking Part 3",
      "đề thi IELTS Speaking Forecast 2026",
      "luyện nói IELTS AI",
    ],
  },
};

// =============================================================================
// CLI & Env Helpers
// =============================================================================

function getArg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx !== -1 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith("--")) {
    return process.argv[idx + 1];
  }
  return fallback;
}

function loadEnvIntoMap(filePath: string): Record<string, string> {
  const map: Record<string, string> = {};
  if (!fs.existsSync(filePath)) return map;
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key) map[key] = val;
  }
  return map;
}

function loadEnvFile(filename: string): void {
  const scriptParent = path.resolve(path.dirname(path.resolve(process.argv[1] || ".")), "..");
  for (const dir of [process.cwd(), scriptParent]) {
    const parsed = loadEnvIntoMap(path.resolve(dir, filename));
    for (const [k, v] of Object.entries(parsed)) {
      if (!(k in process.env)) process.env[k] = v;
    }
  }
}

function loadR2Config(r2ConfigPath: string): R2Config {
  const fileVals = loadEnvIntoMap(r2ConfigPath);
  const get = (k: string) => (process.env[k] || fileVals[k] || "").trim();
  const accountId = get("R2_ACCOUNT_ID");
  const bucket = get("R2_BUCKET");
  const accessKeyId = get("R2_ACCESS_KEY_ID");
  const secretAccessKey = get("R2_SECRET_ACCESS_KEY");
  const publicUrl = get("R2_PUBLIC_URL").replace(/\/+$/, "");

  if (!accountId || !bucket || !accessKeyId || !secretAccessKey || !publicUrl) {
    throw new Error(
      `Missing Cloudflare R2 config (checked env & ${r2ConfigPath}). Required: R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_URL.`
    );
  }
  return { accountId, bucket, accessKeyId, secretAccessKey, publicUrl };
}

// =============================================================================
// Cloudflare R2 SigV4 Upload
// =============================================================================

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function encodeS3Key(key: string): string {
  return key
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

async function uploadBufferToR2(
  cfg: R2Config,
  objectKey: string,
  body: Buffer,
  contentType: string
): Promise<string> {
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${cfg.bucket}/${encodeS3Key(objectKey)}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body);
  const cacheControl = "public, max-age=31536000, immutable";

  const headersToSign: Record<string, string> = {
    "cache-control": cacheControl,
    "content-type": contentType,
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  const sortedKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headersToSign[k]}\n`).join("");
  const signedHeaders = sortedKeys.join(";");
  const canonicalRequest = [
    "PUT",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, "auto");
  const kService = hmacSha256(kRegion, "s3");
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = crypto
    .createHmac("sha256", kSigning)
    .update(stringToSign, "utf8")
    .digest("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const endpointUrl = `https://${host}${canonicalUri}`;

  let lastErr: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(endpointUrl, {
        method: "PUT",
        headers: {
          Authorization: authorization,
          "Cache-Control": cacheControl,
          "Content-Type": contentType,
          "x-amz-content-sha256": payloadHash,
          "x-amz-date": amzDate,
        },
        body: new Uint8Array(body),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`R2 PUT ${objectKey} failed: HTTP ${res.status} ${text.slice(0, 300)}`);
      }
      return `${cfg.publicUrl}/${objectKey}`;
    } catch (err) {
      lastErr = err;
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
  }
  throw lastErr;
}

// =============================================================================
// Image Download & WebP Optimization
// =============================================================================

interface ProcessedChartImage {
  slug: string;
  sourceUrl: string;
  objectKey: string;
  publicUrl: string;
  origFormat: string;
  origBytes: number;
  webpBytes: number;
  width: number;
  height: number;
  buffer: Buffer;
}

async function downloadAndOptimizeChart(
  slug: string,
  sourceUrl: string,
  r2PublicUrl: string,
  cacheDir?: string
): Promise<ProcessedChartImage> {
  const res = await fetch(sourceUrl, {
    method: "GET",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      Referer: "https://engnovate.com/",
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to download Task 1 chart for ${slug}: HTTP ${res.status} (${sourceUrl})`);
  }
  const rawBuf = Buffer.from(await res.arrayBuffer());
  if (rawBuf.length < 2000) {
    throw new Error(`Downloaded image too small (${rawBuf.length} bytes) for ${slug}`);
  }

  const meta = await sharp(rawBuf).metadata();
  const origFormat = (meta.format || "unknown").toLowerCase();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (width < 100 || height < 100) {
    throw new Error(`Invalid chart dimensions (${width}x${height}) for ${slug}`);
  }

  // Keep sharp crispness for chart text & numbers:
  // - PNG charts: lossless WebP (exact pixel preservation, significantly smaller than PNG)
  // - JPEG charts: high-quality WebP (quality 90, smartSubsample: false to keep text edges razor-sharp)
  const webpBuf =
    origFormat === "png"
      ? await sharp(rawBuf).webp({ lossless: true, effort: 6 }).toBuffer()
      : await sharp(rawBuf)
          .webp({ quality: 90, smartSubsample: false, effort: 6 })
          .toBuffer();

  const objectKey = `writing/images/${slug}-task-1.webp`;
  const publicUrl = `${r2PublicUrl}/${objectKey}`;

  if (cacheDir) {
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path.join(cacheDir, `${slug}-task-1.webp`), webpBuf);
  }

  return {
    slug,
    sourceUrl,
    objectKey,
    publicUrl,
    origFormat,
    origBytes: rawBuf.length,
    webpBytes: webpBuf.length,
    width,
    height,
    buffer: webpBuf,
  };
}

// =============================================================================
// Data Cleaning Helpers
// =============================================================================

const REDUNDANT_WRITING_LINE_PATTERNS: RegExp[] = [
  /^WRITING\s+TASK\s+[12]\s*[:.\-–—]?\s*$/i,
  /^You\s+should\s+spend\s+(?:about\s+)?(?:20|40)\s+minutes\s+on\s+this\s+task\.?\s*$/i,
  /^Write\s+at\s+least\s+(?:150|250)\s+words\.?\s*$/i,
];

function cleanWritingPrompt(rawPrompt: string): string[] {
  const blocks = rawPrompt
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .filter(
      (line) => !REDUNDANT_WRITING_LINE_PATTERNS.some((pattern) => pattern.test(line))
    );

  if (blocks.length === 0) {
    throw new Error(`Writing prompt became empty after cleaning: "${rawPrompt.slice(0, 80)}"`);
  }
  return blocks;
}

const SPEAKING_PART3_LEADIN_REGEX =
  /^\s*We(?:'ve| have)\s+been\s+talking\s+about\b[^.?!]*[.?!]\s*(?:I(?:'d| would)\s+like\s+to\s+(?:discuss|ask)[^.?!]*[.?!]\s*)?/i;

function cleanSpeakingPart3Prompt(
  rawPrompt: string,
  indexInPart3: number
): { cleaned: string; strippedLeadIn: string | null } {
  const trimmed = rawPrompt.replace(/\s+/g, " ").trim();
  if (indexInPart3 !== 0) {
    return { cleaned: trimmed, strippedLeadIn: null };
  }
  const match = trimmed.match(SPEAKING_PART3_LEADIN_REGEX);
  if (!match) {
    return { cleaned: trimmed, strippedLeadIn: null };
  }
  const remainder = trimmed.slice(match[0].length).trim();
  if (!remainder) {
    return { cleaned: trimmed, strippedLeadIn: null };
  }
  return { cleaned: remainder, strippedLeadIn: match[0].trim() };
}

function inferVisualType(prompt: string): Exclude<Task1VisualType, "none"> {
  const p = prompt.toLowerCase();
  const hasTable = /\btable\b/.test(p);
  const hasPie = /\bpie\s+charts?\b/.test(p);
  const hasBar = /\bbar\s+charts?\b/.test(p);
  const hasLine = /\bline\s+graphs?\b|\bgraph\b/.test(p);
  const hasMap = /\bmaps?\b/.test(p);
  const hasProcess = /\bprocess\b|\bdiagram\b/.test(p);

  const count = [hasTable, hasPie, hasBar, hasLine, hasMap, hasProcess].filter(Boolean).length;
  if (count >= 2 || /\b(?:table\s+and\s+charts?|graph\s+and\s+(?:pie|bar)\s+chart)\b/.test(p)) {
    return "mixed";
  }
  if (hasMap) return "map";
  if (hasProcess) return "process";
  if (hasPie) return "pie_chart";
  if (hasTable) return "table";
  if (hasLine) return "line_graph";
  return "bar_chart";
}

function buildFallbackWritingSeo(raw: RawWritingTest, t1Prompt: string): CuratedWritingSeo {
  const testNum = raw.slug.match(/test-(\d+)/)?.[1] ?? "";
  const quarter = raw.slug.match(/q([1-4])-(\d{4})/i);
  const qLabel = quarter ? `Q${quarter[1]} ${quarter[2]}` : "2026";
  const metaTitle = `IELTS Writing Forecast ${qLabel} Test ${testNum} (Academic)`.trim();
  const metaDescription = `Luyện đề ${metaTitle} miễn phí chuẩn máy tính: đầy đủ Task 1 kèm biểu đồ gốc và Task 2, chấm bài AI 4 tiêu chí chi tiết.`.slice(
    0,
    158
  );
  return {
    visualType: inferVisualType(t1Prompt),
    imageAlt: `Biểu đồ IELTS Writing Task 1 ${raw.title_en}`,
    metaTitle,
    metaDescription,
    descriptionVi: `Đề ${raw.title_vi} chuẩn máy tính (60 phút) đầy đủ Task 1 kèm biểu đồ gốc và Task 2, chấm AI 4 tiêu chí & gợi ý nâng Band 8+.`,
    descriptionEn: `Computer-delivered ${raw.title_en} with original Task 1 visual, Task 2 essay prompt, and instant 4-criteria AI Band scoring.`,
    primaryKeyword: `IELTS Writing Forecast ${qLabel} Test ${testNum}`.trim(),
    secondaryKeywords: [
      `Forecast IELTS Academic Writing ${qLabel}`,
      `${metaTitle} bài mẫu`,
      "đề thi IELTS Writing Forecast",
      "chấm bài IELTS Writing AI",
    ],
  };
}

function buildFallbackSpeakingSeo(raw: RawSpeakingTest, p2Topic: string): CuratedSpeakingSeo {
  const testNum = raw.slug.match(/test-(\d+)/)?.[1] ?? "";
  const quarter = raw.slug.match(/q([1-4])-(\d{4})/i);
  const qLabel = quarter ? `Q${quarter[1]} ${quarter[2]}` : "2026";
  const metaTitle = `IELTS Speaking Forecast ${qLabel} Test ${testNum} (Academic)`.trim();
  const shortCue = p2Topic.replace(/^Describe\s+/i, "").replace(/\.$/, "").slice(0, 50);
  const metaDescription = `Luyện đề ${metaTitle} miễn phí đầy đủ Part 1–3, Cue Card ${shortCue}, thu âm trực tiếp và chấm điểm Speaking AI.`.slice(
    0,
    158
  );
  return {
    partTopics: ["Part 1 Interview", shortCue || "Part 2 Cue Card", "Part 3 Discussion"],
    metaTitle,
    metaDescription,
    descriptionVi: `Đề ${raw.title_vi} đầy đủ Part 1, Cue Card Part 2 & Part 3. Luyện nói trực tuyến, thu âm và chấm phát âm AI chi tiết.`,
    descriptionEn: `Full IELTS Speaking mock test ${raw.title_en} (Parts 1–3) with examiner audio, live recording, and AI scoring.`,
    primaryKeyword: `IELTS Speaking Forecast ${qLabel} Test ${testNum}`.trim(),
    secondaryKeywords: [
      `Forecast IELTS Speaking ${qLabel}`,
      p2Topic.slice(0, 75),
      "đề thi IELTS Speaking Forecast",
      "luyện nói IELTS AI",
    ],
  };
}

// =============================================================================
// DB Row Builder
// =============================================================================

interface SupabaseIeltsTestUpsertRow {
  slug: string;
  skill: "writing" | "speaking";
  module: "academic";
  title_vi: string;
  title_en: string;
  description_vi: string;
  description_en: string;
  duration_minutes: number;
  difficulty: "band_6_7";
  audio_url: null;
  test_data: {
    questionCount: number;
    sections: [];
    writingExam?: WritingExam;
    speakingExam?: SpeakingExam;
  };
  seo_meta: SeoMeta;
  is_published: true;
  is_daily_eligible: false;
  is_premium: false;
}

function buildWritingRow(
  raw: RawWritingTest,
  r2ImageUrl: string
): { row: SupabaseIeltsTestUpsertRow; cleanedLinesRemoved: number } {
  const rawTask1 = raw.tasks.find((t) => t.taskNumber === 1);
  const rawTask2 = raw.tasks.find((t) => t.taskNumber === 2);
  if (!rawTask1 || !rawTask2) {
    throw new Error(`Writing test ${raw.slug} must contain Task 1 and Task 2.`);
  }

  const origT1Count = rawTask1.prompt.split(/\n+/).filter((l) => l.trim()).length;
  const origT2Count = rawTask2.prompt.split(/\n+/).filter((l) => l.trim()).length;
  const t1Paragraphs = cleanWritingPrompt(rawTask1.prompt);
  const t2Paragraphs = cleanWritingPrompt(rawTask2.prompt);
  const cleanedLinesRemoved =
    origT1Count - t1Paragraphs.length + (origT2Count - t2Paragraphs.length);

  const curated = WRITING_SEO_MAP[raw.slug] ?? buildFallbackWritingSeo(raw, t1Paragraphs.join(" "));

  const task1: WritingTask = {
    partNumber: 1,
    taskType: "task_one",
    recommendedMinutes: 20,
    minWords: 150,
    announcement:
      rawTask1.instruction?.trim() ||
      "You should spend about 20 minutes on this task. Write at least 150 words.",
    promptParagraphs: t1Paragraphs,
    visualType: curated.visualType,
    imageUrl: r2ImageUrl,
    imageAlt: curated.imageAlt,
    imageDescription: null,
    samples: [],
  };

  const task2: WritingTask = {
    partNumber: 2,
    taskType: "task_two",
    recommendedMinutes: 40,
    minWords: 250,
    announcement:
      rawTask2.instruction?.trim() ||
      "You should spend about 40 minutes on this task. Write at least 250 words.",
    promptParagraphs: t2Paragraphs,
    visualType: "none",
    imageUrl: null,
    imageAlt: null,
    imageDescription: null,
    samples: [],
  };

  const writingExam = writingExamSchema.parse({
    source: "Forecast Academic",
    tasks: [task1, task2],
  });

  // Also validate import schema compatibility
  writingExamImportSchema.parse({
    slug: raw.slug,
    title: raw.title_en,
    source: writingExam.source,
    module: "academic",
    durationMinutes: 60,
    status: "published",
    tasks: writingExam.tasks,
  });

  const seoMeta = seoMetaSchema.parse({
    metaTitle: curated.metaTitle,
    metaDescription: curated.metaDescription,
    primaryKeyword: curated.primaryKeyword,
    secondaryKeywords: curated.secondaryKeywords,
    robotsIndex: true,
    robotsFollow: true,
    ogTitle: curated.metaTitle,
    ogDescription: curated.metaDescription,
    ogImage: r2ImageUrl,
    ogImageAlt: curated.imageAlt,
  });

  // Validate against CMS test schema + publish validator
  const cmsCandidate = cmsTestFormSchema.parse({
    slug: raw.slug,
    skill: "writing",
    module: "academic",
    title_vi: raw.title_vi.trim(),
    title_en: raw.title_en.trim(),
    description_vi: curated.descriptionVi,
    description_en: curated.descriptionEn,
    duration_minutes: 60,
    difficulty: "band_6_7",
    is_published: true,
    is_daily_eligible: false,
    is_premium: false,
    seo_meta: seoMeta,
    sections: [],
    writingExam,
  });

  const publishCheck = validateTestForPublish(cmsCandidate as unknown as IeltsTest);
  if (!publishCheck.canPublish) {
    throw new Error(
      `CMS publish validation failed for ${raw.slug}: ${publishCheck.errors.join("; ")}`
    );
  }

  return {
    cleanedLinesRemoved,
    row: {
      slug: cmsCandidate.slug,
      skill: "writing",
      module: "academic",
      title_vi: cmsCandidate.title_vi,
      title_en: cmsCandidate.title_en,
      description_vi: cmsCandidate.description_vi,
      description_en: cmsCandidate.description_en,
      duration_minutes: 60,
      difficulty: "band_6_7",
      audio_url: null,
      test_data: {
        questionCount: 2,
        sections: [],
        writingExam,
      },
      seo_meta: seoMeta,
      is_published: true,
      is_daily_eligible: false,
      is_premium: false,
    },
  };
}

function buildSpeakingRow(
  raw: RawSpeakingTest
): { row: SupabaseIeltsTestUpsertRow; strippedPart3LeadIn: string | null } {
  const rawP1 = raw.parts.find((p) => p.partNumber === 1);
  const rawP2 = raw.parts.find((p) => p.partNumber === 2);
  const rawP3 = raw.parts.find((p) => p.partNumber === 3);
  if (!rawP1 || !rawP2 || !rawP3) {
    throw new Error(`Speaking test ${raw.slug} must contain Parts 1, 2, and 3.`);
  }
  if (rawP2.questions.length !== 1) {
    throw new Error(`Speaking test ${raw.slug} Part 2 must have exactly 1 question.`);
  }

  const p2Cue = rawP2.questions[0].cueCard;
  if (!p2Cue || !p2Cue.topic?.trim() || !Array.isArray(p2Cue.bullets) || p2Cue.bullets.length < 3) {
    throw new Error(`Speaking test ${raw.slug} Part 2 missing valid cueCard (topic + >=3 bullets).`);
  }

  const curated = SPEAKING_SEO_MAP[raw.slug] ?? buildFallbackSpeakingSeo(raw, p2Cue.topic.trim());

  let qNum = 1;

  const p1Questions: SpeakingQuestion[] = rawP1.questions.map((q) => ({
    questionNumber: qNum++,
    partNumber: 1,
    questionType: "part_one",
    promptParagraphs: [q.prompt.replace(/\s+/g, " ").trim()],
    minRecordingSeconds: 3,
    maxRecordingSeconds: 45,
    questionAudioUrl: null,
    samples: [],
  }));
  const p1Start = p1Questions[0].questionNumber;
  const p1End = p1Questions[p1Questions.length - 1].questionNumber;

  const p2QuestionNumber = qNum++;
  const p2Question: SpeakingQuestion = {
    questionNumber: p2QuestionNumber,
    partNumber: 2,
    questionType: "part_two",
    promptParagraphs: [
      p2Cue.topic.replace(/\s+/g, " ").trim(),
      "You should say:",
      ...p2Cue.bullets.map((b) => b.replace(/\s+/g, " ").trim()).filter(Boolean),
    ],
    minRecordingSeconds: 20,
    maxRecordingSeconds: 150,
    prepSeconds: 60,
    questionAudioUrl: null,
    samples: [],
  };

  let strippedPart3LeadIn: string | null = null;
  const p3Questions: SpeakingQuestion[] = rawP3.questions.map((q, idx) => {
    const { cleaned, strippedLeadIn } = cleanSpeakingPart3Prompt(q.prompt, idx);
    if (strippedLeadIn) strippedPart3LeadIn = strippedLeadIn;
    return {
      questionNumber: qNum++,
      partNumber: 3,
      questionType: "part_three",
      promptParagraphs: [cleaned],
      minRecordingSeconds: 5,
      maxRecordingSeconds: 75,
      questionAudioUrl: null,
      samples: [],
    };
  });
  const p3Start = p3Questions[0].questionNumber;
  const p3End = p3Questions[p3Questions.length - 1].questionNumber;

  const parts: [SpeakingPartGroup, SpeakingPartGroup, SpeakingPartGroup] = [
    {
      partNumber: 1,
      title: "Part 1",
      topic: curated.partTopics[0],
      announcement:
        p1Questions.length === 1
          ? `Answer question ${p1Start}`
          : `Answer questions ${p1Start}-${p1End}`,
      questions: p1Questions,
    },
    {
      partNumber: 2,
      title: "Part 2",
      topic: curated.partTopics[1],
      announcement: `Answer question ${p2QuestionNumber}`,
      questions: [p2Question],
    },
    {
      partNumber: 3,
      title: "Part 3",
      topic: curated.partTopics[2],
      announcement:
        p3Questions.length === 1
          ? `Answer question ${p3Start}`
          : `Answer questions ${p3Start}-${p3End}`,
      questions: p3Questions,
    },
  ];

  const speakingExam = speakingExamSchema.parse({
    source: "Forecast Academic",
    parts,
  });

  // Also validate import schema compatibility
  speakingExamImportSchema.parse({
    slug: raw.slug,
    title: raw.title_en,
    source: speakingExam.source,
    status: "published",
    parts: speakingExam.parts,
  });

  const totalQuestions = countSpeakingQuestions(speakingExam);

  const seoMeta = seoMetaSchema.parse({
    metaTitle: curated.metaTitle,
    metaDescription: curated.metaDescription,
    primaryKeyword: curated.primaryKeyword,
    secondaryKeywords: curated.secondaryKeywords,
    robotsIndex: true,
    robotsFollow: true,
    ogTitle: curated.metaTitle,
    ogDescription: curated.metaDescription,
    ogImage: "/og-default.png",
    ogImageAlt: `${raw.title_vi} — Luyện thi IELTS Speaking AI trên Ôn IELTS`,
  });

  const cmsCandidate = cmsTestFormSchema.parse({
    slug: raw.slug,
    skill: "speaking",
    module: "academic",
    title_vi: raw.title_vi.trim(),
    title_en: raw.title_en.trim(),
    description_vi: curated.descriptionVi,
    description_en: curated.descriptionEn,
    duration_minutes: 14,
    difficulty: "band_6_7",
    is_published: true,
    is_daily_eligible: false,
    is_premium: false,
    seo_meta: seoMeta,
    sections: [],
    speakingExam,
  });

  const publishCheck = validateTestForPublish(cmsCandidate as unknown as IeltsTest);
  if (!publishCheck.canPublish) {
    throw new Error(
      `CMS publish validation failed for ${raw.slug}: ${publishCheck.errors.join("; ")}`
    );
  }

  return {
    strippedPart3LeadIn,
    row: {
      slug: cmsCandidate.slug,
      skill: "speaking",
      module: "academic",
      title_vi: cmsCandidate.title_vi,
      title_en: cmsCandidate.title_en,
      description_vi: cmsCandidate.description_vi,
      description_en: cmsCandidate.description_en,
      duration_minutes: 14,
      difficulty: "band_6_7",
      audio_url: null,
      test_data: {
        questionCount: totalQuestions,
        sections: [],
        speakingExam,
      },
      seo_meta: seoMeta,
      is_published: true,
      is_daily_eligible: false,
      is_premium: false,
    },
  };
}

// =============================================================================
// Main Pipeline
// =============================================================================

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const skipUpload = process.argv.includes("--skip-upload");
  const writingPath = getArg(
    "writing",
    "/Users/paull/Downloads/engnovate_writing_forecast_q2_2026_academic.json"
  );
  const speakingPath = getArg(
    "speaking",
    "/Users/paull/Downloads/engnovate_speaking_forecast_q2_2026_academic.json"
  );
  const r2ConfigPath = getArg("r2-config", "/Users/paull/engnovate-crawler/r2-config.env");
  const cacheDir = getArg("cache-dir", "");

  loadEnvFile(".env.local");
  loadEnvFile(".env");

  if (!fs.existsSync(writingPath)) {
    throw new Error(`Writing input JSON not found: ${writingPath}`);
  }
  if (!fs.existsSync(speakingPath)) {
    throw new Error(`Speaking input JSON not found: ${speakingPath}`);
  }

  const writingFile = JSON.parse(fs.readFileSync(writingPath, "utf8")) as RawWritingFile;
  const speakingFile = JSON.parse(fs.readFileSync(speakingPath, "utf8")) as RawSpeakingFile;
  const r2Config = loadR2Config(r2ConfigPath);

  console.log(
    `[forecast-q2] Loaded ${writingFile.results.length} Writing tests & ${speakingFile.results.length} Speaking tests (dryRun=${dryRun}, skipUpload=${skipUpload})`
  );

  // 1. Download, optimize & (if live) upload 8 Task 1 images to Cloudflare R2
  const processedImages: ProcessedChartImage[] = [];
  const imageUrlBySlug = new Map<string, string>();

  for (const w of writingFile.results) {
    const t1 = w.tasks.find((t) => t.taskNumber === 1);
    const origImgUrl = t1?.images?.[0];
    if (!origImgUrl) {
      throw new Error(`Missing Task 1 image URL in ${w.slug}`);
    }

    if (skipUpload) {
      const objectKey = `writing/images/${w.slug}-task-1.webp`;
      imageUrlBySlug.set(w.slug, `${r2Config.publicUrl}/${objectKey}`);
      continue;
    }

    const img = await downloadAndOptimizeChart(
      w.slug,
      origImgUrl,
      r2Config.publicUrl,
      cacheDir || undefined
    );
    processedImages.push(img);

    if (!dryRun) {
      const uploadedUrl = await uploadBufferToR2(
        r2Config,
        img.objectKey,
        img.buffer,
        "image/webp"
      );
      imageUrlBySlug.set(w.slug, uploadedUrl);
      console.log(
        `[r2-upload] OK ${img.slug}: ${img.origFormat} ${(img.origBytes / 1024).toFixed(1)}KB -> webp ${(img.webpBytes / 1024).toFixed(1)}KB (${img.width}x${img.height}) -> ${uploadedUrl}`
      );
    } else {
      imageUrlBySlug.set(w.slug, img.publicUrl);
      console.log(
        `[dry-run:img] ${img.slug}: ${img.origFormat} ${(img.origBytes / 1024).toFixed(1)}KB -> webp ${(img.webpBytes / 1024).toFixed(1)}KB (${img.width}x${img.height}) -> ${img.publicUrl}`
      );
    }
  }

  // 2. Transform, clean & strictly validate all 16 tests
  const writingRows: SupabaseIeltsTestUpsertRow[] = [];
  for (const w of writingFile.results) {
    const r2Url = imageUrlBySlug.get(w.slug);
    if (!r2Url) throw new Error(`Missing resolved R2 URL for ${w.slug}`);
    const { row, cleanedLinesRemoved } = buildWritingRow(w, r2Url);
    writingRows.push(row);
    const fullTitleLen = (row.seo_meta.metaTitle?.length ?? 0) + " | Ôn IELTS".length;
    const descLen = row.seo_meta.metaDescription?.length ?? 0;
    console.log(
      `[validate:writing] OK ${row.slug} | visual=${row.test_data.writingExam?.tasks[0].visualType} | cleanedLines=${cleanedLinesRemoved} | fullTitle=${fullTitleLen}ch | desc=${descLen}ch`
    );
  }

  const speakingRows: SupabaseIeltsTestUpsertRow[] = [];
  for (const s of speakingFile.results) {
    const { row, strippedPart3LeadIn } = buildSpeakingRow(s);
    speakingRows.push(row);
    const fullTitleLen = (row.seo_meta.metaTitle?.length ?? 0) + " | Ôn IELTS".length;
    const descLen = row.seo_meta.metaDescription?.length ?? 0;
    console.log(
      `[validate:speaking] OK ${row.slug} | Q=${row.test_data.questionCount} | strippedP3LeadIn=${Boolean(strippedPart3LeadIn)} | fullTitle=${fullTitleLen}ch | desc=${descLen}ch`
    );
  }

  const allRows = [...writingRows, ...speakingRows];

  // Guarantee zero engnovate hotlinks & unique slugs in batch
  const serializedAll = JSON.stringify(allRows);
  if (/engnovate\.com/i.test(serializedAll)) {
    throw new Error("Safety abort: found residual engnovate.com URL inside prepared payload!");
  }
  const uniqueSlugs = new Set(allRows.map((r) => r.slug));
  if (uniqueSlugs.size !== allRows.length) {
    throw new Error("Safety abort: duplicate slug detected in prepared payload!");
  }

  // Verify SEO length bounds strictly
  for (const row of allRows) {
    const fullTitleLen = (row.seo_meta.metaTitle?.length ?? 0) + " | Ôn IELTS".length;
    const descLen = row.seo_meta.metaDescription?.length ?? 0;
    if (fullTitleLen < 50 || fullTitleLen > 65) {
      throw new Error(`SEO metaTitle length out of range (${fullTitleLen}ch) for ${row.slug}`);
    }
    if (descLen < 135 || descLen > 160) {
      throw new Error(`SEO metaDescription length out of range (${descLen}ch) for ${row.slug}`);
    }
  }

  if (dryRun) {
    console.log(
      `\n[forecast-q2] --dry-run PASSED 100%! Ready to upload ${processedImages.length} WebP charts to R2 and upsert ${allRows.length} tests (${writingRows.length} Writing + ${speakingRows.length} Speaking).`
    );
    return;
  }

  // 3. Verify all 8 R2 URLs return HTTP 200 live before writing to DB
  console.log("\n[verify:r2] Checking HTTP 200 on all 8 Cloudflare R2 chart URLs...");
  for (const row of writingRows) {
    const imgUrl = row.test_data.writingExam?.tasks[0].imageUrl;
    if (!imgUrl) throw new Error(`Missing Task 1 imageUrl for ${row.slug}`);
    const check = await fetch(imgUrl, { method: "HEAD" });
    const ct = check.headers.get("content-type") || "";
    const len = check.headers.get("content-length") || "?";
    if (check.status !== 200 || !ct.startsWith("image/")) {
      throw new Error(`R2 live verification failed for ${imgUrl}: HTTP ${check.status} (${ct})`);
    }
    console.log(`[verify:r2] HTTP 200 | ${ct} | ${len} B | ${imgUrl}`);
  }

  // 4. Safe slug-only upsert into Supabase `public.ielts_tests`
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Pre-count before upsert
  const countBySkill = async () => {
    const counts: Record<string, number> = {};
    for (const skill of ["reading", "listening", "writing", "speaking"] as const) {
      const { count, error } = await admin
        .from("ielts_tests")
        .select("id", { count: "exact", head: true })
        .eq("skill", skill);
      if (error) throw error;
      counts[skill] = count ?? 0;
    }
    return counts;
  };

  const beforeCounts = await countBySkill();
  console.log("\n[supabase] Counts BEFORE upsert:", beforeCounts);

  const { data: upserted, error: upsertErr } = await admin
    .from("ielts_tests")
    .upsert(allRows, { onConflict: "slug" })
    .select("id, slug, skill, is_published");

  if (upsertErr) {
    throw new Error(`Supabase upsert failed: ${upsertErr.message}`);
  }

  const afterCounts = await countBySkill();
  console.log("[supabase] Counts AFTER upsert:", afterCounts);
  console.log(
    `[supabase] Upserted ${upserted?.length ?? 0} rows (+${afterCounts.writing - beforeCounts.writing} Writing, +${afterCounts.speaking - beforeCounts.speaking} Speaking).`
  );
  console.log("[forecast-q2] DONE!");
}

main().catch((err) => {
  console.error("[forecast-q2] Fatal error:", err);
  process.exit(1);
});
