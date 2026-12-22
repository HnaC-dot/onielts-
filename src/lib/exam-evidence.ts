import type { PassageParagraph } from "./test-groups";
import type { QuestionType } from "./types";

export interface EvidenceLocationResult {
  paragraphIndex: number;
  matchedBy: "heading" | "label" | "index" | "answer_text";
  label: string;
}

export interface EvidenceQuestionInput {
  questionId: string;
  number: number;
  type: QuestionType;
  acceptedAnswers: string[];
  isCorrect?: boolean;
  explanation_vi?: string;
  explanation_en?: string;
  sectionRef?: string;
  prompt?: string;
}

export interface PassageEvidenceSpan {
  questionId: string;
  questionNumber: number;
  paragraphIndex: number;
  /** Inclusive character offset into `para.text` (after inline markdown stripping). */
  startOffset: number;
  /** Exclusive character offset into `para.text`. */
  endOffset: number;
  matchedBy:
    | "quote"
    | "quote_fuzzy"
    | "sentence_score"
    | "answer_text"
    | "paragraph_fallback";
  sectionLabel?: string;
  isCorrect?: boolean;
  isNotGiven?: boolean;
}

function escapeRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeSpacing(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/**
 * Strips inline markdown delimiters (`**bold**`, `*italic*`, `***both***`, `\*`)
 * identically to `AnnotatablePassage.parseInlineMarkdown` so character offsets align 1:1.
 */
export function stripPassageInlineMarkdown(raw: string): string {
  if (!raw) return "";
  const tokenRe =
    /(\\\*|\*\*\*(?!\s)(?:\\\*|[^*\n])+?(?<!\s)\*\*\*|\*\*(?!\s)(?:\\\*|[^*\n])+?(?<!\s)\*\*|\*(?!\s)(?:\\\*|[^*\n])+?(?<!\s)\*)/g;
  let plain = "";
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      plain += raw.slice(lastIndex, match.index);
    }
    const token = match[0];
    if (token === "\\*") {
      plain += "*";
    } else if (token.startsWith("***") && token.endsWith("***")) {
      plain += token.slice(3, -3).replace(/\\\*/g, "*");
    } else if (token.startsWith("**") && token.endsWith("**")) {
      plain += token.slice(2, -2).replace(/\\\*/g, "*");
    } else if (token.startsWith("*") && token.endsWith("*")) {
      plain += token.slice(1, -1).replace(/\\\*/g, "*");
    }
    lastIndex = tokenRe.lastIndex;
  }
  if (lastIndex < raw.length) {
    plain += raw.slice(lastIndex);
  }
  return plain;
}

function isStandaloneLabelLine(plainText: string): boolean {
  return PARA_LABEL_LINE_RE.test(plainText.trim());
}

