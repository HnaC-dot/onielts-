import type {
  BandConversionRow,
  IeltsTest,
  QuestionGroup,
  QuestionType,
  QuestionWordLimit,
  TestQuestion,
  TestSection,
} from "./types";
import { listeningSectionContentStart, listeningGroupStarts, resolveQuestionListeningEvidence } from "./listening/playback";
import { convertRawToBand } from "./band-calculator";
import { exceedsCombinedWordLimit, normalizeSectionToGroups } from "./test-groups";

export interface QuestionGradeDetail {
  questionId: string;
  number: number;
  type: QuestionType;
  userAnswer: string;
  acceptedAnswers: string[];
  isCorrect: boolean;
  /** True when a completion / short-answer response exceeded the IELTS word/number limit. */
  wordLimitExceeded?: boolean;
  explanation_vi: string;
  explanation_en: string;
  sectionRef?: string;
  sectionId?: string;
  evidence?: TestQuestion["evidence"];
  distractors?: TestQuestion["distractors"];
}

export interface GradedTestResult {
  rawScore: number;
  maxScore: number;
  accuracyPercent: number;
  isFullIeltsTest: boolean;
  /**
   * Official IELTS Band score (0.0–9.0) is ONLY assigned on full 40-question tests.
   * For shorter practice sprints (< 40 questions), bandScore is null so learners
   * are never misled by inflated Band 9.0 scores from tiny question sets.
   */
  bandScore: number | null;
  breakdownByType: Record<string, { correct: number; total: number }>;
  details: QuestionGradeDetail[];
  listeningSections?: Pick<TestSection, "id" | "transcript" | "audioScript">[];
  breakdownByPart?: { sectionId: string; title: string; correct: number; total: number }[];
  /** Elapsed seconds spent per section/passage (Reading/Listening time analytics). */
  sectionDurations?: Record<string, number>;
}

export interface AnswerCheckOptions {
  exactText?: boolean;
  wordLimit?: QuestionWordLimit;
  allowNumberWordEquivalence?: boolean;
  hasAnswerBank?: boolean;
}

const COMPLETION_WORD_LIMIT_TYPES = new Set<QuestionType>([
  "sentence_completion",
  "summary_completion",
  "table_completion",
  "note_completion",
  "flowchart_completion",
  "short_answer",
  "map_labelling",
]);

const PREFIX_MATCH_TYPES = new Set<QuestionType>([
  "mcq",
  "mcq_multi",
  "matching_headings",
  "matching_info",
  "matching_features",
  "matching_sentence_endings",
]);

function looksLikeLabelledOption(raw: string): boolean {
  return /^(?:[A-Za-z]|[ivxlcdm]{1,5})[.):-]\s+\S/i.test(raw.trim());
}

const NUMERIC_TOKEN_REGEX =
  /^(?:[$£€¥+-]?\d[\d,./:%-]*(?:st|nd|rd|th)?|(?:1\d|20)?\d0s)$/i;

const UNITS_MAP: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS_MAP: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const ORDINAL_UNIT_MAP: Record<string, { value: number; suffix: string }> = {
  first: { value: 1, suffix: "st" },
  second: { value: 2, suffix: "nd" },
  third: { value: 3, suffix: "rd" },
  fourth: { value: 4, suffix: "th" },
  fifth: { value: 5, suffix: "th" },
  sixth: { value: 6, suffix: "th" },
  seventh: { value: 7, suffix: "th" },
  eighth: { value: 8, suffix: "th" },
  ninth: { value: 9, suffix: "th" },
};

const ORDINAL_MAP: Record<string, string> = {
  first: "1st",
  second: "2nd",
  third: "3rd",
  fourth: "4th",
  fifth: "5th",
  sixth: "6th",
  seventh: "7th",
  eighth: "8th",
  ninth: "9th",
  tenth: "10th",
  eleventh: "11th",
  twelfth: "12th",
  thirteenth: "13th",
  fourteenth: "14th",
  fifteenth: "15th",
  sixteenth: "16th",
  seventeenth: "17th",
  eighteenth: "18th",
  nineteenth: "19th",
  twentieth: "20th",
  thirtieth: "30th",
};

