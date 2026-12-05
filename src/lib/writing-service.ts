import { countWords } from './writing-diff';
import { detectWritingInlineIssues } from './writing-inline-issues';
import type {
  GradingResult,
  RevisionComparison,
  RevisionMode,
  TaskGradingResult,
  WritingSubmitPayload,
  WritingTest,
} from './writing.types';

function roundToHalfBand(raw: number): number {
  return Math.round(Math.min(9, Math.max(0, raw)) * 2) / 2;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildMockTaskResult(
  partNumber: 1 | 2,
  essay: string,
  test: WritingTest
): TaskGradingResult {
  const wc = countWords(essay);
  const minWords = partNumber === 1 ? 150 : 250;
  const taskMeta = test.tasks[partNumber - 1];

  // Adjust mock scores smoothly based on actual essay length so testing feels responsive
  const lengthRatio = Math.min(1, wc / minWords);
  const baseScore =
    wc === 0
      ? 4.0
      : lengthRatio >= 1
      ? partNumber === 1
        ? 7.0
        : 7.5
      : lengthRatio >= 0.65
      ? 6.5
      : 5.5;

  const trScore = roundToHalfBand(baseScore + (lengthRatio >= 1 ? 0.5 : -0.5));
  const ccScore = roundToHalfBand(baseScore);
  const lrScore = roundToHalfBand(baseScore + 0.5);
  const graScore = roundToHalfBand(baseScore - (wc > 0 ? 0 : 0.5));
  const overallBand = roundToHalfBand((trScore + ccScore + lrScore + graScore) / 4);

  const grammarMistakes = detectWritingInlineIssues(essay).length;
  const vocabularyComplexity =
    overallBand >= 7.5
      ? 'C1 - Advanced'
      : overallBand >= 6.5
      ? 'B2 - Upper Intermediate'
      : 'B1 - Intermediate';
  const vocabularyRepetition =
    overallBand >= 7.5 ? 'Low' : overallBand >= 6.0 ? 'Moderate' : 'High';

  const feedback = wc < minWords
    ? `Bài viết có ${wc} từ, dưới yêu cầu ${minWords} từ.`
    : `Bài viết có ${wc} từ và đạt yêu cầu về độ dài.`;
  return {
    partNumber,
    overallBand,
    summaryMetrics: { vocabularyComplexity, grammarMistakes, vocabularyRepetition },
    criteria: {
      taskResponse: { score: trScore, comment: feedback },
      coherenceCohesion: { score: ccScore, comment: 'Chế độ luyện tập này chưa phân tích bố cục bài viết.' },
      lexicalResource: { score: lrScore, comment: 'Chế độ luyện tập này chưa phân tích cách dùng từ.' },
      grammaticalRangeAccuracy: { score: graScore, comment: 'Chế độ luyện tập này chưa phân tích ngữ pháp.' },
    },
    imageDescription: taskMeta.imageDescription,
    samples: taskMeta.samples,
  };
}

/**
 * Placeholder service: submits both essays for IELTS 4-criterion AI grading.
 * Replace with `POST /api/writing/submit` when Backend is ready.
 */
export async function submitWritingTest(
  payload: WritingSubmitPayload,
  test: WritingTest,
): Promise<GradingResult> {
  await sleep(1100);

  if (payload.testSlug !== test.slug) throw new Error("Writing test mismatch");
  const part1Essay =
    payload.answers.find((a) => a.partNumber === 1)?.essay ?? '';
  const part2Essay =
    payload.answers.find((a) => a.partNumber === 2)?.essay ?? '';

  const part1Result = buildMockTaskResult(1, part1Essay, test);
  const part2Result = buildMockTaskResult(2, part2Essay, test);

  // Official IELTS Writing weighting: Task 2 counts twice as much as Task 1
  const weightedOverall = roundToHalfBand(
    (part1Result.overallBand + part2Result.overallBand * 2) / 3
  );

  return {
    testSlug: payload.testSlug,
    overallBand: weightedOverall,
    gradedAt: new Date().toISOString(),
    tasks: {
      1: part1Result,
      2: part2Result,
    },
  };
}

function generateMockRevision(
  partNumber: 1 | 2,
  mode: RevisionMode,
  rawEssay: string
): RevisionComparison {
  const originalText = rawEssay.trim();

  let revisedText = originalText;

  if (mode === 'polished') {
    revisedText = originalText
      .replace(/\bshows\b/gi, 'illustrates')
      .replace(/\bvery fast\b/gi, 'rapidly')
      .replace(/\ba little bit\b/gi, 'moderately')
      .replace(/\bwent up\b/gi, 'rose')
      .replace(/\bstayed almost the same\b/gi, 'remained virtually unchanged')
      .replace(/\bother people\b/gi, 'others')
      .replace(/\bget good jobs\b/gi, 'secure rewarding employment')
      .replace(/\bvery important\b/gi, 'crucial')
      .replace(/\bIn my opinion,\b/gi, 'From my perspective,');

  } else if (mode === 'naturalness') {
    revisedText = originalText
      .replace(/\bThe bar chart shows the percentage of households using\b/gi, 'The chart compares the share of households adopting')
      .replace(/\bincreased very fast\b/gi, 'saw the sharpest rise')
      .replace(/\bstayed almost the same\b/gi, 'barely shifted')
      .replace(/\bgrew a little bit\b/gi, 'climbed steadily')
      .replace(/\bSome people think\b/gi, 'Many argue that')
      .replace(/\bother people believe\b/gi, 'others contend that')
      .replace(/\bhelp students get good jobs quickly after they graduate\b/gi, 'enable graduates to enter the workforce smoothly')
      .replace(/\btechnology changes very fast\b/gi, 'workplace technologies evolve rapidly');

  } else {
    revisedText = originalText
      .replace(/\bvery important\b/gi, 'crucial')
      .replace(/\bvery fast\b/gi, 'rapidly')
      .replace(/\bin order to\b/gi, 'to');
  }

  return {
    partNumber,
    mode,
    originalText,
    revisedText,
    originalWordCount: countWords(originalText),
    revisedWordCount: countWords(revisedText),
  };
}

/**
 * Placeholder service: returns grammar & phrasing corrections (Polished Writing).
 * Replace with `POST /api/writing/revise` (mode: 'polished').
 */
export async function requestPolishedWriting(
  partNumber: 1 | 2,
  essay: string
): Promise<RevisionComparison> {
  await sleep(600);
  return generateMockRevision(partNumber, 'polished', essay);
}

/**
 * Placeholder service: rewrites essay for more natural native-like flow.
 * Replace with `POST /api/writing/revise` (mode: 'naturalness').
 */
export async function requestNaturalness(
  partNumber: 1 | 2,
  essay: string
): Promise<RevisionComparison> {
  await sleep(600);
  return generateMockRevision(partNumber, 'naturalness', essay);
}

/**
 * Placeholder service: upgrades vocabulary and grammatical structures to Band 8+.
 * Replace with `POST /api/writing/revise` (mode: 'enhanced').
 */
export async function requestEnhancedEssay(
  partNumber: 1 | 2,
  essay: string
): Promise<RevisionComparison> {
  await sleep(700);
  return generateMockRevision(partNumber, 'enhanced', essay);
}
