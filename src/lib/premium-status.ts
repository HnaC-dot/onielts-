import type { UserProfile } from "./types";

type PremiumProfileLike = Pick<UserProfile, "premium_expires_at" | "role"> & {
  is_locked?: boolean;
};

/**
 * Entitlement check: returns whether a user profile currently has Premium access.
 * Locked accounts never retain entitlement; admins are always entitled;
 * learners are entitled while `premium_expires_at > nowMs`.
 */
export function isProfilePremium(
  profile: PremiumProfileLike,
  nowMs = Date.now()
): boolean {
  if (profile.is_locked) return false;
  if (profile.role === "admin") return true;
  if (!profile.premium_expires_at) return false;
  return new Date(profile.premium_expires_at).getTime() > nowMs;
}

/**
 * Commercial KPI definition matching `public.get_admin_dashboard_aggregates()`
 * in migration 0014: active unlocked learner with unexpired Premium.
 */
export function isActivePaidPremiumLearner(
  profile: PremiumProfileLike,
  nowMs = Date.now()
): boolean {
  if (profile.role !== "learner" || profile.is_locked) return false;
  if (!profile.premium_expires_at) return false;
  return new Date(profile.premium_expires_at).getTime() > nowMs;
}