const WRITTEN_NUMBER_CORE_SET = new Set<string>([
  ...Object.keys(UNITS_MAP),
  ...Object.keys(TENS_MAP),
  ...Object.keys(ORDINAL_MAP),
  "hundred",
  "thousand",
  "million",
]);

const NUMBER_WORD_SET = new Set<string>([
  ...WRITTEN_NUMBER_CORE_SET,
  "and",
]);

/**
 * Normalizes an answer string for comparison:
 * - Case-insensitive, trimmed, extra whitespace collapsed
 * - Hyphens and dashes treated as spaces so "well-known" matches "well known"
 * - Strips standard punctuation
 */
export function normalizeAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[-–—]/g, " ")
    .replace(/[.,!?;:'"()]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Expands acceptable answer variants such as `"colour / color"`, `"A | B"`,
 * optional parenthetical words `"(the) library"` -> `["the library", "library"]`,
 * or `"10 / ten"`, while preserving dates & fractions like `"12/05"` or `"24/7"`.
 */
export function expandAcceptedAnswerVariants(acceptedAnswers: string[]): string[] {
  const expanded: string[] = [];

  const pushWithOptionalParens = (token: string) => {
    const t = token.trim();
    if (!t) return;
    expanded.push(t);
    // Support IELTS optional word keys like "(the) library" or "library (hall)"
    if (/\([^)]+\)/.test(t)) {
      const withoutParens = t.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
      const withInnerText = t.replace(/[()]/g, "").replace(/\s+/g, " ").trim();
      if (withoutParens && withoutParens !== t) expanded.push(withoutParens);
      if (withInnerText && withInnerText !== t) expanded.push(withInnerText);
    }
  };

  for (const raw of acceptedAnswers) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    // Pipe-separated variants ("A | B")
    if (trimmed.includes("|")) {
      const pipeParts = trimmed
        .split(/\s*\|\s*/)
        .map((p) => p.trim())
        .filter(Boolean);
      if (pipeParts.length >= 2) {
        for (const p of pipeParts) pushWithOptionalParens(p);
        continue;
      }
    }

    if (trimmed.includes("/")) {
      const parts = trimmed
        .split(/\s*\/\s*/)
        .map((p) => p.trim())
        .filter(Boolean);

      // Preserve date/fraction/ratio tokens like "12/05" or "24/7" (pure digits without spaces around '/')
      const looksLikeNumericSlash =
        !/\s\/\s/.test(trimmed) &&
        parts.length >= 2 &&
        parts.every((p) => /^\d+$/.test(p));

      if (!looksLikeNumericSlash && parts.length >= 2) {
        for (const p of parts) pushWithOptionalParens(p);
        continue;
      }
    }

    pushWithOptionalParens(trimmed);
  }
  return Array.from(new Set(expanded));
}

/**
 * Converts English written numbers inside a normalized string into canonical digits
 * (e.g. `"ten"` -> `"10"`, `"twenty five"` -> `"25"`, `"one hundred"` -> `"100"`,
 * `"first"` -> `"1st"`, `"twenty first"` -> `"21st"`, `"two million"` -> `"2000000"`).
 * Preserves non-numeric `"and"` and avoids summing unrelated adjacent numbers.
 */
