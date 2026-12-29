import React from "react";
import { requireStaffPage } from "@/lib/admin-auth";
import { listLearningItems } from "@/lib/cms-learning";
import { DictationCmsClient } from "@/components/admin/dictation-cms-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Quản lý Chép chính tả & Shadowing · Admin CMS",
  robots: { index: false, follow: false },
};

export default async function AdminDictationPage() {
  const staff = await requireStaffPage("editor");
  const initial = await listLearningItems("dictation", {
    page: 1,
    pageSize: 15,
  });
  return <DictationCmsClient initial={initial} canDelete={staff.role === "admin"} />;
}
