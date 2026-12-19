import "server-only";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { readStore, updateStore } from "@/lib/store";
import { isValidUuid } from "@/lib/db";
import { logError, logInfo } from "@/lib/logger";

export interface PersonalDataExport {
  exportedAt: string;
  schemaVersion: "1.0";
  userId: string;
  profile: Record<string, unknown> | null;
  testAttempts: unknown[];
  testAttemptAnswers: unknown[];
  writingSubmissions: unknown[];
  speakingSubmissions: unknown[];
  dailyExamAttempts: unknown[];
  flashcardSets: unknown[];
  flashcards: unknown[];
  flashcardReviewLogs: unknown[];
  vocabStats: unknown | null;
  mistakeMastery: unknown[];
  sessionDrafts: unknown[];
  youtubeDictationProgress: unknown[];
  aiConversations: unknown[];
  courseProgress: unknown[];
  orders: unknown[];
  referrals: unknown[];
}

export async function exportPersonalDataForUser(
  userId: string
): Promise<PersonalDataExport | null> {
  const exportedAt = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    const store = readStore();
    const profile = store.profiles.find((p) => p.id === userId) ?? null;
    if (!profile) return null;
    const ext = store as unknown as Record<string, unknown[]>;
    const filterOwn = (list: unknown[] | undefined) =>
      (Array.isArray(list) ? list : []).filter(
        (item) => (item as { user_id?: string })?.user_id === userId
      );

    return {
      exportedAt,
      schemaVersion: "1.0",
      userId,
      profile: {
        id: profile.id,
        email: profile.email,
        full_name: profile.full_name,
        role: profile.role,
        target_band: profile.target_band,
        current_band: profile.current_band,
        streak_count: profile.streak_count,
        last_active_date: profile.last_active_date ?? null,
        premium_expires_at: profile.premium_expires_at,
        referral_code: profile.referral_code,
        created_at: profile.created_at,
      },
      testAttempts: store.test_attempts.filter((a) => a.user_id === userId),
      testAttemptAnswers: (store.test_attempt_answers ?? []).filter((a) => a.user_id === userId),
      writingSubmissions: store.writing_submissions.filter((w) => w.user_id === userId),
      speakingSubmissions: store.speaking_submissions.filter((s) => s.user_id === userId),
      dailyExamAttempts: store.daily_exam_attempts.filter((d) => d.user_id === userId),
      flashcardSets: store.flashcard_sets.filter((s) => s.user_id === userId),
      flashcards: store.flashcards.filter((c) => c.user_id === userId),
      flashcardReviewLogs: (store.flashcard_review_logs ?? []).filter((l) => l.user_id === userId),
      vocabStats: (store.user_vocab_stats ?? []).find((s) => s.user_id === userId) ?? null,
      mistakeMastery: filterOwn(ext.user_mistake_mastery),
      sessionDrafts: filterOwn(ext.test_session_drafts),
      youtubeDictationProgress: filterOwn(ext.youtube_dictation_progress),
      aiConversations: filterOwn(ext.ai_conversations),
      courseProgress: filterOwn(ext.course_progress),
      orders: store.orders
        .filter((o) => o.user_id === userId)
        .map((o) => ({
          order_code: o.order_code,
          plan_slug: o.plan_slug,
          amount_vnd: o.amount_vnd,
          discount_vnd: o.discount_vnd,
          status: o.status,
          created_at: o.created_at,
          paid_at: o.paid_at ?? null,
        })),
      // Never include referred users' emails or IDs in export (MASTER-003)
      referrals: store.referrals
        .filter((r) => r.referrer_id === userId)
        .map((r) => ({
          id: r.id,
          status: r.status,
          created_at: r.created_at,
        })),
    };
  }

  if (!isValidUuid(userId)) return null;
  const admin = createSupabaseAdminClient();
  if (!admin) {
    throw new Error("DSAR export storage unavailable");
  }

  const safeTable = async (table: string, cols = "*", ownerCol = "user_id") => {
    try {
      const { data, error } = await admin
        .from(table)
        .select(cols)
        .eq(ownerCol, userId)
        .limit(2000);
      if (error) return [];
      return (data ?? []) as unknown[];
    } catch {
      return [];
    }
  };

  const [
    profileRes,
    testAttempts,
    testAttemptAnswers,
    writingSubmissions,
    speakingSubmissions,
    dailyExamAttempts,
    flashcardSets,
    flashcards,
    flashcardReviewLogs,
    vocabStatsList,
    mistakeMastery,
    sessionDrafts,
    youtubeDictationProgress,
    aiConversations,
    courseProgress,
    orders,
    referrals,
  ] = await Promise.all([
    admin
      .from("profiles")
      .select(
        "id, email, full_name, role, target_band, current_band, streak_count, last_active_date, premium_expires_at, referral_code, created_at"
      )
      .eq("id", userId)
      .maybeSingle(),
    safeTable("test_attempts"),
    safeTable("test_attempt_answers"),
    safeTable("writing_submissions"),
    safeTable("speaking_submissions"),
    safeTable("daily_exam_attempts"),
    safeTable("flashcard_sets"),
    safeTable("flashcards"),
    safeTable("flashcard_review_logs"),
    safeTable("user_vocab_stats"),
    safeTable("user_mistake_mastery"),
    safeTable("test_session_drafts"),
    safeTable("youtube_dictation_progress"),
    safeTable("ai_conversations"),
    safeTable("course_progress"),
    safeTable("orders", "order_code, plan_slug, amount_vnd, discount_vnd, status, created_at, paid_at"),
    safeTable("referrals", "id, status, reward_days, created_at", "referrer_id"),
  ]);

  if (!profileRes.data) return null;

  return {
    exportedAt,
    schemaVersion: "1.0",
    userId,
    profile: profileRes.data as unknown as Record<string, unknown>,
    testAttempts,
    testAttemptAnswers,
    writingSubmissions,
    speakingSubmissions,
    dailyExamAttempts,
    flashcardSets,
    flashcards,
    flashcardReviewLogs,
    vocabStats: vocabStatsList[0] ?? null,
    mistakeMastery,
    sessionDrafts,
    youtubeDictationProgress,
    aiConversations,
    courseProgress,
    orders,
    referrals,
  };
}