export function canonicalizeNumberWords(normText: string): string {
  const tokens = normText.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return "";

  const out: string[] = [];
  let i = 0;

  while (i < tokens.length) {
    const tok = tokens[i];

    // Compound ordinals like "twenty first" -> "21st", "thirty first" -> "31st"
    if (tok in TENS_MAP && i + 1 < tokens.length && tokens[i + 1] in ORDINAL_UNIT_MAP) {
      const ord = ORDINAL_UNIT_MAP[tokens[i + 1]];
      out.push(`${TENS_MAP[tok] + ord.value}${ord.suffix}`);
      i += 2;
      continue;
    }

    if (ORDINAL_MAP[tok]) {
      out.push(ORDINAL_MAP[tok]);
      i += 1;
      continue;
    }

    const isArticleScale =
      tok === "a" &&
      i + 1 < tokens.length &&
      (tokens[i + 1] === "hundred" || tokens[i + 1] === "thousand" || tokens[i + 1] === "million");
    const isDigitScale =
      /^\d+$/.test(tok) &&
      i + 1 < tokens.length &&
      (tokens[i + 1] === "hundred" || tokens[i + 1] === "thousand" || tokens[i + 1] === "million");

    if (tok in UNITS_MAP || tok in TENS_MAP || isArticleScale || isDigitScale) {
      let total = 0;
      let current = 0;
      let j = i;
      let lastKind: "none" | "unit" | "teen" | "ten" | "hundred" | "thousand" | "million" = "none";

      if (isArticleScale) {
        current = 1;
        lastKind = "unit";
        j = i + 1;
      } else if (isDigitScale) {
        current = Number(tok);
        lastKind = "unit";
        j = i + 1;
      }

      while (j < tokens.length) {
        const w = tokens[j];
        if (w === "and") {
          const next = tokens[j + 1];
          const canBridge =
            (lastKind === "hundred" || lastKind === "thousand" || lastKind === "million") &&
            next !== undefined &&
            (next in UNITS_MAP || next in TENS_MAP);
          if (!canBridge) break;
          j += 1;
          continue;
        }
        if (w in UNITS_MAP) {
          const val = UNITS_MAP[w];
          const canTakeUnit =
            lastKind === "none" ||
            lastKind === "hundred" ||
            lastKind === "thousand" ||
            lastKind === "million" ||
            (lastKind === "ten" && val >= 1 && val <= 9);
          if (!canTakeUnit) break;
          current += val;
          lastKind = val >= 10 ? "teen" : "unit";
          j += 1;
        } else if (w in TENS_MAP) {
          const canTakeTen =
            lastKind === "none" ||
            lastKind === "hundred" ||
            lastKind === "thousand" ||
            lastKind === "million";
          if (!canTakeTen) break;
          current += TENS_MAP[w];
          lastKind = "ten";
          j += 1;
        } else if (w === "hundred" && (lastKind === "unit" || lastKind === "teen" || lastKind === "ten")) {
          current = (current || 1) * 100;
          lastKind = "hundred";
          j += 1;
        } else if (
          w === "thousand" &&
          (lastKind === "unit" || lastKind === "teen" || lastKind === "ten" || lastKind === "hundred")
        ) {
          total += (current || 1) * 1000;
          current = 0;
          lastKind = "thousand";
          j += 1;
        } else if (
          w === "million" &&
          (lastKind === "unit" || lastKind === "teen" || lastKind === "ten" || lastKind === "hundred")
        ) {
          total += (current || 1) * 1_000_000;
          current = 0;
          lastKind = "million";
          j += 1;
        } else {
          break;
        }
      }

      out.push(String(total + current));
      i = j;
      continue;
    }

    out.push(tok);
    i += 1;
  }

  return out.join(" ");
}

function isWrittenNumberToken(rawToken: string): boolean {
  const parts = rawToken
    .toLowerCase()
    .replace(/[.,!?]+$/, "")
    .split(/[-–—]/)
    .filter(Boolean);
  return (
    parts.length > 0 &&
    parts.every((p) => NUMBER_WORD_SET.has(p)) &&
    parts.some((p) => WRITTEN_NUMBER_CORE_SET.has(p))
  );
}

/**
 * Enforces official IELTS word/number limits on free-text completion / short-answer responses.
 * Hyphenated compounds (e.g. `"well-known"`) count as 1 word per official IELTS rules.
 */
