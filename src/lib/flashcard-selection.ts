export interface FlashcardSelection {
  context?: string;
  source?: string;
  ipa?: string;
  partOfSpeech?: string;
  meaningVi?: string;
  example?: string;
}

const sourceSeparator = "\n\n— ";

export function formatFlashcardExample(context: string, source?: string): string {
  const sentence = context.trim().slice(0, 335);
  const origin = source?.replace(/\s+/g, " ").trim().slice(0, 160);
  if (!origin || !sentence) return sentence;
  return sentence + sourceSeparator + origin;
}

export function sameFlashcardContext(
  card: { term: string; example_sentence: string },
  term: string,
  context: string
): boolean {
  const normalize = (text: string) => text.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  return normalize(card.term) === normalize(term) &&
    normalize(card.example_sentence.split(sourceSeparator)[0]) === normalize(context.split(sourceSeparator)[0]);
}
