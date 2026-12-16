'use client';

import { rememberStudy } from "@/lib/study-resume";
import type { UsageCheckResult } from "@/lib/usage-limits";
import { recordEvaluation } from "@/components/study-upgrade";
import { readOrMigrateGuestStorageItem, scopeExamStorageKey } from "@/lib/exam-session";
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Clock, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { countWords } from '@/lib/writing-diff';
import { trackStartTest, trackSubmitTest } from '@/lib/analytics';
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
import { GuestPartLoginModal } from '@/components/exam/guest-part-login-modal';
import type {
  GradingResult,
  RevisionComparison,
  RevisionMode,
  WritingTest,
} from '@/lib/writing.types';
import { TopBar } from './TopBar';
import { PartAnnouncementBar } from './PartAnnouncementBar';
import { ResizableSplitPane } from './ResizableSplitPane';
import { QuestionPanel } from './QuestionPanel';
import { EssayEditor } from './EssayEditor';
import { BandScorePanel } from './BandScorePanel';
import { BottomNavBar } from './BottomNavBar';
import { ExamLeaveDialog, useExamLeaveGuard } from '@/components/exam/exam-leave-guard';
import {
  FocusDistractionToast,
  FocusIPadPwaTipBanner,
  exitExamFullscreen,
  requestExamFullscreen,
  useFocusLock,
} from '@/components/exam/focus-lock';
import type { RelatedExamLink } from '@/components/exam/related-tests-card';

interface PersistedWritingState {
  answers: Record<1 | 2, string>;
  elapsedSeconds: number;
  activePart: 1 | 2;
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
  relatedTests?: RelatedExamLink[];
}