export function doesAnswerExceedWordLimit(
  rawAnswer: string,
  wordLimit: QuestionWordLimit | undefined,
  opts?: { allowNumberWordEquivalence?: boolean }
): boolean {
  if (!wordLimit) return false;
  const trimmed = rawAnswer.trim();
  if (!trimmed) return false;

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const totalWords = tokens.length;

  const isNumericOrAllowedWord = (tok: string): boolean => {
    const clean = tok.replace(/[.,!?]+$/, "");
    if (NUMERIC_TOKEN_REGEX.test(clean)) return true;
    if (opts?.allowNumberWordEquivalence && isWrittenNumberToken(clean)) {
      return true;
    }
    return false;
  };

  if (wordLimit.numberMode === "number_only" || wordLimit.maxWords === 0) {
    return !tokens.every((t) => isNumericOrAllowedWord(t));
  }

  const maxWords = wordLimit.maxWords ?? 1;
  if (wordLimit.allowNumber && wordLimit.maxNumbers !== undefined) {
    return exceedsCombinedWordLimit(tokens, maxWords, wordLimit.maxNumbers);
  }
  if (wordLimit.allowNumber) {
    let numericCount = 0;
    let nonNumericCount = 0;
    for (const tok of tokens) {
      const clean = tok.replace(/[.,!?]+$/, "");
      if (NUMERIC_TOKEN_REGEX.test(clean) || isWrittenNumberToken(clean)) {
        numericCount += 1;
      } else {
        nonNumericCount += 1;
      }
    }
    if (nonNumericCount > maxWords) {
      // Allow pure written-number equivalence (e.g. "twenty five" when allowNumberWordEquivalence=true)
      if (
        opts?.allowNumberWordEquivalence &&
        tokens.every((t) => isNumericOrAllowedWord(t))
      ) {
        return false;
      }
      return true;
    }
    return numericCount > 2 || totalWords > maxWords + 2;
  }

  if (wordLimit.numberMode === "word_only" && !wordLimit.allowNumber) {
    if (tokens.some((tok) => NUMERIC_TOKEN_REGEX.test(tok.replace(/[.,!?]+$/, "")))) {
      return true;
    }
  }

  return totalWords > maxWords;
}

export function normalizeListeningNumberFormat(answer: string): string {
  const value = answer.trim().replace(/\s+/g, " ");
  const clock = value.match(/^(?:(1[0-2]|0?[1-9])[:.]([0-5]\d)(?:\s*([ap])\.?m\.?)?|half past (one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve))$/i);
  if (clock) {
    const [, hour, minute, period, spokenHour] = clock;
    const hours = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
    return spokenHour ? `${hours.indexOf(spokenHour.toLowerCase()) + 1}:30`
      : `${Number(hour)}:${minute}${period ? ` ${period.toLowerCase()}m` : ""}`;
  }
  // Spaces in postcodes, reference codes and long digit strings are formatting.
  if (/^(?:[a-z]{1,2}\d[a-z0-9]? \d[a-z]{2}|[a-z] \d+ \d+ [a-z]{2})$/i.test(value)
    || /^(?=(?:\D*\d){7,}$)\d+(?: \d+)+$/.test(value)) {
    return value.replace(/ /g, "");
  }
  return value;
}

function extractCanonicalChoiceToken(raw: string): string {
  const norm = normalizeAnswer(raw);
  if (!norm) return "";
  // Extract leading single letter (e.g. "b electric buses" -> "b") or roman numeral (e.g. "iii overview" -> "iii")
  const letterMatch = norm.match(/^([a-z])(?:\s+|$)/);
  if (letterMatch) return letterMatch[1];
  const romanMatch = norm.match(/^([ivxlcdm]{1,5})(?:\s+|$)/);
  if (romanMatch) return romanMatch[1];
  return norm;
}

