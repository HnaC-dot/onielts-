export type DailyWarmupCategory = "tfng_trap" | "writing_upgrade" | "paraphrase_trap";

export interface DailyWarmupOption {
  id: string;
  label: string;
}

export interface DailyWarmupQuestion {
  id: string;
  category: DailyWarmupCategory;
  badgeVi: string;
  badgeEn: string;
  context?: string;
  promptVi: string;
  promptEn: string;
  options: DailyWarmupOption[];
  correctOptionId: string;
  explanationVi: string;
  explanationEn: string;
}

export interface DailyWarmupSet {
  vnDate: string;
  puzzleNumber: number;
  questions: [DailyWarmupQuestion, DailyWarmupQuestion, DailyWarmupQuestion];
}

export interface DailyWarmupGradedItem {
  questionId: string;
  selectedOptionId: string;
  correctOptionId: string;
  isCorrect: boolean;
  explanationVi: string;
  explanationEn: string;
}

export interface DailyWarmupGradeResult {
  vnDate: string;
  puzzleNumber: number;
  score: number;
  total: number;
  shareGrid: string;
  shareTextVi: string;
  shareTextEn: string;
  items: DailyWarmupGradedItem[];
}

export type OnieMascotPose =
  | "sleep"
  | "reading"
  | "blush"
  | "celebrate"
  | "milk-tea"
  | "football";

export interface OnieMoodState {
  pose: OnieMascotPose;
  imageSrc: string;
  badgeVi: string;
  badgeEn: string;
  headlineVi: string;
  headlineEn: string;
  subtitleVi: string;
  subtitleEn: string;
}

export interface DailyQuestItem {
  id: "warmup" | "practice" | "breakthrough";
  titleVi: string;
  titleEn: string;
  xp: number;
  done: boolean;
  href: string;
}

export interface DailyQuestSummary {
  quests: DailyQuestItem[];
  earnedXp: number;
  totalXp: number;
  energyPercent: number;
  completedCount: number;
}

