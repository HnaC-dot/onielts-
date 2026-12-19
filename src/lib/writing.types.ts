export type WritingModule = 'academic' | 'general';

export type WritingSource =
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

export type WritingTaskType = 'task_one' | 'task_two';

export type Task1VisualType =
  | 'line_graph'
  | 'bar_chart'
  | 'pie_chart'
  | 'table'
  | 'map'
  | 'process'
  | 'mixed'
  | 'none';

export interface WritingSample {
  id: string;
  band: number; // VD: 7.5, 8.0, 9.0
  title?: string; // VD: "Band 8.0 Model Answer"
  paragraphs: string[];
  wordCount: number;
  keyVocabulary?: string[];
}

export interface WritingTask {
  partNumber: 1 | 2;
  taskType: WritingTaskType;
  recommendedMinutes: 20 | 40;
  minWords: 150 | 250;
  announcement: string; // VD: "You should spend about 20 minutes on this task. Write at least 150 words."
  promptParagraphs: string[]; // Mỗi đoạn đề bài là 1 phần tử để dễ render <p>
  visualType?: Task1VisualType; // Chỉ dùng cho Task 1 Academic
  imageUrl?: string | null; // Link ảnh biểu đồ/bản đồ (Task 1)
  imageAlt?: string | null;
  imageDescription?: string | null; // Mô tả dữ liệu ảnh để AI làm căn cứ chấm Task 1
  samples: WritingSample[]; // Chỉ trả về / mở khóa sau khi người dùng Submit
}

export interface WritingTest {
  slug: string; // Khóa duy nhất để upsert khi import hàng loạt
  title: string;
  source: WritingSource;
  module: WritingModule;
  durationMinutes: number; // Mặc định 60
  status: 'draft' | 'published';
  tasks: [WritingTask, WritingTask]; // Luôn gồm đúng Part 1 và Part 2
  createdAt?: string;
  updatedAt?: string;
}

// ==========================================
// Types cho luồng làm bài & chấm chữa (Frontend <-> Backend)
// ==========================================

export interface WritingSubmitPayload {
  testSlug: string;
  submissionId?: string;
  elapsedSeconds: number;
  taskDurations?: {
    task1Seconds: number;
    task2Seconds: number;
  };
  practicePart?: 1 | 2;
  answers: {
    partNumber: 1 | 2;
    essay: string;
  }[];
}

export interface CriterionFeedback {
  score: number; // 0.0 -> 9.0 (bước 0.5)
  comment: string;
  strengths?: string[];
  improvements?: string[];
}

export interface WritingAiInlineIssue {
  quote: string;
  suggestion: string;
  reason: string;
  category?: 'grammar' | 'spelling' | 'lexical';
}

export interface TaskGradingResult {
  partNumber: 1 | 2;
  overallBand: number;
  summaryMetrics: {
    vocabularyComplexity: string; // VD: "B2 - Upper Intermediate"
    grammarMistakes: number;
    vocabularyRepetition: string; // VD: "Low" | "Moderate" | "High"
  };
  inlineIssues?: WritingAiInlineIssue[];
  criteria: {
    taskResponse: CriterionFeedback; // Task Achievement (Part 1) / Task Response (Part 2)
    coherenceCohesion: CriterionFeedback;
    lexicalResource: CriterionFeedback;
    grammaticalRangeAccuracy: CriterionFeedback;
  };
  imageDescription?: string | null; // Trả về cho Part 1 để hiển thị ở hộp Brief Image Description
  samples: WritingSample[]; // Mở khóa bài mẫu sau khi nộp bài
}

export interface GradingResult {
  testSlug: string;
  overallBand: number; // IELTS weighted overall: (Task 1 + 2 * Task 2) / 3 rounded to nearest 0.5
  gradedAt: string;
  tasks: Record<1 | 2, TaskGradingResult>;
  taskDurations?: {
    task1Seconds: number;
    task2Seconds: number;
  };
}

export type RevisionMode = 'polished' | 'naturalness' | 'enhanced';

export interface RevisionComparison {
  partNumber: 1 | 2;
  mode: RevisionMode;
  targetBand?: number;
  originalText: string;
  revisedText: string;
  originalWordCount: number;
  revisedWordCount: number;
}
