/**
 * Pure 100% client-side 90-second IELTS Persona Quiz engine (0đ AI).
 * 6 questions: 2 Reading TFNG traps, 2 Band 5.5->8.0 upgrades, 2 real study habits.
 * Classifies learners into 1 of 5 humorous, actionable IELTS personas.
 */

export type PersonaId =
  | "skimmer"
  | "night_owl"
  | "word_by_word"
  | "paraphrase_lord"
  | "last_minute";

export type PersonaQuestionCategory = "tfng" | "upgrade" | "habit";

export interface PersonaOption {
  id: string;
  labelVi: string;
  labelEn: string;
  reactionVi: string;
  reactionEn: string;
  isTrapCorrect?: boolean;
  weights: Partial<Record<PersonaId, number>>;
}

export interface PersonaQuestion {
  id: string;
  category: PersonaQuestionCategory;
  badgeVi: string;
  badgeEn: string;
  contextVi?: string;
  contextEn?: string;
  promptVi: string;
  promptEn: string;
  options: PersonaOption[];
}

export interface PersonaStat {
  labelVi: string;
  labelEn: string;
  value: number; // 0-100
}

export interface IeltsPersonaProfile {
  id: PersonaId;
  badgeVi: string;
  badgeEn: string;
  titleVi: string;
  titleEn: string;
  taglineVi: string;
  taglineEn: string;
  blindSpotVi: string;
  blindSpotEn: string;
  ctaHref: string;
  ctaLabelVi: string;
  ctaLabelEn: string;
  mascotSrc: string;
  baseStats: [PersonaStat, PersonaStat, PersonaStat];
}

export interface PersonaClassificationResult {
  persona: IeltsPersonaProfile;
  scores: Record<PersonaId, number>;
  trapCorrectCount: number;
  upgradeCorrectCount: number;
  stats: Array<{ labelVi: string; labelEn: string; value: number }>;
}

