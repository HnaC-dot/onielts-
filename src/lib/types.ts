import type { SpeakingExam } from "./speaking-exam-schema";
import type { WritingExam } from "./writing-exam-schema";
export type UserRole = "learner" | "editor" | "admin";
export type AppLocale = "vi" | "en";
export type IeltsSkill = "reading" | "listening" | "writing" | "speaking";
export type BandConversionSkill = "listening" | "reading_academic" | "reading_general";
export type ContentPublishStatus = "draft" | "published" | "scheduled";

export interface SeoFaqItem {
  question: string;
  answer: string;
}

export interface SpeakingSeoContent {
  topicsVi: [string, string, string];
  topicsEn: [string, string, string];
  metaDescriptionEn: string;
}

export interface SeoMeta {
  metaTitle?: string;
  metaDescription?: string;
  primaryKeyword?: string;
  secondaryKeywords?: string[];
  canonicalUrl?: string;
  robotsIndex?: boolean;
  robotsFollow?: boolean;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogImageAlt?: string;
  coverImageAlt?: string;
  /** Optional fallback mirror for per-post title size override ("", "lg", "xl"). */
  titleSize?: "" | "lg" | "xl";
  /** Optional structured FAQ items rendered visibly and emitted as FAQPage JSON-LD. */
  faq?: SeoFaqItem[];
  /** Optional English FAQ items for EN locale views. */
  faqEn?: SeoFaqItem[];
  speaking?: SpeakingSeoContent;
}

export interface MediaUsageRef {
  entityType: string;
  entityId: string;
  label: string;
  href: string;
}

export interface MediaAsset {
  id: string;
  bucket: string;
  storage_path: string;
  public_url: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  alt_text: string;
  folder: string;
  uploaded_by: string | null;
  created_at: string;
  usages?: MediaUsageRef[];
}

export interface AdminAuditLog {
  id: string;
  actor_id: string | null;
  actor_email: string;
  actor_role: UserRole | string;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  entity_label: string;
  summary: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  avatar_url?: string | null;
  role: UserRole;
  is_locked?: boolean;
  target_band: number;
  current_band?: number | null;
  target_exam_date?: string | null;
  daily_study_minutes?: number | null;
  study_plan_onboarded_at?: string | null;
  locale: AppLocale;
  premium_expires_at?: string | null;
  referral_code: string;
  referred_by?: string | null;
  email_verified: boolean;
  streak_count: number;
  last_active_date?: string | null;
  hide_from_leaderboard?: boolean;
  created_at: string;
}

export interface SessionUser extends UserProfile {
  isPremium: boolean;
  authMode: "supabase" | "demo";
}

export type AuthResolutionStatus =
  | "authenticated"
  | "unauthenticated"
  | "profile_error";

export interface BandConversionRow {
  id: string;
  skill: BandConversionSkill;
  min_raw: number;
  max_raw: number;
  band_score: number;
}

export interface PricingPlan {
  id: string;
  slug: string;
  name_vi: string;
  name_en: string;
  duration_months: number;
  price_vnd: number;
  original_price_vnd: number;
  is_popular: boolean;
  features_vi: string[];
  features_en: string[];
  is_active: boolean;
  sort_order: number;
}

export interface PromoBanner {
  id: string;
  key: string;
  title_vi: string;
  title_en: string;
  badge_vi: string;
  badge_en: string;
  ends_at: string;
  cta_vi: string;
  cta_en: string;
  is_active: boolean;
}

export interface PromoCode {
  id: string;
  code: string;
  discount_percent: number;
  max_discount_vnd?: number | null;
  max_uses?: number | null;
  current_uses: number;
  expires_at?: string | null;
  is_active: boolean;
}

export interface OrderRecord {
  id: string;
  user_id: string;
  plan_id: string;
  plan_slug: string;
  duration_months: number;
  order_code: number;
  provider: "payos" | "vnpay" | "momo" | "stripe" | "mock";
  amount_vnd: number;
  discount_vnd: number;
  promo_code?: string | null;
  status: "pending" | "paid" | "cancelled" | "expired" | "refunded";
  checkout_intent_id?: string | null;
  checkout_url?: string | null;
  qr_code?: string | null;
  webhook_event_id?: string | null;
  paid_at?: string | null;
  created_at: string;
}

