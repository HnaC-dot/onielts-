#!/usr/bin/env tsx
/**
 * Generates 16 unique 1200x630 PNG blog cover images into `public/images/blog/<slug>.png`
 * using Next.js built-in `next/og` (`ImageResponse`) + authentic `Be Vietnam Pro` typography.
 *
 * Usage:
 *   npx tsx scripts/generate-blog-covers.tsx
 */

import fs from "node:fs";
import path from "node:path";
import React from "react";
import { ImageResponse } from "next/og";

type CardWidget =
  | {
      kind: "stats";
      badge: string;
      bigNumber: string;
      bigLabel: string;
      rows: Array<{ label: string; value: string; pct: number }>;
    }
  | {
      kind: "scale";
      badge: string;
      rows: Array<{ raw: string; band: string; pct: number }>;
    }
  | {
      kind: "pills";
      badge: string;
      bigTitle: string;
      items: Array<{ label: string; sub: string; bg: string; border: string; color: string }>;
    }
  | {
      kind: "wave";
      badge: string;
      bigNumber: string;
      bigLabel: string;
      bars: number[];
      footer: string;
    }
  | {
      kind: "steps";
      badge: string;
      steps: Array<{ step: string; label: string; highlight?: boolean }>;
    }
  | {
      kind: "cbt";
      badge: string;
      footer: string;
    }
  | {
      kind: "flashcard";
      badge: string;
      before: string;
      after: string;
      days: string[];
    };

interface CoverSpec {
  slug: string;
  category: string;
  tagRight: string;
  titleLine1: string;
  titleHighlight: string;
  subtitle: string;
  chips: string[];
  bgGradient: string;
  glowColor: string;
  accentColor: string;
  pillBg: string;
  widget: CardWidget;
}

