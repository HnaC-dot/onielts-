import "server-only";
import type { AzurePronunciationAssessment } from "@/lib/azure-speech";

type Feedback = { vi: string; en: string };
export type SpeakingSample = {
  question: string;
  audio: `/audio/demo/${string}`;
  azure: Pick<AzurePronunciationAssessment, "accuracyScore" | "fluencyScore" | "prosodyScore">;
  segments: { text: string; note?: Feedback }[];
  nextStep: Feedback;
};

// Only add a public-use recording here after listening and matching the transcript.
// Keep drafts and unapproved audio out of public/ and Git.
const reviewedSample: SpeakingSample | null = null;

export function getSpeakingSample(): SpeakingSample | null {
  if (process.env.SPEAKING_DEMO_ENABLED !== "on") return null;
  return validateSample(reviewedSample);
}

export function validateSample(sample: SpeakingSample | null) {
  if (!sample || !/^\/audio\/demo\/[a-zA-Z0-9_-]+\.(mp3|m4a|wav)$/.test(sample.audio)) return null;
  if (!sample.segments.some(s => s.text.trim() && s.note?.vi.trim() && s.note?.en.trim())) return null;
  const { accuracyScore, fluencyScore, prosodyScore } = sample.azure;
  const scores = [accuracyScore, fluencyScore];
  if (prosodyScore !== null) scores.push(prosodyScore);
  return scores.every(n => Number.isFinite(n) && n >= 0 && n <= 100) ? sample : null;
}
