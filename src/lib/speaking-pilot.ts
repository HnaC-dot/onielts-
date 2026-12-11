import { z } from "zod";
import pilotPrompts from "./speaking-cam21-test4-audio.json";

export const SPEAKING_PILOT_SLUG = "cambridge-ielts-21-academic-speaking-test-4";

export const speakingPilotFeedbackSchema = z.object({
  transcript: z.string().trim().min(1).max(5000),
  strengthVi: z.string().trim().min(1).max(600),
  improvementVi: z.string().trim().min(1).max(600),
  naturalAnswer: z.string().trim().min(1).max(3000),
});

export type SpeakingPilotFeedback = z.infer<typeof speakingPilotFeedbackSchema>;

export function getSpeakingPilotAudioUrl(
  slug: string,
  questionNumber: number,
  prompt: string[],
): string | undefined {
  if (slug !== SPEAKING_PILOT_SLUG || !Object.hasOwn(pilotPrompts, questionNumber)) return undefined;
  const expected = pilotPrompts[String(questionNumber) as keyof typeof pilotPrompts];
  return JSON.stringify(prompt) === JSON.stringify(expected)
    ? `/audio/speaking/v1/cambridge-21-test-4/q${questionNumber}.m4a`
    : undefined;
}
