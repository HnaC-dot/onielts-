#!/usr/bin/env node
/**
 * Merge & Normalize Script for Audited Engnovate IELTS Reading Datasets (252 tests)
 *
 * Non-destructive on source files:
 * - Reads 10 audited files from `/Users/paull/Downloads/read/engnovate_reading_*.json`
 * - Reads 254 existing web archives from `/Users/paull/Downloads/` to preserve DB slugs,
 *   metadata, and verified `explanation_vi` / `explanation_en` on matching questions
 * - Applies verified updated explanations from `--overrides` (reading_explanation_overrides.json)
 * - Outputs schema-compliant merged files to `/Users/paull/Downloads/read/reading_import_ready/`
 */

import fs from "node:fs";
import path from "node:path";

function getArg(name, fallback) {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

const INPUT_DIR = getArg("input-dir", "/Users/paull/Downloads/read");
const ARCHIVES_BASE = getArg("archives-base", "/Users/paull/Downloads");
const PROJECT_ROOT = getArg("project-root", "/Users/paull/onielts-temp");
const OUT_DIR = getArg("out-dir", path.join(INPUT_DIR, "reading_import_ready"));
const DB_META_PATH = getArg(
  "db-meta",
  "/Users/paull/.gemini/antigravity-cli/brain/a87ef587-ffbd-4a47-9946-c3bcd464a5bd/scratch/diff_report_pre_phaseA_backup.json"
);
const OVERRIDES_PATH = getArg(
  "overrides",
  path.join(INPUT_DIR, "reading_explanation_overrides.json")
);

const PUBLIC_DIAGRAMS_DIR = path.join(PROJECT_ROOT, "public/images/reading-diagrams");
const DIAGRAM_MANIFEST_PATH = path.join(INPUT_DIR, "diagram_download_manifest.json");

const COLLINS_LOCAL_IMAGE_MAP = {
  "collins_t2_p3_crowdmapping.png": {
    publicPath: "/images/reading-diagrams/collins-practice-tests-for-ielts-1-academic-reading-test-2-q30-34.png",
    label: "Crowdmapping Crisis-Mapping Workflow Diagram (Q30–34)",
    alt: "Diagram showing the crowdmapping workflow from social media reports and SMS to live crisis map stages (A–E) for Questions 30–34",
  },
  "collins_t4_p1_hailstone.png": {
    publicPath: "/images/reading-diagrams/collins-practice-tests-for-ielts-1-academic-reading-test-4-q9-16.png",
    label: "Hailstone Formation & Cloud Layers Diagram (Q9–16)",
    alt: "Cross-section diagram of a thundercloud showing hailstone formation stages and atmospheric layers for Questions 9–16",
  },
  "collins_t7_p2_ant_nest.png": {
    publicPath: "/images/reading-diagrams/collins-practice-tests-for-ielts-2-academic-reading-test-3-q24-26.png",
    label: "Leaf-Cutter Ant Nest Cross-Section Diagram (Q24–26)",
    alt: "Cross-section diagram of an underground leaf-cutter ant nest showing chambers and ventilation tunnels for Questions 24–26",
  },
  "collins_t8_p1_meteor.png": {
    publicPath: "/images/reading-diagrams/collins-practice-tests-for-ielts-2-academic-reading-test-4-q7-13.png",
    label: "Meteor Entry & Atmospheric Layers Diagram (Q7–13)",
    alt: "Diagram showing meteoroid entry, ablation, and impact stages through Earth's atmosphere for Questions 7–13",
  },
};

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

const BLANK_REGEX = /\{\{\s*(\d+)\s*\}\}/g;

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

// =============================================================================
// HELPERS
// =============================================================================
function extractBlankNumbers(text) {
  if (!text || typeof text !== "string") return [];
  const out = [];
  const re = new RegExp(BLANK_REGEX.source, "g");
  let m;
  while ((m = re.exec(text)) !== null) out.push(Number.parseInt(m[1], 10));
  return out;
}

function shiftBlanksInText(text, delta) {
  if (!text || typeof text !== "string") return text;
  return text.replace(BLANK_REGEX, (_, rawNum) => `{{${Number.parseInt(rawNum, 10) + delta}}}`);
}

function shiftSharedContentBlanks(sc, delta) {
  if (!sc) return sc;
  if (sc.text) sc.text = shiftBlanksInText(sc.text, delta);
  if (sc.table) {
    if (sc.table.title) sc.table.title = shiftBlanksInText(sc.table.title, delta);
    if (sc.table.headers) sc.table.headers = sc.table.headers.map((h) => shiftBlanksInText(h, delta));
    if (sc.table.rows) {
      sc.table.rows = sc.table.rows.map((r) => r.map((c) => shiftBlanksInText(c, delta)));
    }
  }
  if (sc.notes) {
    if (sc.notes.title) sc.notes.title = shiftBlanksInText(sc.notes.title, delta);
    for (const ns of sc.notes.sections || []) {
      if (ns.heading) ns.heading = shiftBlanksInText(ns.heading, delta);
      if (ns.bullets) ns.bullets = ns.bullets.map((b) => shiftBlanksInText(b, delta));
    }
  }
  if (sc.flowchart) {
    if (sc.flowchart.title) sc.flowchart.title = shiftBlanksInText(sc.flowchart.title, delta);
    if (sc.flowchart.steps) sc.flowchart.steps = sc.flowchart.steps.map((s) => shiftBlanksInText(s, delta));
  }
  return sc;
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
  if (!oldQ || !newQ) return "substantive_mismatch";
  const oldRaw = (oldQ.correctAnswers || []).map((a) => String(a).trim()).filter(Boolean);
  const newRaw = (newQ.correctAnswers || []).map((a) => String(a).trim()).filter(Boolean);

  if (oldQ.type === "mcq_multi" && newQ.type === "mcq_multi") {
    const oldPool = new Set(
      (oldGroupQs || [oldQ]).flatMap((q) => [...canonicalAnswerSet(q.correctAnswers || [], "mcq_multi")])
    );
    const newPool = new Set(
      (newGroupQs || [newQ]).flatMap((q) => [...canonicalAnswerSet(q.correctAnswers || [], "mcq_multi")])
    );
    const samePool = oldPool.size === newPool.size && [...oldPool].every((x) => newPool.has(x));
    return samePool ? "match" : "substantive_mismatch";
  }

  // Handle Cam 15 T2 Q38-40 tfng -> ynng same polarity
  if (oldQ.type === "tfng" && newQ.type === "ynng") {
    const mapTfng = { TRUE: "YES", FALSE: "NO", "NOT GIVEN": "NOT GIVEN" };
    if (mapTfng[oldRaw[0]?.toUpperCase()] === newRaw[0]?.toUpperCase()) {
      return "tfng_to_ynng_same_polarity";
    }
  }

  const oldSet = canonicalAnswerSet(oldRaw, oldQ.type);
  const newSet = canonicalAnswerSet(newRaw, newQ.type);
  if (oldSet.size === newSet.size && [...oldSet].every((x) => newSet.has(x))) return "match";

  const oldNorm = new Set([...oldSet].map(canonicalizeSpellingAndNums));
  const newNorm = new Set([...newSet].map(canonicalizeSpellingAndNums));
  if (oldNorm.size === newNorm.size && [...oldNorm].every((x) => newNorm.has(x))) return "match";

  if (CHOICE_TYPES.has(newQ.type) && newQ.type !== "mcq_multi") return "substantive_mismatch";

  let overlap = 0;
  for (const x of oldNorm) if (newNorm.has(x)) overlap++;
  if (overlap > 0) return "variant_match";

  return "substantive_mismatch";
}

function buildCanonicalSlug(test) {
  const slug = (test.slug || "").trim().toLowerCase();
  const fcSlug = slug.match(/^forecast-ielts-(academic|general)-reading-test-(\d+)-(q[1-4])-(\d{4})/);
  if (fcSlug) {
    return `forecast-ielts-${fcSlug[1]}-reading-${fcSlug[3]}-${fcSlug[4]}-test-${fcSlug[2]}`;
  }
  return slug;
}

function isWordLimitDirectiveLine(line) {
  const plain = line.replace(/^\*{1,2}|\*{1,2}$/g, "").trim();
  return (
    /^(?:Choose|Write)\s+(?:NO\s+MORE\s+THAN|ONE|TWO|THREE|FOUR|A\s+NUMBER)/i.test(plain) &&
    !/\{\{\d+\}\}/.test(plain)
  );
}

function reconstructNotesFromSharedText(group) {
  const sc = group.sharedContent;
  if (!sc || sc.kind !== "notes" || !sc.text) return { changed: false };

  const textBlanks = extractBlankNumbers(sc.text);
  const existingBlanks = [];
  for (const sec of sc.notes?.sections || []) {
    if (sec.heading) existingBlanks.push(...extractBlankNumbers(sec.heading));
    for (const b of sec.bullets || []) existingBlanks.push(...extractBlankNumbers(b));
  }
  const existingSet = new Set(existingBlanks);
  const missingAnyBlank = textBlanks.some((n) => !existingSet.has(n));
  const emptySections = !(sc.notes?.sections?.length);

  if (!missingAnyBlank && !emptySections) {
    return { changed: false, alreadyValid: true };
  }

  const rawLines = sc.text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const contentLines = [];
  for (const line of rawLines) {
    if (contentLines.length === 0 && isWordLimitDirectiveLine(line)) {
      continue;
    }
    contentLines.push(line);
  }

  const isStandaloneBoldHeading = (line) =>
    /^\*\*[^*]+\*\*$/.test(line) && !/\{\{\d+\}\}/.test(line) && !/^[-•*]\s+/.test(line);

  let title = (sc.notes?.title || "").trim() || undefined;
  if (title && isWordLimitDirectiveLine(title)) title = undefined;

  let startIdx = 0;
  if (contentLines.length >= 2 && isStandaloneBoldHeading(contentLines[0])) {
    const firstBold = contentLines[0].replace(/^\*\*|\*\*$/g, "").trim();
    if (!title) title = firstBold;
    startIdx = 1;
  }

  const sections = [];
  let current = null;
  for (let i = startIdx; i < contentLines.length; i++) {
    const line = contentLines[i];
    if (isStandaloneBoldHeading(line)) {
      const headingText = line.replace(/^\*\*|\*\*$/g, "").trim();
      current = { heading: headingText, bullets: [] };
      sections.push(current);
      continue;
    }
    const bulletText = line.replace(/^[-•*]\s+/, "").trim();
    if (!bulletText) continue;
    if (!current) {
      current = { bullets: [] };
      sections.push(current);
    }
    current.bullets.push(bulletText);
  }

  const cleanedSections = sections.filter(
    (s) => s.bullets.length > 0 || (s.heading && extractBlankNumbers(s.heading).length > 0)
  );

  // Verify 100% blank preservation
  const rebuiltBlanks = new Set();
  for (const s of cleanedSections) {
    if (s.heading) extractBlankNumbers(s.heading).forEach((n) => rebuiltBlanks.add(n));
    for (const b of s.bullets) extractBlankNumbers(b).forEach((n) => rebuiltBlanks.add(n));
  }
  const missing = textBlanks.filter((n) => !rebuiltBlanks.has(n));
  if (missing.length > 0) {
    throw new Error(`Failed to reconstruct notes for ${group.id}: missing blanks ${missing.join(",")}`);
  }

  sc.notes = {
    ...(title ? { title } : {}),
    sections: cleanedSections,
  };
  return { changed: true };
}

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

  const liveDbMetaBySlug = new Map();
  if (DB_META_PATH && fs.existsSync(DB_META_PATH)) {
    const oldDiff = JSON.parse(fs.readFileSync(DB_META_PATH, "utf8"));
    const c3 = oldDiff?.check3_crossCheckWithExisting;
    for (const item of c3?.existingExplanationsInventory?.perTest || []) {
      liveDbMetaBySlug.set(item.dbSlug, { id: item.dbId, is_published: item.is_published });
    }
    for (const item of c3?.onlyInExistingDb || []) {
      liveDbMetaBySlug.set(item.slug, { id: item.id, is_published: item.is_published });
    }
  }

  const bySlug = new Map();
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
    for (const t of items) {
      if (!t?.slug || !Array.isArray(t.sections)) continue;
      const meta = liveDbMetaBySlug.get(t.slug);
      bySlug.set(t.slug, {
        ...t,
        _archiveSource: src.name,
        _dbId: meta?.id || t.id || null,
        _isPublished: meta?.is_published ?? t.is_published ?? true,
      });
    }
  }
  return bySlug;
}

