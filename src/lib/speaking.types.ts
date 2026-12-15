export type SpeakingPartNumber = 1 | 2 | 3;

export type SpeakingQuestionType = 'part_one' | 'part_two' | 'part_three';

export type SpeakingSource =
  | 'Cambridge Academic'
  | 'Forecast Academic'
  | 'Official Guide to IELTS Academic'
  | 'Recent Actual Academic'
  | 'Practice Test Plus Academic'
  | 'Collins Academic'
  | 'IELTS Trainer Academic'
  | 'IELTS Vol Academic'
  | 'Road to IELTS Academic'
  | 'Official IELTS Practice Materials Academic';

export interface SpeakingSampleAnswer {
  id: string;
  band: number; // VD: 7.5, 8.0, 9.0
  title?: string; // VD: "Band 8.0 Sample"
  text: string;
  wordCount: number;
  maleAudioUrl?: string | null;
  femaleAudioUrl?: string | null;
  keyVocabulary?: string[];
}

export interface SpeakingQuestion {
  questionNumber: number; // Sequential across the entire test
  partNumber: SpeakingPartNumber;
  questionType: SpeakingQuestionType;
  promptParagraphs: string[]; // Part 1 & 3: 1 đoạn; Part 2: dòng chủ đề + "You should say:" + các gạch ý
  minRecordingSeconds: number; // Part 1: 3, Part 2: 20, Part 3: 5
  maxRecordingSeconds: number; // Part 1: 45, Part 2: 150, Part 3: 75
  prepSeconds?: number; // Chỉ dùng cho Part 2 (mặc định 60s)
  questionAudioUrl?: string | null; // Optional: file âm thanh giám khảo đọc câu hỏi (fallback TTS)
  samples: SpeakingSampleAnswer[]; // Chỉ mở khóa sau khi người dùng Submit câu này
}

export interface SpeakingPartGroup {
  partNumber: SpeakingPartNumber;
  title: string; // "Part 1" | "Part 2" | "Part 3"
  topic?: string; // VD: "Daily Habits", "A Memorable Event", "Competition & Sports"
  announcement: string; // VD: "Answer questions 1-4"
  questions: SpeakingQuestion[];
}

export interface SpeakingTest {
  slug: string; // Khóa duy nhất để upsert khi import hàng loạt
  title: string;
  source: SpeakingSource;
  status: 'draft' | 'published';
  parts: [SpeakingPartGroup, SpeakingPartGroup, SpeakingPartGroup];
  createdAt?: string;
  updatedAt?: string;
}

// ==========================================
// Types cho luồng thu âm & chấm chữa (Frontend <-> Backend)
// ==========================================

export interface WordPronunciationToken {
  word: string;
  accuracyScore: number; // 0..100
  ipa?: string; // VD: "/ˈkʌltʃər/"
  errorType?: 'none' | 'mispronunciation' | 'omission' | 'insertion';
  feedback?: string; // Góp ý khi người dùng click vào từ
}

export interface SpeakingCriterionFeedback {
  score: number; // 0.0 -> 9.0 (bước 0.5)
  comment: string;
}

export interface SpeakingQuestionGradingResult {
  questionNumber: number;
  overallBand: number;
  speakingTimeSeconds: number;
  wordCount: number;
  pronunciation: {
    accuracyPercent: number; // 0..100
    fluencyScore?: number; // 0..100 (Azure Speech)
    prosodyScore?: number | null; // 0..100 (Azure Speech)
    engine?: 'azure' | 'ai';
    polishedTranscript: string;
    actualTranscriptWords: WordPronunciationToken[];
    maleAudioUrl?: string | null;
    femaleAudioUrl?: string | null;
  };
  summaryMetrics: {
    vocabularyComplexity: string; // VD: "B2 - Upper Intermediate"
    vocabularyRepetition: string; // VD: "Low" | "Moderate" | "High"
  };
  criteria: {
    pronunciation: SpeakingCriterionFeedback;
    taskResponse: SpeakingCriterionFeedback;
    fluencyCoherence: SpeakingCriterionFeedback;
    lexicalResource: SpeakingCriterionFeedback;
    grammaticalRangeAccuracy: SpeakingCriterionFeedback;
  };
  samples: SpeakingSampleAnswer[];
}

export type SpeechRevisionMode = 'naturalness' | 'enhanced';

export interface SpeechRevisionComparison {
  questionNumber: number;
  mode: SpeechRevisionMode;
  targetBand?: number;
  originalText: string;
  revisedText: string;
  originalWordCount: number;
  revisedWordCount: number;
  maleAudioUrl?: string | null;
  femaleAudioUrl?: string | null;
}
