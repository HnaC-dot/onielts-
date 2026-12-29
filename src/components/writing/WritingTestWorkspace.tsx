'use client';

import { rememberStudy } from "@/lib/study-resume";
import type { UsageCheckResult } from "@/lib/usage-limits";
import { recordEvaluation } from "@/components/study-upgrade";
import { readOrMigrateGuestStorageItem, scopeExamStorageKey } from "@/lib/exam-session";
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Clock, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDialogA11y } from '@/components/ui/accessible-dialog';
import { countWords } from '@/lib/writing-diff';
import { trackStartTest, trackSubmitTest, trackViewResult } from '@/lib/analytics';
import { exportGradingResultDocx } from '@/lib/writing-export';
import {
  requestEnhancedEssay,
  requestNaturalness,
  requestPolishedWriting,
  submitWritingTest,
  clearConfirmedWritingDraft,
  WritingAiServiceError,
} from '@/lib/writing-service';
import { PaywallModal } from '@/components/paywall-modal';
import { invalidateCompletedTestsCache } from '@/components/exam/completed-test-badge';
import { GuestPartLoginModal } from '@/components/exam/guest-part-login-modal';
import type {
  GradingResult,
  RevisionComparison,
  RevisionMode,
  WritingTest,
} from '@/lib/writing.types';
import type { WritingTask2Guide } from '@/lib/writing-task2-guide';
import { TopBar } from './TopBar';
import { PartAnnouncementBar } from './PartAnnouncementBar';
import { ResizableSplitPane } from './ResizableSplitPane';
import { QuestionPanel } from './QuestionPanel';
import { EssayEditor } from './EssayEditor';
import { getRevisionCacheKey } from '@/lib/writing-band-slider';
import { BandScorePanel } from './BandScorePanel';
import { ChallengeIncomingBanner } from '@/components/exam/challenge-banner';
import {
  buildWritingAttemptSnapshot,
  type WritingAttemptSnapshot,
} from '@/lib/writing-rewrite-compare';
import { BottomNavBar } from './BottomNavBar';
import { ExamLeaveDialog, useExamLeaveGuard } from '@/components/exam/exam-leave-guard';
import {
  FocusDistractionToast,
  FocusIPadPwaTipBanner,
  exitExamFullscreen,
  requestExamFullscreen,
  useFocusLock,
} from '@/components/exam/focus-lock';
import { examRoomClassName } from '@/components/exam/exam-chrome';
import type { RelatedExamLink } from '@/components/exam/related-tests-card';

interface PersistedWritingState {
  answers: Record<1 | 2, string>;
  elapsedSeconds: number;
  activePart: 1 | 2;
  taskDurations?: { task1Seconds: number; task2Seconds: number };
  updatedAt: string;
}

function getStorageKey(slug: string): string {
  return `on-ielts:writing-session:${slug}`;
}

export interface WritingTestWorkspaceProps {
  draftOwnerId: string;
  isAuthenticated?: boolean;
  test: WritingTest;
  initialPart?: 1 | 2;
  practicePart?: 1 | 2 | null;
  relatedTests?: RelatedExamLink[];
}

const MIN_SUBMIT_WORDS = 10;