function normalizeMultiTokens(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Full prefixed choice text (e.g. "C. the potential to extract and make use of..."
  // or comma-joined "C. low pollution, E. speed") must NOT be split on prose commas or "and".
  if (/^[A-Za-z][.):-]\s+\S/.test(trimmed)) {
    const unique = new Set<string>();
    const optionChunks = trimmed.split(/[,|&/]+\s*(?=[A-Z][.):-]\s+\S)/);
    for (const chunk of optionChunks) {
      const m = chunk.trim().match(/^([A-Za-z])[.):-]\s+\S/);
      if (m) unique.add(m[1].toLowerCase());
    }
    if (unique.size > 0) return [...unique].sort();
  }

  const unique = new Set<string>();
  const parts = trimmed.split(/[,|&/]+|\band\b/i);
  for (const part of parts) {
    const token = extractCanonicalChoiceToken(part);
    if (token) unique.add(token);
  }
  return [...unique].sort();
}

export function evaluateAnswer(
  userAnswer: string,
  acceptedAnswers: string[],
  questionType?: QuestionType,
  options?: AnswerCheckOptions
): { isCorrect: boolean; wordLimitExceeded: boolean } {
  const normUser = normalizeAnswer(userAnswer);
  if (!normUser) {
    return { isCorrect: false, wordLimitExceeded: false };
  }

  // Enforce IELTS word limit on free-text completion & short-answer questions
  const shouldEnforceWordLimit =
    Boolean(options?.wordLimit) &&
    !options?.hasAnswerBank &&
    (!questionType || COMPLETION_WORD_LIMIT_TYPES.has(questionType));

  const allowListeningNumbers = options?.wordLimit?.allowNumber !== false;

  if (
    shouldEnforceWordLimit &&
    doesAnswerExceedWordLimit(
      options?.exactText && allowListeningNumbers
        ? normalizeListeningNumberFormat(userAnswer)
        : userAnswer,
      options?.wordLimit,
      {
        allowNumberWordEquivalence:
          options?.allowNumberWordEquivalence ?? allowListeningNumbers,
      }
    )
  ) {
    return { isCorrect: false, wordLimitExceeded: true };
  }

  if (options?.exactText) {
    const normalize = (value: string) => {
      const cleaned = value
        .trim()
        .replace(/\.+$/, "")
        .trim()
        .toLowerCase()
        .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
        .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
        // MASTER-069: Accept hyphenated/space variants after raw word-limit check
        .replace(/[-–—]/g, " ")
        .replace(/\s+/g, " ");
      return allowListeningNumbers ? normalizeListeningNumberFormat(cleaned) : cleaned;
    };
    const compactAlnumCode = (value: string): string | null => {
      const compact = value.replace(/\s+/g, "");
      if (
        compact.length >= 3 &&
        compact.length <= 16 &&
        /^(?:[a-z]+\d+|\d+[a-z]+)[a-z0-9]*$/i.test(compact) &&
        /^[a-z0-9]+(?:\s+[a-z0-9]+)*$/i.test(value)
      ) {
        return compact;
      }
      return null;
    };
    const exactUser = normalize(userAnswer);
    const exactUserCode = compactAlnumCode(exactUser);
    const useNumEquiv =
      allowListeningNumbers && options.allowNumberWordEquivalence !== false;
    const exactUserNum = useNumEquiv ? canonicalizeNumberWords(exactUser) : null;
    const matched = acceptedAnswers.some((answer) => {
      const exactAcc = normalize(answer);
      if (exactAcc === exactUser) return true;
      if (exactUserCode !== null) {
        const exactAccCode = compactAlnumCode(exactAcc);
        if (exactAccCode !== null && exactAccCode === exactUserCode) return true;
      }
      if (
        exactUserNum !== null &&
        exactUserNum === canonicalizeNumberWords(exactAcc)
      ) {
        return true;
      }
      return false;
    });
    return { isCorrect: matched, wordLimitExceeded: false };
  }

  if (questionType === "mcq_multi") {
    const userTokens = normalizeMultiTokens(userAnswer);
    if (userTokens.length === 0) {
      return { isCorrect: false, wordLimitExceeded: false };
    }
    const userSig = userTokens.join(",");
    // MASTER-080: Handle single-question mcq_multi stored as split letters ["A", "C"]
    const isSplitSingleLetters =
      acceptedAnswers.length > 1 &&
      acceptedAnswers.every((acc) => /^[a-z]$/i.test(acc.trim()));
    if (isSplitSingleLetters) {
      const combinedSig = normalizeMultiTokens(acceptedAnswers.join(",")).join(",");
      return { isCorrect: combinedSig.length > 0 && combinedSig === userSig, wordLimitExceeded: false };
    }
    const matched = acceptedAnswers.some((acc) => {
      const accTokens = normalizeMultiTokens(acc);
      return accTokens.length > 0 && accTokens.join(",") === userSig;
    });
    return { isCorrect: matched, wordLimitExceeded: false };
  }

  const variants = expandAcceptedAnswerVariants(acceptedAnswers);
  const userNumCanonical = options?.allowNumberWordEquivalence
    ? canonicalizeNumberWords(normUser)
    : null;

  const allowPrefixMatch =
    Boolean(options?.hasAnswerBank) ||
    !questionType ||
    PREFIX_MATCH_TYPES.has(questionType);

  const matched = variants.some((acc) => {
    const normAcc = normalizeAnswer(acc);
    if (!normAcc) return false;
    if (normUser === normAcc) return true;

    // Configurable number-word equivalence ("10" <-> "ten", "first" <-> "1st")
    if (
      userNumCanonical !== null &&
      userNumCanonical === canonicalizeNumberWords(normAcc)
    ) {
      return true;
    }

    // Bidirectional letter / roman-numeral prefix matching ONLY for MCQ, Matching & Word Bank
    // (never for free-text completion/short_answer, preventing 'a'/'j'/'did'/'mid'/'3' false positives)
    if (allowPrefixMatch) {
      if (normAcc.length === 1 && normUser.startsWith(`${normAcc} `)) return true;
      if (/^[ivxlcdm]{1,5}$/.test(normAcc) && normUser.startsWith(`${normAcc} `)) {
        return true;
      }
      const allowReversePrefix =
        Boolean(options?.hasAnswerBank) ||
        (questionType ? PREFIX_MATCH_TYPES.has(questionType) : looksLikeLabelledOption(acc));
      if (allowReversePrefix) {
        if (normUser.length === 1 && normAcc.startsWith(`${normUser} `)) return true;
        if (/^[ivxlcdm]{1,5}$/.test(normUser) && normAcc.startsWith(`${normUser} `)) {
          return true;
        }
      }
    }

    return false;
  });

  return { isCorrect: matched, wordLimitExceeded: false };
}

