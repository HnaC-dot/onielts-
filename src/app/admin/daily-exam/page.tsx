import React from "react";
import { getLocale } from "next-intl/server";
import { AdminTitle } from "@/components/admin/admin-title";

import { requireStaffPage } from "@/lib/admin-auth";
import {
  getDailyExamCalendarMonth,
  listDailyAttemptsForDate,
} from "@/lib/cms-daily-exam";
import { getVietnamDateString } from "@/lib/utils";
import { DailyExamAdminClient } from "@/components/admin/daily-exam-client";

export const metadata = {
  title: "Lịch Đề thi mỗi ngày (UTC+7)",
  robots: { index: false, follow: false },
};

export default async function AdminDailyExamPage() {
  await requireStaffPage("editor");
  const en = (await getLocale()) === "en";
  const vnToday = getVietnamDateString();
  const [year, month] = vnToday.split("-").map(Number);
  const [calendar, attempts] = await Promise.all([
    getDailyExamCalendarMonth(year, month),
    listDailyAttemptsForDate(vnToday),
  ]);

  return (
    <div className="space-y-5">
      <div>
        <AdminTitle>{en ? "Daily exam" : "Đề thi mỗi ngày"}</AdminTitle>
        <p className="mt-1 text-sm text-muted-foreground">
          {en ? "Schedule 15-minute exams and moderate the leaderboard in Vietnam time (UTC+7)." : "Lên lịch đề 15 phút và kiểm duyệt bảng xếp hạng theo giờ Việt Nam (UTC+7)."}
        </p>
      </div>

      <DailyExamAdminClient
        initialCalendar={calendar}
        initialSelectedDate={vnToday}
        initialAttempts={attempts}
      />
    </div>
  );
}
