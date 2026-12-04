import React from "react";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { getWritingTestBySlug } from "@/lib/writing-service";
import { WritingTestWorkspace } from "@/components/writing/WritingTestWorkspace";

export async function generateMetadata() {
  return buildPublicPageMetadata({
    title: "Đề thi & Chấm điểm IELTS Writing bằng AI (Task 1 & Task 2)",
    description:
      "Làm bài thi IELTS Academic Writing Task 1 & Task 2 theo phong cách thi trên máy tính (CBT), chấm điểm 4 tiêu chí chi tiết và so sánh bản sửa bài trực quan.",
    pathname: "/writing",
    type: "website",
  });
}

export default async function WritingPage() {
  const test = await getWritingTestBySlug("academic-writing-practice-test-01");
  return <WritingTestWorkspace test={test} />;
}
