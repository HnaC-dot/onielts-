import type { WritingAiInlineIssue } from './writing.types';

export interface WritingInlineIssue {
  start: number;
  end: number;
  text: string;
  suggestion: string;
  reason: string;
  category?: 'grammar' | 'spelling' | 'lexical';
  source?: 'ai' | 'local';
}

const COMMON_TYPOS: Record<string, string> = {
  alot: 'a lot',
  recieve: 'receive',
  definately: 'definitely',
  seperate: 'separate',
  goverment: 'government',
  enviroment: 'environment',
  developement: 'development',
  occured: 'occurred',
  untill: 'until',
  becuase: 'because',
  thier: 'their',
  wich: 'which',
  doesnt: "doesn't",
  dont: "don't",
  cant: "can't",
  wont: "won't",
  isnt: "isn't",
  arent: "aren't",
  couldnt: "couldn't",
  shouldnt: "shouldn't",
  wouldnt: "wouldn't",
  teh: 'the',
};

const INFORMAL_PHRASES: Array<{ pattern: RegExp; suggestion: string; reason: string }> = [
  {
    pattern: /\bvery fast\b/gi,
    suggestion: 'rapidly',
    reason: 'Nên dùng trạng từ học thuật hơn trong IELTS Writing',
  },
  {
    pattern: /\ba little bit\b/gi,
    suggestion: 'moderately / slightly',
    reason: 'Cụm từ văn nói — nên thay bằng từ học thuật',
  },
  {
    pattern: /\bwent up\b/gi,
    suggestion: 'rose / increased',
    reason: 'Động từ văn nói — nên dùng động từ mô tả xu hướng học thuật',
  },
  {
    pattern: /\bvery important\b/gi,
    suggestion: 'crucial / vital',
    reason: 'Có thể nâng cấp từ vựng để tăng điểm Lexical Resource',
  },
];

/**
 * Detects surface spelling, accidental non-English characters, repeated words,
 * standalone lowercase "i", and informal phrasing in a submitted IELTS essay
 * for inline pink highlighting inside the Part 1 / Part 2 Answer review card.
 */
