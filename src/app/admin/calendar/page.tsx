import React from "react";
import { AdminTitle } from "@/components/admin/admin-title";
import { Mail } from "lucide-react";
import { getAuthState } from "@/lib/auth";
import { listContentCalendarItems } from "@/lib/cms-content-production";
import { getVietnamDateString } from "@/lib/utils";
import { ContentCalendarClient } from "@/components/admin/content-calendar-client";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export const metadata = {
  title: "Lịch nội dung",
  robots: { index: false, follow: false },
};

export default async function AdminContentCalendarPage() {
  const today = getVietnamDateString();
  const initialMonth = today.slice(0, 7);

  const [authState, initial] = await Promise.all([
    getAuthState(),
    listContentCalendarItems(),
  ]);

  const defaultAssignee = authState.user?.full_name || "Biên tập viên";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AdminTitle>Lịch nội dung</AdminTitle>
        <Link href="/admin/subscribers" className={buttonVariants({ size: "sm", variant: "outline", className: "min-h-11" })}>
          <Mail size={16} />Email đăng ký Blog
        </Link>
      </div>

      <ContentCalendarClient
        initialItems={initial.items}
        initialTableReady={initial.tableReady}
        initialMonth={initialMonth}
        todayDate={today}
        defaultAssignee={defaultAssignee}
      />
    </div>
  );
}
