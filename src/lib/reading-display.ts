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

/**
 * Synchronizes a Reading passage's displayed question-range instruction
 * (e.g. "Read the passage and answer questions 1-15.") with the section's
 * actual question numbers (e.g. Q1–13) without mutating stored data or
 * altering question count/scoring weights.
 */
export function syncSectionInstructionRange(
  instruction: string,
  questions: ReadonlyArray<{ number: number }>
): string {
  if (!instruction || questions.length === 0) return instruction;
  const nums = questions
    .map((q) => q.number)
    .filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return instruction;
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);
  return instruction.replace(
    /\b(questions?\s+)(\d+)(\s*[-–—]\s*)(\d+)\b/gi,
    (full, prefix: string, rawStart: string, sep: string, rawEnd: string) => {
      const start = Number.parseInt(rawStart, 10);
      const end = Number.parseInt(rawEnd, 10);
      if (start === lo && end === hi) return full;
      return lo === hi ? `${prefix}${lo}` : `${prefix}${lo}${sep}${hi}`;
    }
  );
}

const RAW_SHORT_ANSWER_LABEL_RE =
  /^(?:(?:Answer|Label|Blank|Item|Response|Đáp án|Nhãn)\s*)?\{\{\s*\d+\s*\}\}\s*[:.-]?$/i;

/**
 * Cleans raw template placeholder labels (such as "Answer {{11}}") rendered
 * in standalone Short Answer cards while leaving legitimate prompts, footnote
 * asterisks, and inline template syntax for other renderers untouched.
 */
export function cleanShortAnswerPrompt(
  prompt: string,
  questionNumber: number,
  isEn: boolean
): string {
  const trimmed = prompt.trim();
  if (!trimmed || RAW_SHORT_ANSWER_LABEL_RE.test(trimmed)) {
    return isEn ? `Answer ${questionNumber}` : `Đáp án câu ${questionNumber}`;
  }
  if (/\{\{\s*\d+\s*\}\}/.test(trimmed)) {
    return trimmed
      .replace(/\{\{\s*\d+\s*\}\}/g, "…")
      .replace(/\s+/g, " ")
      .trim();
  }
  return trimmed;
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