const COVERS: CoverSpec[] = [
  {
    slug: "tron-bo-cambridge-ielts-10-21-co-dap-an",
    category: "LUYỆN ĐỀ",
    tagRight: "FULL 4 KỸ NĂNG",
    titleLine1: "Trọn bộ Cambridge",
    titleHighlight: "IELTS 10 – 21 có đáp án",
    subtitle: "Đầy đủ Reading, Listening, Writing & Speaking chuẩn máy tính kèm lời giải Việt–Anh.",
    chips: ["48 Đề Chuẩn", "Giải thích Song ngữ", "Chấm Band Tự động"],
    bgGradient: "linear-gradient(135deg, #042f2e 0%, #065f46 52%, #0f172a 100%)",
    glowColor: "rgba(16, 185, 129, 0.35)",
    accentColor: "#6ee7b7",
    pillBg: "rgba(16, 185, 129, 0.22)",
    widget: {
      kind: "stats",
      badge: "CAMBRIDGE SERIES",
      bigNumber: "10–21",
      bigLabel: "12 cuốn · 48 Full Tests",
      rows: [
        { label: "Reading CBT", value: "48 đề", pct: 100 },
        { label: "Listening + Audio", value: "48 đề", pct: 100 },
        { label: "Writing & Speaking", value: "96 đề", pct: 95 },
      ],
    },
  },
  {
    slug: "de-thi-ielts-reading-forecast-2026-co-dap-an",
    category: "READING",
    tagRight: "Q2 & Q3 2026",
    titleLine1: "IELTS Reading",
    titleHighlight: "Forecast 2026 có đáp án",
    subtitle: "Trọn bộ 16 đề dự đoán Quý 2 & Quý 3 kèm trích dẫn bằng chứng từng câu hỏi.",
    chips: ["16 Đề Mới Nhất", "640 Câu Hỏi", "Lộ trình 14 Ngày"],
    bgGradient: "linear-gradient(135deg, #0f172a 0%, #1e3a8a 52%, #0c4a6e 100%)",
    glowColor: "rgba(59, 130, 246, 0.36)",
    accentColor: "#93c5fd",
    pillBg: "rgba(59, 130, 246, 0.24)",
    widget: {
      kind: "stats",
      badge: "FORECAST 2026",
      bigNumber: "16 Đề",
      bigLabel: "8 đề Q2 · 8 đề Q3 2026",
      rows: [
        { label: "Quý 3 (Tháng 9–12)", value: "Test 1–8", pct: 100 },
        { label: "Quý 2 (Tháng 5–8)", value: "Test 1–8", pct: 100 },
        { label: "Lời giải song ngữ", value: "100%", pct: 100 },
      ],
    },
  },
  {
    slug: "cach-tinh-diem-band-ielts-chuan-2026",
    category: "KIẾN THỨC IELTS",
    tagRight: "CHUẨN BC & IDP",
    titleLine1: "Cách tính điểm Band",
    titleHighlight: "IELTS chuẩn 2026",
    subtitle: "Bảng quy đổi 40 câu Reading & Listening chính xác kèm quy tắc làm tròn 0.25 / 0.75.",
    chips: ["Bảng 40 Câu", "Quy tắc Làm tròn", "Tính Band Miễn phí"],
    bgGradient: "linear-gradient(135deg, #0f172a 0%, #065f46 50%, #1e293b 100%)",
    glowColor: "rgba(52, 211, 153, 0.32)",
    accentColor: "#5eead4",
    pillBg: "rgba(20, 184, 166, 0.24)",
    widget: {
      kind: "scale",
      badge: "BẢNG QUY ĐỔI BAND",
      rows: [
        { raw: "39 – 40 câu", band: "9.0", pct: 100 },
        { raw: "35 – 36 câu", band: "8.0", pct: 86 },
        { raw: "30 – 32 câu", band: "7.0", pct: 72 },
        { raw: "23 – 26 câu", band: "6.0", pct: 56 },
      ],
    },
  },
  {
    slug: "cac-dang-bai-ielts-reading-va-chien-thuat-band-8",
    category: "READING",
    tagRight: "BAND 8.0+",
    titleLine1: "Các dạng bài Reading",
    titleHighlight: "& Chiến thuật Band 8.0+",
    subtitle: "Cách xử lý trọn bộ dạng câu hỏi khó, tránh bẫy paraphrase và phân bổ 60 phút hiệu quả.",
    chips: ["Phân bổ 15–20–25'", "Mẹo Paraphrase", "Sửa lỗi mất điểm"],
    bgGradient: "linear-gradient(135deg, #0c192c 0%, #1d4ed8 54%, #1e1b4b 100%)",
    glowColor: "rgba(96, 165, 250, 0.34)",
    accentColor: "#7dd3fc",
    pillBg: "rgba(56, 189, 248, 0.22)",
    widget: {
      kind: "pills",
      badge: "CHIẾN THUẬT READING",
      bigTitle: "Nhóm dạng trọng tâm",
      items: [
        { label: "True / False / NG", sub: "Kiểm chứng theo thứ tự", bg: "rgba(16,185,129,0.22)", border: "rgba(52,211,153,0.45)", color: "#6ee7b7" },
        { label: "Matching Headings", sub: "Đọc ý chính đoạn văn", bg: "rgba(59,130,246,0.22)", border: "rgba(96,165,250,0.45)", color: "#93c5fd" },
        { label: "Summary / Gap Fill", sub: "Dự đoán từ loại nhanh", bg: "rgba(245,158,11,0.22)", border: "rgba(251,191,36,0.45)", color: "#fcd34d" },
      ],
    },
  },
  {
    slug: "luyen-nghe-ielts-listening-chep-chinh-ta-hieu-qua",
    category: "LISTENING",
    tagRight: "DICTATION LAB",
    titleLine1: "Luyện IELTS Listening",
    titleHighlight: "với Chép chính tả",
    subtitle: "Phương pháp Dictation 5 bước phá vỡ điểm nghẽn nối âm, âm cuối và từ đồng nghĩa Part 3–4.",
    chips: ["Chép chính tả 5 Bước", "Transcript Chuẩn", "Tăng 1.5 Band"],
    bgGradient: "linear-gradient(135deg, #082f49 0%, #0369a1 50%, #0f172a 100%)",
    glowColor: "rgba(34, 211, 238, 0.35)",
    accentColor: "#67e8f9",
    pillBg: "rgba(6, 182, 212, 0.24)",
    widget: {
      kind: "wave",
      badge: "PHƯƠNG PHÁP DICTATION",
      bigNumber: "5 Bước",
      bigLabel: "Nghe sâu · Soát lỗi từng từ",
      bars: [28, 52, 82, 46, 94, 68, 86, 40, 74, 92, 58, 34],
      footer: "Part 1 – Part 4 · Tốc độ 1.0x – 1.25x",
    },
  },
  {
    slug: "cach-viet-ielts-writing-task-1-va-task-2-band-7-plus",
    category: "WRITING",
    tagRight: "BAND 7.0+",
    titleLine1: "Cách viết IELTS Writing",
    titleHighlight: "Task 1 & Task 2 Band 7.0+",
    subtitle: "Khung triển khai Overview Task 1, lập luận PEEL Task 2 và tối ưu 4 tiêu chí chấm điểm.",
    chips: ["Task 1 Overview", "Cấu trúc PEEL", "Chấm chữa AI 4 Tiêu chí"],
    bgGradient: "linear-gradient(135deg, #1e1b4b 0%, #5b21b6 54%, #0f172a 100%)",
    glowColor: "rgba(167, 139, 250, 0.36)",
    accentColor: "#ddd6fe",
    pillBg: "rgba(139, 92, 246, 0.26)",
    widget: {
      kind: "stats",
      badge: "4 TIÊU CHÍ CHẤM ĐIỂM",
      bigNumber: "7.5+",
      bigLabel: "Task 1 (20') · Task 2 (40')",
      rows: [
        { label: "Task Achievement / Response", value: "25%", pct: 84 },
        { label: "Coherence & Cohesion", value: "25%", pct: 88 },
        { label: "Lexical & Grammar", value: "50%", pct: 82 },
      ],
    },
  },
  {
    slug: "lo-trinh-tu-hoc-ielts-speaking-part-1-2-3-tai-nha",
    category: "SPEAKING",
    tagRight: "TỰ HỌC TẠI NHÀ",
    titleLine1: "Lộ trình tự học IELTS",
    titleHighlight: "Speaking Part 1, 2, 3",
    subtitle: "Công thức mở rộng câu trả lời tự nhiên, kỹ thuật Shadowing và luyện phòng thi giả lập AI.",
    chips: ["Part 1–2–3", "Shadowing IPA", "Phản xạ Tự nhiên"],
    bgGradient: "linear-gradient(135deg, #3b0764 0%, #9d174d 54%, #1e1b4b 100%)",
    glowColor: "rgba(244, 114, 182, 0.34)",
    accentColor: "#fbcfe8",
    pillBg: "rgba(236, 72, 153, 0.24)",
    widget: {
      kind: "steps",
      badge: "CẤU TRÚC PHÒNG THI 14'",
      steps: [
        { step: "PART 1", label: "Trả lời thẳng + Lý do (4–5 phút)" },
        { step: "PART 2", label: "Cue Card kể chuyện mạch lạc (2 phút)", highlight: true },
        { step: "PART 3", label: "Phân tích đa chiều học thuật (4–5 phút)" },
      ],
    },
  },
  {
    slug: "lo-trinh-tu-hoc-ielts-tu-0-den-7-0-cho-nguoi-moi",
    category: "LỘ TRÌNH HỌC",
    tagRight: "4 GIAI ĐOẠN",
    titleLine1: "Lộ trình tự học IELTS",
    titleHighlight: "từ 0 đến 7.0 cho người mới",
    subtitle: "Kế hoạch học rõ ràng theo từng mốc Band kèm nguồn tài liệu và đề thi miễn phí trên Ôn IELTS.",
    chips: ["Nền tảng 0–4.5", "Xây kỹ năng 5.5–6.5", "Về đích 7.0+"],
    bgGradient: "linear-gradient(135deg, #0c4a6e 0%, #0f766e 52%, #0f172a 100%)",
    glowColor: "rgba(45, 212, 191, 0.34)",
    accentColor: "#99f6e4",
    pillBg: "rgba(20, 184, 166, 0.24)",
    widget: {
      kind: "scale",
      badge: "4 CHẶNG CHINH PHỤC",
      rows: [
        { raw: "Chặng 1 · Nền tảng", band: "4.5", pct: 46 },
        { raw: "Chặng 2 · Vững dạng bài", band: "5.5", pct: 64 },
        { raw: "Chặng 3 · Tăng tốc đề", band: "6.5", pct: 82 },
        { raw: "Chặng 4 · Bứt phá CBT", band: "7.0+", pct: 100 },
      ],
    },
  },
  {
    slug: "de-thi-ielts-listening-forecast-2026-co-dap-an",
    category: "LISTENING",
    tagRight: "Q2 & Q3 2026",
    titleLine1: "IELTS Listening",
    titleHighlight: "Forecast 2026 có đáp án",
    subtitle: "16 đề nghe dự đoán Quý 2 & Quý 3 đủ audio chuẩn, transcript và mẹo né bẫy 4 Sections.",
    chips: ["16 Đề Audio", "Transcript Đầy đủ", "Bẫy Part 1–4"],
    bgGradient: "linear-gradient(135deg, #083344 0%, #0284c7 52%, #172554 100%)",
    glowColor: "rgba(56, 189, 248, 0.38)",
    accentColor: "#bae6fd",
    pillBg: "rgba(14, 165, 233, 0.26)",
    widget: {
      kind: "wave",
      badge: "LISTENING FORECAST 2026",
      bigNumber: "16 Đề",
      bigLabel: "640 câu hỏi · Q2 & Q3",
      bars: [42, 76, 56, 92, 64, 88, 50, 96, 70, 44, 80, 62],
      footer: "Audio chuẩn · Chấm điểm tự động",
    },
  },
  {
    slug: "de-thi-ielts-writing-forecast-2026-va-bai-mau",
    category: "WRITING",
    tagRight: "QUÝ 3 2026",
    titleLine1: "Forecast Writing",
    titleHighlight: "Quý 3 2026 & Bài mẫu",
    subtitle: "Đủ 26 bộ đề Task 1 & Task 2 mới nhất kèm dàn ý chi tiết, bài mẫu Band 8.0 và chấm AI 4 tiêu chí.",
    chips: ["26 Đề Forecast", "Dàn ý & Bài mẫu 8.0", "Chấm AI Onie"],
    bgGradient: "linear-gradient(135deg, #2e1065 0%, #6d28d9 52%, #1e1b4b 100%)",
    glowColor: "rgba(192, 132, 252, 0.36)",
    accentColor: "#e9d5ff",
    pillBg: "rgba(168, 85, 247, 0.26)",
    widget: {
      kind: "stats",
      badge: "FORECAST QUÝ 3 2026",
      bigNumber: "26 Đề",
      bigLabel: "8 đề Q3 · 8 đề Q2 · 10 đề Academic",
      rows: [
        { label: "Task 1 (Biểu đồ / Map)", value: "Đủ 26 bài", pct: 100 },
        { label: "Task 2 (Dàn ý & Bài mẫu)", value: "Band 8.0", pct: 100 },
        { label: "Chấm AI Onie 4 tiêu chí", value: "Tức thì", pct: 100 },
      ],
    },
  },
  {
    slug: "de-thi-ielts-speaking-forecast-2026-part-1-2-3",
    category: "SPEAKING",
    tagRight: "18 ĐỀ Q3 2026",
    titleLine1: "IELTS Speaking",
    titleHighlight: "Forecast 2026 Part 1, 2, 3",
    subtitle: "18 bộ đề dự đoán đủ Cue Card Part 2 & Part 3 kèm chiến thuật gộp 4 câu chuyện lõi.",
    chips: ["18 Bộ Đề Full", "Chiến thuật Gộp đề", "Ghi âm Chấm AI"],
    bgGradient: "linear-gradient(135deg, #4c0519 0%, #be185d 52%, #1e1b4b 100%)",
    glowColor: "rgba(251, 113, 133, 0.35)",
    accentColor: "#fecdd3",
    pillBg: "rgba(244, 63, 94, 0.25)",
    widget: {
      kind: "steps",
      badge: "SPEAKING FORECAST 2026",
      steps: [
        { step: "8 ĐỀ Q3", label: "Bộ dự đoán Quý 3 (Tháng 9–12)", highlight: true },
        { step: "10 ĐỀ", label: "Bộ Forecast Academic tổng hợp" },
        { step: "4 CORE", label: "Gộp 4 câu chuyện cho mọi Cue Card" },
      ],
    },
  },
  {
    slug: "giai-chi-tiet-cambridge-ielts-21-full-4-ky-nang",
    category: "LUYỆN ĐỀ",
    tagRight: "MỚI NHẤT",
    titleLine1: "Giải chi tiết",
    titleHighlight: "Cambridge IELTS 21",
    subtitle: "Review độ khó và mở nhanh trọn bộ 16 đề Reading, Listening, Writing, Speaking kèm lời giải.",
    chips: ["Full 4 Tests", "16 Đề 4 Kỹ năng", "Sát đề 2026 Nhất"],
    bgGradient: "linear-gradient(135deg, #022c22 0%, #047857 52%, #0c4a6e 100%)",
    glowColor: "rgba(16, 185, 129, 0.42)",
    accentColor: "#6ee7b7",
    pillBg: "rgba(16, 185, 129, 0.26)",
    widget: {
      kind: "stats",
      badge: "NEWEST EDITION",
      bigNumber: "CAM 21",
      bigLabel: "Full 4 Tests · 4 Skills",
      rows: [
        { label: "Reading + Giải thích", value: "Test 1–4", pct: 100 },
        { label: "Listening + Audio", value: "Test 1–4", pct: 100 },
        { label: "Writing & Speaking", value: "Test 1–4", pct: 100 },
      ],
    },
  },
  {
    slug: "bo-de-ielts-recent-actual-test-va-vol-1-9-co-dap-an",
    category: "LUYỆN ĐỀ",
    tagRight: "KHO ĐỀ MỞ RỘNG",
    titleLine1: "Bộ đề IELTS Recent",
    titleHighlight: "Actual Test & Vol 1–9",
    subtitle: "So sánh độ khó và luyện trực tuyến Actual Tests, Vol 1–9, Plus, Trainer, Collins & Official Guide.",
    chips: ["Vol 1–9", "Practice Test Plus", "IELTS Trainer 1 & 2"],
    bgGradient: "linear-gradient(135deg, #0f172a 0%, #115e59 52%, #1e3a8a 100%)",
    glowColor: "rgba(45, 212, 191, 0.34)",
    accentColor: "#5eead4",
    pillBg: "rgba(20, 184, 166, 0.24)",
    widget: {
      kind: "pills",
      badge: "KHO ĐỀ NÂNG CAO",
      bigTitle: "250+ Đề Mở Rộng",
      items: [
        { label: "Recent Actual & Vol 1–9", sub: "Sát đề thi thật nhiều đợt", bg: "rgba(16,185,129,0.22)", border: "rgba(52,211,153,0.45)", color: "#6ee7b7" },
        { label: "Trainer 1–2 & Plus 1–3", sub: "Ép trình Band 7.5 – 8.5+", bg: "rgba(59,130,246,0.22)", border: "rgba(96,165,250,0.45)", color: "#93c5fd" },
        { label: "Official Guide & Collins", sub: "Chuẩn phong cách Cambridge", bg: "rgba(139,92,246,0.22)", border: "rgba(167,139,250,0.45)", color: "#ddd6fe" },
      ],
    },
  },
  {
    slug: "kinh-nghiem-thi-ielts-tren-may-tinh-2026",
    category: "KIẾN THỨC IELTS",
    tagRight: "CHUẨN CBT 2026",
    titleLine1: "Kinh nghiệm thi IELTS",
    titleHighlight: "trên máy tính 2026",
    subtitle: "5 thao tác phòng máy giúp tiết kiệm 10 phút, mẹo Highlight, Word Count & One Skill Retake.",
    chips: ["Chia đôi Màn hình", "Highlight & Note", "One Skill Retake"],
    bgGradient: "linear-gradient(135deg, #0f172a 0%, #0f766e 50%, #1e293b 100%)",
    glowColor: "rgba(52, 211, 153, 0.34)",
    accentColor: "#6ee7b7",
    pillBg: "rgba(16, 185, 129, 0.24)",
    widget: {
      kind: "cbt",
      badge: "COMPUTER-DELIVERED UI",
      footer: "Trả điểm 1–5 ngày · Thi lại 1 kỹ năng",
    },
  },
  {
    slug: "cach-phan-biet-true-false-not-given-ielts-reading",
    category: "READING",
    tagRight: "QUY TẮC 3 BƯỚC",
    titleLine1: "Cách phân biệt chuẩn",
    titleHighlight: "True False Not Given",
    subtitle: "Chấm dứt nhầm lẫn giữa FALSE và NOT GIVEN với 4 bẫy kinh điển và phép thử phủ định.",
    chips: ["Phép thử Phủ định", "Bẫy Từ tuyệt đối", "Đề luyện Song ngữ"],
    bgGradient: "linear-gradient(135deg, #0f172a 0%, #1e40af 52%, #312e81 100%)",
    glowColor: "rgba(99, 102, 241, 0.36)",
    accentColor: "#a5b4fc",
    pillBg: "rgba(99, 102, 241, 0.26)",
    widget: {
      kind: "pills",
      badge: "PHÂN BIỆT TRONG 3 GIÂY",
      bigTitle: "TFNG & YNNG",
      items: [
        { label: "TRUE", sub: "Khớp 100% ý đoạn văn", bg: "rgba(16,185,129,0.24)", border: "rgba(52,211,153,0.5)", color: "#6ee7b7" },
        { label: "FALSE", sub: "Mâu thuẫn trực tiếp với bài", bg: "rgba(239,68,68,0.24)", border: "rgba(248,113,113,0.5)", color: "#fca5a5" },
        { label: "NOT GIVEN", sub: "Thiếu dữ liệu để kết luận", bg: "rgba(245,158,11,0.24)", border: "rgba(251,191,36,0.5)", color: "#fde68a" },
      ],
    },
  },
  {
    slug: "cach-hoc-tu-vung-ielts-va-paraphrase-nho-lau",
    category: "TỪ VỰNG",
    tagRight: "SPACED REPETITION",
    titleLine1: "Cách học Từ vựng IELTS",
    titleHighlight: "& Paraphrase nhớ lâu",
    subtitle: "Học collocation theo ngữ cảnh, Flashcards lặp lại 1–3–7–21 ngày và bảng Paraphrase Band 7.5+.",
    chips: ["10 Cặp Paraphrase", "Flashcards 1–3–7–21", "Collocation Học thuật"],
    bgGradient: "linear-gradient(135deg, #1c1917 0%, #92400e 52%, #0f172a 100%)",
    glowColor: "rgba(251, 191, 36, 0.34)",
    accentColor: "#fde68a",
    pillBg: "rgba(245, 158, 11, 0.24)",
    widget: {
      kind: "flashcard",
      badge: "PARAPHRASE BAND 8.0",
      before: "cause serious problems",
      after: "pose a severe threat to",
      days: ["Ngày 1", "Ngày 3", "Ngày 7", "Ngày 21"],
    },
  },
  {
    slug: "tong-hop-bai-mau-ielts-writing-task-2-forecast-quy-3-2026",
    category: "WRITING TASK 2",
    tagRight: "QUÝ 3 2026",
    titleLine1: "Bài mẫu IELTS Writing",
    titleHighlight: "Task 2 Forecast Quý 3 2026",
    subtitle: "Phân tích đủ 8 đề Task 2 Quý 3 mới nhất, dàn ý PEEL, collocation C1–C2 và bài mẫu Band 8.0.",
    chips: ["8 Đề Task 2 Q3", "Bài mẫu Band 8.0", "Từ vựng Ăn điểm"],
    bgGradient: "linear-gradient(135deg, #1e1b4b 0%, #5b21b6 52%, #0f172a 100%)",
    glowColor: "rgba(167, 139, 250, 0.36)",
    accentColor: "#ddd6fe",
    pillBg: "rgba(139, 92, 246, 0.28)",
    widget: {
      kind: "steps",
      badge: "TASK 2 BAND 8.0",
      steps: [
        { step: "01", label: "Phân tích 8 đề Forecast Q3 2026", highlight: true },
        { step: "02", label: "Dàn ý PEEL tránh lạc đề" },
        { step: "03", label: "Bài mẫu + Collocation ăn điểm" },
      ],
    },
  },
  {
    slug: "starting-school-later-has-positive-effects-on-teens-dap-an",
    category: "READING ANSWERS",
    tagRight: "IELTS VOL 5 · TEST 6",
    titleLine1: "Starting school later",
    titleHighlight: "Reading Answers & Giải thích",
    subtitle: "Đáp án chuẩn 13 câu (TFNG + Summary Completion), bẫy từ khóa và bảng Paraphrase song ngữ.",
    chips: ["Đáp án Q1–Q13", "Giải thích Chi tiết", "Làm thử Miễn phí"],
    bgGradient: "linear-gradient(135deg, #064e3b 0%, #0f766e 52%, #0f172a 100%)",
    glowColor: "rgba(45, 212, 191, 0.34)",
    accentColor: "#99f6e4",
    pillBg: "rgba(20, 184, 166, 0.25)",
    widget: {
      kind: "stats",
      badge: "PASSAGE 1 · 13 CÂU",
      bigNumber: "Q1–13",
      bigLabel: "IELTS Vol 5 Reading Test 6",
      rows: [
        { label: "TRUE/FALSE/NOT GIVEN", value: "Q1–Q5", pct: 75 },
        { label: "Summary Completion", value: "Q6–Q13", pct: 100 },
        { label: "Dẫn chứng nguyên văn", value: "100%", pct: 100 },
      ],
    },
  },
  {
    slug: "grey-water-reading-answers-collins-3-test-1",
    category: "READING ANSWERS",
    tagRight: "COLLINS 3 · TEST 1",
    titleLine1: "Grey water Reading",
    titleHighlight: "Answers & Giải chi tiết",
    subtitle: "Đáp án đủ 14 câu Passage 1 Collins 3 Test 1: Nối số liệu, sơ đồ lọc nước xám & TFNG.",
    chips: ["Đáp án Q1–Q14", "Sơ đồ Label 6–10", "Bảng Paraphrase"],
    bgGradient: "linear-gradient(135deg, #0c4a6e 0%, #0369a1 52%, #0f172a 100%)",
    glowColor: "rgba(56, 189, 248, 0.35)",
    accentColor: "#bae6fd",
    pillBg: "rgba(14, 165, 233, 0.25)",
    widget: {
      kind: "stats",
      badge: "PASSAGE 1 · 14 CÂU",
      bigNumber: "Q1–14",
      bigLabel: "Collins IELTS 3 Reading Test 1",
      rows: [
        { label: "Matching Figures", value: "Q1–Q5", pct: 80 },
        { label: "Diagram Labelling", value: "Q6–Q10", pct: 90 },
        { label: "TRUE/FALSE/NOT GIVEN", value: "Q11–Q14", pct: 100 },
      ],
    },
  },
  {
    slug: "tron-bo-collins-practice-tests-for-ielts-1-2-3-co-dap-an",
    category: "LUYỆN ĐỀ COLLINS",
    tagRight: "BOOKS 1 · 2 · 3",
    titleLine1: "Trọn bộ Collins IELTS",
    titleHighlight: "1, 2, 3 có đáp án chi tiết",
    subtitle: "Tổng hợp 24 đề Reading & Listening Collins đủ tên 36 bài đọc (Grey water, Moon base, Raining Ice...).",
    chips: ["12 Đề Reading", "12 Đề Listening", "Giải thích Song ngữ"],
    bgGradient: "linear-gradient(135deg, #042f2e 0%, #047857 52%, #0f172a 100%)",
    glowColor: "rgba(16, 185, 129, 0.36)",
    accentColor: "#a7f3d0",
    pillBg: "rgba(16, 185, 129, 0.25)",
    widget: {
      kind: "stats",
      badge: "COLLINS SERIES 1–3",
      bigNumber: "24 Đề",
      bigLabel: "12 Reading · 12 Listening",
      rows: [
        { label: "Collins Book 1 (T1–T4)", value: "8 đề", pct: 100 },
        { label: "Collins Book 2 (T1–T4)", value: "8 đề", pct: 100 },
        { label: "Collins Book 3 (T1–T4)", value: "8 đề", pct: 100 },
      ],
    },
  },
  {
    slug: "huong-dan-bai-mau-ielts-writing-task-1-forecast-quy-3-2026",
    category: "WRITING TASK 1",
    tagRight: "QUÝ 3 2026",
    titleLine1: "Bài mẫu IELTS Writing",
    titleHighlight: "Task 1 Forecast Quý 3 2026",
    subtitle: "Phân tích đủ 8 biểu đồ, bảng số liệu & bản đồ Quý 3 2026 kèm công thức Overview và 3 bài mẫu 8.0.",
    chips: ["8 Biểu đồ & Map", "3 Bài mẫu 8.0", "Công thức Overview"],
    bgGradient: "linear-gradient(135deg, #312e81 0%, #4338ca 52%, #0f172a 100%)",
    glowColor: "rgba(129, 140, 248, 0.36)",
    accentColor: "#c7d2fe",
    pillBg: "rgba(99, 102, 241, 0.25)",
    widget: {
      kind: "scale",
      badge: "DẠNG BÀI TASK 1 Q3",
      rows: [
        { raw: "Line Graph (T1–T3)", band: "3 đề", pct: 100 },
        { raw: "Pie & Mixed (T4–T6, T8)", band: "4 đề", pct: 90 },
        { raw: "Map Redesign (T7)", band: "1 đề", pct: 68 },
      ],
    },
  },
  {
    slug: "lo-trinh-14-ngay-on-ielts-forecast-quy-3-2026-va-tinh-band",
    category: "LỘ TRÌNH ÔN THI",
    tagRight: "SPRINT 14 NGÀY",
    titleLine1: "Lộ trình 14 ngày ôn",
    titleHighlight: "IELTS Forecast Quý 3 2026",
    subtitle: "Lịch học chi tiết từng ngày ghép đủ 4 kỹ năng Forecast và chiến thuật dùng công cụ tính Band kéo Overall.",
    chips: ["Lịch 14 Ngày", "Đủ 4 Kỹ năng", "Tính Band Mục tiêu"],
    bgGradient: "linear-gradient(135deg, #0f172a 0%, #059669 52%, #064e3b 100%)",
    glowColor: "rgba(52, 211, 153, 0.36)",
    accentColor: "#6ee7b7",
    pillBg: "rgba(16, 185, 129, 0.24)",
    widget: {
      kind: "steps",
      badge: "KẾ HOẠCH VỀ ĐÍCH",
      steps: [
        { step: "N1–5", label: "Luyện đề Reading + Listening Q3" },
        { step: "N6–10", label: "Viết & Nói Forecast chấm AI Onie", highlight: true },
        { step: "N11–14", label: "Thi thử full 4 kỹ năng + Soát Band" },
      ],
    },
  },
];

