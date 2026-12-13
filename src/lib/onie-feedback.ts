export const feedbackTopics = {
  bug: { vi: "Báo lỗi website", en: "Report a website issue" },
  idea: { vi: "Đề xuất tính năng", en: "Suggest a feature" },
  test: { vi: "Báo lỗi đề thi, đáp án", en: "Report a test or answer error" },
  experience: { vi: "Góp ý trải nghiệm", en: "Share feedback" },
  praise: { vi: "Gửi lời động viên", en: "Send encouragement" },
} as const;

export type FeedbackTopic = keyof typeof feedbackTopics;
export const imageTypes = ["image/png", "image/jpeg", "image/webp"];
export const maxImageBytes = 1024 * 1024;
