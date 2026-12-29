import React from "react";
import { AdminTitle } from "@/components/admin/admin-title";
import { CalendarDays } from "lucide-react";
import { maskEmailAddress, requireStaffPage } from "@/lib/admin-auth";
import { listNewsletterSubscribers } from "@/lib/cms-content-production";
import { SubscribersCmsClient } from "@/components/admin/subscribers-cms-client";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export const metadata = {
  title: "Email đăng ký nhận bài Blog",
  robots: { index: false, follow: false },
};

export default async function AdminSubscribersPage() {
  const staffUser = await requireStaffPage("editor");
  const initial = await listNewsletterSubscribers();
  const isAdmin = staffUser.role === "admin";
  const initialItems = isAdmin
    ? initial.items
    : initial.items.map((item) => ({
        ...item,
        email: maskEmailAddress(item.email),
      }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AdminTitle>Email đăng ký Blog</AdminTitle>
        <Link href="/admin/calendar" className={buttonVariants({ size: "sm", variant: "outline", className: "min-h-11" })}>
          <CalendarDays size={16} />Lịch nội dung
        </Link>
      </div>

      <SubscribersCmsClient
        initialItems={initialItems}
        initialTableReady={initial.tableReady}
        isAdmin={isAdmin}
      />
    </div>
  );
}
