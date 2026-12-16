import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  formatDistractionToastMessage,
  HOLD_TO_UNLOCK_MS,
} from "@/components/exam/focus-lock";

describe("Focus Mode iPad UX Fix & Focus Lock (🔒 Hold-to-Unlock + Distraction Tracker)", () => {
  const root = process.cwd();

  it("uses 1500ms hold duration and formats bilingual distraction reminder messages", () => {
    expect(HOLD_TO_UNLOCK_MS).toBe(1500);
    expect(formatDistractionToastMessage(2, false)).toBe(
      "Bạn vừa rời phòng thi (2 lần) — Hãy giữ tập trung hoàn thành bài nhé!"
    );
    expect(formatDistractionToastMessage(1, true)).toContain("1 time");
    expect(formatDistractionToastMessage(3, true)).toContain("3 times");
  });

  it("decouples Focus Mode from fullscreenchange across Reading/Listening, Writing, and Speaking rooms", () => {
    const examFiles = [
      "src/components/test-engine-client.tsx",
      "src/components/writing/WritingTestWorkspace.tsx",
      "src/components/speaking/SpeakingTestWorkspace.tsx",
    ];
    for (const rel of examFiles) {
      const src = fs.readFileSync(path.join(root, rel), "utf8");
      expect(src, `${rel} must not auto-exit Focus Mode on fullscreenchange`).not.toContain(
        "fullscreenchange"
      );
      expect(src, `${rel} must block Escape when Focus Lock is active`).toContain(
        "!isFocusLocked"
      );
      expect(src, `${rel} must wire useFocusLock`).toContain("useFocusLock");
    }
  });

  it("implements 40x40px hold-to-unlock lock button, iPad Safari callout suppression, beforeunload, and visibilitychange tracking", () => {
    const lockSrc = fs.readFileSync(
      path.join(root, "src/components/exam/focus-lock.tsx"),
      "utf8"
    );
    const cssSrc = fs.readFileSync(path.join(root, "src/app/globals.css"), "utf8");
    const engineSrc = fs.readFileSync(
      path.join(root, "src/components/test-engine-client.tsx"),
      "utf8"
    );

    // Minimum 40x40 touch target + hold hint + circular SVG progress ring
    expect(lockSrc).toContain("min-h-[40px] min-w-[40px]");
    expect(lockSrc).toContain("Nhấn giữ 1,5 giây để mở khóa");
    expect(lockSrc).toContain("Hold for 1.5s to unlock");
    expect(lockSrc).toContain("strokeDashoffset");
    expect(lockSrc).toContain("onPointerDown={handlePointerDown}");
    expect(lockSrc).toContain("onPointerUp={handlePointerEnd}");
    expect(lockSrc).toContain("onPointerCancel={handlePointerEnd}");

    // iPadOS Safari long-press suppression
    expect(cssSrc).toContain(".focus-lock-btn");
    expect(cssSrc).toContain("-webkit-user-select: none");
    expect(cssSrc).toContain("-webkit-touch-callout: none");

    // beforeunload guard, navigation link blocker, and visibilitychange distraction tracking
    expect(lockSrc).toContain('addEventListener("beforeunload"');
    expect(lockSrc).toContain('addEventListener("visibilitychange"');
    expect(lockSrc).toContain('closest("a[href]")');

    // Auto-unlock on submit & subtle distraction count on result card
    const summarySrc = fs.readFileSync(
      path.join(root, "src/components/exam/graded-result-summary.tsx"),
      "utf8"
    );
    expect(engineSrc).toContain("FocusLockButton");
    expect(engineSrc).toContain("setIsFocusLocked(false)");
    expect(summarySrc).toContain("Số lần rời phòng thi:");
  });

  it("applies iPad scroll/overscroll lock, 1-tap fullscreen recovery, top-left safe inset, and iOS PWA metadata", () => {
    const lockSrc = fs.readFileSync(
      path.join(root, "src/components/exam/focus-lock.tsx"),
      "utf8"
    );
    const cssSrc = fs.readFileSync(path.join(root, "src/app/globals.css"), "utf8");
    const layoutSrc = fs.readFileSync(path.join(root, "src/app/layout.tsx"), "utf8");
    const engineSrc = fs.readFileSync(
      path.join(root, "src/components/test-engine-client.tsx"),
      "utf8"
    );

    // PA1: lightweight focus active class without blocking native touchmove scrolling,
    // plus collapsible result summary & scrollable Focus Mode review layout
    expect(cssSrc).toContain("html.exam-focus-active");
    expect(lockSrc).not.toContain("handleTouchMove");
    expect(lockSrc).not.toContain('bodyStyle.position = "fixed"');
    const summarySrc = fs.readFileSync(
      path.join(root, "src/components/exam/graded-result-summary.tsx"),
      "utf8"
    );
    expect(engineSrc).toContain("resultSummaryCollapsed");
    expect(summarySrc).toContain("Thu gọn bảng điểm");
    expect(engineSrc).toContain("allowFocusOuterScroll");

    // PA2: read-only fullscreen recovery + iPad (X) top-left safe inset
    expect(lockSrc).toContain("FocusReenterFullscreenButton");
    expect(lockSrc).toContain("webkitRequestFullscreen");
    expect(lockSrc).toContain("needsFullscreenTopLeftInset");
    expect(engineSrc).toContain("FocusReenterFullscreenButton");
    expect(engineSrc).toContain("needsFullscreenTopLeftInset");

    // PA3: iPadOS PWA standalone metadata & dismissible tip
    expect(layoutSrc).toContain('viewportFit: "cover"');
    expect(layoutSrc).toContain("appleWebApp:");
    expect(layoutSrc).toContain('rel="apple-touch-icon"');
    expect(lockSrc).toContain("FocusIPadPwaTipBanner");
    expect(engineSrc).toContain("FocusIPadPwaTipBanner");
  });
});
