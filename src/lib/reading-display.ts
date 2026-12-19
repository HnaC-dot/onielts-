import type { QuestionType } from "./types";

const labelTail = /(?:^|\s)(?:i\s+ii\s+iii(?:\s+(?:iv|v|vi|vii|viii|ix|x))*|A\s+B\s+C(?:\s+[D-J])*)[.\s]*$/;
const reuseNote = /\b(?:N\.?B\.?\s*[:.\-]?\s*)?you may use (?:any|each) letter more than once\.?/gi;
const infoPrefix = /^which\s+(?:paragraph\s*\/\s*section|paragraph|section)\s*(?:\([^)]*\))?\s*contains\s+the\s+following\s+information\s*\?\s*/i;
const featuresPrefix = /^match\s+the\s+statement\s+with\s+the\s+correct\s+option\s*(?:\([^)]*\))?\s*[:.\-–—]\s*/i;
const headingsPrefix = /^choose\s+the\s+correct\s+heading\s*(?:\([^)]*\))?\s+for\s+/i;
const promptNote = /\(\s*NB\s*:?\s*you may use (?:any|each) letter more than once\.?\s*\)/gi;

export function cleanReadingBankText(value: string): string {
  const clean = value.replace(labelTail, "").trim();
  return clean || value.trim();
}

export function cleanMatchingPrompt(prompt: string, type: QuestionType, instruction?: string): string {
  if (type !== "matching_info" && type !== "matching_features" && type !== "matching_headings") return prompt;
  const normalized = prompt.trim();
  const withoutNote = normalized.replace(promptNote, "").replace(/\s+/g, " ").trim();
  // Strip an authored instruction only when every token at the start is identical.
  const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (instruction && !/\b(?:paragraph|section)\s+[A-Z]\.\s*$/i.test(instruction)) {
    const tokens = words(instruction.replace(reuseNote, ""));
    if (tokens.length && words(withoutNote).slice(0, tokens.length).join(" ") === tokens.join(" ")) {
      const matches = [...withoutNote.matchAll(/[\p{L}\p{N}]+/gu)];
      const last = matches[tokens.length - 1];
      const remainder = withoutNote.slice(last.index! + last[0].length).replace(/^[\s:?.–—()-]+/, "");
      return remainder || withoutNote;
    }
  }
  const stripped = withoutNote.replace(type === "matching_headings" ? headingsPrefix : type === "matching_features" ? featuresPrefix : infoPrefix, "").trim();
  return stripped || withoutNote;
}

export function instructionWithoutReuseNote(instruction: string): string {
  return instruction.replace(reuseNote, "").replace(/\s+([.?!])/g, "$1").trim();
}

/**
 * Ensures there is a single space after sentence punctuation in exam instructions
 * (e.g. `information?Write` -> `information? Write`, `below.Choose` -> `below. Choose`)
 * without altering decimals (`3.5`), domains (`onielts.vn`), or abbreviations (`U.S.`, `N.B.`).
 */
export function normalizeInstructionSpacing(instruction: string): string {
  if (!instruction) return instruction;
  return instruction
    .replace(/(?<!\/)([?!])([A-Z][a-z]+|[A-Z]{2,}\b)/g, "$1 $2")
    .replace(
      /(?<=[A-Za-z]{2}|[0-9])\.([A-Z][a-z]+|WRITE|CHOOSE|COMPLETE|MATCH|LABEL|ANSWER|SELECT|USE|NO|ONE|TWO|THREE|NB\b)/g,
      ". $1"
    )
    // MASTER-070: Fix single-letter option endings like "A, B or C.Global" or "A-G.Write"
    .replace(
      /(?<=\b[A-J])\.([A-Z][a-z]{2,}|WRITE|CHOOSE|COMPLETE|MATCH|LABEL|ANSWER|SELECT|USE|NO|ONE|TWO|THREE|NB\b)/g,
      ". $1"
    )
    // MASTER-070: Fix glued instruction sentence breaks without punctuation (e.g., "belowChoose", "boxWrite")
    .replace(
      /\b(below|above|box|text|table|chart|list|map|diagram|notes|summary|sentences|passage|recording|audio|letter|letters|number|numbers|word|words)(Choose|Write|Complete|Match|Label|Answer|Select|Use|Do|Read|Listen|Look|Fill)\b/g,
      "$1. $2"
    );
}

export function cleanCompletionText(text: string): string {
  return text.replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/([^\n])\n(?!\n)(?=[^\n])/g, "$1 ").trim();
}

export function readingPassageTitle(title: string, index: number): string {
  const name = title.trim()
    .replace(/^\s*(?:reading\s+)?passage\s*[-–—]?\s*\d+\s*[:–—-]?\s*/i, "")
    .replace(/\s*\(?\bquestions?(?:\s+\d+(?:\s*[–—-]\s*\d+)?)?\)?\s*[.]?\s*$/i, "")
    .trim();
  return !name || /^(?:\d+\s*)?(?:on the following pages?|on pages?\s+\d.*|read the text below.*|below)[.]?$|^\d+$|^reading passage\s*[-–—]?\s*\d+(?:\s+questions?)?$/i.test(name)
    ? `Passage ${index}`
    : `Passage ${index}: ${name}`;
}