export interface AiUsageLog {
  id: string;
  user_id: string;
  actor_key?: string | null;
  quota_bucket?: string | null;
  feature: string;
  skill?: string | null;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  estimated_cost_usd: number;
  cached: boolean;
  latency_ms: number;
  status?: "reserved" | "completed" | "released";
  created_at: string;
}

export type QuestionType =
  | "mcq"
  | "mcq_multi"
  | "tfng"
  | "ynng"
  | "matching_headings"
  | "matching_info"
  | "matching_features"
  | "matching_sentence_endings"
  | "sentence_completion"
  | "summary_completion"
  | "table_completion"
  | "note_completion"
  | "flowchart_completion"
  | "map_labelling"
  | "short_answer";

export interface QuestionGroupOption {
  id: string;
  text: string;
}

export interface QuestionWordLimit {
  maxWords?: number;
  maxNumbers?: number;
  allowNumber?: boolean;
  numberMode?: "word_or_number" | "word_only" | "number_only";
}

export interface QuestionPassageRange {
  /** 0-based inclusive start paragraph index in `section.passage` (split by blank lines). */
  startParagraph?: number;
  /** 0-based inclusive end paragraph index in `section.passage`. */
  endParagraph?: number;
  /** Optional labelled paragraphs such as ["A", "B", "C"]. */
  paragraphLabels?: string[];
}

export interface QuestionGroupTable {
  title?: string;
  headers: string[];
  rows: string[][];
}

export interface QuestionGroupFlowchart {
  title?: string;
  steps: string[];
}

export interface QuestionGroupNotesSection {
  heading?: string;
  bullets: string[];
}

export interface QuestionGroupNotes {
  title?: string;
  sections: QuestionGroupNotesSection[];
}

export interface QuestionGroupSharedContent {
  kind: "summary" | "notes" | "table" | "flowchart" | "list" | "plain";
  /** Shared paragraph/summary/list text with `{{n}}` blank placeholders. */
  text?: string;
  /** Structured table whose cells may contain bullet lines and `{{n}}` placeholders. */
  table?: QuestionGroupTable;
  /** Sequential flow-chart steps linked by downward arrows, with `{{n}}` placeholders. */
  flowchart?: QuestionGroupFlowchart;
  /** Structured note headings and bullet points with `{{n}}` placeholders. */
  notes?: QuestionGroupNotes;
  /** Optional heading for the list of features/people/opinions/headings. */
  listTitle?: string;
}

export interface QuestionGroupDiagramHotspot {
  questionNumber: number;
  questionId?: string;
  xPercent: number;
  yPercent: number;
  markerLabel?: string;
}

export interface QuestionGroupDiagram {
  imageUrl?: string;
  svgType?: "campus_map" | "water_cycle" | "museum_floor";
  label?: string;
  alt?: string;
  caption?: string;
  hotspots?: QuestionGroupDiagramHotspot[];
}

export interface QuestionGroup {
  id: string;
  /** Inclusive question number range covered by this group (e.g. 1–7). */
  questionRange: { start: number; end: number };
  type: QuestionType;
  title?: string;
  /** Shared IELTS directive (e.g. "Choose ONE WORD ONLY from the passage for each answer."). */
  instruction?: string;
  /** Shared prompt stem for multi-choice groups occupying multiple question numbers (e.g. "Choose TWO letters"). */
  sharedPrompt?: string;
  sharedContent?: QuestionGroupSharedContent;
  diagram?: QuestionGroupDiagram;
  /** Shared answer bank (A–F, i–vii, list of people/opinions, sentence endings, word bank). */
  answerBank?: QuestionGroupOption[];
  /** Whether letters/options in `answerBank` may be reused across multiple questions. */
  allowReuse?: boolean;
  wordLimit?: QuestionWordLimit;
  /** Maximum selections allowed for multi-select MCQ groups (e.g. 2 for "Choose TWO letters"). */
  maxSelections?: number;
  /** Relevant passage paragraphs for focused Group Practice mode. */
  passageRange?: QuestionPassageRange;
  /** Whether numeric answers match written words (e.g. "10" <-> "ten") during server grading. */
  allowNumberWordEquivalence?: boolean;
  /** Ordered question IDs in `section.questions` belonging to this group. */
  questionIds: string[];
  /** Runtime marker set when auto-grouped on read from legacy flat `questions[]`. */
  isAutoGenerated?: boolean;
}

