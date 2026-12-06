#!/usr/bin/env node
/**
 * Comprehensive Read-Only Audit & Cross-Check Script (v2)
 * Compares all 10 cleaned Engnovate IELTS Reading JSON files in /Users/paull/Downloads/read/
 * against:
 *   (1) Current Ôn IELTS Schema, Zod validators, CMS publish rules, Grader & Frontend UI
 *   (2) Existing Ôn IELTS Reading tests (254 DB archive tests + 3 repo seed tests)
 *
 * STRICTLY READ-ONLY on all test data, repo source code, and database.
 * Only writes the audit report to `--out` (default: /Users/paull/Downloads/read/diff_report.json).
 */

import fs from "node:fs";
import path from "node:path";

// =============================================================================
// CLI ARGS
// =============================================================================
function getArg(name, fallback) {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

const INPUT_DIR = getArg("input-dir", "/Users/paull/Downloads/read");
const ARCHIVES_BASE = getArg("archives-base", "/Users/paull/Downloads");
const PROJECT_ROOT = getArg("project-root", "/Users/paull/onielts-temp");
const OUT_PATH = getArg("out", path.join(INPUT_DIR, "diff_report.json"));
const OLD_DIFF_META_PATH = getArg("old-diff-meta", path.join(INPUT_DIR, "diff_report.json"));

const REPO_READING_PATH = path.join(PROJECT_ROOT, "src/lib/tests-data/reading-tests.ts");
const PUBLIC_DIAGRAMS_DIR = path.join(PROJECT_ROOT, "public/images/reading-diagrams");
const READ_LOCAL_IMAGES_DIR = path.join(INPUT_DIR, "images");
const DIAGRAM_MANIFEST_PATH = path.join(INPUT_DIR, "diagram_download_manifest.json");

// =============================================================================
// ON IELTS SCHEMA / FRONTEND CONSTANTS
// Verified from:
//   - src/lib/types.ts
//   - src/lib/test-schema.ts (questionTypeSchema, OPTION_REQUIRED_TYPES, questionWordLimitSchema, questionGroupSharedContentSchema)
//   - src/lib/test-cms-shared.ts (QUESTION_TYPE_CATALOG, OPTION_TYPES_SET, validateTestForPublish)
//   - src/lib/test-grader.ts (gradeMultiNumberMcqGroup, WORD_LIMIT_ENFORCED_TYPES)
//   - src/components/exam/question-group-renderer.tsx & annotatable-passage.tsx
// =============================================================================
const FE_QUESTION_TYPES = new Set([
  "mcq",
  "mcq_multi",
  "tfng",
  "ynng",
  "matching_headings",
  "matching_info",
  "matching_features",
  "matching_sentence_endings",
  "sentence_completion",
  "summary_completion",
  "table_completion",
  "note_completion",
  "flowchart_completion",
  "map_labelling",
  "short_answer",
]);

const FE_SHARED_CONTENT_KINDS = new Set([
  "summary",
  "notes",
  "table",
  "flowchart",
  "list",
  "plain",
]);

const FE_NUMBER_MODES = new Set([
  "word_or_number",
  "word_only",
  "number_only",
]);

// test-schema.ts L24-32: checks q.options directly (NOT group.answerBank)
const ZOD_OPTION_REQUIRED_TYPES = new Set([
  "mcq",
  "mcq_multi",
  "tfng",
  "ynng",
  "matching_headings",
  "matching_info",
  "map_labelling",
]);

// test-cms-shared.ts L133-135: accepts group.answerBank OR q.options
const CMS_OPTION_TYPES = new Set([
  "tfng",
  "ynng",
  "mcq",
  "mcq_multi",
  "matching_headings",
  "matching_info",
  "matching_features",
  "matching_sentence_endings",
  "map_labelling",
]);

const COMPLETION_WORD_LIMIT_TYPES = new Set([
  "sentence_completion",
  "summary_completion",
  "table_completion",
  "note_completion",
  "flowchart_completion",
  "short_answer",
  "map_labelling",
  "diagram_labeling",
]);

const CHOICE_TYPES = new Set([
  "mcq",
  "mcq_multi",
  "tfng",
  "ynng",
  "matching_headings",
  "matching_info",
  "matching_features",
  "matching_sentence_endings",
]);

const INLINE_BLANK_KINDS = new Set(["summary", "table", "flowchart", "notes"]);

const BLANK_REGEX = /\{\{\s*(\d+)\s*\}\}/g;
const HTML_ENTITY_REGEX = /&(?:nbsp|amp|lt|gt|quot|apos|rsquo|lsquo|rdquo|ldquo|ndash|mdash|hellip|#\d+|#x[0-9a-f]+);/gi;
const HTML_TAG_REGEX = /<\/?(?:p|div|span|br|b|i|strong|em|u|table|tr|td|th|ul|ol|li|h[1-6]|img|a|sup|sub|blockquote)\b[^>]*>/gi;
const URL_IMAGE_REGEX = /https?:\/\/[^\s"'<>\\)]+\.(?:png|jpe?g|gif|webp|svg)(?:\?[^\s"'<>\\)]*)?/gi;
const ESCAPED_ASTERISK_REGEX = /\\\*/g;
const NUMERIC_TOKEN_REGEX = /^(?:[$£€¥+-]?\d[\d,./:%–—-]*(?:st|nd|rd|th)?|(?:1\d|20)?\d0s)$/i;

const WORD_NUM_MAP = {
  one: 1, two: 2, three: 3, four: 4, five: 5,
  "1": 1, "2": 2, "3": 3, "4": 4, "5": 5,
};

const UK_US_PAIRS = [
  ["colour", "color"], ["colours", "colors"], ["coloured", "colored"],
  ["behaviour", "behavior"], ["behaviours", "behaviors"], ["behavioural", "behavioral"],
  ["labour", "labor"], ["centre", "center"], ["centres", "centers"],
  ["theatre", "theater"], ["theatres", "theaters"],
  ["organisation", "organization"], ["organisations", "organizations"],
  ["programme", "program"], ["programmes", "programs"],
  ["harbour", "harbor"], ["harbours", "harbors"],
  ["neighbour", "neighbor"], ["neighbours", "neighbors"], ["neighbourhood", "neighborhood"],
  ["defence", "defense"], ["offence", "offense"],
  ["travelling", "traveling"], ["travelled", "traveled"], ["traveller", "traveler"], ["travellers", "travelers"],
  ["modelling", "modeling"], ["modelled", "modeled"],
  ["artefacts", "artifacts"], ["artefact", "artifact"],
  ["archaeology", "archeology"], ["archaeologist", "archeologist"], ["archaeological", "archeological"],
  ["catalogue", "catalog"], ["grey", "gray"],
  ["favour", "favor"], ["favourable", "favorable"], ["humour", "humor"], ["flavour", "flavor"],
  ["metre", "meter"], ["metres", "meters"], ["kilometre", "kilometer"], ["kilometres", "kilometers"],
  ["centimetre", "centimeter"], ["centimetres", "centimeters"],
  ["litre", "liter"], ["litres", "liters"],
  ["fibre", "fiber"], ["fibres", "fibers"], ["jewellery", "jewelry"],
  ["licence", "license"], ["practise", "practice"],
  ["recognise", "recognize"], ["recognised", "recognized"],
  ["specialise", "specialize"], ["specialised", "specialized"],
  ["urbanisation", "urbanization"], ["industrialisation", "industrialization"],
  ["globalisation", "globalization"], ["civilisation", "civilization"], ["civilisations", "civilizations"],
  ["minimise", "minimize"], ["maximise", "maximize"],
  ["analyse", "analyze"], ["analysed", "analyzed"], ["paralyse", "paralyze"],
  ["sceptical", "skeptical"], ["plough", "plow"], ["tyre", "tire"], ["tyres", "tires"],
  ["stabilise", "stabilize"], ["sterilises", "sterilizes"], ["sterilise", "sterilize"],
  ["fertiliser", "fertilizer"], ["fertilisers", "fertilizers"],
  ["manoeuvre", "maneuver"], ["manoeuvres", "maneuvers"],
  ["aluminium", "aluminum"], ["mould", "mold"], ["fulfil", "fulfill"],
  ["odour", "odor"], ["odours", "odors"], ["vapour", "vapor"],
  ["draught", "draft"], ["enrolment", "enrollment"], ["skilful", "skillful"],
];
const SPELLING_MAP = new Map();
for (const [uk, us] of UK_US_PAIRS) {
  SPELLING_MAP.set(uk, us);
  SPELLING_MAP.set(us, us);
}

const KNOWN_REMOVED_VOL4_DUPLICATES = {
  "ielts-vol-4-academic-reading-test-7": "Intentionally removed in Phase A: exact duplicate of ielts-vol-3-academic-reading-test-9 (same 3 passages & 40 Qs).",
  "ielts-vol-4-academic-reading-test-10": "Intentionally removed in Phase A: exact duplicate of ielts-vol-3-academic-reading-test-10 (same 3 passages & 40 Qs).",
};

// =============================================================================
// HELPERS
// =============================================================================
function extractBlankNumbers(text) {
  if (!text || typeof text !== "string") return [];
  const out = [];
  const re = new RegExp(BLANK_REGEX.source, "g");
  let m;
  while ((m = re.exec(text)) !== null) {
    out.push(Number.parseInt(m[1], 10));
  }
  return out;
}

function extractStructuredBlankNumbers(sc) {
  if (!sc) return [];
  const out = [];
  if (sc.kind === "summary" || sc.kind === "plain") {
    if (sc.text) out.push(...extractBlankNumbers(sc.text));
  } else if (sc.kind === "table" && sc.table) {
    if (sc.table.title) out.push(...extractBlankNumbers(sc.table.title));
    for (const h of sc.table.headers || []) out.push(...extractBlankNumbers(h));
    for (const row of sc.table.rows || []) {
      for (const cell of row) out.push(...extractBlankNumbers(cell));
    }
  } else if (sc.kind === "flowchart" && sc.flowchart) {
    if (sc.flowchart.title) out.push(...extractBlankNumbers(sc.flowchart.title));
    for (const step of sc.flowchart.steps || []) out.push(...extractBlankNumbers(step));
  } else if (sc.kind === "notes" && sc.notes) {
    if (sc.notes.title) out.push(...extractBlankNumbers(sc.notes.title));
    for (const sec of sc.notes.sections || []) {
      if (sec.heading) out.push(...extractBlankNumbers(sec.heading));
      for (const b of sec.bullets || []) out.push(...extractBlankNumbers(b));
    }
  }
  return out;
}

function parseWordLimitFromInstruction(text) {
  if (!text) return null;
  const upper = String(text).toUpperCase();

  if (/\b(?:A|ONE)\s+NUMBER\s+ONLY\b/.test(upper)) {
    return { maxWords: 0, allowNumber: true, numberMode: "number_only" };
  }
  const numAndWord = upper.match(
    /\bNO\s+MORE\s+THAN\s+(ONE|TWO|THREE|FOUR|[1-4])\s+NUMBERS?\s+AND\s+(ONE|TWO|THREE|FOUR|[1-4])\s+WORDS?\b/
  );
  if (numAndWord) {
    return {
      maxNumbers: WORD_NUM_MAP[numAndWord[1].toLowerCase()],
      maxWords: WORD_NUM_MAP[numAndWord[2].toLowerCase()],
      allowNumber: true,
      numberMode: "word_or_number",
    };
  }
  const noMore = upper.match(
    /\bNO\s+MORE\s+THAN\s+(ONE|TWO|THREE|FOUR|1|2|3|4)\s+WORDS?(?:\s+(AND\s*\/\s*OR|OR)\s+(?:A\s+)?NUMBERS?)?/
  );
  if (noMore) {
    const maxWords = WORD_NUM_MAP[noMore[1].toLowerCase()] ?? 2;
    const allowNumber = Boolean(noMore[2]);
    return {
      maxWords,
      allowNumber,
      numberMode: allowNumber ? "word_or_number" : "word_only",
    };
  }
  const exact = upper.match(
    /\b(ONE|TWO|THREE|FOUR|1|2|3|4)\s+WORDS?(?:\s+(AND\s*\/\s*OR|OR)\s+(?:A\s+)?NUMBERS?|\s+ONLY|\b)/
  );
  if (exact) {
    const maxWords = WORD_NUM_MAP[exact[1].toLowerCase()] ?? 1;
    const allowNumber = Boolean(exact[2]);
    return {
      maxWords,
      allowNumber,
      numberMode: allowNumber ? "word_or_number" : "word_only",
    };
  }
  return null;
}

function normalizeAnswer(raw) {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[-–—]/g, " ")
    .replace(/[.,!?;:'"()]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function expandAcceptedAnswerVariants(acceptedAnswers) {
  const expanded = [];
  for (const raw of acceptedAnswers || []) {
    const trimmed = String(raw ?? "").trim();
    if (!trimmed) continue;
    // Expand parenthetical optional words e.g. "(a) boat" -> ["a boat", "boat"]
    if (/\([^)]+\)/.test(trimmed)) {
      const withOpt = trimmed.replace(/[()]/g, "").replace(/\s+/g, " ").trim();
      const withoutOpt = trimmed.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
      if (withOpt) expanded.push(withOpt);
      if (withoutOpt && withoutOpt !== withOpt) expanded.push(withoutOpt);
    }
    if (trimmed.includes("/")) {
      const parts = trimmed.split(/\s*\/\s*/).map((p) => p.trim()).filter(Boolean);
      const looksLikeNumericSlash =
        !/\s\/\s/.test(trimmed) && parts.length >= 2 && parts.every((p) => /^\d+$/.test(p));
      if (!looksLikeNumericSlash && parts.length >= 2) {
        expanded.push(...parts);
        continue;
      }
    }
    expanded.push(trimmed);
  }
  return expanded;
}

function extractCanonicalChoiceToken(raw) {
  const s = String(raw ?? "").trim();
  const prefixed = s.match(/^([A-Za-z]{1,4}|[ivxlcdmIVXLCDM]{1,5})[.):\-–—]\s+/);
  if (prefixed) return prefixed[1].toUpperCase();
  if (/^[A-Za-z]$/.test(s)) return s.toUpperCase();
  if (/^[ivxlcdm]+$/i.test(s) && s.length <= 5) return s.toLowerCase();
  return null;
}

function normalizeMultiTokens(raw) {
  const s = String(raw ?? "").trim();
  const parts = s.split(/[,|&/]+|\band\b/i).map((p) => p.trim()).filter(Boolean);
  const tokens = [];
  for (const p of parts) {
    const tok = extractCanonicalChoiceToken(p);
    if (tok) tokens.push(tok.toUpperCase());
    else if (p) tokens.push(normalizeAnswer(p).toUpperCase());
  }
  return tokens;
}

function canonicalAnswerSet(answers, qType) {
  const expanded = expandAcceptedAnswerVariants(answers);
  const set = new Set();
  for (const item of expanded) {
    if (qType === "mcq_multi") {
      for (const tok of normalizeMultiTokens(item)) set.add(tok.toLowerCase());
    } else if (CHOICE_TYPES.has(qType)) {
      const tok = extractCanonicalChoiceToken(item);
      if (tok) set.add(tok.toLowerCase());
      else {
        const norm = normalizeAnswer(item);
        if (norm) set.add(norm);
      }
    } else {
      const norm = normalizeAnswer(item);
      if (norm) set.add(norm);
    }
  }
  return set;
}

function canonicalizeSpellingAndNums(s) {
  const spelled = s.split(" ").map((w) => SPELLING_MAP.get(w) || w).join(" ");
  return spelled
    .replace(/(\d)\s+(\d{3})\b/g, "$1$2")
    .replace(/\bper\s*cent\b/g, "%")
    .replace(/\bpercent\b/g, "%")
    .replace(/(\d)\s+%/g, "$1%");
}

function compareQuestionAnswers(oldQ, newQ, oldGroupQs, newGroupQs) {
  const oldRaw = (oldQ?.correctAnswers || []).map((a) => String(a).trim()).filter(Boolean);
  const newRaw = (newQ?.correctAnswers || []).map((a) => String(a).trim()).filter(Boolean);

  if (oldQ?.type === "mcq_multi" && newQ?.type === "mcq_multi") {
    const oldSlotSet = canonicalAnswerSet(oldRaw, "mcq_multi");
    const newSlotSet = canonicalAnswerSet(newRaw, "mcq_multi");
    const oldPool = new Set(
      (oldGroupQs || [oldQ]).flatMap((q) => [...canonicalAnswerSet(q.correctAnswers || [], "mcq_multi")])
    );
    const newPool = new Set(
      (newGroupQs || [newQ]).flatMap((q) => [...canonicalAnswerSet(q.correctAnswers || [], "mcq_multi")])
    );
    const samePool = oldPool.size === newPool.size && [...oldPool].every((x) => newPool.has(x));
    const sameSlot = oldSlotSet.size === newSlotSet.size && [...oldSlotSet].every((x) => newSlotSet.has(x));
    if (sameSlot) {
      const exactRaw = JSON.stringify(oldRaw) === JSON.stringify(newRaw);
      return { status: exactRaw ? "exact_match" : "equivalent_format", oldPool: [...oldPool].sort(), newPool: [...newPool].sort() };
    }
    if (samePool) {
      return { status: "mcq_multi_slot_format_diff", oldPool: [...oldPool].sort(), newPool: [...newPool].sort() };
    }
    return { status: "substantive_mismatch", oldPool: [...oldPool].sort(), newPool: [...newPool].sort() };
  }

  const oldSet = canonicalAnswerSet(oldRaw, oldQ?.type);
  const newSet = canonicalAnswerSet(newRaw, newQ?.type);

  if (oldSet.size === newSet.size && [...oldSet].every((x) => newSet.has(x))) {
    const exactRaw =
      oldRaw.length === newRaw.length &&
      oldRaw.every((v, i) => v.toLowerCase() === newRaw[i].toLowerCase());
    return { status: exactRaw ? "exact_match" : "equivalent_format" };
  }

  const oldNorm = new Set([...oldSet].map(canonicalizeSpellingAndNums));
  const newNorm = new Set([...newSet].map(canonicalizeSpellingAndNums));
  if (oldNorm.size === newNorm.size && [...oldNorm].every((x) => newNorm.has(x))) {
    return { status: "equivalent_format" };
  }

  // Choice types (except mcq_multi): any letter/TFNG/YNNG difference is substantive
  if (CHOICE_TYPES.has(newQ?.type) && newQ?.type !== "mcq_multi") {
    return { status: "substantive_mismatch" };
  }

  let overlap = 0;
  for (const x of oldNorm) if (newNorm.has(x)) overlap++;
  if (overlap > 0) {
    return { status: "variant_subset_or_superset" };
  }

  return { status: "substantive_mismatch" };
}

function doesAnswerExceedWordLimit(answer, wl) {
  if (!wl || !answer) return false;
  const trimmed = String(answer).trim();
  if (!trimmed) return false;
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (wl.numberMode === "number_only" || wl.maxWords === 0) {
    return !tokens.every((t) => NUMERIC_TOKEN_REGEX.test(t.replace(/[.,!?]+$/, "")));
  }
  const maxWords = wl.maxWords ?? 1;
  if (wl.allowNumber) {
    const nonNum = tokens.filter((t) => !NUMERIC_TOKEN_REGEX.test(t.replace(/[.,!?]+$/, ""))).length;
    const maxNums = wl.maxNumbers ?? 1;
    const numCount = tokens.length - nonNum;
    return nonNum > maxWords || numCount > maxNums;
  }
  return tokens.length > maxWords;
}

function tokenizeForSimilarity(text) {
  return new Set(
    String(text ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

function jaccardSimilarity(a, b) {
  const sa = tokenizeForSimilarity(a);
  const sb = tokenizeForSimilarity(b);
  if (sa.size === 0 && sb.size === 0) return 1;
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  return Number((inter / (sa.size + sb.size - inter)).toFixed(4));
}

function buildCanonicalSlug(test) {
  const slug = (test.slug || "").trim().toLowerCase();
  const title = (test.title_en || test.title_vi || "").trim();

  // Canonicalize Forecast slugs to match existing web DB convention:
  // "forecast-ielts-academic-reading-test-1-q2-2026-may-august" -> "forecast-ielts-academic-reading-q2-2026-test-1"
  const fcSlug = slug.match(/^forecast-ielts-(academic|general)-reading-test-(\d+)-(q[1-4])-(\d{4})/);
  if (fcSlug) {
    return `forecast-ielts-${fcSlug[1]}-reading-${fcSlug[3]}-${fcSlug[4]}-test-${fcSlug[2]}`;
  }
  const fcTitle = title.match(
    /Forecast\s+IELTS\s+(Academic|General(?:\s+Training)?)\s+Reading\s+Test\s+(\d+)\s*[-–—]\s*(Q[1-4])\s+(\d{4})/i
  );
  if (fcTitle) {
    const mod = fcTitle[1].toLowerCase().startsWith("general") ? "general" : "academic";
    return `forecast-ielts-${mod}-reading-${fcTitle[3].toLowerCase()}-${fcTitle[4]}-test-${fcTitle[2]}`;
  }
  return slug;
}

function normalizeTitleKey(titleEn, slug) {
  const raw = (titleEn || slug || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[–—]/g, "-")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const fc = raw.match(
    /forecast\s+ielts\s+(academic|general(?:\s+training)?)\s+reading\s+(?:(q[1-4])\s+(\d{4})\s+)?test\s+(\d+)(?:\s+(q[1-4])\s+(\d{4}))?/
  );
  if (fc) {
    const mod = fc[1].startsWith("general") ? "general" : "academic";
    const qtr = fc[2] || fc[5] || "";
    const yr = fc[3] || fc[6] || "";
    return `forecast|${mod}|${yr}|${qtr}|t${fc[4]}`;
  }
  return raw
    .replace(/\bfree online test answers\b/g, "")
    .replace(/\bgeneral training\b/g, "general")
    .replace(/\s+/g, " ")
    .trim();
}

function extractPassageParagraphLabels(passage) {
  if (!passage) return [];
  const blocks = passage.split(/\n\n+/).map((b) => b.trim()).filter(Boolean);
  const labels = [];
  const seen = new Set();

  for (const block of blocks) {
    const stripped = block.replace(/^\*{1,2}|\*{1,2}$/g, "").trim();
    let m = block.match(/^(?:\*{1,2})?(?:Paragraph|Section)\s+([A-Z])(?:\*{1,2})?(?:[:.)\-–—]|\s|$)/i);
    if (m) {
      const l = m[1].toUpperCase();
      if (!seen.has(l)) { seen.add(l); labels.push(l); }
      continue;
    }
    m = stripped.match(/^([A-Z])[.:)\-–—]?$/);
    if (m) {
      const l = m[1].toUpperCase();
      if (!seen.has(l)) { seen.add(l); labels.push(l); }
      continue;
    }
    m = block.match(/^\*\*([A-Z])[.:)]?\*\*\s+\S/);
    if (m) {
      const l = m[1].toUpperCase();
      if (!seen.has(l)) { seen.add(l); labels.push(l); }
      continue;
    }
    m = block.match(/^([A-Z])(?:[.:)]\s+|\n)/);
    if (m) {
      const l = m[1].toUpperCase();
      if (!seen.has(l)) { seen.add(l); labels.push(l); }
      continue;
    }
  }
  return labels;
}

function isValidExplanation(str) {
  const s = String(str ?? "").trim();
  if (s.length < 15) return false;
  if (/^Chưa có giải thích/i.test(s)) return false;
  if (/^(TODO|TBD|N\/A|-+)$/i.test(s)) return false;
  return true;
}

// =============================================================================
// LOAD EXISTING DATA SOURCES (READ-ONLY)
// =============================================================================
function loadExistingArchives() {
  const sources = [
    { name: "cambridge", dir: path.join(ARCHIVES_BASE, "ielts-json"), filter: (f) => f.endsWith(".fixed.json") },
    { name: "vol1_5", dir: path.join(ARCHIVES_BASE, "ielts-vol 5 - 1 json/explained"), filter: (f) => f.endsWith(".json") },
    { name: "vol6_9", dir: path.join(ARCHIVES_BASE, "ielts-vol 6-9 json/explained"), filter: (f) => f.endsWith(".json") },
    { name: "recent", dir: path.join(ARCHIVES_BASE, "ielts recently actual test /explained"), filter: (f) => f.endsWith(".json") },
    { name: "forecast", file: path.join(ARCHIVES_BASE, "forecast_json_fixed/ALL-16-forecast-2026-bulk-import.json") },
    { name: "official_guide", file: path.join(ARCHIVES_BASE, "official-cambridge-guide-fixed/ALL-8-official-cambridge-guide-bulk-import.json") },
    { name: "collins", dir: path.join(ARCHIVES_BASE, "collins-reading-updated"), filter: (f) => f.endsWith(".json") },
    { name: "plus", dir: path.join(ARCHIVES_BASE, "ielts-reading-updated"), filter: (f) => f.endsWith(".json") },
    { name: "official_practice", dir: path.join(ARCHIVES_BASE, "official-ielts-reading-updated 2 "), filter: (f) => f.endsWith(".json") },
    { name: "road", dir: path.join(ARCHIVES_BASE, "road-reading-updated"), filter: (f) => f.endsWith(".json") },
    { name: "trainer", dir: path.join(ARCHIVES_BASE, "trainers-reading-updated 2"), filter: (f) => f.endsWith(".json") },
  ];

  // Read live Supabase DB id & is_published metadata from prior snapshot if available
  const liveDbMetaBySlug = new Map();
  if (OLD_DIFF_META_PATH && fs.existsSync(OLD_DIFF_META_PATH)) {
    try {
      const oldDiff = JSON.parse(fs.readFileSync(OLD_DIFF_META_PATH, "utf8"));
      const c3 = oldDiff?.check3_crossCheckWithExisting;
      for (const item of c3?.existingExplanationsInventory?.perTest || []) {
        liveDbMetaBySlug.set(item.dbSlug, { id: item.dbId, is_published: item.is_published });
      }
      for (const item of c3?.onlyInExistingDb || []) {
        liveDbMetaBySlug.set(item.slug, { id: item.id, is_published: item.is_published });
      }
    } catch {
      // ignore
    }
  }

  const tests = [];
  const sourceStats = [];
  for (const src of sources) {
    let items = [];
    if (src.file && fs.existsSync(src.file)) {
      const raw = JSON.parse(fs.readFileSync(src.file, "utf8"));
      items = Array.isArray(raw) ? raw : (raw.tests || raw.results || [raw]);
    } else if (src.dir && fs.existsSync(src.dir)) {
      for (const f of fs.readdirSync(src.dir).filter(src.filter).sort()) {
        const raw = JSON.parse(fs.readFileSync(path.join(src.dir, f), "utf8"));
        if (Array.isArray(raw)) items.push(...raw);
        else items.push(raw);
      }
    }
    sourceStats.push({ source: src.name, count: items.length });
    for (const t of items) {
      if (!t?.slug || !Array.isArray(t.sections)) continue;
      const meta = liveDbMetaBySlug.get(t.slug);
      tests.push({
        ...t,
        _archiveSource: src.name,
        _dbId: meta?.id || t.id || null,
        _isPublished: meta?.is_published ?? t.is_published ?? null,
      });
    }
  }

  return { tests, sourceStats };
}

function loadRepoSeedMetadata() {
  if (!fs.existsSync(REPO_READING_PATH)) return [];
  const src = fs.readFileSync(REPO_READING_PATH, "utf8");
  const slugs = [...src.matchAll(/slug:\s*"([^"]+)"/g)].map((m) => m[1]);
  const titles = [...src.matchAll(/title_en:\s*"([^"]+)"/g)].map((m) => m[1]);
  return slugs.map((slug, idx) => ({
    slug,
    title_en: titles[idx] || slug,
    source: "repo_seed:src/lib/tests-data/reading-tests.ts",
  }));
}

// =============================================================================
// MAIN AUDIT
// =============================================================================
function main() {
  const inputFiles = fs
    .readdirSync(INPUT_DIR)
    .filter((f) => f.startsWith("engnovate_reading_") && f.endsWith(".json"))
    .sort();

  const newTests = [];
  const fileStats = [];

  for (const file of inputFiles) {
    const raw = JSON.parse(fs.readFileSync(path.join(INPUT_DIR, file), "utf8"));
    const results = Array.isArray(raw) ? raw : raw.results || [];
    const qTotal = results.reduce(
      (acc, t) => acc + (t.sections || []).reduce((a, s) => a + (s.questions || []).length, 0),
      0
    );
    fileStats.push({
      file,
      set: raw.set || null,
      declaredTotal: raw.total ?? null,
      actualTests: results.length,
      actualQuestions: qTotal,
    });
    results.forEach((t, idx) => {
      newTests.push({
        _file: file,
        _indexInFile: idx,
        _canonicalSlug: buildCanonicalSlug(t),
        ...t,
      });
    });
  }

  const { tests: existingTests, sourceStats: existingSourceStats } = loadExistingArchives();
  const repoSeedTests = loadRepoSeedMetadata();

  // Inventory already-downloaded local diagram files
  const publicDiagramFiles = fs.existsSync(PUBLIC_DIAGRAMS_DIR)
    ? new Set(fs.readdirSync(PUBLIC_DIAGRAMS_DIR).filter((f) => !f.startsWith(".")))
    : new Set();
  const readLocalImageFiles = fs.existsSync(READ_LOCAL_IMAGES_DIR)
    ? new Set(fs.readdirSync(READ_LOCAL_IMAGES_DIR).filter((f) => !f.startsWith(".")))
    : new Set();
  const diagramManifest = fs.existsSync(DIAGRAM_MANIFEST_PATH)
    ? JSON.parse(fs.readFileSync(DIAGRAM_MANIFEST_PATH, "utf8"))
    : [];
  const manifestByUrl = new Map(diagramManifest.map((d) => [d.url, d]));

  // ===========================================================================
  // COLLECTORS: CHECK 1 (SCHEMA & UI) + CHECK 2 (DATA INTEGRITY)
  // ===========================================================================
  const groupTypeCounts = {};
  const questionTypeCounts = {};
  const sharedContentKindCounts = {};
  const sharedContentByGroupType = {};
  const wordLimitCounts = {};
  const wordLimitNumberModeMismatch = [];
  const wordLimitInstructionMismatch = [];
  const missingWordLimitOnCompletion = [];
  const answerExceedsOwnWordLimit = [];
  const moduleVsTitleMismatch = [];
  const standaloneParagraphLabelPassages = [];
  const escapedAsteriskAudit = {
    totalOccurrences: 0,
    passagesAffected: 0,
    questionsOrGroupsAffected: 0,
    affectedTests: new Set(),
    samples: [],
  };
  const noteCompletionAudit = {
    totalNoteGroups: 0,
    okStructuredNotes: 0,
    emptyNotesSections: 0,
    partialMissingBlanksInNotes: 0,
    reconstructableFromSharedText: 0,
    missingEvenInSharedText: 0,
    problemGroups: [],
  };
  const redundantSharedContentText = {
    table: 0,
    notes: 0,
    plain: 0,
    tableTextBlankMismatch: [],
    notesTextBlankMismatch: [],
  };
  const answerBankIssues = [];
  const allowReuseMismatches = [];
  const zodMissingOptionsCount = { byType: {}, total: 0, samples: [] };
  const cmsMissingOptions = [];
  const zodShortPromptCount = { total: 0, byType: {}, samples: [] };
  const missingTopLevelFields = {
    id: 0,
    description_vi: 0,
    description_en: 0,
    difficulty: 0,
    is_published: 0,
    created_at: 0,
    invalidSlugFormat: [],
  };
  const schemaLengthViolations = [];
  const htmlEntityOccurrences = [];
  const htmlTagOccurrences = [];

  // Check 2 collectors
  const slugMap = new Map();
  const canonicalSlugMap = new Map();
  const globalQuestionIdMap = new Map();
  const testIntegrityIssues = [];
  const emptyFields = {
    passageEmptyOrShort: [],
    promptEmpty: [],
    sectionInstructionEmpty: [],
    groupInstructionEmpty: [],
    correctAnswersEmpty: [],
    suspiciousAnswers: [],
  };
  const inlineBlankIssues = [];
  const groupSyncIssues = [];
  const matchingHeadingsAudit = {
    totalGroups: 0,
    totalQuestions: 0,
    fallbackQuestionNCount: 0,
    validParagraphPromptCount: 0,
    otherPromptCount: 0,
    groupsWithFallback: [],
    otherPromptSamples: [],
    promptLabelNotInPassage: [],
  };
  const mcqMultiAudit = {
    totalGroups: 0,
    totalQuestions: 0,
    sharedArrayAcrossSlotsGroups: 0,
    splitSlotGroups: 0,
    missingMaxSelections: 0,
    missingSharedPrompt: 0,
    anomalies: [],
  };
  const diagramAudit = {
    totalGroups: 0,
    totalQuestions: 0,
    totalImageRefs: 0,
    externalEngnovateUrls: 0,
    localRelativePaths: 0,
    alreadyInPublicDiagramsDir: 0,
    inDownloadsReadImagesOnly: 0,
    stillNeedsDownloadFromWeb: 0,
    multiImageGroups: [],
    zeroImageGroups: [],
    otherImagesOutsideDiagramGroups: [],
    allDiagrams: [],
  };
  const diagramUrlToUsage = new Map();

  function scanNoiseAndEscapes(str, loc, isPassage = false) {
    if (!str || typeof str !== "string") return;
    const ent = str.match(HTML_ENTITY_REGEX);
    if (ent) {
      htmlEntityOccurrences.push({ ...loc, entities: [...new Set(ent)], sample: str.slice(0, 140) });
    }
    const tags = str.match(HTML_TAG_REGEX);
    if (tags) {
      htmlTagOccurrences.push({ ...loc, tags: [...new Set(tags.map((x) => x.slice(0, 25)))], sample: str.slice(0, 140) });
    }
    const esc = str.match(ESCAPED_ASTERISK_REGEX);
    if (esc) {
      escapedAsteriskAudit.totalOccurrences += esc.length;
      if (isPassage) escapedAsteriskAudit.passagesAffected++;
      else escapedAsteriskAudit.questionsOrGroupsAffected++;
      escapedAsteriskAudit.affectedTests.add(loc.slug);
      if (escapedAsteriskAudit.samples.length < 15) {
        const idx = str.indexOf("\\*");
        escapedAsteriskAudit.samples.push({
          ...loc,
          count: esc.length,
          snippet: str.slice(Math.max(0, idx - 35), idx + 55),
        });
      }
    }
  }

  for (const t of newTests) {
    if (!slugMap.has(t.slug)) slugMap.set(t.slug, []);
    slugMap.get(t.slug).push({ file: t._file, title_en: t.title_en, canonicalSlug: t._canonicalSlug });
    if (!canonicalSlugMap.has(t._canonicalSlug)) canonicalSlugMap.set(t._canonicalSlug, []);
    canonicalSlugMap.get(t._canonicalSlug).push({ file: t._file, slug: t.slug, title_en: t.title_en });

    if (!t.id) missingTopLevelFields.id++;
    if (!t.description_vi) missingTopLevelFields.description_vi++;
    if (!t.description_en) missingTopLevelFields.description_en++;
    if (!t.difficulty) missingTopLevelFields.difficulty++;
    if (t.is_published === undefined) missingTopLevelFields.is_published++;
    if (!t.created_at) missingTopLevelFields.created_at++;
    if (!/^[a-z0-9-]+$/.test(t.slug || "") || (t.slug || "").length < 3 || (t.slug || "").length > 120) {
      missingTopLevelFields.invalidSlugFormat.push({ file: t._file, slug: t.slug, title_en: t.title_en });
    }
    if ((t.title_vi || "").length > 200 || (t.title_vi || "").length < 5) {
      schemaLengthViolations.push({ slug: t.slug, field: "title_vi", len: (t.title_vi || "").length });
    }
    if ((t.title_en || "").length > 200 || (t.title_en || "").length < 5) {
      schemaLengthViolations.push({ slug: t.slug, field: "title_en", len: (t.title_en || "").length });
    }
    if (/general\s+training/i.test(t.title_en || "") && t.module !== "general") {
      moduleVsTitleMismatch.push({ file: t._file, slug: t.slug, title_en: t.title_en, declared: t.module, expected: "general" });
    } else if (/\bacademic\b/i.test(t.title_en || "") && t.module !== "academic") {
      moduleVsTitleMismatch.push({ file: t._file, slug: t.slug, title_en: t.title_en, declared: t.module, expected: "academic" });
    }

    const sections = t.sections || [];
    const allQs = sections.flatMap((s) => s.questions || []);
    const seenQIds = new Set();
    const seenQNums = new Set();
    const dupQIds = [];
    const dupQNums = [];

    for (const q of allQs) {
      if (seenQIds.has(q.id)) dupQIds.push(q.id);
      seenQIds.add(q.id);
      if (seenQNums.has(q.number)) dupQNums.push(q.number);
      seenQNums.add(q.number);
      if (!globalQuestionIdMap.has(q.id)) globalQuestionIdMap.set(q.id, []);
      globalQuestionIdMap.get(q.id).push(`${t._file}:${t.slug}`);
    }

    const nums = allQs.map((q) => q.number);
    const missingNums = [];
    for (let n = 1; n <= 40; n++) {
      if (!seenQNums.has(n)) missingNums.push(n);
    }
    const strictlySequential = nums.length === 40 && nums.every((n, i) => n === i + 1);
    const issues = [];
    if (sections.length !== 3) issues.push(`sections.length=${sections.length} (expected 3)`);
    if (allQs.length !== 40) issues.push(`questions.length=${allQs.length} (expected 40)`);
    if (t.questionCount !== 40) issues.push(`questionCount=${t.questionCount} (expected 40)`);
    if (dupQIds.length) issues.push(`duplicate question ids: ${dupQIds.join(", ")}`);
    if (dupQNums.length) issues.push(`duplicate question numbers: ${dupQNums.join(", ")}`);
    if (missingNums.length) issues.push(`missing numbers in 1..40: ${missingNums.join(", ")}`);
    if (!strictlySequential) issues.push(`question numbers not strictly sequential 1..40 (actual range: ${nums[0]}..${nums[nums.length - 1]}, count=${nums.length})`);
    if (issues.length) {
      testIntegrityIssues.push({ file: t._file, slug: t.slug, title_en: t.title_en, issues });
    }

    for (let sIdx = 0; sIdx < sections.length; sIdx++) {
      const s = sections[sIdx];
      const passage = (s.passage || "").trim();
      if (!passage || passage.length < 120) {
        emptyFields.passageEmptyOrShort.push({ file: t._file, slug: t.slug, sectionId: s.id, len: passage.length });
      }
      if (passage.length > 40000) {
        schemaLengthViolations.push({ slug: t.slug, field: `${s.id}.passage`, len: passage.length, max: 40000 });
      }
      if (!s.instruction || !s.instruction.trim()) {
        emptyFields.sectionInstructionEmpty.push({ file: t._file, slug: t.slug, sectionId: s.id });
      }

      scanNoiseAndEscapes(s.title, { slug: t.slug, where: `${s.id}.title` });
      scanNoiseAndEscapes(s.instruction, { slug: t.slug, where: `${s.id}.instruction` });
      scanNoiseAndEscapes(s.passage, { slug: t.slug, where: `${s.id}.passage` }, true);

      const passageImgs = passage.match(URL_IMAGE_REGEX) || [];
      for (const u of passageImgs) {
        diagramAudit.otherImagesOutsideDiagramGroups.push({ file: t._file, slug: t.slug, where: `${s.id}.passage`, url: u });
      }

      const secQs = s.questions || [];
      const qById = new Map(secQs.map((q) => [q.id, q]));
      const coveredQIds = new Set();

      for (const q of secQs) {
        questionTypeCounts[q.type] = (questionTypeCounts[q.type] || 0) + 1;
        scanNoiseAndEscapes(q.prompt, { slug: t.slug, where: `${s.id}.q${q.number}.prompt` });

        const p = (q.prompt || "").trim();
        if (!p) {
          emptyFields.promptEmpty.push({ file: t._file, slug: t.slug, qNum: q.number, type: q.type });
        } else if (p.length < 5) {
          zodShortPromptCount.total++;
          zodShortPromptCount.byType[q.type] = (zodShortPromptCount.byType[q.type] || 0) + 1;
          if (zodShortPromptCount.samples.length < 15) {
            zodShortPromptCount.samples.push({ file: t._file, slug: t.slug, qNum: q.number, type: q.type, prompt: p });
          }
        }

        const validAns = (q.correctAnswers || []).map((a) => String(a ?? "").trim()).filter(Boolean);
        if (validAns.length === 0) {
          emptyFields.correctAnswersEmpty.push({ file: t._file, slug: t.slug, qNum: q.number, qId: q.id });
        } else {
          for (const a of validAns) {
            if (/^(?:undefined|null|nan|n\/a|\?+|-+)$/i.test(a) || HTML_TAG_REGEX.test(a) || HTML_ENTITY_REGEX.test(a)) {
              emptyFields.suspiciousAnswers.push({ file: t._file, slug: t.slug, qNum: q.number, answer: a });
            }
          }
        }
        for (const opt of q.options || []) {
          scanNoiseAndEscapes(opt, { slug: t.slug, where: `${s.id}.q${q.number}.option` });
        }
        // Check Zod strict q.options requirement (test-schema.ts L133-149)
        const mappedType = q.type === "diagram_labeling" ? "map_labelling" : q.type;
        if (ZOD_OPTION_REQUIRED_TYPES.has(mappedType)) {
          const optsLen = (q.options || []).length;
          if (mappedType === "map_labelling") {
            if (optsLen === 1) {
              zodMissingOptionsCount.total++;
              zodMissingOptionsCount.byType[q.type] = (zodMissingOptionsCount.byType[q.type] || 0) + 1;
            }
          } else if (optsLen < 2) {
            zodMissingOptionsCount.total++;
            zodMissingOptionsCount.byType[q.type] = (zodMissingOptionsCount.byType[q.type] || 0) + 1;
            if (zodMissingOptionsCount.samples.length < 10) {
              zodMissingOptionsCount.samples.push({ file: t._file, slug: t.slug, qNum: q.number, type: q.type, optsLen });
            }
          }
        }
      }

      const passageLabels = extractPassageParagraphLabels(passage);
      const standaloneBlocks = passage
        .split(/\n\n+/)
        .map((b) => b.trim())
        .filter((b) => /^[A-Z][.:)\-—]?$/.test(b.replace(/^\*{1,2}|\*{1,2}$/g, "").trim()));
      if (standaloneBlocks.length >= 2) {
        standaloneParagraphLabelPassages.push({
          file: t._file, slug: t.slug, sec: s.id, count: standaloneBlocks.length, sampleLabels: standaloneBlocks.slice(0, 4),
        });
      }

      for (const g of s.groups || []) {
        groupTypeCounts[g.type] = (groupTypeCounts[g.type] || 0) + 1;
        const sc = g.sharedContent;
        const scKind = sc ? sc.kind : "NONE";
        if (sc) sharedContentKindCounts[scKind] = (sharedContentKindCounts[scKind] || 0) + 1;
        const mapKey = `${g.type} -> ${scKind}`;
        sharedContentByGroupType[mapKey] = (sharedContentByGroupType[mapKey] || 0) + 1;

        if (!g.instruction || !g.instruction.trim()) {
          emptyFields.groupInstructionEmpty.push({ file: t._file, slug: t.slug, sec: s.id, gid: g.id, type: g.type });
        } else {
          scanNoiseAndEscapes(g.instruction, { slug: t.slug, where: `${s.id}.${g.id}.instruction` });
        }

        const memberQs = [];
        for (const qid of g.questionIds || []) {
          const mq = qById.get(qid);
          if (!mq) {
            groupSyncIssues.push({ file: t._file, slug: t.slug, sec: s.id, gid: g.id, issue: `missing_qid:${qid}` });
          } else {
            coveredQIds.add(qid);
            memberQs.push(mq);
            if (mq.groupId !== g.id) {
              groupSyncIssues.push({ file: t._file, slug: t.slug, sec: s.id, gid: g.id, issue: `q.groupId_mismatch:${mq.id}(${mq.groupId})` });
            }
            if (mq.type !== g.type) {
              groupSyncIssues.push({ file: t._file, slug: t.slug, sec: s.id, gid: g.id, issue: `q.type_mismatch:${mq.id}(${mq.type}!=${g.type})` });
            }
          }
        }
        if (memberQs.length > 0) {
          const minN = Math.min(...memberQs.map((q) => q.number));
          const maxN = Math.max(...memberQs.map((q) => q.number));
          if (!g.questionRange || g.questionRange.start !== minN || g.questionRange.end !== maxN) {
            groupSyncIssues.push({
              file: t._file, slug: t.slug, sec: s.id, gid: g.id,
              issue: `questionRange_mismatch: declared=${JSON.stringify(g.questionRange)} actual=${minN}-${maxN}`,
            });
          }
        } else {
          groupSyncIssues.push({ file: t._file, slug: t.slug, sec: s.id, gid: g.id, issue: "empty_questionIds" });
        }

        const memberNums = new Set(memberQs.map((q) => q.number));
        if (sc) {
          if (sc.text) scanNoiseAndEscapes(sc.text, { slug: t.slug, where: `${s.id}.${g.id}.sharedContent.text` });
          if (sc.kind === "table") {
            if (sc.text) {
              redundantSharedContentText.table++;
              const textBlanks = [...new Set(extractBlankNumbers(sc.text))].sort((a, b) => a - b);
              const tableBlanks = [...new Set(extractStructuredBlankNumbers(sc))].sort((a, b) => a - b);
              if (JSON.stringify(textBlanks) !== JSON.stringify(tableBlanks)) {
                redundantSharedContentText.tableTextBlankMismatch.push({ file: t._file, slug: t.slug, gid: g.id, textBlanks, tableBlanks });
              }
            }
            for (const row of sc.table?.rows || []) {
              for (const cell of row) scanNoiseAndEscapes(cell, { slug: t.slug, where: `${s.id}.${g.id}.table.cell` });
            }
          }
          if (sc.kind === "notes") {
            noteCompletionAudit.totalNoteGroups++;
            const nBlanks = new Set(extractStructuredBlankNumbers(sc));
            const allInNotes = [...memberNums].every((n) => nBlanks.has(n));
            if (allInNotes) {
              noteCompletionAudit.okStructuredNotes++;
            } else {
              const hasAnyBullets = (sc.notes?.sections || []).some((ns) => (ns.bullets || []).length > 0);
              if (!hasAnyBullets) noteCompletionAudit.emptyNotesSections++;
              else noteCompletionAudit.partialMissingBlanksInNotes++;
              const textBlankSet = new Set(extractBlankNumbers(sc.text || ""));
              const allInText = [...memberNums].every((n) => textBlankSet.has(n));
              if (allInText) noteCompletionAudit.reconstructableFromSharedText++;
              else noteCompletionAudit.missingEvenInSharedText++;
              noteCompletionAudit.problemGroups.push({
                file: t._file, slug: t.slug, gid: g.id, range: g.questionRange,
                missingInStructuredNotes: [...memberNums].filter((n) => !nBlanks.has(n)),
                reconstructableFromSharedText: allInText,
              });
            }
            if (sc.text) {
              redundantSharedContentText.notes++;
              const textBlanks = [...new Set(extractBlankNumbers(sc.text))].sort((a, b) => a - b);
              const notesBlanks = [...new Set(extractStructuredBlankNumbers(sc))].sort((a, b) => a - b);
              if (JSON.stringify(textBlanks) !== JSON.stringify(notesBlanks)) {
                redundantSharedContentText.notesTextBlankMismatch.push({ file: t._file, slug: t.slug, gid: g.id, textBlanks, notesBlanks });
              }
            }
            for (const ns of sc.notes?.sections || []) {
              scanNoiseAndEscapes(ns.heading, { slug: t.slug, where: `${s.id}.${g.id}.notes.heading` });
              for (const b of ns.bullets || []) scanNoiseAndEscapes(b, { slug: t.slug, where: `${s.id}.${g.id}.notes.bullet` });
            }
          }
          if (sc.kind === "plain") redundantSharedContentText.plain++;

          if (INLINE_BLANK_KINDS.has(sc.kind)) {
            const structBlanks = extractStructuredBlankNumbers(sc);
            const blankSet = new Set(structBlanks);
            const missingInTemplate = [...memberNums].filter((n) => !blankSet.has(n));
            const extraInTemplate = [...blankSet].filter((n) => !memberNums.has(n));
            if (missingInTemplate.length || extraInTemplate.length) {
              inlineBlankIssues.push({
                file: t._file, slug: t.slug, sec: s.id, gid: g.id, type: g.type, kind: sc.kind,
                range: g.questionRange, missingInTemplate, extraInTemplate,
              });
            }
          }
        }

        // Check wordLimit
        if (g.wordLimit) {
          const wlSig = JSON.stringify(g.wordLimit);
          wordLimitCounts[wlSig] = (wordLimitCounts[wlSig] || 0) + 1;
          if (g.wordLimit.numberMode && !FE_NUMBER_MODES.has(g.wordLimit.numberMode)) {
            wordLimitNumberModeMismatch.push({
              file: t._file, slug: t.slug, gid: g.id, type: g.type,
              actual: g.wordLimit.numberMode, expected: "word_or_number",
            });
          }
          const parsedFromInstr = parseWordLimitFromInstruction(g.instruction);
          if (parsedFromInstr) {
            const normActualMode = g.wordLimit.numberMode === "word_and_number" ? "word_or_number" : g.wordLimit.numberMode;
            if (
              parsedFromInstr.maxWords !== g.wordLimit.maxWords ||
              parsedFromInstr.allowNumber !== g.wordLimit.allowNumber ||
              parsedFromInstr.numberMode !== normActualMode ||
              (parsedFromInstr.maxNumbers !== undefined && parsedFromInstr.maxNumbers !== g.wordLimit.maxNumbers)
            ) {
              wordLimitInstructionMismatch.push({
                file: t._file, slug: t.slug, gid: g.id, type: g.type,
                instruction: (g.instruction || "").slice(0, 160),
                wordLimit: g.wordLimit,
                parsedFromInstr,
              });
            }
          }
          if (!g.answerBank?.length && COMPLETION_WORD_LIMIT_TYPES.has(g.type)) {
            for (const q of memberQs) {
              const variants = expandAcceptedAnswerVariants(q.correctAnswers || []);
              const exceeding = variants.filter((v) => doesAnswerExceedWordLimit(v, g.wordLimit));
              if (exceeding.length > 0 && exceeding.length === variants.length) {
                answerExceedsOwnWordLimit.push({
                  file: t._file, slug: t.slug, qNum: q.number, type: q.type,
                  wordLimit: g.wordLimit, correctAnswers: q.correctAnswers,
                  instruction: (g.instruction || "").slice(0, 140),
                });
              }
            }
          }
        } else if (COMPLETION_WORD_LIMIT_TYPES.has(g.type) && !g.answerBank?.length) {
          const limitFromText =
            parseWordLimitFromInstruction(g.instruction) ||
            parseWordLimitFromInstruction(sc?.text) ||
            parseWordLimitFromInstruction(sc?.notes?.title);
          if (limitFromText) {
            missingWordLimitOnCompletion.push({
              file: t._file, slug: t.slug, gid: g.id, type: g.type,
              inferredWordLimit: limitFromText,
              sourceSample: (g.instruction + " | " + (sc?.notes?.title || "")).slice(0, 160),
            });
          }
        }

        // Check answerBank & CMS options & allowReuse
        if (g.answerBank) {
          const bankIds = new Set();
          for (const item of g.answerBank) {
            if (!item.id?.trim() || !item.text?.trim()) {
              answerBankIssues.push({ file: t._file, slug: t.slug, gid: g.id, issue: "empty_id_or_text", item });
            }
            scanNoiseAndEscapes(item.text, { slug: t.slug, where: `${s.id}.${g.id}.answerBank.${item.id}` });
            if (bankIds.has(item.id)) {
              answerBankIssues.push({ file: t._file, slug: t.slug, gid: g.id, issue: `duplicate_bank_id:${item.id}` });
            }
            bankIds.add(item.id);
          }
          const bankIdsLower = new Set([...bankIds].map((id) => id.toLowerCase()));
          for (const q of memberQs) {
            for (const ans of q.correctAnswers || []) {
              const tok = extractCanonicalChoiceToken(ans);
              if (tok && !bankIdsLower.has(tok.toLowerCase())) {
                const matchesText = g.answerBank.some((b) => normalizeAnswer(b.text) === normalizeAnswer(ans));
                if (!matchesText) {
                  answerBankIssues.push({
                    file: t._file, slug: t.slug, gid: g.id, qNum: q.number,
                    issue: `answer_not_in_bank:${ans}`, bankIds: [...bankIds],
                  });
                }
              }
            }
          }
        }

        const instrMentionsReuse = /use\s+(?:any|each)\s+letter\s+more\s+than\s+once/i.test(g.instruction || "");
        if ((g.type === "matching_info" || g.type === "matching_features") && instrMentionsReuse && g.allowReuse !== true) {
          allowReuseMismatches.push({ file: t._file, slug: t.slug, gid: g.id, type: g.type, allowReuse: g.allowReuse });
        }

        const mappedGroupType = g.type === "diagram_labeling" ? "map_labelling" : g.type;
        if (CMS_OPTION_TYPES.has(mappedGroupType)) {
          const hasValidBank = (g.answerBank || []).length >= 2;
          for (const q of memberQs) {
            const optsLen = (q.options || []).length;
            if (mappedGroupType === "map_labelling") {
              if (!hasValidBank && optsLen === 1) {
                cmsMissingOptions.push({ file: t._file, slug: t.slug, gid: g.id, qNum: q.number, type: q.type, optsLen });
              }
            } else if (!hasValidBank && optsLen < 2) {
              cmsMissingOptions.push({ file: t._file, slug: t.slug, gid: g.id, qNum: q.number, type: q.type, optsLen });
            }
          }
        }

        // Check matching_headings specifically
        if (g.type === "matching_headings") {
          matchingHeadingsAudit.totalGroups++;
          matchingHeadingsAudit.totalQuestions += memberQs.length;
          const fallbackQs = [];
          const labelSet = new Set(passageLabels);
          for (const q of memberQs) {
            const p = (q.prompt || "").trim();
            if (/^Question\s+\d+$/i.test(p)) {
              matchingHeadingsAudit.fallbackQuestionNCount++;
              fallbackQs.push(q);
            } else if (/^(?:Paragraph|Section)\s+[A-Z]\b/i.test(p)) {
              matchingHeadingsAudit.validParagraphPromptCount++;
              const lm = p.match(/^(?:Paragraph|Section)\s+([A-Z])\b/i);
              if (lm && labelSet.size > 0 && !labelSet.has(lm[1].toUpperCase())) {
                matchingHeadingsAudit.promptLabelNotInPassage.push({
                  file: t._file, slug: t.slug, gid: g.id, qNum: q.number, prompt: p, passageLabels,
                });
              }
            } else {
              matchingHeadingsAudit.otherPromptCount++;
              matchingHeadingsAudit.otherPromptSamples.push({
                file: t._file, slug: t.slug, gid: g.id, qNum: q.number, prompt: p,
              });
            }
          }
          if (fallbackQs.length > 0) {
            matchingHeadingsAudit.groupsWithFallback.push({
              file: t._file, slug: t.slug, sec: s.id, gid: g.id, range: g.questionRange,
              fallbackCount: fallbackQs.length, passageLabels,
              instruction: (g.instruction || "").slice(0, 200),
            });
          }
        }

        // Check mcq_multi specifically
        if (g.type === "mcq_multi") {
          mcqMultiAudit.totalGroups++;
          mcqMultiAudit.totalQuestions += memberQs.length;
          if (g.maxSelections === undefined) mcqMultiAudit.missingMaxSelections++;
          if (!g.sharedPrompt) mcqMultiAudit.missingSharedPrompt++;

          const samePrompt = memberQs.every((q) => (q.prompt || "").trim() === (memberQs[0]?.prompt || "").trim());
          const sameOpts = memberQs.every(
            (q) => JSON.stringify(q.options || []) === JSON.stringify(memberQs[0]?.options || [])
          );
          const sameAns = memberQs.every(
            (q) => JSON.stringify(q.correctAnswers || []) === JSON.stringify(memberQs[0]?.correctAnswers || [])
          );
          if (sameAns && memberQs.length > 1 && (memberQs[0]?.correctAnswers || []).length === memberQs.length) {
            mcqMultiAudit.sharedArrayAcrossSlotsGroups++;
          } else if (memberQs.every((q) => (q.correctAnswers || []).length === 1)) {
            mcqMultiAudit.splitSlotGroups++;
          }

          const pool = new Set(memberQs.flatMap((q) => [...canonicalAnswerSet(q.correctAnswers || [], "mcq_multi")]));
          const instrCountMatch = (g.instruction || "").toUpperCase().match(/\b(TWO|THREE|FOUR|FIVE)\b/);
          const wordToNum = { TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
          const instrExpected = instrCountMatch ? wordToNum[instrCountMatch[1]] : null;

          const reasons = [];
          if (!samePrompt) reasons.push("different_prompts_merged_in_one_group");
          if (!sameOpts) reasons.push("different_options_merged_in_one_group");
          if (!sameAns && !memberQs.every((q) => (q.correctAnswers || []).length === 1)) {
            reasons.push("answers_differ_across_slots");
          }
          if (pool.size !== memberQs.length) reasons.push(`expected_pool_size(${pool.size})!=question_count(${memberQs.length})`);
          if (instrExpected && instrExpected !== memberQs.length) {
            reasons.push(`instruction_says_${instrExpected}_but_group_has_${memberQs.length}_questions`);
          }
          if (reasons.length > 0) {
            mcqMultiAudit.anomalies.push({
              file: t._file, slug: t.slug, sec: s.id, gid: g.id, range: g.questionRange,
              reasons, instruction: g.instruction,
              questions: memberQs.map((q) => ({
                number: q.number, prompt: q.prompt, optionsCount: (q.options || []).length, correctAnswers: q.correctAnswers,
              })),
            });
          }
        }

        // Check diagram_labeling & ALL image references (external + local)
        if (g.type === "diagram_labeling" || g.type === "map_labelling" || sc?.kind === "diagram" || g.diagram) {
          diagramAudit.totalGroups++;
          diagramAudit.totalQuestions += memberQs.length;
          const imgs = [];
          if (Array.isArray(sc?.images)) imgs.push(...sc.images);
          if (g.diagram?.imageUrl && !imgs.includes(g.diagram.imageUrl)) imgs.push(g.diagram.imageUrl);
          diagramAudit.totalImageRefs += imgs.length;

          if (imgs.length === 0) {
            diagramAudit.zeroImageGroups.push({ file: t._file, slug: t.slug, gid: g.id, range: g.questionRange });
          } else if (imgs.length > 1) {
            diagramAudit.multiImageGroups.push({ file: t._file, slug: t.slug, gid: g.id, range: g.questionRange, imageCount: imgs.length, images: imgs });
          }

          const imageStatuses = imgs.map((imgRef, idx) => {
            if (!diagramUrlToUsage.has(imgRef)) diagramUrlToUsage.set(imgRef, []);
            diagramUrlToUsage.get(imgRef).push(`${t.slug} (${g.id}, Q${g.questionRange.start}-${g.questionRange.end})`);

            const isExternal = /^https?:\/\//i.test(imgRef);
            if (isExternal) diagramAudit.externalEngnovateUrls++;
            else diagramAudit.localRelativePaths++;

            const extMatch = imgRef.match(/\.(jpg|jpeg|png|webp|gif|svg)(?:\?|$)/i);
            const ext = extMatch ? extMatch[1].toLowerCase() : "jpg";
            const suffix = imgs.length > 1 ? `-img${idx + 1}` : "";
            const suggestedPublicPath = `/images/reading-diagrams/${t._canonicalSlug}-q${g.questionRange.start}-${g.questionRange.end}${suffix}.${ext}`;

            const manifestEntry = manifestByUrl.get(imgRef);
            const expectedBase = path.basename(imgRef);
            let localStatus = "needs_download_from_web";
            let existingLocalFile = null;

            if (manifestEntry?.ok && publicDiagramFiles.has(manifestEntry.filename)) {
              localStatus = "already_downloaded_in_public";
              existingLocalFile = manifestEntry.publicPath;
              diagramAudit.alreadyInPublicDiagramsDir++;
            } else if (!isExternal && publicDiagramFiles.has(expectedBase)) {
              localStatus = "already_downloaded_in_public";
              existingLocalFile = `/images/reading-diagrams/${expectedBase}`;
              diagramAudit.alreadyInPublicDiagramsDir++;
            } else if (!isExternal && readLocalImageFiles.has(expectedBase)) {
              localStatus = "in_downloads_read_images_needs_copy_to_public";
              existingLocalFile = path.join(READ_LOCAL_IMAGES_DIR, expectedBase);
              diagramAudit.inDownloadsReadImagesOnly++;
            } else {
              diagramAudit.stillNeedsDownloadFromWeb++;
            }

            return {
              sourceRef: imgRef,
              isExternal,
              localStatus,
              existingLocalFile,
              suggestedPublicPath: manifestEntry?.publicPath || suggestedPublicPath,
            };
          });

          diagramAudit.allDiagrams.push({
            file: t._file,
            slug: t.slug,
            canonicalSlug: t._canonicalSlug,
            sec: s.id,
            gid: g.id,
            type: g.type,
            range: g.questionRange,
            wordLimit: g.wordLimit || null,
            hasOptionsOrBank: Boolean(g.answerBank?.length || memberQs.some((q) => q.options?.length)),
            imageCount: imgs.length,
            imageStatuses,
          });
        } else if (sc) {
          const str = JSON.stringify(sc);
          const stray = str.match(URL_IMAGE_REGEX) || [];
          for (const u of stray) {
            diagramAudit.otherImagesOutsideDiagramGroups.push({ file: t._file, slug: t.slug, where: `${s.id}.${g.id}.sharedContent`, url: u });
          }
        }
      }

      const orphans = secQs.filter((q) => !coveredQIds.has(q.id));
      if (orphans.length > 0) {
        groupSyncIssues.push({
          file: t._file, slug: t.slug, sec: s.id,
          issue: `orphan_questions_not_in_groups:${orphans.map((q) => q.number).join(",")}`,
        });
      }
    }
  }

  const duplicateSlugsInNew = [...slugMap.entries()]
    .filter(([, arr]) => arr.length > 1)
    .map(([slug, items]) => ({ slug, count: items.length, items }));

  const duplicateCanonicalSlugsInNew = [...canonicalSlugMap.entries()]
    .filter(([, arr]) => arr.length > 1)
    .map(([canonicalSlug, items]) => ({ canonicalSlug, count: items.length, items }));

  const duplicateGlobalQuestionIds = [...globalQuestionIdMap.entries()]
    .filter(([, arr]) => arr.length > 1)
    .map(([id, tests]) => ({ id, count: tests.length, sampleTests: tests.slice(0, 5) }));

  // ===========================================================================
  // CHECK 3: CROSS-CHECK AGAINST EXISTING 254 ÔN IELTS READING TESTS
  // ===========================================================================
  const existingBySlug = new Map(existingTests.map((r) => [r.slug, r]));
  const existingByNormTitle = new Map();
  for (const r of existingTests) {
    const k = normalizeTitleKey(r.title_en, r.slug);
    if (!existingByNormTitle.has(k)) existingByNormTitle.set(k, []);
    existingByNormTitle.get(k).push(r);
  }

  const getCombinedPassage = (sections) => (sections || []).map((s) => s.passage || "").join("\n\n");

  const matchedExistingSlugs = new Set();
  const matchedPairs = [];
  const unmatchedNew = [];

  for (const nt of newTests) {
    let oldRow = null;
    let matchMethod = null;

    if (existingBySlug.has(nt.slug)) {
      oldRow = existingBySlug.get(nt.slug);
      matchMethod = "exact_slug";
    } else if (existingBySlug.has(nt._canonicalSlug)) {
      oldRow = existingBySlug.get(nt._canonicalSlug);
      matchMethod = "canonical_slug";
    } else {
      const tk = normalizeTitleKey(nt.title_en, nt.slug);
      const candidates = existingByNormTitle.get(tk);
      if (candidates && candidates.length === 1) {
        oldRow = candidates[0];
        matchMethod = "normalized_title_en";
      }
    }

    if (oldRow) {
      matchedExistingSlugs.add(oldRow.slug);
      matchedPairs.push({ newTest: nt, oldRow, matchMethod });
    } else {
      unmatchedNew.push(nt);
    }
  }

  const passageMatchedUnmatched = [];
  const trulyNewTests = [];

  for (const nt of unmatchedNew) {
    const ntPassage = getCombinedPassage(nt.sections);
    let best = null;
    let bestSim = 0;
    for (const oldRow of existingTests) {
      const sim = jaccardSimilarity(ntPassage, getCombinedPassage(oldRow.sections));
      if (sim > bestSim) {
        bestSim = sim;
        best = oldRow;
      }
    }
    if (best && bestSim >= 0.45) {
      passageMatchedUnmatched.push({
        file: nt._file,
        newSlug: nt.slug,
        canonicalNewSlug: nt._canonicalSlug,
        newTitleEn: nt.title_en,
        matchedOldSlug: best.slug,
        matchedOldTitleEn: best.title_en,
        passageSimilarity: bestSim,
        alreadyMatchedByOtherNewTest: matchedExistingSlugs.has(best.slug),
      });
      if (!matchedExistingSlugs.has(best.slug)) {
        matchedExistingSlugs.add(best.slug);
        matchedPairs.push({ newTest: nt, oldRow: best, matchMethod: `passage_similarity(${bestSim})` });
      }
    } else {
      trulyNewTests.push({
        file: nt._file,
        slug: nt.slug,
        suggestedCanonicalSlug: nt._canonicalSlug,
        title_en: nt.title_en,
        title_vi: nt.title_vi,
        module: nt.module,
        questionCount: nt.questionCount,
        closestExistingMatch: best ? { slug: best.slug, title_en: best.title_en, passageSimilarity: bestSim } : null,
      });
    }
  }

  const onlyInExistingDb = existingTests
    .filter((r) => !matchedExistingSlugs.has(r.slug))
    .map((r) => ({
      dbId: r._dbId,
      slug: r.slug,
      title_en: r.title_en,
      module: r.module,
      archiveSource: r._archiveSource,
      is_published: r._isPublished,
      note: KNOWN_REMOVED_VOL4_DUPLICATES[r.slug] || null,
    }));

  // Deep Q1..Q40 comparison for all matched pairs
  const matchedSummary = [];
  const substantiveAnswerDiffs = [];
  const variantDiffs = [];
  const mcqMultiFormatDiffs = [];
  const passageMismatchWarnings = [];
  const slugRenameMapping = [];

  const existingExplanationsSummary = {
    totalMatchedTests: matchedPairs.length,
    testsWithExplanationsVi: 0,
    testsWithExplanationsEn: 0,
    testsWithSectionRef: 0,
    totalMatchedQuestions: 0,
    questionsWithOldExplVi: 0,
    questionsWithOldExplEn: 0,
    questionsWithOldSectionRef: 0,
    questionsSafeToCarryExplanation: 0,
    questionsBlockedByAnswerDiff: 0,
    questionsBlockedByPassageOrShift: 0,
    questionsMissingOldExplVi: 0,
    perTestWithMissingOrBlocked: [],
    perTest: [],
  };

  for (const { newTest, oldRow, matchMethod } of matchedPairs) {
    if (newTest.slug !== oldRow.slug) {
      slugRenameMapping.push({
        file: newTest._file,
        engnovateSlug: newTest.slug,
        existingDbSlug: oldRow.slug,
        matchMethod,
      });
    }

    const oldSections = oldRow.sections || [];
    const newSections = newTest.sections || [];
    const pSims = [0, 1, 2].map((i) =>
      jaccardSimilarity(oldSections[i]?.passage || "", newSections[i]?.passage || "")
    );
    const overallPassageSim = jaccardSimilarity(
      getCombinedPassage(oldSections),
      getCombinedPassage(newSections)
    );

    if (overallPassageSim < 0.65 || pSims.some((s) => s < 0.5)) {
      passageMismatchWarnings.push({
        file: newTest._file,
        newSlug: newTest.slug,
        dbSlug: oldRow.slug,
        matchMethod,
        overallPassageSim,
        perPassageSim: pSims,
        oldPassageTitles: oldSections.map((s) => s.title),
        newPassageTitles: newSections.map((s) => s.title),
      });
    }

    const oldQs = oldSections.flatMap((s) => s.questions || []);
    const newQs = newSections.flatMap((s) => s.questions || []);
    const oldByNum = new Map(oldQs.map((q) => [q.number, q]));
    const newByNum = new Map(newQs.map((q) => [q.number, q]));

    const buildGroupLookup = (secs) => {
      const map = new Map();
      for (const s of secs) {
        const qm = new Map((s.questions || []).map((q) => [q.id, q]));
        for (const g of s.groups || []) {
          const members = (g.questionIds || []).map((id) => qm.get(id)).filter(Boolean);
          for (const m of members) map.set(m.id, members);
        }
        for (const q of s.questions || []) {
          if (q.type === "mcq_multi" && !map.has(q.id)) {
            map.set(q.id, (s.questions || []).filter((x) => x.type === "mcq_multi" && x.prompt === q.prompt));
          }
        }
      }
      return map;
    };
    const oldGroupByQId = buildGroupLookup(oldSections);
    const newGroupByQId = buildGroupLookup(newSections);

    let exactCount = 0;
    let equivCount = 0;
    let variantCount = 0;
    let mcqFmtCount = 0;
    let substCount = 0;
    let oldExplViCount = 0;
    let oldExplEnCount = 0;
    let oldRefCount = 0;
    let safeCarryCount = 0;
    let blockedByAnsCount = 0;
    let blockedByShiftCount = 0;
    let missingExplViCount = 0;

    const maxQ = Math.max(40, ...newQs.map((q) => q.number), ...oldQs.map((q) => q.number));
    for (let n = 1; n <= maxQ; n++) {
      const oq = oldByNum.get(n);
      const nq = newByNum.get(n);
      if (!oq && !nq) continue;
      existingExplanationsSummary.totalMatchedQuestions++;

      const hasVi = isValidExplanation(oq?.explanation_vi);
      const hasEn = isValidExplanation(oq?.explanation_en);
      const hasRef = Boolean(oq?.sectionRef && String(oq.sectionRef).trim().length >= 1);
      if (hasVi) { oldExplViCount++; existingExplanationsSummary.questionsWithOldExplVi++; }
      else { missingExplViCount++; existingExplanationsSummary.questionsMissingOldExplVi++; }
      if (hasEn) { oldExplEnCount++; existingExplanationsSummary.questionsWithOldExplEn++; }
      if (hasRef) { oldRefCount++; existingExplanationsSummary.questionsWithOldSectionRef++; }

      const cmp = compareQuestionAnswers(
        oq,
        nq,
        oq ? oldGroupByQId.get(oq.id) : null,
        nq ? newGroupByQId.get(nq.id) : null
      );

      if (cmp.status === "exact_match") exactCount++;
      else if (cmp.status === "equivalent_format") equivCount++;
      else if (cmp.status === "variant_subset_or_superset") {
        variantCount++;
        variantDiffs.push({
          file: newTest._file,
          dbSlug: oldRow.slug,
          questionNumber: n,
          oldType: oq?.type || null,
          newType: nq?.type || null,
          oldPrompt: oq?.prompt || "",
          newPrompt: nq?.prompt || "",
          oldAnswers: oq?.correctAnswers || [],
          newAnswers: nq?.correctAnswers || [],
        });
      } else if (cmp.status === "mcq_multi_slot_format_diff") {
        mcqFmtCount++;
        mcqMultiFormatDiffs.push({
          file: newTest._file,
          dbSlug: oldRow.slug,
          questionNumber: n,
          oldAnswers: oq?.correctAnswers || [],
          newAnswers: nq?.correctAnswers || [],
          oldPool: cmp.oldPool,
          newPool: cmp.newPool,
        });
      } else {
        substCount++;
        substantiveAnswerDiffs.push({
          file: newTest._file,
          dbSlug: oldRow.slug,
          newSlug: newTest.slug,
          title_en: oldRow.title_en,
          overallPassageSim,
          questionNumber: n,
          oldType: oq?.type || null,
          newType: nq?.type || null,
          oldPrompt: oq?.prompt || "",
          newPrompt: nq?.prompt || "",
          oldAnswers: oq?.correctAnswers || [],
          newAnswers: nq?.correctAnswers || [],
          oldExplanationVi: oq?.explanation_vi || "",
          oldExplanationEn: oq?.explanation_en || "",
          oldSectionRef: oq?.sectionRef || "",
        });
      }

      if (hasVi || hasEn) {
        if (overallPassageSim < 0.65) {
          blockedByShiftCount++;
          existingExplanationsSummary.questionsBlockedByPassageOrShift++;
        } else if (cmp.status === "substantive_mismatch") {
          blockedByAnsCount++;
          existingExplanationsSummary.questionsBlockedByAnswerDiff++;
        } else {
          safeCarryCount++;
          existingExplanationsSummary.questionsSafeToCarryExplanation++;
        }
      }
    }

    if (oldExplViCount > 0) existingExplanationsSummary.testsWithExplanationsVi++;
    if (oldExplEnCount > 0) existingExplanationsSummary.testsWithExplanationsEn++;
    if (oldRefCount > 0) existingExplanationsSummary.testsWithSectionRef++;

    const perTestExpl = {
      file: newTest._file,
      dbSlug: oldRow.slug,
      dbId: oldRow._dbId,
      is_published: oldRow._isPublished,
      oldExplViCount,
      oldExplEnCount,
      oldRefCount,
      safeCarryCount,
      blockedByAnsCount,
      blockedByShiftCount,
      missingExplViCount,
    };
    existingExplanationsSummary.perTest.push(perTestExpl);
    if (missingExplViCount > 0 || blockedByAnsCount > 0 || blockedByShiftCount > 0) {
      existingExplanationsSummary.perTestWithMissingOrBlocked.push(perTestExpl);
    }

    matchedSummary.push({
      file: newTest._file,
      dbSlug: oldRow.slug,
      newSlug: newTest.slug,
      matchMethod,
      is_published: oldRow._isPublished,
      overallPassageSim,
      perPassageSim: pSims,
      exactMatch: exactCount,
      equivalentFormat: equivCount,
      variantDiff: variantCount,
      mcqMultiFormatDiff: mcqFmtCount,
      substantiveDiff: substCount,
      oldExplViCount,
      oldExplEnCount,
    });
  }

  // Classify substantive diffs into clean review buckets
  const STRUCTURAL_SHIFT_SLUGS = new Set([
    "ielts-recent-actual-test-2-academic-reading-test-3",
    "ielts-practice-test-plus-1-academic-reading-test-3",
    "ielts-recent-actual-test-1-academic-reading-test-4",
  ]);
  const substantiveDiffBuckets = {
    numberingShiftOrTypeRestructure: substantiveAnswerDiffs.filter((d) => STRUCTURAL_SHIFT_SLUGS.has(d.dbSlug)),
    tfngToYnngPolarityPreserved: substantiveAnswerDiffs.filter(
      (d) =>
        !STRUCTURAL_SHIFT_SLUGS.has(d.dbSlug) &&
        d.oldType === "tfng" &&
        d.newType === "ynng" &&
        ((d.oldAnswers[0] === "TRUE" && d.newAnswers[0] === "YES") ||
          (d.oldAnswers[0] === "FALSE" && d.newAnswers[0] === "NO") ||
          (d.oldAnswers[0] === "NOT GIVEN" && d.newAnswers[0] === "NOT GIVEN"))
    ),
    genuineAnswerKeyDifferences: substantiveAnswerDiffs.filter(
      (d) =>
        !STRUCTURAL_SHIFT_SLUGS.has(d.dbSlug) &&
        !(
          d.oldType === "tfng" &&
          d.newType === "ynng" &&
          ((d.oldAnswers[0] === "TRUE" && d.newAnswers[0] === "YES") ||
            (d.oldAnswers[0] === "FALSE" && d.newAnswers[0] === "NO") ||
            (d.oldAnswers[0] === "NOT GIVEN" && d.newAnswers[0] === "NOT GIVEN"))
        )
    ),
  };

  // ===========================================================================
  // BUILD FINAL REPORT
  // ===========================================================================
  const engnovateTypes = Object.keys(questionTypeCounts).sort();
  const unsupportedByFe = engnovateTypes.filter((t) => !FE_QUESTION_TYPES.has(t));
  const feTypesNotInEngnovate = [...FE_QUESTION_TYPES].filter((t) => !questionTypeCounts[t]);

  const report = {
    meta: {
      generatedAt: new Date().toISOString(),
      auditVersion: "v2-post-phaseA-band9-cleanup",
      inputDir: INPUT_DIR,
      inputFilesCount: inputFiles.length,
      fileStats,
      totalNewTests: newTests.length,
      totalNewQuestions: newTests.reduce(
        (acc, t) => acc + (t.sections || []).reduce((a, s) => a + (s.questions || []).length, 0),
        0
      ),
      existingSources: {
        totalExistingArchiveTests: existingTests.length,
        archiveSourceBreakdown: existingSourceStats,
        repoSeedReadingTests: repoSeedTests,
      },
    },
    check1_schemaAndTypeMapping: {
      typeComparison: {
        engnovateGroupTypeCounts: groupTypeCounts,
        engnovateQuestionTypeCounts: questionTypeCounts,
        frontendSupportedTypes: [...FE_QUESTION_TYPES],
        unsupportedTypesRequiringRenameOrUi: unsupportedByFe.map((t) => ({
          engnovateType: t,
          questionCount: questionTypeCounts[t],
          groupCount: groupTypeCounts[t],
          recommendedFrontendType: t === "diagram_labeling" ? "map_labelling" : "NEW_UI_REQUIRED",
          notes:
            t === "diagram_labeling"
              ? "Rename 'diagram_labeling' -> 'map_labelling' and move sharedContent.images[0] -> group.diagram: { imageUrl, alt, label }. Note: QuestionGroupDiagram only supports 1 imageUrl; multi-image groups must be split or DiagramViewer extended."
              : "",
        })),
        feTypesNotPresentInEngnovate: feTypesNotInEngnovate,
      },
      sharedContentAudit: {
        kindCounts: sharedContentKindCounts,
        byGroupType: sharedContentByGroupType,
        unsupportedKinds: Object.keys(sharedContentKindCounts).filter((k) => !FE_SHARED_CONTENT_KINDS.has(k)),
        redundantTextFieldCounts: {
          tableGroupsWithBothTableAndText: redundantSharedContentText.table,
          notesGroupsWithBothNotesAndText: redundantSharedContentText.notes,
          plainGroupsCount: redundantSharedContentText.plain,
          tableTextBlankMismatchCount: redundantSharedContentText.tableTextBlankMismatch.length,
          notesTextBlankMismatchCount: redundantSharedContentText.notesTextBlankMismatch.length,
          tableTextBlankMismatch: redundantSharedContentText.tableTextBlankMismatch,
          notesTextBlankMismatch: redundantSharedContentText.notesTextBlankMismatch,
        },
        noteCompletionAudit,
      },
      wordLimitAudit: {
        uniqueValues: wordLimitCounts,
        invalidNumberModeCount: wordLimitNumberModeMismatch.length,
        invalidNumberModeNote:
          "Engnovate uses numberMode='word_and_number', whereas src/lib/test-schema.ts requires 'word_or_number' | 'word_only' | 'number_only'. Must normalize on import.",
        missingWordLimitOnCompletionCount: missingWordLimitOnCompletion.length,
        missingWordLimitOnCompletion,
        instructionVsWordLimitMismatchCount: wordLimitInstructionMismatch.length,
        instructionVsWordLimitMismatches: wordLimitInstructionMismatch,
        correctAnswersExceedingOwnWordLimitCount: answerExceedsOwnWordLimit.length,
        correctAnswersExceedingOwnWordLimit: answerExceedsOwnWordLimit,
      },
      answerBankAndOptionsAudit: {
        answerBankIssueCount: answerBankIssues.length,
        answerBankIssues,
        allowReuseMismatchCount: allowReuseMismatches.length,
        allowReuseMismatches,
        cmsMissingRequiredOptionsCount: cmsMissingOptions.length,
        cmsMissingRequiredOptions: cmsMissingOptions,
        zodStrictQuestionOptionsMissing: {
          note: "src/lib/test-schema.ts (testQuestionSchema L133-149) checks q.options.length >= 2 directly even when group.answerBank is populated. Populate q.options from group.answerBank during import if validating against fullReadingTestSchema.",
          ...zodMissingOptionsCount,
        },
        zodStrictPromptUnder5Chars: {
          note: "src/lib/test-schema.ts (L124) requires prompt.length >= 5 on all questions, whereas validateTestForPublish (L889) allows short prompts when covered by sharedContent {{n}}.",
          ...zodShortPromptCount,
        },
      },
      frontendRendererCompatibility: {
        escapedAsterisksAudit: {
          note: "CRITICAL UI GAP: Neither parseInlineMarkdown() in src/components/exam/annotatable-passage.tsx (L78-140) nor renderFormattedText() in src/components/exam/question-group-renderer.tsx (L62-95) unescapes '\\*'. Without adding '\\*' -> literal '*' handling in those 2 functions, footnotes will display a visible backslash.",
          totalOccurrences: escapedAsteriskAudit.totalOccurrences,
          passagesAffected: escapedAsteriskAudit.passagesAffected,
          questionsOrGroupsAffected: escapedAsteriskAudit.questionsOrGroupsAffected,
          affectedTestsCount: escapedAsteriskAudit.affectedTests.size,
          affectedTests: [...escapedAsteriskAudit.affectedTests].sort(),
          samples: escapedAsteriskAudit.samples,
        },
        standaloneParagraphLabelPassages: {
          note: "src/lib/test-groups.ts detectParagraphLabel() (L644-649) does not recognize standalone 'A' / '**A**' / 'A.' paragraph blocks (used by Group Practice passageRange filtering).",
          count: standaloneParagraphLabelPassages.length,
          samples: standaloneParagraphLabelPassages.slice(0, 15),
        },
      },
      moduleVsTitleMismatchCount: moduleVsTitleMismatch.length,
      moduleVsTitleMismatch,
      missingTopLevelFieldsForStrictSchema: missingTopLevelFields,
      schemaLengthViolationsCount: schemaLengthViolations.length,
      schemaLengthViolations,
      htmlNoiseAudit: {
        htmlEntityOccurrencesCount: htmlEntityOccurrences.length,
        htmlEntityOccurrences,
        htmlTagOccurrencesCount: htmlTagOccurrences.length,
        htmlTagOccurrences,
      },
    },
    check2_dataIntegrity: {
      duplicateSlugsInNewFiles: duplicateSlugsInNew,
      duplicateCanonicalSlugsInNewFiles: duplicateCanonicalSlugsInNew,
      duplicateGlobalQuestionIdsCount: duplicateGlobalQuestionIds.length,
      duplicateGlobalQuestionIdsSample: duplicateGlobalQuestionIds.slice(0, 10),
      perTestStructuralIssuesCount: testIntegrityIssues.length,
      perTestStructuralIssues: testIntegrityIssues,
      emptyFields: {
        passageEmptyOrShortCount: emptyFields.passageEmptyOrShort.length,
        passageEmptyOrShort: emptyFields.passageEmptyOrShort,
        promptEmptyCount: emptyFields.promptEmpty.length,
        promptEmpty: emptyFields.promptEmpty,
        sectionInstructionEmptyCount: emptyFields.sectionInstructionEmpty.length,
        sectionInstructionEmpty: emptyFields.sectionInstructionEmpty,
        groupInstructionEmptyCount: emptyFields.groupInstructionEmpty.length,
        groupInstructionEmpty: emptyFields.groupInstructionEmpty,
        correctAnswersEmptyCount: emptyFields.correctAnswersEmpty.length,
        correctAnswersEmpty: emptyFields.correctAnswersEmpty,
        suspiciousAnswersCount: emptyFields.suspiciousAnswers.length,
        suspiciousAnswers: emptyFields.suspiciousAnswers,
      },
      inlineBlankPlaceholderIssuesCount: inlineBlankIssues.length,
      inlineBlankPlaceholderIssues: inlineBlankIssues,
      groupQuestionSyncIssuesCount: groupSyncIssues.length,
      groupQuestionSyncIssues: groupSyncIssues,
      matchingHeadingsAudit,
      mcqMultiAudit: {
        ...mcqMultiAudit,
        graderCompatibilityVerdict:
          mcqMultiAudit.anomalies.length === 0
            ? `100% compatible with gradeMultiNumberMcqGroup (${mcqMultiAudit.totalGroups}/${mcqMultiAudit.totalGroups} groups). Recommend populating group.maxSelections & group.sharedPrompt on import.`
            : `${mcqMultiAudit.totalGroups - mcqMultiAudit.anomalies.length}/${mcqMultiAudit.totalGroups} groups compatible with gradeMultiNumberMcqGroup; ${mcqMultiAudit.anomalies.length} anomalous group(s) MUST be split/fixed before import (merged pairs break both UI and grader!).`,
      },
      diagramLabelingAudit: {
        ...diagramAudit,
        uniqueImageRefs: diagramUrlToUsage.size,
        duplicateImageRefs: [...diagramUrlToUsage.entries()]
          .filter(([, uses]) => uses.length > 1)
          .map(([url, uses]) => ({ url, uses })),
      },
    },
    check3_crossCheckWithExisting: {
      summary: {
        totalNewTests: newTests.length,
        totalExistingDbTests: existingTests.length,
        matchedTestsCount: matchedPairs.length,
        trulyNewTestsCount: trulyNewTests.length,
        onlyInExistingDbCount: onlyInExistingDb.length,
        slugRenameMappingCount: slugRenameMapping.length,
        passageMatchedButDifferentTitleOrSlugCount: passageMatchedUnmatched.length,
        passageMismatchWarningsCount: passageMismatchWarnings.length,
        testsWithZeroSubstantiveAnswerDiff: matchedSummary.filter((m) => m.substantiveDiff === 0).length,
        testsWithSubstantiveAnswerDiff: matchedSummary.filter((m) => m.substantiveDiff > 0).length,
        totalSubstantiveAnswerDiffs: substantiveAnswerDiffs.length,
        substantiveBreakdown: {
          numberingShiftOrTypeRestructure: substantiveDiffBuckets.numberingShiftOrTypeRestructure.length,
          tfngToYnngPolarityPreserved: substantiveDiffBuckets.tfngToYnngPolarityPreserved.length,
          genuineAnswerKeyDifferences: substantiveDiffBuckets.genuineAnswerKeyDifferences.length,
        },
        totalVariantSubsetOrSupersetDiffs: variantDiffs.length,
        totalMcqMultiSlotFormatDiffs: mcqMultiFormatDiffs.length,
      },
      slugRenameMapping,
      trulyNewTests,
      onlyInExistingDb,
      passageMatchedUnmatched,
      passageMismatchWarnings,
      substantiveDiffBuckets,
      substantiveAnswerDiffs,
      variantSubsetOrSupersetDiffs: variantDiffs,
      mcqMultiSlotFormatDiffs: mcqMultiFormatDiffs,
      existingExplanationsInventory: existingExplanationsSummary,
      matchedTestsSummary: matchedSummary,
    },
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2), "utf8");

  // Print concise structured console summary
  console.log("=== AUDIT V2 COMPLETE ===");
  console.log("Report written to:", OUT_PATH);
  console.log(`New tests: ${report.meta.totalNewTests} | Questions: ${report.meta.totalNewQuestions}`);
  console.log(`Existing DB archive tests: ${existingTests.length} | Repo seeds: ${repoSeedTests.length}`);
  console.log("\n--- CHECK 1: SCHEMA & FRONTEND ---");
  console.log("Unsupported question types:", unsupportedByFe);
  console.log("Unsupported sharedContent kinds:", report.check1_schemaAndTypeMapping.sharedContentAudit.unsupportedKinds);
  console.log("wordLimit invalid numberMode:", wordLimitNumberModeMismatch.length);
  console.log("wordLimit missing on completion:", missingWordLimitOnCompletion.length);
  console.log("wordLimit instruction mismatch:", wordLimitInstructionMismatch.length);
  console.log("correctAnswers exceeding own wordLimit:", answerExceedsOwnWordLimit.length);
  console.log("noteCompletionAudit:", { ...noteCompletionAudit, problemGroups: noteCompletionAudit.problemGroups.length });
  console.log("answerBank issues:", answerBankIssues.length);
  console.log("CMS missing options:", cmsMissingOptions.length, "| Zod strict missing q.options:", zodMissingOptionsCount.total, zodMissingOptionsCount.byType);
  console.log("Zod strict prompt < 5 chars:", zodShortPromptCount.total, zodShortPromptCount.byType);
  console.log("Escaped asterisks \\*:", { total: escapedAsteriskAudit.totalOccurrences, passages: escapedAsteriskAudit.passagesAffected, qOrGroups: escapedAsteriskAudit.questionsOrGroupsAffected, tests: escapedAsteriskAudit.affectedTests.size });
  console.log("Standalone A. passage labels:", standaloneParagraphLabelPassages.length);
  console.log("HTML entities:", htmlEntityOccurrences.length, "| HTML tags:", htmlTagOccurrences.length);
  console.log("Module vs title mismatches:", moduleVsTitleMismatch.length);
  console.log("\n--- CHECK 2: DATA INTEGRITY ---");
  console.log("Duplicate slugs:", duplicateSlugsInNew.length, "| Duplicate canonical slugs:", duplicateCanonicalSlugsInNew.length);
  console.log("Per-test structural issues:", testIntegrityIssues.length, testIntegrityIssues);
  console.log("Empty fields:", {
    passage: emptyFields.passageEmptyOrShort.length,
    prompt: emptyFields.promptEmpty.length,
    secInstr: emptyFields.sectionInstructionEmpty.length,
    grpInstr: emptyFields.groupInstructionEmpty.length,
    ans: emptyFields.correctAnswersEmpty.length,
    suspiciousAns: emptyFields.suspiciousAnswers.length,
  });
  console.log("Inline blank issues:", inlineBlankIssues.length);
  console.log("Group/Q sync issues:", groupSyncIssues.length);
  console.log("Matching headings:", {
    groups: matchingHeadingsAudit.totalGroups,
    qs: matchingHeadingsAudit.totalQuestions,
    fallbackQuestionN: matchingHeadingsAudit.fallbackQuestionNCount,
    validParagraphPrompt: matchingHeadingsAudit.validParagraphPromptCount,
    otherPrompt: matchingHeadingsAudit.otherPromptCount,
    labelNotInPassage: matchingHeadingsAudit.promptLabelNotInPassage.length,
  });
  console.log("MCQ Multi:", {
    groups: mcqMultiAudit.totalGroups,
    qs: mcqMultiAudit.totalQuestions,
    sharedArrayGroups: mcqMultiAudit.sharedArrayAcrossSlotsGroups,
    splitSlotGroups: mcqMultiAudit.splitSlotGroups,
    missingMaxSelections: mcqMultiAudit.missingMaxSelections,
    missingSharedPrompt: mcqMultiAudit.missingSharedPrompt,
    anomalies: mcqMultiAudit.anomalies.length,
  });
  console.log("Diagrams:", {
    groups: diagramAudit.totalGroups,
    qs: diagramAudit.totalQuestions,
    totalImageRefs: diagramAudit.totalImageRefs,
    externalUrls: diagramAudit.externalEngnovateUrls,
    localPaths: diagramAudit.localRelativePaths,
    alreadyInPublic: diagramAudit.alreadyInPublicDiagramsDir,
    inReadImagesNeedsCopy: diagramAudit.inDownloadsReadImagesOnly,
    stillNeedsDownload: diagramAudit.stillNeedsDownloadFromWeb,
    multiImageGroups: diagramAudit.multiImageGroups.length,
    zeroImageGroups: diagramAudit.zeroImageGroups.length,
  });
  console.log("\n--- CHECK 3: CROSS-CHECK VS EXISTING DB ---");
  console.log("Summary:", report.check3_crossCheckWithExisting.summary);
  console.log("Explanations inventory:", {
    matchedTests: existingExplanationsSummary.totalMatchedTests,
    testsWithVi: existingExplanationsSummary.testsWithExplanationsVi,
    testsWithEn: existingExplanationsSummary.testsWithExplanationsEn,
    testsWithRef: existingExplanationsSummary.testsWithSectionRef,
    qWithVi: existingExplanationsSummary.questionsWithOldExplVi,
    qWithEn: existingExplanationsSummary.questionsWithOldExplEn,
    qMissingVi: existingExplanationsSummary.questionsMissingOldExplVi,
    qSafeCarry: existingExplanationsSummary.questionsSafeToCarryExplanation,
    qBlockedAns: existingExplanationsSummary.questionsBlockedByAnswerDiff,
    qBlockedPassage: existingExplanationsSummary.questionsBlockedByPassageOrShift,
  });
}

main();
