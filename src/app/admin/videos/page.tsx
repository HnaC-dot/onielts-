import React from "react";
import { requireStaffPage } from "@/lib/admin-auth";
import { listLearningItems } from "@/lib/cms-learning";
import { VideosCmsClient } from "@/components/admin/videos-cms-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Quản lý Video chép chính tả · Admin CMS",
  robots: { index: false, follow: false },
};

export default async function AdminVideosPage() {
  const staff = await requireStaffPage("editor");
  const initial = await listLearningItems("videos", {
    page: 1,
    pageSize: 15,
  });
  return <VideosCmsClient initial={initial} canDelete={staff.role === "admin"} />;
}
