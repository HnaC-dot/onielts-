import "server-only";
import type { AzurePronunciationAssessment } from "@/lib/azure-speech";

type Feedback = { vi: string; en: string };
type WordReview = { accuracy: number; replayFrom: number };
export type SpeakingSample = {
  question: string;
  audio: `/audio/demo/${string}`;
  scores: Pick<AzurePronunciationAssessment, "accuracyScore" | "fluencyScore" | "prosodyScore">;
  segments: { text: string; note?: Feedback; word?: WordReview }[];
  nextStep: Feedback;
};

// Only add a public-use recording here after listening and matching the transcript.
// Keep drafts and unapproved audio out of public/ and Git.
// Azure Speech, en-US, unscripted. Preserve the original results, including fractional prosody.
// Only use word scores for matches checked against the recording. Replay includes context.
const reviewedSample: SpeakingSample = {
  question: "Do you prefer studying alone or with other people?",
  audio: "/audio/demo/study-v1.mp3",
  scores: { accuracyScore: 90, fluencyScore: 68, prosodyScore: 71.5 },
  segments: [
    { text: "Well, for me, I love " },
    { text: "studying alone", note: {
      vi: "Bạn trả lời thẳng vào câu hỏi. Để nhấn mạnh sự lựa chọn giữa hai cách học, bạn có thể nói “I prefer studying on my own.”",
      en: "You answer the question directly. To emphasise the choice between two options, try “I prefer studying on my own.”",
    } },
    { text: " because… at that time, I can focus on " },
    { text: "learning", word: { accuracy: 41, replayFrom: 6.45 }, note: {
      vi: "Nghe lại cả cụm “focus on learning”. Hãy thử nhấn âm tiết đầu của “learning” và giữ âm cuối /ŋ/ khi nói liền cả cụm.",
      en: "Listen to “focus on learning”. Try stressing the first syllable of “learning” and keeping the final /ŋ/ as you say the whole phrase.",
    } },
    { text: ". Uh… " },
    { text: "I can be not", note: {
      vi: "Ý bạn là người khác ít làm bạn mất tập trung. Cách nói tự nhiên hơn là “I’m less likely to get distracted when I study alone.”",
      en: "To explain that other people are less likely to interrupt your concentration, say “I’m less likely to get distracted when I study alone.”",
    } },
    { text: ", uh, [distractive?] by " },
    { text: "someone", word: { accuracy: 57, replayFrom: 14.9 }, note: {
      vi: "Nghe lại “by someone”. Thử nhấn âm tiết đầu trong “someone”, sau đó đọc liền “by someone else” để luyện nhịp của cả cụm.",
      en: "Listen to “by someone”. Try stressing the first syllable of “someone”, then practise the rhythm of “by someone else” as a single phrase.",
    } },
    { text: " or some, uh, [action?] of, uh, another one. " },
    { text: "That’s why", note: {
      vi: "Bạn đã nối lý do với kết luận. Sau khoảng dừng, hãy thử nói gọn “That’s why I study best on my own” trong một nhịp.",
      en: "You link the reason back to your preference. Practise saying “That’s why I study best on my own” in one breath.",
    } },
    { text: " I… I want to learn alone." },
  ],
  nextStep: {
    vi: "Thêm một ví dụ thay cho việc lặp lại ý chính. Thử nói “When I study with friends, we often end up chatting instead of revising.”",
    en: "Add an example instead of repeating the main point. Try “When I study with friends, we often end up chatting instead of revising.”",
  },
};

export function getSpeakingSample(): SpeakingSample | null {
  if ((process.env.SPEAKING_DEMO_ENABLED ?? "on") !== "on") return null;
  return validateSample(reviewedSample);
}

export function validateSample(sample: SpeakingSample | null) {
  if (!sample || !/^\/audio\/demo\/[a-zA-Z0-9_-]+\.(mp3|m4a|wav)$/.test(sample.audio)) return null;
  if (!sample.segments.some(s => s.text.trim() && s.note?.vi.trim() && s.note?.en.trim())) return null;
  const { accuracyScore, fluencyScore, prosodyScore } = sample.scores;
  for (const { word, note } of sample.segments) {
    if (word && (!note || !Number.isFinite(word.replayFrom) || word.replayFrom < 0 ||
      !Number.isFinite(word.accuracy) || word.accuracy < 0 || word.accuracy > 100)) return null;
  }
  const scores = [accuracyScore, fluencyScore];
  if (prosodyScore !== null) scores.push(prosodyScore);
  return scores.every(n => Number.isFinite(n) && n >= 0 && n <= 100) ? sample : null;
}