export interface ActivityHeatmapCell {
  date: string; // YYYY-MM-DD (Vietnam)
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface ActivityHeatmapData {
  vnToday: string;
  totalDays: number;
  activeDaysCount: number;
  longestStreakInWindow: number;
  activeToday: boolean;
  cells: ActivityHeatmapCell[];
}

// =============================================================================
// CURATED 3-CATEGORY DAILY 2-MINUTE IELTS BITE BANK
// =============================================================================
const TFNG_TRAPS: DailyWarmupQuestion[] = [
  {
    id: "tfng-1",
    category: "tfng_trap",
    badgeVi: "Bẫy Reading · T/F/NG",
    badgeEn: "Reading Trap · T/F/NG",
    context:
      "Passage: \"Most urban commuters surveyed in 2024 preferred electric buses over diesel ones, though ticket price remained their main concern.\"",
    promptVi: "Statement: \"All city passengers chose electric buses regardless of ticket cost.\"",
    promptEn: "Statement: \"All city passengers chose electric buses regardless of ticket cost.\"",
    options: [
      { id: "TRUE", label: "TRUE" },
      { id: "FALSE", label: "FALSE" },
      { id: "NOT GIVEN", label: "NOT GIVEN" },
    ],
    correctOptionId: "FALSE",
    explanationVi:
      "Bẫy từ tuyệt đối: bài đọc ghi \"Most\" (đa số) và vẫn lo lắng về giá vé, trái ngược hoàn toàn với \"All\" và \"regardless of ticket cost\" → FALSE.",
    explanationEn:
      "Extreme-word trap: the passage says \"Most\" (not All) and ticket price remained a concern → FALSE.",
  },
  {
    id: "tfng-2",
    category: "tfng_trap",
    badgeVi: "Bẫy Reading · T/F/NG",
    badgeEn: "Reading Trap · T/F/NG",
    context:
      "Passage: \"Dr. Chen first published her findings on Arctic moss in 2018 after five years of fieldwork in Greenland.\"",
    promptVi: "Statement: \"Dr. Chen's 2018 paper received more citations than earlier Arctic studies.\"",
    promptEn: "Statement: \"Dr. Chen's 2018 paper received more citations than earlier Arctic studies.\"",
    options: [
      { id: "TRUE", label: "TRUE" },
      { id: "FALSE", label: "FALSE" },
      { id: "NOT GIVEN", label: "NOT GIVEN" },
    ],
    correctOptionId: "NOT GIVEN",
    explanationVi:
      "Bẫy so sánh không có trong bài: bài chỉ nêu năm xuất bản (2018) và thời gian điền dã, hoàn toàn không nhắc số lượt trích dẫn → NOT GIVEN.",
    explanationEn:
      "Unmentioned comparison trap: publication year and fieldwork are stated, but citation counts are never mentioned → NOT GIVEN.",
  },
  {
    id: "tfng-3",
    category: "tfng_trap",
    badgeVi: "Bẫy Reading · T/F/NG",
    badgeEn: "Reading Trap · T/F/NG",
    context:
      "Passage: \"While vertical farms use up to 90% less water than open fields, high electricity bills currently limit them mainly to leafy greens.\"",
    promptVi: "Statement: \"Energy expenses restrict the range of crops grown profitably in vertical farms.\"",
    promptEn: "Statement: \"Energy expenses restrict the range of crops grown profitably in vertical farms.\"",
    options: [
      { id: "TRUE", label: "TRUE" },
      { id: "FALSE", label: "FALSE" },
      { id: "NOT GIVEN", label: "NOT GIVEN" },
    ],
    correctOptionId: "TRUE",
    explanationVi:
      "Paraphrase chuẩn IELTS: \"high electricity bills\" = \"Energy expenses\", \"limit them mainly to leafy greens\" = \"restrict the range of crops\" → TRUE.",
    explanationEn:
      "Clean paraphrase: \"high electricity bills\" maps to \"Energy expenses\" and \"limit them mainly to leafy greens\" maps to restricting crop range → TRUE.",
  },
  {
    id: "tfng-4",
    category: "tfng_trap",
    badgeVi: "Bẫy Reading · T/F/NG",
    badgeEn: "Reading Trap · T/F/NG",
    context:
      "Passage: \"By 1920, the harbor bridge had replaced three separate ferry routes that previously linked the two districts.\"",
    promptVi: "Statement: \"Ferry services between the two districts stopped operating before the bridge was built.\"",
    promptEn: "Statement: \"Ferry services between the two districts stopped operating before the bridge was built.\"",
    options: [
      { id: "TRUE", label: "TRUE" },
      { id: "FALSE", label: "FALSE" },
      { id: "NOT GIVEN", label: "NOT GIVEN" },
    ],
    correctOptionId: "FALSE",
    explanationVi:
      "Bẫy mốc thời gian: cây cầu *thay thế* các tuyến phà (tức phà chạy trước rồi cầu mới thay thế), không phải phà dừng trước khi xây cầu → FALSE.",
    explanationEn:
      "Chronology trap: the bridge replaced existing ferries, meaning ferries ran until the bridge replaced them → FALSE.",
  },
  {
    id: "tfng-5",
    category: "tfng_trap",
    badgeVi: "Bẫy Reading · T/F/NG",
    badgeEn: "Reading Trap · T/F/NG",
    context:
      "Passage: \"Sleep researchers found that napping for 20 minutes boosted alertness, whereas naps longer than an hour often caused grogginess.\"",
    promptVi: "Statement: \"The study participants were mostly shift workers from local hospitals.\"",
    promptEn: "Statement: \"The study participants were mostly shift workers from local hospitals.\"",
    options: [
      { id: "TRUE", label: "TRUE" },
      { id: "FALSE", label: "FALSE" },
      { id: "NOT GIVEN", label: "NOT GIVEN" },
    ],
    correctOptionId: "NOT GIVEN",
    explanationVi:
      "Bài đọc không đề cập nghề nghiệp hay đối tượng tham gia nghiên cứu → NOT GIVEN.",
    explanationEn:
      "Participant occupations are never mentioned in the passage → NOT GIVEN.",
  },
  {
    id: "tfng-6",
    category: "tfng_trap",
    badgeVi: "Bẫy Reading · T/F/NG",
    badgeEn: "Reading Trap · T/F/NG",
    context:
      "Passage: \"Unlike modern cement, ancient Roman concrete actually grows stronger when exposed to seawater due to mineral reactions.\"",
    promptVi: "Statement: \"Contact with ocean water improves the durability of ancient Roman concrete.\"",
    promptEn: "Statement: \"Contact with ocean water improves the durability of ancient Roman concrete.\"",
    options: [
      { id: "TRUE", label: "TRUE" },
      { id: "FALSE", label: "FALSE" },
      { id: "NOT GIVEN", label: "NOT GIVEN" },
    ],
    correctOptionId: "TRUE",
    explanationVi:
      "\"exposed to seawater\" = \"Contact with ocean water\", \"grows stronger\" = \"improves the durability\" → TRUE.",
    explanationEn:
      "\"exposed to seawater\" paraphrases \"Contact with ocean water\" and \"grows stronger\" matches \"improves the durability\" → TRUE.",
  },
  {
    id: "tfng-7",
    category: "tfng_trap",
    badgeVi: "Bẫy Reading · T/F/NG",
    badgeEn: "Reading Trap · T/F/NG",
    context:
      "Passage: \"Although the museum waives entry fees on Sundays, visitors must still book a timed slot online in advance.\"",
    promptVi: "Statement: \"Sunday visitors can enter the museum spontaneously without reserving online.\"",
    promptEn: "Statement: \"Sunday visitors can enter the museum spontaneously without reserving online.\"",
    options: [
      { id: "TRUE", label: "TRUE" },
      { id: "FALSE", label: "FALSE" },
      { id: "NOT GIVEN", label: "NOT GIVEN" },
    ],
    correctOptionId: "FALSE",
    explanationVi:
      "Bẫy \"miễn phí ≠ khỏi đặt vé\": Chủ nhật miễn phí vé nhưng *vẫn bắt buộc đặt khung giờ online trước* → FALSE.",
    explanationEn:
      "Free entry does not remove the booking requirement — visitors must still book a timed slot online → FALSE.",
  },
];

const WRITING_UPGRADES: DailyWarmupQuestion[] = [
  {
    id: "wu-1",
    category: "writing_upgrade",
    badgeVi: "Nâng Band Writing · 5.5 → 7.5",
    badgeEn: "Writing Upgrade · 5.5 → 7.5",
    context: "Câu gốc: \"Traffic jams cause a lot of bad things for city people.\"",
    promptVi: "Chọn cách nâng cấp tự nhiên chuẩn Academic Band 7.5+ nhất:",
    promptEn: "Choose the most natural Academic Band 7.5+ upgrade:",
    options: [
      { id: "A", label: "Traffic congestion has severe consequences for urban residents." },
      { id: "B", label: "Traffic jams make so many terrible happenings to town humans." },
      { id: "C", label: "Cars stuck on roads are super bad for everyone living there." },
    ],
    correctOptionId: "A",
    explanationVi:
      "\"Traffic congestion\" + \"severe consequences\" + \"urban residents\" là chuỗi collocation chuẩn Academic Writing, tránh văn nói \"a lot of / super bad\".",
    explanationEn:
      "\"Traffic congestion\", \"severe consequences\", and \"urban residents\" are natural academic collocations.",
  },
  {
    id: "wu-2",
    category: "writing_upgrade",
    badgeVi: "Nâng Band Writing · 5.5 → 7.5",
    badgeEn: "Writing Upgrade · 5.5 → 7.5",
    context: "Câu gốc: \"The government should give more money to public hospitals.\"",
    promptVi: "Chọn phương án nâng cấp chuẩn Lexical Resource Band 7.5+:",
    promptEn: "Choose the strongest Band 7.5+ Lexical Resource upgrade:",
    options: [
      { id: "A", label: "Authorities ought to allocate greater funding to public healthcare." },
      { id: "B", label: "The government must throw big cash into hospitals for free." },
      { id: "C", label: "Leaders should hand out huge moneys to sick houses." },
    ],
    correctOptionId: "A",
    explanationVi:
      "Cụm \"allocate funding to + danh từ\" (phân bổ ngân sách cho...) là collocation ăn điểm tuyệt đối trong Writing Task 2.",
    explanationEn:
      "\"allocate greater funding to public healthcare\" uses precise academic collocations.",
  },
  {
    id: "wu-3",
    category: "writing_upgrade",
    badgeVi: "Nâng Band Writing · Task 1",
    badgeEn: "Writing Upgrade · Task 1",
    context: "Câu gốc: \"Solar energy went up very fast from 2015 to 2025.\"",
    promptVi: "Chọn câu mô tả xu hướng Task 1 chuẩn Band 7.5+:",
    promptEn: "Choose the sharpest Band 7.5+ Task 1 trend sentence:",
    options: [
      { id: "A", label: "Solar energy usage rose sharply over the decade between 2015 and 2025." },
      { id: "B", label: "Solar power jumped crazy high in those ten years." },
      { id: "C", label: "Solar energy got much bigger very quickly in 2015-2025." },
    ],
    correctOptionId: "A",
    explanationVi:
      "\"rose sharply\" + \"over the decade\" vừa học thuật, vừa ngắn gọn, tránh các cụm văn nói như \"went up / got bigger\".",
    explanationEn:
      "\"rose sharply over the decade\" is concise, accurate, and formal for Academic Task 1.",
  },
  {
    id: "wu-4",
    category: "writing_upgrade",
    badgeVi: "Nâng Band Writing · 6.0 → 7.5",
    badgeEn: "Writing Upgrade · 6.0 → 7.5",
    context: "Câu gốc: \"Using smartphones too much makes students lose focus.\"",
    promptVi: "Chọn câu nâng cấp đúng ngữ pháp & collocation:",
    promptEn: "Choose the best Band 7.5+ academic sentence:",
    options: [
      { id: "A", label: "Excessive smartphone use significantly impairs students' concentration." },
      { id: "B", label: "Too many smartphone using breaks down student focusing." },
      { id: "C", label: "Over-watching phones destroys studying brains very easily." },
    ],
    correctOptionId: "A",
    explanationVi:
      "Danh từ hóa \"Excessive smartphone use\" đi cùng động từ \"impair concentration\" (làm suy giảm sự tập trung) rất chuẩn Band 7.5–8.0.",
    explanationEn:
      "Nominalization (\"Excessive smartphone use\") paired with \"impairs concentration\" elevates LR & GRA together.",
  },
  {
    id: "wu-5",
    category: "writing_upgrade",
    badgeVi: "Nâng Band Writing · 6.0 → 8.0",
    badgeEn: "Writing Upgrade · 6.0 → 8.0",
    context: "Câu gốc: \"Working from home has good points and bad points.\"",
    promptVi: "Chọn câu mở bài / luận điểm Band 7.5+ không bị sáo rỗng:",
    promptEn: "Choose a crisp Band 7.5+ thesis statement:",
    options: [
      { id: "A", label: "While remote work offers greater flexibility, it can erode team cohesion." },
      { id: "B", label: "Working at home has both pros and cons in this modern world." },
      { id: "C", label: "Every coin has two sides when talking about remote jobs." },
    ],
    correctOptionId: "A",
    explanationVi:
      "Tránh câu học thuộc lòng sáo rỗng (\"every coin has two sides\"); nêu trực diện 2 ý cụ thể bằng mệnh đề nhượng bộ \"While...\" ăn điểm cả TR lẫn GRA.",
    explanationEn:
      "Avoid memorized clichés; naming concrete benefits and drawbacks with a \"While...\" clause boosts TR and GRA.",
  },
  {
    id: "wu-6",
    category: "writing_upgrade",
    badgeVi: "Nâng Band Writing · 5.5 → 7.5",
    badgeEn: "Writing Upgrade · 5.5 → 7.5",
    context: "Câu gốc: \"We need to solve climate change right now.\"",
    promptVi: "Chọn cách diễn đạt khách quan, tránh đại từ nhân xưng \"We\":",
    promptEn: "Choose an objective Band 7.5+ academic phrasing:",
    options: [
      { id: "A", label: "Urgent collective action is required to mitigate climate change." },
      { id: "B", label: "We guys really must fix the weather problem today." },
      { id: "C", label: "Fixing climate change is a must-do thing for all of us." },
    ],
    correctOptionId: "A",
    explanationVi:
      "\"mitigate climate change\" (giảm thiểu tác động biến đổi khí hậu) + cấu trúc bị động khách quan giúp bài viết mang giọng học thuật chuẩn mực.",
    explanationEn:
      "\"mitigate climate change\" with objective passive framing matches high-band IELTS academic register.",
  },
  {
    id: "wu-7",
    category: "writing_upgrade",
    badgeVi: "Nâng Band Writing · 6.0 → 7.5",
    badgeEn: "Writing Upgrade · 6.0 → 7.5",
    context: "Câu gốc: \"Many young people want to live in big cities to find good jobs.\"",
    promptVi: "Chọn câu nâng cấp tự nhiên, không lạm dụng từ đao to búa lớn:",
    promptEn: "Choose a natural, accurate Band 7.5+ upgrade:",
    options: [
      { id: "A", label: "Many young adults migrate to major cities in pursuit of better career prospects." },
      { id: "B", label: "Youthful citizens swarm into metropolises to hunt nice salaries." },
      { id: "C", label: "Youngsters desire huge towns for getting great working positions." },
    ],
    correctOptionId: "A",
    explanationVi:
      "\"migrate to major cities\" + \"in pursuit of better career prospects\" tự nhiên, chuẩn xác và không bị lỗi dùng sai sắc thái từ.",
    explanationEn:
      "\"migrate to major cities in pursuit of better career prospects\" is idiomatic and academically precise.",
  },
];

const PARAPHRASE_TRAPS: DailyWarmupQuestion[] = [
  {
    id: "pt-1",
    category: "paraphrase_trap",
    badgeVi: "Bẫy Listening · Đổi ý giữa câu",
    badgeEn: "Listening Trap · Self-Correction",
    context:
      "Audio script: \"Let's book the seminar room for Tuesday at 2 PM — oh wait, Dr. Patel is away Tuesday, so let's move it to Thursday at the same time.\"",
    promptVi: "Ngày họp cuối cùng được chốt là thứ mấy?",
    promptEn: "Which day is the seminar room finally booked for?",
    options: [
      { id: "Tuesday", label: "Tuesday" },
      { id: "Wednesday", label: "Wednesday" },
      { id: "Thursday", label: "Thursday" },
    ],
    correctOptionId: "Thursday",
    explanationVi:
      "Bẫy kinh điển Listening Part 1: đáp án đầu tiên (Tuesday) thường là mồi nhử; luôn nghe kỹ tín hiệu đổi ý \"oh wait... so let's move it to\" → Thursday.",
    explanationEn:
      "Classic Part 1 distractor: the first day mentioned is revised after \"oh wait...\" → Thursday.",
  },
  {
    id: "pt-2",
    category: "paraphrase_trap",
    badgeVi: "Bẫy Ngữ pháp · Writing/Speaking",
    badgeEn: "Grammar Trap · Writing/Speaking",
    context: "Chọn câu đúng ngữ pháp hoàn toàn (không sai hòa hợp chủ ngữ):",
    promptVi: "Câu nào KHÔNG mắc lỗi chia động từ?",
    promptEn: "Which sentence has NO subject-verb agreement error?",
    options: [
      { id: "A", label: "The number of electric vehicles sold last year has risen dramatically." },
      { id: "B", label: "The number of electric vehicles sold last year have risen dramatically." },
      { id: "C", label: "A number of electric vehicle was sold dramatically last year." },
    ],
    correctOptionId: "A",
    explanationVi:
      "Quy tắc vàng IELTS: \"The number of + N số nhiều\" luôn đi với **động từ số ít (`has`)**; còn \"A number of + N số nhiều\" đi với động từ số nhiều (`have`).",
    explanationEn:
      "\"The number of + plural noun\" takes a singular verb (\"has\"), whereas \"A number of\" takes a plural verb.",
  },
  {
    id: "pt-3",
    category: "paraphrase_trap",
    badgeVi: "Bẫy Paraphrase · Reading",
    badgeEn: "Paraphrase Trap · Reading",
    context: "Trong bài đọc IELTS xuất hiện từ: \"ubiquitous\"",
    promptVi: "Từ nào đồng nghĩa sát nhất với \"ubiquitous\" trong ngữ cảnh học thuật?",
    promptEn: "Which phrase best matches \"ubiquitous\" in academic IELTS?",
    options: [
      { id: "A", label: "Found everywhere / very common" },
      { id: "B", label: "Extremely rare / disappearing" },
      { id: "C", label: "Unclear / hard to verify" },
    ],
    correctOptionId: "A",
    explanationVi:
      "\"ubiquitous\" (có mặt ở khắp nơi) rất hay xuất hiện trong các bài Reading về công nghệ/đô thị hóa (đồng nghĩa: pervasive, widespread, found everywhere).",
    explanationEn:
      "\"ubiquitous\" means present or found everywhere (synonyms: widespread, pervasive).",
  },
  {
    id: "pt-4",
    category: "paraphrase_trap",
    badgeVi: "Bẫy Listening · Phủ định ngầm",
    badgeEn: "Listening Trap · Implied Negation",
    context:
      "Audio script: \"The library tour used to include the rare-book vault, didn't it?\" — \"It did until last winter's renovation; now only staff are allowed inside.\"",
    promptVi: "Khách tham quan hiện nay có được vào phòng sách hiếm không?",
    promptEn: "Can tour visitors enter the rare-book vault now?",
    options: [
      { id: "Yes", label: "Có, nằm trong tour" },
      { id: "No", label: "Không, chỉ nhân viên được vào" },
      { id: "Weekend", label: "Chỉ mở cuối tuần" },
    ],
    correctOptionId: "No",
    explanationVi:
      "Bẫy thì quá khứ: \"used to include\" / \"until last winter\" báo hiệu quy định cũ đã bỏ → hiện tại chỉ nhân viên được vào.",
    explanationEn:
      "Past-tense cue (\"used to\" / \"until last winter\") signals the old policy ended; only staff may enter now.",
  },
  {
    id: "pt-5",
    category: "paraphrase_trap",
    badgeVi: "Bẫy Ngữ pháp · Although / Despite",
    badgeEn: "Grammar Trap · Although / Despite",
    context: "Lỗi người Việt mất điểm GRA nhiều nhất trong Writing:",
    promptVi: "Chọn câu nối 2 vế tương phản ĐÚNG ngữ pháp:",
    promptEn: "Choose the grammatically accurate contrast sentence:",
    options: [
      { id: "A", label: "Despite facing high initial costs, solar power saves money long term." },
      { id: "B", label: "Although facing high initial costs, but solar power saves money." },
      { id: "C", label: "Despite it has high initial costs, solar power saves money." },
    ],
    correctOptionId: "A",
    explanationVi:
      "Không bao giờ dùng \"Although ... but\" cùng lúc; sau \"Despite\" phải là danh từ / V-ing (không dùng mệnh đề S+V trực tiếp trừ khi có \"the fact that\").",
    explanationEn:
      "Never pair \"Although\" with \"but\", and follow \"Despite\" with a noun phrase or gerund (not a bare clause).",
  },
  {
    id: "pt-6",
    category: "paraphrase_trap",
    badgeVi: "Bẫy Paraphrase · Listening",
    badgeEn: "Paraphrase Trap · Listening",
    context: "Câu hỏi: \"The speaker advises students to ___ their lecture notes within 24 hours.\"",
    promptVi: "Trong audio: \"Make sure you go over what you jotted down before the next day.\" Điền 1 từ:",
    promptEn: "Audio says: \"Make sure you go over what you jotted down before the next day.\" Best 1-word match:",
    options: [
      { id: "review", label: "review" },
      { id: "delete", label: "delete" },
      { id: "publish", label: "publish" },
    ],
    correctOptionId: "review",
    explanationVi:
      "Cụm động từ \"go over\" = xem lại / ôn lại (`review`); \"jot down\" = ghi nhanh (`notes`); \"before the next day\" = `within 24 hours`.",
    explanationEn:
      "\"go over\" paraphrases \"review\", \"jotted down\" matches \"notes\", and \"before the next day\" matches \"within 24 hours\".",
  },
  {
    id: "pt-7",
    category: "paraphrase_trap",
    badgeVi: "Bẫy Từ vựng · IELTS Writing",
    badgeEn: "Vocab Trap · IELTS Writing",
    context: "Phân biệt 2 từ dễ nhầm nhất của thí sinh Việt Nam:",
    promptVi: "Chọn câu dùng ĐÚNG \"affect\" và \"effect\":",
    promptEn: "Choose the sentence using \"affect\" and \"effect\" accurately:",
    options: [
      { id: "A", label: "Air pollution adversely affects lung health and has a lasting effect on children." },
      { id: "B", label: "Air pollution adversely effects lung health and has a lasting affect on children." },
      { id: "C", label: "Air pollution has an affect on lung health and effects children badly." },
    ],
    correctOptionId: "A",
    explanationVi:
      "Mẹo nhớ nhanh: **A**ffect = **A**ction (động từ: tác động lên); **E**ffect = **E**nd result (danh từ: tác động/hệ quả).",
    explanationEn:
      "Quick rule: Affect = verb (Action), Effect = noun (End result).",
  },
];

function parseYmdUtcDayNumber(ymd: string): number {
  const [y, m, d] = ymd.slice(0, 10).split("-").map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return 1;
  const epoch = Date.UTC(2026, 0, 1);
  const current = Date.UTC(y, m - 1, d);
  return Math.max(1, Math.floor((current - epoch) / 86_400_000) + 1);
}

/**
 * Returns today's deterministic 3-question 2-minute IELTS warmup (1 TFNG trap +
 * 1 Writing upgrade + 1 Listening/Grammar/Paraphrase trap) keyed by Vietnam YYYY-MM-DD.
 */
export function getDailyWarmupForDate(vnDate: string): DailyWarmupSet {
  const puzzleNumber = parseYmdUtcDayNumber(vnDate);
  const idx0 = (puzzleNumber - 1) % TFNG_TRAPS.length;
  const idx1 = (puzzleNumber + 2) % WRITING_UPGRADES.length;
  const idx2 = (puzzleNumber + 4) % PARAPHRASE_TRAPS.length;

  return {
    vnDate: vnDate.slice(0, 10),
    puzzleNumber,
    questions: [TFNG_TRAPS[idx0], WRITING_UPGRADES[idx1], PARAPHRASE_TRAPS[idx2]],
  };
}

export function gradeDailyWarmup(
  vnDate: string,
  answers: Record<string, string>
): DailyWarmupGradeResult {
  const set = getDailyWarmupForDate(vnDate);
  const items: DailyWarmupGradedItem[] = set.questions.map((q) => {
    const selected = String(answers[q.id] ?? "").trim();
    const isCorrect = selected.toLowerCase() === q.correctOptionId.toLowerCase();
    return {
      questionId: q.id,
      selectedOptionId: selected,
      correctOptionId: q.correctOptionId,
      isCorrect,
      explanationVi: q.explanationVi,
      explanationEn: q.explanationEn,
    };
  });

  const score = items.filter((i) => i.isCorrect).length;
  const shareGrid = items.map((i) => (i.isCorrect ? "🟩" : "🟥")).join("");
  const shareTextVi = `🔥 Ôn IELTS Khởi động 2 phút #${set.puzzleNumber} (${set.vnDate})\n${shareGrid} ${score}/3 câu đúng\nThử phá kỷ lục trong 2 phút: https://onielts.vn`;
  const shareTextEn = `🔥 OnIELTS 2-Min Warmup #${set.puzzleNumber} (${set.vnDate})\n${shareGrid} ${score}/3 correct\nTry today's 2-min IELTS bite: https://onielts.vn`;

  return {
    vnDate: set.vnDate,
    puzzleNumber: set.puzzleNumber,
    score,
    total: set.questions.length,
    shareGrid,
    shareTextVi,
    shareTextEn,
    items,
  };
}

// =============================================================================
// ONIE LIVE COMPANION MOOD & 3 DAILY QUESTS
// =============================================================================
export function buildDailyQuests(input: {
  warmupDone: boolean;
  practiceDone: boolean;
  breakthroughDone: boolean;
}): DailyQuestSummary {
  const quests: DailyQuestItem[] = [
    {
      id: "warmup",
      titleVi: "Khởi động 2 phút hoặc ôn 5 Flashcard",
      titleEn: "2-Min Warmup or 5 Flashcards",
      xp: 20,
      done: input.warmupDone,
      href: "/#daily-warmup",
    },
    {
      id: "practice",
      titleVi: "Làm 1 bài Reading / Listening hoặc Sổ tay lỗi sai",
      titleEn: "Complete 1 Reading/Listening set or Mistakes drill",
      xp: 50,
      done: input.practiceDone,
      href: "/tests/reading",
    },
    {
      id: "breakthrough",
      titleVi: "Hoàn thành Đề mỗi ngày hoặc nộp Writing / Speaking",
      titleEn: "Finish Daily Exam or submit Writing / Speaking",
      xp: 80,
      done: input.breakthroughDone,
      href: "/daily-exam",
    },
  ];

  const totalXp = quests.reduce((sum, q) => sum + q.xp, 0);
  const earnedXp = quests.reduce((sum, q) => sum + (q.done ? q.xp : 0), 0);
  const energyPercent = Math.min(100, Math.round((earnedXp / totalXp) * 100));
  const completedCount = quests.filter((q) => q.done).length;

  return {
    quests,
    earnedXp,
    totalXp,
    energyPercent,
    completedCount,
  };
}

export function resolveOnieMood(input: {
  energyPercent: number;
  streakCount: number;
  isLateEvening?: boolean;
}): OnieMoodState {
  const energy = Math.max(0, Math.min(100, Math.round(input.energyPercent)));
  const streak = Math.max(0, Math.floor(input.streakCount));

  if (energy >= 100 && streak >= 7) {
    return {
      pose: "football",
      imageSrc: "/images/mascot/football.webp",
      badgeVi: `Chuỗi ${streak} ngày siêu năng lượng`,
      badgeEn: `${streak}-day unstoppable streak`,
      headlineVi: "Onie sung sức 100% — Đỉnh quá bạn ơi!",
      headlineEn: "Onie is at 100% power — Unstoppable!",
      subtitleVi: "Bạn đã hoàn thành trọn 3 nhiệm vụ hôm nay và giữ vững phong độ kỷ lục.",
      subtitleEn: "All 3 daily quests finished — your IELTS momentum is on fire.",
    };
  }

  if (energy >= 100 && streak >= 3) {
    return {
      pose: "milk-tea",
      imageSrc: "/images/mascot/milk-tea.webp",
      badgeVi: `Thưởng trà sữa · Streak ${streak} ngày`,
      badgeEn: `Milk-tea reward · ${streak}-day streak`,
      headlineVi: "Hoàn thành 100%! Onie mời bạn 1 ly trà sữa!",
      headlineEn: "100% Daily Goal! Milk-tea break with Onie!",
      subtitleVi: "Giữ đều nhịp này 7 ngày là tốc độ tăng Band sẽ thấy rõ rệt.",
      subtitleEn: "Keep this cadence up for 7 days to see real Band gains.",
    };
  }

  if (energy >= 100) {
    return {
      pose: "celebrate",
      imageSrc: "/images/mascot/celebrate.webp",
      badgeVi: "Hoàn thành mục tiêu ngày",
      badgeEn: "Daily goal complete",
      headlineVi: "Tuyệt vời! Onie đang ăn mừng cùng bạn!",
      headlineEn: "Awesome! Onie is celebrating with you!",
      subtitleVi: "Ô hôm nay trên Bản đồ Chăm chỉ đã sáng xanh rực rỡ rồi.",
      subtitleEn: "Today's tile on your Consistency Heatmap is glowing green.",
    };
  }

  if (energy > 0) {
    return {
      pose: "reading",
      imageSrc: "/images/mascot/reading.webp",
      badgeVi: `Năng lượng ${energy}% · Đang vào guồng`,
      badgeEn: `${energy}% energy · In the zone`,
      headlineVi: "Onie đang ngồi học cùng bạn nè!",
      headlineEn: "Onie is studying right beside you!",
      subtitleVi: "Hoàn thành thêm nhiệm vụ bên dưới để nạp đủ 100% năng lượng cho Onie.",
      subtitleEn: "Finish the remaining quest(s) below to power Onie up to 100%.",
    };
  }

  if (input.isLateEvening && streak > 0) {
    return {
      pose: "blush",
      imageSrc: "/images/mascot/blush.webp",
      badgeVi: `Sắp hết ngày · Bảo vệ chuỗi ${streak} ngày`,
      badgeEn: `Late evening · Protect ${streak}-day streak`,
      headlineVi: `Đừng để gãy chuỗi ${streak} ngày nhé!`,
      headlineEn: `Don't break your ${streak}-day streak!`,
      subtitleVi: "Làm nhanh Khởi động 2 phút (3 câu) là giữ an toàn chuỗi hôm nay ngay.",
      subtitleEn: "Complete the 2-Minute Warmup (3 questions) to save today's streak.",
    };
  }

  return {
    pose: "sleep",
    imageSrc: "/images/mascot/sleep.webp",
    badgeVi: "0% hôm nay · Đánh thức Onie",
    badgeEn: "0% today · Wake Onie up",
    headlineVi: "Onie đang ngủ gật — đánh thức Onie nhé!",
    headlineEn: "Onie is sleepy — wake Onie up!",
    subtitleVi: "Chỉ cần 2 phút khởi động (3 câu nhanh) là tô xanh ô hôm nay và nạp năng lượng.",
    subtitleEn: "Just 2 minutes (3 quick questions) lights up today's streak tile.",
  };
}

// =============================================================================
// 12-WEEK (84-DAY) GITHUB-STYLE ACTIVITY HEATMAP BUILDER
// =============================================================================
function toVietnamYmd(isoOrYmd: string): string | null {
  const raw = (isoOrYmd ?? "").trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) return null;
  const vn = new Date(ms + 7 * 60 * 60 * 1000);
  return vn.toISOString().slice(0, 10);
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.slice(0, 10).split("-").map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function countToLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count === 2) return 2;
  if (count <= 4) return 3;
  return 4;
}

