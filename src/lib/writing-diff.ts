export type DiffSegmentType = 'equal' | 'added' | 'removed';

export interface DiffSegment {
  type: DiffSegmentType;
  text: string;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed
    .split(/\s+/)
    .filter((token) => /[A-Za-z0-9\u00C0-\u024F\u1E00-\u1EFF]/.test(token))
    .length;
}

/**
 * Tokenizes text into words and whitespace tokens so paragraph breaks and spacing
 * are preserved cleanly during word-level diff rendering.
 */
function tokenize(text: string): string[] {
  return text.match(/\n+|\s+|[^\s]+/g) ?? [];
}

/**
 * Computes word-level diff between original and revised text using LCS.
 * Returns separate token streams for original (equal + removed) and revised (equal + added)
 * so two-column side-by-side comparison stays easy to read.
 */
export function computeSideBySideDiff(
  originalText: string,
  revisedText: string,
  options?: { ignoreCaseAndPunctuation?: boolean }
): {
  originalSegments: DiffSegment[];
  revisedSegments: DiffSegment[];
} {
  const a = tokenize(originalText);
  const b = tokenize(revisedText);
  const normalize = (tok: string) =>
    options?.ignoreCaseAndPunctuation
      ? tok.toLowerCase().replace(/^[("'“‘]+|[.,!?;:)"'”’]+$/g, '')
      : tok;
  const tokensEqual = (x: string, y: string) => {
    if (x === y) return true;
    if (!options?.ignoreCaseAndPunctuation) return false;
    const nx = normalize(x);
    const ny = normalize(y);
    return Boolean(nx) && nx === ny;
  };
  const n = a.length;
  const m = b.length;

  // Guard against extremely large inputs to keep UI instant
  if (n * m > 1_200_000) {
    return {
      originalSegments: [{ type: 'equal', text: originalText }],
      revisedSegments: [{ type: 'equal', text: revisedText }],
    };
  }

  // LCS DP table stored in a flat Uint32Array for speed and low memory
  const cols = m + 1;
  const dp = new Uint32Array((n + 1) * cols);

  for (let i = n - 1; i >= 0; i--) {
    const rowOffset = i * cols;
    const nextRowOffset = (i + 1) * cols;
    for (let j = m - 1; j >= 0; j--) {
      if (tokensEqual(a[i], b[j])) {
        dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
      } else {
        const down = dp[nextRowOffset + j];
        const right = dp[rowOffset + j + 1];
        dp[rowOffset + j] = down >= right ? down : right;
      }
    }
  }

  const originalSegments: DiffSegment[] = [];
  const revisedSegments: DiffSegment[] = [];

  const pushSegment = (list: DiffSegment[], type: DiffSegmentType, text: string) => {
    const last = list[list.length - 1];
    if (last && last.type === type) {
      last.text += text;
    } else {
      list.push({ type, text });
    }
  };

  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (tokensEqual(a[i], b[j])) {
      pushSegment(originalSegments, 'equal', a[i]);
      pushSegment(revisedSegments, 'equal', b[j]);
      i++;
      j++;
    } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
      pushSegment(originalSegments, a[i].trim() ? 'removed' : 'equal', a[i]);
      i++;
    } else {
      pushSegment(revisedSegments, b[j].trim() ? 'added' : 'equal', b[j]);
      j++;
    }
  }

  while (i < n) {
    pushSegment(originalSegments, a[i].trim() ? 'removed' : 'equal', a[i]);
    i++;
  }
  while (j < m) {
    pushSegment(revisedSegments, b[j].trim() ? 'added' : 'equal', b[j]);
    j++;
  }

  return {
    originalSegments: coalesceAdjacentDiffPhrases(originalSegments, 'removed'),
    revisedSegments: coalesceAdjacentDiffPhrases(revisedSegments, 'added'),
  };
}

/**
 * Merges consecutive changed words separated only by horizontal spaces (never across
 * paragraph breaks) into continuous phrase segments so side-by-side highlights render
 * smoothly instead of choppy word-by-word pills.
 */
function coalesceAdjacentDiffPhrases(
  segments: DiffSegment[],
  targetType: 'added' | 'removed'
): DiffSegment[] {
  const merged: DiffSegment[] = [];
  for (let idx = 0; idx < segments.length; idx++) {
    const cur = segments[idx];
    const prev = merged[merged.length - 1];
    const next = segments[idx + 1];
    if (
      cur.type === 'equal' &&
      /^[ \t]+$/.test(cur.text) &&
      prev?.type === targetType &&
      next?.type === targetType
    ) {
      prev.text += cur.text + next.text;
      idx++;
      continue;
    }
    if (prev && prev.type === cur.type) {
      prev.text += cur.text;
    } else {
      merged.push({ type: cur.type, text: cur.text });
    }
  }
  return merged;
}

function tokenizeWordsAndParagraphs(text: string): string[] {
  return text.replace(/\r\n/g, '\n').match(/\n+|[^\s]+/g) ?? [];
}

function isNewlineToken(token: string): boolean {
  return token.startsWith('\n');
}

/**
 * Computes a unified inline "Track Changes" diff stream (equal + removed + added)
 * so learners see deleted original words struck through in red right beside their
 * upgraded emerald replacements inside a single paragraph flow.
 */
export function computeInlineTrackChanges(
  originalText: string,
  revisedText: string,
  options?: { ignoreCaseAndPunctuation?: boolean }
): DiffSegment[] {
  const a = tokenizeWordsAndParagraphs(originalText);
  const b = tokenizeWordsAndParagraphs(revisedText);

  if (a.length === 0) {
    return revisedText ? [{ type: 'added', text: revisedText }] : [];
  }
  if (b.length === 0) {
    return originalText ? [{ type: 'removed', text: originalText }] : [];
  }

  const normalize = (tok: string) =>
    options?.ignoreCaseAndPunctuation && !isNewlineToken(tok)
      ? tok.toLowerCase().replace(/^[("'“‘]+|[.,!?;:)"'”’]+$/g, '')
      : tok;

  const tokensEqual = (x: string, y: string) => {
    if (isNewlineToken(x) && isNewlineToken(y)) return true;
    if (isNewlineToken(x) !== isNewlineToken(y)) return false;
    if (x === y) return true;
    if (!options?.ignoreCaseAndPunctuation) return false;
    const nx = normalize(x);
    const ny = normalize(y);
    return Boolean(nx) && nx === ny;
  };

  const n = a.length;
  const m = b.length;

  if (n * m > 1_200_000) {
    return [{ type: 'equal', text: revisedText }];
  }

  const cols = m + 1;
  const dp = new Uint32Array((n + 1) * cols);
  for (let i = n - 1; i >= 0; i--) {
    const rowOffset = i * cols;
    const nextRowOffset = (i + 1) * cols;
    for (let j = m - 1; j >= 0; j--) {
      if (tokensEqual(a[i], b[j])) {
        dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
      } else {
        const down = dp[nextRowOffset + j];
        const right = dp[rowOffset + j + 1];
        dp[rowOffset + j] = down >= right ? down : right;
      }
    }
  }

  const raw: DiffSegment[] = [];
  let removedBuf: string[] = [];
  let addedBuf: string[] = [];

  const appendEqual = (text: string) => {
    const last = raw[raw.length - 1];
    if (last && last.type === 'equal') {
      last.text += text;
    } else {
      raw.push({ type: 'equal', text });
    }
  };

  const needsLeadingSpace = () => {
    const last = raw[raw.length - 1];
    if (!last) return false;
    if (last.type === 'equal') {
      return last.text.length > 0 && !/[\s\n]$/.test(last.text);
    }
    return true;
  };

  const flushBuffers = () => {
    if (removedBuf.length === 0 && addedBuf.length === 0) return;
    if (needsLeadingSpace()) {
      appendEqual(' ');
    }
    if (removedBuf.length > 0) {
      raw.push({ type: 'removed', text: removedBuf.join(' ') });
      removedBuf = [];
    }
    if (addedBuf.length > 0) {
      raw.push({ type: 'added', text: addedBuf.join(' ') });
      addedBuf = [];
    }
  };

  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (tokensEqual(a[i], b[j])) {
      flushBuffers();
      const tok = b[j];
      if (isNewlineToken(tok)) {
        appendEqual(tok);
      } else {
        appendEqual(needsLeadingSpace() ? ` ${tok}` : tok);
      }
      i++;
      j++;
    } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
      if (isNewlineToken(a[i])) {
        flushBuffers();
      } else {
        removedBuf.push(a[i]);
      }
      i++;
    } else {
      if (isNewlineToken(b[j])) {
        flushBuffers();
        appendEqual(b[j]);
      } else {
        addedBuf.push(b[j]);
      }
      j++;
    }
  }

  while (i < n) {
    if (isNewlineToken(a[i])) {
      flushBuffers();
    } else {
      removedBuf.push(a[i]);
    }
    i++;
  }
  while (j < m) {
    if (isNewlineToken(b[j])) {
      flushBuffers();
      appendEqual(b[j]);
    } else {
      addedBuf.push(b[j]);
    }
    j++;
  }
  flushBuffers();

  return raw;
}
