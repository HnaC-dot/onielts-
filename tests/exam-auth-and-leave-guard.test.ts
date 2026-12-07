import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildExamReturnPath, isExamRoomPath } from "@/lib/exam-auth-shared";
import { resolveLeaveTargetUrl } from "@/components/exam/exam-leave-guard";

const root = process.cwd();

function readSrc(rel: string): string {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function makeAnchor(attrs: {
  href?: string | null;
  target?: string | null;
  download?: boolean;
  allowLeave?: boolean;
}): HTMLAnchorElement {
  const attrMap = new Map<string, string>();
  if (attrs.href !== undefined && attrs.href !== null) attrMap.set("href", attrs.href);
  if (attrs.target !== undefined && attrs.target !== null) attrMap.set("target", attrs.target);
  if (attrs.download) attrMap.set("download", "");

  const resolvedHref =
    attrs.href && !attrs.href.startsWith("mailto:") && !attrs.href.startsWith("javascript:")
      ? new URL(attrs.href, "https://onielts.vn/tests/cambridge-20-test-1").href
      : (attrs.href ?? "");

  return {
    href: resolvedHref,
    dataset: attrs.allowLeave ? { examLeaveAllow: "true" } : {},
    hasAttribute: (name: string) => attrMap.has(name),
    getAttribute: (name: string) => attrMap.get(name) ?? null,
  } as unknown as HTMLAnchorElement;
}

describe("Exam Room Authentication & Leave-Exam Guard", () => {
  describe("1. Return URL and exam room path helpers", () => {
    it("preserves non-empty exam query params in buildExamReturnPath", () => {
      expect(
        buildExamReturnPath("/tests/cambridge-20-test-1", {
          mode: "part",
          part: "2",
          group: undefined,
        })
      ).toBe("/tests/cambridge-20-test-1?mode=part&part=2");

      expect(buildExamReturnPath("/writing/cam-20-writing-1", { part: undefined })).toBe(
        "/writing/cam-20-writing-1"
      );
    });

    it("identifies exam room paths while excluding public catalogs & sub-tools", () => {
      expect(isExamRoomPath("/tests/cambridge-20-reading-1")).toBe(true);
      expect(isExamRoomPath("/tests/cambridge-20-listening-1?mode=dictation&part=1")).toBe(true);
      expect(isExamRoomPath("/writing/cambridge-20-writing-1?part=2")).toBe(true);
      expect(isExamRoomPath("/speaking/cambridge-21-test-4?mode=part&part=1")).toBe(true);
      expect(isExamRoomPath("/daily-exam")).toBe(true);

      expect(isExamRoomPath("/tests")).toBe(false);
      expect(isExamRoomPath("/tests/reading")).toBe(false);
      expect(isExamRoomPath("/tests/listening")).toBe(false);
      expect(isExamRoomPath("/writing")).toBe(false);
      expect(isExamRoomPath("/writing/exercises")).toBe(false);
      expect(isExamRoomPath("/writing/generator")).toBe(false);
      expect(isExamRoomPath("/speaking")).toBe(false);
      expect(isExamRoomPath("/speaking/generator")).toBe(false);
      expect(isExamRoomPath("/blog/ielts-tips")).toBe(false);
      expect(isExamRoomPath("//evil.example/tests/foo")).toBe(false);
    });
  });

  describe("2. Login gate on all 4 exam rooms & APIs while keeping catalogs public for SEO", () => {
    it("enforces requireExamAuth on Reading/Listening, Writing, and Speaking exam pages", () => {
      for (const rel of [
        "src/app/tests/[slug]/page.tsx",
        "src/app/writing/[slug]/page.tsx",
        "src/app/speaking/[slug]/page.tsx",
      ]) {
        const src = readSrc(rel);
        expect(src, `${rel} must call requireExamAuth`).toContain("requireExamAuth(");
      }
    });

    it("keeps public catalog pages accessible without requireExamAuth for SEO", () => {
      for (const rel of [
        "src/app/tests/page.tsx",
        "src/app/tests/reading/page.tsx",
        "src/app/tests/listening/page.tsx",
        "src/app/writing/page.tsx",
        "src/app/speaking/page.tsx",
      ]) {
        const src = readSrc(rel);
        expect(src, `${rel} must stay public for SEO`).not.toContain("requireExamAuth");
      }
    });

    it("enforces HTTP 401 for unauthenticated requests on all exam submission/evaluation APIs", () => {
      for (const rel of [
        "src/app/api/tests/submit/route.ts",
        "src/app/api/tests/listening-dictation/route.ts",
        "src/app/api/writing/evaluate/route.ts",
        "src/app/api/writing/describe-image/route.ts",
        "src/app/api/speaking/evaluate/route.ts",
        "src/app/api/speaking/pilot-feedback/route.ts",
      ]) {
        const src = readSrc(rel);
        expect(src, `${rel} must check getCurrentUser()`).toContain("getCurrentUser()");
        expect(src, `${rel} must return status 401 when unauthenticated`).toContain("status: 401");
      }
    });
  });

  describe("3. Leave-exam anchor interception & reload guard across all 4 skills", () => {
    const currentUrl = "https://onielts.vn/tests/cambridge-20-test-1?mode=full";

    it("intercepts in-app and external link navigations while allowing safe non-leaving links", () => {
      expect(resolveLeaveTargetUrl(makeAnchor({ href: "/tests" }), currentUrl)).toEqual({
        href: "/tests",
        external: false,
      });

      expect(resolveLeaveTargetUrl(makeAnchor({ href: "/" }), currentUrl)).toEqual({
        href: "/",
        external: false,
      });

      expect(
        resolveLeaveTargetUrl(makeAnchor({ href: "https://example.com/docs" }), currentUrl)
      ).toEqual({
        href: "https://example.com/docs",
        external: true,
      });

      // Safe non-leaving interactions must NOT prompt
      expect(resolveLeaveTargetUrl(makeAnchor({ href: "#section-2" }), currentUrl)).toBeNull();
      expect(
        resolveLeaveTargetUrl(
          makeAnchor({ href: "/tests/cambridge-20-test-1?mode=full#q5" }),
          currentUrl
        )
      ).toBeNull();
      expect(
        resolveLeaveTargetUrl(makeAnchor({ href: "/tests", target: "_blank" }), currentUrl)
      ).toBeNull();
      expect(
        resolveLeaveTargetUrl(makeAnchor({ href: "/file.pdf", download: true }), currentUrl)
      ).toBeNull();
      expect(
        resolveLeaveTargetUrl(
          makeAnchor({ href: "/tests/cambridge-20-test-1?mode=dictation", allowLeave: true }),
          currentUrl
        )
      ).toBeNull();
      expect(
        resolveLeaveTargetUrl(makeAnchor({ href: "mailto:support@onielts.vn" }), currentUrl)
      ).toBeNull();
    });

    it("fixes the broken beforeunload skip bug and wires ExamLeaveDialog + Vietnamese restore prompts across all 4 skills", () => {
      const testEngine = readSrc("src/components/test-engine-client.tsx");
      expect(testEngine).not.toContain("lastLocalSignature.current === draftSignature");
      expect(testEngine).toContain("useExamLeaveGuard(");
      expect(testEngine).toContain("<ExamLeaveDialog");
      expect(testEngine).toContain("Bạn có muốn khôi phục bài đang làm dở không?");

      const dictation = readSrc("src/components/exam/listening-dictation-client.tsx");
      expect(dictation).toContain("useExamLeaveGuard(");
      expect(dictation).toContain("<ExamLeaveDialog");

      const writing = readSrc("src/components/writing/WritingTestWorkspace.tsx");
      expect(writing).toContain("useExamLeaveGuard(");
      expect(writing).toContain("<ExamLeaveDialog");
      expect(writing).toContain("Bạn có muốn khôi phục bài viết đang làm dở không?");

      const speaking = readSrc("src/components/speaking/SpeakingTestWorkspace.tsx");
      expect(speaking).toContain("useExamLeaveGuard(");
      expect(speaking).toContain("<ExamLeaveDialog");
      expect(speaking).toContain("Bạn có muốn khôi phục bài Speaking đang làm dở không?");

      const guardSrc = readSrc("src/components/exam/exam-leave-guard.tsx");
      expect(guardSrc).toContain('window.addEventListener("beforeunload"');
      expect(guardSrc).toContain('document.addEventListener("click"');
      expect(guardSrc).toContain("Bạn đang làm dở bài thi");
    });
  });
});
