import React from "react";
import Link from "next/link";
import { CalendarDays, Mail, Plus } from "lucide-react";
import { requireStaffPage } from "@/lib/admin-auth";
import { listAdminBlogPosts } from "@/lib/cms-blog";
import { BlogListClient } from "@/components/admin/blog-list-client";
import { getLocale } from "next-intl/server";
import { AdminTitle } from "@/components/admin/admin-title";
import styles from "@/components/admin/management.module.css";
import { buttonVariants } from "@/components/ui/button";

export const metadata = {
  title: "Quản lý Blog & Mẹo thi",
  robots: { index: false, follow: false },
};

export default async function AdminBlogListPage() {
  await requireStaffPage("editor");
  const en = (await getLocale()) === "en";
  const initial = await listAdminBlogPosts({ page: 1, pageSize: 15 });

  return (
    <div className="space-y-5">
      <div className={styles.heading}>
        <AdminTitle>Blog &amp; Mẹo thi</AdminTitle>
        <div className={styles.toolbar}>
          <Link href="/admin/calendar" title={en ? "Calendar" : "Lịch nội dung"} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <CalendarDays size={17} /><span className="sr-only sm:not-sr-only">{en ? "Calendar" : "Lịch nội dung"}</span>
          </Link>
          <Link href="/admin/subscribers" title={en ? "Subscribers" : "Email đăng ký"} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <Mail size={17} /><span className="sr-only sm:not-sr-only">{en ? "Subscribers" : "Email đăng ký"}</span>
          </Link>
          <Link href="/admin/blog/new" className={buttonVariants()}>
            <Plus size={18} />{en ? "New post" : "Viết bài mới"}
          </Link>
        </div>
      </div>

      <BlogListClient
        initialItems={initial.items}
        initialTotal={initial.total}
      />
    </div>
  );
}
