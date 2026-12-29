import React from "react";
import { requireStaffPage } from "@/lib/admin-auth";
import { adminTestCard, listAdminTests } from "@/lib/cms-tests";
import { TestsListClient } from "@/components/admin/tests-list-client";

export const metadata = {
  title: "Quản lý Đề thi IELTS",
  robots: { index: false, follow: false },
};

export default async function AdminTestsPage({ searchParams }: {
  searchParams: Promise<{ skill?: string | string[] }>;
}) {
  await requireStaffPage("editor");
  const { skill } = await searchParams;
  const initialSkill = skill === "reading" || skill === "listening" ||
    skill === "writing" || skill === "speaking" ? skill : "";
  const initial = await listAdminTests({ page: 1, pageSize: 15, skill: initialSkill });

  return (
    <TestsListClient
      key={initialSkill}
      initialSkill={initialSkill}
      initialItems={initial.items.map(adminTestCard)}
      initialTotal={initial.total}
      initialSampleIds={initial.sampleIds}
      initialSampleTotal={initial.sampleTotal}
    />
  );
}