export async function deleteOrAnonymizeUserAccount(params: {
  userId: string;
  userEmail?: string | null;
  actorId: string;
}): Promise<{ ok: boolean; error?: string; status: number }> {
  const { userId, actorId } = params;

  if (!isSupabaseConfigured()) {
    const outcome = updateStore((store) => {
      const target = store.profiles.find((p) => p.id === userId);
      if (!target) return { ok: false, status: 404, error: "Không tìm thấy tài khoản." };
      if (target.role === "admin") {
        const remainingAdmins = store.profiles.filter(
          (p) => p.role === "admin" && p.id !== userId
        );
        if (remainingAdmins.length === 0) {
          return {
            ok: false,
            status: 400,
            error: "Không thể xóa tài khoản Quản trị viên duy nhất.",
          };
        }
      }

      const normalizedEmail = (params.userEmail || target.email || "").trim().toLowerCase();
      store.test_attempts = store.test_attempts.filter((a) => a.user_id !== userId);
      store.test_attempt_answers = (store.test_attempt_answers ?? []).filter(
        (a) => a.user_id !== userId
      );
      store.writing_submissions = store.writing_submissions.filter((w) => w.user_id !== userId);
      store.speaking_submissions = store.speaking_submissions.filter((s) => s.user_id !== userId);
      store.daily_exam_attempts = store.daily_exam_attempts.filter((d) => d.user_id !== userId);
      store.flashcards = store.flashcards.filter((c) => c.user_id !== userId);
      store.flashcard_sets = store.flashcard_sets.filter((s) => s.user_id !== userId);
      store.flashcard_review_logs = (store.flashcard_review_logs ?? []).filter(
        (l) => l.user_id !== userId
      );
      store.user_vocab_stats = (store.user_vocab_stats ?? []).filter((s) => s.user_id !== userId);
      store.referrals = store.referrals.filter(
        (r) => r.referrer_id !== userId && r.referred_user_id !== userId
      );

      // Anonymize financial/AI billing logs & remove email-linked marketing/contact PII
      for (const order of store.orders) {
        if (order.user_id === userId) {
          order.user_id = "deleted-user";
          if ("buyer_email" in order) {
            (order as { buyer_email?: string | null }).buyer_email = null;
          }
        }
      }
      for (const log of store.ai_usage_logs) {
        if (log.user_id === userId) {
          log.user_id = "deleted-user";
          log.actor_key = "deleted";
        }
      }
      if (normalizedEmail) {
        store.newsletter_subscribers = store.newsletter_subscribers.filter(
          (n) => n.email.trim().toLowerCase() !== normalizedEmail
        );
        store.contact_messages = store.contact_messages.filter(
          (m) => m.email.trim().toLowerCase() !== normalizedEmail
        );
      }

      const ext = store as unknown as Record<string, unknown[]>;
      for (const key of [
        "user_mistake_mastery",
        "test_session_drafts",
        "youtube_dictation_progress",
        "ai_conversations",
        "course_progress",
      ]) {
        if (Array.isArray(ext[key])) {
          ext[key] = ext[key].filter(
            (item) => (item as { user_id?: string })?.user_id !== userId
          );
        }
      }

      store.profiles = store.profiles.filter((p) => p.id !== userId);
      return { ok: true, status: 200 };
    });

    if (outcome.ok) {
      logInfo("dsar.account_deleted_local", { actorId, selfDelete: actorId === userId });
    }
    return outcome;
  }

  if (!isValidUuid(userId)) {
    return { ok: false, status: 400, error: "ID tài khoản không hợp lệ." };
  }
  const admin = createSupabaseAdminClient();
  if (!admin) {
    return { ok: false, status: 503, error: "Dịch vụ cơ sở dữ liệu chưa sẵn sàng." };
  }

  const { data: targetProfile } = await admin
    .from("profiles")
    .select("id, email, role")
    .eq("id", userId)
    .maybeSingle();

  if (!targetProfile) {
    return { ok: false, status: 404, error: "Không tìm thấy tài khoản." };
  }
  if (targetProfile.role === "admin") {
    const { count } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin")
      .neq("id", userId);
    if (!count || count < 1) {
      return {
        ok: false,
        status: 400,
        error: "Không thể xóa tài khoản Quản trị viên duy nhất.",
      };
    }
  }

  const normalizedEmail = (params.userEmail || String(targetProfile.email || ""))
    .trim()
    .toLowerCase();

  // 1. Delete Storage objects owned by this user across private buckets
  for (const bucket of ["speaking-audio", "writing-charts"]) {
    try {
      const { data: files } = await admin.storage.from(bucket).list(userId, { limit: 1000 });
      if (files && files.length > 0) {
        const paths = files.map((f) => `${userId}/${f.name}`);
        await admin.storage.from(bucket).remove(paths);
      }
    } catch {
      // Best-effort storage cleanup
    }
  }

  // 2. Delete learner-owned rows explicitly (defense-in-depth before auth.users cascade)
  const ownedTables = [
    "user_mistake_mastery",
    "test_session_drafts",
    "youtube_dictation_progress",
    "ai_conversations",
    "course_progress",
    "flashcard_review_logs",
    "user_vocab_stats",
    "flashcards",
    "flashcard_sets",
    "test_attempt_answers",
    "test_attempts",
    "writing_submissions",
    "speaking_submissions",
    "daily_exam_attempts",
  ];
  for (const table of ownedTables) {
    await admin.from(table).delete().eq("user_id", userId);
  }

  // 3. Anonymize financial/accounting orders & AI usage logs (never break tax audit trails)
  await admin
    .from("orders")
    .update({ buyer_email: null })
    .eq("user_id", userId);
  await admin
    .from("ai_usage_logs")
    .update({ user_id: null, actor_key: "deleted" })
    .eq("user_id", userId);

  // 4. Delete email-linked contact messages & newsletter subscriptions
  if (normalizedEmail) {
    await admin.from("newsletter_subscribers").delete().ilike("email", normalizedEmail);
    await admin.from("contact_messages").delete().ilike("email", normalizedEmail);
  }

  // 5. Delete profile & auth.users entry
  const { error: authDelErr } = await admin.auth.admin.deleteUser(userId);
  if (authDelErr) {
    logError("dsar.auth_delete_failed", new Error(authDelErr.message));
    return {
      ok: false,
      status: 500,
      error: "Không thể hoàn tất xóa tài khoản lúc này. Vui lòng liên hệ support@onielts.vn.",
    };
  }

  logInfo("dsar.account_deleted", { actorId, selfDelete: actorId === userId });
  return { ok: true, status: 200 };
}
