export interface ClientBoundaryErrorPayload {
  source: "route-error-boundary" | "root-global-error";
  name: string;
  message: string;
  digest?: string | null;
  pathname: string;
  stack?: string;
}

const reportedFingerprints = new Set<string>();

/**
 * Safely forwards uncaught React Error Boundary crashes to `/api/ops/client-error`
 * so production client crashes show up in structured server logs & Sentry without
 * exposing tokens, cookies, or query parameters.
 */
export function reportClientBoundaryError(
  source: ClientBoundaryErrorPayload["source"],
  error: Error & { digest?: string }
): void {
  if (typeof window === "undefined") return;

  const pathname = (window.location?.pathname || "/").slice(0, 200);
  const name = (error?.name || "Error").slice(0, 80);
  const message = (error?.message || "Unknown client error").slice(0, 400);
  const digest = error?.digest ? String(error.digest).slice(0, 80) : null;
  const stack = error?.stack
    ? error.stack.split("\n").slice(0, 6).join("\n").slice(0, 900)
    : undefined;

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
