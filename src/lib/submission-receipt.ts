export interface SubmissionReceipt {
  persisted: boolean;
  submissionId: string | null;
  warning?: string;
}

// Old servers can return a grade without storage confirmation during a rolling deploy.
export function readSubmissionReceipt(data: Partial<SubmissionReceipt>): SubmissionReceipt {
  const id = typeof data.submissionId === "string" ? data.submissionId.trim() : "";
  if (data.persisted === true && id) return { persisted: true, submissionId: id };
  return {
    persisted: false,
    submissionId: null,
    warning: data.warning || "Đã chấm bài nhưng chưa xác nhận lưu được vào lịch sử. Hãy giữ bản nháp và tải kết quả về.",
  };
}