// =============================================================================
// MAIN MERGE PIPELINE
// =============================================================================
function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const existingBySlug = loadExistingArchives();
  const diagramManifest = fs.existsSync(DIAGRAM_MANIFEST_PATH)
    ? JSON.parse(fs.readFileSync(DIAGRAM_MANIFEST_PATH, "utf8"))
    : [];
  const manifestByUrl = new Map(diagramManifest.map((d) => [d.url, d]));

  const overridesRaw = fs.existsSync(OVERRIDES_PATH)
    ? JSON.parse(fs.readFileSync(OVERRIDES_PATH, "utf8"))
    : {};
  const overrides = overridesRaw.overrides || overridesRaw;

  const inputFiles = fs
    .readdirSync(INPUT_DIR)
    .filter((f) => f.startsWith("engnovate_reading_") && f.endsWith(".json"))
    .sort();

  const stats = {
    totalTests: 0,
    totalQuestions: 0,
    forecastSlugsKeptFromDb: 0,
    recentActual2T3CollapsedTo40: false,
    cam16T4DiagramSplit: false,
    cam17T1McqMultiSplit: false,
    officialPracticeT2HeadingsMapped: 0,
    diagramTypesRenamedToMapLabelling: 0,
    diagramGroupsConvertedToGroupDiagram: 0,
    wordLimitNumberModeNormalized: 0,
    wordLimitMaxNumbersFixed: 0,
    noteCompletionReconstructed: 0,
    redundantSharedTextStripped: 0,
    mcqMultiMetadataPopulated: 0,
    explanationsInheritedVerbatim: 0,
    explanationsAdaptedTfngToYnng: 0,
    explanationsAppliedFromOverrides: 0,
    explanationsStillPending: 0,
  };

  const allMergedTests = [];
  const pendingExplanations = [];
  const perFileSummary = [];

  for (const file of inputFiles) {
    const raw = JSON.parse(fs.readFileSync(path.join(INPUT_DIR, file), "utf8"));
    const items = Array.isArray(raw) ? raw : raw.results || [];
    const mergedForFile = [];

    for (const srcTest of items) {
      const test = structuredClone(srcTest);
      const canonicalSlug = buildCanonicalSlug(test);
      const oldTest = existingBySlug.get(test.slug) || existingBySlug.get(canonicalSlug);
      if (!oldTest) {
        throw new Error(`Unexpected unmatched test: ${test.slug} (canonical: ${canonicalSlug})`);
      }

      // 1. Preserve DB slug & top-level metadata
      if (test.slug !== oldTest.slug) {
        test.slug = oldTest.slug;
        stats.forecastSlugsKeptFromDb++;
      }

      const dbId = oldTest._dbId || `reading-${test.slug}`;
      const descVi =
        oldTest.description_vi && oldTest.description_vi.trim().length >= 10
          ? oldTest.description_vi.trim()
          : `Đề luyện tập IELTS Reading đầy đủ 40 câu (${test.title_vi || test.title_en}) kèm đáp án và giải thích chi tiết.`;
      const descEn =
        oldTest.description_en && oldTest.description_en.trim().length >= 10
          ? oldTest.description_en.trim()
          : `Full 40-question IELTS Reading practice test (${test.title_en}) with answer key and detailed explanations.`;

      // 2. Test-specific structural fixes BEFORE cross-matching explanations
      // 2a. Collapse ielts-recent-actual-test-2-academic-reading-test-3 from 42 -> 40 Qs
      if (test.slug === "ielts-recent-actual-test-2-academic-reading-test-3") {
        const p1 = test.sections[0];
        const p1g3 = p1.groups.find((g) => g.id === "p1-g3");
        if (p1g3 && p1g3.questionIds.length === 3) {
          const dropIds = new Set(p1g3.questionIds.slice(1));
          const keepId = p1g3.questionIds[0];
          p1.questions = p1.questions.filter((q) => !dropIds.has(q.id));
          const q13 = p1.questions.find((q) => q.id === keepId);
          q13.number = 13;
          q13.correctAnswers = ["C, E, F"]; // Single-slot mcq_multi format expected by evaluateAnswer()
          p1g3.questionIds = [keepId];
          p1g3.questionRange = { start: 13, end: 13 };
          p1g3.maxSelections = 3;
          p1g3.sharedPrompt = q13.prompt;

          // Shift P2 & P3 question numbers, ranges, and {{n}} blanks by -2
          for (const sec of [test.sections[1], test.sections[2]]) {
            for (const q of sec.questions) {
              q.number -= 2;
              if (q.prompt) q.prompt = shiftBlanksInText(q.prompt, -2);
            }
            for (const g of sec.groups || []) {
              g.questionRange = {
                start: g.questionRange.start - 2,
                end: g.questionRange.end - 2,
              };
              if (g.sharedContent) shiftSharedContentBlanks(g.sharedContent, -2);
            }
          }
          test.questionCount = 40;
          stats.recentActual2T3CollapsedTo40 = true;
        }
      }

      // 2b. Split Cambridge 17 Test 1 p2-g3 (Q23-26) into two independent mcq_multi groups
      if (test.slug === "cambridge-ielts-17-academic-reading-test-1") {
        const p2 = test.sections[1];
        const gIdx = p2.groups.findIndex((g) => g.id === "p2-g3");
        if (gIdx !== -1 && p2.groups[gIdx].questionIds.length === 4) {
          const orig = p2.groups[gIdx];
          const qById = new Map(p2.questions.map((q) => [q.id, q]));
          const firstIds = orig.questionIds.slice(0, 2);
          const secondIds = orig.questionIds.slice(2, 4);
          const gA = {
            ...structuredClone(orig),
            id: "p2-g3a",
            questionRange: { start: 23, end: 24 },
            questionIds: firstIds,
            maxSelections: 2,
            sharedPrompt: qById.get(firstIds[0]).prompt,
          };
          const gB = {
            ...structuredClone(orig),
            id: "p2-g3b",
            questionRange: { start: 25, end: 26 },
            questionIds: secondIds,
            maxSelections: 2,
            sharedPrompt: qById.get(secondIds[0]).prompt,
          };
          for (const id of firstIds) qById.get(id).groupId = "p2-g3a";
          for (const id of secondIds) qById.get(id).groupId = "p2-g3b";
          p2.groups.splice(gIdx, 1, gA, gB);
          stats.cam17T1McqMultiSplit = true;
        }
      }

      // 2c. Map Official Practice Materials Test 2 p1-g1 Q1-6 -> Paragraph A..F
      if (test.slug === "official-ielts-practice-materials-academic-reading-test-2") {
        const p1 = test.sections[0];
        const letters = ["A", "B", "C", "D", "E", "F"];
        for (let i = 0; i < 6; i++) {
          const q = p1.questions.find((x) => x.number === i + 1);
          if (q && /^Question\s+\d+$/i.test(q.prompt || "")) {
            q.prompt = `Paragraph ${letters[i]}`;
            stats.officialPracticeT2HeadingsMapped++;
          }
        }
      }

      // 3. Per-section & per-group schema normalizations
      for (const sec of test.sections) {
        const qById = new Map(sec.questions.map((q) => [q.id, q]));
        const nextGroups = [];

        for (const grp of sec.groups || []) {
          const memberQs = (grp.questionIds || []).map((id) => qById.get(id)).filter(Boolean);

          // 3a. Normalize wordLimit
          if (grp.wordLimit) {
            if (grp.wordLimit.numberMode === "word_and_number") {
              grp.wordLimit.numberMode = "word_or_number";
              stats.wordLimitNumberModeNormalized++;
            }
            if (test.slug === "collins-practice-tests-for-ielts-2-academic-reading-test-4" && grp.id === "p1-g1") {
              grp.wordLimit.maxNumbers = 2;
              stats.wordLimitMaxNumbersFixed++;
            }
          }

          // 3b. Populate mcq_multi metadata
          if (grp.type === "mcq_multi") {
            if (!grp.maxSelections) {
              grp.maxSelections = memberQs.length > 1 ? memberQs.length : 3;
            }
            if (!grp.sharedPrompt && memberQs[0]?.prompt) {
              grp.sharedPrompt = memberQs[0].prompt;
            }
            stats.mcqMultiMetadataPopulated++;
          }

          // 3c. Reconstruct empty note_completion notes.sections & strip redundant sharedContent.text
          if (grp.sharedContent?.kind === "notes") {
            const res = reconstructNotesFromSharedText(grp);
            if (res.changed) stats.noteCompletionReconstructed++;
            if (grp.sharedContent.text !== undefined) {
              delete grp.sharedContent.text;
              stats.redundantSharedTextStripped++;
            }
          } else if (grp.sharedContent?.kind === "table") {
            if (grp.sharedContent.text !== undefined) {
              delete grp.sharedContent.text;
              stats.redundantSharedTextStripped++;
            }
          }

          // 3d. Rename diagram_labeling -> map_labelling & move sharedContent.kind="diagram" -> group.diagram
          const isDiagramGroup =
            grp.type === "diagram_labeling" || grp.sharedContent?.kind === "diagram";
          if (isDiagramGroup) {
            if (grp.type === "diagram_labeling") {
              grp.type = "map_labelling";
              for (const q of memberQs) q.type = "map_labelling";
              stats.diagramTypesRenamedToMapLabelling++;
            }

            const rawImgs = grp.sharedContent?.images || [];
            const resolveDiagramAsset = (rawRef, rangeLabel) => {
              const base = path.basename(rawRef);
              if (COLLINS_LOCAL_IMAGE_MAP[base]) {
                const entry = COLLINS_LOCAL_IMAGE_MAP[base];
                const abs = path.join(PROJECT_ROOT, "public", entry.publicPath);
                if (!fs.existsSync(abs)) throw new Error(`Missing public diagram file: ${abs}`);
                return {
                  imageUrl: entry.publicPath,
                  label: entry.label,
                  alt: entry.alt,
                };
              }
              const m = manifestByUrl.get(rawRef);
              if (!m || !m.ok) {
                throw new Error(`Unmapped external diagram URL in ${test.slug} ${grp.id}: ${rawRef}`);
              }
              const abs = path.join(PROJECT_ROOT, "public", m.publicPath);
              if (!fs.existsSync(abs)) throw new Error(`Missing public diagram file: ${abs}`);
              return {
                imageUrl: m.publicPath,
                label: `Diagram (${sec.title || test.title_en} — ${rangeLabel})`,
                alt: `IELTS Reading diagram for ${sec.title || test.title_en}, ${rangeLabel}`,
              };
            };

            // Special split: Cambridge 16 Test 4 p1-g1 (Q1-6 has 2 images: 1-3 & 4-6)
            if (
              test.slug === "cambridge-ielts-16-academic-reading-test-4" &&
              grp.id === "p1-g1" &&
              rawImgs.length === 2 &&
              memberQs.length === 6
            ) {
              const firstIds = grp.questionIds.slice(0, 3);
              const secondIds = grp.questionIds.slice(3, 6);
              const g1 = {
                ...structuredClone(grp),
                id: "p1-g1a",
                questionRange: { start: 1, end: 3 },
                questionIds: firstIds,
                diagram: resolveDiagramAsset(rawImgs[0], "Questions 1–3"),
              };
              delete g1.sharedContent;
              const g2 = {
                ...structuredClone(grp),
                id: "p1-g1b",
                questionRange: { start: 4, end: 6 },
                questionIds: secondIds,
                diagram: resolveDiagramAsset(rawImgs[1], "Questions 4–6"),
              };
              delete g2.sharedContent;
              for (const id of firstIds) qById.get(id).groupId = "p1-g1a";
              for (const id of secondIds) qById.get(id).groupId = "p1-g1b";
              nextGroups.push(g1, g2);
              stats.cam16T4DiagramSplit = true;
              stats.diagramGroupsConvertedToGroupDiagram += 2;
              continue;
            }

            if (rawImgs.length !== 1) {
              throw new Error(`Expected 1 diagram image in ${test.slug} ${grp.id}, got ${rawImgs.length}`);
            }
            grp.diagram = resolveDiagramAsset(
              rawImgs[0],
              `Questions ${grp.questionRange.start}–${grp.questionRange.end}`
            );
            delete grp.sharedContent;
            stats.diagramGroupsConvertedToGroupDiagram++;
          }

          nextGroups.push(grp);
        }

        sec.groups = nextGroups;
      }

      // 4. Inherit verified explanation_vi / explanation_en from oldTest (or apply override)
      const oldSections = oldTest.sections || [];
      const oldQs = oldSections.flatMap((s) => s.questions || []);
      const oldByNum = new Map(oldQs.map((q) => [q.number, q]));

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
      const newGroupByQId = buildGroupLookup(test.sections);

      for (const sec of test.sections) {
        const groupById = new Map((sec.groups || []).map((g) => [g.id, g]));
        for (const q of sec.questions) {
          const oq = oldByNum.get(q.number);
          const overrideKey = `${test.slug}::q${q.number}`;
          const ov = overrides[overrideKey];

          const cmp = compareQuestionAnswers(
            oq,
            q,
            oq ? oldGroupByQId.get(oq.id) : null,
            newGroupByQId.get(q.id)
          );

          if (ov && ov.explanation_vi && ov.explanation_vi.trim().length >= 5) {
            q.explanation_vi = ov.explanation_vi.trim();
            q.explanation_en = (ov.explanation_en || "").trim();
            stats.explanationsAppliedFromOverrides++;
          } else if (cmp === "match" || cmp === "variant_match") {
            q.explanation_vi = (oq?.explanation_vi || "").trim();
            q.explanation_en = (oq?.explanation_en || "").trim();
            if (oq?.sectionRef) q.sectionRef = oq.sectionRef;
            stats.explanationsInheritedVerbatim++;
          } else if (cmp === "tfng_to_ynng_same_polarity") {
            // Adapt TRUE->YES / FALSE->NO labels in Cam 15 T2 Q38-40 explanations
            const adapt = (txt) =>
              String(txt || "")
                .replace(/\bTRUE\b/g, "YES")
                .replace(/\bFALSE\b/g, "NO")
                .trim();
            q.explanation_vi = adapt(oq?.explanation_vi);
            q.explanation_en = adapt(oq?.explanation_en);
            stats.explanationsAdaptedTfngToYnng++;
          } else {
            // Substantive answer difference without override yet -> collect for Step 4
            const grp = groupById.get(q.groupId);
            q.explanation_vi = "";
            q.explanation_en = "";
            stats.explanationsStillPending++;
            pendingExplanations.push({
              key: overrideKey,
              file,
              slug: test.slug,
              sectionTitle: sec.title,
              questionNumber: q.number,
              oldType: oq?.type || null,
              newType: q.type,
              groupInstruction: grp?.instruction || "",
              prompt: q.prompt,
              options: q.options || [],
              answerBank: grp?.answerBank || [],
              sharedContent: grp?.sharedContent || null,
              oldAnswers: oq?.correctAnswers || [],
              newAnswers: q.correctAnswers || [],
              oldExplanationVi: oq?.explanation_vi || "",
              oldExplanationEn: oq?.explanation_en || "",
              passage: sec.passage,
            });
          }
        }
      }

      // 5. Assemble final IeltsTest object matching fullReadingTestSchema
      const finalTest = {
        id: dbId,
        slug: test.slug,
        skill: "reading",
        module: test.module || "academic",
        title_vi: test.title_vi || test.title_en,
        title_en: test.title_en,
        description_vi: descVi,
        description_en: descEn,
        duration_minutes: test.duration_minutes || 60,
        difficulty: oldTest.difficulty || "band_6_7",
        questionCount: 40,
        is_published: Boolean(oldTest._isPublished ?? true),
        is_daily_eligible: Boolean(oldTest.is_daily_eligible ?? false),
        created_at: oldTest.created_at || "2026-12-06T00:00:00.000Z",
        sections: test.sections,
      };

      mergedForFile.push(finalTest);
      allMergedTests.push(finalTest);
      stats.totalTests++;
      stats.totalQuestions += finalTest.sections.reduce((a, s) => a + s.questions.length, 0);
    }

    const outFileName = file.replace(/^engnovate_reading_/, "merged_reading_");
    fs.writeFileSync(path.join(OUT_DIR, outFileName), JSON.stringify(mergedForFile, null, 2), "utf8");
    perFileSummary.push({ file: outFileName, tests: mergedForFile.length });
  }

  fs.writeFileSync(
    path.join(OUT_DIR, "ALL-252-reading-merged.json"),
    JSON.stringify(allMergedTests, null, 2),
    "utf8"
  );
  fs.writeFileSync(
    path.join(OUT_DIR, "pending_explanation_updates.json"),
    JSON.stringify(pendingExplanations, null, 2),
    "utf8"
  );
  fs.writeFileSync(
    path.join(OUT_DIR, "merge_summary.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), stats, perFileSummary }, null, 2),
    "utf8"
  );

  console.log("=== MERGE COMPLETE ===");
  console.log(JSON.stringify(stats, null, 2));
  console.log("Pending explanation updates:", pendingExplanations.length);
  if (pendingExplanations.length > 0) {
    for (const p of pendingExplanations) {
      console.log(`  - ${p.key} (${p.oldType}->${p.newType}): OLD=${JSON.stringify(p.oldAnswers)} NEW=${JSON.stringify(p.newAnswers)}`);
    }
  }
}

main();