function isLeadingNonBodyParagraph(
  paragraphs: PassageParagraph[],
  arrayIdx: number
): boolean {
  const para = paragraphs[arrayIdx];
  if (!para) return false;
  if (para.kind === "passage-title" || para.kind === "heading") return true;
  const plain = stripPassageInlineMarkdown(para.text).trim();
  if (!plain || isStandaloneLabelLine(plain)) return true;

  // Only inspect leading title/subtitle/byline/deck lines at the start of a passage
  if (arrayIdx > 1) return false;
  if (arrayIdx === 1 && !isLeadingNonBodyParagraph(paragraphs, 0)) return false;
  if (para.label) return false;
  if (paragraphs.length <= arrayIdx + 1) return false;

  const raw = para.text.trim();
  const isAllItalicOrBold =
    (/^\*[^*\n]+\*$/.test(raw) || /^\*\*[^*\n]+\*\*$/.test(raw)) &&
    plain.length <= 260;
  if (isAllItalicOrBold) return true;

  // Short lead/subtitle/byline without terminal sentence punctuation
  if (plain.length <= 220 && !/[.!?]["”’')]*$/.test(plain)) {
    return true;
  }

  return false;
}

function getBodyParagraphs(paragraphs: PassageParagraph[]): PassageParagraph[] {
  const body = paragraphs.filter(
    (_, idx) => !isLeadingNonBodyParagraph(paragraphs, idx)
  );
  return body.length > 0 ? body : paragraphs;
}

/**
 * Resolves a graded question's `sectionRef` (e.g. "Paragraph B", "Section C",
 * "Notice 1", "Guide 2", "Text 1 — Pass A") — or falls back to matching
 * `acceptedAnswers` text in Listening transcripts — to the exact 0-based
 * `paragraphIndex` inside `PassageParagraph[]`.
 */
export function locateEvidenceParagraph(
  paragraphs: PassageParagraph[],
  sectionRef?: string,
  acceptedAnswers?: string[]
): EvidenceLocationResult | null {
  if (paragraphs.length === 0) return null;

  const ref = normalizeSpacing(sectionRef ?? "");
  const advancePastLabelOnly = (idx: number): PassageParagraph => {
    const pos = paragraphs.findIndex((p) => p.index === idx);
    if (
      pos >= 0 &&
      isStandaloneLabelLine(stripPassageInlineMarkdown(paragraphs[pos].text)) &&
      pos + 1 < paragraphs.length &&
      !paragraphs[pos + 1].label
    ) {
      return paragraphs[pos + 1];
    }
    return paragraphs[pos] ?? paragraphs[0];
  };

  if (ref) {
    const refRegex = new RegExp(`\\b${escapeRegex(ref)}\\b`, "i");

    // 1. Direct heading/start-of-paragraph match (handles "Notice 1", "Guide 2", "Document 1", "Paragraph A", "Text 1")
    for (const para of paragraphs) {
      const firstLine = para.text.split("\n")[0]?.trim() ?? "";
      if (refRegex.test(firstLine)) {
        const target = advancePastLabelOnly(para.index);
        return {
          paragraphIndex: target.index,
          matchedBy: "heading",
          label: ref,
        };
      }
    }

    // 2. Sub-label inside compound refs like "Text 1 — Pass B" -> look for "Pass B" or "Paragraph B" or label "B"
    const compoundPassMatch = ref.match(
      /[-–—]\s*(?:Pass(?:age)?|Part|Paragraph|Section)\s+([A-Z])\b/i
    );
    if (compoundPassMatch) {
      const subLabel = compoundPassMatch[1].toUpperCase();
      const subHeadingRegex = new RegExp(
        `\\b(?:Pass(?:age)?|Paragraph|Section)\\s+${subLabel}\\b`,
        "i"
      );
      const bySubHeading = paragraphs.find((p) => subHeadingRegex.test(p.text));
      if (bySubHeading) {
        const target = advancePastLabelOnly(bySubHeading.index);
        return {
          paragraphIndex: target.index,
          matchedBy: "heading",
          label: ref,
        };
      }
      const bySubLabel = paragraphs.find((p) => p.label === subLabel);
      if (bySubLabel) {
        const target = advancePastLabelOnly(bySubLabel.index);
        return {
          paragraphIndex: target.index,
          matchedBy: "label",
          label: ref,
        };
      }
    }

    // 3. Explicit paragraph/section letter label ("Paragraph C", "Section B", or bare "B")
    const letterMatch =
      ref.match(/^(?:Paragraph|Section|Part|Passage)\s+([A-Z])\b/i) ??
      ref.match(/^([A-Z])$/i);
    if (letterMatch) {
      const targetLetter = letterMatch[1].toUpperCase();
      const byLabel = paragraphs.find((p) => p.label === targetLetter);
      if (byLabel) {
        const target = advancePastLabelOnly(byLabel.index);
        return {
          paragraphIndex: target.index,
          matchedBy: "label",
          label: ref,
        };
      }
      const bodyStartRegex = new RegExp(
        `^(?:\\*{1,2})?(?:(?:Paragraph|Section)\\s+${targetLetter}\\b|${targetLetter}(?:[.:)\\-—]\\s|\\n|\\s+(?=[A-Z0-9"“‘'(])))`,
        "i"
      );
      const byBody = paragraphs.find((p) => bodyStartRegex.test(p.text.trim()));
      if (byBody) {
        const target = advancePastLabelOnly(byBody.index);
        return {
          paragraphIndex: target.index,
          matchedBy: "label",
          label: ref,
        };
      }
    }

    // 4. Anywhere in paragraph text for multi-word titles like "Notice 2", "Guide 1"
    const byContains = paragraphs.find((p) => refRegex.test(p.text));
    if (byContains) {
      const target = advancePastLabelOnly(byContains.index);
      return {
        paragraphIndex: target.index,
        matchedBy: "heading",
        label: ref,
      };
    }

    // 5. Numeric 1-based paragraph reference ("Paragraph 3", "Para 2")
    const numMatch = ref.match(/^(?:Paragraph|Para|Section)\s+(\d+)\b/i);
    if (numMatch) {
      const num = Number.parseInt(numMatch[1], 10);
      const bodyParas = getBodyParagraphs(paragraphs);
      const byBodyIdx = bodyParas[num - 1];
      if (byBodyIdx) {
        return {
          paragraphIndex: byBodyIdx.index,
          matchedBy: "index",
          label: ref,
        };
      }
      const byIndex = paragraphs.find((p) => p.index === num - 1);
      if (byIndex) {
        return {
          paragraphIndex: byIndex.index,
          matchedBy: "index",
          label: ref,
        };
      }
    }
  }

  // 6. Fallback for Listening transcripts or unlabelled passages: search accepted answer phrase
  if (acceptedAnswers && acceptedAnswers.length > 0) {
    for (const rawAcc of acceptedAnswers) {
      const cleaned = normalizeSpacing(rawAcc);
      // Skip bare choice letters (A, B, TRUE, FALSE, NOT GIVEN, YES, NO, iii)
      if (
        cleaned.length < 3 ||
        /^(?:[A-Z]|[ivxlcdm]{1,5}|true|false|not given|yes|no)$/i.test(cleaned)
      ) {
        continue;
      }
      const phraseRegex = new RegExp(`\\b${escapeRegex(cleaned)}\\b`, "i");
      const matched = paragraphs.find((p) => phraseRegex.test(p.text));
      if (matched) {
        return {
          paragraphIndex: matched.index,
          matchedBy: "answer_text",
          label: ref || cleaned,
        };
      }
    }
  }

  return null;
}

// ============================================================================
// SENTENCE-LEVEL EVIDENCE MATCHING (3-TIER RESOLVER FOR INLINE REVIEW)
// ============================================================================

interface NormalizedTextIndex {
  norm: string;
  /** Maps each character index in `norm` to its original character index in `plainText`. */
  toOrig: number[];
}

interface SentenceSpan {
  start: number;
  end: number;
  text: string;
  norm: string;
  words: Set<string>;
}

interface IndexedParagraph {
  para: PassageParagraph;
  plainText: string;
  index: NormalizedTextIndex;
  sentences: SentenceSpan[];
}

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "have", "has", "had",
  "are", "was", "were", "been", "being", "will", "would", "could", "should",
  "about", "into", "over", "after", "before", "between", "through", "during",
  "without", "under", "again", "further", "then", "once", "here", "there",
  "when", "where", "why", "how", "all", "any", "both", "each", "few", "more",
  "most", "other", "some", "such", "only", "own", "same", "than", "too", "very",
  "just", "also", "not", "but", "they", "them", "their", "its", "his", "her",
  "she", "him", "who", "whom", "which", "what", "while", "because", "although",
  "though", "since", "until", "unless", "whether", "however", "therefore",
  "paragraph", "passage", "section", "states", "says", "mentions", "explains",
  "describes", "notes", "shows", "gives", "claim", "statement", "detail",
  "answer", "true", "false", "given", "matches", "supports", "contradicts",
  "establishes", "needed", "limit", "word", "words", "option", "choice",
  "selection", "heading", "summary", "author", "writer", "text", "information",
]);

const ABBREVIATION_END_RE =
  /(?:\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|Mt|vs|etc|eg|ie|e\.g|i\.e|Fig|No|Vol|approx|al|Inc|Ltd|Co|U\.S|U\.K|A\.D|B\.C|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)|\b[A-Z])\.$/;

function buildNormalizedIndex(plainText: string): NormalizedTextIndex {
  const chars: string[] = [];
  const toOrig: number[] = [];
  let prevSpace = true;
  for (let i = 0; i < plainText.length; i++) {
    const ch = plainText[i];
    if (/[a-zA-Z0-9]/.test(ch)) {
      chars.push(ch.toLowerCase());
      toOrig.push(i);
      prevSpace = false;
    } else if (!prevSpace) {
      chars.push(" ");
      toOrig.push(i);
      prevSpace = true;
    }
  }
  while (chars.length > 0 && chars[chars.length - 1] === " ") {
    chars.pop();
    toOrig.pop();
  }
  return { norm: chars.join(""), toOrig };
}

