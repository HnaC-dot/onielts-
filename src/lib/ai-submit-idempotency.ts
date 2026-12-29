import "server-only";
import { createSupabaseAdminClient, isSupabaseConfigured } from "./supabase/server";
import { logWarn } from "./logger";

export interface CachedSubmitOutcome {
  status: number;
  body: Record<string, unknown>;
}

const COMPLETED_TTL_MS = 5 * 60 * 1000;
const MAX_COMPLETED_ENTRIES = 200;
const DISTRIBUTED_LOCK_TTL_SECONDS = 90;
const DISTRIBUTED_COMPLETED_TTL_SECONDS = 300;
const IN_FLIGHT_POLL_ATTEMPTS = 2;
const IN_FLIGHT_POLL_DELAY_MS = 1000;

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

function isMissingLockRpcError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42883" ||
    error.code === "PGRST202" ||
    error.code === "42P01" ||
    /claim_ai_submit_lock|ai_submit_locks/i.test(error.message ?? "")
  );
}

async function sleepMs(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

interface ClaimRow {
  state?: string;
  response_body?: Record<string, unknown> | null;
}

/**
 * Deduplicates concurrent and immediate-retry AI grading submissions by
 * `(scope, userId, submissionId)` across BOTH single-process and multi-worker
 * Vercel Serverless instances (POST-004).
 *
 * When Supabase Admin is configured, acquires an atomic Postgres lock via
 * `claim_ai_submit_lock` BEFORE `work()` runs so two concurrent workers can
 * never both reserve quota or double-bill AI providers for the same submissionId.
 *
 * Failed outcomes (`status >= 400` or thrown exceptions) release the in-flight
 * lock and are never cached as completed, allowing safe retries.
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

  const admin = isSupabaseConfigured() ? createSupabaseAdminClient() : null;
  let distributedLockAcquired = false;

  if (admin && typeof admin.rpc === "function") {
    for (let attempt = 0; attempt <= IN_FLIGHT_POLL_ATTEMPTS; attempt++) {
      const { data, error } = await admin.rpc("claim_ai_submit_lock", {
        p_scope: scope,
        p_user_id: userId,
        p_submission_id: cleanId,
        p_ttl_seconds: DISTRIBUTED_LOCK_TTL_SECONDS,
      });

      if (error) {
        if (!isMissingLockRpcError(error)) {
          logWarn("ai_submit_lock.claim_error", {
            scope,
            code: error.code ?? "unknown",
          });
        }
        // Fall back to in-process deduplication if migration 0040 is not yet present.
        break;
      }

      const row: ClaimRow | null = Array.isArray(data)
        ? ((data[0] as ClaimRow | undefined) ?? null)
        : ((data as ClaimRow | null) ?? null);

      if (row?.state === "acquired") {
        distributedLockAcquired = true;
        break;
      }

      if (row?.state === "completed" && row.response_body && typeof row.response_body === "object") {
        const replayOutcome: CachedSubmitOutcome = {
          status: 200,
          body: { ...row.response_body, idempotent: true, quotaDeducted: false },
        };
        completedSubmissions.set(key, {
          outcome: replayOutcome,
          expiresAt: Date.now() + COMPLETED_TTL_MS,
        });
        return { outcome: replayOutcome, deduped: true };
      }

      if (row?.state === "in_flight") {
        if (attempt < IN_FLIGHT_POLL_ATTEMPTS) {
          await sleepMs(IN_FLIGHT_POLL_DELAY_MS);
          continue;
        }
        return {
          outcome: {
            status: 409,
            body: {
              error:
                "Bài làm này đang được chấm ở một yêu cầu khác. Vui lòng đợi vài giây rồi thử lại — lượt chấm của bạn không bị trừ thêm.",
              inFlight: true,
              quotaDeducted: false,
            },
          },
          deduped: true,
        };
      }

      break;
    }
  }

  const promise = (async () => {
    let completedPersisted = false;
    try {
      const result = await work();
      if (result.status >= 200 && result.status < 300) {
        completedSubmissions.set(key, {
          outcome: result,
          expiresAt: Date.now() + COMPLETED_TTL_MS,
        });
        if (distributedLockAcquired && admin) {
          try {
            const { error: completeErr } = await admin.rpc("complete_ai_submit_lock", {
              p_scope: scope,
              p_user_id: userId,
              p_submission_id: cleanId,
              p_response_body: result.body,
              p_ttl_seconds: DISTRIBUTED_COMPLETED_TTL_SECONDS,
            });
            if (!completeErr) completedPersisted = true;
          } catch {
            // Keep response; lock will expire via TTL.
          }
        }
      }
      return result;
    } finally {
      inFlightSubmissions.delete(key);
      if (distributedLockAcquired && !completedPersisted && admin) {
        try {
          await admin.rpc("release_ai_submit_lock", {
            p_scope: scope,
            p_user_id: userId,
            p_submission_id: cleanId,
          });
        } catch {
          // Best-effort lock release on error/timeout.
        }
      }
    }
  })();

  inFlightSubmissions.set(key, promise);
  const outcome = await promise;
  return { outcome, deduped: false };
}