function renderWidget(widget: CardWidget, accent: string) {
  const cardStyle: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    width: "100%",
    height: "100%",
    borderRadius: 22,
    backgroundColor: "rgba(15, 23, 42, 0.42)",
    border: "1.5px solid rgba(255, 255, 255, 0.16)",
    padding: "24px 26px",
  };

  if (widget.kind === "stats") {
    return (
      <div style={cardStyle}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: 1.4, color: accent }}>
            {widget.badge}
          </div>
          <div style={{ fontSize: 52, fontWeight: 800, color: "#ffffff", marginTop: 6, lineHeight: 1.05 }}>
            {widget.bigNumber}
          </div>
          <div style={{ fontSize: 16, fontWeight: 500, color: "rgba(255,255,255,0.75)", marginTop: 6 }}>
            {widget.bigLabel}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 18 }}>
          {widget.rows.map((r) => (
            <div key={r.label} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, fontWeight: 600, color: "#f8fafc" }}>
                <span>{r.label}</span>
                <span style={{ color: accent }}>{r.value}</span>
              </div>
              <div style={{ display: "flex", width: "100%", height: 8, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.14)" }}>
                <div style={{ width: `${r.pct}%`, height: 8, borderRadius: 99, backgroundColor: accent }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (widget.kind === "scale") {
    return (
      <div style={{ ...cardStyle, justifyContent: "center", gap: 18 }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: 1.4, color: accent }}>
            {widget.badge}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {widget.rows.map((r) => (
            <div key={r.raw} style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 16, fontWeight: 600, color: "rgba(255,255,255,0.9)" }}>{r.raw}</span>
                <span
                  style={{
                    fontSize: 15,
                    fontWeight: 800,
                    color: "#042f2e",
                    backgroundColor: accent,
                    padding: "3px 12px",
                    borderRadius: 99,
                  }}
                >
                  Band {r.band}
                </span>
              </div>
              <div style={{ display: "flex", width: "100%", height: 9, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.14)" }}>
                <div style={{ width: `${r.pct}%`, height: 9, borderRadius: 99, backgroundColor: accent }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (widget.kind === "pills") {
    return (
      <div style={{ ...cardStyle, justifyContent: "center", gap: 18 }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: 1.4, color: accent }}>
            {widget.badge}
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: "#ffffff", marginTop: 4 }}>
            {widget.bigTitle}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
          {widget.items.map((it) => (
            <div
              key={it.label}
              style={{
                display: "flex",
                flexDirection: "column",
                backgroundColor: it.bg,
                border: `1.5px solid ${it.border}`,
                borderRadius: 14,
                padding: "12px 16px",
              }}
            >
              <div style={{ fontSize: 17, fontWeight: 800, color: it.color }}>{it.label}</div>
              <div style={{ fontSize: 14, fontWeight: 500, color: "rgba(255,255,255,0.85)", marginTop: 2 }}>{it.sub}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (widget.kind === "wave") {
    return (
      <div style={cardStyle}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: 1.4, color: accent }}>
            {widget.badge}
          </div>
          <div style={{ fontSize: 48, fontWeight: 800, color: "#ffffff", marginTop: 6, lineHeight: 1.05 }}>
            {widget.bigNumber}
          </div>
          <div style={{ fontSize: 16, fontWeight: 500, color: "rgba(255,255,255,0.78)", marginTop: 4 }}>
            {widget.bigLabel}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "flex-end",
            justifyContent: "space-between",
            height: 112,
            paddingTop: 12,
            paddingBottom: 8,
            gap: 8,
          }}
        >
          {widget.bars.map((h, i) => (
            <div
              key={i}
              style={{
                width: 16,
                height: h,
                borderRadius: 99,
                backgroundColor: i % 2 === 0 ? accent : "rgba(255,255,255,0.45)",
              }}
            />
          ))}
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 14,
            fontWeight: 600,
            color: accent,
            borderTop: "1px solid rgba(255,255,255,0.14)",
            paddingTop: 12,
          }}
        >
          {widget.footer}
        </div>
      </div>
    );
  }

  if (widget.kind === "steps") {
    return (
      <div style={{ ...cardStyle, justifyContent: "center", gap: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: 1.4, color: accent }}>
          {widget.badge}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {widget.steps.map((s) => (
            <div
              key={s.step}
              style={{
                display: "flex",
                flexDirection: "column",
                backgroundColor: s.highlight ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.06)",
                border: s.highlight ? `1.5px solid ${accent}` : "1px solid rgba(255,255,255,0.14)",
                borderRadius: 14,
                padding: "14px 16px",
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 800, color: accent, letterSpacing: 1 }}>
                {s.step}
              </div>
              <div style={{ fontSize: 16, fontWeight: 600, color: "#ffffff", marginTop: 3 }}>
                {s.label}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (widget.kind === "cbt") {
    return (
      <div style={cardStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: 1.4, color: accent }}>
            {widget.badge}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <div style={{ width: 10, height: 10, borderRadius: 99, backgroundColor: "#f87171" }} />
            <div style={{ width: 10, height: 10, borderRadius: 99, backgroundColor: "#fbbf24" }} />
            <div style={{ width: 10, height: 10, borderRadius: 99, backgroundColor: "#34d399" }} />
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "row", gap: 10, marginTop: 16, flex: 1 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              backgroundColor: "rgba(255,255,255,0.07)",
              borderRadius: 12,
              padding: 14,
              gap: 8,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: accent }}>PASSAGE</div>
            <div style={{ width: "92%", height: 9, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.28)" }} />
            <div style={{ width: "80%", height: 9, borderRadius: 4, backgroundColor: "rgba(250,204,21,0.55)" }} />
            <div style={{ width: "96%", height: 9, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.22)" }} />
            <div style={{ width: "74%", height: 9, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.22)" }} />
            <div style={{ width: "88%", height: 9, borderRadius: 4, backgroundColor: "rgba(52,211,153,0.45)" }} />
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              backgroundColor: "rgba(255,255,255,0.07)",
              borderRadius: 12,
              padding: 14,
              gap: 9,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: accent }}>QUESTIONS</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#6ee7b7", backgroundColor: "rgba(16,185,129,0.28)", padding: "6px 10px", borderRadius: 8 }}>
              Q1. TRUE (OK)
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#ffffff", backgroundColor: "rgba(255,255,255,0.1)", padding: "5px 10px", borderRadius: 8 }}>
              Q2. 60:00
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#ffffff", backgroundColor: "rgba(255,255,255,0.1)", padding: "5px 10px", borderRadius: 8 }}>
              275 words
            </div>
          </div>
        </div>
        <div style={{ fontSize: 14, fontWeight: 600, color: accent, marginTop: 14 }}>
          {widget.footer}
        </div>
      </div>
    );
  }

  // flashcard
  return (
    <div style={{ ...cardStyle, justifyContent: "center", gap: 18 }}>
      <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: 1.4, color: accent }}>
        {widget.badge}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            backgroundColor: "rgba(255,255,255,0.07)",
            borderRadius: 14,
            padding: "13px 16px",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: "rgba(255,255,255,0.58)" }}>BAND 5.5 – 6.0</div>
          <div style={{ fontSize: 19, fontWeight: 600, color: "rgba(255,255,255,0.88)", marginTop: 4 }}>
            {widget.before}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            backgroundColor: "rgba(245, 158, 11, 0.22)",
            border: `1.5px solid ${accent}`,
            borderRadius: 14,
            padding: "14px 16px",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, color: accent }}>BAND 7.5 – 8.5</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "#ffffff", marginTop: 4 }}>
            {widget.after}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "row", justifyContent: "space-between", gap: 6 }}>
        {widget.days.map((d) => (
          <div
            key={d}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flex: 1,
              fontSize: 13,
              fontWeight: 700,
              color: accent,
              backgroundColor: "rgba(255,255,255,0.08)",
              borderRadius: 10,
              padding: "8px 4px",
            }}
          >
            {d}
          </div>
        ))}
      </div>
    </div>
  );
}