export const IELTS_PERSONAS: Record<PersonaId, IeltsPersonaProfile> = {
  skimmer: {
    id: "skimmer",
    badgeVi: "Tốc độ ánh sáng · Reading",
    badgeEn: "Lightning Speed · Reading",
    titleVi: "Hệ Đọc Lướt Thần Chưởng",
    titleEn: "The Lightning Skimmer",
    taglineVi:
      "Mắt quét 300 từ/phút, thấy từ khóa quen là chốt đáp án liền tay — còn bẫy phủ định thì tính sau.",
    taglineEn:
      "Scans 300 words a minute and locks in matching keywords before the trap word even finishes loading.",
    blindSpotVi:
      "Hay sập bẫy từ giới hạn (only, rarely, exclusively) và dễ nhầm FALSE với NOT GIVEN khi đọc quá nhanh.",
    blindSpotEn:
      "Frequently caught by extreme qualifiers (only, rarely, exclusively) and mixes up FALSE with NOT GIVEN.",
    ctaHref: "/tests/reading",
    ctaLabelVi: "Gỡ bẫy Reading ngay trên Ôn IELTS",
    ctaLabelEn: "Tame Reading Traps Now",
    mascotSrc: "/images/mascot/football.webp?v=3",
    baseStats: [
      { labelVi: "Tốc độ quét đề", labelEn: "Skimming Speed", value: 94 },
      { labelVi: "Kháng bẫy NOT GIVEN", labelEn: "NOT GIVEN Radar", value: 52 },
      { labelVi: "Độ tự tin chốt đơn", labelEn: "Instant Confidence", value: 88 },
    ],
  },
  night_owl: {
    id: "night_owl",
    badgeVi: "1h sáng vẫn cày · VocabLoop",
    badgeEn: "1 AM Charger · VocabLoop",
    titleVi: "Hệ Cú Đêm Sạc Từ",
    titleEn: "The Midnight Vocab Charger",
    taglineVi:
      "Ban ngày mở tab lên nhìn cho yên tâm, 11h đêm mới bật chế độ chiến thần nạp từ vựng Band 8.0.",
    taglineEn:
      "Opens tabs all day for peace of mind, then activates full Band 8.0 vocabulary beast mode after 11 PM.",
    blindSpotVi:
      "Học dồn khuya dễ nhớ trước quên sau nếu không có lịch lặp lại FSRS và ví dụ đặt câu thực chiến.",
    blindSpotEn:
      "Late-night cramming fades fast without FSRS spaced repetition and active sentence recall.",
    ctaHref: "/flashcards",
    ctaLabelVi: "Vào Trạm Sạc Từ VocabLoop 3 phút",
    ctaLabelEn: "Open 3-Min VocabLoop Station",
    mascotSrc: "/images/mascot/sleep.webp?v=3",
    baseStats: [
      { labelVi: "Sức bền sau 23h", labelEn: "Post-11PM Stamina", value: 96 },
      { labelVi: "Độ tươi trí nhớ sáng hôm sau", labelEn: "Next-Day Recall", value: 58 },
      { labelVi: "Tích trữ từ vựng xịn", labelEn: "Vocab Hoarding", value: 91 },
    ],
  },
  word_by_word: {
    id: "word_by_word",
    badgeVi: "Tâm hồn Việt · Writing",
    badgeEn: "Literal Thinker · Writing",
    titleVi: "Hệ Dịch Word-by-Word",
    titleEn: "The Literal Translator",
    taglineVi:
      "Ý tưởng tiếng Việt sắc như dao, nhưng sang tiếng Anh lại hơi có mùi dịch thẳng từng chữ một.",
    taglineEn:
      "Razor-sharp ideas in Vietnamese that occasionally lose their natural academic sparkle during literal translation.",
    blindSpotVi:
      "Dùng các cụm sáo rỗng hoặc collocation chưa tự nhiên (như 'open my mind', 'big problem') khiến Lexical Resource kẹt Band 6.0.",
    blindSpotEn:
      "Relies on direct translations and generic phrases that hold Lexical Resource around Band 6.0.",
    ctaHref: "/writing",
    ctaLabelVi: "Luyện Writing & nhận nâng cấp từ Onie",
    ctaLabelEn: "Upgrade Essays with Onie",
    mascotSrc: "/images/mascot/milk-tea.webp?v=3",
    baseStats: [
      { labelVi: "Độ phong phú ý tưởng", labelEn: "Idea Depth", value: 89 },
      { labelVi: "Độ tự nhiên Collocation", labelEn: "Natural Collocations", value: 56 },
      { labelVi: "Tiềm năng bật +1.5 Band", labelEn: "Band Jump Potential", value: 95 },
    ],
  },
  paraphrase_lord: {
    id: "paraphrase_lord",
    badgeVi: "Đỉnh lưu IELTS · Speaking & Paraphrase",
    badgeEn: "IELTS Royalty · Paraphrase",
    titleVi: "Hệ Paraphrase Chúa Tể",
    titleEn: "The Paraphrase Overlord",
    taglineVi:
      "Gặp bẫy Reading cười nhẹ, nhìn câu Band 5.5 là tay tự động đổi sang cấu trúc Band 8.0 mượt như nhung.",
    taglineEn:
      "Smiles calmly at TFNG traps and instinctively transforms Band 5.5 sentences into crisp Band 8.0 prose.",
    blindSpotVi:
      "Đôi khi cố dùng từ quá hàn lâm trong Speaking khiến câu trả lời hơi cứng — cần luyện độ tự nhiên khi nói!",
    blindSpotEn:
      "Sometimes over-polishes vocabulary in Speaking — practicing spontaneous fluency unlocks Band 8.0+.",
    ctaHref: "/speaking",
    ctaLabelVi: "Thử sức Phòng thi Speaking cùng Onie",
    ctaLabelEn: "Challenge Speaking Room",
    mascotSrc: "/images/mascot/celebrate.webp?v=3",
    baseStats: [
      { labelVi: "Radar né bẫy IELTS", labelEn: "Trap Immunity", value: 95 },
      { labelVi: "Công lực Paraphrase", labelEn: "Paraphrase Mastery", value: 93 },
      { labelVi: "Tự nhiên khi nói ứng biến", labelEn: "Spontaneous Flow", value: 78 },
    ],
  },
  last_minute: {
    id: "last_minute",
    badgeVi: "Deadline là động lực · Daily Exam",
    badgeEn: "Deadline Powered · Daily Exam",
    titleVi: "Hệ Chống Chế Phút Chót",
    titleEn: "The Last-Minute Clutch",
    taglineVi:
      "Bình thường bình tĩnh lạ thường, nhưng cứ thấy đồng hồ đếm ngược là não chạy 200% công suất.",
    taglineEn:
      "Calm all month long, then unlocks 200% brainpower the second a countdown timer appears.",
    blindSpotVi:
      "Dễ mất điểm oan ở 10 phút cuối do phân bổ thời gian lệch nhịp — chỉ cần cày 1 đề ngắn mỗi ngày để giữ phong độ.",
    blindSpotEn:
      "Loses avoidable points in the final 10 minutes — one short timed drill a day stabilizes your Band.",
    ctaHref: "/daily-exam",
    ctaLabelVi: "Chốt ngay Đề thi IELTS Mỗi Ngày",
    ctaLabelEn: "Take Today's Daily Exam",
    mascotSrc: "/images/mascot/blush.webp?v=3",
    baseStats: [
      { labelVi: "Sức bật dưới áp lực", labelEn: "Clutch Energy", value: 97 },
      { labelVi: "Kỷ luật học đều mỗi ngày", labelEn: "Daily Consistency", value: 49 },
      { labelVi: "Kỹ năng xoay xở phòng thi", labelEn: "Exam Survival", value: 86 },
    ],
  },
};

