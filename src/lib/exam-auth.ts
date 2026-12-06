import "server-only";
import { redirect } from "next/navigation";
import { getAuthState } from "@/lib/auth";
import type { SessionUser } from "@/lib/types";

export { buildExamReturnPath, isExamRoomPath } from "./exam-auth-shared";

/**
 * Enforces an authenticated user before entering an exam room.
 * - Authenticated -> returns the active `SessionUser`.
 * - Profile error -> redirects to `/profile` where the recovery UI is shown.
 * - Unauthenticated -> redirects to `/auth?next=<encoded nextPath>`.
 */
export async function requireExamAuth(nextPath: string): Promise<SessionUser> {
  const authState = await getAuthState();

  if (authState.user) {
    return authState.user;
  }

  if (authState.status === "profile_error") {
    redirect("/profile");
  }

  const safeNext =
    nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";
  redirect(`/auth?next=${encodeURIComponent(safeNext)}`);
}