export interface ListeningCue {
  id: string;
  speaker: string;
  text: string;
  startTime: number;
  endTime: number;
}
export type ListeningEvidence = Omit<ListeningCue, "id" | "speaker"> & { transcriptId: string };
export interface ListeningDistractor {
  value: string;
  explanation_vi: string;
  explanation_en: string;
}
export interface ListeningDictationTarget {
  questionNumber?: number;
  transcriptId: string;
  phrase: string;
  playback?: { startTime: number; endTime: number };
}
export interface ListeningMetadata {
  version: 1;
  sourceId: string;
  source: string;
  bookNumber?: number;
  testNumber?: number;
}

export interface TestQuestion {
  listeningType?: string;
  evidence?: ListeningEvidence[];
  distractors?: ListeningDistractor[];
  dictation?: ListeningDictationTarget[];
  id: string;
  number: number;
  type: QuestionType;
  prompt: string;
  options?: string[];
  correctAnswers: string[];
  explanation_vi: string;
  explanation_en: string;
  sectionRef?: string;
  /** Optional explicit link to parent `QuestionGroup.id`. */
  groupId?: string;
}

export interface TestSection {
  transcript?: ListeningCue[];
  fallbackAudioUrls?: string[];
  audioDuration?: number;
  /** Player start offset in seconds, derived from the first transcript cue. */
  audioContentStart?: number;
  /** Part-relative playback offsets keyed by question-group ID. */
  audioGroupStarts?: Record<string, number>;
  id: string;
  title: string;
  instruction?: string;
  passage?: string;
  audioUrl?: string;
  audioScript?: string;
  diagramLabel?: string;
  diagramSvgType?: "campus_map" | "water_cycle" | "museum_floor";
  diagramImageUrl?: string;
  headingBank?: { id: string; text: string }[];
  /** Optional author-defined question groups (legacy tests without `groups` are auto-grouped at read time). */
  groups?: QuestionGroup[];
  questions: TestQuestion[];
}

export interface IeltsTest {
  listening?: ListeningMetadata;
  listeningImport?: unknown;
  id: string;
  slug: string;
  skill: IeltsSkill;
  module: "academic" | "general";
  title_vi: string;
  title_en: string;
  description_vi: string;
  description_en: string;
  duration_minutes: number;
  difficulty: "band_5_6" | "band_6_7" | "band_7_plus";
  questionCount: number;
  is_published: boolean;
  is_daily_eligible?: boolean;
  is_premium?: boolean;
  seo_meta?: SeoMeta;
  sections: TestSection[];
  writingSource?: WritingExam["source"];
  writingExam?: WritingExam;
  writingPrompt?: {
    taskType: "academic_t1" | "general_t1" | "task_2";
    prompt: string;
    minWords: number;
    chartSummary?: string;
  };
  speakingSource?: SpeakingExam["source"];
  speakingExam?: SpeakingExam;
  speakingPrompts?: {
    part1: string[];
    part2: { topic: string; bullets: string[] };
    part3: string[];
  };
  created_at: string;
  updated_at?: string;
}

export interface TestAttempt {
  submission_id?: string;
  submission_result?: import("./test-grader").GradedTestResult;
  id: string;
  user_id: string;
  test_id: string;
  test_slug: string;
  test_title: string;
  skill: IeltsSkill;
  answers: Record<string, string>;
  raw_score: number;
  max_score: number;
  band_score: number | null;
  breakdown_by_type: Record<string, { correct: number; total: number }>;
  duration_seconds: number;
  section_durations?: Record<string, number>;
  completed_at: string;
}

export interface UserMistakeMasteryRecord {
  id: string;
  user_id: string;
  test_id: string;
  question_id: string;
  question_number: number;
  skill: "reading" | "listening";
  question_type: string;
  consecutive_correct: number;
  wrong_count: number;
  last_user_answer: string;
  last_practiced_at: string;
  mastered_at: string | null;
  created_at: string;
}

export interface TestAttemptAnswerRecord {
  id: string;
  attempt_id: string;
  user_id: string;
  test_id: string;
  skill: IeltsSkill;
  question_id: string;
  question_number: number;
  question_type: QuestionType;
  user_answer: string;
  is_correct: boolean;
  created_at: string;
}