export const PERSONA_QUESTIONS: PersonaQuestion[] = [
  {
    id: "q1-tfng-1",
    category: "tfng",
    badgeVi: "Câu 1/6 · Bẫy Reading TFNG",
    badgeEn: "Q1/6 · Reading TFNG Trap",
    contextVi:
      'Đoạn văn: "Although electric buses cost more upfront, several European cities adopted them after finding lower maintenance bills over five years."',
    contextEn:
      'Passage: "Although electric buses cost more upfront, several European cities adopted them after finding lower maintenance bills over five years."',
    promptVi:
      'Nhận định: "All major European cities now operate electric buses to save money." — Bạn chọn gì?',
    promptEn:
      'Statement: "All major European cities now operate electric buses to save money." — Your verdict?',
    options: [
      {
        id: "q1-a",
        labelVi: "TRUE — Đoạn văn có nhắc các thành phố châu Âu dùng xe buýt điện để tiết kiệm!",
        labelEn: "TRUE — The passage mentions European cities adopting electric buses to save money!",
        reactionVi: "Dính bẫy chữ ALL rồi! Đoạn gốc chỉ nói 'several' thôi nhé.",
        reactionEn: "Caught by 'All'! The passage only said 'several'.",
        isTrapCorrect: false,
        weights: { skimmer: 3, last_minute: 1 },
      },
      {
        id: "q1-b",
        labelVi: "FALSE — Đoạn gốc ghi 'several' (một vài), không phải 'All major' (tất cả).",
        labelEn: "FALSE — The passage says 'several', contradicting 'All major'.",
        reactionVi: "Chuẩn giám khảo! Mắt bạn soi từ giới hạn cực bén.",
        reactionEn: "Examiner-level catch! Sharp eye for qualifiers.",
        isTrapCorrect: true,
        weights: { paraphrase_lord: 3, night_owl: 1 },
      },
      {
        id: "q1-c",
        labelVi: "NOT GIVEN — Không rõ tổng ngân sách các thành phố chi ra là bao nhiêu.",
        labelEn: "NOT GIVEN — Exact city budgets aren't specified.",
        reactionVi: "Hơi suy diễn nhẹ — chữ 'several' đã mâu thuẫn trực tiếp với 'All' rồi!",
        reactionEn: "Close! 'Several' directly contradicts 'All'.",
        isTrapCorrect: false,
        weights: { word_by_word: 2, last_minute: 2 },
      },
    ],
  },
  {
    id: "q2-tfng-2",
    category: "tfng",
    badgeVi: "Câu 2/6 · Bẫy Reading TFNG",
    badgeEn: "Q2/6 · Reading TFNG Trap",
    contextVi:
      'Đoạn văn: "Dr. Lin observed that urban rooftops planted with native sedum retained up to 60% of summer rainfall during the 2024 trial."',
    contextEn:
      'Passage: "Dr. Lin observed that urban rooftops planted with native sedum retained up to 60% of summer rainfall during the 2024 trial."',
    promptVi:
      'Nhận định: "Native sedum outperformed imported grass species in Dr. Lin’s 2024 trial."',
    promptEn:
      'Statement: "Native sedum outperformed imported grass species in Dr. Lin’s 2024 trial."',
    options: [
      {
        id: "q2-a",
        labelVi: "TRUE — Giữ được tới 60% nước mưa thì chắc chắn hơn cỏ nhập khẩu rồi!",
        labelEn: "TRUE — Retaining 60% rainfall obviously beats imported grass!",
        reactionVi: "Ái chà, tự suy luận kiến thức ngoài bài là đặc sản sập bẫy TFNG!",
        reactionEn: "Careful! Never bring outside logic into TFNG.",
        isTrapCorrect: false,
        weights: { skimmer: 3, word_by_word: 1 },
      },
      {
        id: "q2-b",
        labelVi: "FALSE — Đoạn văn không hề khen loại cỏ nào thắng loại nào.",
        labelEn: "FALSE — The passage doesn't say it won.",
        reactionVi: "Nhầm nhẹ giữa FALSE và NOT GIVEN: không đề cập so sánh = NOT GIVEN!",
        reactionEn: "Classic mix-up: no comparison mentioned means NOT GIVEN.",
        isTrapCorrect: false,
        weights: { last_minute: 2, skimmer: 2 },
      },
      {
        id: "q2-c",
        labelVi: "NOT GIVEN — Bài không hề nhắc đến 'imported grass' để so sánh.",
        labelEn: "NOT GIVEN — Imported grass is never mentioned for comparison.",
        reactionVi: "Đỉnh luôn! Không có so sánh thì mạnh dạn chọn NOT GIVEN.",
        reactionEn: "Spot on! Unmentioned comparison = NOT GIVEN.",
        isTrapCorrect: true,
        weights: { paraphrase_lord: 3, night_owl: 1 },
      },
    ],
  },
  {
    id: "q3-upgrade-1",
    category: "upgrade",
    badgeVi: "Câu 3/6 · Nâng cấp Band 5.5 → 8.0",
    badgeEn: "Q3/6 · Band 5.5 → 8.0 Upgrade",
    promptVi:
      'Bạn muốn viết ý "Mạng xã hội có rất nhiều tác hại lớn với học sinh". Câu nào chạm chuẩn Band 8.0 tự nhiên nhất?',
    promptEn:
      'You want to say "Social media has many big bad effects on students." Which version hits natural Band 8.0?',
    options: [
      {
        id: "q3-a",
        labelVi:
          "Nowadays, social media brings a lot of big bad effects to the study of young students.",
        labelEn:
          "Nowadays, social media brings a lot of big bad effects to the study of young students.",
        reactionVi: "Mùi 'Nowadays + big bad effects' quen quá — hơi hướng dịch từng chữ rồi!",
        reactionEn: "Classic 'Nowadays + big bad effects' — very literal phrasing.",
        isTrapCorrect: false,
        weights: { word_by_word: 3, last_minute: 1 },
      },
      {
        id: "q3-b",
        labelVi:
          "Excessive social media use can steadily erode students' attention spans and academic performance.",
        labelEn:
          "Excessive social media use can steadily erode students' attention spans and academic performance.",
        reactionVi: "Collocation 'steadily erode attention spans' nghe mượt chuẩn Band 8.0!",
        reactionEn: "'Steadily erode attention spans' — effortless Band 8.0 collocation!",
        isTrapCorrect: true,
        weights: { paraphrase_lord: 3, night_owl: 1 },
      },
      {
        id: "q3-c",
        labelVi:
          "Ubiquitous digitalized networking platforms catastrophically obliterate juvenile scholastic endeavors.",
        labelEn:
          "Ubiquitous digitalized networking platforms catastrophically obliterate juvenile scholastic endeavors.",
        reactionVi: "Từ khủng quá giám khảo đọc muốn chóng mặt luôn — nhớ ưu tiên tự nhiên nhé!",
        reactionEn: "Thesaurus overload! Examiners prefer precision over archaic words.",
        isTrapCorrect: false,
        weights: { night_owl: 3, skimmer: 1 },
      },
    ],
  },
  {
    id: "q4-upgrade-2",
    category: "upgrade",
    badgeVi: "Câu 4/6 · Nâng cấp Speaking tự nhiên",
    badgeEn: "Q4/6 · Natural Speaking Upgrade",
    promptVi:
      'Giám khảo hỏi: "Why do you like your hometown?" — Cách trả lời nào tự nhiên và ăn điểm Lexical Resource nhất?',
    promptEn:
      'Examiner asks: "Why do you like your hometown?" — Which reply sounds most natural & Band 8.0?',
    options: [
      {
        id: "q4-a",
        labelVi:
          "Because the people here are very friendly and the food is very delicious and cheap.",
        labelEn:
          "Because the people here are very friendly and the food is very delicious and cheap.",
        reactionVi: "Combo 'very friendly + very delicious' an toàn nhưng khó bứt qua Band 6.0.",
        reactionEn: "Safe and friendly, though 'very + adjective' caps Lexical Resource.",
        isTrapCorrect: false,
        weights: { word_by_word: 3, last_minute: 1 },
      },
      {
        id: "q4-b",
        labelVi:
          "What I love most is its laid-back vibe — you can grab amazing street food on almost every corner.",
        labelEn:
          "What I love most is its laid-back vibe — you can grab amazing street food on almost every corner.",
        reactionVi: "Cấu trúc 'What I love most...' + 'laid-back vibe' tự nhiên đúng gu giám khảo!",
        reactionEn: "Cleft sentence + idiomatic 'laid-back vibe' = pure Band 8.0 energy!",
        isTrapCorrect: true,
        weights: { paraphrase_lord: 3, skimmer: 1 },
      },
      {
        id: "q4-c",
        labelVi:
          "Well, honestly, it's like... very nice, you know, I grew up there so I just like it a lot.",
        labelEn:
          "Well, honestly, it's like... very nice, you know, I grew up there so I just like it a lot.",
        reactionVi: "Đúng kiểu ứng biến phút chót trong phòng thi — thêm 1 chi tiết cụ thể là lên điểm liền!",
        reactionEn: "Pure exam-room improvisation — adding one vivid detail boosts fluency fast!",
        isTrapCorrect: false,
        weights: { last_minute: 3, word_by_word: 1 },
      },
    ],
  },
  {
    id: "q5-habit-1",
    category: "habit",
    badgeVi: "Câu 5/6 · Thói quen học thực tế",
    badgeEn: "Q5/6 · Real Study Habit",
    promptVi: "Khung giờ nào não bạn chạy IELTS 'vào việc' nhất trong ngày?",
    promptEn: "When does your IELTS brain actually switch into high gear?",
    options: [
      {
        id: "q5-a",
        labelVi: "23h–2h sáng: thế giới ngủ hết là lúc mình mở Vocab & cày đề cực sung.",
        labelEn: "11 PM – 2 AM: when everyone sleeps, my vocab grind truly begins.",
        reactionVi: "Tín hiệu vũ trụ của hội Cú Đêm Sạc Từ đã phát sóng!",
        reactionEn: "True Midnight Vocab Charger energy detected!",
        weights: { night_owl: 4 },
      },
      {
        id: "q5-b",
        labelVi: "Tranh thủ lướt nhanh 15 phút giữa giờ nghỉ — làm càng nhanh càng thích.",
        labelEn: "Quick 15-minute sprints between breaks — faster is better.",
        reactionVi: "Tốc độ là chân ái, chỉ cần nhớ check kỹ bẫy nhé!",
        reactionEn: "Speed is your superpower — just watch out for traps!",
        weights: { skimmer: 3, paraphrase_lord: 1 },
      },
      {
        id: "q5-c",
        labelVi: "Khi nào gần tới ngày thi hoặc sắp hết hạn mới bùng nổ năng suất.",
        labelEn: "Right before exam day or a tight deadline — pure adrenaline.",
        reactionVi: "Adrenaline đúng là liều espresso mạnh nhất hệ mặt trời!",
        reactionEn: "Adrenaline really is the strongest espresso on earth!",
        weights: { last_minute: 4 },
      },
    ],
  },
  {
    id: "q6-habit-2",
    category: "habit",
    badgeVi: "Câu 6/6 · Phản xạ gặp từ mới",
    badgeEn: "Q6/6 · New Vocab Reflex",
    promptVi: "Khi đọc Reading gặp từ lạ siêu dài như 'unprecedented', bạn thường làm gì?",
    promptEn: "When you hit an unfamiliar word like 'unprecedented' in Reading, what's your move?",
    options: [
      {
        id: "q6-a",
        labelVi: "Bỏ qua luôn hoặc đoán lướt trong 2 giây rồi nhảy sang câu tiếp theo.",
        labelEn: "Skip it or guess in 2 seconds and dash to the next question.",
        reactionVi: "Đúng chất Thần Chưởng đọc lướt!",
        reactionEn: "Pure Lightning Skimmer reflexes!",
        weights: { skimmer: 3, last_minute: 1 },
      },
      {
        id: "q6-b",
        labelVi: "Tra nghĩa tiếng Việt từng chữ rồi ghi kín 3 trang sổ (dù hơi ít mở lại).",
        labelEn: "Translate word-for-word into Vietnamese and fill pages of notes.",
        reactionVi: "Chăm ghi chép là điểm cộng lớn — chuyển sang VocabLoop để khỏi quên nhé!",
        reactionEn: "Dedicated note-taker! VocabLoop will keep those words alive.",
        weights: { word_by_word: 3, night_owl: 2 },
      },
      {
        id: "q6-c",
        labelVi: "Đoán nghĩa theo ngữ cảnh, tách gốc từ và lưu kèm câu gốc để tái dùng cho Writing.",
        labelEn: "Infer from context, break down roots, and save the sentence for Writing.",
        reactionVi: "Tư duy đúng chuẩn cao thủ Band 8.0!",
        reactionEn: "Certified Band 8.0 mindset!",
        weights: { paraphrase_lord: 3, night_owl: 1 },
      },
    ],
  },
];

