import type { UsageCheckResult } from "./usage-limits";
import { readSubmissionReceipt, type SubmissionReceipt } from './submission-receipt';
import type {
  GradingResult,
  RevisionComparison,
  RevisionMode,
  WritingSubmitPayload,
  WritingTest,
} from './writing.types';

export class WritingAiServiceError extends Error {
  status: number;
  usage?: UsageCheckResult;
  limitReached: boolean;
  loginRequired: boolean;

  constructor(
    message: string,
    opts: { usage?: UsageCheckResult; status: number; limitReached?: boolean; loginRequired?: boolean }
  ) {
    super(message);
    this.name = 'WritingAiServiceError';
    this.usage = opts.usage;
    this.status = opts.status;
    this.limitReached = Boolean(opts.limitReached);
    this.loginRequired = Boolean(opts.loginRequired);
  }
}

async function parseJsonError(
  res: Response,
  fallbackMessage: string
): Promise<WritingAiServiceError> {
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    usage?: UsageCheckResult;
    limitReached?: boolean;
    loginRequired?: boolean;
  };
  return new WritingAiServiceError(data.error || fallbackMessage, {
    usage: data.usage,
    status: res.status,
    limitReached: res.status === 402 || Boolean(data.limitReached),
    loginRequired: res.status === 401 || Boolean(data.loginRequired),
  });
}

/**
 * Submits IELTS Writing CBT essays to `POST /api/writing/submit` for real 4-criterion AI grading.
 */
export async function submitWritingTest(
  payload: WritingSubmitPayload,
  test: WritingTest,
  task1ImageDescription?: string | null
): Promise<{ grading: GradingResult; usage?: UsageCheckResult; mocked?: boolean } & SubmissionReceipt> {
  if (payload.testSlug !== test.slug) {
    throw new WritingAiServiceError('Đề bài Writing không khớp với phiên làm bài.', {
      status: 400,
    });
  }

  const res = await fetch('/api/writing/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      task1ImageDescription: task1ImageDescription ?? test.tasks[0]?.imageDescription ?? null,
    }),
  });

  if (!res.ok) {
    throw await parseJsonError(
      res,
      'Không thể chấm bài Writing với Onie lúc này. Bài viết của bạn vẫn được giữ nguyên.'
    );
  }

  const data = (await res.json()) as { grading?: GradingResult; usage?: UsageCheckResult; mocked?: boolean } & Partial<SubmissionReceipt>;
  if (!data.grading) {
    throw new WritingAiServiceError('Phản hồi chấm bài từ máy chủ không đầy đủ.', {
      status: 502,
    });
  }
  return { grading: data.grading, usage: data.usage, mocked: data.mocked, ...readSubmissionReceipt(data) };
}

export function clearConfirmedWritingDraft(
  receipt: SubmissionReceipt,
  key: string,
  submittedPart?: 1 | 2 | null
) {
  if (!receipt.persisted || !receipt.submissionId) return;
  try {
    if (submittedPart === 1 || submittedPart === 2) {
      const raw = window.localStorage.getItem(key);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        answers?: Record<string, string>;
        [k: string]: unknown;
      };
      if (parsed && typeof parsed === 'object' && parsed.answers && typeof parsed.answers === 'object') {
        const otherPart = submittedPart === 1 ? '2' : '1';
        const otherText = typeof parsed.answers[otherPart] === 'string' ? parsed.answers[otherPart] : '';
        if (otherText.trim().length > 0) {
          parsed.answers[String(submittedPart)] = '';
          window.localStorage.setItem(key, JSON.stringify(parsed));
          return;
        }
      }
    }
    window.localStorage.removeItem(key);
  } catch {
    // Storage may be disabled. Keep the confirmed grade visible.
  }
}

async function requestWritingRevision(
  partNumber: 1 | 2,
  mode: RevisionMode,
  essay: string,
  targetBand?: number
): Promise<RevisionComparison> {
  const res = await fetch('/api/writing/revise', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      partNumber,
      mode,
      essay,
      ...(typeof targetBand === 'number' ? { targetBand } : {}),
    }),
  });

  if (!res.ok) {
    throw await parseJsonError(res, 'Không thể tạo bản sửa bài Writing với Onie lúc này.');
  }

  const data = (await res.json()) as { comparison?: RevisionComparison };
  if (!data.comparison) {
    throw new WritingAiServiceError('Phản hồi sửa bài từ máy chủ không đầy đủ.', {
      status: 502,
    });
  }
  return data.comparison;
}

/**
 * Returns real AI grammar & phrasing corrections (Polished Writing) via `POST /api/writing/revise`.
 */
export async function requestPolishedWriting(
  partNumber: 1 | 2,
  essay: string,
  targetBand?: number
): Promise<RevisionComparison> {
  return requestWritingRevision(partNumber, 'polished', essay, targetBand);
}

/**
 * Rewrites essay for natural native-like flow via `POST /api/writing/revise`.
 */
export async function requestNaturalness(
  partNumber: 1 | 2,
  essay: string,
  targetBand?: number
): Promise<RevisionComparison> {
  return requestWritingRevision(partNumber, 'naturalness', essay, targetBand);
}

/**
 * Upgrades vocabulary and grammatical structures to the requested target band via `POST /api/writing/revise`.
 */
export async function requestEnhancedEssay(
  partNumber: 1 | 2,
  essay: string,
  targetBand?: number
): Promise<RevisionComparison> {
  return requestWritingRevision(partNumber, 'enhanced', essay, targetBand);
}