/**
 * Builds an 84-day (12-week) Vietnam-timezone activity heatmap from real submission
 * timestamps (tests, daily exams, writing, speaking, and last_active_date).
 */
export function buildActivityHeatmap(
  timestamps: ReadonlyArray<string | null | undefined>,
  vnToday: string,
  weeks = 12
): ActivityHeatmapData {
  const totalDays = Math.max(7, Math.min(52, weeks) * 7);
  const countsByDate = new Map<string, number>();

  for (const ts of timestamps) {
    if (!ts) continue;
    const ymd = toVietnamYmd(ts);
    if (!ymd) continue;
    countsByDate.set(ymd, (countsByDate.get(ymd) ?? 0) + 1);
  }

  const cells: ActivityHeatmapCell[] = [];
  let activeDaysCount = 0;
  let currentRun = 0;
  let longestStreakInWindow = 0;

  for (let offset = -(totalDays - 1); offset <= 0; offset++) {
    const date = addDaysYmd(vnToday, offset);
    const count = countsByDate.get(date) ?? 0;
    if (count > 0) {
      activeDaysCount += 1;
      currentRun += 1;
      if (currentRun > longestStreakInWindow) {
        longestStreakInWindow = currentRun;
      }
    } else {
      currentRun = 0;
    }
    cells.push({
      date,
      count,
      level: countToLevel(count),
    });
  }

  return {
    vnToday: vnToday.slice(0, 10),
    totalDays,
    activeDaysCount,
    longestStreakInWindow,
    activeToday: (countsByDate.get(vnToday.slice(0, 10)) ?? 0) > 0,
    cells,
  };
}
