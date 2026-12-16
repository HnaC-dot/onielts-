import type { FlashcardItem } from "./types";

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Escapes a single CSV field using RFC 4180 quoting and neutralizes spreadsheet
 * formula injection (DDE / Excel / Sheets) when a value starts with =, +, -, or @.
 */
export function escapeCsvCell(raw: string | null | undefined): string {
  const normalized = String(raw ?? "").replace(/\r\n/g, "\n").trim();
  const safe = FORMULA_PREFIX.test(normalized) ? `'${normalized}` : normalized;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Generates an Anki- & Excel-compatible UTF-8 CSV (with BOM for Vietnamese accents)
 * containing Front, Back, Phonetic, PartOfSpeech, Example, and Deck columns.
 */
export function buildAnkiCsv(
  cards: ReadonlyArray<Pick<FlashcardItem, "term" | "definition_vi" | "phonetic" | "part_of_speech" | "example_sentence" | "set_id">>,
  deckNamesById?: ReadonlyMap<string, string>
): string {
  const header = ["Front", "Back", "Phonetic", "PartOfSpeech", "Example", "Deck"];
  const lines = [header.join(",")];

  for (const card of cards) {
    const deckName = deckNamesById?.get(card.set_id) ?? "OnIELTS";
    const row = [
      escapeCsvCell(card.term),
      escapeCsvCell(card.definition_vi),
      escapeCsvCell(card.phonetic),
      escapeCsvCell(card.part_of_speech),
      escapeCsvCell(card.example_sentence),
      escapeCsvCell(deckName),
    ];
    lines.push(row.join(","));
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
