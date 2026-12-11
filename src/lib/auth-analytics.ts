import "server-only";
import type { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "./supabase/server";

export async function markVerifiedAuth(
  response: NextResponse,
  userId: string,
  method: "google" | "email_otp"
): Promise<void> {
  if (process.env.NEXT_PUBLIC_AUTH_ANALYTICS_ENABLED === "off") return;
  try {
    const admin = createSupabaseAdminClient();
    const result = await admin?.rpc("claim_signup_analytics", { p_user_id: userId }).abortSignal(AbortSignal.timeout(1200));
    const event = result?.data === true ? "sign_up" : "login";
    response.cookies.set("onielts_auth_event", `${event}.${method}`, {
      httpOnly: false,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 90,
    });
  } catch {
    // Analytics should not prevent a verified learner from signing in.
  }
}
