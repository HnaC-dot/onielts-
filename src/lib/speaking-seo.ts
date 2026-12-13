import type { SpeakingTest } from "./speaking.types";
import type { SeoFaqItem, SeoMeta } from "./types";

export function buildSpeakingFaqs(test: SpeakingTest, seo: SeoMeta | undefined, isEn: boolean): SeoFaqItem[] {
  const overrides = isEn ? seo?.faqEn : seo?.faq;
  if (overrides?.length) return overrides;

  const [part1, part2, part3] = test.parts.map((part) => part.questions.length);
  const total = part1 + part2 + part3;
  const topics = isEn ? seo?.speaking?.topicsEn : seo?.speaking?.topicsVi;

  if (isEn) {
    return [
      {
        question: "How many questions are there, and what topics does this test cover?",
        answer: topics
          ? `There are ${total} questions across three parts. Part 1 has ${part1} questions on ${topics[0]}. The Part 2 cue card is about ${topics[1]}. Part 3 has ${part3} questions on ${topics[2]}.`
          : `There are ${total} questions across three parts: ${part1} in Part 1, ${part2} in Part 2 and ${part3} in Part 3. The preview shows the topics and a sample prompt for each part.`,
      },
      {
        question: "Can I practise one part at a time?",
        answer: topics
          ? `Yes. Sign in and select the part you want to practise. For the Part 2 cue card about ${topics[1]}, choose a concrete example and make brief notes. In Part 3, support your views on ${topics[2]} with reasons or examples.`
          : "Yes. Sign in and select Part 1, 2 or 3 to practise individually. You can also run through all three parts.",
      },
      {
        question: "What feedback will I get after submitting my recording?",
        answer: "Onie provides an indicative Band score and feedback on fluency and coherence, vocabulary, grammar and pronunciation. The number of submissions you can have graded depends on your account allowance.",
      },
    ];
  }

  return [
    {
      question: "Đề gồm bao nhiêu câu và có những chủ đề gì?",
      answer: topics
        ? `Đề có ${total} câu trong 3 phần. Part 1 có ${part1} câu về ${topics[0]}. Chủ đề Cue Card Part 2 là ${topics[1]}. Part 3 có ${part3} câu về ${topics[2]}.`
        : `Đề có ${total} câu trong 3 phần. Part 1 có ${part1} câu, Part 2 có ${part2} câu và Part 3 có ${part3} câu. Bạn có thể xem chủ đề và câu hỏi mẫu của từng phần ngay trên trang đề.`,
    },
    {
      question: "Có thể luyện riêng từng phần không?",
      answer: topics
        ? `Có. Sau khi đăng nhập, hãy chọn phần muốn luyện. Với Cue Card về ${topics[1]}, thử chọn một ví dụ cụ thể và ghi nhanh các ý chính. Khi luyện Part 3, giải thích quan điểm của bạn về ${topics[2]} bằng lý do hoặc ví dụ.`
        : "Có. Sau khi đăng nhập, bạn có thể chọn Part 1, 2 hoặc 3 để luyện riêng, hoặc làm cả ba phần.",
    },
    {
      question: "Sau khi nộp bản ghi âm, mình nhận được gì?",
      answer: "Hệ thống đưa ra Band tham khảo và góp ý về độ trôi chảy và mạch lạc, từ vựng, ngữ pháp và phát âm. Số lượt chấm với Onie phụ thuộc vào hạn mức của tài khoản.",
    },
  ];
}