export interface DailyExamAttempt {
  id: string;
  exam_date: string;
  test_slug: string;
  user_id: string;
  display_name: string;
  started_at: string;
  submitted_at?: string | null;
  answers: Record<string, string>;
  raw_score: number;
  max_score: number;
  band_score: number;
  breakdown_by_type?: Record<string, { correct: number; total: number }>;
  duration_seconds: number;
  is_completed: boolean;
}

export interface WritingEvaluation {
  overallBand: number;
  criteria: {
    taskResponse: { band: number; feedbackVi: string; feedbackEn: string };
    coherenceCohesion: { band: number; feedbackVi: string; feedbackEn: string };
    lexicalResource: { band: number; feedbackVi: string; feedbackEn: string };
    grammaticalRange: { band: number; feedbackVi: string; feedbackEn: string };
  };
  inlineErrors: {
    original: string;
    correction: string;
    category: "grammar" | "vocabulary" | "coherence" | "spelling";
    explanationVi: string;
  }[];
  vocabUpgrades: {
    basic: string;
    upgraded: string;
    noteVi: string;
  }[];
  band8Rewrite: string;
  summaryVi: string;
  strengthsVi?: string[];
  improvementsVi?: string[];
  testSlug?: string;
  elapsedSeconds?: number;
}

export interface WritingSubmission {
  id: string;
  user_id: string;
  task_type: "academic_t1" | "general_t1" | "task_2";
  prompt_text: string;
  chart_image_name?: string | null;
  chart_image_url?: string | null;
  essay_text: string;
  word_count: number;
  overall_band: number;
  evaluation: WritingEvaluation;
  is_public: boolean;
  submission_id?: string | null;
  created_at: string;
}

export interface SpeakingKeyMistake {
  original: string;
  improved: string;
  type: "grammar" | "vocabulary" | "pronunciation" | "coherence";
  explanationVi: string;
}

export interface SpeakingHighlightPhrase {
  phrase: string;
  meaningVi: string;
}

export interface SpeakingEvaluation {
  transcript: string;
  overallBand: number;
  isReferenceScore: true;
  criteria: {
    fluencyCoherence: { band: number; feedbackVi: string };
    lexicalResource: { band: number; feedbackVi: string };
    grammaticalRange: { band: number; feedbackVi: string };
    pronunciation: { band: number; feedbackVi: string; referenceNoteVi: string };
  };
  strengthsVi: string[];
  improvementsVi: string[];
  improvedAnswer: string;
  keyMistakes?: SpeakingKeyMistake[];
  upgradedAnswer?: {
    targetBand: string;
    fullText: string;
    highlightPhrases: SpeakingHighlightPhrase[];
  };
  nextStepTipVi?: string;
  testSlug?: string;
  pronunciationDetails?: {
    engine: "azure";
    accuracyScore: number;
    fluencyScore: number;
    completenessScore?: number;
    prosodyScore?: number | null;
    words: {
      word: string;
      accuracyScore: number;
      ipa?: string;
      errorType?: "none" | "mispronunciation" | "omission" | "insertion";
      feedback?: string;
    }[];
  };
}

export interface SpeakingSubmission {
  id: string;
  user_id: string;
  part: "part_1" | "part_2" | "part_3";
  prompt_text: string;
  audio_duration_sec: number;
  transcript: string;
  overall_band: number;
  evaluation: SpeakingEvaluation;
  is_public: boolean;
  submission_id?: string | null;
  created_at: string;
}

export interface FlashcardSet {
  id: string;
  user_id: string;
  title: string;
  description: string;
  is_public: boolean;
  created_at: string;
}

export interface FlashcardItem {
  id: string;
  set_id: string;
  user_id: string;
  term: string;
  phonetic: string;
  part_of_speech: string;
  definition_vi: string;
  definition_en: string;
  example_sentence: string;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  next_review_at: string;
  created_at: string;
  // VocabLoop FSRS & 4-level Mastery fields (migrations 0029 & 0030)
  fsrs_state?: 0 | 1 | 2 | 3;
  fsrs_stability?: number;
  fsrs_difficulty?: number;
  fsrs_elapsed_days?: number;
  fsrs_scheduled_days?: number;
  fsrs_lapses?: number;
  last_review_at?: string | null;
  mastery_level?: 1 | 2 | 3 | 4;
  distractors?: string[];
  audio_url?: string;
  keyword_cue?: string;
  keyword_story?: string;
  user_mnemonic?: string;
  source_ref?: string;
  is_leech?: boolean;
}

