export interface ClientBoundaryErrorPayload {
  source: "route-error-boundary" | "root-global-error" | "unhandled-rejection";
  name: string;
  message: string;
  digest?: string | null;
  pathname: string;
  stack?: string;
}

const reportedFingerprints = new Set<string>();
let rejectionListenerInstalled = false;

export function normalizeUnknownError(error: unknown): {
  name: string;
  message: string;
  digest: string | null;
  stack?: string;
} {
  if (error instanceof Error) {
    const withDigest = error as Error & { digest?: unknown };
    return {
      name: (error.name || "Error").slice(0, 80),
      message: (error.message || "Unknown client error").slice(0, 400),
      digest: withDigest.digest ? String(withDigest.digest).slice(0, 80) : null,
      stack: error.stack
        ? error.stack.split("\n").slice(0, 6).join("\n").slice(0, 900)
        : undefined,
    };
  }
  if (error && typeof error === "object") {
    const rec = error as Record<string, unknown>;
    return {
      name: typeof rec.name === "string" && rec.name.trim() ? rec.name.slice(0, 80) : "NonError",
      message:
        typeof rec.message === "string" && rec.message.trim()
          ? rec.message.slice(0, 400)
          : "Non-Error value thrown",
      digest: typeof rec.digest === "string" && rec.digest.trim() ? rec.digest.slice(0, 80) : null,
    };
  }
  return {
    name: "NonError",
    message: typeof error === "string" && error.trim() ? error.slice(0, 400) : "Unknown non-Error thrown",
    digest: null,
  };
}

/**
 * Safely forwards uncaught React Error Boundary crashes & filtered unhandled rejections
 * to `/api/ops/client-error` so production crashes show up in structured logs & Sentry
 * without exposing tokens, cookies, or query parameters.
 */
export function reportClientBoundaryError(
  source: ClientBoundaryErrorPayload["source"],
  error: unknown
): void {
  if (typeof window === "undefined") return;

  const pathname = (window.location?.pathname || "/").slice(0, 200);
  const { name, message, digest, stack } = normalizeUnknownError(error);

  const fingerprint = `${source}:${pathname}:${name}:${digest ?? message.slice(0, 80)}`;
  if (reportedFingerprints.has(fingerprint)) return;
  reportedFingerprints.add(fingerprint);

  const body = JSON.stringify({
    source,
    name,
    message,
    digest,
    pathname,
    ...(stack ? { stack } : {}),
  } satisfies ClientBoundaryErrorPayload);

  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon("/api/ops/client-error", blob)) {
        return;
      }
    }
    void fetch("/api/ops/client-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Error reporting must never throw inside an error boundary
  }
}

export function isNoiseRejection(reason: unknown): boolean {
  const { name, message, stack } = normalizeUnknownError(reason);
  if (name === "AbortError" || name === "NotAllowedError") return true;
  if (/ResizeObserver loop|ChunkLoadError|Loading chunk|chrome-extension:|moz-extension:|safari-extension:/i.test(`${message} ${stack ?? ""}`)) {
    return true;
  }
  return false;
}

export function installGlobalRejectionReporter(): () => void {
  if (typeof window === "undefined" || rejectionListenerInstalled) return () => {};
  rejectionListenerInstalled = true;
  const handler = (event: PromiseRejectionEvent) => {
    if (isNoiseRejection(event.reason)) return;
    reportClientBoundaryError("unhandled-rejection", event.reason);
  };
  window.addEventListener("unhandledrejection", handler);
  return () => {
    window.removeEventListener("unhandledrejection", handler);
    rejectionListenerInstalled = false;
  };
}
