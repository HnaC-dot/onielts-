import type { FlashcardItem } from "./types";

export interface ClozeQuizPrompt {
  cardId: string;
  hasContextSentence: boolean;
  maskedSentence: string | null;
  maskHint: string;
  definitionVi: string;
  definitionEn: string;
  partOfSpeech: string;
  phonetic: string;
  answer: string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Generates a first-letter hint mask while preserving word spacing
 * (e.g. "sustainable" -> "s _ _ _ _ _ _ _ _ _ _", "take off" -> "t _ _ _   o _ _").
 */
export function buildLetterMaskHint(term: string): string {
  const words = term.trim().split(/\s+/).filter(Boolean);
  return words
    .map((word) => {
      if (word.length <= 1) return word;
      return `${word[0]} ${"_ ".repeat(word.length - 1).trim()}`;
    })
    .join("   ");
}

/**
 * Normalizes a learner's cloze answer for tolerant comparison (case, spaces, apostrophes, outer punctuation).
 */
export function checkFlashcardClozeAnswer(term: string, userInput: string): boolean {
  const normalize = (raw: string) =>
    raw
      .trim()
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/^["'“‘(\[]+|[.,!?;:)"'”’\]]+$/g, "")
      .replace(/\s+/g, " ");

  const expected = normalize(term);
  const actual = normalize(userInput);
  return Boolean(expected) && expected === actual;
}

/**
 * Maps a Cloze Quiz attempt to an SM-2 quality score (1 = Again, 3 = Hard with hint, 4 = Good).
 */
export function resolveClozeSrsQuality(
  isCorrect: boolean,
  usedHint: boolean
): 1 | 3 | 4 {
  if (!isCorrect) return 1;
  return usedHint ? 3 : 4;
}

/**
 * Builds a fill-in-the-blank (Cloze) prompt from a Flashcard's real example sentence
 * (such as the IELTS passage/transcript sentence where the word was captured).
 */
export function buildClozeQuestion(
  card: Pick<
    FlashcardItem,
    "id" | "term" | "example_sentence" | "definition_vi" | "definition_en" | "part_of_speech" | "phonetic"
  >
): ClozeQuizPrompt {
  const cleanTerm = card.term.trim();
  // Strip legacy "\n\n— Source" suffix if present so Cloze prompts always show clean context
  const sentence = (card.example_sentence ?? "").split("\n\n— ")[0].trim();
  let maskedSentence: string | null = null;

  if (sentence && cleanTerm) {
    const exactRegex = new RegExp(`\\b${escapeRegExp(cleanTerm)}\\b`, "gi");
    if (exactRegex.test(sentence)) {
      maskedSentence = sentence.replace(exactRegex, "_______");
    } else if (cleanTerm.length >= 4 && !/\s/.test(cleanTerm)) {
      // Match simple inflections (e.g. "mitigate" inside "mitigating" / "mitigated")
      const stem = cleanTerm.replace(/(?:e|y)$/i, "");
      if (stem.length >= 3) {
        const stemRegex = new RegExp(`\\b${escapeRegExp(stem)}[a-z]{0,5}\\b`, "i");
        if (stemRegex.test(sentence)) {
          maskedSentence = sentence.replace(stemRegex, "_______");
        }
      }
    }
  }

  return {
    cardId: card.id,
    hasContextSentence: Boolean(maskedSentence),
    maskedSentence,
    maskHint: buildLetterMaskHint(cleanTerm),
    definitionVi: card.definition_vi,
    definitionEn: card.definition_en,
    partOfSpeech: card.part_of_speech,
    phonetic: card.phonetic,
    answer: cleanTerm,
  };
}