export interface FlashcardReviewLog {
  id: string;
  user_id: string;
  card_id: string;
  rating: 1 | 2 | 3 | 4;
  exercise_level: 1 | 2 | 3 | 4;
  response_ms: number;
  used_hint: boolean;
  reviewed_at: string;
}

export interface UserVocabStats {
  user_id: string;
  current_streak: number;
  longest_streak: number;
  streak_shields: number;
  total_xp: number;
  daily_goal: number;
  last_study_date: string | null;
  updated_at: string;
}

export interface CourseItem {
  id: string;
  slug: string;
  title_vi: string;
  title_en: string;
  description_vi: string;
  description_en: string;
  level: string;
  target_band: string;
  duration_hours: number;
  is_published: boolean;
  is_premium?: boolean;
  cover_image_url?: string | null;
  seo_meta?: SeoMeta;
  sort_order?: number;
  lessons: {
    id: string;
    title_vi: string;
    title_en: string;
    duration_min: number;
    content_vi: string;
    content_en: string;
    videoUrl?: string;
    audioUrl?: string;
    keyTakeaways: string[];
    quiz?: {
      question: string;
      options: string[];
      correctIndex: number;
      explanation_vi: string;
    };
  }[];
}

export interface CourseProgress {
  user_id: string;
  course_id: string;
  completed_lesson_ids: string[];
  progress_percent: number;
  updated_at: string;
}

export interface DictationLesson {
  id: string;
  slug: string;
  title_vi: string;
  title_en: string;
  category: string;
  difficulty: string;
  accent: "en-GB" | "en-US" | "en-AU";
  is_published?: boolean;
  is_premium?: boolean;
  seo_meta?: SeoMeta;
  sentences: {
    id: string;
    text: string;
    translation_vi: string;
    tip_vi?: string;
    audioUrl?: string;
  }[];
}

export interface PronunciationSound {
  id?: string;
  slug: string;
  symbol: string;
  category: "vowel" | "diphthong" | "consonant";
  title_vi: string;
  title_en: string;
  mouthPosition_vi: string;
  vietnameseTip_vi: string;
  tip_en: string;
  examples: { word: string; ipa: string; meaning_vi: string }[];
  practiceSentence: string;
  mouth_image_url?: string | null;
  audio_url?: string | null;
  is_published?: boolean;
  is_premium?: boolean;
  seo_meta?: SeoMeta;
  sort_order?: number;
}

export interface LearnVideo {
  id: string;
  slug: string;
  youtube_id: string;
  title_vi: string;
  title_en: string;
  description_vi: string;
  description_en: string;
  level: string;
  duration_label: string;
  is_published?: boolean;
  is_premium?: boolean;
  seo_meta?: SeoMeta;
  transcript: {
    startSec: number;
    endSec: number;
    en: string;
    vi: string;
  }[];
}

export interface BlogPost {
  id: string;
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
  published_at: string;
  updated_at?: string;
  is_published: boolean;
  status?: ContentPublishStatus;
  scheduled_at?: string | null;
  is_featured?: boolean;
  is_premium?: boolean;
  tags?: string[];
  cover_image_url?: string | null;
  title_size?: "" | "lg" | "xl" | null;
  seo_meta?: SeoMeta;
}

export interface TestimonialItem {
  id: string;
  learner_name: string;
  target_achieved: string;
  previous_band: number;
  new_band: number;
  quote_vi: string;
  quote_en: string;
  role_vi: string;
  role_en: string;
  is_published: boolean;
}

export interface WritingExercise {
  id: string;
  slug: string;
  title_vi: string;
  title_en: string;
  topic: string;
  targetSkill: string;
  criteria?: string[];
  explanation_vi?: string;
  explanation_en?: string;
  status?: ContentPublishStatus;
  is_premium?: boolean;
  seo_meta?: SeoMeta;
  sort_order?: number;
  sentences: {
    id: string;
    weakSentence: string;
    issue_vi: string;
    hint_vi: string;
    band8Model: string;
    keyUpgrades: string[];
  }[];
}

