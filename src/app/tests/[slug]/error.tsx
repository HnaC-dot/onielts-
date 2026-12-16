"use client";

import React from "react";
import { RouteErrorCard } from "@/components/route-state-ui";

export default function ExamWorkspaceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteErrorCard
      error={error}
      reset={reset}
      title="Không thể mở đề thi này"
      description="Đã xảy ra lỗi tạm thời khi tải dữ liệu phòng thi. Đừng lo, bài làm nháp gần nhất của bạn vẫn được giữ an toàn trên trình duyệt — hãy thử tải lại."
    />
  );
}