export function isAnswerCorrect(
  userAnswer: string,
  acceptedAnswers: string[],
  questionType?: QuestionType,
  options?: AnswerCheckOptions
): boolean {
  return evaluateAnswer(userAnswer, acceptedAnswers, questionType, options).isCorrect;
}

/**
 * Strips all answer keys, bilingual explanations, and passage evidence references
 * before serializing a test into a client component (prevents answer leakage via DevTools/SSR HTML).
 * Also converts legacy sections into normalized `QuestionGroup[]` at read time without mutating DB data.
 */
export function sanitizeTestForClient(test: IeltsTest): IeltsTest {
  const { listeningImport: _import, ...publicTest } = test;
  void _import;
  return {
    ...publicTest,
    sections: test.sections.map((section) => {
      const groups = normalizeSectionToGroups(section);
      const start = listeningSectionContentStart(section);
      return {
        ...section,
        ...(test.skill === "listening" ? {
          audioGroupStarts: listeningGroupStarts(section, groups),
          audioContentStart: start,
        } : {}),
        ...(test.skill === "listening"
          ? { transcript: undefined, audioScript: undefined }
          : {}),
        groups,
        questions: section.questions.map((q) => ({
          id: q.id,
          number: q.number,
          type: q.type,
          listeningType: q.listeningType,
          prompt: q.prompt,
          options: q.options,
          correctAnswers: [],
          explanation_vi: "",
          explanation_en: "",
          sectionRef: undefined,
          groupId: q.groupId,
        })),
      };
    }),
  };
}

