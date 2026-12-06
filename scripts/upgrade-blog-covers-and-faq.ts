#!/usr/bin/env tsx
/**
 * Upgrades all 16 published SEO pillar blog posts in Supabase `public.blog_posts` with:
 *  1. Unique 1200x630 cover image (`cover_image_url` + `seo_meta.ogImage` = `/images/blog/<slug>.png`)
 *  2. Bilingual Google "People Also Ask" FAQs (`seo_meta.faq` + `seo_meta.faqEn`)
 *     rendered visibly on `/blog/<slug>` and emitted as `FAQPage` JSON-LD.
 *
 * Pre-flight checks:
 *  - Every `/images/blog/<slug>.png` exists on disk under `public/`
 *  - Every merged `seo_meta` passes `seoMetaSchema`
 *  - Every updated post still scores 8/8 on `evaluateSeoChecklist()`
 *
 * Usage:
 *   npx tsx scripts/upgrade-blog-covers-and-faq.ts --dry-run
 *   npx tsx scripts/upgrade-blog-covers-and-faq.ts
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { evaluateSeoChecklist, seoMetaSchema } from "../src/lib/seo";
import type { SeoFaqItem, SeoMeta } from "../src/lib/types";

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

interface UpgradeSpec {
  faq: SeoFaqItem[];
  faqEn: SeoFaqItem[];
}

const UPGRADES: Record<string, UpgradeSpec> = {
  "tron-bo-cambridge-ielts-10-21-co-dap-an": {
    faq: [
      {
        question: "Nên luyện bộ sách Cambridge IELTS từ cuốn nào trước?",
        answer:
          "Nếu bạn đang ở mức Band 5.0–6.0, nên bắt đầu từ Cambridge 10–13 để quen dạng bài và từ vựng nền tảng, sau đó nâng lên Cambridge 14–17. Hãy giữ lại Cambridge 18–21 làm đề thi thử (Mock Test) trong 2–4 tuần cuối trước ngày thi thật.",
      },
      {
        question: "Cambridge IELTS 10–21 trên Ôn IELTS có miễn phí và có lời giải tiếng Việt không?",
        answer:
          "Có. Toàn bộ 48 đề Reading và 48 đề Listening từ Cambridge 10 đến 21 đều hỗ trợ làm trực tuyến chuẩn máy tính CBT, chấm điểm Band tự động kèm giải thích chi tiết song ngữ Việt–Anh và trích dẫn bằng chứng từng câu.",
      },
      {
        question: "Làm hết trọn bộ Cambridge IELTS có đạt được Band 7.0+ không?",
        answer:
          "Có thể đạt 7.0–8.0+ nếu bạn không chỉ làm lấy số lượng mà dành thời gian mổ xẻ câu sai, ghi chép cặp từ paraphrase và luyện bấm giờ nghiêm túc trên giao diện máy tính.",
      },
    ],
    faqEn: [
      {
        question: "Which Cambridge IELTS book should I start with?",
        answer:
          "Start with Cambridge 10–13 to build core question-type habits, move into Cambridge 14–17 for timed practice, and save Cambridge 18–21 as full mock exams in the final 2–4 weeks before test day.",
      },
      {
        question: "Do Cambridge IELTS 10–21 tests on Ôn IELTS include full explanations?",
        answer:
          "Yes. All Reading and Listening tests provide automatic Band conversion, bilingual Vietnamese–English explanations, and passage evidence highlights.",
      },
    ],
  },

  "de-thi-ielts-reading-forecast-2026-co-dap-an": {
    faq: [
      {
        question: "Đề thi IELTS Reading Forecast 2026 có sát đề thi thật không?",
        answer:
          "Bộ Forecast Q2 & Q3 2026 tổng hợp các bài đọc học thuật có cấu trúc dạng câu hỏi, độ dài và mật độ paraphrase sát đề thi máy tính BC/IDP năm 2026. Mục tiêu chính là rèn phản xạ xử lý chủ đề mới và căn chuẩn 60 phút, không nên học tủ thuộc đáp án.",
      },
      {
        question: "Nên làm bộ IELTS Reading Forecast 2026 vào thời điểm nào?",
        answer:
          "Thời điểm lý tưởng nhất là 2–4 tuần trước ngày thi thật, sau khi bạn đã nắm chắc chiến thuật các dạng bài qua sách Cambridge. Mỗi 2 ngày làm 1 full test 60 phút và dành 45 phút chữa sâu các câu sai.",
      },
      {
        question: "Mỗi đề Reading Forecast trên Ôn IELTS có đầy đủ 40 câu và giải thích không?",
        answer:
          "Có. Tất cả 16 đề Reading Forecast Q2 & Q3 2026 (tổng 640 câu hỏi) đều đầy đủ 3 Passages, giao diện chia đôi màn hình chuẩn máy tính và có lời giải song ngữ cho từng câu.",
      },
    ],
    faqEn: [
      {
        question: "When should I practice IELTS Reading Forecast 2026 tests?",
        answer:
          "Use the 16 Q2 and Q3 2026 Forecast Reading tests in your final 2–4 weeks before exam day to sharpen timing, stamina, and paraphrasing recognition.",
      },
      {
        question: "Do all 16 Forecast Reading tests include bilingual explanations?",
        answer:
          "Yes. Every question across all 16 tests includes Vietnamese and English explanations anchored to the exact evidence in the passage.",
      },
    ],
  },

  "cach-tinh-diem-band-ielts-chuan-2026": {
    faq: [
      {
        question: "Điểm trung bình IELTS 6.25 và 6.75 được làm tròn thành bao nhiêu?",
        answer:
          "Theo quy chuẩn chính thức của British Council và IDP, điểm trung bình cộng kết thúc bằng .25 sẽ được làm tròn lên .5 (6.25 thành 6.5), còn kết thúc bằng .75 sẽ được làm tròn lên số nguyên kế tiếp (6.75 thành 7.0). Nếu kết thúc bằng .125 hoặc .625 sẽ làm tròn xuống.",
      },
      {
        question: "IELTS Reading Academic cần đúng bao nhiêu câu để đạt Band 7.0 và 8.0?",
        answer:
          "Với IELTS Academic Reading, bạn cần đúng tối thiểu 30/40 câu để đạt Band 7.0, 33/40 câu cho Band 7.5, 35/40 câu cho Band 8.0 và 39/40 câu cho Band 9.0.",
      },
      {
        question: "Bảng quy đổi điểm IELTS Academic và General Training có khác nhau không?",
        answer:
          "Listening dùng chung một bảng quy đổi cho cả hai hình thức. Riêng Reading thì IELTS General Training có ngưỡng câu đúng cao hơn Academic khoảng 4–5 câu ở các mốc 6.0–7.5 (ví dụ Band 7.0 General cần 34–35/40 câu, trong khi Academic cần 30–32/40 câu).",
      },
      {
        question: "Chính sách One Skill Retake có làm thay đổi cách tính điểm Overall không?",
        answer:
          "Không thay đổi công thức. Điểm Overall mới vẫn là trung bình cộng 4 kỹ năng (thay điểm kỹ năng thi lại bằng kết quả mới) và áp dụng đúng quy tắc làm tròn 0.25 / 0.75 như bảng điểm gốc.",
      },
    ],
    faqEn: [
      {
        question: "How does IELTS round overall averages like 6.25 or 6.75?",
        answer:
          "Averages ending in .25 round up to the next half band (6.25 becomes 6.5) and averages ending in .75 round up to the next whole band (6.75 becomes 7.0).",
      },
      {
        question: "How many correct answers do I need for Band 7.0 in Academic Reading?",
        answer:
          "You typically need 30 to 32 correct answers out of 40 for Band 7.0, and 35 to 36 for Band 8.0 in IELTS Academic Reading.",
      },
    ],
  },

  "cac-dang-bai-ielts-reading-va-chien-thuat-band-8": {
    faq: [
      {
        question: "Nên phân bổ thời gian 60 phút cho 3 Passage IELTS Reading như thế nào?",
        answer:
          "Công thức an toàn nhất là 15 phút cho Passage 1 (dễ nhất, cần ăn chắc 11–13 câu), 20 phút cho Passage 2 và 25 phút cho Passage 3. Không nên cố giữ đều 20–20–20 vì Passage 3 có mật độ câu suy luận cao hơn hẳn.",
      },
      {
        question: "Trong một Passage có nhiều dạng câu hỏi, nên làm dạng nào trước?",
        answer:
          "Hãy làm các dạng đi theo thứ tự bài đọc và dễ định vị trước như Gap Fill (Note/Summary Completion), True/False/Not Given, Short Answer; sau đó mới quay lại xử lý Matching Headings hoặc Matching Information khi bạn đã nắm bố cục toàn bài.",
      },
      {
        question: "Tại sao skimming nhanh nhưng vẫn bị thiếu giờ ở Passage 3?",
        answer:
          "Thường do bạn đọc đi đọc lại cùng một đoạn văn quá nhiều lần hoặc cố dịch từng từ chuyên ngành. Thay vào đó, hãy đọc kỹ câu hỏi, xác định từ khóa khó thay thế (tên riêng, năm, thuật ngữ) rồi đọc sâu đúng 2–3 câu chứa thông tin.",
      },
    ],
    faqEn: [
      {
        question: "How should I split 60 minutes across IELTS Reading Passages 1, 2, and 3?",
        answer:
          "Aim for 15 minutes on Passage 1, 20 minutes on Passage 2, and 25 minutes on Passage 3 so you have enough time for harder inference questions at the end.",
      },
      {
        question: "Which IELTS Reading question types should I answer first?",
        answer:
          "Tackle ordered, detail-based questions (Gap Fill, True/False/Not Given) first so you understand the passage before handling Matching Headings or Matching Information.",
      },
    ],
  },

  "luyen-nghe-ielts-listening-chep-chinh-ta-hieu-qua": {
    faq: [
      {
        question: "Mỗi ngày nên luyện chép chính tả IELTS Listening bao nhiêu phút?",
        answer:
          "Chỉ cần 20–30 phút tập trung cao độ mỗi ngày với một đoạn audio dài 1.5–3 phút là đủ. Chép kỹ một đoạn ngắn, sửa hết lỗi nối âm và âm cuối hiệu quả hơn nhiều so với việc nghe thụ động 2 tiếng liên tục.",
      },
      {
        question: "Người mới Band 4.5–5.0 nên bắt đầu chép chính tả từ nguồn nào?",
        answer:
          "Nên bắt đầu từ Part 1 và Part 2 của bộ Cambridge 10–14 hoặc các bài ngắn tốc độ vừa phải trong Phòng Luyện nghe Dictation trên Ôn IELTS, sau đó mới tăng dần lên Part 3 và Part 4 học thuật.",
      },
      {
        question: "Bao lâu sau khi luyện chép chính tả thì điểm IELTS Listening bắt đầu tăng?",
        answer:
          "Nếu duy trì đều đặn 5–6 buổi/tuần, hầu hết người học cảm nhận rõ tốc độ bắt âm và khả năng nhận diện nối âm cải thiện sau 3–4 tuần, tương đương mức tăng 0.5–1.5 Band khi làm full test.",
      },
    ],
    faqEn: [
      {
        question: "How many minutes a day should I practice IELTS Listening dictation?",
        answer:
          "20 to 30 focused minutes daily on a 2-minute clip is ideal—analyzing missed endings, plurals, and connected speech beats hours of passive listening.",
      },
      {
        question: "Which IELTS Listening sections are best for dictation?",
        answer:
          "Beginners should start with Parts 1 and 2 to build spelling and number accuracy, while Band 6.0+ learners gain the most from Parts 3 and 4.",
      },
    ],
  },

  "cach-viet-ielts-writing-task-1-va-task-2-band-7-plus": {
    faq: [
      {
        question: "Nên viết Writing Task 1 trước hay Task 2 trước trong phòng thi?",
        answer:
          "Task 2 chiếm 2/3 tổng điểm Writing (gấp đôi trọng số Task 1). Nếu bạn hay viết chậm và sợ thiếu giờ kết bài ở Task 2, hãy dành 40 phút viết Task 2 trước rồi mới quay lại hoàn thành Task 1 trong 20 phút còn lại.",
      },
      {
        question: "Viết IELTS Writing Task 1 có cần đoạn kết bài (Conclusion) không?",
        answer:
          "Không cần. Với Task 1 Academic, đoạn quan trọng nhất là Overview (2–3 câu tóm tắt xu hướng nổi bật nhất, không đưa số liệu chi tiết) đặt ngay sau câu mở bài Paraphrase.",
      },
      {
        question: "Bài viết IELTS Writing dài quá mức tối thiểu có bị trừ điểm không?",
        answer:
          "IELTS không đặt giới hạn số từ tối đa, nhưng viết quá dài dễ gây loãng ý và phát sinh lỗi ngữ pháp. Độ dài tối ưu là 165–190 từ cho Task 1 và 270–310 từ cho Task 2.",
      },
    ],
    faqEn: [
      {
        question: "Should I write IELTS Writing Task 2 before Task 1?",
        answer:
          "Because Task 2 carries two-thirds of your Writing score, many candidates complete Task 2 first in 40 minutes and use the remaining 20 minutes for Task 1.",
      },
      {
        question: "Does IELTS Academic Writing Task 1 need a conclusion?",
        answer:
          "No. A clear Overview paragraph summarizing the main trends without specific numbers replaces a traditional conclusion.",
      },
    ],
  },

  "lo-trinh-tu-hoc-ielts-speaking-part-1-2-3-tai-nha": {
    faq: [
      {
        question: "Tự học IELTS Speaking tại nhà không có người sửa thì luyện thế nào?",
        answer:
          "Bạn có thể ghi âm câu trả lời trực tiếp trên Phòng thi IELTS Speaking của Ôn IELTS để AI chấm 4 tiêu chí (Fluency, Lexical Resource, Grammar, Pronunciation), chỉ rõ lỗi phát âm/từ vựng và tự nghe lại bản ghi âm để sửa lần 2.",
      },
      {
        question: "Speaking Part 2 nói chưa đủ 2 phút có bị trừ điểm nặng không?",
        answer:
          "Giám khảo yêu cầu bạn nói liên tục khoảng 1 phút 45 giây đến 2 phút. Nếu dừng quá sớm (dưới 1 phút 15 giây), bạn sẽ mất cơ hội thể hiện vốn từ và độ trôi chảy (Fluency & Coherence).",
      },
      {
        question: "Học thuộc bài mẫu Speaking có giúp đạt Band 7.0+ không?",
        answer:
          "Không. Giám khảo được đào tạo để nhận ra câu trả lời học thuộc qua ngữ điệu cứng và sự chênh lệch rõ rệt giữa Part 1–2 với Part 3. Hãy học ý tưởng theo gạch đầu dòng và cụm từ diễn đạt tự nhiên thay vì thuộc nguyên văn.",
      },
    ],
    faqEn: [
      {
        question: "How can I practice IELTS Speaking alone at home?",
        answer:
          "Record timed Part 1–3 responses in the Ôn IELTS Speaking Room for instant 4-criteria AI feedback, then review your recording and re-answer each weak question.",
      },
      {
        question: "What happens if I finish Speaking Part 2 before 2 minutes?",
        answer:
          "Aim for at least 1 minute 45 seconds. Stopping too early limits how much vocabulary and fluency you can demonstrate to the examiner.",
      },
    ],
  },

  "lo-trinh-tu-hoc-ielts-tu-0-den-7-0-cho-nguoi-moi": {
    faq: [
      {
        question: "Mất gốc tiếng Anh tự học IELTS từ 0 lên 7.0 mất bao lâu?",
        answer:
          "Với cường độ học nghiêm túc 2–3 giờ mỗi ngày (5–6 ngày/tuần), người mất gốc thường cần khoảng 9 đến 12 tháng: 3 tháng xây nền tảng lên 4.5, 3 tháng nắm vững dạng bài lên 5.5–6.0 và 3–6 tháng luyện đề chuyên sâu để chạm mốc 7.0.",
      },
      {
        question: "Người mới bắt đầu nên học ngữ pháp trước hay làm đề IELTS luôn?",
        answer:
          "Bắt buộc xây nền tảng phát âm IPA, 1.500 từ vựng cốt lõi và các chủ điểm ngữ pháp căn bản (thì, mệnh đề quan hệ, câu bị động, câu điều kiện) trước khi bước vào luyện đề để tránh nản và hình thành lỗi sai cố hữu.",
      },
      {
        question: "Nên tự học IELTS miễn phí bằng công cụ nào để giữ tiến độ đều mỗi ngày?",
        answer:
          "Bạn có thể kết hợp Luyện phát âm IPA, Chép chính tả Listening, Flashcards từ vựng và kho 772 đề thi Cambridge & Forecast trên Ôn IELTS để theo dõi sự tiến bộ Band điểm theo từng tuần.",
      },
    ],
    faqEn: [
      {
        question: "How long does it take to go from 0 to IELTS Band 7.0 by self-study?",
        answer:
          "With 2–3 focused hours daily, complete beginners typically need 9 to 12 months across four structured milestones (0→4.5→5.5→6.5→7.0).",
      },
      {
        question: "Should beginners take full IELTS mock tests right away?",
        answer:
          "Build core pronunciation, grammar, and foundational vocabulary first; introduce full timed Cambridge tests once you reach around Band 5.0.",
      },
    ],
  },

  "de-thi-ielts-listening-forecast-2026-co-dap-an": {
    faq: [
      {
        question: "Bộ IELTS Listening Forecast 2026 trên Ôn IELTS gồm bao nhiêu đề?",
        answer:
          "Bộ đề gồm trọn vẹn 16 bài thi hoàn chỉnh (640 câu hỏi), chia đều thành 8 đề Quý 2 (tháng 5–8) và 8 đề Quý 3 (tháng 9–12), đầy đủ audio chuẩn, transcript và tự động chấm điểm Band.",
      },
      {
        question: "Thi IELTS Listening trên máy tính có bao nhiêu phút kiểm tra đáp án?",
        answer:
          "Khác với thi giấy có 10 phút chuyển đáp án, thi IELTS Listening trên máy tính chỉ có đúng 2 phút cuối bài để rà soát lỗi chính tả, số ít/số nhiều và giới hạn từ vì bạn gõ trực tiếp đáp án trong lúc nghe.",
      },
      {
        question: "Làm thế nào để không bị mất điểm ở dạng Map Labelling và Multiple Choice Part 3?",
        answer:
          "Với bản đồ, luôn xác định vị trí xuất phát và hướng Đông–Tây–Nam–Bắc trước khi audio chạy. Với Part 3, gạch chân từ khóa phân biệt giữa 3 đáp án và chú ý tín hiệu người nói đổi ý hoặc bác bỏ đề xuất ban đầu.",
      },
    ],
    faqEn: [
      {
        question: "How many IELTS Listening Forecast 2026 tests are available?",
        answer:
          "There are 16 complete tests (8 Q2 and 8 Q3 tests, totaling 640 questions) with native audio, transcripts, and instant Band scoring.",
      },
      {
        question: "How much review time do I get on computer-delivered IELTS Listening?",
        answer:
          "You get 2 minutes at the end to review spelling, plurals, and word limits because you type answers directly while listening.",
      },
    ],
  },

  "de-thi-ielts-writing-forecast-2026-va-bai-mau": {
    faq: [
      {
        question: "Bộ IELTS Writing Forecast 2026 có chấm chữa bài viết tự động không?",
        answer:
          "Có. Khi bạn nộp bài trên Phòng luyện IELTS Writing của Ôn IELTS, hệ thống AI sẽ chấm chi tiết cả 4 tiêu chí (Task Achievement/Response, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy) kèm gợi ý nâng cấp câu.",
      },
      {
        question: "Những chủ đề IELTS Writing Task 2 nào ra nhiều nhất năm 2026?",
        answer:
          "5 nhóm chủ đề nổi bật nhất gồm: Trí tuệ nhân tạo & thị trường lao động, Đô thị hóa & giao thông công cộng, Biến đổi khí hậu & thuế môi trường, Giáo dục đại học vs. học nghề, và Sức khỏe cộng đồng.",
      },
      {
        question: "Nên luyện bao nhiêu đề Writing Forecast trước khi đi thi?",
        answer:
          "Chất lượng quan trọng hơn số lượng: bạn nên viết hoàn chỉnh và sửa viết lại lần 2 khoảng 8–10 đề phủ đủ 5 dạng Task 2 (Opinion, Discussion, Advantages/Disadvantages, Cause–Solution, Two-part) cùng các dạng Task 1 biểu đồ, bản đồ và quy trình.",
      },
    ],
    faqEn: [
      {
        question: "Can I get automated Band feedback on Writing Forecast 2026 prompts?",
        answer:
          "Yes. Submitting any of the 18 Writing Forecast tests provides 4-criteria AI examiner scoring and sentence-level upgrade suggestions.",
      },
      {
        question: "What are the most frequent Writing Task 2 themes in 2026?",
        answer:
          "AI and employment, urbanization, environmental policy, education vs. vocational training, and public health appear most frequently.",
      },
    ],
  },

  "de-thi-ielts-speaking-forecast-2026-part-1-2-3": {
    faq: [
      {
        question: "Bộ đề IELTS Speaking Forecast thay đổi theo chu kỳ nào trong năm?",
        answer:
          "Ngân hàng đề IELTS Speaking thay đổi 3 lần mỗi năm vào tháng 1 (Quý 1: Tháng 1–4), tháng 5 (Quý 2: Tháng 5–8) và tháng 9 (Quý 3: Tháng 9–12), mỗi đợt giữ lại khoảng 50% đề cũ và cập nhật 50% đề mới.",
      },
      {
        question: "Chiến thuật gộp đề Speaking Part 2 (Topic Grouping) áp dụng thế nào?",
        answer:
          "Thay vì chuẩn bị 50 bài nói rời rạc, bạn chỉ cần xây 4 câu chuyện thật chi tiết (1 nhân vật, 1 địa điểm/chuyến đi, 1 dự án/thành tựu, 1 món đồ công nghệ/sách) rồi linh hoạt điều chỉnh góc nhìn để trả lời hàng chục Cue Card khác nhau.",
      },
      {
        question: "Thi Speaking bị giám khảo ngắt lời ở Part 2 hoặc Part 3 có phải là dấu hiệu điểm thấp không?",
        answer:
          "Hoàn toàn không. Giám khảo bắt buộc tuân thủ chặt thời gian thi (2 phút cho Part 2 và tổng 11–14 phút cả bài), nên việc ngắt lời thường cho thấy bạn đang nói rất trôi chảy và đủ ý.",
      },
    ],
    faqEn: [
      {
        question: "How often do IELTS Speaking topics change each year?",
        answer:
          "IELTS Speaking prompts rotate three times per year—in January, May, and September—keeping roughly half of the previous bank while introducing new cues.",
      },
      {
        question: "Is it bad if the IELTS examiner interrupts me?",
        answer:
          "No. Examiners follow strict timing limits, so an interruption usually simply means you spoke fluently and reached the allotted time.",
      },
    ],
  },

  "giai-chi-tiet-cambridge-ielts-21-full-4-ky-nang": {
    faq: [
      {
        question: "Cambridge IELTS 21 có khó hơn Cambridge 19 và 20 không?",
        answer:
          "Độ khó tổng thể của Cambridge 21 tương đương đề thi thật 2025–2026, trong đó Passage 3 Reading và Part 3–4 Listening có cách diễn đạt paraphrase tự nhiên, ít từ khóa lộ liễu hơn so với các cuốn đời cũ như Cam 10–14.",
      },
      {
        question: "Cambridge IELTS 21 gồm bao nhiêu đề thi?",
        answer:
          "Cuốn Cambridge IELTS 21 Academic gồm 4 bài thi trọn vẹn (Test 1 đến Test 4) cho đủ cả 4 kỹ năng Reading, Listening, Writing và Speaking — tổng cộng 16 bài luyện trực tuyến trên Ôn IELTS.",
      },
      {
        question: "Có nên làm Cambridge IELTS 21 ngay khi mới bắt đầu ôn thi không?",
        answer:
          "Không nên. Hãy để dành Cambridge 21 cho 2 tuần cuối cùng trước ngày thi để làm bài thi thử đánh giá chính xác nhất phong độ Band điểm thực tế của bạn.",
      },
    ],
    faqEn: [
      {
        question: "Is Cambridge IELTS 21 harder than Cambridge 19 and 20?",
        answer:
          "Cambridge 21 closely mirrors current exam difficulty, with slightly subtler paraphrasing in Reading Passage 3 and faster information density in Listening Parts 3–4.",
      },
      {
        question: "How many tests are included in Cambridge IELTS 21?",
        answer:
          "It includes 4 full Academic tests across Reading, Listening, Writing, and Speaking (16 individual practice tests online).",
      },
    ],
  },

  "bo-de-ielts-recent-actual-test-va-vol-1-9-co-dap-an": {
    faq: [
      {
        question: "Làm xong sách Cambridge IELTS thì nên chuyển sang bộ đề nào trước?",
        answer:
          "Thứ tự tối ưu nhất là Official Cambridge Guide to IELTS (cùng đơn vị ra đề với Cambridge), tiếp theo là bộ IELTS Recent Actual Test và IELTS Vol 1–9. Nếu mục tiêu Band 7.5–8.5+, hãy luyện thêm IELTS Trainer 1–2 và Practice Test Plus.",
      },
      {
        question: "Bộ IELTS Practice Test Plus có khó hơn đề thi thật không?",
        answer:
          "Có. IELTS Practice Test Plus 1–3 nổi tiếng có độ khó nhỉnh hơn đề thi thật khoảng 0.5–1.0 Band, đặc biệt ở Reading Passage 2–3, nên rất phù hợp để ép trình cho thí sinh mục tiêu Band 7.5+.",
      },
      {
        question: "Điểm bộ IELTS Vol 1–9 và Recent Actual Test có phản ánh đúng Band thi thật không?",
        answer:
          "Các bộ này được tổng hợp từ nhiều kỳ thi thực tế nên rất sát cấu trúc đề máy tính; tuy nhiên bạn vẫn nên kết hợp kiểm chứng lại phong độ bằng Cambridge 19–21 ở giai đoạn nước rút.",
      },
    ],
    faqEn: [
      {
        question: "What should I practice after finishing all Cambridge IELTS books?",
        answer:
          "Start with the Official Cambridge Guide to IELTS, move into IELTS Recent Actual Tests and IELTS Vol 1–9, and challenge yourself with IELTS Trainer and Practice Test Plus for Band 7.5+.",
      },
      {
        question: "Is IELTS Practice Test Plus harder than the real exam?",
        answer:
          "Yes, it is typically 0.5 to 1.0 Band more demanding than an average test day, making it great endurance training for high-band candidates.",
      },
    ],
  },

  "kinh-nghiem-thi-ielts-tren-may-tinh-2026": {
    faq: [
      {
        question: "Thi IELTS trên máy tính tại BC và IDP có được cấp giấy nháp và bút không?",
        answer:
          "Có. Giám thị sẽ phát tờ giấy thông tin đăng nhập (được dùng làm giấy nháp) kèm bút chì/bút bi để bạn ghi chú trong lúc nghe Listening hoặc lập dàn ý Writing & Speaking Part 2.",
      },
      {
        question: "Thi IELTS trên máy tính bao lâu thì có kết quả?",
        answer:
          "Thông thường thí sinh nhận kết quả trực tuyến sau 1 đến 5 ngày kể từ ngày hoàn thành bài thi (nhiều đợt trả điểm chỉ sau 24–48 giờ), nhanh hơn rất nhiều so với hình thức thi giấy trước đây.",
      },
      {
        question: "Điều kiện để đăng ký thi lại 1 kỹ năng (IELTS One Skill Retake) là gì?",
        answer:
          "Bạn phải hoàn thành đầy đủ cả 4 kỹ năng trong kỳ thi IELTS trên máy tính tại trung tâm được hỗ trợ và đăng ký thi lại đúng 1 kỹ năng trong vòng 60 ngày kể từ ngày thi gốc.",
      },
      {
        question: "Trong bài Reading và Writing trên máy tính có dùng được Ctrl+C / Ctrl+V không?",
        answer:
          "Có. Ở bài Writing bạn có thể bôi đen, cắt/dán (Ctrl+C, Ctrl+V, Ctrl+X) và xem bộ đếm từ tự động. Ở bài Reading bạn còn có thể chuột phải để Highlight và ghi Note trực tiếp trên đoạn văn.",
      },
    ],
    faqEn: [
      {
        question: "How fast do Computer-Delivered IELTS results arrive in 2026?",
        answer:
          "Results are typically released online within 1 to 5 days—often within 24–48 hours—and candidates are eligible for One Skill Retake within 60 days.",
      },
      {
        question: "Can I use Highlight and Copy/Paste on Computer-Delivered IELTS?",
        answer:
          "Yes. Reading includes right-click Highlight and Notes, while Writing provides live Word Count plus Cut, Copy, and Paste shortcuts.",
      },
    ],
  },

  "cach-phan-biet-true-false-not-given-ielts-reading": {
    faq: [
      {
        question: "Cách phân biệt nhanh nhất giữa FALSE và NOT GIVEN trong IELTS Reading là gì?",
        answer:
          "Hãy áp dụng phép thử phủ định: tự viết câu ngược nghĩa hoàn toàn với đề bài. Nếu bài đọc chứng minh câu ngược nghĩa đó là đúng thì đáp án là FALSE. Nếu bài đọc không chứng minh được cả câu gốc lẫn câu ngược nghĩa thì đáp án là NOT GIVEN.",
      },
      {
        question: "True/False/Not Given và Yes/No/Not Given khác nhau ở điểm nào?",
        answer:
          "True/False/Not Given kiểm tra thông tin sự thật (facts) được nêu trong bài, còn Yes/No/Not Given kiểm tra quan điểm, nhận định (views/claims) của tác giả. Lưu ý cực quan trọng: không được viết nhầm TRUE thay cho YES hoặc ngược lại.",
      },
      {
        question: "Các câu hỏi True/False/Not Given có đi theo đúng thứ tự bài đọc không?",
        answer:
          "Có. 100% câu hỏi trong một nhóm True/False/Not Given hoặc Yes/No/Not Given luôn xuất hiện lần lượt từ trên xuống dưới trong đoạn văn. Nếu bạn tìm thấy câu 1 ở đoạn A và câu 3 ở đoạn C thì câu 2 chắc chắn nằm giữa hai vị trí đó.",
      },
    ],
    faqEn: [
      {
        question: "What is the fastest way to tell FALSE from NOT GIVEN?",
        answer:
          "Write the direct opposite of the statement. If the passage proves that opposite, select FALSE; if the passage proves neither the original nor the opposite, select NOT GIVEN.",
      },
      {
        question: "Do True/False/Not Given questions follow passage order?",
        answer:
          "Yes. They always appear sequentially in the text, which helps you pinpoint missing answers between two already-located statements.",
      },
    ],
  },

  "cach-hoc-tu-vung-ielts-va-paraphrase-nho-lau": {
    faq: [
      {
        question: "Cần học khoảng bao nhiêu từ vựng để đạt IELTS Band 7.0?",
        answer:
          "Bạn cần nhận diện thụ động khoảng 5.000–6.000 từ học thuật cho Reading/Listening, nhưng chỉ cần sử dụng thành thạo khoảng 400–600 cụm collocation đa năng theo chủ đề là đã đủ đạt 7.0–7.5 ở Writing và Speaking.",
      },
      {
        question: "Tại sao học nhiều từ vựng C1/C2 nhưng điểm Writing vẫn kẹt ở 6.0?",
        answer:
          "Vì tiêu chí Lexical Resource chấm độ tự nhiên và chính xác của cụm từ (collocation) theo đúng ngữ cảnh, không chấm số lượng từ hiếm. Nhồi nhét từ khó sai ngữ cảnh thậm chí còn làm giảm điểm tự nhiên và điểm mạch lạc.",
      },
      {
        question: "Phương pháp Spaced Repetition (1–3–7–21 ngày) giúp nhớ từ vựng thế nào?",
        answer:
          "Thay vì chép 1 từ 20 lần trong một buổi rồi bỏ quên, Spaced Repetition nhắc bạn ôn lại đúng lúc não sắp quên (sau 1, 3, 7 và 21 ngày) kết hợp đặt câu ví dụ thật, giúp tỷ lệ ghi nhớ dài hạn đạt trên 85%.",
      },
    ],
    faqEn: [
      {
        question: "How much vocabulary do I need for IELTS Band 7.0?",
        answer:
          "Aim for roughly 5,000–6,000 passive words for Reading and Listening, alongside 400–600 accurately mastered academic collocations for active use in Writing and Speaking.",
      },
      {
        question: "Why doesn't cramming C2 words guarantee Band 7.0+ in Writing?",
        answer:
          "Examiners score Lexical Resource on precision, natural collocations, and topic relevance—awkwardly forcing rare words often lowers coherence and accuracy.",
      },
    ],
  },
};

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

  const slugs = Object.keys(UPGRADES);
  const errors: string[] = [];

  // 1. Verify all 16 local cover PNGs exist under public/images/blog/
  for (const slug of slugs) {
    const filePath = path.resolve(process.cwd(), "public/images/blog", `${slug}.png`);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).size < 10_000) {
      errors.push(`Missing or tiny cover PNG: public/images/blog/${slug}.png`);
    }
  }

  // 2. Load current 16 rows from Supabase
  const { data: rows, error: fetchErr } = await admin
    .from("blog_posts")
    .select("id, slug, title_vi, excerpt_vi, content_vi, cover_image_url, seo_meta")
    .in("slug", slugs);
  if (fetchErr) throw fetchErr;

  const rowMap = new Map((rows || []).map((r) => [String(r.slug), r]));
  for (const slug of slugs) {
    if (!rowMap.has(slug)) {
      errors.push(`Blog post not found in DB: ${slug}`);
    }
  }

  const updates: Array<{
    id: string;
    slug: string;
    cover_image_url: string;
    seo_meta: SeoMeta;
    faqCount: number;
    seoScore: string;
  }> = [];

  for (const slug of slugs) {
    const row = rowMap.get(slug);
    if (!row) continue;

    const coverPath = `/images/blog/${slug}.png`;
    const existingSeo =
      row.seo_meta && typeof row.seo_meta === "object"
        ? (row.seo_meta as SeoMeta)
        : {};
    const upgrade = UPGRADES[slug];

    const mergedSeo: SeoMeta = {
      ...existingSeo,
      ogImage: coverPath,
      faq: upgrade.faq,
      faqEn: upgrade.faqEn,
    };

    const parsed = seoMetaSchema.safeParse(mergedSeo);
    if (!parsed.success) {
      errors.push(`${slug}: seoMetaSchema failed — ${parsed.error.message}`);
      continue;
    }

    const seoEval = evaluateSeoChecklist({
      title: String(row.title_vi || ""),
      slug,
      excerpt: String(row.excerpt_vi || ""),
      contentHtml: String(row.content_vi || ""),
      coverImageUrl: coverPath,
      seoMeta: mergedSeo,
    });
    if (seoEval.score < seoEval.maxScore) {
      const failed = seoEval.checks.filter((c) => !c.passed).map((c) => c.id);
      errors.push(`${slug}: SEO checklist dropped to ${seoEval.score}/${seoEval.maxScore} (${failed.join(", ")})`);
      continue;
    }

    updates.push({
      id: String(row.id),
      slug,
      cover_image_url: coverPath,
      seo_meta: mergedSeo,
      faqCount: upgrade.faq.length,
      seoScore: `${seoEval.score}/${seoEval.maxScore}`,
    });
  }

  if (errors.length > 0) {
    console.error("[upgrade-blog] VALIDATION FAILED:");
    errors.forEach((e) => console.error("  -", e));
    process.exit(1);
  }

  for (const u of updates) {
    console.log(`  [READY] ${u.slug} | cover=${u.cover_image_url} | FAQ=${u.faqCount} | SEO=${u.seoScore}`);
  }

  if (dryRun) {
    const totalFaqs = updates.reduce((acc, u) => acc + u.faqCount, 0);
    console.log(`[upgrade-blog] --dry-run PASSED 100% (${updates.length} posts, ${totalFaqs} VI FAQs, all 8/8 SEO).`);
    return;
  }

  const nowIso = new Date().toISOString();
  for (const u of updates) {
    const { error: upErr } = await admin
      .from("blog_posts")
      .update({
        cover_image_url: u.cover_image_url,
        seo_meta: u.seo_meta,
        updated_at: nowIso,
      })
      .eq("id", u.id);
    if (upErr) throw upErr;
  }

  const totalFaqs = updates.reduce((acc, u) => acc + u.faqCount, 0);
  console.log(`\n[upgrade-blog] DONE! Updated ${updates.length}/16 blog posts with unique 1200x630 covers + ${totalFaqs} VI FAQs (+ EN FAQs).`);
}

main().catch((err) => {
  console.error("[upgrade-blog] Fatal error:", err);
  process.exit(1);
});
