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

  if (ref) {
    const refRegex = new RegExp(`\\b${escapeRegex(ref)}\\b`, "i");

    // 1. Direct heading/start-of-paragraph match (handles "Notice 1", "Guide 2", "Document 1", "Paragraph A", "Text 1")
    for (const para of paragraphs) {
      const firstLine = para.text.split("\n")[0]?.trim() ?? "";
      if (refRegex.test(firstLine)) {
        return {
          paragraphIndex: para.index,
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
        return {
          paragraphIndex: bySubHeading.index,
          matchedBy: "heading",
          label: ref,
        };
      }
      const bySubLabel = paragraphs.find((p) => p.label === subLabel);
      if (bySubLabel) {
        return {
          paragraphIndex: bySubLabel.index,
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
        return {
          paragraphIndex: byLabel.index,
          matchedBy: "label",
          label: ref,
        };
      }
      const bodyStartRegex = new RegExp(
        `^(?:Paragraph|Section)?\\s*${targetLetter}(?:[.:)\\-—\\s]|$)`,
        "i"
      );
      const byBody = paragraphs.find((p) => bodyStartRegex.test(p.text.trim()));
      if (byBody) {
        return {
          paragraphIndex: byBody.index,
          matchedBy: "label",
          label: ref,
        };
      }
    }

    // 4. Anywhere in paragraph text for multi-word titles like "Notice 2", "Guide 1"
    const byContains = paragraphs.find((p) => refRegex.test(p.text));
    if (byContains) {
      return {
        paragraphIndex: byContains.index,
        matchedBy: "heading",
        label: ref,
      };
    }

    // 5. Numeric 1-based paragraph reference ("Paragraph 3", "Para 2")
    const numMatch = ref.match(/^(?:Paragraph|Para|Section)\s+(\d+)\b/i);
    if (numMatch) {
      const num = Number.parseInt(numMatch[1], 10);
      const bodyParas = paragraphs.filter(
        (p) => p.kind !== "passage-title" && p.kind !== "heading"
      );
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

function extractQuotedPassages(expEn?: string, expVi?: string): string[] {
  const quotes: string[] = [];
  const seen = new Set<string>();
  // Single-quote matcher allows intra-word apostrophes (e.g. `don't`, `it's`) without terminating early
  const singleQuoteRe =
    /(?<![A-Za-z0-9])[‘']((?:[^’'\n]|(?<=[A-Za-z0-9])[’'](?=[A-Za-z0-9])){16,})[’'](?![A-Za-z0-9])/g;
  for (const exp of [expEn, expVi]) {
    if (!exp) continue;
    for (const m of exp.matchAll(/[“"]([^”"]{10,})[”"]/g)) {
      const q = m[1].trim();
      const key = normAlnum(q);
      if (key.length >= 10 && !seen.has(key)) {
        seen.add(key);
        quotes.push(q);
      }
    }
    for (const m of exp.matchAll(singleQuoteRe)) {
      const q = m[1].trim();
      const key = normAlnum(q);
      if (key.length >= 16 && !seen.has(key)) {
        seen.add(key);
        quotes.push(q);
      }
    }
  }
  // Prefer longer quotes first so full passage quotes beat short claim snippets
  return quotes.sort((a, b) => b.length - a.length);
}

interface ParagraphHint {
  paragraphIndex: number;
  label: string;
}

function extractParagraphHint(
  paragraphs: PassageParagraph[],
  detail: EvidenceQuestionInput
): ParagraphHint | null {
  if (detail.sectionRef) {
    const loc = locateEvidenceParagraph(paragraphs, detail.sectionRef);
    if (loc) return { paragraphIndex: loc.paragraphIndex, label: loc.label };
  }

  const bodyParas = paragraphs.filter(
    (p) => p.kind !== "passage-title" && p.kind !== "heading"
  );

  for (const exp of [detail.explanation_en, detail.explanation_vi]) {
    if (!exp) continue;
    const explicitMatch =
      exp.match(/\b(?:in\s+)?(paragraph|section|para)\s+([A-Z]|\d+)\b/i) ??
      exp.match(/(?:ở\s+)?đoạn(?:\s+văn)?\s+([A-Z]|\d+)\b/i);
    if (explicitMatch) {
      const token = (explicitMatch[2] ?? explicitMatch[1]).toUpperCase();
      const refStr = `Paragraph ${token}`;
      const loc = locateEvidenceParagraph(paragraphs, refStr);
      if (loc) {
        return {
          paragraphIndex: loc.paragraphIndex,
          label: /^\d+$/.test(token) ? `Đoạn ${token}` : `Paragraph ${token}`,
        };
      }
    }

    if (
      /\b(?:first|opening)\s+paragraph\b/i.test(exp) ||
      /đoạn\s+(?:đầu(?:\s+tiên)?|mở\s+đầu)/i.test(exp)
    ) {
      const first = bodyParas[0] ?? paragraphs[0];
      if (first) return { paragraphIndex: first.index, label: "Paragraph 1" };
    }

    if (
      /\b(?:final|last|concluding)\s+paragraph\b/i.test(exp) ||
      /đoạn\s+cuối(?:\s+cùng)?/i.test(exp)
    ) {
      const last = bodyParas[bodyParas.length - 1] ?? paragraphs[paragraphs.length - 1];
      if (last) {
        return {
          paragraphIndex: last.index,
          label: `Paragraph ${bodyParas.length || paragraphs.length}`,
        };
      }
    }
  }

  return null;
}

function findQuoteInIndexedParagraph(
  indexed: IndexedParagraph,
  quote: string
): { startOffset: number; endOffset: number; matchedBy: "quote" | "quote_fuzzy" } | null {
  const qNorm = normAlnum(quote);
  if (qNorm.length < 10) return null;

  // 1a. Exact normalized substring match
  const pos = indexed.index.norm.indexOf(qNorm);
  if (pos >= 0) {
    const rawStart = indexed.index.toOrig[pos];
    const rawEnd = indexed.index.toOrig[pos + qNorm.length - 1] + 1;
    const { startOffset, endOffset } = snapOffsetsToWordBoundaries(
      indexed.plainText,
      rawStart,
      rawEnd
    );
    if (endOffset > startOffset) {
      return { startOffset, endOffset, matchedBy: "quote" };
    }
  }

  // 1b. Ellipsis-split match ("part A ... part B")
  if (quote.includes("...") || quote.includes("…")) {
    const parts = quote
      .split(/\.{3}|…/)
      .map(normAlnum)
      .filter((p) => p.length >= 10);
    if (parts.length > 0) {
      let firstStart = -1;
      let lastEnd = -1;
      for (const part of parts) {
        const pIdx = indexed.index.norm.indexOf(part);
        if (pIdx >= 0) {
          const s = indexed.index.toOrig[pIdx];
          const e = indexed.index.toOrig[pIdx + part.length - 1] + 1;
          if (firstStart < 0 || s < firstStart) firstStart = s;
          if (e > lastEnd) lastEnd = e;
        }
      }
      if (firstStart >= 0 && lastEnd > firstStart) {
        if (lastEnd - firstStart <= 650) {
          const snapped = snapOffsetsToWordBoundaries(indexed.plainText, firstStart, lastEnd);
          return { ...snapped, matchedBy: "quote" };
        }
        // Too far apart — highlight the longest matching fragment
        const longest = [...parts].sort((a, b) => b.length - a.length)[0];
        const pIdx = indexed.index.norm.indexOf(longest);
        if (pIdx >= 0) {
          const snapped = snapOffsetsToWordBoundaries(
            indexed.plainText,
            indexed.index.toOrig[pIdx],
            indexed.index.toOrig[pIdx + longest.length - 1] + 1
          );
          return {
            ...snapped,
            matchedBy: "quote",
          };
        }
      }
    }
  }

  // 1c. Fuzzy quote-to-sentence match (handles minor 1–2 word typos/omissions in quotes)
  const qWords = contentWords(quote);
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
    (item) => item.para.kind !== "passage-title" && item.para.kind !== "heading"
  );
  const searchPool = bodyIndexed.length > 0 ? bodyIndexed : indexed;

  const spans: PassageEvidenceSpan[] = [];

  for (const detail of details) {
    const isNotGiven =
      (detail.type === "tfng" || detail.type === "ynng") &&
      detail.acceptedAnswers.some((ans) => /^not\s*given$/i.test(ans.trim()));
    const spanMeta = {
      isCorrect: detail.isCorrect,
      isNotGiven: isNotGiven || undefined,
    };
    const hint = extractParagraphHint(paragraphs, detail);
    const orderedPool = hint && byParagraphIndex.has(hint.paragraphIndex)
      ? [
          byParagraphIndex.get(hint.paragraphIndex)!,
          ...searchPool.filter((p) => p.para.index !== hint.paragraphIndex),
        ]
      : searchPool;

    // Tier 1: Direct or fuzzy match on quoted passage text inside explanation_en / explanation_vi
    const quotes = extractQuotedPassages(detail.explanation_en, detail.explanation_vi);
    let resolved: PassageEvidenceSpan | null = null;
    for (const quote of quotes) {
      for (const candidate of orderedPool) {
        const hit = findQuoteInIndexedParagraph(candidate, quote);
        if (hit) {
          resolved = {
            questionId: detail.questionId,
            questionNumber: detail.number,
            paragraphIndex: candidate.para.index,
            startOffset: hit.startOffset,
            endOffset: hit.endOffset,
            matchedBy: hit.matchedBy,
            sectionLabel: hint?.label,
            ...spanMeta,
          };
          break;
        }
      }
      if (resolved) break;
    }

    if (resolved) {
      spans.push(resolved);
      continue;
    }

    const answerPhrases = significantAnswerPhrases(detail.acceptedAnswers);
    const expText = `${detail.explanation_en ?? ""} ${detail.explanation_vi ?? ""}`;
    const expWords = contentWords(expText);
    const promptWords = contentWords(detail.prompt ?? "");
    const properTokens = extractProperOrNumericTokens(`${expText} ${detail.prompt ?? ""}`);

    // Tier 2: Referenced paragraph + highest-scoring key sentence(s)
    if (hint && byParagraphIndex.has(hint.paragraphIndex)) {
      const targetPara = byParagraphIndex.get(hint.paragraphIndex)!;
      if (targetPara.sentences.length > 0) {
        let bestIdx = 0;
        let bestScore = -1;
        const scores = targetPara.sentences.map((s) =>
          scoreSentenceForQuestion(s, expWords, promptWords, answerPhrases, properTokens)
        );
        for (let i = 0; i < scores.length; i++) {
          if (scores[i] > bestScore) {
            bestScore = scores[i];
            bestIdx = i;
          }
        }
        const bestSent = targetPara.sentences[bestIdx];
        const startOffset = bestSent.start;
        let endOffset = bestSent.end;
        // Include an immediately adjacent sentence only if it also carries strong evidence
        if (
          bestScore >= 3 &&
          bestIdx + 1 < targetPara.sentences.length &&
          scores[bestIdx + 1] >= bestScore * 0.65 &&
          targetPara.sentences[bestIdx + 1].end - startOffset <= 450
        ) {
          endOffset = targetPara.sentences[bestIdx + 1].end;
        }
        spans.push({
          questionId: detail.questionId,
          questionNumber: detail.number,
          paragraphIndex: targetPara.para.index,
          startOffset,
          endOffset,
          matchedBy: bestScore > 0 ? "sentence_score" : "paragraph_fallback",
          sectionLabel: hint.label,
          ...spanMeta,
        });
        continue;
      }
    }

    // Tier 3: Global sentence scoring across body paragraphs (or answer text match)
    let globalBest: { paraIndex: number; sent: SentenceSpan; score: number } | null = null;
    for (const candidate of searchPool) {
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
        sectionLabel: hint?.label,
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
