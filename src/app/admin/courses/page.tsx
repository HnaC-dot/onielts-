import React from "react";
import { requireStaffPage } from "@/lib/admin-auth";
import { listLearningItems } from "@/lib/cms-learning";
import { CoursesCmsClient } from "@/components/admin/courses-cms-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Quản lý Khóa học & Bài học · Admin CMS",
  robots: { index: false, follow: false },
};

export default async function AdminCoursesPage() {
  const staff = await requireStaffPage("editor");
  const initial = await listLearningItems("courses", { page: 1, pageSize: 15 });
  return <CoursesCmsClient initial={initial} canDelete={staff.role === "admin"} />;
}