/**
 * Scores a multi-number `mcq_multi` group (e.g. Questions 19–20: "Choose TWO letters")
 * as an unordered set:
 * - Correct answers in any order receive full credit (e.g. D, B == B, D -> 2/2).
 * - Duplicate submissions of the same choice only earn credit once (B, B -> 1/2).
 * - Submitting more distinct choices than `maxSelections` (tampered API) receives 0 credit.
 */
function gradeMultiNumberMcqGroup(
  group: QuestionGroup,
  groupQuestions: TestQuestion[],
  answers: Record<string, string>
): Map<string, boolean> {
  const result = new Map<string, boolean>();
  const maxSelections = Math.max(
    1,
    group.maxSelections ?? groupQuestions.length
  );

  // Build deduplicated expected choice pool across all questions in the group
  const expectedPool = new Set<string>();
  for (const q of groupQuestions) {
    for (const acc of q.correctAnswers) {
      for (const tok of normalizeMultiTokens(acc)) {
        expectedPool.add(tok);
      }
    }
  }

  // Collect all submitted tokens per slot and total distinct tokens across the group
  const slotTokens = groupQuestions.map((q) =>
    normalizeMultiTokens(answers[q.id] ?? "")
  );
  const allSubmittedUnique = new Set<string>();
  for (const list of slotTokens) {
    for (const tok of list) {
      allSubmittedUnique.add(tok);
    }
  }

  // Guard against brute-force over-submission (e.g. putting "A,B,C,D,E" into slots)
  if (allSubmittedUnique.size > maxSelections) {
    for (const q of groupQuestions) {
      result.set(q.id, false);
    }
    return result;
  }

  // MASTER-080: Symmetric order-independent scoring across multi-question mcq_multi groups.
  // Each unique expected choice present in the union of submitted tokens earns exactly 1 point
  // regardless of slot ordering or packing (while total distinct tokens <= maxSelections).
  const matchedTokens = Array.from(allSubmittedUnique).filter((t) =>
    expectedPool.has(t)
  );
  const targetCredits = Math.min(groupQuestions.length, matchedTokens.length);
  const remainingCredits = new Set(matchedTokens);
  let awarded = 0;

  // Pass 1: Credit slots whose single submitted token matches a remaining expected choice
  groupQuestions.forEach((q, idx) => {
    const tokens = slotTokens[idx];
    if (tokens.length === 1 && remainingCredits.has(tokens[0])) {
      remainingCredits.delete(tokens[0]);
      result.set(q.id, true);
      awarded += 1;
    } else {
      result.set(q.id, false);
    }
  });

  // Pass 2: Distribute any remaining matched tokens (e.g. packed into a multi-token slot) symmetrically
  if (awarded < targetCredits) {
    for (let idx = 0; idx < groupQuestions.length && awarded < targetCredits; idx++) {
      const q = groupQuestions[idx];
      if (result.get(q.id)) continue;
      if (slotTokens[idx].some((t) => remainingCredits.has(t))) {
        const hit = slotTokens[idx].find((t) => remainingCredits.has(t))!;
        remainingCredits.delete(hit);
        result.set(q.id, true);
        awarded += 1;
      }
    }
  }
  if (awarded < targetCredits) {
    for (let idx = 0; idx < groupQuestions.length && awarded < targetCredits; idx++) {
      const q = groupQuestions[idx];
      if (!result.get(q.id)) {
        result.set(q.id, true);
        awarded += 1;
      }
    }
  }

  return result;
}