export interface ConversationTopic {
  id?: string;
  slug: string;
  title_vi: string;
  title_en: string;
  part: "Part 1" | "Part 2" | "Part 3" | "Daily Life";
  level: string;
  opener: string;
  description_vi: string;
  description_en: string;
  suggestedVocab: string[];
  sampleQuestions?: string[];
  systemPrompt?: string;
  status?: ContentPublishStatus;
  is_premium?: boolean;
  seo_meta?: SeoMeta;
  sort_order?: number;
}

export interface ReferralRecord {
  id: string;
  referrer_id: string;
  referred_user_id: string;
  referred_email: string;
  referral_code: string;
  status: "signed_up" | "converted_premium";
  created_at: string;
  converted_at?: string | null;
}

/** Privacy-safe learner-facing referral summary (never exposes referred user email or UUID). */
export interface UserReferralItem {
  id: string;
  referral_code: string;
  status: "signed_up" | "converted_premium";
  created_at: string;
  converted_at?: string | null;
}

export interface FeatureRequestItem {
  id: string;
  title: string;
  description: string;
  votes: number;
  status: "open" | "planned" | "shipped";
  email?: string | null;
  admin_note?: string | null;
  created_at: string;
}

export interface ContactMessageItem {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: "new" | "processing" | "replied";
  onie_category?: import("./onie-feedback").FeedbackTopic;
  has_image?: boolean;
  is_read?: boolean;
  admin_note?: string | null;
  created_at: string;
}

export interface StaticPageItem {
  id: string;
  slug: string;
  title_vi: string;
  title_en: string;
  body_vi: string;
  body_en: string;
  sections_vi?: { heading: string; body: string }[];
  sections_en?: { heading: string; body: string }[];
  status: ContentPublishStatus;
  seo_meta?: SeoMeta;
  updated_at: string;
}

export interface FaqItem {
  id: string;
  question_vi: string;
  question_en: string;
  answer_vi: string;
  answer_en: string;
  category: string;
  sort_order: number;
  is_published: boolean;
  created_at?: string;
}

export interface SiteGeneralSettings {
  siteName: string;
  taglineVi: string;
  taglineEn: string;
  disclaimerVi: string;
  disclaimerEn: string;
  logoUrl: string;
  supportEmail: string;
  hotline: string;
  address: string;
  socialYoutube: string;
  socialFacebook: string;
  socialTiktok: string;
  socialZalo: string;
  announcementEnabled: boolean;
  announcementTextVi: string;
  announcementTextEn: string;
  announcementHref: string;
  footerCopyrightVi: string;
}

export interface ReferralConfigSettings {
  isEnabled: boolean;
  referrerBonusDays: number;
  referredBonusDays: number;
  headlineVi: string;
  headlineEn: string;
}

export interface SiteSeoSettings {
  defaultMetaTitle: string;
  titleTemplate: string;
  defaultMetaDescription: string;
  defaultKeywords: string[];
  defaultOgImage: string;
  defaultOgImageAlt: string;
  twitterHandle: string;
  googleSiteVerification: string;
  googleAnalyticsId: string;
  organizationLogo: string;
  robotsDisallowPaths: string[];
  sitemapIncludeTests: boolean;
  sitemapIncludeBlog: boolean;
  sitemapIncludeCourses: boolean;
  sitemapIncludePronunciation: boolean;
  sitemapIncludeVideos: boolean;
  sitemapIncludeStaticPages: boolean;
}

export interface SeoRedirectItem {
  id: string;
  source_path: string;
  destination_path: string;
  status_code: 301 | 302 | 307 | 308;
  is_active: boolean;
  hit_count: number;
  created_at: string;
  updated_at: string;
}

export interface SeoHealthIssue {
  id: string;
  module: "test" | "blog" | "course" | "pronunciation" | "video" | "page";
  moduleLabel: string;
  title: string;
  publicPath: string;
  editHref: string;
  robotsIndex: boolean;
  problems: string[];
}

export interface SeoHealthSummary {
  totalPublicItems: number;
  healthyCount: number;
  needsAttentionCount: number;
  missingDescCount: number;
  missingOgImageCount: number;
  noindexCount: number;
  issues: SeoHealthIssue[];
}