function normAlnum(raw: string): string {
  return stripPassageInlineMarkdown(raw)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function contentWords(raw: string): Set<string> {
  const out = new Set<string>();
  for (const tok of normAlnum(raw).split(" ")) {
    if (!tok) continue;
    if (/^\d+$/.test(tok) && tok.length >= 2) {
      out.add(tok);
    } else if (tok.length >= 4 && !STOP_WORDS.has(tok)) {
      out.add(tok);
    }
  }
  return out;
}

const PARA_LABEL_LINE_RE =
  /^(?:(?:Paragraph|Section|Part|Passage|Text|Notice|Guide)\s+)?(?:[A-Z]|\d+)(?:[.:)\-—]\s*)?$/i;

function splitParagraphIntoSentences(plainText: string): SentenceSpan[] {
  const sentences: SentenceSpan[] = [];
  const pushSpan = (rawStart: number, rawEnd: number) => {
    let start = rawStart;
    let end = rawEnd;
    while (start < end && /\s/.test(plainText[start])) start++;
    while (end > start && /\s/.test(plainText[end - 1])) end--;
    if (end <= start) return;
    const text = plainText.slice(start, end);
    // Skip standalone paragraph label headers like "Paragraph A" or "B"
    if (sentences.length === 0 && PARA_LABEL_LINE_RE.test(text)) return;
    // Strip trailing period/comma/semicolon only if needed? Keep full sentence punctuation for clean reading,
    // except let the badge sit nicely inside or right before final period when matched from quote.
    sentences.push({
      start,
      end,
      text,
      norm: normAlnum(text),
      words: contentWords(text),
    });
  };

  let segStart = 0;
  for (let i = 0; i < plainText.length; i++) {
    const ch = plainText[i];
    if (ch === "\n") {
      pushSpan(segStart, i);
      segStart = i + 1;
      continue;
    }
    if (ch === "." || ch === "!" || ch === "?") {
      // Do not split decimal numbers like 19.5 or ellipsis ...
      const next = plainText[i + 1] ?? "";
      if (ch === "." && (/[0-9.]/.test(next) || (i > 0 && plainText[i - 1] === "."))) {
        continue;
      }
      // Advance past closing quotes/brackets immediately following terminal punctuation
      let endIdx = i + 1;
      while (endIdx < plainText.length && /["”’')\]*]/.test(plainText[endIdx])) {
        endIdx++;
      }
      const after = plainText[endIdx];
      const atBoundary = after === undefined || /\s/.test(after);
      if (!atBoundary) continue;

      if (ch === ".") {
        const prefix = plainText.slice(segStart, i + 1);
        if (ABBREVIATION_END_RE.test(prefix)) continue;
      }
      pushSpan(segStart, endIdx);
      segStart = endIdx;
      i = endIdx - 1;
    }
  }
  pushSpan(segStart, plainText.length);
  return sentences;
}

function indexParagraphs(paragraphs: PassageParagraph[]): IndexedParagraph[] {
  return paragraphs.map((para) => {
    const plainText = stripPassageInlineMarkdown(para.text);
    return {
      para,
      plainText,
      index: buildNormalizedIndex(plainText),
      sentences: splitParagraphIntoSentences(plainText),
    };
  });
}

function isIntraWordChar(text: string, idx: number): boolean {
  const ch = text[idx];
  if (!ch) return false;
  if (/[A-Za-z0-9]/.test(ch)) return true;
  // Treat apostrophes/hyphens inside contractions & compound words (don't, well-known) as intra-word
  if ((ch === "'" || ch === "’" || ch === "-") && idx > 0 && idx + 1 < text.length) {
    return /[A-Za-z0-9]/.test(text[idx - 1]) && /[A-Za-z0-9]/.test(text[idx + 1]);
  }
  return false;
}

/**
 * Expands raw highlight offsets outward whenever either boundary lands mid-word
 * (including inside contractions like `don't` or hyphenated words), ensuring
 * inline question badges like `[24]` are never inserted inside a word.
 */
export function snapOffsetsToWordBoundaries(
  plainText: string,
  rawStart: number,
  rawEnd: number
): { startOffset: number; endOffset: number } {
  let start = Math.max(0, Math.min(plainText.length, rawStart));
  let end = Math.max(start, Math.min(plainText.length, rawEnd));

  while (start > 0 && isIntraWordChar(plainText, start) && isIntraWordChar(plainText, start - 1)) {
    start -= 1;
  }
  if (start > 0 && isIntraWordChar(plainText, start - 1) && /[A-Za-z0-9]/.test(plainText[start] ?? "")) {
    while (start > 0 && isIntraWordChar(plainText, start - 1)) {
      start -= 1;
    }
  }

  if (end > start && end < plainText.length && isIntraWordChar(plainText, end - 1)) {
    while (end < plainText.length && isIntraWordChar(plainText, end)) {
      end += 1;
    }
  }

  return { startOffset: start, endOffset: end };
}

const EVIDENCE_LINE_RE = /(?:Found|Located)\s+in\s+|Tìm\s+trong\s+/i;
const STRUCTURED_NON_EVIDENCE_LINE_RE =
  /^\s*[-*•]?\s*\*{0,2}(?:Statement\s*\/\s*Question|Mệnh đề\s*\/\s*Câu hỏi|Keywords?|Từ khóa|Prediction\s*\/\s*Focus|Dự đoán\s*\/\s*Trọng tâm|Strategic\s+Analysis|Phân tích chiến lược|Answer|Đáp án)\b/i;

function splitExplanationIntoSections(exp?: string): {
  isStructured: boolean;
  evidenceLines: string[];
  evidenceBodies: string[];
  secondaryLines: string[];
} {
  if (!exp) {
    return { isStructured: false, evidenceLines: [], evidenceBodies: [], secondaryLines: [] };
  }
  const lines = exp.replace(/\r\n/g, "\n").split("\n");
  const evidenceLines: string[] = [];
  const evidenceBodies: string[] = [];
  const secondaryLines: string[] = [];
  let hasStructuredMarker = false;
  let insideEvidenceBlock = false;
  let evidenceIndent = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const indent = rawLine.length - rawLine.trimStart().length;

    if (EVIDENCE_LINE_RE.test(trimmed)) {
      hasStructuredMarker = true;
      insideEvidenceBlock = true;
      evidenceIndent = indent;
      evidenceLines.push(trimmed);
      const colonIdx = trimmed.indexOf(":");
      if (colonIdx >= 0) {
        const afterColon = trimmed.slice(colonIdx + 1).trim();
        if (afterColon) evidenceBodies.push(afterColon);
      }
      continue;
    }

    if (insideEvidenceBlock) {
      const isComparisonHeader =
        /^\s*[-*•]?\s*\*{0,2}(?:Comparison|Phân tích đối chiếu|Answer|Đáp án)\b/i.test(trimmed);
      if (!isComparisonHeader && indent > evidenceIndent && /^\s*[-*•]/.test(rawLine)) {
        evidenceLines.push(trimmed);
        const colonIdx = trimmed.indexOf(":");
        evidenceBodies.push(colonIdx >= 0 ? trimmed.slice(colonIdx + 1).trim() : trimmed);
        continue;
      }
      insideEvidenceBlock = false;
    }

    if (STRUCTURED_NON_EVIDENCE_LINE_RE.test(trimmed)) {
      hasStructuredMarker = true;
      continue;
    }

    if (/^\s*[-*•]?\s*\*{0,2}(?:Locate\s*&\s*Match|Định vị\s*&\s*Đối chiếu)\b/i.test(trimmed)) {
      hasStructuredMarker = true;
      continue;
    }

    secondaryLines.push(trimmed);
  }

  return {
    isStructured: hasStructuredMarker,
    evidenceLines,
    evidenceBodies,
    secondaryLines,
  };
}

