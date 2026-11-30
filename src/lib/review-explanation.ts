/** Pick one explanation without changing either author-provided translation. */
export function getReviewExplanation(vi: string | null | undefined, en: string | null | undefined, isEn: boolean): string {
  const vietnamese = vi?.trim() ?? "";
  const english = en?.trim() ?? "";
  if (!isEn || !english) return vietnamese;
  const comparable = (value: string) => value.normalize("NFC").replace(/\s+/g, " ");
  return comparable(english) === comparable(vietnamese) ? vietnamese : english;
}
