/**
 * Client- and Server-safe helpers for exam room authentication redirects.
 */

const NON_EXAM_SUBPATHS: Record<string, ReadonlySet<string>> = {
  tests: new Set(["listening", "reading"]),
  writing: new Set(["exercises", "generator"]),
  speaking: new Set(["generator"]),
};

/**
 * Builds a clean relative return URL (e.g. `/tests/cam-20-t1?mode=part&part=1`)
 * preserving only allowlisted non-empty query params.
 */
export function buildExamReturnPath(
  pathname: string,
  params?: Record<string, string | undefined | null>
): string {
  const safePathname = pathname.startsWith("/") ? pathname : `/${pathname}`;
  if (!params) return safePathname;

  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const trimmed = value?.trim();
    if (trimmed) {
      qs.set(key, trimmed);
    }
  }
  const query = qs.toString();
  return query ? `${safePathname}?${query}` : safePathname;
}

/**
 * Returns true when a relative `next` path points to an exam room
 * (`/tests/<slug>`, `/writing/<slug>`, `/speaking/<slug>`, or `/daily-exam`),
 * excluding public catalog and sub-tool routes.
 */
export function isExamRoomPath(rawPath: string | null | undefined): boolean {
  if (!rawPath) return false;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return false;

  const pathname = trimmed.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
  if (pathname === "/daily-exam") return true;

  const segments = pathname.split("/").filter(Boolean);
  if (segments.length !== 2) return false;

  const [section, slug] = segments;
  const excluded = NON_EXAM_SUBPATHS[section];
  if (!excluded) return false;
  return !excluded.has(slug.toLowerCase());
}