const TIE_BREAK_ORDER: PersonaId[] = [
  "paraphrase_lord",
  "night_owl",
  "skimmer",
  "word_by_word",
  "last_minute",
];

/**
 * Classifies a learner's 6 quiz option selections into 1 of the 5 IELTS Personas
 * with deterministic tie-breaking and dynamically tuned fun stats.
 */
export function classifyIeltsPersona(
  answers: Record<string, string>
): PersonaClassificationResult {
  const scores: Record<PersonaId, number> = {
    skimmer: 0,
    night_owl: 0,
    word_by_word: 0,
    paraphrase_lord: 0,
    last_minute: 0,
  };

  let trapCorrectCount = 0;
  let upgradeCorrectCount = 0;

  for (const question of PERSONA_QUESTIONS) {
    const selectedOptionId = answers[question.id];
    const option = question.options.find((opt) => opt.id === selectedOptionId);
    if (!option) continue;

    if (question.category === "tfng" && option.isTrapCorrect) {
      trapCorrectCount += 1;
    }
    if (question.category === "upgrade" && option.isTrapCorrect) {
      upgradeCorrectCount += 1;
    }

    for (const [personaKey, weight] of Object.entries(option.weights)) {
      const id = personaKey as PersonaId;
      scores[id] += weight ?? 0;
    }
  }

  let bestId: PersonaId = "paraphrase_lord";
  let bestScore = -1;
  for (const id of TIE_BREAK_ORDER) {
    if (scores[id] > bestScore) {
      bestScore = scores[id];
      bestId = id;
    }
  }

  const persona = IELTS_PERSONAS[bestId];

  // Gently personalize the 3 fun stats based on actual TFNG & Upgrade accuracy
  const accuracyBonus = (trapCorrectCount + upgradeCorrectCount) * 2;
  const stats = persona.baseStats.map((st, idx) => ({
    labelVi: st.labelVi,
    labelEn: st.labelEn,
    value: Math.max(
      35,
      Math.min(99, idx === 1 ? st.value + accuracyBonus - 4 : st.value)
    ),
  }));

  return {
    persona,
    scores,
    trapCorrectCount,
    upgradeCorrectCount,
    stats,
  };
}

export function isValidPersonaId(raw: string | null | undefined): raw is PersonaId {
  if (!raw) return false;
  return Object.prototype.hasOwnProperty.call(IELTS_PERSONAS, raw);
}
