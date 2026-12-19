"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { focusQuestionTarget } from "@/lib/exam-navigation";

interface PendingJump {
  questionId: string;
  sectionIndex: number;
  nonce: number;
}

export function resolveFocusedQuestionId(target: EventTarget | null, prev: string): string | null {
  if (!(target instanceof Element)) return null;
  const card = target.closest('[id^="question-card-"]');
  if (!card) return null;
  const groupIds = card.getAttribute("data-question-ids")?.split(",");
  if (groupIds && groupIds.includes(prev)) return prev;
  return card.id.slice("question-card-".length);
}

/**
 * Coordinates post-commit scroll + focus after a question navigator click,
 * ensuring section switches and mobile pane toggles finish committing first.
 */
export function useQuestionJumpFocus({
  practiceMode,
  effectiveSectionIdx,
  mobilePane,
  isReview,
}: {
  practiceMode: string;
  effectiveSectionIdx: number;
  mobilePane: string;
  isReview: boolean;
}) {
  const jumpNonceRef = useRef(0);
  const [pendingJump, setPendingJump] = useState<PendingJump | null>(null);

  const scheduleJump = useCallback((questionId: string, sectionIndex: number) => {
    jumpNonceRef.current += 1;
    setPendingJump({ questionId, sectionIndex, nonce: jumpNonceRef.current });
  }, []);

  useEffect(() => {
    if (!pendingJump) return;
    if (practiceMode === "full" && pendingJump.sectionIndex !== effectiveSectionIdx) {
      return;
    }
    let cancelled = false;
    const rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      focusQuestionTarget(pendingJump.questionId, { isReview });
      setPendingJump(null);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [pendingJump, practiceMode, effectiveSectionIdx, mobilePane, isReview]);

  return { scheduleJump };
}
