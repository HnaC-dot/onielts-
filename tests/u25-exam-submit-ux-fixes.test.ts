import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("U25 Exam & Submission Multi-Viewport UX Fixes", () => {
  const root = process.cwd();
  const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

  it("closes GuestPartLoginModal on Escape key", () => {
    const src = read("src/components/exam/guest-part-login-modal.tsx");
    expect(src).toContain('e.key === "Escape"');
    expect(src).toContain("window.addEventListener(\"keydown\"");
  });

  it("guards Writing submission with confirmation modal, empty-essay check before login, and OR logic for full 2 tasks", () => {
    const src = read("src/components/writing/WritingTestWorkspace.tsx");
    expect(src).toContain("writing-submit-confirm-title");
    expect(src).toContain("part1TooShort || part2TooShort");
    expect(src).not.toContain("part1TooShort && part2TooShort");
    // Empty-word guard runs before guest login modal
    expect(src.indexOf("if (!hasMinWordsToSubmit)")).toBeLessThan(
      src.indexOf("if (!isAuthenticated)", src.indexOf("const handleSubmitClick"))
    );
    expect(src).not.toContain("bấm Submit lại");
  });

  it("warns before submitting overly short Speaking recordings and avoids mixed EN/VI copy", () => {
    const uploaderSrc = read("src/components/speaking/AudioRecorderUploader.tsx");
    const wsSrc = read("src/components/speaking/SpeakingTestWorkspace.tsx");
    expect(uploaderSrc).toContain("confirmShortSubmit");
    expect(uploaderSrc).toContain("activeDuration < minRecordingSeconds");
    expect(wsSrc).not.toContain("Submit Answer");
  });

  it("provides unanswered and flagged jumpable list inside ExamSubmitDialog", () => {
    const dialogSrc = read("src/components/exam/exam-submit-dialog.tsx");
    const engineSrc = read("src/components/test-engine-client.tsx");
    expect(engineSrc).toContain("<ExamSubmitDialog");
    expect(dialogSrc).toContain("unansweredItems");
    expect(dialogSrc).toContain("flaggedItems");
    expect(dialogSrc).toContain("onJumpToQuestion");
    expect(dialogSrc).toContain("animate-spin");
  });

  it("prevents iOS auto-zoom (<16px inputs) and orphaned punctuation after inline blanks", () => {
    const qgrSrc = read("src/components/exam/question-group-renderer.tsx");
    const lpSrc = read("src/components/exam/listening-player.tsx");
    expect(qgrSrc).toContain("text-base lg:text-xs");
    expect(qgrSrc).toContain("consumedLeadingPunct");
    expect(lpSrc).toContain("order-last flex w-full");
    expect(lpSrc).toContain("text-base font-semibold");
  });

  it("keeps Speaking TopBar badges single-line, BottomPalette ring unclipped, and Writing BottomNavBar single-row on 360px", () => {
    const speakingTop = read("src/components/speaking/SpeakingTopBar.tsx");
    const speakingPal = read("src/components/speaking/SpeakingBottomPalette.tsx");
    const writingBottom = read("src/components/writing/BottomNavBar.tsx");
    const lockSrc = read("src/components/exam/focus-lock.tsx");

    expect(speakingTop).toContain("shrink-0 whitespace-nowrap");
    expect(speakingPal).toContain("py-1");
    expect(writingBottom).toContain("flex-nowrap");
    expect(lockSrc).toContain("sm:h-8");
  });
});