export function WritingTestWorkspace({
  draftOwnerId,
  isAuthenticated = true,
  test,
  initialPart = 1,
  relatedTests,
}: WritingTestWorkspaceProps) {
  const storageKey = useMemo(() => scopeExamStorageKey(draftOwnerId, getStorageKey(test.slug)), [draftOwnerId, test.slug]);
  const limitSeconds = (test.durationMinutes || 60) * 60;

  // Core exam state
  const [activePart, setActivePart] = useState<1 | 2>(initialPart);
  const [answers, setAnswers] = useState<Record<1 | 2, string>>({
    1: '',
    2: '',
  });
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [isFocusLocked, setIsFocusLocked] = useState(false);
  const [lockHintSignal, setLockHintSignal] = useState(0);

  // Modals & submission state
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false);
  const [timeUpModalOpen, setTimeUpModalOpen] = useState(false);
  const timeUpShownRef = useRef(false);
  const [shortWarningOpen, setShortWarningOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [blockedUsage, setBlockedUsage] = useState<UsageCheckResult | null>(null);
  const [gradeUsage, setGradeUsage] = useState<UsageCheckResult | null>(null);
  const [isMockedGrade, setIsMockedGrade] = useState(false);
  const [paywallReason, setPaywallReason] = useState<'quota' | 'premium_feature'>('quota');
  const [grading, setGrading] = useState<GradingResult | null>(null);
  const [mobilePaneTab, setMobilePaneTab] = useState<'left' | 'right'>('left');
  const [guestLoginModal, setGuestLoginModal] = useState<{ open: boolean; loginHref: string; title?: string; description?: string }>({
    open: false,
    loginHref: `/auth?next=${encodeURIComponent(`/writing/${test.slug}`)}`,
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

  useEffect(() => {
    if (startTrackedRef.current) return;
    startTrackedRef.current = true;
    trackStartTest({
      testSlug: test.slug,
      skill: 'writing',
      mode: initialPart === 2 ? 'part_2' : 'full',
    });
  }, [test.slug, initialPart]);

  // Restore saved state from localStorage on mount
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
              setElapsedSeconds(restoredSec);
              if (restoredSec >= limitSeconds) {
                timeUpShownRef.current = true;
              }
            }
            if (initialPart === 1 && (parsed.activePart === 1 || parsed.activePart === 2)) {
              setActivePart(parsed.activePart);
            }
          }
        }
      } catch {
        // Ignore corrupt or blocked localStorage
      } finally {
        hydratedRef.current = true;
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [storageKey, draftOwnerId, isAuthenticated, test.slug, limitSeconds, initialPart]);

  const persistDraftNow = useCallback(() => {
    if (!hydratedRef.current || grading || typeof window === 'undefined') return;
    if (!answers[1].trim() && !answers[2].trim()) return;
    const payload: PersistedWritingState = {
      answers,
      elapsedSeconds,
      activePart,
      updatedAt: new Date().toISOString(),
    };
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(payload));
      rememberStudy(draftOwnerId, { skill: "writing", title: test.title, slug: test.slug });
    } catch {
      // Ignore quota errors
    }
  }, [answers, elapsedSeconds, activePart, grading, storageKey, draftOwnerId, test.title, test.slug]);

  // Persist answers, timer, and activePart to localStorage
  useEffect(() => {
    if (!hydratedRef.current || grading || restoreDialogOpen || typeof window === 'undefined') return;
    const payload: PersistedWritingState = {
      answers,
      elapsedSeconds,
      activePart,
      updatedAt: new Date().toISOString(),
    };
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(payload));
        if (answers[1].trim() || answers[2].trim()) {
          rememberStudy(draftOwnerId, { skill: "writing", title: test.title, slug: test.slug });
        }
      } catch {
        // Ignore quota errors
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [answers, elapsedSeconds, activePart, grading, restoreDialogOpen, storageKey, draftOwnerId, test.title, test.slug]);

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

  // Wall-clock synchronized timer + 60-minute modal trigger (no drift on background tabs)
  useEffect(() => {
    if (grading || isPaused || restoreDialogOpen) return;
    let lastTickMs = Date.now();
    const syncClock = () => {
      const now = Date.now();
      const deltaSec = Math.floor((now - lastTickMs) / 1000);
      if (deltaSec <= 0) return;
      lastTickMs += deltaSec * 1000;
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
      } else if (
        e.key === 'Escape' &&
        focusMode &&
        !isFocusLocked &&
        !timeUpModalOpen &&
        !shortWarningOpen
      ) {
        setFocusMode(false);
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [toggleFocusMode, focusMode, isFocusLocked, timeUpModalOpen, shortWarningOpen]);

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

  // Execute grading submission
  const executeSubmit = useCallback(async () => {
    setTimeUpModalOpen(false);
    setShortWarningOpen(false);
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const existingImageDesc = test.tasks[0]?.imageDescription?.trim() || null;
      persistDraftNow();
      const { grading: result, ...receipt } = await submitWritingTest(
        {
          testSlug: test.slug,
          elapsedSeconds,
          answers: [
            { partNumber: 1, essay: answers[1] },
            { partNumber: 2, essay: answers[2] },
          ],
        },
        test,
        existingImageDesc
      );

      setIsFocusLocked(false);
      setGrading(result);
      setIsMockedGrade(Boolean(receipt.mocked));
      setGradeUsage(receipt.mocked ? null : receipt.usage ?? null);
      recordEvaluation("writing", receipt.usage, receipt.mocked);
      setIsPaused(true);
      setMobilePaneTab('right');
      trackSubmitTest({
        testSlug: test.slug,
        skill: 'writing',
        mode: 'full',
        bandScore: result.overallBand,
      });
      clearConfirmedWritingDraft(receipt, storageKey);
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
          : 'Có lỗi xảy ra khi chấm bài. Bài viết của bạn vẫn được giữ nguyên, vui lòng thử bấm Submit lại.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }, [test, elapsedSeconds, answers, storageKey, persistDraftNow]);

  const handleSelectPart = (part: 1 | 2) => {
    if (!isAuthenticated && part === 2) {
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
    if (!isAuthenticated) {
      persistDraftNow();
      setGuestLoginModal({
        open: true,
        loginHref: `/auth?next=${encodeURIComponent(`/writing/${test.slug}?part=1`)}`,
        title: 'Đăng nhập miễn phí để AI Onie chấm bài',
        description:
          'Bài viết Task 1 của bạn đã được lưu tạm và sẽ tự động khôi phục ngay sau khi đăng nhập. Đăng nhập nhanh (Google/Email, miễn phí 100%) để nộp bài và nhận nhận xét chi tiết 4 tiêu chí.',
      });
      return;
    }
    // Warn if both parts are too short (e.g. under 1/3 of minWords or under 50 words)
    const part1TooShort = part1WordCount < Math.min(50, part1Task.minWords);
    const part2TooShort = part2WordCount < Math.min(80, part2Task.minWords);
    if (part1TooShort && part2TooShort) {
      setShortWarningOpen(true);
      return;
    }
    void executeSubmit();
  };

  const handleResetSession = () => {
    setRestoreDialogOpen(false);
    setGrading(null);
    setIsMockedGrade(false);
    setAnswers({ 1: '', 2: '' });
    setElapsedSeconds(0);
    setIsPaused(false);
    setActivePart(1);
    setSubmitError(null);
    setActiveRevisionByPart({ 1: null, 2: null });
    setRevisionsCache({});
    timeUpShownRef.current = false;
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignore
    }
  };

  const handleRequestRevision = async (mode: RevisionMode, targetBand?: number) => {
    const normalizedBand =
      mode === 'polished' || typeof targetBand !== 'number'
        ? undefined
        : Math.round(targetBand * 2) / 2;
    const cacheKey =
      mode === 'polished'
        ? `${activePart}:polished`
        : `${activePart}:${mode}:${normalizedBand ?? 'default'}`;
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
    ? activeRevisionMode === 'polished'
      ? `${activePart}:polished`
      : `${activePart}:${activeRevisionMode}:${activeRevisionTargetBand ?? 'default'}`
    : null;
  const activeRevisionData = activeRevisionCacheKey
    ? revisionsCache[activeRevisionCacheKey] ?? null
    : null;

  const activeTaskGrading = grading ? grading.tasks[activePart] : null;
  const unlockedSamples = activeTaskGrading ? activeTaskGrading.samples : [];

  return (
    <>
      {/* Main Full-Viewport dvh Workspace (prevents mobile browser bar clipping) */}
      <div
        className={
          focusMode
            ? 'print:hidden fixed inset-0 z-50 exam-focus-shell flex h-dvh flex-col overflow-hidden bg-slate-50 dark:bg-slate-950'
            : 'print:hidden flex h-[calc(100dvh-4rem)] lg:min-h-[600px] flex-col overflow-hidden bg-slate-50 dark:bg-slate-950'
        }
      >
        <TopBar
          title={test.title}
          source={test.source}
          module={test.module}
          elapsedSeconds={elapsedSeconds}
          durationMinutes={test.durationMinutes}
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

        <PartAnnouncementBar
          activePart={activePart}
          recommendedMinutes={currentTask.recommendedMinutes}
          minWords={currentTask.minWords}
        />

        {submitError && (
          <div
            role="alert"
            className="shrink-0 border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
          >
            {submitError}
          </div>
        )}

        <ResizableSplitPane
          leftLabel={grading ? 'Đề bài & Bài mẫu' : 'Đề bài'}
          rightLabel={grading ? 'Kết quả chấm & Sửa bài' : 'Khung viết bài'}
          mobileTab={mobilePaneTab}
          onMobileTabChange={setMobilePaneTab}
          leftPane={
            <QuestionPanel
              key={currentTask.partNumber}
              task={currentTask}
              testSlug={test.slug}
              isSubmitted={Boolean(grading)}
              unlockedSamples={unlockedSamples}
            />
          }
          rightPane={
            grading && activeTaskGrading ? (
              <BandScorePanel
                key={activePart}
                partNumber={activePart}
                taskResult={activeTaskGrading}
                overallTestBand={grading.overallBand}
                isMocked={isMockedGrade}
                usage={gradeUsage}
                submittedEssay={answers[activePart]}
                hasTask1Image={Boolean(activePart === 1 && currentTask.imageUrl)}
                activeRevisionMode={activeRevisionMode}
                activeRevisionTargetBand={activeRevisionTargetBand}
                revisionData={activeRevisionData}
                loadingRevisionMode={loadingRevisionByPart[activePart] ?? null}
                onRequestRevision={handleRequestRevision}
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
              <EssayEditor
                partNumber={activePart}
                minWords={currentTask.minWords}
                value={answers[activePart]}
                onChange={(nextValue) =>
                  setAnswers((prev) => ({ ...prev, [activePart]: nextValue }))
                }
                onPeekPrompt={() => setMobilePaneTab('left')}
              />
            )
          }
        />

        <BottomNavBar
          activePart={activePart}
          part1WordCount={part1WordCount}
          part2WordCount={part2WordCount}
          part1MinWords={part1Task.minWords}
          part2MinWords={part2Task.minWords}
          isSubmitted={Boolean(grading)}
          isSubmitting={isSubmitting}
          onSelectPart={handleSelectPart}
          onSubmitClick={handleSubmitClick}
          onResetClick={handleResetSession}
        />
      </div>

      {/* Restore Saved Writing Draft Modal */}
      {restoreDialogOpen && !grading && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="writing-restore-dialog-title"
          className="print:hidden fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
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
              <Button type="button" onClick={() => setRestoreDialogOpen(false)}>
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
          className="print:hidden fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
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
                  Đã hết {test.durationMinutes} phút làm bài. Bạn có muốn nộp ngay không?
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
              <Button type="button" onClick={() => void executeSubmit()}>
                Nộp bài ngay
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
          className="print:hidden fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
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
                    Bài làm còn khá ngắn
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    Hiện tại Part 1 có <strong>{part1WordCount} từ</strong> (tối thiểu{' '}
                    {part1Task.minWords}) và Part 2 có <strong>{part2WordCount} từ</strong>{' '}
                    (tối thiểu {part2Task.minWords}). Bạn vẫn muốn nộp bài để chấm điểm chứ?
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
                variant="outline"
                onClick={() => setShortWarningOpen(false)}
              >
                Quay lại viết tiếp
              </Button>
              <Button type="button" onClick={() => void executeSubmit()}>
                Vẫn nộp bài
              </Button>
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
            <section key={task.partNumber} className="mt-6 break-inside-avoid space-y-3">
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
