'use client';

import Link from "next/link";
import { clearRememberedStudy, rememberStudy } from "@/lib/study-resume";
import { invalidateCompletedTestsCache } from "@/components/exam/completed-test-badge";
import type { UsageCheckResult } from "@/lib/usage-limits";
import { StudyUpgrade, recordEvaluation } from "@/components/study-upgrade";
import { readOrMigrateGuestStorageItem, scopeExamStorageKey } from "@/lib/exam-session";
import {
  clearPendingSpeakingAudioForTest,
  deletePendingSpeakingAudio,
  purgeExpiredSpeakingAudio,
  readPendingSpeakingAudio,
  saveGuestSpeakingAudio,
  savePendingSpeakingAudio,
  type PendingGuestSpeakingAudio,
} from "@/lib/speaking-guest-audio";
import React, { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Loader2,
  RotateCcw,
  Sparkles,
  Square,
  Trophy,
  Volume2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { exportSpeakingResultDocx } from '@/lib/speaking-export';
import { trackStartTest, trackSubmitTest, trackViewResult } from '@/lib/analytics';
import { getSpeakingPilotAudioUrl, SPEAKING_PILOT_SLUG, speakingPilotFeedbackSchema, type SpeakingPilotFeedback } from '@/lib/speaking-pilot';
import {
  formatSpeakingPromptForTts,
  requestEnhancedSpeech,
  requestNaturalSpeech,
  SpeakingAiServiceError,
  speakTextWithVoice,
  stopBrowserSpeech,
  submitSpeakingAnswer,
  saveSpeakingDraft,
  type SpeakingDraftResult,
  type PersistedSpeakingState,
} from '@/lib/speaking-service';
import { PaywallModal } from '@/components/paywall-modal';
import { GuestPartLoginModal } from '@/components/exam/guest-part-login-modal';
import type {
  SpeakingPartGroup,
  SpeakingPartNumber,
  SpeakingQuestion,
  SpeakingSampleAnswer,
  SpeakingTest,
  SpeechRevisionComparison,
  SpeechRevisionMode,
} from '@/lib/speaking.types';
import { SpeakingTopBar } from './SpeakingTopBar';
import { Part2NotesDrawer } from './Part2NotesDrawer';
import {
  AudioRecorderUploader,
  type AudioRecorderUploaderHandle,
  type PendingSpeakingAudio,
} from './AudioRecorderUploader';
import { useDialogA11y } from '@/components/ui/accessible-dialog';
import { PronunciationFeedbackCard } from './PronunciationFeedbackCard';
import { SpeakingBandScoreCard } from './SpeakingBandScoreCard';
import { getSpeechRevisionCacheKey } from '@/lib/writing-band-slider';
import { SpeechDiffCompare } from './SpeechDiffCompare';
import { SpeakingBottomPalette } from './SpeakingBottomPalette';
import {
  SpeakingExaminerBanner,
  SpeakingExaminerReportModal,
} from './SpeakingExaminerPanel';
import { buildSpeakingExaminerReport } from '@/lib/speaking-examiner';
import { ExamLeaveDialog, useExamLeaveGuard } from '@/components/exam/exam-leave-guard';
import {
  FocusDistractionToast,
  FocusIPadPwaTipBanner,
  exitExamFullscreen,
  requestExamFullscreen,
  useFocusLock,
} from '@/components/exam/focus-lock';
import { RelatedTestsCard, type RelatedExamLink } from '@/components/exam/related-tests-card';

function getStorageKey(slug: string): string {
  return `on-ielts:speaking-session:${slug}`;
}

function SamplesPanel({
  questionNumber,
  samples,
}: {
  questionNumber: number;
  samples: SpeakingSampleAnswer[];
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [playingVoice, setPlayingVoice] = useState<'female' | null>(null);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);

  const stopSampleAudio = useCallback(() => {
    stopBrowserSpeech();
    if (sampleAudioRef.current) {
      sampleAudioRef.current.pause();
      sampleAudioRef.current = null;
    }
  }, []);

  useEffect(() => stopSampleAudio, [stopSampleAudio]);

  const activeSample = samples[selectedIdx] ?? samples[0] ?? null;
  if (!activeSample) return null;

  const handlePlaySample = () => {
    if (playingVoice === 'female') {
      stopSampleAudio();
      setPlayingVoice(null);
      return;
    }
    stopSampleAudio();
    const audioUrl =
      activeSample.femaleAudioUrl?.trim() || activeSample.maleAudioUrl?.trim() || null;
    if (audioUrl) {
      const audio = new Audio(audioUrl);
      sampleAudioRef.current = audio;
      setPlayingVoice('female');
      let fellBack = false;
      const finish = () => {
        if (sampleAudioRef.current !== audio) return;
        sampleAudioRef.current = null;
        setPlayingVoice(null);
      };
      const fallbackToTts = () => {
        if (fellBack || sampleAudioRef.current !== audio) return;
        fellBack = true;
        sampleAudioRef.current = null;
        speakTextWithVoice(activeSample.text, 'female', () => {
          setPlayingVoice(null);
        });
      };
      audio.onended = finish;
      audio.onerror = fallbackToTts;
      void audio.play().catch(fallbackToTts);
      return;
    }
    setPlayingVoice('female');
    speakTextWithVoice(activeSample.text, 'female', () => {
      setPlayingVoice(null);
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookOpenCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Bài mẫu tham khảo — Câu {questionNumber}
          </h2>
        </div>
        <Badge variant="default">{activeSample.wordCount} từ</Badge>
      </div>

      {samples.length > 1 && (
        <div role="tablist" aria-label="Chọn bài mẫu theo band" className="flex flex-wrap gap-1.5">
          {samples.map((sample, idx) => {
            const isSelected = idx === selectedIdx;
            return (
              <button
                key={sample.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  stopSampleAudio();
                  setPlayingVoice(null);
                  setSelectedIdx(idx);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  isSelected
                    ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                {sample.title || `Band ${sample.band.toFixed(1)}`}
              </button>
            );
          })}
        </div>
      )}

      <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/30 p-4 sm:p-5 space-y-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/60 pb-3 dark:border-emerald-900/50">
          <div>
            <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
              {activeSample.title || `Band ${activeSample.band.toFixed(1)} Sample`}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Band {activeSample.band.toFixed(1)} · {activeSample.wordCount} words
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={playingVoice === 'female' ? 'default' : 'outline'}
              onClick={handlePlaySample}
            >
              {playingVoice === 'female' ? (
                <Square className="h-3 w-3 fill-current" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
              {playingVoice === 'female' ? 'Dừng' : 'Nghe giọng nữ'}
            </Button>
          </div>
        </div>

        <p className="text-sm leading-7 text-slate-800 dark:text-slate-200">
          {activeSample.text}
        </p>

        {activeSample.keyVocabulary && activeSample.keyVocabulary.length > 0 && (
          <div className="border-t border-emerald-200/60 pt-3 dark:border-emerald-900/50">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
              Từ vựng &amp; Cụm từ ăn điểm
            </p>
            <div className="flex flex-wrap gap-1.5">
              {activeSample.keyVocabulary.map((vocab) => (
                <span
                  key={vocab}
                  className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                >
                  {vocab}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export interface SpeakingTestWorkspaceProps {
  draftOwnerId: string;
  isAuthenticated?: boolean;
  test: SpeakingTest;
  initialPracticePart?: SpeakingPartNumber | null;
  pilotFeedbackEnabled?: boolean;
  relatedTests?: RelatedExamLink[];
}

export function SpeakingTestWorkspace({
  draftOwnerId,
  isAuthenticated = true,
  test,
  initialPracticePart = null,
  pilotFeedbackEnabled = false,
  relatedTests,
}: SpeakingTestWorkspaceProps) {
  const isPilot = test.slug === SPEAKING_PILOT_SLUG;
  const usePilotGroq = isPilot && pilotFeedbackEnabled;
  const storageKey = useMemo(() => scopeExamStorageKey(draftOwnerId, getStorageKey(test.slug)), [draftOwnerId, test.slug]);

  const [practicePart, setPracticePart] = useState<SpeakingPartNumber | null>(
    initialPracticePart
  );
  const [guestLoginModal, setGuestLoginModal] = useState<{ open: boolean; loginHref: string; title?: string; description?: string }>({
    open: false,
    loginHref: `/auth?next=${encodeURIComponent(`/speaking/${test.slug}`)}`,
  });

  const visibleParts = useMemo(
    () =>
      practicePart
        ? test.parts.filter((p) => p.partNumber === practicePart)
        : test.parts,
    [practicePart, test.parts]
  );

  const allQuestions = useMemo(
    () => test.parts.flatMap((p) => p.questions),
    [test.parts]
  );

  const visibleQuestions = useMemo(
    () => visibleParts.flatMap((p) => p.questions),
    [visibleParts]
  );

  const initialQuestionNumber =
    (initialPracticePart
      ? test.parts.find((p) => p.partNumber === initialPracticePart)?.questions[0]
          ?.questionNumber
      : undefined) ??
    allQuestions[0]?.questionNumber ??
    1;

  // Core state
  const [activeQuestionNumber, setActiveQuestionNumber] =
    useState<number>(initialQuestionNumber);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [isFocusLocked, setIsFocusLocked] = useState(false);
  const [lockHintSignal, setLockHintSignal] = useState(0);
  const submittingRef = useRef(false);
  const submissionIdByQRef = useRef<Record<number, string>>({});
  const elapsedSecondsRef = useRef(0);
  const [part2Notes, setPart2Notes] = useState('');

  // Grading & revision state
  const [gradedByQuestion, setGradedByQuestion] = useState<
    Record<number, SpeakingDraftResult>
  >({});
  const [mockedByQuestion, setMockedByQuestion] = useState<Record<number, boolean>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [blockedUsage, setBlockedUsage] = useState<UsageCheckResult | null>(null);
  const [gradeUsage, setGradeUsage] = useState<UsageCheckResult | null>(null);
  const [paywallReason, setPaywallReason] = useState<'quota' | 'premium_feature'>('quota');
  const [listeningQuestion, setListeningQuestion] = useState(false);
  const [examinerMode, setExaminerMode] = useState(false);
  const [examinerReportOpen, setExaminerReportOpen] = useState(false);
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false);
  const [recorderActivity, setRecorderActivity] = useState({
    isRecording: false,
    hasPendingAudio: false,
  });
  const [pilotFeedback, setPilotFeedback] = useState<Record<number, SpeakingPilotFeedback>>({});
  const questionAudio = useRef<HTMLAudioElement | null>(null);
  const stopQuestionAudio = useCallback(() => {
    stopBrowserSpeech();
    questionAudio.current?.pause();
    questionAudio.current = null;
  }, []);
  useEffect(() => stopQuestionAudio, [stopQuestionAudio]);

  const [activeRevisionByQ, setActiveRevisionByQ] = useState<
    Record<number, { mode: SpeechRevisionMode; targetBand?: number } | null>
  >({});
  const [revisionsCache, setRevisionsCache] = useState<
    Partial<Record<string, SpeechRevisionComparison>>
  >({});
  const [loadingRevisionByQ, setLoadingRevisionByQ] = useState<
    Partial<Record<number, SpeechRevisionMode | null>>
  >({});
  const [scoreSummaryCollapsed, setScoreSummaryCollapsed] = useState(false);
  const [restoredAudioByQ, setRestoredAudioByQ] = useState<
    Record<number, PendingGuestSpeakingAudio | null>
  >({});
  const [sessionAudioByQ, setSessionAudioByQ] = useState<
    Record<number, { blob: Blob; durationSeconds: number }>
  >({});
  const [pendingAudioByQ, setPendingAudioByQ] = useState<
    Record<number, PendingSpeakingAudio>
  >({});
  const [recordingGuard, setRecordingGuard] = useState<{
    open: boolean;
    action: () => void;
  } | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const recorderRef = useRef<AudioRecorderUploaderHandle | null>(null);
  const restoreDialogRef = useRef<HTMLDivElement | null>(null);
  const restoreContinueBtnRef = useRef<HTMLButtonElement | null>(null);
  const recordingGuardDialogRef = useRef<HTMLDivElement | null>(null);
  const recordingGuardStayBtnRef = useRef<HTMLButtonElement | null>(null);
  const resetConfirmDialogRef = useRef<HTMLDivElement | null>(null);
  const resetConfirmCancelBtnRef = useRef<HTMLButtonElement | null>(null);

  const hydratedKeyRef = useRef<string | null>(null);
  const hydratedRef = useRef(false);

  // Restore saved progress from localStorage (hydration-safe, runs once per test/owner, NOT on mode-tab switches)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (hydratedKeyRef.current === storageKey) return;
    hydratedKeyRef.current = storageKey;
    const allowedQuestions = initialPracticePart
      ? test.parts
          .filter((p) => p.partNumber === initialPracticePart)
          .flatMap((p) => p.questions)
      : allQuestions;
    const rafId = window.requestAnimationFrame(() => {
      try {
        const raw = isAuthenticated
          ? readOrMigrateGuestStorageItem(draftOwnerId, getStorageKey(test.slug))
          : window.localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedSpeakingState>;
          if (parsed && typeof parsed === 'object') {
            if (
              typeof parsed.activeQuestionNumber === 'number' &&
              allowedQuestions.some((q) => q.questionNumber === parsed.activeQuestionNumber)
            ) {
              setActiveQuestionNumber(parsed.activeQuestionNumber);
            }
            if (
              typeof parsed.elapsedSeconds === 'number' &&
              Number.isFinite(parsed.elapsedSeconds) &&
              parsed.elapsedSeconds >= 0
            ) {
              setElapsedSeconds(Math.floor(parsed.elapsedSeconds));
            }
            const restoredNotes =
              typeof parsed.part2Notes === 'string' ? parsed.part2Notes : '';
            if (typeof parsed.part2Notes === 'string') {
              setPart2Notes(restoredNotes);
            }
            const restoredGraded =
              parsed.gradedByQuestion && typeof parsed.gradedByQuestion === 'object'
                ? parsed.gradedByQuestion
                : null;
            if (restoredGraded) {
              setGradedByQuestion(restoredGraded);
            }
            if (
              restoredNotes.trim().length > 0 ||
              (restoredGraded && Object.keys(restoredGraded).length > 0)
            ) {
              setRestoreDialogOpen(true);
            }
          }
        }
      } catch {
        // Ignore storage errors
      } finally {
        hydratedRef.current = true;
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [storageKey, draftOwnerId, isAuthenticated, test.slug, test.parts, initialPracticePart, allQuestions]);

  // Purge expired (>24h) pending Speaking recordings on mount (MASTER-099)
  useEffect(() => {
    void purgeExpiredSpeakingAudio();
  }, []);

  // Restore pending Speaking audio for current owner & question from IndexedDB WITHOUT deleting it
  // (survives page reloads for both authenticated and guest learners — MASTER-014 & MASTER-021)
  useEffect(() => {
    let active = true;
    const owner = isAuthenticated ? draftOwnerId : "guest";
    void readPendingSpeakingAudio(owner, test.slug, activeQuestionNumber, {
      migrateGuest: isAuthenticated,
    }).then((pending) => {
      if (active && pending) {
        setRestoredAudioByQ((prev) => ({ ...prev, [activeQuestionNumber]: pending }));
      }
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated, draftOwnerId, test.slug, activeQuestionNumber]);

  const gradedQuestionNumbers = useMemo(() => {
    const nums = new Set<number>(Object.keys(gradedByQuestion).map(Number));
    if (usePilotGroq) {
      for (const key of Object.keys(pilotFeedback)) {
        nums.add(Number(key));
      }
    }
    return nums;
  }, [gradedByQuestion, pilotFeedback, usePilotGroq]);

  const visibleGradedCount = useMemo(
    () =>
      visibleQuestions.filter((q) => gradedQuestionNumbers.has(q.questionNumber))
        .length,
    [visibleQuestions, gradedQuestionNumbers]
  );

  const allVisibleGraded =
    visibleQuestions.length > 0 && visibleGradedCount >= visibleQuestions.length;

  useEffect(() => {
    elapsedSecondsRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  // MASTER-044: Read elapsedSeconds via ref so idle timer ticks cause 0 localStorage.setItem writes
  // while actual note edits, grades, question switches, and pagehide flush exact elapsed time.
  const saveProgress = useCallback(() => {
    const allTestGraded =
      allQuestions.length > 0 &&
      allQuestions.every((q) => Boolean(gradedByQuestion[q.questionNumber]));
    const isCompleted = allVisibleGraded || allTestGraded;
    const saved = saveSpeakingDraft(storageKey, {
      activeQuestionNumber,
      elapsedSeconds: elapsedSecondsRef.current,
      part2Notes,
      gradedByQuestion,
      completed: isCompleted,
    });
    if (isCompleted) {
      clearRememberedStudy(draftOwnerId, test.slug);
      void clearPendingSpeakingAudioForTest(isAuthenticated ? draftOwnerId : "guest", test.slug);
    } else if (saved && (part2Notes.trim() || Object.keys(gradedByQuestion).length)) {
      rememberStudy(draftOwnerId, { skill: "speaking", title: test.title, slug: test.slug });
    }
  }, [
    activeQuestionNumber,
    part2Notes,
    gradedByQuestion,
    storageKey,
    draftOwnerId,
    isAuthenticated,
    test.title,
    test.slug,
    allQuestions,
    allVisibleGraded,
  ]);

  const persistSpeakingDraftNow = useCallback(() => {
    if (!hydratedRef.current || typeof window === 'undefined') return;
    if (!part2Notes.trim() && Object.keys(gradedByQuestion).length === 0) return;
    saveProgress();
  }, [saveProgress, part2Notes, gradedByQuestion]);

  const flushGrade = useEffectEvent(persistSpeakingDraftNow);
  // Flush a new grade immediately, even if the user reloads before the timer below.
  useEffect(() => {
    if (Object.keys(gradedByQuestion).length > 0) flushGrade();
  }, [gradedByQuestion]);

  // Persist progress to localStorage only when learner has actual notes/grades (MASTER-044: 0 idle writes)
  useEffect(() => {
    if (!hydratedRef.current || restoreDialogOpen || typeof window === 'undefined') return;
    if (!part2Notes.trim() && Object.keys(gradedByQuestion).length === 0) return;
    const timer = window.setTimeout(() => {
      saveProgress();
    }, 300);
    return () => window.clearTimeout(timer);
  }, [saveProgress, restoreDialogOpen, part2Notes, gradedByQuestion]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePageHide = () => persistSpeakingDraftNow();
    window.addEventListener('pagehide', handlePageHide);
    return () => window.removeEventListener('pagehide', handlePageHide);
  }, [persistSpeakingDraftNow]);

  // Wall-clock synchronized elapsed timer tick
  const startTrackedRef = useRef(false);
  useEffect(() => {
    if (startTrackedRef.current) return;
    startTrackedRef.current = true;
    return trackStartTest({
      testSlug: test.slug,
      skill: 'speaking',
      mode: practicePart ? `part_${practicePart}` : 'full',
      attemptKey: practicePart ? `part_${practicePart}` : 'full',
    });
  }, [test.slug, practicePart]);

  useEffect(() => {
    if (isPaused || restoreDialogOpen || allVisibleGraded) return;
    let lastTickMs = Date.now();
    const syncClock = () => {
      const now = Date.now();
      const deltaSec = Math.floor((now - lastTickMs) / 1000);
      if (deltaSec <= 0) return;
      lastTickMs += deltaSec * 1000;
      setElapsedSeconds((prev) => prev + deltaSec);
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
  }, [isPaused, restoreDialogOpen, allVisibleGraded]);

  // Stop speech synthesis on unmount
  useEffect(() => {
    return () => {
      stopBrowserSpeech();
    };
  }, []);

  const focusLock = useFocusLock({
    isLocked: isFocusLocked,
    focusMode,
    onBeforeUnloadFlush: persistSpeakingDraftNow,
  });

  // Focus Mode toggle + Ctrl/Cmd + Shift + F shortcut (decoupled from Fullscreen API for iPad Safari)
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
    const handleKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFocusMode();
      } else if (e.key === 'Escape') {
        if (restoreDialogOpen) {
          setRestoreDialogOpen(false);
          return;
        }
        if (document.querySelector('[aria-modal="true"]')) {
          return;
        }
        if (focusMode && !isFocusLocked) {
          setFocusMode(false);
          if (document.fullscreenElement) {
            document.exitFullscreen?.().catch(() => {});
          }
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [focusMode, isFocusLocked, restoreDialogOpen, toggleFocusMode]);

  useEffect(() => {
    if (!focusMode) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [focusMode]);

  const activeIdx = Math.max(
    0,
    visibleQuestions.findIndex((q) => q.questionNumber === activeQuestionNumber)
  );
  const currentQuestion: SpeakingQuestion =
    visibleQuestions[activeIdx] ?? visibleQuestions[0] ?? allQuestions[0];
  const currentPart: SpeakingPartGroup =
    test.parts.find((p) => p.partNumber === currentQuestion.partNumber) ??
    test.parts[0];

  const currentResult = usePilotGroq ? null : gradedByQuestion[currentQuestion.questionNumber] ?? null;
  const currentPilotFeedback = pilotFeedback[currentQuestion.questionNumber];

  const pendingQuestionNumbers = useMemo(
    () => new Set<number>(Object.keys(pendingAudioByQ).map(Number)),
    [pendingAudioByQ]
  );

  const hasAnyPendingAudio = pendingQuestionNumbers.size > 0;

  useDialogA11y({
    open: restoreDialogOpen,
    containerRef: restoreDialogRef,
    initialFocusRef: restoreContinueBtnRef,
    onClose: () => setRestoreDialogOpen(false),
  });

  useDialogA11y({
    open: Boolean(recordingGuard?.open),
    containerRef: recordingGuardDialogRef,
    initialFocusRef: recordingGuardStayBtnRef,
    onClose: () => setRecordingGuard(null),
  });

  useDialogA11y({
    open: resetConfirmOpen,
    containerRef: resetConfirmDialogRef,
    initialFocusRef: resetConfirmCancelBtnRef,
    onClose: () => setResetConfirmOpen(false),
  });

  const executeResetSpeakingSession = useCallback(() => {
    recorderRef.current?.stopAndDiscard();
    stopQuestionAudio();
    setListeningQuestion(false);
    setRestoreDialogOpen(false);
    setResetConfirmOpen(false);
    setRecordingGuard(null);
    setPart2Notes('');
    setGradedByQuestion({});
    setPilotFeedback({});
    setSessionAudioByQ({});
    setPendingAudioByQ({});
    submissionIdByQRef.current = {};
    setRestoredAudioByQ({});
    setActiveRevisionByQ({});
    setRevisionsCache({});
    setElapsedSeconds(0);
    setIsPaused(false);
    setSubmitError(null);
    setScoreSummaryCollapsed(false);
    setActiveQuestionNumber(initialQuestionNumber);
    clearRememberedStudy(draftOwnerId, test.slug);
    void clearPendingSpeakingAudioForTest(isAuthenticated ? draftOwnerId : "guest", test.slug);
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
  }, [initialQuestionNumber, stopQuestionAudio, storageKey, draftOwnerId, isAuthenticated, test.slug]);

  const handleResetSpeakingSession = useCallback(() => {
    if (restoreDialogOpen) {
      executeResetSpeakingSession();
      return;
    }
    if (
      recorderActivity.isRecording ||
      hasAnyPendingAudio ||
      visibleGradedCount > 0 ||
      part2Notes.trim().length > 0
    ) {
      setResetConfirmOpen(true);
      return;
    }
    executeResetSpeakingSession();
  }, [
    restoreDialogOpen,
    executeResetSpeakingSession,
    recorderActivity.isRecording,
    hasAnyPendingAudio,
    visibleGradedCount,
    part2Notes,
  ]);

  const shouldGuardLeave =
    isFocusLocked ||
    (!restoreDialogOpen &&
      (recorderActivity.isRecording ||
        recorderActivity.hasPendingAudio ||
        hasAnyPendingAudio ||
        isSubmitting ||
        (!allVisibleGraded &&
          (part2Notes.trim().length > 0 || visibleGradedCount > 0))));

  useEffect(() => {
    if (isFocusLocked && allVisibleGraded) {
      const id = window.requestAnimationFrame(() => setIsFocusLocked(false));
      return () => window.cancelAnimationFrame(id);
    }
  }, [isFocusLocked, allVisibleGraded]);

  const leaveGuard = useExamLeaveGuard({
    enabled: shouldGuardLeave,
    onBeforeLeave: () => {
      recorderRef.current?.stopAndDiscard();
      persistSpeakingDraftNow();
      stopQuestionAudio();
    },
  });

  // Single shared Speaking session band calculator (MASTER-027):
  // TopBar, completion banner, and Examiner Report all read from the same examinerReport
  // so there is 0.0 Band discrepancy across the workspace.
  const examinerReport = useMemo(
    () => buildSpeakingExaminerReport(visibleParts, gradedByQuestion),
    [visibleParts, gradedByQuestion]
  );

  const partBandSummaries = useMemo(
    () => (usePilotGroq ? [] : examinerReport.partBreakdown),
    [examinerReport.partBreakdown, usePilotGroq]
  );

  const averageBand = useMemo(
    () => (usePilotGroq ? null : examinerReport.overallBand),
    [examinerReport.overallBand, usePilotGroq]
  );

  useEffect(() => {
    if (averageBand === null) return;
    return trackViewResult({
      testSlug: test.slug,
      skill: 'speaking',
      bandScore: averageBand,
      resultKey: `${visibleGradedCount}`,
    });
  }, [averageBand, test.slug, visibleGradedCount]);

  const performNavigateToQuestion = useCallback(
    (qNum: number) => {
      stopQuestionAudio();
      setListeningQuestion(false);
      setSubmitError(null);
      setScoreSummaryCollapsed(false);
      setActiveQuestionNumber(qNum);
    },
    [stopQuestionAudio]
  );

  const runWithRecordingGuard = useCallback(
    (action: () => void) => {
      if (recorderActivity.isRecording) {
        setRecordingGuard({ open: true, action });
        return;
      }
      action();
    },
    [recorderActivity.isRecording]
  );

  const navigateToQuestion = (qNum: number) => {
    if (qNum === currentQuestion.questionNumber) return;
    runWithRecordingGuard(() => performNavigateToQuestion(qNum));
  };

  const syncUrlForMode = (nextPart: SpeakingPartNumber | null) => {
    if (typeof window === 'undefined') return;
    const nextUrl = nextPart
      ? `/speaking/${test.slug}?mode=part&part=${nextPart}`
      : `/speaking/${test.slug}`;
    window.history.replaceState(null, '', nextUrl);
  };

  const handleSelectMode = (nextPart: SpeakingPartNumber | null) => {
    if (!isAuthenticated && nextPart !== 1) {
      setGuestLoginModal({
        open: true,
        loginHref: `/auth?next=${encodeURIComponent(nextPart ? `/speaking/${test.slug}?mode=part&part=${nextPart}` : `/speaking/${test.slug}`)}`,
        title: 'Đăng nhập miễn phí để mở khóa Part 2, Part 3 & Full Test',
        description:
          'Bạn đang luyện thử miễn phí Part 1. Đăng nhập nhanh bằng Google hoặc Email (mất 10 giây, miễn phí 100%) để mở khóa Cue Card Part 2, Part 3 và chấm điểm Speaking với trợ lý AI Onie.',
      });
      return;
    }
    runWithRecordingGuard(() => {
      setPracticePart(nextPart);
      if (nextPart !== null) setExaminerMode(false);
      syncUrlForMode(nextPart);
      const targetPart = nextPart
        ? test.parts.find((p) => p.partNumber === nextPart)
        : test.parts[0];
      const firstQ = targetPart?.questions[0];
      if (firstQ) {
        performNavigateToQuestion(firstQ.questionNumber);
      }
    });
  };

  const handleSelectPart = (partNumber: SpeakingPartNumber) => {
    if (!isAuthenticated && partNumber > 1) {
      setGuestLoginModal({
        open: true,
        loginHref: `/auth?next=${encodeURIComponent(`/speaking/${test.slug}?mode=part&part=${partNumber}`)}`,
        title: `Đăng nhập miễn phí để mở khóa Speaking Part ${partNumber}`,
        description:
          'Bạn đang luyện thử miễn phí Part 1. Đăng nhập nhanh bằng Google hoặc Email (mất 10 giây, miễn phí 100%) để mở khóa Part 2, Part 3 và nhận chấm điểm từ trợ lý AI Onie.',
      });
      return;
    }
    runWithRecordingGuard(() => {
      if (practicePart !== null) {
        setPracticePart(partNumber);
        syncUrlForMode(partNumber);
      }
      const targetPart = test.parts.find((p) => p.partNumber === partNumber);
      const firstQ = targetPart?.questions[0];
      if (firstQ) {
        performNavigateToQuestion(firstQ.questionNumber);
      }
    });
  };

  const handleStartExaminerMode = () => {
    if (!isAuthenticated) {
      setGuestLoginModal({
        open: true,
        loginHref: `/auth?next=${encodeURIComponent(`/speaking/${test.slug}`)}`,
        title: 'Đăng nhập miễn phí để thi thử Giám khảo Onie (3 Parts)',
        description:
          'Đăng nhập nhanh bằng Google hoặc Email (miễn phí 100%) để mở khóa phòng thi thử Speaking liền mạch 3 Parts với đồng hồ Cue Card Part 2 và báo cáo tổng hợp 4 tiêu chí.',
      });
      return;
    }
    runWithRecordingGuard(() => {
      setPracticePart(null);
      setExaminerMode(true);
      syncUrlForMode(null);
      const firstUngraded = allQuestions.find((q) => !gradedByQuestion[q.questionNumber]);
      const targetQ = firstUngraded ?? allQuestions[0];
      if (targetQ) {
        performNavigateToQuestion(targetQ.questionNumber);
        const prompt = formatSpeakingPromptForTts(targetQ.promptParagraphs);
        window.setTimeout(() => {
          setListeningQuestion(true);
          speakTextWithVoice(prompt, 'female', () => setListeningQuestion(false));
        }, 150);
      }
    });
  };

  const handleExaminerNextQuestion = () => {
    const nextQ = visibleQuestions[activeIdx + 1];
    if (!nextQ) return;
    navigateToQuestion(nextQ.questionNumber);
    if (!gradedByQuestion[nextQ.questionNumber]) {
      const prompt = formatSpeakingPromptForTts(nextQ.promptParagraphs);
      window.setTimeout(() => {
        setListeningQuestion(true);
        speakTextWithVoice(prompt, 'female', () => setListeningQuestion(false));
      }, 150);
    }
  };

  const handleListenQuestion = () => {
    if (listeningQuestion) {
      stopQuestionAudio();
      setListeningQuestion(false);
      return;
    }

    stopQuestionAudio();
    const fullPrompt = formatSpeakingPromptForTts(currentQuestion.promptParagraphs);
    const audioUrl =
      getSpeakingPilotAudioUrl(
        test.slug,
        currentQuestion.questionNumber,
        currentQuestion.promptParagraphs
      ) ?? currentQuestion.questionAudioUrl?.trim() ?? null;
    if (audioUrl) {
      const audio = new Audio(audioUrl);
      questionAudio.current = audio;
      setListeningQuestion(true);
      let fellBack = false;
      const finish = () => {
        if (questionAudio.current !== audio) return;
        questionAudio.current = null;
        setListeningQuestion(false);
      };
      const fallbackToTts = () => {
        if (fellBack || questionAudio.current !== audio) return;
        fellBack = true;
        questionAudio.current = null;
        speakTextWithVoice(fullPrompt, 'female', () => {
          setListeningQuestion(false);
        });
      };
      audio.onended = finish;
      audio.onerror = fallbackToTts;
      void audio.play().catch(fallbackToTts);
      return;
    }

    setListeningQuestion(true);
    speakTextWithVoice(fullPrompt, 'female', () => {
      setListeningQuestion(false);
    });
  };

  const handleSubmitAudio = async (audioBlob: Blob | File, durationSeconds: number) => {
    if (submittingRef.current) return;
    if (!isAuthenticated) {
      saveSpeakingDraft(storageKey, {
        activeQuestionNumber: currentQuestion.questionNumber,
        elapsedSeconds,
        part2Notes,
        gradedByQuestion,
      });
      await saveGuestSpeakingAudio(
        test.slug,
        currentQuestion.questionNumber,
        audioBlob,
        durationSeconds
      );
      setGuestLoginModal({
        open: true,
        loginHref: `/auth?next=${encodeURIComponent(`/speaking/${test.slug}?mode=part&part=1`)}`,
        title: 'Đăng nhập miễn phí để AI Onie chấm Speaking & phát âm',
        description:
          'Bản ghi âm vừa thu của bạn đã được giữ tạm và sẽ tự động khôi phục ngay sau khi đăng nhập. Đăng nhập nhanh (Google/Email, miễn phí 100%) để gửi chấm và xem điểm Band.',
      });
      return;
    }
    submittingRef.current = true;
    const submitQNum = currentQuestion.questionNumber;
    if (!submissionIdByQRef.current[submitQNum]) {
      submissionIdByQRef.current[submitQNum] =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `ssub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    setIsSubmitting(true);
    setSubmitError(null);
    stopQuestionAudio();
    setListeningQuestion(false);

    try {
      if (usePilotGroq) {
        if (audioBlob.size > 3_500_000) {
          setSubmitError("Bản ghi tối đa 3,5 MB. Bạn có thể tải một bản MP3 hoặc M4A nhỏ hơn.");
          return;
        }
        const form = new FormData();
        form.set("audio", audioBlob);
        form.set("questionNumber", String(currentQuestion.questionNumber));
        const response = await fetch("/api/speaking/pilot-feedback", { method: "POST", body: form });
        const data = await response.json();
        if (response.status === 402 || data.limitReached) {
          setBlockedUsage(data.usage ?? null);
          setPaywallReason('quota');
          setPaywallOpen(true);
          return;
        }
        if (!response.ok) {
          setSubmitError(typeof data.error === "string" ? data.error : "Chưa nhận được phản hồi. Bạn có thể thử lại.");
          return;
        }
        const feedback = speakingPilotFeedbackSchema.parse(data);
        const metadata = response.headers.get("X-Onie-Usage");
        let usage: UsageCheckResult | null = null;
        try { if (metadata) usage = JSON.parse(metadata); } catch { /* Keep the feedback. */ }
        setGradeUsage(usage);
        recordEvaluation("speaking", usage);
        setPilotFeedback((previous) => ({ ...previous, [currentQuestion.questionNumber]: feedback }));
        setSessionAudioByQ((prev) => ({
          ...prev,
          [currentQuestion.questionNumber]: { blob: audioBlob, durationSeconds },
        }));
        setPendingAudioByQ((prev) => {
          if (!prev[currentQuestion.questionNumber]) return prev;
          const next = { ...prev };
          delete next[currentQuestion.questionNumber];
          return next;
        });
        setRestoredAudioByQ((prev) => {
          if (!prev[currentQuestion.questionNumber]) return prev;
          const next = { ...prev };
          delete next[currentQuestion.questionNumber];
          return next;
        });
        void deletePendingSpeakingAudio(
          draftOwnerId,
          test.slug,
          currentQuestion.questionNumber
        );
        trackSubmitTest({
          testSlug: test.slug,
          skill: 'speaking',
          mode: practicePart ? `part_${practicePart}` : 'full',
        });
        window.requestAnimationFrame(() => {
          document
            .getElementById('speaking-result-anchor')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        return;
      }
      persistSpeakingDraftNow();
      const { result, warning, usage, mocked } = await submitSpeakingAnswer({
        testSlug: test.slug,
        questionNumber: currentQuestion.questionNumber,
        audioBlob,
        speakingTimeSeconds: durationSeconds,
        submissionId: submissionIdByQRef.current[submitQNum],
      }, test);
      delete submissionIdByQRef.current[submitQNum];

      const qNum = currentQuestion.questionNumber;
      setGradeUsage(mocked ? null : usage ?? null);
      recordEvaluation("speaking", usage, mocked);
      invalidateCompletedTestsCache();
      setScoreSummaryCollapsed(false);
      setSessionAudioByQ((prev) => ({
        ...prev,
        [qNum]: { blob: audioBlob, durationSeconds },
      }));
      setPendingAudioByQ((prev) => {
        if (!prev[qNum]) return prev;
        const next = { ...prev };
        delete next[qNum];
        return next;
      });
      setRestoredAudioByQ((prev) => {
        if (!prev[qNum]) return prev;
        const next = { ...prev };
        delete next[qNum];
        return next;
      });
      void deletePendingSpeakingAudio(draftOwnerId, test.slug, qNum);
      // Purge stale revision diffs from previous attempt on this question
      setRevisionsCache((prev) => {
        const prefix = `${qNum}:`;
        const next = { ...prev };
        for (const key of Object.keys(next)) {
          if (key.startsWith(prefix)) delete next[key];
        }
        return next;
      });
      setActiveRevisionByQ((prev) => ({ ...prev, [qNum]: null }));
      setGradedByQuestion((prev) => ({
        ...prev,
        [qNum]: { ...result, storageWarning: warning },
      }));
      setMockedByQuestion((prev) => ({
        ...prev,
        [qNum]: Boolean(mocked),
      }));
      trackSubmitTest({
        testSlug: test.slug,
        skill: 'speaking',
        mode: practicePart ? `part_${practicePart}` : 'full',
        bandScore: result.overallBand,
      });
      window.requestAnimationFrame(() => {
        document
          .getElementById('speaking-result-anchor')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } catch (err) {
      if (err instanceof SpeakingAiServiceError && err.limitReached) {
        setBlockedUsage(err.usage ?? null);
        setPaywallReason('quota');
        setPaywallOpen(true);
        return;
      }
      setSubmitError(
        err instanceof Error && err.message
          ? err.message
          : 'Không thể phân tích giọng nói lúc này. Bản ghi âm của bạn vẫn được giữ nguyên, hãy bấm Gửi chấm điểm lại.'
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleRequestRevision = async (mode: SpeechRevisionMode, targetBand?: number) => {
    const qNum = currentQuestion.questionNumber;
    const normalizedBand =
      typeof targetBand === 'number' ? Math.round(targetBand * 2) / 2 : undefined;
    const cacheKey = getSpeechRevisionCacheKey(qNum, mode, normalizedBand);
    const currentActive = activeRevisionByQ[qNum];
    if (
      currentActive?.mode === mode &&
      currentActive?.targetBand === normalizedBand &&
      revisionsCache[cacheKey]
    ) {
      setActiveRevisionByQ((prev) => ({ ...prev, [qNum]: null }));
      return;
    }
    if (revisionsCache[cacheKey]) {
      setActiveRevisionByQ((prev) => ({
        ...prev,
        [qNum]: { mode, targetBand: normalizedBand },
      }));
      return;
    }

    setSubmitError(null);
    setLoadingRevisionByQ((prev) => ({ ...prev, [qNum]: mode }));
    setActiveRevisionByQ((prev) => ({
      ...prev,
      [qNum]: { mode, targetBand: normalizedBand },
    }));
    try {
      const originalText = currentResult
        ? currentResult.pronunciation.actualTranscriptWords
            .map((w) => w.word)
            .join(' ')
        : '';
      const questionPrompt = currentQuestion.promptParagraphs.join('\n');
      const comparison =
        mode === 'naturalness'
          ? await requestNaturalSpeech(qNum, originalText, questionPrompt, normalizedBand)
          : await requestEnhancedSpeech(qNum, originalText, questionPrompt, normalizedBand);

      setRevisionsCache((prev) => ({ ...prev, [cacheKey]: comparison }));
    } catch (err) {
      setActiveRevisionByQ((prev) => ({ ...prev, [qNum]: null }));
      if (err instanceof SpeakingAiServiceError && err.limitReached) {
        setPaywallReason('premium_feature');
        setPaywallOpen(true);
        return;
      }
      setSubmitError(
        err instanceof Error && err.message
          ? err.message
          : 'Không thể tạo bản nâng cấp bài nói lúc này. Vui lòng thử lại sau.'
      );
    } finally {
      setLoadingRevisionByQ((prev) => ({ ...prev, [qNum]: null }));
    }
  };

  const activeRevision = activeRevisionByQ[currentQuestion.questionNumber] ?? null;
  const activeRevisionMode = activeRevision?.mode ?? null;
  const activeRevisionTargetBand = activeRevision?.targetBand ?? null;
  const activeRevisionComparison = activeRevisionMode
    ? revisionsCache[
        getSpeechRevisionCacheKey(
          currentQuestion.questionNumber,
          activeRevisionMode,
          activeRevisionTargetBand ?? undefined
        )
      ] ?? null
    : null;

  const hasFeedback = Boolean(currentResult || currentPilotFeedback);

  const scrollToReviewSection = (sectionId: string) => {
    if (typeof document === 'undefined') return;
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Left-column (or pre-grading centered) Question + Recorder + Session Completion stack
  const questionAndRecorderColumn = (
    <div className="space-y-4">
      {/* Question Card */}
      <Card className={hasFeedback ? 'p-4 sm:p-5 space-y-3.5' : 'p-5 sm:p-6 space-y-4'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-white dark:bg-emerald-600">
              Câu {currentQuestion.questionNumber}
            </span>
            <Badge variant="secondary">Part {currentQuestion.partNumber}</Badge>
            {currentPart.topic && (
              <span className="inline-flex max-w-full truncate rounded-full border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                {currentPart.topic}
              </span>
            )}
          </div>

          <Button
            type="button"
            size="sm"
            variant={listeningQuestion ? 'default' : 'outline'}
            onClick={handleListenQuestion}
          >
            {listeningQuestion ? (
              <Square className="h-3 w-3 fill-current" />
            ) : (
              <Volume2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            )}
            {listeningQuestion ? 'Dừng nghe' : 'Nghe câu hỏi'}
          </Button>
        </div>

        {/* Prompt Content: Special Cue Card for Part 2, clean prose for Part 1 & 3 */}
        {currentQuestion.questionType === 'part_two' ? (
          <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/40 p-4 sm:p-5 space-y-2.5 dark:border-emerald-900/70 dark:bg-emerald-950/25">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Part 2 — Cue Card
            </p>
            <p className="text-base font-bold leading-relaxed text-slate-900 dark:text-white">
              {currentQuestion.promptParagraphs[0]}
            </p>
            {currentQuestion.promptParagraphs.length > 1 && (
              <div className="pt-1 space-y-1.5 text-sm text-slate-800 dark:text-slate-200">
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  {currentQuestion.promptParagraphs[1]}
                </p>
                <ul className="list-disc space-y-1 pl-5">
                  {currentQuestion.promptParagraphs.slice(2).map((bullet, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {bullet}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 dark:border-slate-800 dark:bg-slate-950/60">
            {currentQuestion.promptParagraphs.map((para, idx) => (
              <p
                key={idx}
                className={`${hasFeedback ? 'text-[15px]' : 'text-base'} font-semibold leading-relaxed text-slate-900 dark:text-slate-100`}
              >
                {para}
              </p>
            ))}
          </div>
        )}

        {/* Part 2 Notes Drawer (only for part_two) */}
        {currentQuestion.questionType === 'part_two' && (
          <Part2NotesDrawer
            prepSeconds={currentQuestion.prepSeconds ?? 60}
            notes={part2Notes}
            onChangeNotes={setPart2Notes}
          />
        )}
      </Card>

      {usePilotGroq && (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Khi nộp bài, bản ghi được gửi đến Onie để chép lời và góp ý cách diễn đạt.
        </p>
      )}
      {(Object.keys(pendingAudioByQ).length > 0 || Object.keys(restoredAudioByQ).length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
          <span>
            Bản ghi tạm chỉ lưu trên trình duyệt này (tự xóa sau 24 giờ).
          </span>
          <button
            type="button"
            onClick={() => {
              const owner = isAuthenticated ? draftOwnerId : "guest";
              void clearPendingSpeakingAudioForTest(owner, test.slug);
              setPendingAudioByQ({});
              setRestoredAudioByQ({});
            }}
            className="font-semibold text-rose-700 hover:underline dark:text-rose-400 cursor-pointer"
          >
            Xóa bản ghi tạm trên máy này
          </button>
        </div>
      )}
      {/* Recorder & Audio Uploader */}
      <AudioRecorderUploader
        ref={recorderRef}
        key={currentQuestion.questionNumber}
        minRecordingSeconds={currentQuestion.minRecordingSeconds}
        maxRecordingSeconds={currentQuestion.maxRecordingSeconds}
        isSubmitting={isSubmitting}
        hasGradedResult={Boolean(currentResult || currentPilotFeedback)}
        pendingAudio={pendingAudioByQ[currentQuestion.questionNumber] ?? null}
        onPendingAudioChange={(nextAudio) => {
          const qNum = currentQuestion.questionNumber;
          const owner = isAuthenticated ? draftOwnerId : "guest";
          delete submissionIdByQRef.current[qNum];
          if (nextAudio) {
            void savePendingSpeakingAudio(
              owner,
              test.slug,
              qNum,
              nextAudio.blob,
              nextAudio.durationSeconds
            );
          } else {
            void deletePendingSpeakingAudio(owner, test.slug, qNum);
            setRestoredAudioByQ((prev) => {
              if (!prev[qNum]) return prev;
              const next = { ...prev };
              delete next[qNum];
              return next;
            });
          }
          setPendingAudioByQ((prev) => {
            if (!nextAudio) {
              if (!prev[qNum]) return prev;
              const next = { ...prev };
              delete next[qNum];
              return next;
            }
            return { ...prev, [qNum]: nextAudio };
          });
        }}
        restoredAudio={restoredAudioByQ[currentQuestion.questionNumber] ?? null}
        savedAudio={sessionAudioByQ[currentQuestion.questionNumber] ?? null}
        onSubmitAudio={(blob, duration) => void handleSubmitAudio(blob, duration)}
        onActivityChange={setRecorderActivity}
      />

      {/* Session Completion Summary Card when all visible questions are graded */}
      {allVisibleGraded && !usePilotGroq && averageBand !== null && (
        <div className="rounded-2xl border-2 border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-teal-50/70 p-4 shadow-xs dark:border-emerald-800/80 dark:from-emerald-950/50 dark:via-slate-900 dark:to-teal-950/30">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                <Trophy className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Hoàn thành {practicePart ? `Speaking Part ${practicePart}` : 'cả bài Speaking'}
                </p>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                  <span className="text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    Band {averageBand.toFixed(1)}
                  </span>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    ({visibleGradedCount}/{visibleQuestions.length} câu)
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Link
                href="/progress"
                className="inline-flex min-h-8 items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-emerald-700"
              >
                Tiến độ
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleResetSpeakingSession}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Làm lại
              </Button>
            </div>
          </div>

          {partBandSummaries.length > 1 && (
            <div className="mt-3 grid grid-cols-3 gap-1.5 border-t border-emerald-200/70 pt-3 dark:border-emerald-900/60">
              {partBandSummaries.map((p) => (
                <button
                  key={p.partNumber}
                  type="button"
                  onClick={() => handleSelectPart(p.partNumber)}
                  className="rounded-xl border border-emerald-200/70 bg-white/90 px-2.5 py-1.5 text-left transition hover:border-emerald-400 dark:border-emerald-900/60 dark:bg-slate-900/80 cursor-pointer"
                >
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Part {p.partNumber}
                  </p>
                  <p className="text-xs font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {p.band !== null ? `Band ${p.band.toFixed(1)}` : '—'}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {p.gradedCount}/{p.totalCount} câu
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {allVisibleGraded && (
        <RelatedTestsCard
          tests={relatedTests}
          hubHref="/speaking"
          hubLabel="Xem tất cả đề Speaking"
          compact
        />
      )}
    </div>
  );

  // Dedicated full-height Review / Chữa bài column
  const gradingReviewColumn = hasFeedback ? (
    <div id="speaking-result-anchor" className="scroll-mt-3 space-y-4">
      {currentPilotFeedback && (
        <Card className="space-y-3 p-5">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-lg font-bold">Nhận xét bài nói</h2>
          </div>
          <p><strong>Điểm làm tốt:</strong> {currentPilotFeedback.strengthVi}</p>
          <p><strong>Điểm cần cải thiện:</strong> {currentPilotFeedback.improvementVi}</p>
          <div>
            <h3 className="font-semibold">Cách nói tự nhiên hơn</h3>
            <p lang="en" className="mt-1 leading-relaxed">{currentPilotFeedback.naturalAnswer}</p>
          </div>
        </Card>
      )}
      {currentResult?.storageWarning && (
        <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
          {currentResult.storageWarning}
        </p>
      )}
      {currentPilotFeedback && <StudyUpgrade skill="speaking" usage={gradeUsage} />}

      {currentResult && (
        <div className="space-y-4">
          {/* Compact sticky review section bar (quick jumps + collapse score toggle) */}
          <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white/95 px-2.5 py-1.5 shadow-2xs backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setScoreSummaryCollapsed(false);
                  scrollToReviewSection('speaking-section-score');
                }}
                className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-700 dark:text-slate-200 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-300 cursor-pointer"
              >
                Điểm &amp; Tiêu chí
              </button>
              <button
                type="button"
                onClick={() => {
                  setScoreSummaryCollapsed(false);
                  scrollToReviewSection('speaking-section-pronunciation');
                }}
                className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-700 dark:text-slate-200 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-300 cursor-pointer"
              >
                Phát âm &amp; IPA ({Math.round(currentResult.pronunciation.accuracyPercent)}%)
              </button>
              <button
                type="button"
                onClick={() => scrollToReviewSection('speaking-section-upgrade')}
                className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-700 dark:text-slate-200 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-300 cursor-pointer"
              >
                Nâng Band
              </button>
              {currentResult.samples.length > 0 && (
                <button
                  type="button"
                  onClick={() => scrollToReviewSection('speaking-section-samples')}
                  className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-700 dark:text-slate-200 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-300 cursor-pointer"
                >
                  Bài mẫu
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setScoreSummaryCollapsed((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              {scoreSummaryCollapsed ? 'Mở bảng điểm' : 'Thu gọn điểm'}
              {scoreSummaryCollapsed ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {scoreSummaryCollapsed ? (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-2.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-extrabold text-white">
                  Câu {currentQuestion.questionNumber}: Band {currentResult.overallBand.toFixed(1)}
                </span>
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Phát âm {Math.round(currentResult.pronunciation.accuracyPercent)}%
                </span>
              </div>
              <button
                type="button"
                onClick={() => setScoreSummaryCollapsed(false)}
                className="inline-flex min-h-8 items-center gap-1 rounded-xl border border-emerald-300 bg-white px-3 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
              >
                Mở bảng điểm
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div id="speaking-section-score" className="scroll-mt-14">
                <SpeakingBandScoreCard
                  key={`band-${currentQuestion.questionNumber}`}
                  result={currentResult}
                  promptText={currentQuestion.promptParagraphs.join('\n')}
                  isMocked={Boolean(mockedByQuestion[currentQuestion.questionNumber])}
                  onExportDocx={() =>
                    exportSpeakingResultDocx(test, currentQuestion, currentResult)
                  }
                />
              </div>

              <div id="speaking-section-pronunciation" className="scroll-mt-14">
                <PronunciationFeedbackCard
                  key={`pron-${currentQuestion.questionNumber}`}
                  pronunciation={currentResult.pronunciation}
                />
              </div>
            </div>
          )}

          <div id="speaking-section-upgrade" className="scroll-mt-14">
            <SpeechDiffCompare
              key={`diff-${currentQuestion.questionNumber}`}
              questionNumber={currentQuestion.questionNumber}
              currentBand={currentResult.overallBand}
              originalTranscript={currentResult.pronunciation.actualTranscriptWords
                .map((w) => w.word)
                .join(' ')}
              polishedTranscript={currentResult.pronunciation.polishedTranscript}
              activeMode={activeRevisionMode}
              activeTargetBand={activeRevisionTargetBand}
              comparison={activeRevisionComparison}
              revisionsCache={revisionsCache}
              loadingMode={loadingRevisionByQ[currentQuestion.questionNumber] ?? null}
              isFreeUser={Boolean(gradeUsage && !gradeUsage.isPremium)}
              onRequestMode={(mode, targetBand) => void handleRequestRevision(mode, targetBand)}
              onSelectCachedMode={(mode, targetBand) =>
                setActiveRevisionByQ((prev) => ({
                  ...prev,
                  [currentQuestion.questionNumber]: { mode, targetBand },
                }))
              }
              onClose={() =>
                setActiveRevisionByQ((prev) => ({
                  ...prev,
                  [currentQuestion.questionNumber]: null,
                }))
              }
            />
          </div>

          {currentResult.samples.length > 0 && (
            <div id="speaking-section-samples" className="scroll-mt-14">
              <Card className="p-4 sm:p-5">
                <SamplesPanel
                  key={`samples-${currentQuestion.questionNumber}`}
                  questionNumber={currentQuestion.questionNumber}
                  samples={currentResult.samples}
                />
              </Card>
            </div>
          )}

          <StudyUpgrade skill="speaking" usage={gradeUsage} />
        </div>
      )}
    </div>
  ) : null;

  return (
    <>
      {/* Main Workspace: natural scroll on mobile/tablet, full-height studio split on desktop */}
      <div
        data-exam-room="true"
        className={
          focusMode
            ? 'print:hidden fixed inset-0 z-50 exam-focus-shell flex h-dvh flex-col overflow-hidden bg-slate-50 dark:bg-slate-950'
            : 'print:hidden flex min-h-[calc(100dvh-4rem)] lg:h-[calc(100dvh-4rem)] lg:min-h-[560px] flex-col lg:overflow-hidden bg-slate-50 dark:bg-slate-950'
        }
      >
        <SpeakingTopBar
          title={test.title}
          source={test.source}
          elapsedSeconds={elapsedSeconds}
          isPaused={isPaused}
          averageBand={averageBand}
          gradedCount={visibleGradedCount}
          totalQuestions={visibleQuestions.length}
          focusMode={focusMode}
          isFocusLocked={isFocusLocked}
          lockHintSignal={lockHintSignal}
          showReenterFullscreen={focusLock.showReenterFullscreen}
          needsFullscreenTopLeftInset={focusLock.needsFullscreenTopLeftInset}
          backHref="/speaking"
          onTogglePause={() => setIsPaused((p) => !p)}
          onToggleFocusMode={toggleFocusMode}
          onLockFocus={handleActivateFocusLock}
          onUnlockFocus={handleReleaseFocusLock}
          onReenterFullscreen={focusLock.reenterFullscreen}
          onExportPdf={() => window.print()}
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

        {/* Unified Compact Mode + Question Nav Bar (replaces stacked Mode + Announcement bars) */}
        <div className="print:hidden flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-slate-200 bg-slate-50/90 px-3 py-1.5 sm:px-5 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span
              id="speaking-mode-label"
              className="mr-0.5 hidden shrink-0 text-[11px] font-bold uppercase tracking-wide text-slate-500 sm:inline dark:text-slate-400"
            >
              Chế độ:
            </span>
            <div
              role="tablist"
              aria-labelledby="speaking-mode-label"
              aria-label="Chế độ luyện Speaking"
              className="flex min-w-0 flex-wrap items-center gap-1"
            >
            <button
              type="button"
              role="tab"
              aria-selected={practicePart === null && !examinerMode}
              onClick={() => {
                setExaminerMode(false);
                handleSelectMode(null);
              }}
              className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                practicePart === null && !examinerMode
                  ? 'bg-emerald-700 text-white shadow-2xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              Thi đủ 3 phần
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={examinerMode}
              onClick={handleStartExaminerMode}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                examinerMode
                  ? 'bg-emerald-700 text-white shadow-2xs'
                  : 'border border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:border-emerald-400 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              Giám khảo Onie
            </button>
            {test.parts.map((part) => {
              const active = practicePart === part.partNumber;
              return (
                <button
                  key={part.partNumber}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectMode(part.partNumber)}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-emerald-700 text-white shadow-2xs'
                      : 'border border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  Part {part.partNumber}
                  <span className="ml-1 hidden text-[11px] opacity-80 xl:inline">
                    · {part.questions.length} câu
                  </span>
                </button>
              );
            })}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span className="hidden text-xs font-medium text-slate-500 2xl:inline dark:text-slate-400">
              {currentPart.announcement}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={activeIdx <= 0}
              onClick={() => {
                const prevQ = visibleQuestions[activeIdx - 1];
                if (prevQ) navigateToQuestion(prevQ.questionNumber);
              }}
              className="h-7 bg-white px-2 text-xs dark:bg-slate-900"
              aria-label="Câu trước"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Câu trước</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={activeIdx >= visibleQuestions.length - 1}
              onClick={() => {
                const nextQ = visibleQuestions[activeIdx + 1];
                if (nextQ) navigateToQuestion(nextQ.questionNumber);
              }}
              className="h-7 bg-white px-2 text-xs dark:bg-slate-900"
              aria-label="Câu tiếp"
            >
              <span className="hidden sm:inline">Câu tiếp</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {examinerMode && (
          <SpeakingExaminerBanner
            key={`examiner-part-${currentPart.partNumber}`}
            activePartNumber={currentPart.partNumber}
            listeningQuestion={listeningQuestion}
            currentQuestionGraded={Boolean(currentResult)}
            canGoNext={activeIdx < visibleQuestions.length - 1}
            report={examinerReport}
            onReplayQuestion={handleListenQuestion}
            onNextQuestion={handleExaminerNextQuestion}
            onOpenReport={() => setExaminerReportOpen(true)}
            onExitExaminerMode={() => setExaminerMode(false)}
          />
        )}

        {submitError && (
          <div
            role="alert"
            className="flex shrink-0 items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
          >
            <span>{submitError}</span>
            <button
              type="button"
              onClick={() => setSubmitError(null)}
              aria-label="Đóng thông báo lỗi"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md hover:bg-red-100 dark:hover:bg-red-900/60 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Workspace Body: centered pre-grading, spacious 2-column studio split once graded */}
        {hasFeedback ? (
          <div className="min-h-0 flex-1 grid grid-cols-1 lg:grid-cols-[minmax(310px,370px)_minmax(0,1fr)] xl:grid-cols-[minmax(340px,420px)_minmax(0,1fr)] lg:overflow-hidden">
            <aside className="min-w-0 border-b border-slate-200 bg-white/70 p-4 sm:p-5 lg:border-b-0 lg:border-r lg:overflow-y-auto exam-focus-pane dark:border-slate-800 dark:bg-slate-900/35">
              {questionAndRecorderColumn}
            </aside>
            <section
              aria-label="Không gian chấm và chữa bài Speaking"
              className="min-w-0 p-4 pb-10 sm:p-5 xl:px-7 xl:py-5 lg:overflow-y-auto exam-focus-pane"
            >
              <div className="mx-auto max-w-4xl">{gradingReviewColumn}</div>
            </section>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto exam-focus-pane px-4 pt-4 pb-8 sm:px-6 sm:py-5">
            <div className="mx-auto max-w-3xl">{questionAndRecorderColumn}</div>
          </div>
        )}

        <SpeakingBottomPalette
          parts={visibleParts}
          activeQuestionNumber={currentQuestion.questionNumber}
          activePartNumber={currentQuestion.partNumber}
          gradedQuestionNumbers={gradedQuestionNumbers}
          pendingQuestionNumbers={pendingQuestionNumbers}
          onSelectQuestion={navigateToQuestion}
          onSelectPart={handleSelectPart}
        />
      </div>

      {/* Active Recording Switch Guard Modal */}
      {recordingGuard?.open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="speaking-recording-guard-title"
          onClick={() => setRecordingGuard(null)}
          className="print:hidden fixed inset-0 z-[96] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div
            ref={recordingGuardDialogRef}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h2
              id="speaking-recording-guard-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              Đang thu âm Câu {currentQuestion.questionNumber}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Nếu rời câu này ngay bây giờ, micro sẽ dừng thu âm. Bạn muốn lưu lại bản thu hiện tại hay hủy bỏ?
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const nextAction = recordingGuard.action;
                  recorderRef.current?.stopAndDiscard();
                  setRecordingGuard(null);
                  nextAction();
                }}
              >
                Hủy bản thu &amp; chuyển
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={async () => {
                  const nextAction = recordingGuard.action;
                  const qNum = currentQuestion.questionNumber;
                  const saved = await recorderRef.current?.stopAndSave();
                  if (saved) {
                    delete submissionIdByQRef.current[qNum];
                    void savePendingSpeakingAudio(
                      isAuthenticated ? draftOwnerId : "guest",
                      test.slug,
                      qNum,
                      saved.blob,
                      saved.durationSeconds
                    );
                    setPendingAudioByQ((prev) => ({ ...prev, [qNum]: saved }));
                  }
                  setRecordingGuard(null);
                  nextAction();
                }}
              >
                Lưu bản thu &amp; chuyển
              </Button>
              <Button
                ref={recordingGuardStayBtnRef}
                type="button"
                onClick={() => setRecordingGuard(null)}
              >
                Tiếp tục thu âm
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Reset Speaking Session Modal */}
      {resetConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="speaking-reset-confirm-title"
          onClick={() => setResetConfirmOpen(false)}
          className="print:hidden fixed inset-0 z-[96] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div
            ref={resetConfirmDialogRef}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h2
              id="speaking-reset-confirm-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              Làm lại từ đầu bài Speaking này?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {hasAnyPendingAudio || recorderActivity.isRecording
                ? 'Bạn vẫn còn bản thu âm chưa gửi chấm. Thao tác này sẽ xóa các bản thu tạm, ghi chú và kết quả hiện tại.'
                : 'Ghi chú Part 2, đồng hồ và kết quả phiên hiện tại sẽ được xóa để bắt đầu lượt luyện mới.'}
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={executeResetSpeakingSession}
              >
                Xóa &amp; làm lại
              </Button>
              <Button
                ref={resetConfirmCancelBtnRef}
                type="button"
                onClick={() => setResetConfirmOpen(false)}
              >
                Giữ lại bài làm
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Saved Speaking Progress Modal */}
      {restoreDialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="speaking-restore-dialog-title"
          onClick={() => setRestoreDialogOpen(false)}
          className="print:hidden fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div
            ref={restoreDialogRef}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h2
              id="speaking-restore-dialog-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              Bạn có muốn khôi phục bài Speaking đang làm dở không?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Hệ thống tìm thấy tiến độ luyện nói gần nhất trên trình duyệt này ({visibleGradedCount}/
              {visibleQuestions.length} câu đã chấm).
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={handleResetSpeakingSession}>
                Làm lại từ đầu
              </Button>
              <Button
                ref={restoreContinueBtnRef}
                type="button"
                onClick={() => setRestoreDialogOpen(false)}
              >
                Tiếp tục làm bài
              </Button>
            </div>
          </div>
        </div>
      )}

      <SpeakingExaminerReportModal
        open={examinerReportOpen}
        testTitle={test.title}
        report={examinerReport}
        onClose={() => setExaminerReportOpen(false)}
        onExportPdf={() => {
          setExaminerReportOpen(false);
          window.setTimeout(() => window.print(), 100);
        }}
      />

      <ExamLeaveDialog
        open={leaveGuard.isOpen}
        onStay={leaveGuard.cancelLeave}
        onConfirmLeave={leaveGuard.confirmLeave}
      />

      {/* LoadingOverlay while analyzing speech */}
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
              Hệ thống đang phân tích giọng nói và chấm điểm...
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {currentQuestion.samples.length > 0
                ? 'Đang nhận diện phát âm từng từ (IPA), chấm 5 tiêu chí IELTS Speaking và mở khóa bài mẫu tham khảo.'
                : 'Đang nhận diện phát âm từng từ (IPA) và chấm 5 tiêu chí IELTS Speaking.'}
            </p>
          </div>
        </div>
      )}

      {/* Clean Print / Export PDF View */}
      <div className="hidden print:block bg-white p-8 text-slate-900">
        <div className="border-b-2 border-emerald-600 pb-4">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Ôn IELTS · {test.source} · SPEAKING
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{test.title}</p>
          {averageBand !== null && (
            <p className="mt-1 text-sm font-bold text-emerald-700">
              Average Overall Band: {averageBand.toFixed(1)} (+/- 0.5)
            </p>
          )}
        </div>

        {test.parts.map((part) => (
          <section key={part.partNumber} className="mt-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-900">
              {part.title} {part.topic ? `— ${part.topic}` : ''} ({part.announcement})
            </h2>
            {part.questions.map((q) => {
              const res = gradedByQuestion[q.questionNumber];
              return (
                <div
                  key={q.questionNumber}
                  className="rounded-xl border border-slate-200 p-4 space-y-2"
                >
                  <p className="text-sm font-bold text-slate-900">
                    Question {q.questionNumber}
                    {res ? ` — Band ${res.overallBand.toFixed(1)} (Phát âm ${Math.round(res.pronunciation.accuracyPercent)}%)` : ''}
                  </p>
                  <div className="text-sm text-slate-800 space-y-1">
                    {q.promptParagraphs.map((p, idx) => (
                      <p key={idx}>{p}</p>
                    ))}
                  </div>
                  {res ? (
                    <div className="mt-2 rounded-lg bg-slate-50 p-3 text-xs space-y-2">
                      <p>
                        <strong>Transcript của bạn:</strong>{' '}
                        {res.pronunciation.actualTranscriptWords.map((w) => w.word).join(' ')}
                      </p>
                      <p>
                        <strong>Bản diễn đạt mượt hơn:</strong> {res.pronunciation.polishedTranscript}
                      </p>
                      <div className="border-t border-slate-200 pt-2 space-y-1">
                        <p className="font-bold text-slate-900">Chi tiết tiêu chí chấm điểm:</p>
                        <p>
                          <strong>Fluency &amp; Coherence ({res.criteria.fluencyCoherence.score.toFixed(1)}):</strong>{' '}
                          {res.criteria.fluencyCoherence.comment}
                        </p>
                        <p>
                          <strong>Lexical Resource ({res.criteria.lexicalResource.score.toFixed(1)}):</strong>{' '}
                          {res.criteria.lexicalResource.comment}
                        </p>
                        <p>
                          <strong>Grammatical Range &amp; Accuracy ({res.criteria.grammaticalRangeAccuracy.score.toFixed(1)}):</strong>{' '}
                          {res.criteria.grammaticalRangeAccuracy.comment}
                        </p>
                        <p>
                          <strong>Pronunciation ({res.criteria.pronunciation.score.toFixed(1)}):</strong>{' '}
                          {res.criteria.pronunciation.comment}
                        </p>
                        <p>
                          <strong>Task Response (tham khảo {res.criteria.taskResponse.score.toFixed(1)}):</strong>{' '}
                          {res.criteria.taskResponse.comment}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs italic text-slate-500">(Chưa nộp câu trả lời)</p>
                  )}
                </div>
              );
            })}
          </section>
        ))}
      </div>
      <PaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)}
        skill="speaking" usage={blockedUsage} reason={paywallReason} />
      <GuestPartLoginModal
        open={guestLoginModal.open}
        onClose={() => setGuestLoginModal((prev) => ({ ...prev, open: false }))}
        loginHref={guestLoginModal.loginHref}
        title={guestLoginModal.title}
        description={guestLoginModal.description}
        continueLabel="Luyện tiếp Part 1"
      />
    </>
  );
}