function extractQuotesFromLines(lines: string[], includeBackticks: boolean): string[] {
  const quotes: string[] = [];
  const seen = new Set<string>();
  // Single-quote matcher allows intra-word apostrophes (e.g. `don't`, `it's`) without terminating early
  const singleQuoteRe =
    /(?<![A-Za-z0-9])[‘']((?:[^’'\n]|(?<=[A-Za-z0-9])[’'](?=[A-Za-z0-9])){16,})[’'](?![A-Za-z0-9])/g;
  const push = (raw: string, minLen: number) => {
    const q = raw.trim();
    const key = normAlnum(q);
    if (key.length >= minLen && !seen.has(key)) {
      seen.add(key);
      quotes.push(q);
    }
  };

  for (const line of lines) {
    if (!line) continue;
    // Match curly double quotes separately from straight double quotes so inner
    // straight quotes (e.g. “... "Quattro Libri dell’Architettura".”) do not truncate the outer quote.
    for (const m of line.matchAll(/“([^”\n]{10,})”/g)) {
      push(m[1], 10);
    }
    for (const m of line.matchAll(/"([^"\n]{10,})"/g)) {
      push(m[1], 10);
    }
    // Fallback for mismatched curly/straight pairs only when neither balanced form matched
    if (quotes.length === 0) {
      for (const m of line.matchAll(/[“"]([^”"\n]{10,})[”"]/g)) {
        push(m[1], 10);
      }
    }
    for (const m of line.matchAll(singleQuoteRe)) {
      push(m[1], 16);
    }
    if (includeBackticks) {
      for (const m of line.matchAll(/`([^`\n]{10,})`/g)) {
        push(m[1], 10);
      }
    }
  }
  // Prefer longer quotes first so full passage quotes beat short claim snippets
  return quotes.sort((a, b) => b.length - a.length);
}

function extractTieredQuotes(
  expEn?: string,
  expVi?: string
): { primary: string[]; secondary: string[]; evidenceText: string } {
  const enSec = splitExplanationIntoSections(expEn);
  const viSec = splitExplanationIntoSections(expVi);
  const hasAnyStructured = enSec.isStructured || viSec.isStructured;

  if (!hasAnyStructured) {
    // Legacy unstructured explanations (e.g. "In paragraph 2, the passage says “...”")
    const rawLines = [expEn ?? "", expVi ?? ""].filter(Boolean);
    return {
      primary: extractQuotesFromLines(rawLines, false),
      secondary: [],
      evidenceText: rawLines.join(" "),
    };
  }

  const primarySources = [...enSec.evidenceBodies, ...viSec.evidenceBodies];
  const secondarySources = [...enSec.secondaryLines, ...viSec.secondaryLines];
  return {
    primary: extractQuotesFromLines(primarySources, true),
    secondary: extractQuotesFromLines(secondarySources, false),
    evidenceText: [...enSec.evidenceLines, ...viSec.evidenceLines].join(" "),
  };
}

interface ParagraphHints {
  targets: IndexedParagraph[];
  label: string;
}

function collectSectionRangeForLetter(
  indexed: IndexedParagraph[],
  letter: string
): IndexedParagraph[] {
  const upper = letter.toUpperCase();
  const headingRe = new RegExp(`^(?:Paragraph|Section)\\s+${upper}\\b`, "i");
  const startIdx = indexed.findIndex(
    (item) => item.para.label === upper || headingRe.test(item.plainText.trim())
  );
  if (startIdx < 0) return [];

  const collected: IndexedParagraph[] = [];
  for (let i = startIdx; i < indexed.length; i++) {
    const item = indexed[i];
    if (i > startIdx && item.para.label && item.para.label !== upper) {
      break;
    }
    if (item.sentences.length > 0) {
      collected.push(item);
    }
  }
  return collected;
}

function parseRefsFromText(
  text: string,
  paragraphs: PassageParagraph[],
  indexed: IndexedParagraph[],
  bodyIndexed: IndexedParagraph[]
): { targets: IndexedParagraph[]; label?: string } {
  const targets: IndexedParagraph[] = [];
  const seen = new Set<number>();
  let firstLabel: string | undefined;

  const addItem = (item: IndexedParagraph | undefined, label?: string) => {
    if (!item || item.sentences.length === 0) return;
    if (!seen.has(item.para.index)) {
      seen.add(item.para.index);
      targets.push(item);
      if (!firstLabel && label) firstLabel = label;
    }
  };

  const cleaned = text.replace(/\*/g, "");

  // Match lettered paragraph/section references including lists & ranges:
  // "Section H", "Paragraph D", "Paragraphs A, D, E, and G", "Đoạn A, D, E và G", "Paragraphs B–N"
  const letterRefRe =
    /\b(?:Paragraphs?|Sections?|Đoạn(?:\s+văn)?)\s+([A-Z](?:\s*(?:,|&|and|và|[–—-])\s*(?:(?:Paragraphs?|Sections?|Đoạn(?:\s+văn)?)\s+)?[A-Z])*)\b/gi;
  for (const m of cleaned.matchAll(letterRefRe)) {
    const chunk = m[1];
    const letters: string[] = [];
    for (const rm of chunk.matchAll(/\b([A-Z])\s*[–—-]\s*([A-Z])\b/g)) {
      const lo = rm[1].charCodeAt(0);
      const hi = rm[2].charCodeAt(0);
      if (hi >= lo && hi - lo <= 16) {
        for (let c = lo; c <= hi; c++) letters.push(String.fromCharCode(c));
      }
    }
    for (const lm of chunk.matchAll(/\b([A-Z])\b/g)) {
      if (!letters.includes(lm[1])) letters.push(lm[1]);
    }
    for (const letter of letters) {
      const range = collectSectionRangeForLetter(indexed, letter);
      for (const item of range) {
        addItem(item, `Paragraph ${letter}`);
      }
    }
  }

  // Match numeric paragraph references including lists & ranges:
  // "Paragraph 3", "Paragraphs 2, 3 & 5", "Paragraphs 7 & 8", "Paragraph 1 and Paragraph 2", "Đoạn 2 và Đoạn 6"
  const numRefRe =
    /(?:\b(?:Paragraphs?|Sections?|Paras?)|(?:^|[^\p{L}])Đoạn(?:\s+văn)?)\s+(\d+(?:\s*(?:,|&|and|và|[–—-])\s*(?:(?:Paragraphs?|Sections?|Paras?|Đoạn(?:\s+văn)?)\s+)?\d+)*)\b/giu;
  for (const m of cleaned.matchAll(numRefRe)) {
    const chunk = m[1];
    const nums: number[] = [];
    for (const rm of chunk.matchAll(/\b(\d+)\s*[–—-]\s*(\d+)\b/g)) {
      const lo = Number.parseInt(rm[1], 10);
      const hi = Number.parseInt(rm[2], 10);
      if (hi >= lo && hi - lo <= 15) {
        for (let k = lo; k <= hi; k++) nums.push(k);
      }
    }
    for (const nm of chunk.matchAll(/\b(\d+)\b/g)) {
      const n = Number.parseInt(nm[1], 10);
      if (Number.isFinite(n) && n > 0 && !nums.includes(n)) nums.push(n);
    }
    for (const num of nums) {
      const target = bodyIndexed[num - 1] ?? indexed[num - 1];
      addItem(target, `Đoạn ${num}`);
    }
  }

  if (targets.length === 0) {
    if (
      /\b(?:first|opening)\s+paragraph\b/i.test(cleaned) ||
      /đoạn\s+(?:đầu(?:\s+tiên)?|mở\s+đầu)/i.test(cleaned)
    ) {
      const first = bodyIndexed[0] ?? indexed[0];
      addItem(first, "Paragraph 1");
    } else if (
      /\b(?:final|last|concluding)\s+paragraph\b/i.test(cleaned) ||
      /đoạn\s+cuối(?:\s+cùng)?/i.test(cleaned)
    ) {
      const last = bodyIndexed[bodyIndexed.length - 1] ?? indexed[indexed.length - 1];
      addItem(last, `Paragraph ${bodyIndexed.length || paragraphs.length}`);
    }
  }

  return { targets, label: firstLabel };
}

function extractParagraphHints(
  paragraphs: PassageParagraph[],
  indexed: IndexedParagraph[],
  bodyIndexed: IndexedParagraph[],
  detail: EvidenceQuestionInput
): ParagraphHints | null {
  const byParagraphIndex = new Map(indexed.map((item) => [item.para.index, item]));

  if (detail.sectionRef) {
    const refLetter = detail.sectionRef.trim().match(/^(?:(?:Paragraph|Section|Part|Passage)\s+)?([A-Z])$/i);
    if (refLetter) {
      const range = collectSectionRangeForLetter(indexed, refLetter[1]);
      if (range.length > 0) {
        return { targets: range, label: detail.sectionRef.trim() };
      }
    }
    const loc = locateEvidenceParagraph(paragraphs, detail.sectionRef);
    const item = loc ? byParagraphIndex.get(loc.paragraphIndex) : undefined;
    if (loc && item && item.sentences.length > 0) {
      return { targets: [item], label: loc.label };
    }
  }

  // Prefer explicit refs in `Found in ...:` / `Tìm trong ...:` lines before scanning the full explanation
  const enSec = splitExplanationIntoSections(detail.explanation_en);
  const viSec = splitExplanationIntoSections(detail.explanation_vi);
  const evidenceRefHeaders = [...enSec.evidenceLines, ...viSec.evidenceLines].map((line) => {
    const colonIdx = line.indexOf(":");
    return colonIdx >= 0 ? line.slice(0, colonIdx) : line;
  });

  if (evidenceRefHeaders.length > 0) {
    const fromHeaders = parseRefsFromText(
      evidenceRefHeaders.join("\n"),
      paragraphs,
      indexed,
      bodyIndexed
    );
    if (fromHeaders.targets.length > 0) {
      return {
        targets: fromHeaders.targets,
        label: fromHeaders.label ?? "",
      };
    }
  }

  // Fallback for explanations without `Found in ...:` headers (e.g. legacy prose explanations)
  for (const exp of [detail.explanation_en, detail.explanation_vi]) {
    if (!exp) continue;
    const fromFull = parseRefsFromText(exp, paragraphs, indexed, bodyIndexed);
    if (fromFull.targets.length > 0) {
      return {
        targets: fromFull.targets,
        label: fromFull.label ?? "",
      };
    }
  }

  return null;
}

function stripEditorialBrackets(quote: string): string {
  return quote.replace(/\[[^\]]{1,80}\]/g, " ").replace(/\s+/g, " ").trim();
}

function findExactNormalizedSpan(
  indexed: IndexedParagraph,
  candidateQuote: string
): { startOffset: number; endOffset: number } | null {
  const qNorm = normAlnum(candidateQuote);
  if (qNorm.length < 10) return null;
  const pos = indexed.index.norm.indexOf(qNorm);
  if (pos < 0) return null;
  const rawStart = indexed.index.toOrig[pos];
  const rawEnd = indexed.index.toOrig[pos + qNorm.length - 1] + 1;
  const { startOffset, endOffset } = snapOffsetsToWordBoundaries(
    indexed.plainText,
    rawStart,
    rawEnd
  );
  return endOffset > startOffset ? { startOffset, endOffset } : null;
}

function findQuoteInIndexedParagraph(
  indexed: IndexedParagraph,
  quote: string,
  options?: { allowFuzzy?: boolean; minExactNormLen?: number }
): { startOffset: number; endOffset: number; matchedBy: "quote" | "quote_fuzzy" } | null {
  const minExactNormLen = options?.minExactNormLen ?? 10;
  const variants = quote.includes("[")
    ? [quote, stripEditorialBrackets(quote)]
    : [quote];

  // 1a. Exact normalized substring match
  for (const variant of variants) {
    if (normAlnum(variant).length < minExactNormLen) continue;
    const exact = findExactNormalizedSpan(indexed, variant);
    if (exact) {
      return { ...exact, matchedBy: "quote" };
    }
  }

  // 1b. Ellipsis-split match ("part A ... part B")
  if (quote.includes("...") || quote.includes("…")) {
    const cleaned = quote.includes("[") ? stripEditorialBrackets(quote) : quote;
    const parts = cleaned
      .split(/\.{3}|…/)
      .map(normAlnum)
      .filter((p) => p.length >= Math.max(10, minExactNormLen));
    if (parts.length > 0) {
      let firstStart = -1;
      let lastEnd = -1;
      let longestMatchedPart = "";
      for (const part of parts) {
        const pIdx = indexed.index.norm.indexOf(part);
        if (pIdx >= 0) {
          const s = indexed.index.toOrig[pIdx];
          const e = indexed.index.toOrig[pIdx + part.length - 1] + 1;
          if (firstStart < 0 || s < firstStart) firstStart = s;
          if (e > lastEnd) lastEnd = e;
          if (part.length > longestMatchedPart.length) longestMatchedPart = part;
        }
      }
      if (firstStart >= 0 && lastEnd > firstStart) {
        if (lastEnd - firstStart <= 650) {
          const snapped = snapOffsetsToWordBoundaries(indexed.plainText, firstStart, lastEnd);
          return { ...snapped, matchedBy: "quote" };
        }
        if (longestMatchedPart) {
          const pIdx = indexed.index.norm.indexOf(longestMatchedPart);
          if (pIdx >= 0) {
            const snapped = snapOffsetsToWordBoundaries(
              indexed.plainText,
              indexed.index.toOrig[pIdx],
              indexed.index.toOrig[pIdx + longestMatchedPart.length - 1] + 1
            );
            return { ...snapped, matchedBy: "quote" };
          }
        }
      }
    }
  }

  // 1b2. Multi-sentence split match (handles quotes stitched across adjacent paragraphs)
  const plainQuote = stripEditorialBrackets(stripPassageInlineMarkdown(quote));
  const subSentences = plainQuote
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => normAlnum(s).length >= Math.max(24, minExactNormLen));
  if (subSentences.length >= 2) {
    let bestSpan: { startOffset: number; endOffset: number; len: number } | null = null;
    for (const sub of subSentences) {
      const hit = findExactNormalizedSpan(indexed, sub);
      if (hit && hit.endOffset - hit.startOffset > (bestSpan?.len ?? 0)) {
        bestSpan = { ...hit, len: hit.endOffset - hit.startOffset };
      }
    }
    if (bestSpan) {
      return {
        startOffset: bestSpan.startOffset,
        endOffset: bestSpan.endOffset,
        matchedBy: "quote",
      };
    }
  }

  if (options?.allowFuzzy === false) {
    return null;
  }

  // 1c. Fuzzy quote-to-sentence match (handles minor 1–2 word typos/omissions in quotes)
  const qWords = contentWords(plainQuote);
  if (qWords.size >= 4) {
    let bestScore = 0;
    let bestSpan: { startOffset: number; endOffset: number } | null = null;
    for (let i = 0; i < indexed.sentences.length; i++) {
      const s = indexed.sentences[i];
      let hits = 0;
      for (const w of qWords) {
        if (s.words.has(w)) hits++;
      }
      const recall = hits / qWords.size;
      if (hits >= 4 && recall >= 0.65 && recall > bestScore) {
        bestScore = recall;
        bestSpan = { startOffset: s.start, endOffset: s.end };
      }
      // Also check 2-sentence window if the quote spans two sentences
      if (i + 1 < indexed.sentences.length) {
        const s2 = indexed.sentences[i + 1];
        if (s2.end - s.start <= 550) {
          let pairHits = 0;
          for (const w of qWords) {
            if (s.words.has(w) || s2.words.has(w)) pairHits++;
          }
          const pairRecall = pairHits / qWords.size;
          if (pairHits >= 5 && pairRecall >= 0.75 && pairRecall > bestScore + 0.15) {
            bestScore = pairRecall;
            bestSpan = { startOffset: s.start, endOffset: s2.end };
          }
        }
      }
    }
    if (bestSpan) {
      return { ...bestSpan, matchedBy: "quote_fuzzy" };
    }
  }

  return null;
}

function significantAnswerPhrases(acceptedAnswers: string[]): string[] {
  const phrases: string[] = [];
  for (const raw of acceptedAnswers) {
    const cleaned = normAlnum(raw);
    if (
      cleaned.length < 3 ||
      /^(?:[a-z]|[ivxlcdm]{1,5}|true|false|not given|yes|no)$/i.test(cleaned)
    ) {
      continue;
    }
    phrases.push(cleaned);
  }
  return phrases;
}

function scoreSentenceForQuestion(
  sentence: SentenceSpan,
  expWords: Set<string>,
  promptWords: Set<string>,
  answerPhrases: string[],
  properTokens: Set<string>
): number {
  let score = 0;
  for (const ans of answerPhrases) {
    if (sentence.norm.includes(ans)) {
      score += 5;
    }
  }
  for (const w of expWords) {
    if (sentence.words.has(w)) {
      score += properTokens.has(w) ? 3 : 1.8;
    }
  }
  for (const w of promptWords) {
    if (sentence.words.has(w)) {
      score += properTokens.has(w) ? 2 : 1;
    }
  }
  return score;
}

function extractProperOrNumericTokens(raw: string): Set<string> {
  const out = new Set<string>();
  for (const m of raw.matchAll(/\b(?:\d{2,4}s?|[A-Z][a-z]{2,})\b/g)) {
    const low = m[0].toLowerCase();
    if (!STOP_WORDS.has(low)) out.add(low);
  }
  return out;
}

/**
 * Resolves exact sentence-level evidence spans inside `paragraphs` for all graded questions
 * belonging to the current passage/transcript.
 */
export function resolvePassageEvidenceSpans(
  paragraphs: PassageParagraph[],
  details: EvidenceQuestionInput[]
): PassageEvidenceSpan[] {
  if (paragraphs.length === 0 || details.length === 0) return [];
  const indexed = indexParagraphs(paragraphs);
  const byParagraphIndex = new Map(indexed.map((item) => [item.para.index, item]));
  const bodyIndexed = indexed.filter(
    (item, idx) =>
      !isLeadingNonBodyParagraph(paragraphs, idx) && item.sentences.length > 0
  );
  const searchPool =
    bodyIndexed.length > 0
      ? bodyIndexed
      : indexed.filter((item) => item.sentences.length > 0);
  const fallbackPool = searchPool.length > 0 ? searchPool : indexed;

  const spans: PassageEvidenceSpan[] = [];

  for (const detail of details) {
    const isNotGiven =
      (detail.type === "tfng" || detail.type === "ynng") &&
      detail.acceptedAnswers.some((ans) => /^not\s*given$/i.test(ans.trim()));
    const spanMeta = {
      isCorrect: detail.isCorrect,
      isNotGiven: isNotGiven || undefined,
    };
    const hints = extractParagraphHints(paragraphs, indexed, bodyIndexed, detail);
    const hintedTargets = hints?.targets ?? [];
    const { primary: primaryQuotes, secondary: secondaryQuotes, evidenceText } =
      extractTieredQuotes(detail.explanation_en, detail.explanation_vi);

    let resolved: PassageEvidenceSpan | null = null;

    // Tier 1A: Search primary evidence-line quotes inside explicitly hinted paragraphs first
    if (hintedTargets.length > 0) {
      for (const quote of primaryQuotes) {
        for (const candidate of hintedTargets) {
          const hit = findQuoteInIndexedParagraph(candidate, quote, { allowFuzzy: true });
          if (hit) {
            resolved = {
              questionId: detail.questionId,
              questionNumber: detail.number,
              paragraphIndex: candidate.para.index,
              startOffset: hit.startOffset,
              endOffset: hit.endOffset,
              matchedBy: hit.matchedBy,
              sectionLabel: hints?.label || undefined,
              ...spanMeta,
            };
            break;
          }
        }
        if (resolved) break;
      }

      // If a long verbatim primary quote appears in another body paragraph (e.g. slight author para miscount),
      // accept exact verbatim matches only — never let short phrases or fuzzy matches escape hinted paragraphs.
      if (!resolved) {
        const hintedIds = new Set(hintedTargets.map((item) => item.para.index));
        const otherBody = fallbackPool.filter((item) => !hintedIds.has(item.para.index));
        for (const quote of primaryQuotes) {
          for (const candidate of otherBody) {
            const hit = findQuoteInIndexedParagraph(candidate, quote, {
              allowFuzzy: false,
              minExactNormLen: 22,
            });
            if (hit) {
              resolved = {
                questionId: detail.questionId,
                questionNumber: detail.number,
                paragraphIndex: candidate.para.index,
                startOffset: hit.startOffset,
                endOffset: hit.endOffset,
                matchedBy: hit.matchedBy,
                sectionLabel: hints?.label || undefined,
                ...spanMeta,
              };
              break;
            }
          }
          if (resolved) break;
        }
      }
    } else {
      // No explicit paragraph hints: search primary quotes, then secondary non-question quotes
      for (const quote of [...primaryQuotes, ...secondaryQuotes]) {
        for (const candidate of fallbackPool) {
          const hit = findQuoteInIndexedParagraph(candidate, quote, { allowFuzzy: true });
          if (hit) {
            resolved = {
              questionId: detail.questionId,
              questionNumber: detail.number,
              paragraphIndex: candidate.para.index,
              startOffset: hit.startOffset,
              endOffset: hit.endOffset,
              matchedBy: hit.matchedBy,
              ...spanMeta,
            };
            break;
          }
        }
        if (resolved) break;
      }
    }

    if (resolved) {
      spans.push(resolved);
      continue;
    }

    const answerPhrases = significantAnswerPhrases(detail.acceptedAnswers);
    const expText = evidenceText || `${detail.explanation_en ?? ""} ${detail.explanation_vi ?? ""}`;
    const expWords = contentWords(expText);
    const promptWords = contentWords(detail.prompt ?? "");
    const properTokens = extractProperOrNumericTokens(`${expText} ${detail.prompt ?? ""}`);

    // Tier 2: Score sentences across all hinted paragraphs
    if (hintedTargets.length > 0) {
      let bestPara: IndexedParagraph | null = null;
      let bestIdx = 0;
      let bestScore = -1;
      let bestScores: number[] = [];

      for (const targetPara of hintedTargets) {
        if (targetPara.sentences.length === 0) continue;
        const scores = targetPara.sentences.map((s) =>
          scoreSentenceForQuestion(s, expWords, promptWords, answerPhrases, properTokens)
        );
        for (let i = 0; i < scores.length; i++) {
          if (scores[i] > bestScore) {
            bestScore = scores[i];
            bestIdx = i;
            bestPara = targetPara;
            bestScores = scores;
          }
        }
      }

      if (bestPara && bestPara.sentences[bestIdx]) {
        const bestSent = bestPara.sentences[bestIdx];
        const startOffset = bestSent.start;
        let endOffset = bestSent.end;
        if (
          bestScore >= 3 &&
          bestIdx + 1 < bestPara.sentences.length &&
          bestScores[bestIdx + 1] >= bestScore * 0.65 &&
          bestPara.sentences[bestIdx + 1].end - startOffset <= 450
        ) {
          endOffset = bestPara.sentences[bestIdx + 1].end;
        }
        spans.push({
          questionId: detail.questionId,
          questionNumber: detail.number,
          paragraphIndex: bestPara.para.index,
          startOffset,
          endOffset,
          matchedBy: bestScore > 0 ? "sentence_score" : "paragraph_fallback",
          sectionLabel: hints?.label || undefined,
          ...spanMeta,
        });
        continue;
      }
    }

    // Tier 3: Global sentence scoring across body paragraphs (or answer text match)
    let globalBest: { paraIndex: number; sent: SentenceSpan; score: number } | null = null;
    for (const candidate of fallbackPool) {
      for (const sent of candidate.sentences) {
        const sc = scoreSentenceForQuestion(
          sent,
          expWords,
          promptWords,
          answerPhrases,
          properTokens
        );
        if (sc > (globalBest?.score ?? 0)) {
          globalBest = { paraIndex: candidate.para.index, sent, score: sc };
        }
      }
    }

    if (globalBest && globalBest.score >= 3.5) {
      spans.push({
        questionId: detail.questionId,
        questionNumber: detail.number,
        paragraphIndex: globalBest.paraIndex,
        startOffset: globalBest.sent.start,
        endOffset: globalBest.sent.end,
        matchedBy: answerPhrases.some((a) => globalBest!.sent.norm.includes(a))
          ? "answer_text"
          : "sentence_score",
        sectionLabel: hints?.label || undefined,
        ...spanMeta,
      });
      continue;
    }

    // Final fallback: locateEvidenceParagraph first sentence
    const fallbackPara = locateEvidenceParagraph(
      paragraphs,
      detail.sectionRef,
      detail.acceptedAnswers
    );
    if (fallbackPara) {
      const targetPara = byParagraphIndex.get(fallbackPara.paragraphIndex);
      const firstSent = targetPara?.sentences[0];
      if (targetPara && firstSent) {
        spans.push({
          questionId: detail.questionId,
          questionNumber: detail.number,
          paragraphIndex: targetPara.para.index,
          startOffset: firstSent.start,
          endOffset: firstSent.end,
          matchedBy: "paragraph_fallback",
          sectionLabel: fallbackPara.label,
          ...spanMeta,
        });
      }
    }
  }

  return spans;
}

const STRUCTURED_LEAD_QUOTE_VI_RE =
  /^(?:Ở\s+(đoạn(?:\s+văn)?\s+[A-Z0-9]+),\s*)?(?:bài\s+(?:viết|đọc)|(đoạn(?:\s+văn)?\s+[A-Z0-9]+))\s+(?:nêu|cho\s+biết|đề\s+cập|nói)\s*(?:“([^”]{8,})”|"([^"]{8,})")\.?\s*([\s\S]*)$/i;

const STRUCTURED_LEAD_QUOTE_EN_RE =
  /^(?:In\s+(paragraph\s+[A-Z0-9]+),\s*)?(?:the\s+passage|the\s+text|(paragraph\s+[A-Z0-9]+))\s+(?:says|states|notes|mentions)\s*(?:“([^”]{8,})”|"([^"]{8,})")\.?\s*([\s\S]*)$/i;

export interface StructuredReviewExplanation {
  paragraphLabel?: string;
  quote?: string;
  reasoning: string;
}

/**
 * Cleans review explanations while ALWAYS preserving the full passage evidence quote
 * and paragraph reference (so follow-up sentences like "Chi tiết trên trái với..."
 * or "Chi tiết này chưa đủ..." never lose their antecedent).
 * Only strips redundant word-limit boilerplate and normalizes empty "…" placeholders.
 */
export function condenseReviewExplanation(
  rawExplanation: string,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _hasMatchedInlineQuote = false
): string {
  const trimmed = rawExplanation.trim();
  if (!trimmed) return "";

  let next = trimmed;

  // Strip redundant word-limit boilerplate already shown in the group header
  next = next
    .replace(/\s*(?:Giới hạn của đề là|The limit is)\s*[“"][^”"]+[”"]\.?\s*$/i, "")
    .trim();

  // Fix awkward empty prompt placeholder in diagram/summary completion explanations
  next = next
    .replace(
      /Câu\s*[“"]\s*(?:…|\.{3})\s*[”"]\s*cần\s+chi\s+tiết\s+([^.]+)\.?/gi,
      "Đáp án cần điền là “$1”."
    )
    .replace(
      /The\s+detail\s+needed\s+for\s*[“"]\s*(?:…|\.{3})\s*[”"]\s*is\s+([^.]+)\.?/gi,
      "The required answer is “$1”."
    )
    .trim();

  return next || trimmed;
}

/**
 * Splits structured explanations of the form:
 *   "Ở đoạn văn 8, bài viết nêu “<quote>”. <reasoning>"
 *   "In paragraph 8, the passage says “<quote>”. <reasoning>"
 * into an explicit evidence quote + reasoning so the UI can display the evidence
 * prominently above the explanation without deleting any context.
 */
const STRUCTURED_MARKDOWN_EVIDENCE_RE =
  /^[ \t]*[-•]\s*(?:Tìm trong|(?:Found|Located)\s+in)\s+\*{0,2}([^*:\n]+?)\*{0,2}\s*:\s*[“"]([^”"\n]+)[”"]\s*$/im;

export function parseStructuredExplanation(
  explanation: string
): StructuredReviewExplanation {
  const trimmed = explanation.trim();
  if (!trimmed) return { reasoning: "" };

  const viMatch = trimmed.match(STRUCTURED_LEAD_QUOTE_VI_RE);
  if (viMatch) {
    const rawPara = (viMatch[1] || viMatch[2] || "").trim();
    const paragraphLabel = rawPara
      ? rawPara.charAt(0).toUpperCase() + rawPara.slice(1)
      : undefined;
    const quote = (viMatch[3] || viMatch[4] || "").trim();
    const reasoning = (viMatch[5] || "").trim();
    return { paragraphLabel, quote, reasoning };
  }

  const enMatch = trimmed.match(STRUCTURED_LEAD_QUOTE_EN_RE);
  if (enMatch) {
    const rawPara = (enMatch[1] || enMatch[2] || "").trim();
    const paragraphLabel = rawPara
      ? rawPara.charAt(0).toUpperCase() + rawPara.slice(1)
      : undefined;
    const quote = (enMatch[3] || enMatch[4] || "").trim();
    const reasoning = (enMatch[5] || "").trim();
    return { paragraphLabel, quote, reasoning };
  }

  const mdMatch = trimmed.match(STRUCTURED_MARKDOWN_EVIDENCE_RE);
  if (mdMatch) {
    const rawPara = (mdMatch[1] || "").trim();
    const paragraphLabel = rawPara
      ? rawPara.charAt(0).toUpperCase() + rawPara.slice(1)
      : undefined;
    const quote = (mdMatch[2] || "").replace(/\*\*/g, "").trim();
    const reasoning = trimmed
      .replace(STRUCTURED_MARKDOWN_EVIDENCE_RE, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return { paragraphLabel, quote, reasoning };
  }

  return { reasoning: trimmed };
}