export function detectWritingInlineIssues(essay: string): WritingInlineIssue[] {
  if (!essay.trim()) return [];

  const raw: WritingInlineIssue[] = [];

  // 1. Non-ASCII / accidental Vietnamese or stray diacritic tokens inside English prose
  // Allow common typographic punctuation, dashes, currency & degree symbols used in IELTS essays/Mac/iPad
  const nonAsciiTokenRe = /[^\x00-\x7F\u00A0\u2013\u2014\u2018\u2019\u201C\u201D\u2026£€¥°±×÷]+/g;
  let match: RegExpExecArray | null;
  while ((match = nonAsciiTokenRe.exec(essay)) !== null) {
    // Expand to include the surrounding word characters so the whole broken word highlights cleanly
    let start = match.index;
    let end = match.index + match[0].length;
    while (start > 0 && /[\p{L}\p{N}'’-]/u.test(essay[start - 1])) start -= 1;
    while (end < essay.length && /[\p{L}\p{N}'’-]/u.test(essay[end])) end += 1;
    // Also include a single-letter stray English token right before it (e.g. "a â")
    const before = essay.slice(Math.max(0, start - 3), start);
    if (/^[ \t][a-zA-Z][ \t]$/.test(before) || /^[a-zA-Z][ \t]$/.test(before.trimStart())) {
      const strayMatch = essay.slice(0, start).match(/(?:^|[\s.!?])([a-zA-Z]\s+)$/);
      if (strayMatch) {
        start -= strayMatch[1].length;
      }
    }
    raw.push({
      start,
      end,
      text: essay.slice(start, end),
      suggestion: 'Xóa ký tự gõ nhầm / sửa thành từ tiếng Anh chuẩn',
      reason: 'Phát hiện ký tự không thuộc tiếng Anh (lỗi gõ dấu)',
      category: 'spelling',
      source: 'local',
    });
  }

  // 2. Repeated adjacent words (e.g. "the the", "is is")
  const duplicateWordRe = /\b([a-zA-Z]+)\s+\1\b/gi;
  while ((match = duplicateWordRe.exec(essay)) !== null) {
    raw.push({
      start: match.index,
      end: match.index + match[0].length,
      text: match[0],
      suggestion: match[1],
      reason: 'Từ bị lặp liền kề',
      category: 'grammar',
      source: 'local',
    });
  }

  // 3. Standalone lowercase "i"
  const lowercaseIRe = /(?:^|[\s([{"'])(i)(?=[\s.,!?;:)\]}"']|$)/g;
  while ((match = lowercaseIRe.exec(essay)) !== null) {
    const iOffset = match.index + match[0].length - 1;
    raw.push({
      start: iOffset,
      end: iOffset + 1,
      text: 'i',
      suggestion: 'I',
      reason: 'Đại từ "I" trong tiếng Anh luôn phải viết hoa',
      category: 'grammar',
      source: 'local',
    });
  }

  // 4. Common IELTS spelling / contraction slips
  const wordRe = /\b[a-zA-Z]+\b/g;
  while ((match = wordRe.exec(essay)) !== null) {
    const lower = match[0].toLowerCase();
    const fix = COMMON_TYPOS[lower];
    if (fix) {
      raw.push({
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        suggestion: fix,
        reason: `Lỗi chính tả phổ biến — gợi ý: "${fix}"`,
        category: 'spelling',
        source: 'local',
      });
    }
  }

  // 5. Informal phrasing
  for (const rule of INFORMAL_PHRASES) {
    rule.pattern.lastIndex = 0;
    while ((match = rule.pattern.exec(essay)) !== null) {
      raw.push({
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        suggestion: rule.suggestion,
        reason: rule.reason,
        category: 'lexical',
        source: 'local',
      });
    }
  }

  // Sort by start offset and deduplicate overlapping spans (earliest / longest wins)
  raw.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: WritingInlineIssue[] = [];
  for (const item of raw) {
    const prev = merged[merged.length - 1];
    if (prev && item.start < prev.end) {
      continue;
    }
    merged.push(item);
  }

  return merged;
}

function findNonOverlappingSpan(
  essay: string,
  essayLower: string,
  quote: string,
  occupied: Array<{ start: number; end: number }>
): { start: number; end: number } | null {
  const needle = quote.trim();
  if (!needle) return null;

  const overlaps = (start: number, end: number) =>
    occupied.some((span) => start < span.end && end > span.start);

  // 1. Exact substring match first
  let searchFrom = 0;
  while (searchFrom < essay.length) {
    const idx = essay.indexOf(needle, searchFrom);
    if (idx === -1) break;
    const end = idx + needle.length;
    if (!overlaps(idx, end)) {
      return { start: idx, end };
    }
    searchFrom = idx + 1;
  }

  // 2. Case-insensitive fallback match
  const needleLower = needle.toLowerCase();
  searchFrom = 0;
  while (searchFrom < essayLower.length) {
    const idx = essayLower.indexOf(needleLower, searchFrom);
    if (idx === -1) break;
    const end = idx + needleLower.length;
    if (!overlaps(idx, end)) {
      return { start: idx, end };
    }
    searchFrom = idx + 1;
  }

  return null;
}

/**
 * Merges AI-reported concrete grammar/spelling/phrasing issues (verified verbatim against
 * the essay text) with local surface checks so the summary metric count and inline pink
 * highlights always match 100% without overlaps or hallucinated spans.
 */
export function mergeWritingInlineIssues(
  essay: string,
  aiIssues?: WritingAiInlineIssue[] | null
): WritingInlineIssue[] {
  if (!essay.trim()) return [];

  const matched: WritingInlineIssue[] = [];
  const occupied: Array<{ start: number; end: number }> = [];
  const essayLower = essay.toLowerCase();

  for (const item of aiIssues ?? []) {
    const quote = item?.quote?.trim();
    const suggestion = item?.suggestion?.trim();
    const reason = item?.reason?.trim();
    if (!quote || !suggestion || !reason) continue;
    const span = findNonOverlappingSpan(essay, essayLower, quote, occupied);
    if (!span) continue;
    occupied.push(span);
    matched.push({
      start: span.start,
      end: span.end,
      text: essay.slice(span.start, span.end),
      suggestion,
      reason,
      category: item.category ?? 'grammar',
      source: 'ai',
    });
  }

  const localIssues = detectWritingInlineIssues(essay);
  for (const local of localIssues) {
    const hasOverlap = occupied.some(
      (span) => local.start < span.end && local.end > span.start
    );
    if (hasOverlap) continue;
    occupied.push({ start: local.start, end: local.end });
    matched.push(local);
  }

  matched.sort((a, b) => a.start - b.start || b.end - a.end);
  return matched;
}
