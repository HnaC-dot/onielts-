/**
 * Route visibility guard for the "Study With Me" (Ngồi học chung) widget.
 * Strictly hidden inside all timed IELTS exam rooms (/tests/[slug], /writing/[slug],
 * /speaking/[slug], /daily-exam, /mock-test, /demo/writing) and admin/auth routes.
 */

const ALLOWED_EXACT_ROUTES = new Set([
  "/",
  "/progress",
  "/profile",
  "/wrapped",
  "/mistakes",
  "/flashcards",
  "/tests",
  "/tests/reading",
  "/tests/listening",
  "/writing",
  "/writing/exercises",
  "/writing/generator",
  "/speaking",
  "/speaking/generator",
  "/luyen-nghe",
  "/leaderboard",
  "/he-ielts",
  "/band-calculator",
]);

export function shouldShowStudyWithMeWidget(rawPathname: string | null | undefined): boolean {
  if (!rawPathname) return false;
  const normalized = rawPathname.trim().toLowerCase().replace(/\/+$/, "") || "/";

  // Explicit hard deny for exam rooms, admin, and auth (defense in depth)
  if (
    normalized === "/admin" ||
    normalized.startsWith("/admin/") ||
    normalized === "/auth" ||
    normalized.startsWith("/auth/") ||
    normalized === "/daily-exam" ||
    normalized.startsWith("/daily-exam/") ||
    normalized === "/mock-test" ||
    normalized.startsWith("/mock-test/") ||
    normalized === "/demo/writing" ||
    normalized.startsWith("/demo/writing/")
  ) {
    return false;
  }

  return ALLOWED_EXACT_ROUTES.has(normalized);
}
