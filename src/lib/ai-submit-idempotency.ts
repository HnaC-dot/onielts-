import "server-only";

export interface CachedSubmitOutcome {
  status: number;
  body: Record<string, unknown>;
}

const COMPLETED_TTL_MS = 5 * 60 * 1000;
const MAX_COMPLETED_ENTRIES = 200;

const inFlightSubmissions = new Map<string, Promise<CachedSubmitOutcome>>();
const completedSubmissions = new Map<
  string,
  { outcome: CachedSubmitOutcome; expiresAt: number }
>();

function pruneExpired(now: number) {
  for (const [key, entry] of completedSubmissions.entries()) {
    if (entry.expiresAt <= now) {
      completedSubmissions.delete(key);
    }
  }
  while (completedSubmissions.size > MAX_COMPLETED_ENTRIES) {
    const oldestKey = completedSubmissions.keys().next().value;
    if (!oldestKey) break;
    completedSubmissions.delete(oldestKey);
  }
}

export function clearAiSubmitIdempotencyCacheForTests() {
  inFlightSubmissions.clear();
  completedSubmissions.clear();
}

/**
 * Deduplicates concurrent and immediate-retry AI grading submissions by
 * `(scope, userId, submissionId)` so double clicks or network retries call the
 * AI provider, reserve quota, and insert DB rows at most once.
 *
 * Failed outcomes (`status >= 400` or thrown exceptions) are never cached in
 * the completed map, allowing legitimate retries after transient errors.
 */
export async function runIdempotentAiSubmit(
  scope: "writing" | "speaking",
  userId: string,
  submissionId: string | null | undefined,
  work: () => Promise<CachedSubmitOutcome>
): Promise<{ outcome: CachedSubmitOutcome; deduped: boolean }> {
  const cleanId = submissionId?.trim();
  if (!cleanId) {
    const outcome = await work();
    return { outcome, deduped: false };
  }

  const key = `${scope}:${userId}:${cleanId}`;
  const now = Date.now();
  pruneExpired(now);

  const cached = completedSubmissions.get(key);
  if (cached && cached.expiresAt > now) {
    return {
      outcome: {
        status: cached.outcome.status,
        body: { ...cached.outcome.body, idempotent: true, quotaDeducted: false },
      },
      deduped: true,
    };
  }

  const existingPromise = inFlightSubmissions.get(key);
  if (existingPromise) {
    const shared = await existingPromise;
    return {
      outcome: {
        status: shared.status,
        body:
          shared.status >= 200 && shared.status < 300
            ? { ...shared.body, idempotent: true, quotaDeducted: false }
            : shared.body,
      },
      deduped: true,
    };
  }

  const promise = (async () => {
    try {
      const result = await work();
      if (result.status >= 200 && result.status < 300) {
        completedSubmissions.set(key, {
          outcome: result,
          expiresAt: Date.now() + COMPLETED_TTL_MS,
        });
      }
      return result;
    } finally {
      inFlightSubmissions.delete(key);
    }
  })();

  inFlightSubmissions.set(key, promise);
  const outcome = await promise;
  return { outcome, deduped: false };
}
