import React from "react";
import { requireStaffPage } from "@/lib/admin-auth";
import { listLearningItems } from "@/lib/cms-learning";
import { PronunciationCmsClient } from "@/components/admin/pronunciation-cms-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Quản lý Phát âm IPA · Admin CMS",
  robots: { index: false, follow: false },
};

export default async function AdminPronunciationPage() {
  const staff = await requireStaffPage("editor");
  const initial = await listLearningItems("pronunciation", {
    page: 1,
    pageSize: 15,
  });
  return <PronunciationCmsClient initial={initial} canDelete={staff.role === "admin"} />;
}
