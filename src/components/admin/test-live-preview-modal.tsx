"use client";

import React, { useCallback, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale } from "next-intl";
import { AdminDialog } from "./admin-dialog";
import { Eye, RotateCcw, X } from "lucide-react";
import type { IeltsTest } from "@/lib/types";
import { DEFAULT_BAND_CONVERSIONS } from "@/lib/seed-data";
import {
  gradeObjectiveTest,
  sanitizeTestForClient,
  type GradedTestResult,
} from "@/lib/test-grader";
import { TestEngineClient } from "@/components/test-engine-client";
import { Button } from "@/components/ui/button";

interface TestLivePreviewModalProps {
  open: boolean;
  onClose: () => void;
  draftTest: IeltsTest;
  initialSectionIdx?: number;
}

/**
 * Full-screen Live Learner-Mode Preview right inside Admin Test Builder (GĐ6).
 * - Renders the real `TestEngineClient` against unsaved CMS drafts (via `sanitizeTestForClient`).
 * - Supports interactive testing of Full / Part / Group modes, drag-and-drop Word Bank,
 *   inline blanks, highlight/notes toolbar, and in-memory grading via `gradeObjectiveTest`
 *   without touching Supabase or learner localStorage drafts.
 */
export function TestLivePreviewModal({
  open,
  onClose,
  draftTest,
  initialSectionIdx = 0,
}: TestLivePreviewModalProps) {
  const [previewEpoch, setPreviewEpoch] = useState(0);
  const en = useLocale() === "en";

  const sanitizedTest = useMemo(
    () => sanitizeTestForClient(draftTest),
    [draftTest]
  );

  const totalQuestions = useMemo(
    () => draftTest.sections.reduce((sum, s) => sum + s.questions.length, 0),
    [draftTest.sections]
  );

  const handlePreviewSubmit = useCallback(
    async (answers: Record<string, string>): Promise<GradedTestResult | null> => {
      return gradeObjectiveTest(draftTest, answers, DEFAULT_BAND_CONVERSIONS);
    },
    [draftTest]
  );

  if (!open) return null;

  // Isolate the learner UI from all shell/editor selectors and inherited CMS sizing.
  const label = en ? "Live student preview" : "Xem trước trực tiếp chế độ học viên";
  return createPortal(
    <AdminDialog drawer label={label} onClose={onClose}>
      <div
        className="flex h-full min-w-0 w-full flex-col bg-background text-foreground"
        onKeyDownCapture={event => {
          if (event.key !== "Escape") return;
          const nested = event.currentTarget.querySelector('dialog[open], [role="dialog"], .exam-focus-shell');
          if (document.fullscreenElement || (nested && nested.tagName !== "DIALOG")) event.preventDefault();
        }}
      >
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface px-[max(.75rem,env(safe-area-inset-left),env(safe-area-inset-right))] pb-2 pt-[max(.5rem,env(safe-area-inset-top))] text-sm">
          <span className="inline-flex items-center gap-2 font-semibold">
            <Eye size={18} />
            {en ? "Student preview" : "Xem trước"}
          </span>
          <span className="hidden text-muted-foreground sm:inline">
            {draftTest.skill} · {draftTest.sections.length} {en ? "parts" : "phần"} · {totalQuestions} {en ? "questions" : "câu"}
          </span>
          <span className="hidden text-muted-foreground lg:inline">
            {en ? "Practice results are temporary." : "Kết quả làm thử chỉ lưu trong phiên xem trước."}
          </span>
          <Button type="button" size="sm" variant="outline" className="ml-auto min-h-11 min-w-11 px-2"
            onClick={() => setPreviewEpoch(n => n + 1)} aria-label={en ? "Restart" : "Làm lại thử"}>
            <RotateCcw size={16} />
            <span className="hidden sm:inline">{en ? "Restart" : "Làm lại"}</span>
          </Button>
          <Button type="button" size="sm" onClick={onClose} className="min-h-11 min-w-11 px-2"
            aria-label={en ? "Close preview" : "Đóng xem trước"}>
            <X size={16} /> {en ? "Close" : "Đóng"}
          </Button>
        </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {draftTest.sections.length === 0 || totalQuestions === 0 ? (
          <div className="mx-auto my-16 max-w-lg rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            <p className="font-bold text-slate-900 dark:text-white">
              Chưa có câu hỏi nào để xem trước
            </p>
            <p className="mt-1.5 text-xs">
              Hãy thêm ít nhất 1 Section/Part và 1 Nhóm câu hỏi rồi mở lại chế độ Xem trước trực tiếp.
            </p>
          </div>
        ) : (
          <TestEngineClient
            key={`admin-preview-${previewEpoch}`}
            test={sanitizedTest}
            mode="practice"
            initialPracticeMode="full"
            initialSectionIdx={initialSectionIdx}
            isAuthenticated={false}
            onPreviewSubmit={handlePreviewSubmit}
          />
        )}
      </div>
      </div>
    </AdminDialog>,
    document.body
  );
}
