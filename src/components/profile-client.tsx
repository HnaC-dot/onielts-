"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Crown,
  Download,
  Eye,
  EyeOff,
  Flame,
  Loader2,
  ShieldCheck,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { formatWritingTaskLabel } from "@/lib/progress-shared";
import type { SessionUser, WritingSubmission } from "@/lib/types";
import { Card } from "./ui/card";
import { Button, buttonVariants } from "./ui/button";
import { Badge } from "./ui/badge";
import { PUBLIC_SKILL_META } from "./public/page-shell";

interface ProfileProgressSnapshot {
  estimatedBands: {
    reading: number | null;
    listening: number | null;
    writing: number | null;
    speaking: number | null;
    overall: number | null;
  };
  streakCount: number;
  totalSubmissions: number;
}

export function ProfileClient({
  user,
  submissions: initialSubs,
  progressSnapshot = null,
}: {
  user: SessionUser;
  submissions: WritingSubmission[];
  progressSnapshot?: ProfileProgressSnapshot | null;
}) {
  const locale = useLocale();
  const isEn = locale === "en";
  const router = useRouter();

  const [fullName, setFullName] = useState(user.full_name);
  const [targetBand, setTargetBand] = useState(user.target_band);
  const [currentBand, setCurrentBand] = useState(user.current_band ?? 5.5);
  const [hideFromLeaderboard, setHideFromLeaderboard] = useState(
    Boolean((user as { hide_from_leaderboard?: boolean }).hide_from_leaderboard)
  );
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [saveError, setSaveError] = useState("");
  const [privacyError, setPrivacyError] = useState("");
  const [togglingSubId, setTogglingSubId] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState(initialSubs);
  const [exportingData, setExportingData] = useState(false);
  const [dsarError, setDsarError] = useState("");
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg("");
    setSaveError("");
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName.trim(),
          target_band: Number(targetBand),
          current_band: Number(currentBand),
          hide_from_leaderboard: hideFromLeaderboard,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) {
        setSavedMsg(isEn ? "Profile updated!" : "Đã lưu hồ sơ học tập!");
        router.refresh();
      } else {
        setSaveError(
          payload.error ||
            (isEn
              ? "Could not save profile changes. Please try again."
              : "Chưa lưu được thay đổi hồ sơ. Vui lòng thử lại.")
        );
      }
    } catch {
      setSaveError(
        isEn
          ? "Network error while saving profile."
          : "Lỗi kết nối mạng khi lưu hồ sơ."
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleEssayPrivacy = async (sub: WritingSubmission) => {
    setPrivacyError("");
    setTogglingSubId(sub.id);
    try {
      const res = await fetch("/api/writing/submissions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: sub.id, is_public: !sub.is_public }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) {
        setSubmissions((prev) =>
          prev.map((s) => (s.id === sub.id ? { ...s, is_public: !s.is_public } : s))
        );
      } else {
        setPrivacyError(
          payload.error ||
            (isEn
              ? "Could not update essay privacy right now."
              : "Chưa cập nhật được quyền riêng tư bài viết lúc này.")
        );
      }
    } catch {
      setPrivacyError(
        isEn
          ? "Network error while updating privacy."
          : "Lỗi kết nối mạng khi cập nhật quyền riêng tư."
      );
    } finally {
      setTogglingSubId(null);
    }
  };

  const skillsSummary = progressSnapshot
    ? [
        { key: "reading" as const, label: "Reading", band: progressSnapshot.estimatedBands.reading },
        { key: "listening" as const, label: "Listening", band: progressSnapshot.estimatedBands.listening },
        { key: "writing" as const, label: "Writing", band: progressSnapshot.estimatedBands.writing },
        { key: "speaking" as const, label: "Speaking", band: progressSnapshot.estimatedBands.speaking },
      ]
    : [];

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* 4-Skill Progress Overview synced with /progress */}
      {progressSnapshot && (
        <Card className="p-5 sm:p-6 lg:col-span-12 border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-700 text-white">
                <TrendingUp className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {isEn ? "Estimated IELTS Overall (4 skills)" : "Band ước tính hiện tại (4 kỹ năng)"}
                </p>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-2.5">
                  <span className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {progressSnapshot.estimatedBands.overall !== null
                      ? `Band ${progressSnapshot.estimatedBands.overall.toFixed(1)}`
                      : isEn
                      ? "No full band yet"
                      : "Chưa có điểm tổng"}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 tabular-nums dark:bg-amber-950/60 dark:text-amber-300">
                    <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                    {progressSnapshot.streakCount} {isEn ? "day streak" : "ngày liên tiếp"}
                  </span>
                  <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {progressSnapshot.totalSubmissions}{" "}
                    {isEn ? "submissions" : "lượt nộp bài"}
                  </span>
                </div>
              </div>
            </div>

            <Link
              href="/progress"
              className={buttonVariants({ variant: "outline", size: "sm", className: "min-h-11" })}
            >
              {isEn ? "Open Full Progress" : "Mở Tiến độ chi tiết"}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            {skillsSummary.map((item) => {
              const meta = PUBLIC_SKILL_META[item.key];
              return (
                <div
                  key={item.label}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {item.label}
                  </p>
                  <p className={`mt-0.5 text-lg font-extrabold tabular-nums ${meta.accentTextCls}`}>
                    {item.band !== null ? item.band.toFixed(1) : "—"}
                  </p>
                </div>
              );
            })}
          </div>
        </Card>
      )}
      <Card className="p-6 lg:col-span-7 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {isEn ? "Account Details & Band Target" : "Thông tin tài khoản & Mục tiêu Band"}
          </h2>
          <Badge variant={user.email_verified ? "default" : "amber"}>
            <ShieldCheck className="mr-1 h-3.5 w-3.5" />
            {user.email_verified
              ? isEn
                ? "Email Verified"
                : "Email đã xác minh"
              : isEn
              ? "Unverified"
              : "Chưa xác minh"}
          </Badge>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
              Email
            </label>
            <input
              type="text"
              disabled
              value={user.email}
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
              {isEn ? "Display Name" : "Họ tên hiển thị"}
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isEn ? "Current Band" : "Trình độ hiện tại"}
              </label>
              <select
                value={currentBand}
                onChange={(e) => setCurrentBand(Number(e.target.value))}
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {[4.0, 4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5].map((b) => (
                  <option key={b} value={b}>
                    Band {b.toFixed(1)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isEn ? "Target Band" : "Mục tiêu Band IELTS"}
              </label>
              <select
                value={targetBand}
                onChange={(e) => setTargetBand(Number(e.target.value))}
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {[4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0].map((b) => (
                  <option key={b} value={b}>
                    Band {b.toFixed(1)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={hideFromLeaderboard}
              onChange={(e) => setHideFromLeaderboard(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600"
            />
            <span>
              <strong className="block font-semibold text-slate-900 dark:text-white">
                {isEn
                  ? "Hide my name from the public Leaderboard"
                  : "Ẩn tên tôi khỏi Bảng xếp hạng công khai"}
              </strong>
              {isEn
                ? "Opt out of displaying your display name on /leaderboard."
                : "Khi bật, tài khoản của bạn sẽ không hiển thị tên thật trên trang /leaderboard."}
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={saving} className="min-h-11">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEn ? "Save Changes" : "Lưu thay đổi"}
            </Button>
            {savedMsg && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                {savedMsg}
              </span>
            )}
            {saveError && (
              <span role="alert" className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400">
                <AlertCircle className="h-4 w-4" />
                {saveError}
              </span>
            )}
          </div>
        </form>
      </Card>

      {/* Subscription Card */}
      <Card className="p-6 lg:col-span-5 flex flex-col justify-between space-y-5">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Crown className={`h-6 w-6 ${user.isPremium ? "text-amber-500" : "text-slate-400"}`} />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {user.role === "admin"
                ? isEn
                  ? "Admin Account"
                  : "Tài khoản Quản trị (Admin)"
                : user.isPremium
                ? isEn
                  ? "Ôn IELTS Premium Plan"
                  : "Gói Ôn IELTS Premium"
                : isEn
                ? "Free Plan"
                : "Gói Miễn phí (Free)"}
            </h2>
          </div>

          {user.isPremium ? (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isEn ? "Premium access to Onie until: " : "Bạn có thể dùng Onie theo hạn mức Premium đến ngày "}
              <strong className="text-emerald-700 dark:text-emerald-400">
                {user.premium_expires_at
                  ? new Date(user.premium_expires_at).toLocaleDateString(
                      isEn ? "en-GB" : "vi-VN",
                      { timeZone: "Asia/Ho_Chi_Minh" }
                    )
                  : isEn
                  ? "Unlimited"
                  : "Không giới hạn"}
              </strong>
            </p>
          ) : (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isEn
                ? "Upgrade to Premium for more daily Writing and Speaking feedback from Onie and access to sample answers."
                : "Nâng cấp Premium để nhận thêm lượt chấm Writing và Speaking mỗi ngày từ Onie, tạo bài mẫu và xem phân tích lỗi."}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/pricing" className={buttonVariants({ size: "sm", className: "min-h-11" })}>
            {user.isPremium
              ? isEn
                ? "Extend Premium"
                : "Gia hạn thêm gói"
              : isEn
              ? "Upgrade to Premium"
              : "Nâng cấp Premium"}
          </Link>
          <Link href="/progress" className={buttonVariants({ variant: "outline", size: "sm", className: "min-h-11" })}>
            {isEn ? "View Progress" : "Xem bảng Tiến độ"}
          </Link>
        </div>
      </Card>

      {/* Writing Essay Privacy Controls */}
      <Card className="p-6 lg:col-span-12 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {isEn
              ? "Writing Submissions Privacy (Private by Default)"
              : "Quản lý quyền riêng tư bài viết Writing (Mặc định Riêng tư)"}
          </h2>
          <p className="text-xs text-slate-500">
            {isEn
              ? "Your essays stay private unless you explicitly opt in to share them."
              : "Mọi bài luận bạn nộp chỉ hiển thị với chính bạn trừ khi bạn chủ động bật Công khai."}
          </p>
        </div>

        {privacyError && (
          <p role="alert" className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {privacyError}
          </p>
        )}

        {submissions.length === 0 ? (
          <p className="text-xs text-slate-500">
            {isEn ? "No writing submissions yet." : "Bạn chưa nộp bài Writing nào."}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {submissions.map((sub) => (
              <div
                key={sub.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="min-w-0 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    {sub.overall_band > 0 && (
                      <Badge>Band {sub.overall_band.toFixed(1)}</Badge>
                    )}
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {formatWritingTaskLabel(sub.task_type, isEn)}
                    </span>
                    <span className="text-slate-400">
                      {sub.word_count} {isEn ? "words" : "từ"}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-slate-700 dark:text-slate-300">
                    {sub.prompt_text}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={togglingSubId === sub.id}
                  onClick={() => void toggleEssayPrivacy(sub)}
                >
                  {sub.is_public ? (
                    <>
                      <Eye className="h-3.5 w-3.5 text-emerald-600" />
                      {isEn ? "Public" : "Công khai"}
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3.5 w-3.5 text-slate-500" />
                      {isEn ? "Private" : "Riêng tư"}
                    </>
                  )}
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Personal Data Rights (DSAR: Export JSON & Delete Account — MASTER-053) */}
      <Card className="p-6 lg:col-span-12 space-y-5 border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {isEn
              ? "Personal Data Rights (Export & Account Deletion)"
              : "Quyền dữ liệu cá nhân (Xuất dữ liệu & Xóa tài khoản)"}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {isEn
              ? "Download a complete JSON copy of your profile and study history, or permanently delete your account."
              : "Tải xuống bản sao JSON toàn bộ hồ sơ, lịch sử làm bài và thẻ từ vựng, hoặc xóa vĩnh viễn tài khoản theo quyền bảo vệ dữ liệu cá nhân."}
          </p>
        </div>

        {dsarError && (
          <p role="alert" className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {dsarError}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={exportingData}
            onClick={async () => {
              setExportingData(true);
              setDsarError("");
              try {
                const res = await fetch("/api/profile/export", { cache: "no-store" });
                if (!res.ok) {
                  const errBody = (await res.json().catch(() => ({}))) as { error?: string };
                  setDsarError(
                    errBody.error ||
                      (isEn ? "Could not export data." : "Không thể xuất dữ liệu cá nhân lúc này.")
                  );
                  return;
                }
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `onielts-personal-data-${new Date().toISOString().slice(0, 10)}.json`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
              } catch {
                setDsarError(
                  isEn ? "Network error while exporting data." : "Lỗi kết nối khi xuất dữ liệu."
                );
              } finally {
                setExportingData(false);
              }
            }}
          >
            {exportingData ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {isEn ? "Download My Data (JSON)" : "Tải dữ liệu cá nhân (JSON)"}
          </Button>
        </div>

        <div className="rounded-xl border border-red-200/80 bg-red-50/50 p-4 dark:border-red-900/60 dark:bg-red-950/20 space-y-3">
          <div>
            <p className="text-xs font-bold text-red-800 dark:text-red-300">
              {isEn ? "Delete Account Permanently" : "Xóa vĩnh viễn tài khoản"}
            </p>
            <p className="mt-0.5 text-xs text-red-700/90 dark:text-red-300/80">
              {isEn
                ? 'This deletes your profile, test history, essays, speaking records, drafts, and flashcards. Type DELETE below to confirm.'
                : 'Hành động này xóa vĩnh viễn hồ sơ, lịch sử thi, bài Writing/Speaking, bản nháp và thẻ từ vựng (chứng từ kế toán đơn hàng sẽ được ẩn danh hóa theo luật định). Gõ DELETE bên dưới để xác nhận.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              aria-label={isEn ? "Type DELETE to confirm" : "Gõ DELETE để xác nhận"}
              className="min-h-11 w-40 rounded-xl border border-red-300 bg-white px-3 py-2 text-sm font-mono uppercase dark:border-red-800 dark:bg-slate-950"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={deletingAccount || deleteConfirmText.trim() !== "DELETE"}
              className="min-h-11 border-red-300 text-red-700 hover:bg-red-100 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950/60"
              onClick={async () => {
                if (deleteConfirmText.trim() !== "DELETE") return;
                setDeletingAccount(true);
                setDsarError("");
                try {
                  const res = await fetch("/api/profile", {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ confirm: "DELETE" }),
                  });
                  const body = (await res.json().catch(() => ({}))) as { error?: string };
                  if (!res.ok) {
                    setDsarError(
                      body.error ||
                        (isEn ? "Could not delete account." : "Không thể xóa tài khoản lúc này.")
                    );
                    return;
                  }
                  // Full reload clears all client caches after permanent account deletion
                  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                  window.location.assign("/");
                } catch {
                  setDsarError(
                    isEn ? "Network error while deleting account." : "Lỗi kết nối khi xóa tài khoản."
                  );
                } finally {
                  setDeletingAccount(false);
                }
              }}
            >
              {deletingAccount ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              {isEn ? "Delete Account" : "Xóa tài khoản"}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