export function gradeObjectiveTest(
  test: IeltsTest,
  answers: Record<string, string>,
  conversionTable: BandConversionRow[]
): GradedTestResult {
  const details: QuestionGradeDetail[] = [];
  const breakdownByType: Record<string, { correct: number; total: number }> = {};
  let rawScore = 0;
  let maxScore = 0;

  for (const section of test.sections) {
    const groups = normalizeSectionToGroups(section);
    const groupByQuestionId = new Map<string, QuestionGroup>();
    const multiGroupScores = new Map<string, boolean>();
    const qById = new Map(section.questions.map((q) => [q.id, q]));

    for (const group of groups) {
      for (const qId of group.questionIds) {
        groupByQuestionId.set(qId, group);
      }
      if (group.type === "mcq_multi" && group.questionIds.length > 1) {
        const memberQuestions = group.questionIds
          .map((id) => qById.get(id))
          .filter((q): q is TestQuestion => Boolean(q));
        const groupScores = gradeMultiNumberMcqGroup(
          group,
          memberQuestions,
          answers
        );
        groupScores.forEach((val, key) => multiGroupScores.set(key, val));
      }
    }

    for (const q of section.questions) {
      maxScore += 1;
      const userAns = answers[q.id] ?? "";
      const parentGroup = groupByQuestionId.get(q.id);

      let correct = false;
      let wordLimitExceeded = false;

      if (multiGroupScores.has(q.id)) {
        correct = Boolean(multiGroupScores.get(q.id));
      } else {
        const evalRes = evaluateAnswer(userAns, q.correctAnswers, q.type, {
          exactText: Boolean(test.listening && COMPLETION_WORD_LIMIT_TYPES.has(q.type) &&
            !parentGroup?.answerBank?.length && !q.options?.length),
          wordLimit: parentGroup?.wordLimit,
          allowNumberWordEquivalence: parentGroup?.allowNumberWordEquivalence,
          hasAnswerBank: Boolean(parentGroup?.answerBank?.length || (test.listening && q.options?.length)),
        });
        correct = evalRes.isCorrect;
        wordLimitExceeded = evalRes.wordLimitExceeded;
      }

      if (correct) rawScore += 1;

      const breakdownType = test.skill === "listening" ? q.listeningType ?? q.type : q.type;
      breakdownByType[breakdownType] ??= { correct: 0, total: 0 };
      breakdownByType[breakdownType].total += 1;
      if (correct) breakdownByType[breakdownType].correct += 1;

      const detail: QuestionGradeDetail = {
        questionId: q.id,
        number: q.number,
        type: q.type,
        userAnswer: userAns,
        acceptedAnswers: q.correctAnswers,
        isCorrect: correct,
        explanation_vi: q.explanation_vi,
        explanation_en: q.explanation_en,
        sectionRef: q.sectionRef,
        ...(test.skill === "listening" ? {
          sectionId: section.id,
          evidence: resolveQuestionListeningEvidence(q, section.audioDuration),
          distractors: q.distractors,
        } : {}),
      };
      if (wordLimitExceeded) {
        detail.wordLimitExceeded = true;
      }
      details.push(detail);
    }
  }

  const accuracyPercent =
    maxScore > 0 ? Math.round((rawScore / maxScore) * 100) : 0;
  const isFullIeltsTest = maxScore >= 40;

  const conversionSkill =
    test.skill === "listening"
      ? "listening"
      : test.module === "general"
      ? "reading_general"
      : "reading_academic";

  const bandScore =
    isFullIeltsTest && maxScore > 0
      ? convertRawToBand(rawScore, conversionSkill, conversionTable, maxScore)
      : null;

  return {
    rawScore,
    maxScore,
    accuracyPercent,
    isFullIeltsTest,
    bandScore,
    breakdownByType,
    details,
    ...(test.skill === "listening" ? {
      listeningSections: test.sections.map(({id, transcript, audioScript}) => ({ id, transcript, audioScript })),
      breakdownByPart: test.sections.map(section => ({
        sectionId: section.id, title: section.title, total: section.questions.length,
        correct: details.filter(detail => detail.sectionId === section.id && detail.isCorrect).length,
      })),
    } : {}),
  };
}