export function WritingTestWorkspace({
  draftOwnerId,
  isAuthenticated = true,
  test,
  initialPart = 1,
  practicePart = null,
  relatedTests,
}: WritingTestWorkspaceProps) {
  const isSinglePart = practicePart === 1 || practicePart === 2;
  const effectiveDurationMinutes = isSinglePart
    ? test.tasks[practicePart - 1].recommendedMinutes
    : test.durationMinutes || 60;
  const storageKey = useMemo(() => scopeExamStorageKey(draftOwnerId, getStorageKey(test.slug)), [draftOwnerId, test.slug]);
  const limitSeconds = effectiveDurationMinutes * 60;

  // Core exam state
  const [activePart, setActivePart] = useState<1 | 2>(practicePart ?? initialPart);
  const [answers, setAnswers] = useState<Record<1 | 2, string>>({
    1: '',
    2: '',
  });
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const elapsedSecondsRef = useRef(0);
  const taskDurationsRef = useRef<{ task1Seconds: number; task2Seconds: number }>({
    task1Seconds: 0,
    task2Seconds: 0,
  });
  const activePartRef = useRef<1 | 2>(activePart);
  const [isPaused, setIsPaused] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [isFocusLocked, setIsFocusLocked] = useState(false);
  const [lockHintSignal, setLockHintSignal] = useState(0);

  // Modals & submission state
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [cachedTask2Guide, setCachedTask2Guide] = useState<WritingTask2Guide | null>(null);
  const [timeUpModalOpen, setTimeUpModalOpen] = useState(false);
  const timeUpShownRef = useRef(false);
  const [shortWarningOpen, setShortWarningOpen] = useState(false);
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [blockedUsage, setBlockedUsage] = useState<UsageCheckResult | null>(null);
  const [gradeUsage, setGradeUsage] = useState<UsageCheckResult | null>(null);
  const [isMockedGrade, setIsMockedGrade] = useState(false);
  const [paywallReason, setPaywallReason] = useState<'quota' | 'premium_feature'>('quota');
  const [grading, setGrading] = useState<GradingResult | null>(null);
  const [previousAttempt, setPreviousAttempt] =
    useState<WritingAttemptSnapshot | null>(null);
  const [attemptNumber, setAttemptNumber] = useState<number>(1);
  const [mobilePaneTab, setMobilePaneTab] = useState<'left' | 'right'>('left');
  const [guestLoginModal, setGuestLoginModal] = useState<{ open: boolean; loginHref: string; title?: string; description?: string }>({
    open: false,
    loginHref: `/auth?next=${encodeURIComponent(`/writing/${test.slug}`)}`,
  });

  const resetDialogRef = useRef<HTMLDivElement | null>(null);
  const resetCancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const restoreDialogRef = useRef<HTMLDivElement | null>(null);
  const restoreContinueBtnRef = useRef<HTMLButtonElement | null>(null);
  const timeUpDialogRef = useRef<HTMLDivElement | null>(null);
  const submitConfirmDialogRef = useRef<HTMLDivElement | null>(null);
  const shortWarningDialogRef = useRef<HTMLDivElement | null>(null);

  useDialogA11y({
    open: resetConfirmOpen,
    containerRef: resetDialogRef,
    initialFocusRef: resetCancelBtnRef,
    onClose: () => setResetConfirmOpen(false),
  });
  useDialogA11y({
    open: restoreDialogOpen && !grading,
    containerRef: restoreDialogRef,
    initialFocusRef: restoreContinueBtnRef,
    onClose: () => setRestoreDialogOpen(false),
  });
  useDialogA11y({
    open: timeUpModalOpen && !grading,
    containerRef: timeUpDialogRef,
    onClose: () => setTimeUpModalOpen(false),
  });
  useDialogA11y({
    open: submitConfirmOpen && !grading,
    containerRef: submitConfirmDialogRef,
    onClose: () => setSubmitConfirmOpen(false),
  });
  useDialogA11y({
    open: shortWarningOpen && !grading,
    containerRef: shortWarningDialogRef,
    onClose: () => setShortWarningOpen(false),
  });

  // Per-part revision state (cached by part + mode + targetBand)
  const [activeRevisionByPart, setActiveRevisionByPart] = useState<
    Record<1 | 2, { mode: RevisionMode; targetBand?: number } | null>
  >({ 1: null, 2: null });
  const [revisionsCache, setRevisionsCache] = useState<
    Partial<Record<string, RevisionComparison>>
  >({});
  const [loadingRevisionByPart, setLoadingRevisionByPart] = useState<
    Partial<Record<1 | 2, RevisionMode | null>>
  >({});

  // Hydration guard so initial empty state doesn't overwrite localStorage
  const hydratedRef = useRef(false);
  const startTrackedRef = useRef(false);
  const submittingRef = useRef(false);
  const submissionIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (grading || startTrackedRef.current) return;
    startTrackedRef.current = true;
    return trackStartTest({
      testSlug: test.slug,
      skill: 'writing',
      mode: isSinglePart ? (practicePart === 1 ? 'part_1' : 'part_2') : 'full',
      attemptKey: isSinglePart ? `part_${practicePart}` : 'full',
    });
  }, [test.slug, grading, isSinglePart, practicePart]);

  useEffect(() => {
    if (!grading) return;
    return trackViewResult({
      testSlug: test.slug,
      skill: 'writing',
      bandScore: grading.overallBand,
      resultKey: grading.gradedAt,
    });
  }, [grading, test.slug]);

  const gradedSnapshotKey = `${storageKey}:last-graded`;

  // Restore saved draft (or last graded session on F5) from storage on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rafId = window.requestAnimationFrame(() => {
      try {
        const raw = isAuthenticated
          ? readOrMigrateGuestStorageItem(draftOwnerId, getStorageKey(test.slug))
          : window.localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedWritingState>;
          if (parsed && typeof parsed === 'object') {
            if (parsed.answers && typeof parsed.answers === 'object') {
              const restored1 =
                typeof parsed.answers[1] === 'string' ? parsed.answers[1] : '';
              const restored2 =
                typeof parsed.answers[2] === 'string' ? parsed.answers[2] : '';
              setAnswers({
                1: restored1,
                2: restored2,
              });
              if (restored1.trim().length > 0 || restored2.trim().length > 0) {
                setRestoreDialogOpen(true);
              }
            }
            if (
              typeof parsed.elapsedSeconds === 'number' &&
              Number.isFinite(parsed.elapsedSeconds) &&
              parsed.elapsedSeconds >= 0
            ) {
              const restoredSec = Math.floor(parsed.elapsedSeconds);
              elapsedSecondsRef.current = restoredSec;
              setElapsedSeconds(restoredSec);
              if (restoredSec >= limitSeconds) {
                timeUpShownRef.current = true;
              }
            }
            if (
              parsed.taskDurations &&
              typeof parsed.taskDurations.task1Seconds === 'number' &&
              typeof parsed.taskDurations.task2Seconds === 'number'
            ) {
              taskDurationsRef.current = {
                task1Seconds: Math.max(0, Math.floor(parsed.taskDurations.task1Seconds)),
                task2Seconds: Math.max(0, Math.floor(parsed.taskDurations.task2Seconds)),
              };
            }
            if (!practicePart && initialPart === 1 && (parsed.activePart === 1 || parsed.activePart === 2)) {
              setActivePart(parsed.activePart);
            }
          }
        }

        // MASTER-034: Restore last graded result from sessionStorage INDEPENDENTLY of localStorage
        // so that when `persisted: false` keeps localStorage draft intact, F5 still restores
        // the graded result, warning banner, and .docx export button instead of wiping them.
        const gradedRaw = window.sessionStorage.getItem(gradedSnapshotKey);
        if (gradedRaw) {
          const snap = JSON.parse(gradedRaw) as {
            grading?: GradingResult;
            answers?: Record<1 | 2, string>;
            elapsedSeconds?: number;
            isMockedGrade?: boolean;
            activePart?: 1 | 2;
            unpersisted?: boolean;
            warning?: string | null;
          };
          if (snap?.grading && snap.answers && (!raw || snap.unpersisted)) {
            setAnswers({
              1: typeof snap.answers[1] === 'string' ? snap.answers[1] : '',
              2: typeof snap.answers[2] === 'string' ? snap.answers[2] : '',
            });
            setGrading(snap.grading);
            setIsMockedGrade(Boolean(snap.isMockedGrade));
            setRestoreDialogOpen(false);
            if (snap.unpersisted && snap.warning) {
              setSubmitError(snap.warning);
            }
            if (typeof snap.elapsedSeconds === 'number' && snap.elapsedSeconds >= 0) {
              setElapsedSeconds(Math.floor(snap.elapsedSeconds));
            }
            setIsPaused(true);
            setMobilePaneTab('right');
          }
        }
      } catch {
        // Ignore corrupt or blocked localStorage
      } finally {
        hydratedRef.current = true;
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [storageKey, gradedSnapshotKey, draftOwnerId, isAuthenticated, test.slug, limitSeconds, initialPart, practicePart]);

  useEffect(() => {
    elapsedSecondsRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  const persistDraftNow = useCallback(() => {
    if (!hydratedRef.current || grading || typeof window === 'undefined') return;
    if (!answers[1].trim() && !answers[2].trim()) return;
    const payload: PersistedWritingState = {
      answers,
      elapsedSeconds: elapsedSecondsRef.current,
      activePart,
      taskDurations: { ...taskDurationsRef.current },
      updatedAt: new Date().toISOString(),
    };
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(payload));
      rememberStudy(draftOwnerId, { skill: "writing", title: test.title, slug: test.slug });
    } catch {
      // Ignore quota errors
    }
  }, [answers, activePart, grading, storageKey, draftOwnerId, test.title, test.slug]);

  // Persist answers & activePart ONLY when user content/tab changes (MASTER-044:
  // 0 localStorage.setItem writes while idle for 15s; latest elapsedSeconds flushed on pagehide).
  useEffect(() => {
    if (!hydratedRef.current || grading || restoreDialogOpen || typeof window === 'undefined') return;
    if (!answers[1].trim() && !answers[2].trim()) return;
    const payload: PersistedWritingState = {
      answers,
      elapsedSeconds: elapsedSecondsRef.current,
      activePart,
      taskDurations: { ...taskDurationsRef.current },
      updatedAt: new Date().toISOString(),
    };
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(payload));
        rememberStudy(draftOwnerId, { skill: "writing", title: test.title, slug: test.slug });
      } catch {
        // Ignore quota errors
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [answers, activePart, grading, restoreDialogOpen, storageKey, draftOwnerId, test.title, test.slug]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePageHide = () => persistDraftNow();
    window.addEventListener('pagehide', handlePageHide);
    return () => window.removeEventListener('pagehide', handlePageHide);
  }, [persistDraftNow]);

  const hasWrittenDraft = answers[1].trim().length > 0 || answers[2].trim().length > 0;
  const focusLock = useFocusLock({
    isLocked: isFocusLocked,
    focusMode,
    onBeforeUnloadFlush: persistDraftNow,
  });
  const leaveGuard = useExamLeaveGuard({
    enabled: isFocusLocked || (!grading && !restoreDialogOpen && (hasWrittenDraft || isSubmitting)),
    onBeforeLeave: persistDraftNow,
  });

  useEffect(() => {
    activePartRef.current = activePart;
  }, [activePart]);

  // Wall-clock synchronized timer + 60-minute modal trigger (no drift on background tabs)
  useEffect(() => {
    if (grading || isPaused || restoreDialogOpen) return;
    let lastTickMs = Date.now();
    const syncClock = () => {
      const now = Date.now();
      const deltaSec = Math.floor((now - lastTickMs) / 1000);
      if (deltaSec <= 0) return;
      lastTickMs += deltaSec * 1000;
      if (activePartRef.current === 1) {
        taskDurationsRef.current.task1Seconds += deltaSec;
      } else {
        taskDurationsRef.current.task2Seconds += deltaSec;
      }
      setElapsedSeconds((prev) => {
        const next = prev + deltaSec;
        if (next >= limitSeconds && !timeUpShownRef.current) {
          timeUpShownRef.current = true;
          setTimeUpModalOpen(true);
        }
        return next;
      });
    };
    const id = window.setInterval(syncClock, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncClock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [grading, isPaused, restoreDialogOpen, limitSeconds]);

  // Focus Mode: Ctrl/Cmd + Shift + F shortcut + body scroll lock (decoupled from Fullscreen API for iPad Safari)
  const toggleFocusMode = useCallback(() => {
    if (isFocusLocked) {
      setLockHintSignal((n) => n + 1);
      return;
    }
    const next = !focusMode;
    setFocusMode(next);
    if (typeof document !== 'undefined') {
      if (next) {
        requestExamFullscreen();
      } else {
        exitExamFullscreen();
      }
    }
  }, [focusMode, isFocusLocked]);

  const handleActivateFocusLock = useCallback(() => {
    setIsFocusLocked(true);
    if (!focusMode) {
      setFocusMode(true);
    }
    requestExamFullscreen();
  }, [focusMode]);

  const handleReleaseFocusLock = useCallback(() => {
    setIsFocusLocked(false);
  }, []);

  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === 'f'
      ) {
        e.preventDefault();
        toggleFocusMode();
      } else if (e.key === 'Escape') {
        if (submitConfirmOpen) {
          e.preventDefault();
          setSubmitConfirmOpen(false);
          return;
        }
        if (shortWarningOpen) {
          e.preventDefault();
          setShortWarningOpen(false);
          return;
        }
        if (resetConfirmOpen) {
          e.preventDefault();
          setResetConfirmOpen(false);
          return;
        }
        if (
          focusMode &&
          !isFocusLocked &&
          !timeUpModalOpen &&
          !paywallOpen &&
          !document.querySelector('[aria-modal="true"]')
        ) {
          setFocusMode(false);
          if (document.fullscreenElement) {
            document.exitFullscreen?.().catch(() => {});
          }
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [toggleFocusMode, focusMode, isFocusLocked, timeUpModalOpen, shortWarningOpen, submitConfirmOpen, resetConfirmOpen, paywallOpen]);

  useEffect(() => {
    if (!focusMode) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [focusMode]);

  const currentTask = test.tasks[activePart - 1];
  const part1Task = test.tasks[0];
  const part2Task = test.tasks[1];
  const part1WordCount = useMemo(() => countWords(answers[1]), [answers]);
  const part2WordCount = useMemo(() => countWords(answers[2]), [answers]);
  const singlePartWordCount = practicePart === 2 ? part2WordCount : part1WordCount;
  const hasMinWordsToSubmit = isSinglePart
    ? (practicePart === 1 ? part1WordCount : part2WordCount) >= MIN_SUBMIT_WORDS
    : part1WordCount >= MIN_SUBMIT_WORDS || part2WordCount >= MIN_SUBMIT_WORDS;

  const openGuestWritingSubmitModal = useCallback(() => {
    persistDraftNow();
    setTimeUpModalOpen(false);
    setShortWarningOpen(false);
    setSubmitConfirmOpen(false);
    setGuestLoginModal({
      open: true,
      loginHref: `/auth?next=${encodeURIComponent(`/writing/${test.slug}?part=1`)}`,
      title: 'Đăng nhập miễn phí để AI Onie chấm bài',
      description:
        'Bài viết Task 1 của bạn đã được lưu tạm và sẽ tự động khôi phục ngay sau khi đăng nhập. Đăng nhập nhanh (Google/Email, miễn phí 100%) để nộp bài và nhận nhận xét chi tiết 4 tiêu chí.',
    });
  }, [persistDraftNow, test.slug]);

  // Execute grading submission
  const executeSubmit = useCallback(async () => {
    if (submittingRef.current) return;
    if (!hasMinWordsToSubmit) {
      setTimeUpModalOpen(false);
      setShortWarningOpen(true);
      return;
    }
    if (!isAuthenticated) {
      openGuestWritingSubmitModal();
      return;
    }
    submittingRef.current = true;
    if (!submissionIdRef.current) {
      submissionIdRef.current =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `wsub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    setTimeUpModalOpen(false);
    setShortWarningOpen(false);
    setSubmitConfirmOpen(false);
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const existingImageDesc = test.tasks[0]?.imageDescription?.trim() || null;
      persistDraftNow();
      const submittedAnswers: Array<{ partNumber: 1 | 2; essay: string }> = isSinglePart
        ? [{ partNumber: practicePart, essay: answers[practicePart] }]
        : [
            { partNumber: 1, essay: answers[1] },
            { partNumber: 2, essay: answers[2] },
          ];
      const { grading: result, ...receipt } = await submitWritingTest(
        {
          testSlug: test.slug,
          submissionId: submissionIdRef.current,
          elapsedSeconds,
          taskDurations: { ...taskDurationsRef.current },
          ...(isSinglePart ? { practicePart } : {}),
          answers: submittedAnswers,
        },
        test,
        existingImageDesc
      );

      setIsFocusLocked(false);
      setGrading(result);
      invalidateCompletedTestsCache();
      setIsMockedGrade(Boolean(receipt.mocked));
      setGradeUsage(receipt.mocked ? null : receipt.usage ?? null);
      recordEvaluation("writing", receipt.usage, receipt.mocked);
      setIsPaused(true);
      setMobilePaneTab('right');
      try {
        window.sessionStorage.setItem(
          gradedSnapshotKey,
          JSON.stringify({
            grading: result,
            answers,
            elapsedSeconds,
            isMockedGrade: Boolean(receipt.mocked),
            activePart,
            unpersisted: !receipt.persisted,
            warning: receipt.warning ?? null,
          })
        );
      } catch {
        // ignore quota errors
      }
      trackSubmitTest({
        testSlug: test.slug,
        skill: 'writing',
        mode: isSinglePart ? (practicePart === 1 ? 'part_1' : 'part_2') : 'full',
        bandScore: result.overallBand,
      });
      clearConfirmedWritingDraft(receipt, storageKey, isSinglePart ? practicePart : null);
      if (!receipt.persisted) setSubmitError(receipt.warning ?? null);
    } catch (err) {
      if (err instanceof WritingAiServiceError && err.limitReached) {
        setBlockedUsage(err.usage ?? null);
        setPaywallReason('quota');
        setPaywallOpen(true);
        return;
      }
      setSubmitError(
        err instanceof Error && err.message
          ? err.message
          : 'Có lỗi xảy ra khi chấm bài. Bài viết của bạn vẫn được giữ nguyên, vui lòng thử bấm Nộp bài lại.'
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [test, elapsedSeconds, answers, activePart, storageKey, gradedSnapshotKey, persistDraftNow, hasMinWordsToSubmit, isSinglePart, practicePart, isAuthenticated, openGuestWritingSubmitModal]);

  const handleSelectPart = (part: 1 | 2) => {
    if (!isAuthenticated && part === 2) {
      persistDraftNow();
      setGuestLoginModal({
        open: true,
        loginHref: `/auth?next=${encodeURIComponent(`/writing/${test.slug}?part=2`)}`,
        title: 'Đăng nhập miễn phí để mở khóa Writing Task 2',
        description:
          'Bạn đang viết thử miễn phí Task 1. Đăng nhập nhanh bằng Google hoặc Email (mất 10 giây, miễn phí 100%) để mở khóa Task 2 và nhờ trợ lý AI Onie chấm điểm 4 tiêu chí.',
      });
      return;
    }
    setActivePart(part);
  };

  const handleSubmitClick = () => {
    if (!hasMinWordsToSubmit) {
      setShortWarningOpen(true);
      return;
    }
    if (!isAuthenticated) {
      openGuestWritingSubmitModal();
      return;
    }
    if (isSinglePart) {
      const targetWords = practicePart === 1 ? part1WordCount : part2WordCount;
      const minWarn = Math.min(practicePart === 1 ? 50 : 80, currentTask.minWords);
      if (targetWords < minWarn) {
        setShortWarningOpen(true);
        return;
      }
      setSubmitConfirmOpen(true);
      return;
    }
    // Warn if either task is empty or too short (prevents accidentally burning a credit on an unfinished task)
    const part1TooShort = part1WordCount < Math.min(50, part1Task.minWords);
    const part2TooShort = part2WordCount < Math.min(80, part2Task.minWords);
    if (part1WordCount === 0 || part2WordCount === 0 || part1TooShort || part2TooShort) {
      setShortWarningOpen(true);
      return;
    }
    setSubmitConfirmOpen(true);
  };

  const handleEditAndResubmit = () => {
    if (grading) {
      setPreviousAttempt(buildWritingAttemptSnapshot(grading, answers, attemptNumber));
      setAttemptNumber((n) => n + 1);
    }
    setGrading(null);
    setIsMockedGrade(false);
    setElapsedSeconds(0);
    taskDurationsRef.current = { task1Seconds: 0, task2Seconds: 0 };
    timeUpShownRef.current = false;
    setIsPaused(false);
    setSubmitError(null);
    setActiveRevisionByPart({ 1: null, 2: null });
    setRevisionsCache({});
    setMobilePaneTab('right');
    try {
      window.sessionStorage.removeItem(gradedSnapshotKey);
    } catch {
      // Ignore
    }
  };

  const handleResetSession = () => {
    setRestoreDialogOpen(false);
    setResetConfirmOpen(false);
    setGrading(null);
    setPreviousAttempt(null);
    setAttemptNumber(1);
    setIsMockedGrade(false);
    setAnswers({ 1: '', 2: '' });
    submissionIdRef.current = null;
    setElapsedSeconds(0);
    taskDurationsRef.current = { task1Seconds: 0, task2Seconds: 0 };
    setIsPaused(false);
    setActivePart(practicePart ?? initialPart);
    setSubmitError(null);
    setActiveRevisionByPart({ 1: null, 2: null });
    setRevisionsCache({});
    timeUpShownRef.current = false;
    try {
      window.localStorage.removeItem(storageKey);
      window.sessionStorage.removeItem(gradedSnapshotKey);
    } catch {
      // Ignore
    }
  };

  const handleRequestRevision = async (mode: RevisionMode, targetBand?: number) => {
    const normalizedBand =
      mode === 'polished' || typeof targetBand !== 'number'
        ? undefined
        : Math.round(targetBand * 2) / 2;
    const cacheKey = getRevisionCacheKey(activePart, mode, normalizedBand);
    const currentActive = activeRevisionByPart[activePart];
    if (
      currentActive?.mode === mode &&
      currentActive?.targetBand === normalizedBand &&
      revisionsCache[cacheKey]
    ) {
      setActiveRevisionByPart((prev) => ({ ...prev, [activePart]: null }));
      return;
    }

    if (revisionsCache[cacheKey]) {
      setActiveRevisionByPart((prev) => ({
        ...prev,
        [activePart]: { mode, targetBand: normalizedBand },
      }));
      return;
    }

    const requestPart = activePart;
    setSubmitError(null);
    setLoadingRevisionByPart((prev) => ({ ...prev, [requestPart]: mode }));
    setActiveRevisionByPart((prev) => ({
      ...prev,
      [requestPart]: { mode, targetBand: normalizedBand },
    }));
    try {
      const essay = answers[requestPart];
      const comparison =
        mode === 'polished'
          ? await requestPolishedWriting(requestPart, essay)
          : mode === 'naturalness'
          ? await requestNaturalness(requestPart, essay, normalizedBand)
          : await requestEnhancedEssay(requestPart, essay, normalizedBand);

      setRevisionsCache((prev) => ({ ...prev, [cacheKey]: comparison }));
    } catch (err) {
      setActiveRevisionByPart((prev) => ({ ...prev, [requestPart]: null }));
      if (err instanceof WritingAiServiceError && err.limitReached) {
        setPaywallReason('premium_feature');
        setPaywallOpen(true);
        return;
      }
      setSubmitError(
        err instanceof Error && err.message
          ? err.message
          : 'Không thể tạo bản sửa bài với Onie lúc này. Vui lòng thử lại sau.'
      );
    } finally {
      setLoadingRevisionByPart((prev) => ({ ...prev, [requestPart]: null }));
    }
  };

  const handleExportPdf = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const handleExportDocx = () => {
    if (!grading) return;
    exportGradingResultDocx(test, answers, grading);
  };

  const activeRevision = activeRevisionByPart[activePart];
  const activeRevisionMode = activeRevision?.mode ?? null;
  const activeRevisionTargetBand = activeRevision?.targetBand ?? null;
  const activeRevisionCacheKey = activeRevisionMode
    ? getRevisionCacheKey(activePart, activeRevisionMode, activeRevisionTargetBand ?? undefined)
    : null;
  const activeRevisionData = activeRevisionCacheKey
    ? revisionsCache[activeRevisionCacheKey] ?? null
    : null;

  const activeTaskGrading = grading ? grading.tasks[activePart] : null;
  const unlockedSamples = activeTaskGrading ? activeTaskGrading.samples : [];

  return (
    <>
      {/* Main Full-Viewport dvh Workspace (standalone exam chrome hides SiteHeader) */}
      <div
        data-exam-room="true"
        data-exam-standalone="true"
        className={`${examRoomClassName('writing')} ${
          focusMode
            ? 'print:hidden fixed inset-0 z-50 exam-focus-shell flex h-dvh flex-col overflow-hidden bg-slate-50 dark:bg-slate-950'
            : 'print:hidden flex h-dvh min-h-[480px] flex-col overflow-hidden bg-slate-50 dark:bg-slate-950'
        }`}
      >
        <TopBar
          title={test.title}
          source={test.source}
          module={test.module}
          elapsedSeconds={elapsedSeconds}
          durationMinutes={effectiveDurationMinutes}
          isPaused={isPaused}
          isSubmitted={Boolean(grading)}
          overallBand={grading ? grading.overallBand : null}
          focusMode={focusMode}
          isFocusLocked={isFocusLocked}
          lockHintSignal={lockHintSignal}
          showReenterFullscreen={focusLock.showReenterFullscreen}
          needsFullscreenTopLeftInset={focusLock.needsFullscreenTopLeftInset}
          backHref="/writing"
          onTogglePause={() => setIsPaused((p) => !p)}
          onToggleFocusMode={toggleFocusMode}
          onLockFocus={handleActivateFocusLock}
          onUnlockFocus={handleReleaseFocusLock}
          onReenterFullscreen={focusLock.reenterFullscreen}
          onExportPdf={handleExportPdf}
        />

        {focusLock.showIPadPwaTip && (
          <div className="shrink-0 px-3 pt-2 sm:px-5">
            <FocusIPadPwaTipBanner
              visible={focusLock.showIPadPwaTip}
              onDismiss={focusLock.dismissIPadPwaTip}
              onReenterFullscreen={focusLock.reenterFullscreen}
            />
          </div>
        )}

        <FocusDistractionToast
          message={focusLock.distractionToast}
          onDismiss={focusLock.dismissDistractionToast}
        />

        <div className="shrink-0 px-3 pt-1.5 sm:px-5 empty:hidden">
          <ChallengeIncomingBanner
            isEn={false}
            myResult={
              grading
                ? {
                    bandScore: grading.overallBand,
                    durationSeconds: elapsedSeconds,
                  }
                : null
            }
          />
        </div>

        {!grading && (
          <PartAnnouncementBar
            activePart={activePart}
            recommendedMinutes={currentTask.recommendedMinutes}
            minWords={currentTask.minWords}
          />
        )}

        {submitError && (
          <div
            role="alert"
            className="shrink-0 flex items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
          >
            <span>{submitError}</span>
            <button
              type="button"
              onClick={() => setSubmitError(null)}
              aria-label="Đóng thông báo lỗi"
              className="shrink-0 rounded-md p-1 text-red-600 hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-900/50 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <ResizableSplitPane
          leftLabel={grading ? 'Đề bài & Bài mẫu' : 'Đề bài'}
          rightLabel={grading ? 'Kết quả chấm & Sửa bài' : 'Khung viết bài'}
          mobileTab={mobilePaneTab}
          onMobileTabChange={setMobilePaneTab}
          resetScrollKey={`${activePart}:${Boolean(grading)}`}
          leftPane={
            <QuestionPanel
              key={currentTask.partNumber}
              task={currentTask}
              testSlug={test.slug}
              isSubmitted={Boolean(grading)}
              unlockedSamples={unlockedSamples}
              cachedTask2Guide={cachedTask2Guide}
              onTask2GuideLoaded={setCachedTask2Guide}
              onPaywallTriggered={() => {
                setPaywallReason('quota');
                setPaywallOpen(true);
              }}
            />
          }
          rightPane={
            grading && activeTaskGrading ? (
              <BandScorePanel
                key={activePart}
                partNumber={activePart}
                practicePart={practicePart}
                testSlug={test.slug}
                testTitle={test.title}
                promptText={currentTask.promptParagraphs.join('\n')}
                taskResult={activeTaskGrading}
                overallTestBand={grading.overallBand}
                taskDurations={grading.taskDurations}
                previousAttempt={previousAttempt}
                onStartRewrite={handleEditAndResubmit}
                isMocked={isMockedGrade}
                usage={gradeUsage}
                submittedEssay={answers[activePart]}
                hasTask1Image={Boolean(activePart === 1 && currentTask.imageUrl)}
                activeRevisionMode={activeRevisionMode}
                activeRevisionTargetBand={activeRevisionTargetBand}
                revisionData={activeRevisionData}
                revisionsCache={revisionsCache}
                loadingRevisionMode={loadingRevisionByPart[activePart] ?? null}
                onRequestRevision={handleRequestRevision}
                onSelectCachedRevision={(mode, targetBand) =>
                  setActiveRevisionByPart((prev) => ({
                    ...prev,
                    [activePart]: { mode, targetBand },
                  }))
                }
                onCloseRevision={() =>
                  setActiveRevisionByPart((prev) => ({
                    ...prev,
                    [activePart]: null,
                  }))
                }
                onExportDocx={handleExportDocx}
                relatedTests={relatedTests}
              />
            ) : (
              <div className="flex h-full min-h-0 flex-col">
                {previousAttempt && (
                  <div className="shrink-0 border-b border-emerald-200 bg-emerald-50/90 px-4 py-2 text-xs text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-200">
                    <strong>Đang viết lại Lần {attemptNumber}</strong> (Lần {previousAttempt.attemptNumber}: Task {activePart} đạt{' '}
                    <strong>Band {previousAttempt.tasks[activePart].overallBand.toFixed(1)}</strong>) — Hãy chỉnh sửa bài dựa trên góp ý của Onie rồi bấm <strong>Nộp bài</strong> để xem bảng tăng điểm!
                  </div>
                )}
                <div className="min-h-0 flex-1">
                  <EssayEditor
                    partNumber={activePart}
                    minWords={currentTask.minWords}
                    value={answers[activePart]}
                    onChange={(nextValue) => {
                      submissionIdRef.current = null;
                      setAnswers((prev) => ({ ...prev, [activePart]: nextValue }));
                    }}
                    onPeekPrompt={() => setMobilePaneTab('left')}
                  />
                </div>
              </div>
            )
          }
        />

        <BottomNavBar
          activePart={activePart}
          practicePart={isAuthenticated ? practicePart : null}
          fullTestHref={isAuthenticated && isSinglePart ? `/writing/${test.slug}` : undefined}
          part1WordCount={part1WordCount}
          part2WordCount={part2WordCount}
          part1MinWords={part1Task.minWords}
          part2MinWords={part2Task.minWords}
          part1Band={grading ? grading.tasks[1].overallBand : null}
          part2Band={grading ? grading.tasks[2].overallBand : null}
          isSubmitted={Boolean(grading)}
          isSubmitting={isSubmitting}
          onSelectPart={handleSelectPart}
          onSubmitClick={handleSubmitClick}
          onEditResubmitClick={handleEditAndResubmit}
          onResetClick={() => setResetConfirmOpen(true)}
        />
      </div>

      {/* Confirm Reset Writing Session Modal */}
      {resetConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="writing-reset-confirm-title"
          className="print:hidden fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setResetConfirmOpen(false)}
        >
          <div
            ref={resetDialogRef}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="writing-reset-confirm-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              Làm lại đề Writing từ đầu?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Thao tác này sẽ xóa nội dung bài viết hiện tại của cả 2 Task và kết quả chấm trên màn hình (bài đã nộp trước đó vẫn lưu trong mục Tiến độ). Nếu chỉ muốn sửa bài để nâng điểm, hãy dùng <strong>Sửa bài &amp; Nộp lại</strong>.
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <Button
                ref={resetCancelBtnRef}
                type="button"
                variant="outline"
                onClick={() => setResetConfirmOpen(false)}
              >
                Hủy
              </Button>
              <Button type="button" variant="destructive" onClick={handleResetSession}>
                Xóa &amp; Làm lại từ đầu
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Saved Writing Draft Modal */}
      {restoreDialogOpen && !grading && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="writing-restore-dialog-title"
          onClick={() => setRestoreDialogOpen(false)}
          className="print:hidden fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div
            ref={restoreDialogRef}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h2
              id="writing-restore-dialog-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              Bạn có muốn khôi phục bài viết đang làm dở không?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Hệ thống tìm thấy bản nháp bài viết gần nhất chưa nộp trên trình duyệt này (Part 1:{' '}
              <strong>{part1WordCount} từ</strong>, Part 2: <strong>{part2WordCount} từ</strong>).
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={handleResetSession}>
                Làm lại từ đầu
              </Button>
              <Button
                ref={restoreContinueBtnRef}
                type="button"
                onClick={() => setRestoreDialogOpen(false)}
              >
                Tiếp tục viết
              </Button>
            </div>
          </div>
        </div>
      )}

      <ExamLeaveDialog
        open={leaveGuard.isOpen}
        onStay={leaveGuard.cancelLeave}
        onConfirmLeave={leaveGuard.confirmLeave}
      />

      {/* 60-Minute Time-Up Modal */}
      {timeUpModalOpen && !grading && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="time-up-modal-title"
          onClick={() => setTimeUpModalOpen(false)}
          className="print:hidden fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div
            ref={timeUpDialogRef}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                <Clock className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <h2
                  id="time-up-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-white"
                >
                  Hết thời gian làm bài
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Đã hết {effectiveDurationMinutes} phút làm bài.{' '}
                  {hasMinWordsToSubmit
                    ? 'Bạn có muốn nộp ngay không?'
                    : 'Bạn cần viết tối thiểu 10 từ để hệ thống chấm bài.'}
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setTimeUpModalOpen(false)}
              >
                Chưa, viết tiếp
              </Button>
              {hasMinWordsToSubmit && (
                <Button type="button" disabled={isSubmitting} onClick={() => void executeSubmit()}>
                  Nộp bài ngay
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Writing Submit Modal (prevents accidental tap burning AI grading credit) */}
      {submitConfirmOpen && !grading && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="writing-submit-confirm-title"
          className="print:hidden fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setSubmitConfirmOpen(false)}
        >
          <div
            ref={submitConfirmDialogRef}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="writing-submit-confirm-title"
                  className="text-base font-bold text-slate-900 dark:text-white"
                >
                  Xác nhận nộp bài Writing?
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Trợ lý AI Onie sẽ chấm điểm chi tiết theo 4 tiêu chí IELTS (dùng 1 lượt chấm).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubmitConfirmOpen(false)}
                aria-label="Đóng hộp thoại xác nhận"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
              {(!isSinglePart || practicePart === 1) && (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Task 1</span>
                  <span
                    className={`font-bold tabular-nums ${
                      part1WordCount >= part1Task.minWords
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {part1WordCount} / {part1Task.minWords} từ
                    {part1WordCount < part1Task.minWords ? ' (còn thiếu)' : ' ✓'}
                  </span>
                </div>
              )}
              {(!isSinglePart || practicePart === 2) && (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Task 2</span>
                  <span
                    className={`font-bold tabular-nums ${
                      part2WordCount >= part2Task.minWords
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {part2WordCount} / {part2Task.minWords} từ
                    {part2WordCount < part2Task.minWords ? ' (còn thiếu)' : ' ✓'}
                  </span>
                </div>
              )}
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Bài viết được gửi tới hệ thống AI của Onie để chấm điểm và gợi ý sửa lỗi. Xem{' '}
              <a
                href="/legal/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-emerald-700 dark:hover:text-emerald-400"
              >
                Chính sách bảo mật
              </a>
              .
            </p>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSubmitConfirmOpen(false)}
              >
                Quay lại kiểm tra
              </Button>
              <Button
                type="button"
                disabled={isSubmitting}
                onClick={() => void executeSubmit()}
              >
                Nộp bài &amp; Chấm điểm
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Short-Essay Warning Confirmation Modal */}
      {shortWarningOpen && !grading && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="short-warning-title"
          onClick={() => setShortWarningOpen(false)}
          className="print:hidden fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div
            ref={shortWarningDialogRef}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h2
                    id="short-warning-title"
                    className="text-base font-bold text-slate-900 dark:text-white"
                  >
                    {!hasMinWordsToSubmit
                      ? isSinglePart
                        ? singlePartWordCount === 0
                          ? `Task ${practicePart} đang bỏ trống`
                          : `Task ${practicePart} chưa đủ tối thiểu ${MIN_SUBMIT_WORDS} từ`
                        : part1WordCount === 0 && part2WordCount === 0
                        ? 'Cả 2 Task đều đang bỏ trống'
                        : `Bài viết chưa đủ tối thiểu ${MIN_SUBMIT_WORDS} từ`
                      : isSinglePart
                      ? `Bài làm Task ${practicePart} còn khá ngắn`
                      : part1WordCount === 0 || part2WordCount === 0
                      ? 'Một trong 2 Task đang bỏ trống'
                      : 'Bài làm còn khá ngắn'}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {!hasMinWordsToSubmit ? (
                      isSinglePart ? (
                        <>
                          Hiện tại Task {practicePart} có{' '}
                          <strong>{singlePartWordCount} từ</strong> (tối thiểu{' '}
                          {currentTask.minWords}). Vui lòng viết ít nhất{' '}
                          <strong>{MIN_SUBMIT_WORDS} từ</strong> trước khi nộp để tránh lãng phí lượt chấm Onie.
                        </>
                      ) : (
                        <>
                          Hiện tại Task 1 có <strong>{part1WordCount} từ</strong> và Task 2 có{' '}
                          <strong>{part2WordCount} từ</strong>. Vui lòng viết ít nhất{' '}
                          <strong>{MIN_SUBMIT_WORDS} từ</strong> cho Task 1 hoặc Task 2 trước khi nộp bài.
                        </>
                      )
                    ) : isSinglePart ? (
                      <>
                        Hiện tại Task {practicePart} có{' '}
                        <strong>{singlePartWordCount} từ</strong> (khuyến nghị tối thiểu{' '}
                        {currentTask.minWords} từ). Bạn vẫn muốn nộp ngay để Onie chấm điểm chứ?
                      </>
                    ) : (
                      <>
                        Hiện tại Task 1 có <strong>{part1WordCount} từ</strong> (tối thiểu{' '}
                        {part1Task.minWords}) và Task 2 có <strong>{part2WordCount} từ</strong>{' '}
                        (tối thiểu {part2Task.minWords}). Bạn vẫn muốn nộp ngay để Onie chấm điểm chứ?
                      </>
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShortWarningOpen(false)}
                aria-label="Đóng cảnh báo"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <Button
                type="button"
                variant={hasMinWordsToSubmit ? 'outline' : 'default'}
                onClick={() => setShortWarningOpen(false)}
              >
                {hasMinWordsToSubmit ? 'Quay lại viết tiếp' : 'Quay lại viết bài'}
              </Button>
              {hasMinWordsToSubmit && (
                <Button type="button" disabled={isSubmitting} onClick={() => void executeSubmit()}>
                  Vẫn nộp bài
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* LoadingOverlay while grading */}
      {isSubmitting && (
        <div
          role="status"
          aria-live="assertive"
          className="print:hidden fixed inset-0 z-[90] flex flex-col items-center justify-center bg-slate-950/65 p-6 text-center backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-8 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400">
              <Loader2 className="h-7 w-7 animate-spin" />
            </div>
            <p className="mt-4 text-base font-bold text-slate-900 dark:text-white">
              Hệ thống đang chấm bài của bạn...
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Đang phân tích 4 tiêu chí IELTS (TA/TR, CC, LR, GRA) và mở khóa bài mẫu tham khảo.
            </p>
          </div>
        </div>
      )}

      {/* Dedicated Clean Print / Export PDF View */}
      <div className="hidden print:block bg-white p-8 text-slate-900">
        <div className="border-b-2 border-emerald-600 pb-4">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Ôn IELTS · {test.source} · {test.module.toUpperCase()}
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{test.title}</p>
          {grading && (
            <p className="mt-1 text-sm font-bold text-emerald-700">
              {isMockedGrade
                ? `Điểm mô phỏng theo độ dài: ${grading.overallBand.toFixed(1)}`
                : `Overall Writing Band: ${grading.overallBand.toFixed(1)} (Onie AI · 4 tiêu chí)`}
            </p>
          )}
        </div>

        {test.tasks.map((task) => {
          const essayText = answers[task.partNumber].trim();
          const taskRes = grading?.tasks[task.partNumber];
          return (
            <section key={task.partNumber} className="mt-6 space-y-3">
              <h2 className="text-lg font-bold text-slate-900">
                Part {task.partNumber} ({task.recommendedMinutes} phút · tối thiểu {task.minWords} từ)
                {taskRes ? ` — Band ${taskRes.overallBand.toFixed(1)}` : ''}
              </h2>
              <div className="rounded-xl border border-slate-200 p-4 text-sm leading-relaxed space-y-2">
                {task.promptParagraphs.map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
              </div>
              {task.partNumber === 1 && task.imageUrl && (
                <div className="rounded-xl border border-slate-200 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={task.imageUrl}
                    alt={task.imageAlt || 'Task 1 chart'}
                    className="mx-auto max-h-72 object-contain"
                  />
                </div>
              )}
              <div>
                <h3 className="text-sm font-bold text-slate-800">
                  Bài làm của bạn ({countWords(essayText)} từ):
                </h3>
                <p className="mt-1 whitespace-pre-wrap rounded-xl border border-slate-200 p-4 text-sm leading-7">
                  {essayText || '(Chưa nhập bài làm)'}
                </p>
              </div>
              {taskRes && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-xs space-y-1.5">
                  <p className="font-bold text-emerald-900">
                    Nhận xét 4 tiêu chí — Band {taskRes.overallBand.toFixed(1)}
                  </p>
                  <p>
                    <strong>{task.partNumber === 1 ? 'Task Achievement' : 'Task Response'} ({taskRes.criteria.taskResponse.score.toFixed(1)}):</strong>{' '}
                    {taskRes.criteria.taskResponse.comment}
                  </p>
                  <p>
                    <strong>Coherence &amp; Cohesion ({taskRes.criteria.coherenceCohesion.score.toFixed(1)}):</strong>{' '}
                    {taskRes.criteria.coherenceCohesion.comment}
                  </p>
                  <p>
                    <strong>Lexical Resource ({taskRes.criteria.lexicalResource.score.toFixed(1)}):</strong>{' '}
                    {taskRes.criteria.lexicalResource.comment}
                  </p>
                  <p>
                    <strong>Grammatical Range &amp; Accuracy ({taskRes.criteria.grammaticalRangeAccuracy.score.toFixed(1)}):</strong>{' '}
                    {taskRes.criteria.grammaticalRangeAccuracy.comment}
                  </p>
                </div>
              )}
            </section>
          );
        })}
      </div>
      <PaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)}
        skill="writing" usage={blockedUsage} reason={paywallReason} />
      <GuestPartLoginModal
        open={guestLoginModal.open}
        onClose={() => setGuestLoginModal((prev) => ({ ...prev, open: false }))}
        loginHref={guestLoginModal.loginHref}
        title={guestLoginModal.title}
        description={guestLoginModal.description}
        continueLabel="Viết tiếp Task 1"
      />
    </>
  );
}
