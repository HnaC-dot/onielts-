import React from "react";
import { requireStaffPage } from "@/lib/admin-auth";
import { listLearningItems } from "@/lib/cms-learning";
import { WritingExercisesCmsClient } from "@/components/admin/writing-exercises-cms-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Quản lý Nâng cấp câu viết · Admin CMS",
  robots: { index: false, follow: false },
};

export default async function AdminWritingExercisesPage() {
  const staff = await requireStaffPage("editor");
  const initial = await listLearningItems("writing-exercises", {
    page: 1,
    pageSize: 15,
  });
  return <WritingExercisesCmsClient initial={initial} canDelete={staff.role === "admin"} />;
}