function loadFontWithFallback(candidates: string[]): Buffer {
  for (const p of candidates) {
    if (fs.existsSync(p)) return fs.readFileSync(p);
  }
  throw new Error(`No font file found among: ${candidates.join(", ")}`);
}

async function main() {
  const fontDir = "/tmp/onielts-fonts";
  const fontRegular = loadFontWithFallback([
    path.join(fontDir, "BeVietnamPro-Regular.ttf"),
    "/System/Library/Fonts/Supplemental/Arial.ttf",
  ]);
  const fontSemiBold = loadFontWithFallback([
    path.join(fontDir, "BeVietnamPro-SemiBold.ttf"),
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
  ]);
  const fontBold = loadFontWithFallback([
    path.join(fontDir, "BeVietnamPro-Bold.ttf"),
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
  ]);
  const fontExtraBold = loadFontWithFallback([
    path.join(fontDir, "BeVietnamPro-ExtraBold.ttf"),
    "/Users/paull/video-edit/remotion-project/public/fonts/BeVietnamPro-Black.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
  ]);

  const onlyArg = process.argv.find((a) => a.startsWith("--only="));
  const onlySet = onlyArg
    ? new Set(onlyArg.slice("--only=".length).split(",").map((s) => s.trim()).filter(Boolean))
    : null;
  const targets = onlySet ? COVERS.filter((c) => onlySet.has(c.slug)) : COVERS;

  const outDir = path.resolve(process.cwd(), "public/images/blog");
  fs.mkdirSync(outDir, { recursive: true });

  for (const spec of targets) {
    const img = new ImageResponse(
      (
        <div
          style={{
            width: 1200,
            height: 630,
            display: "flex",
            position: "relative",
            background: spec.bgGradient,
            fontFamily: "Be Vietnam Pro",
            padding: 26,
          }}
        >
          {/* Decorative glow */}
          <div
            style={{
              position: "absolute",
              top: -120,
              right: -60,
              width: 520,
              height: 520,
              borderRadius: 999,
              background: `radial-gradient(circle, ${spec.glowColor} 0%, rgba(0,0,0,0) 70%)`,
            }}
          />

          {/* Outer rounded editorial frame */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              width: "100%",
              height: "100%",
              borderRadius: 26,
              border: "1.5px solid rgba(255, 255, 255, 0.16)",
              padding: "36px 42px",
            }}
          >
            {/* Top header bar */}
            <div style={{ display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 14 }}>
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 15,
                    backgroundColor: "#10b981",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 25,
                    fontWeight: 800,
                    color: "#ffffff",
                  }}
                >
                  Ôn
                </div>
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <div style={{ fontSize: 24, fontWeight: 800, color: "#ffffff", lineHeight: 1.1 }}>
                    Ôn IELTS
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 500, color: "rgba(255,255,255,0.72)", marginTop: 2 }}>
                    onielts.vn · Blog học thuật
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    display: "flex",
                    backgroundColor: spec.pillBg,
                    border: `1.5px solid ${spec.accentColor}`,
                    borderRadius: 99,
                    padding: "7px 18px",
                    fontSize: 14,
                    fontWeight: 800,
                    letterSpacing: 1.2,
                    color: spec.accentColor,
                  }}
                >
                  {spec.category}
                </div>
                <div
                  style={{
                    display: "flex",
                    backgroundColor: "rgba(255,255,255,0.1)",
                    border: "1px solid rgba(255,255,255,0.2)",
                    borderRadius: 99,
                    padding: "7px 16px",
                    fontSize: 14,
                    fontWeight: 700,
                    color: "#ffffff",
                  }}
                >
                  {spec.tagRight}
                </div>
              </div>
            </div>

            {/* Center 2-column content */}
            <div style={{ display: "flex", flexDirection: "row", alignItems: "stretch", gap: 36, flex: 1, marginTop: 28 }}>
              {/* Left editorial typography */}
              <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1.48 }}>
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <div style={{ fontSize: 46, fontWeight: 800, color: "#ffffff", lineHeight: 1.16, letterSpacing: -0.6 }}>
                    {spec.titleLine1}
                  </div>
                  <div style={{ fontSize: 46, fontWeight: 800, color: spec.accentColor, lineHeight: 1.16, letterSpacing: -0.6, marginTop: 4 }}>
                    {spec.titleHighlight}
                  </div>
                  <div
                    style={{
                      fontSize: 20,
                      fontWeight: 400,
                      color: "rgba(255,255,255,0.82)",
                      lineHeight: 1.48,
                      marginTop: 20,
                      maxWidth: 620,
                    }}
                  >
                    {spec.subtitle}
                  </div>
                </div>

                {/* Bottom chips */}
                <div style={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 20 }}>
                  {spec.chips.map((chip) => (
                    <div
                      key={chip}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        backgroundColor: "rgba(255,255,255,0.1)",
                        border: "1px solid rgba(255,255,255,0.18)",
                        borderRadius: 12,
                        padding: "9px 16px",
                        fontSize: 15,
                        fontWeight: 600,
                        color: "#ffffff",
                      }}
                    >
                      {chip}
                    </div>
                  ))}
                </div>
              </div>

              {/* Right visual infographic card */}
              <div style={{ display: "flex", flex: 1, height: "100%" }}>
                {renderWidget(spec.widget, spec.accentColor)}
              </div>
            </div>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        fonts: [
          { name: "Be Vietnam Pro", data: fontRegular, weight: 400, style: "normal" },
          { name: "Be Vietnam Pro", data: fontSemiBold, weight: 600, style: "normal" },
          { name: "Be Vietnam Pro", data: fontBold, weight: 700, style: "normal" },
          { name: "Be Vietnam Pro", data: fontExtraBold, weight: 800, style: "normal" },
        ],
      }
    );

    const buf = Buffer.from(await img.arrayBuffer());
    const outPath = path.join(outDir, `${spec.slug}.png`);
    fs.writeFileSync(outPath, buf);
    console.log(`  [OK] ${spec.slug}.png (${(buf.length / 1024).toFixed(1)} KB)`);
  }

  console.log(`\n[covers] Generated ${targets.length}/${COVERS.length} covers into public/images/blog/`);
}

main().catch((err) => {
  console.error("[covers] Fatal error:", err);
  process.exit(1);
});
