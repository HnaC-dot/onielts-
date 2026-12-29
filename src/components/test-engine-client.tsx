"use client";

import { rememberStudy } from "@/lib/study-resume";
import { ListeningPlayer } from "./exam/listening-player";
import { ListeningReviewTranscript } from "./exam/listening-review-transcript";
import { ListeningReviewSummary } from "./exam/listening-review-summary";
import { GradedResultSummary } from "./exam/graded-result-summary";
import { ExamBottomNavigator } from "./exam/exam-bottom-navigator";
import {
  ExamSkillBadge,
  ExamThemeToggle,
  ExamToolsPopover,
  examRoomClassName,
  examRoomStyles,
} from "./exam/exam-chrome";
import { DraftLoadingBadge, DraftLoadingBanner } from "./exam/draft-loading-notice";
import { ExamSubmitDialog } from "./exam/exam-submit-dialog";
import { LegacySectionAudioCard } from "./exam/legacy-section-audio-card";
import { ChallengeIncomingBanner } from "./exam/challenge-banner";
import { ExamLeaveDialog, useExamLeaveGuard } from "./exam/exam-leave-guard";
import { invalidateCompletedTestsCache } from "./exam/completed-test-badge";
import type { ListeningEvidence } from "@/lib/types";
import React, { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useLocale } from "next-intl";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudCheck,
  Eye,
  FileText,
  HardDrive,
  Headphones,
  Layers,
  ListChecks,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  Pause,
  PenTool,
  Play,
  RotateCcw,
  StickyNote,
  Undo2,
  X,
} from "lucide-react";
import type { IeltsTest, QuestionType } from "@/lib/types";
import type { GradedTestResult, QuestionGradeDetail } from "@/lib/test-grader";
import { normalizeInstructionSpacing, readingPassageTitle, syncSectionInstructionRange } from "@/lib/reading-display";
import { findListeningAnswerEvidence } from "@/lib/listening/playback";
import { locateEvidenceParagraph, resolvePassageEvidenceSpans } from "@/lib/exam-evidence";
import { sanitizeSingleUseDraftAnswers } from "@/lib/exam-navigation";
import { resolveFocusedQuestionId, useQuestionJumpFocus } from "./exam/use-question-jump-focus";
import {
  normalizeSectionToGroups,
  resolveSectionDiagramPlacement,
  splitPassageParagraphs,
} from "@/lib/test-groups";
import {
  applyExamAnswerChange,
  applyExamAnswersPatch,
  buildAttemptModeKey,
  buildDraftStorageKey,
  EXAM_DRAFT_OWNER_HEADER,
  scopeExamStorageKey,
  buildModeKey,
  clampSplitRatio,
  computeSubsetGradingSummary,
  createExamAttemptId,
  getScopedExamAnswers,
  DEFAULT_SPLIT_RATIO,
  hasMeaningfulDraftContent,
  inferRelevantPassageForGroup,
  MAX_SPLIT_RATIO,
  mergeDraftSnapshots,
  readActiveExamAttempt,
  rememberActiveExamAttempt,
  scopeExamDraft,
  MIN_SPLIT_RATIO,
  SPLIT_RATIO_STORAGE_KEY,
  type ExamAnnotationColor,
  type ExamDraftPayload,
  type ExamPracticeMode,
  type ExamTextAnnotation,
} from "@/lib/exam-session";
import {
  applyAnnotationsBatch,
  clearAnnotations,
  popAnnotationHistory,
  pushAnnotationHistory,
  removeAnnotationById,
  updateAnnotationById,
} from "@/lib/exam-annotations";
import { formatDuration } from "@/lib/utils";
import { trackStartTest, trackSubmitTest, trackViewResult } from "@/lib/analytics";
import { DiagramViewer } from "./exam/diagram-viewer";
import { QuestionGroupRenderer } from "./exam/question-group-renderer";
import { AnnotationSurface, readAnnotationSnapshot, writeAnnotationSnapshot } from "./exam/annotation-surface";
import { AnnotatablePassage } from "./exam/annotatable-passage";
import {
  PenDrawingSurface,
  PenModeToolbar,
  usePenModeController,
} from "./exam/pen-drawing-surface";
import {
  FocusDistractionToast,
  FocusIPadPwaTipBanner,
  FocusLockButton,
  FocusReenterFullscreenButton,
  exitExamFullscreen,
  requestExamFullscreen,
  useFocusLock,
} from "./exam/focus-lock";
import { AnnotationsDrawer } from "./exam/annotations-drawer";
import { ExplanationDrawer } from "./exam/explanation-drawer";
import { GuestPartLoginModal } from "./exam/guest-part-login-modal";
import { RelatedTestsCard, type RelatedExamLink } from "./exam/related-tests-card";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  mcq: "Multiple Choice",
  mcq_multi: "Multiple Choice (Multi)",
  tfng: "True / False / Not Given",
  ynng: "Yes / No / Not Given",
  matching_headings: "Matching Headings",
  matching_info: "Matching Information",
  matching_features: "Matching Features",
  matching_sentence_endings: "Matching Sentence Endings",
  sentence_completion: "Sentence Completion",
  summary_completion: "Summary Completion",
  table_completion: "Table Completion",
  note_completion: "Note Completion",
  flowchart_completion: "Flow-chart Completion",
  map_labelling: "Map / Diagram Labelling",
  short_answer: "Short Answer",
};

interface TestEngineClientProps {
  test: IeltsTest;
  mode?: "practice" | "daily";
  initialSecondsLeft?: number;
  initialPracticeMode?: ExamPracticeMode;
  initialSectionIdx?: number;
  initialGroupId?: string;
  isAuthenticated?: boolean;
  draftOwnerId?: string;
  hasListeningDictation?: boolean;
  relatedTests?: RelatedExamLink[];
  dailyAttemptId?: string;
  initialReviewAttempt?: {
    id: string;
    answers: Record<string, string>;
    graded: GradedTestResult;
    durationSeconds: number;
  };
  onDailySubmit?: (answers: Record<string, string>) => Promise<GradedTestResult | null>;
  /**
   * Optional Admin Live Preview submit callback. When provided, runs completely in-memory:
   * skips localStorage & /api/tests/draft persistence, skips beforeunload prompts,
   * and calls this callback on Submit instead of POST /api/tests/submit.
   */
  onPreviewSubmit?: (answers: Record<string, string>) => Promise<GradedTestResult | null>;
}

const browserAttemptStorage = {
  getItem: (key: string) => window.localStorage.getItem(key),
  setItem: (key: string, value: string) => window.localStorage.setItem(key, value),
};

function readLocalDraft(storageKey: string): ExamDraftPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ExamDraftPayload>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      listeningAudio: parsed.listeningAudio && Number.isInteger(parsed.listeningAudio.part) &&
        Number.isFinite(parsed.listeningAudio.seconds) && parsed.listeningAudio.part >= 0 && parsed.listeningAudio.seconds >= 0
        ? parsed.listeningAudio : undefined,
      activeQuestionId: typeof parsed.activeQuestionId === "string" ? parsed.activeQuestionId : undefined,
      mobilePane:
        parsed.mobilePane === "questions" || parsed.mobilePane === "passage"
          ? parsed.mobilePane
          : undefined,
      timerPaused: parsed.timerPaused === true,
      revision: typeof parsed.revision === "number" ? parsed.revision : undefined,
      testSlug: typeof parsed.testSlug === "string" ? parsed.testSlug : "",
      modeKey: typeof parsed.modeKey === "string" ? parsed.modeKey : "full",
      answers:
        parsed.answers && typeof parsed.answers === "object"
          ? parsed.answers
          : {},
      flagged:
        parsed.flagged && typeof parsed.flagged === "object"
          ? parsed.flagged
          : {},
      highlightedLines:
        parsed.highlightedLines && typeof parsed.highlightedLines === "object"
          ? parsed.highlightedLines
          : {},
      annotations: Array.isArray(parsed.annotations) ? parsed.annotations : [],
      notesText: typeof parsed.notesText === "string" ? parsed.notesText : "",
      timerSeconds:
        typeof parsed.timerSeconds === "number" && Number.isFinite(parsed.timerSeconds)
          ? Math.max(0, Math.floor(parsed.timerSeconds))
          : 0,
      activeSectionIdx:
        typeof parsed.activeSectionIdx === "number" &&
        Number.isFinite(parsed.activeSectionIdx)
          ? Math.max(0, Math.floor(parsed.activeSectionIdx))
          : 0,
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function writeLocalDraft(storageKey: string, payload: ExamDraftPayload): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function TestEngineClient(props: TestEngineClientProps) {
  return <ExamSession key={JSON.stringify([props.test.id, props.test.slug, props.dailyAttemptId, props.initialReviewAttempt?.id, props.draftOwnerId, props.initialPracticeMode, props.initialSectionIdx, props.initialGroupId])} {...props} />;
}

function ExamSession({
  test,
  mode = "practice",
  initialSecondsLeft,
  initialPracticeMode = "full",
  initialSectionIdx = 0,
  initialGroupId,
  isAuthenticated = false,
  draftOwnerId,
  hasListeningDictation = false,
  relatedTests,
  dailyAttemptId,
  initialReviewAttempt,
  onDailySubmit,
  onPreviewSubmit,
}: TestEngineClientProps) {
  const locale = useLocale();
  const isEn = locale === "en";

  const isDaily = mode === "daily";
  const isListening = test.skill === "listening";
  const [initialAudioTime, setInitialAudioTime] = useState(0);
  const listeningTime = useRef(0);
  const [advancePlayback, setAdvancePlayback] = useState(false);
  const [audioEpoch, setAudioEpoch] = useState(0);
  const [listeningEvidence, setListeningEvidence] = useState<ListeningEvidence>();
  const [transcriptJump, setTranscriptJump] = useState<{ sectionId: string; cueId: string }>();
  const listeningAudioRef = useRef<HTMLDivElement>(null);
  const isPreview = Boolean(onPreviewSubmit);
  const totalSeconds = initialSecondsLeft ?? test.duration_minutes * 60;

  // Normalized sections & catalog of all QuestionGroups across sections
  const sectionGroupsList = useMemo(
    () =>
      test.sections.map((sec, sIdx) => {
        const groups = normalizeSectionToGroups(sec);
        const placement = resolveSectionDiagramPlacement(sec, groups);
        const qById = new Map(sec.questions.map((q) => [q.id, q]));
        return {
          sectionIdx: sIdx,
          section: sec,
          passageDiagram: placement.passage,
          groups: groups
            .map((group) => {
              const groupQuestions = group.questionIds
                .map((id) => qById.get(id))
                .filter((q): q is NonNullable<typeof q> => Boolean(q));
              return {
                sectionIdx: sIdx,
                section: sec,
                group,
                diagram: placement.byGroup.get(group.id),
                groupQuestions,
                startNumber: groupQuestions[0]?.number ?? 1,
                endNumber:
                  groupQuestions[groupQuestions.length - 1]?.number ??
                  groupQuestions[0]?.number ??
                  1,
              };
            })
            .filter((entry) => entry.groupQuestions.length > 0),
        };
      }),
    [test.sections]
  );

  const allGroupEntries = useMemo(
    () => sectionGroupsList.flatMap((s) => s.groups),
    [sectionGroupsList]
  );

  const safeInitialSectionIdx = Math.min(
    Math.max(0, initialSectionIdx),
    Math.max(0, test.sections.length - 1)
  );
  const safeInitialGroupId =
    initialGroupId && allGroupEntries.some((g) => g.group.id === initialGroupId)
      ? initialGroupId
      : allGroupEntries[0]?.group.id ?? "";

  // Practice mode & active scope state
  const [practiceMode, setPracticeMode] = useState<ExamPracticeMode>(
    isDaily ? "full" : initialPracticeMode
  );
  const [activeSectionIdx, setActiveSectionIdx] = useState(safeInitialSectionIdx);
  const [activeGroupId, setActiveGroupId] = useState(safeInitialGroupId);
  const [showFullPassage, setShowFullPassage] = useState(false);
  const [guestLoginModal, setGuestLoginModal] = useState<{
    open: boolean;
    loginHref: string;
    title?: string;
    description?: string;
    continueLabel?: string;
  }>({
    open: false,
    loginHref: `/auth?next=${encodeURIComponent(`/tests/${test.slug}`)}`,
  });

  // Timers (countdown in full/daily; count-up with pause in part/group)
  const [secondsLeft, setSecondsLeft] = useState(
    initialReviewAttempt
      ? Math.max(0, totalSeconds - initialReviewAttempt.durationSeconds)
      : totalSeconds
  );
  const [elapsedSeconds, setElapsedSeconds] = useState(
    initialReviewAttempt?.durationSeconds ?? 0
  );
  const [isTimerPaused, setIsTimerPaused] = useState(false);

  // Answers, flags, offset-based annotations (GĐ4), scratchpad notes
  const [answers, setAnswers] = useState<Record<string, string>>(
    () => initialReviewAttempt?.answers ?? {}
  );
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [annotations, setAnnotations] = useState<ExamTextAnnotation[]>([]);
  const [annotationHistory, setAnnotationHistory] = useState<ExamTextAnnotation[][]>([]);
  const [flashedAnnotationId, setFlashedAnnotationId] = useState<string | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const [evidenceHighlight, setEvidenceHighlight] = useState<{
    sectionId: string;
    paragraphIndex: number;
    label: string;
  } | null>(null);
  const [activeEvidenceQuestion, setActiveEvidenceQuestion] = useState<number | null>(null);
  const evidenceTimerRef = useRef<number | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [notesText, setNotesText] = useState("");
  const [fontSize, setFontSize] = useState<"sm" | "base" | "lg">("base");

  // Layout controls: resizable split-pane (desktop), 2-tab switcher (mobile), Focus Mode
  const [splitRatio, setSplitRatio] = useState(DEFAULT_SPLIT_RATIO);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const [mobilePane, setMobilePane] = useState<"passage" | "questions">("passage");
  const [focusMode, setFocusMode] = useState(false);
  const [isFocusLocked, setIsFocusLocked] = useState(false);
  const [lockHintSignal, setLockHintSignal] = useState(0);
  const [penMode, setPenMode] = useState(false);
  const [penEditingSlotKey, setPenEditingSlotKey] = useState<string | null>(null);
  const penEditingSlotKeyRef = useRef<string | null>(null);

  // Auto-save & submission state
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "local" | "synced" | "conflict">("idle");
  const [dialog, setDialog] = useState<"restore" | "retake" | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dialogPrimaryBtnRef = useRef<HTMLButtonElement | null>(null);
  const dailyDeadlineMsRef = useRef<number | null>(null);
  useEffect(() => {
    if (isDaily && !initialReviewAttempt && dailyDeadlineMsRef.current === null) {
      dailyDeadlineMsRef.current = Date.now() + totalSeconds * 1000;
    }
  }, [isDaily, initialReviewAttempt, totalSeconds]);
  const discarded = useRef(false);
  const [questionId, setQuestionId] = useState("");
  useEffect(() => {
    if (dialog) {
      if (dialogRef.current && !dialogRef.current.open) {
        dialogRef.current.showModal();
      }
      window.requestAnimationFrame(() => {
        dialogPrimaryBtnRef.current?.focus();
      });
    } else if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
  }, [dialog]);
  const [restoredInfo, setRestoredInfo] = useState<{
    answeredCount: number;
    updatedAt: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [onlineSyncTick, setOnlineSyncTick] = useState(0);
  const [submitError, setSubmitError] = useState("");
  const [graded, setGraded] = useState<GradedTestResult | null>(
    () => initialReviewAttempt?.graded ?? null
  );
  const [submittedAttemptId, setSubmittedAttemptId] = useState<string | null>(
    () => initialReviewAttempt?.id ?? (dailyAttemptId ?? null)
  );
  const [reviewFilter, setReviewFilter] = useState<"all" | "wrong" | "blank" | "flagged">("all");
  const [activeExplanationQuestionId, setActiveExplanationQuestionId] = useState<string | null>(null);
  const [resultSummaryCollapsed, setResultSummaryCollapsed] = useState(true);
  const [showScript, setShowScript] = useState(false);
  const [listeningStarted, setListeningStarted] = useState(false);
  const sectionDurationsRef = useRef<Record<string, number>>({});
  const activeSectionIdRef = useRef<string>(test.sections[0]?.id ?? "");

  const [draftAttempt, setDraftAttempt] = useState<{ scope: string; id: string } | null>(null);
  const submitDialogRef = useRef<HTMLDialogElement>(null);
  const serverDraftQueueRef = useRef<Promise<void>>(Promise.resolve());
  const serverDraftTableReadyRef = useRef(true);
  const lastServerPayloadHashRef = useRef<string>("");
  const revisionRef = useRef<{ key: string; value: number; conflict?: boolean } | null>(null);

  // Real HTML5 MP3 audio state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [mp3Playing, setMp3Playing] = useState(false);
  const [mp3Time, setMp3Time] = useState(0);
  const [mp3Duration, setMp3Duration] = useState(0);

  // Fallback Web Speech API state
  const [isPlayingTts, setIsPlayingTts] = useState(false);
  const [audioRate, setAudioRate] = useState(1.0);
  const [activeAudioParagraph, setActiveAudioParagraph] = useState(0);

  // Active group & section resolution
  const activeGroupEntry = useMemo(() => {
    if (practiceMode !== "group") return undefined;
    return (
      allGroupEntries.find((e) => e.group.id === activeGroupId) ??
      allGroupEntries[0]
    );
  }, [practiceMode, allGroupEntries, activeGroupId]);

  const effectiveSectionIdx =
    practiceMode === "group" && activeGroupEntry
      ? activeGroupEntry.sectionIdx
      : activeSectionIdx;

  const currentSection = test.sections[effectiveSectionIdx] ?? test.sections[0];
  const penSectionKey = `${currentSection?.id ?? effectiveSectionIdx}:${practiceMode}:${activeGroupEntry?.group.id ?? "all"}`;
  const penController = usePenModeController({
    enabled: penMode,
    sectionKey: penSectionKey,
  });

  const handleOpenPenGapEdit = useCallback((slotKey: string, targetQuestionId: string) => {
    penEditingSlotKeyRef.current = slotKey;
    flushSync(() => {
      setPenEditingSlotKey(slotKey);
      setQuestionId(targetQuestionId);
    });
    const escaped =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(slotKey)
        : slotKey;
    const input = document.querySelector<HTMLInputElement>(
      `[data-pen-gap-input="${escaped}"]`,
    );
    if (input && !input.disabled) {
      input.focus();
      const len = input.value.length;
      try {
        input.setSelectionRange(len, len);
      } catch {
        // Ignore if input type does not support setSelectionRange
      }
    }
  }, []);

  const handleClosePenGapEdit = useCallback(
    (slotKey?: string, options?: { clearActiveQuestion?: boolean }) => {
      setPenEditingSlotKey((prev) => {
        if (slotKey && prev !== slotKey) return prev;
        penEditingSlotKeyRef.current = null;
        return null;
      });
      if (options?.clearActiveQuestion) {
        setQuestionId("");
      }
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          active.isContentEditable)
      ) {
        active.blur();
      }
    },
    [],
  );

  const dismissPenGapEditSync = useCallback(() => {
    if (penEditingSlotKeyRef.current !== null) {
      penEditingSlotKeyRef.current = null;
      flushSync(() => {
        setPenEditingSlotKey(null);
        setQuestionId("");
      });
    }
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      (active.tagName === "INPUT" ||
        active.tagName === "TEXTAREA" ||
        active.tagName === "SELECT" ||
        active.isContentEditable)
    ) {
      active.blur();
    }
  }, []);

  // Reset active Pen Mode gap-fill editor when toggling Pen Mode, grading, or switching section/group
  useEffect(() => {
    if (penEditingSlotKeyRef.current !== null) {
      penEditingSlotKeyRef.current = null;
      const frameId = window.requestAnimationFrame(() => {
        setPenEditingSlotKey(null);
      });
      return () => window.cancelAnimationFrame(frameId);
    }
  }, [penMode, graded, penSectionKey]);

  // While a gap-fill input is open in Pen Mode, tapping outside (even static user-select:none text on iPadOS)
  // or touching Apple Pencil anywhere immediately dismisses the input and closes the keyboard.
  useEffect(() => {
    if (!penMode || !penEditingSlotKey) return;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (event.pointerType === "pen") {
        dismissPenGapEditSync();
        return;
      }
      if (
        target?.closest(
          '[data-pen-gap-editor="true"], [data-pen-gap-trigger="true"], input, textarea, select',
        )
      ) {
        return;
      }
      dismissPenGapEditSync();
    };
    document.addEventListener("pointerdown", handleOutsidePointerDown, true);
    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointerDown, true);
    };
  }, [penMode, penEditingSlotKey, dismissPenGapEditSync]);

  const currentSectionGroups = useMemo(() => {
    const found = sectionGroupsList[effectiveSectionIdx];
    return found ? found.groups : [];
  }, [sectionGroupsList, effectiveSectionIdx]);

  const visibleGroupEntries = useMemo(() => {
    if (practiceMode === "group" && activeGroupEntry) {
      return [activeGroupEntry];
    }
    return currentSectionGroups;
  }, [practiceMode, activeGroupEntry, currentSectionGroups]);

  const totalQuestionCount = useMemo(() => new Set(test.sections.flatMap((section) => section.questions.map((q) => q.id))).size, [test.sections]);
  const navigatorItems = useMemo(() => {
    const items = practiceMode === "group" && activeGroupEntry
      ? activeGroupEntry.groupQuestions.map((q) => ({ q, secIdx: activeGroupEntry.sectionIdx }))
      : practiceMode === "part" && currentSection
      ? currentSection.questions.map((q) => ({ q, secIdx: effectiveSectionIdx }))
      : test.sections.flatMap((section, secIdx) => section.questions.map((q) => ({ q, secIdx })));
    return Array.from(new Map(items.map((item) => [item.q.id, item])).values());
  }, [practiceMode, activeGroupEntry, currentSection, effectiveSectionIdx, test.sections]);
  const scopedQuestions = useMemo(() => navigatorItems.map(({ q }) => q), [navigatorItems]);
  const isCountdown = isDaily || practiceMode === "full";
  const modeKey = isDaily
    ? "daily"
    : buildModeKey(practiceMode, effectiveSectionIdx, activeGroupEntry?.group.id);
  const draftKey = useCallback((slug: string, key: string) =>
    scopeExamStorageKey(draftOwnerId, buildDraftStorageKey(slug, key)), [draftOwnerId]);
  const ownedAttemptStorage = useMemo(() => ({
    getItem: (key: string) => browserAttemptStorage.getItem(scopeExamStorageKey(draftOwnerId, key)),
    setItem: (key: string, value: string) => browserAttemptStorage.setItem(scopeExamStorageKey(draftOwnerId, key), value),
  }), [draftOwnerId]);
  const attemptScope = `${test.slug}:${modeKey}`;
  const activeAttemptId = draftAttempt?.scope === attemptScope ? draftAttempt.id : null;
  const attemptModeKey = activeAttemptId ? buildAttemptModeKey(modeKey, activeAttemptId) : null;
  const dailyDraftKey = dailyAttemptId ? draftKey(test.slug, `daily:${dailyAttemptId}`) : null;
  const snapshotKey = draftKey(test.slug, `snapshot:${dailyAttemptId ? "daily:" + dailyAttemptId : modeKey}`);
  // Review annotations are already keyed by the server-issued, account-owned attempt ID.
  const dailyAnnotationKey = dailyAttemptId ? `onielts_review_annotations_v1:${dailyAttemptId}` : null;
  const [dailyLoadedKey, setDailyLoadedKey] = useState<string | null>(null);
  const draftReady = isPreview || Boolean(initialReviewAttempt) || (isDaily ? !dailyDraftKey || dailyLoadedKey === dailyDraftKey : Boolean(activeAttemptId));
  const scopedAnswers = useMemo(
    () => draftReady ? getScopedExamAnswers(scopedQuestions, answers) : {},
    [scopedQuestions, answers, draftReady]
  );
  const scopedAnsweredCount = Object.keys(scopedAnswers).length;

  useEffect(() => {
    if (isDaily || isPreview) return;
    const url = new URL(window.location.href);
    if (!url.pathname.startsWith("/tests/")) return;
    if (practiceMode === "full") {
      url.searchParams.delete("mode");
      url.searchParams.delete("part");
    } else {
      url.searchParams.set("mode", practiceMode);
      url.searchParams.set("part", String(effectiveSectionIdx + 1));
    }
    if (practiceMode === "group" && activeGroupEntry) {
      url.searchParams.set("group", activeGroupEntry.group.id);
    } else {
      url.searchParams.delete("group");
    }
    if (url.href !== window.location.href) window.history.replaceState(null, "", url);
  }, [isDaily, isPreview, practiceMode, effectiveSectionIdx, activeGroupEntry]);

  // Relevant passage resolution (Group Practice mode)
  const allPassageParagraphs = useMemo(
    () => splitPassageParagraphs(currentSection?.passage),
    [currentSection?.passage]
  );

  const passageResolution = useMemo(() => {
    if (
      practiceMode === "group" &&
      currentSection &&
      activeGroupEntry &&
      currentSection.passage
    ) {
      return inferRelevantPassageForGroup(
        currentSection,
        activeGroupEntry.group,
        activeGroupEntry.groupQuestions
      );
    }
    return {
      paragraphs: allPassageParagraphs,
      isFiltered: false,
      totalParagraphs: allPassageParagraphs.length,
      inferredFrom: "none" as const,
    };
  }, [practiceMode, currentSection, activeGroupEntry, allPassageParagraphs]);

  const renderedParagraphs =
    passageResolution.isFiltered && !showFullPassage
      ? passageResolution.paragraphs
      : allPassageParagraphs;

  // Subset grading summary when practicing a single Part or Question Group
  const subsetSummary = useMemo(() => {
    if (!graded || isDaily || practiceMode === "full") return null;
    return computeSubsetGradingSummary(
      graded,
      scopedQuestions.map((q) => q.id)
    );
  }, [graded, isDaily, practiceMode, scopedQuestions]);

  // Restore saved split-pane ratio from localStorage after mount (hydration-safe)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const rafId = window.requestAnimationFrame(() => {
      try {
        const stored = window.localStorage.getItem(SPLIT_RATIO_STORAGE_KEY);
        if (stored) {
          const parsed = Number.parseFloat(stored);
          if (Number.isFinite(parsed)) {
            setSplitRatio(clampSplitRatio(parsed));
          }
        }
      } catch {
        // Ignore storage errors
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const persistSplitRatio = useCallback((nextRatio: number) => {
    const clamped = clampSplitRatio(nextRatio);
    setSplitRatio(clamped);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(SPLIT_RATIO_STORAGE_KEY, String(clamped));
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  // Desktop split-pane drag handling
  useEffect(() => {
    if (!isDraggingSplit) return;

    const handlePointerMove = (e: PointerEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitRatio(clampSplitRatio(pct));
    };

    const handlePointerUp = () => {
      setIsDraggingSplit(false);
      setSplitRatio((curr) => {
        const clamped = clampSplitRatio(curr);
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem(SPLIT_RATIO_STORAGE_KEY, String(clamped));
          } catch {
            // Ignore
          }
        }
        return clamped;
      });
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };
  }, [isDraggingSplit]);

  // Focus Mode: body scroll lock + Escape (decoupled from Fullscreen API so iPad Safari
  // virtual keyboard / edge taps never auto-exit Focus Mode, and locked mode blocks Escape)
  useEffect(() => {
    if (!focusMode) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !notesOpen &&
        !isFocusLocked &&
        !activeExplanationQuestionId &&
        !document.querySelector('[aria-modal="true"]')
      ) {
        setFocusMode(false);
        if (typeof document !== "undefined" && document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [focusMode, notesOpen, isFocusLocked, activeExplanationQuestionId]);

  const toggleFocusMode = () => {
    if (isFocusLocked) {
      setLockHintSignal((n) => n + 1);
      return;
    }
    const next = !focusMode;
    setFocusMode(next);
    if (typeof document !== "undefined") {
      if (next) {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(() => {});
        } else {
          requestExamFullscreen();
        }
      } else {
        exitExamFullscreen();
      }
    }
  };

  const handleActivateFocusLock = () => {
    setIsFocusLocked(true);
    if (!focusMode) {
      setFocusMode(true);
    }
    requestExamFullscreen();
  };

  const handleReleaseFocusLock = () => {
    setIsFocusLocked(false);
  };

  // Wall-clock synchronized timer tick (prevents drift on backgrounded tabs/mobile sleep)
  const autoSubmittedRef = useRef(false);
  const startTrackedRef = useRef(false);
  useEffect(() => {
    if (isPreview || initialReviewAttempt || graded || startTrackedRef.current) return;
    startTrackedRef.current = true;
    return trackStartTest({ testSlug: test.slug, skill: test.skill, mode: isDaily ? "daily" : practiceMode, attemptKey: attemptModeKey ?? attemptScope });
  }, [isPreview, initialReviewAttempt, graded, test.slug, test.skill, isDaily, practiceMode, attemptModeKey, attemptScope]);
  useEffect(() => {
    if (!graded || isPreview) return;
    return trackViewResult({ testSlug: test.slug, skill: test.skill, bandScore: graded.bandScore, resultKey: initialReviewAttempt?.id ?? attemptModeKey ?? "latest" });
  }, [graded, isPreview, test.slug, test.skill, initialReviewAttempt?.id, attemptModeKey]);
  useEffect(() => {
    if (currentSection?.id) {
      activeSectionIdRef.current = currentSection.id;
    }
  }, [currentSection?.id]);

  useEffect(() => {
    if (graded || !draftReady) return;
    if (!isDaily && dialog) return;
    if (!isCountdown && isTimerPaused) return;
    let lastTickMs = Date.now();
    const syncClock = () => {
      const now = Date.now();
      if (isDaily && dailyDeadlineMsRef.current !== null) {
        const remaining = Math.max(
          0,
          Math.ceil((dailyDeadlineMsRef.current - now) / 1000)
        );
        const deltaSec = Math.floor((now - lastTickMs) / 1000);
        if (deltaSec > 0) {
          lastTickMs += deltaSec * 1000;
          const activeSecId = activeSectionIdRef.current;
          if (activeSecId) {
            sectionDurationsRef.current[activeSecId] =
              (sectionDurationsRef.current[activeSecId] ?? 0) + deltaSec;
          }
        }
        setSecondsLeft(remaining);
        return;
      }
      const deltaSec = Math.floor((now - lastTickMs) / 1000);
      if (deltaSec <= 0) return;
      lastTickMs += deltaSec * 1000;
      const activeSecId = activeSectionIdRef.current;
      if (activeSecId) {
        sectionDurationsRef.current[activeSecId] =
          (sectionDurationsRef.current[activeSecId] ?? 0) + deltaSec;
      }
      if (isCountdown) {
        setSecondsLeft((prev) => Math.max(0, prev - deltaSec));
      } else {
        setElapsedSeconds((prev) => prev + deltaSec);
      }
    };
    syncClock();
    const id = setInterval(syncClock, 1000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncClock();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [graded, dialog, draftReady, isCountdown, isTimerPaused, isDaily]);

  const restoreListeningAudio = useEffectEvent((saved: ExamDraftPayload | null, sectionIdx: number) => {
    const position = saved?.listeningAudio;
    const part = position && test.sections[position.part];
    if (!isListening || !position || !part || position.part !== sectionIdx) return;
    listeningTime.current = position.seconds;
    setInitialAudioTime(position.seconds);
  });

  const readScopedDraft = useEffectEvent((draft: ExamDraftPayload | null, key: string) =>
    scopeExamDraft(draft, test.slug, key, scopedQuestions)
  );
  const sanitizeRestoredAnswers = useEffectEvent((raw: Record<string, string>) =>
    sanitizeSingleUseDraftAnswers(test.sections, raw)
  );

  useEffect(() => {
    if (!isDaily || !dailyDraftKey || !dailyAnnotationKey || initialReviewAttempt) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = readScopedDraft(readLocalDraft(dailyDraftKey), "daily") ?? readScopedDraft(readLocalDraft(snapshotKey), "daily");
      restoreListeningAudio(saved, saved?.activeSectionIdx ?? 0);
      if (saved && hasMeaningfulDraftContent(saved)) {
        // Daily Exam is bound to a live server deadline: auto-restore saved answers without freezing the countdown.
        setActiveSectionIdx(Math.min(test.sections.length - 1, saved.activeSectionIdx));
        setQuestionId(saved.activeQuestionId ?? "");
        if (saved.mobilePane === "questions" || saved.activeQuestionId) {
          setMobilePane("questions");
        }
        setRestoredInfo({
          answeredCount: Object.keys(saved.answers).length,
          updatedAt: saved.updatedAt,
        });
      }
      setAnswers(sanitizeRestoredAnswers(saved?.answers ?? {}));
      setFlagged(saved?.flagged ?? {});
      setNotesText(saved?.notesText ?? "");
      setAnnotations(saved?.annotations ?? readAnnotationSnapshot(dailyAnnotationKey));
      setDailyLoadedKey(dailyDraftKey);
    });
    return () => { active = false; };
  }, [isDaily, dailyDraftKey, snapshotKey, dailyAnnotationKey, totalSeconds, test.sections.length, initialReviewAttempt]);

  // Hydrate saved review annotations on client after mount (hydration-safe)
  useEffect(() => {
    if (!initialReviewAttempt?.id || typeof window === "undefined") return;
    const rafId = window.requestAnimationFrame(() => {
      const saved = readAnnotationSnapshot(
        `onielts_review_annotations_v1:${initialReviewAttempt.id}`
      );
      if (saved.length > 0) {
        setAnnotations(saved);
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [initialReviewAttempt?.id]);

  // An existing local pointer resumes an attempt. Legacy drafts are copied once and retained.
  useEffect(() => {
    if (isDaily || isPreview || initialReviewAttempt) return;
    let cancelled = false;

    async function hydrateDraft() {
      const remembered = readActiveExamAttempt(ownedAttemptStorage, test.slug, modeKey);
      let attemptId = remembered ?? createExamAttemptId();
      let nextKey = buildAttemptModeKey(modeKey, attemptId);
      const sourceKey = remembered ? nextKey : modeKey;
      // A legacy browser pointer is only a lookup hint for the API, which checks ownership.
      const legacyHint = !remembered && draftOwnerId
        ? readActiveExamAttempt(browserAttemptStorage, test.slug, modeKey)
        : null;
      let remoteKey = legacyHint ? buildAttemptModeKey(modeKey, legacyHint) : sourceKey;
      let rawLocalDraft = readLocalDraft(draftKey(test.slug, sourceKey));
      if (!rawLocalDraft && !remembered && isAuthenticated && draftOwnerId && typeof window !== "undefined") {
        // Seamlessly migrate any Part 1 guest trial draft after the learner signs in to submit.
        for (const guestOwner of [undefined, "guest"] as const) {
          const guestAttemptStorage = {
            getItem: (key: string) => browserAttemptStorage.getItem(scopeExamStorageKey(guestOwner, key)),
            setItem: (key: string, value: string) => browserAttemptStorage.setItem(scopeExamStorageKey(guestOwner, key), value),
          };
          const guestRemembered = readActiveExamAttempt(guestAttemptStorage, test.slug, modeKey);
          const candidateKeys = [
            ...(guestRemembered ? [buildAttemptModeKey(modeKey, guestRemembered)] : []),
            modeKey,
          ];
          for (const candidateModeKey of candidateKeys) {
            const storageKey = scopeExamStorageKey(guestOwner, buildDraftStorageKey(test.slug, candidateModeKey));
            const candidate = readLocalDraft(storageKey);
            if (candidate && hasMeaningfulDraftContent(candidate)) {
              rawLocalDraft = { ...candidate, modeKey: sourceKey };
              try {
                window.localStorage.removeItem(storageKey);
              } catch {
                // Ignore storage restrictions
              }
              break;
            }
          }
          if (rawLocalDraft) break;
        }
      }
      let rawRemoteDraft: ExamDraftPayload | null = null;

      if (isAuthenticated && draftOwnerId && serverDraftTableReadyRef.current) {
        try {
          const qs = new URLSearchParams({
            testSlug: test.slug,
            modeKey: remoteKey,
          });
          const res = await fetch(`/api/tests/draft?${qs.toString()}`, {
            cache: "no-store",
            headers: { [EXAM_DRAFT_OWNER_HEADER]: draftOwnerId },
          });
          if (res.ok) {
            const data = (await res.json().catch(() => null)) as {
              draft?: ExamDraftPayload | null;
              tableReady?: boolean;
            } | null;
            if (data?.tableReady === false) {
              serverDraftTableReadyRef.current = false;
            } else if (data?.draft) {
              rawRemoteDraft = data.draft;
            }
          }
        } catch {
          // Offline or transient network error — fall back cleanly to localDraft
        }
      } else {
        // Yield once so state updates happen asynchronously after effect registration
        await Promise.resolve();
      }

      if (cancelled) return;

      // Cross-device recovery (MASTER-013): adopt server attemptId when base scope matched latest attempt draft
      if (!remembered && typeof rawRemoteDraft?.modeKey === "string" && rawRemoteDraft.modeKey.startsWith(`${modeKey}:`)) {
        const recoveredAttemptId = rawRemoteDraft.modeKey.slice(modeKey.length + 1);
        if (recoveredAttemptId) { attemptId = recoveredAttemptId; nextKey = rawRemoteDraft.modeKey; remoteKey = rawRemoteDraft.modeKey; }
      }

      const localDraft = readScopedDraft(rawLocalDraft, sourceKey);
      const remoteDraft = readScopedDraft(rawRemoteDraft, remoteKey);
      const remoteIsNewer = remoteDraft?.revision !== undefined && localDraft &&
        remoteDraft.revision > (localDraft.revision ?? 0);
      // When another tab saved first, keep differing local edits in a separate attempt
      // unless the learner explicitly decides to leave them behind.
      const hasConflict = Boolean(remoteIsNewer && localDraft && remoteDraft &&
        (localDraft.notesText !== remoteDraft.notesText ||
          JSON.stringify(localDraft.answers) !== JSON.stringify(remoteDraft.answers) ||
          JSON.stringify(localDraft.flagged) !== JSON.stringify(remoteDraft.flagged) ||
          JSON.stringify(localDraft.annotations) !== JSON.stringify(remoteDraft.annotations)));
      const baseRevision = remoteKey === nextKey
        ? (hasConflict ? localDraft?.revision : remoteDraft?.revision ?? localDraft?.revision) ?? 0
        : 0;
      revisionRef.current = { key: nextKey, value: baseRevision, conflict: hasConflict };
      const merged = (remoteIsNewer ? (hasConflict ? localDraft : remoteDraft) : mergeDraftSnapshots(localDraft, remoteDraft, { keepEmpty: Boolean(remembered) }))
        ?? readScopedDraft(readLocalDraft(snapshotKey), modeKey);
      if (merged || rawLocalDraft || rawRemoteDraft) {
        const clean = merged ?? localDraft ?? remoteDraft;
        if (clean) writeLocalDraft(draftKey(test.slug, nextKey), { ...clean, modeKey: nextKey, revision: baseRevision });
      }
      rememberActiveExamAttempt(ownedAttemptStorage, test.slug, modeKey, attemptId);
      discarded.current = false;
      const restoredQuestionId = merged?.activeQuestionId ?? localDraft?.activeQuestionId ?? "";
      const restoredMobilePane = merged?.mobilePane ?? localDraft?.mobilePane;
      setQuestionId(restoredQuestionId);
      if (merged) {
        restoreListeningAudio(localDraft ?? merged, merged.activeSectionIdx);
        if (hasMeaningfulDraftContent(merged) || merged.timerSeconds !== (isCountdown ? totalSeconds : 0)) setDialog("restore");
        if (restoredMobilePane === "questions" || (!restoredMobilePane && Boolean(restoredQuestionId))) {
          setMobilePane("questions");
        } else if (restoredMobilePane === "passage") {
          setMobilePane("passage");
        }
        setAnswers(sanitizeRestoredAnswers(merged.answers));
        setFlagged(merged.flagged);
        setAnnotations(merged.annotations ?? []);
        setAnnotationHistory([]);
        setNotesText(merged.notesText ?? "");
        if (isCountdown) {
          if (merged.timerSeconds >= 0 && merged.timerSeconds <= totalSeconds) {
            setSecondsLeft(merged.timerSeconds);
          } else {
            setSecondsLeft(totalSeconds);
          }
        } else {
          setElapsedSeconds(Math.max(0, merged.timerSeconds));
          setIsTimerPaused((merged.timerPaused ?? localDraft?.timerPaused) === true);
        }
        if (
          practiceMode === "full" &&
          merged.activeSectionIdx >= 0 &&
          merged.activeSectionIdx < test.sections.length
        ) {
          setActiveSectionIdx(merged.activeSectionIdx);
        }
        setRestoredInfo({
          answeredCount: Object.keys(merged.answers).length,
          updatedAt: merged.updatedAt,
        });
        setSaveStatus(hasConflict ? "conflict" : remoteDraft && merged === remoteDraft ? "synced" : "local");
      } else {
        setAnswers({});
        setFlagged({});
        setAnnotations([]);
        setAnnotationHistory([]);
        setNotesText("");
        setSecondsLeft(totalSeconds);
        setElapsedSeconds(0);
        setIsTimerPaused(false);
        setRestoredInfo(null);
        setSaveStatus("idle");
      }

      lastServerPayloadHashRef.current = "";
      setDraftAttempt({ scope: attemptScope, id: attemptId });
    }

    void hydrateDraft();

    return () => {
      cancelled = true;
    };
  }, [
    isDaily,
    isPreview,
    attemptScope,
    ownedAttemptStorage,
    draftKey,
    draftOwnerId,
    snapshotKey,
    isAuthenticated,
    test.slug,
    test.sections.length,
    modeKey,
    isCountdown,
    totalSeconds,
    practiceMode,
    initialReviewAttempt,
  ]);

  // Build current draft snapshot
  const buildCurrentDraftPayload = useCallback((): ExamDraftPayload => {
    return {
      testSlug: test.slug,
      modeKey: attemptModeKey ?? modeKey,
      listeningAudio: isListening && practiceMode === "full" ? { part: effectiveSectionIdx, seconds: listeningTime.current } : undefined,
      activeQuestionId: questionId,
      mobilePane,
      timerPaused: isTimerPaused,
      answers: scopedAnswers,
      flagged,
      annotations,
      notesText,
      timerSeconds: isCountdown ? secondsLeft : elapsedSeconds,
      activeSectionIdx: effectiveSectionIdx,
      updatedAt: new Date().toISOString(),
    };
  }, [
    test.slug,
    isListening,
    practiceMode,
    attemptModeKey,
    modeKey,
    scopedAnswers,
    questionId,
    mobilePane,
    isTimerPaused,
    flagged,
    annotations,
    notesText,
    isCountdown,
    secondsLeft,
    elapsedSeconds,
    effectiveSectionIdx,
  ]);

  // MASTER-112: Memoize draftSignature so idle timer ticks never re-serialize JSON every second
  const draftSignature = useMemo(
    () => JSON.stringify({ attemptScope, scopedAnswers, flagged, annotations, notesText, effectiveSectionIdx, questionId, mobilePane, isTimerPaused }),
    [attemptScope, scopedAnswers, flagged, annotations, notesText, effectiveSectionIdx, questionId, mobilePane, isTimerPaused]
  );
  const savedAttemptKeyRef = useRef<string | null>(null);
  const persistCurrentLocalDraft = useCallback(() => {
    if (discarded.current || dialog || isPreview || graded || !draftReady) return false;
    const key = isDaily ? dailyDraftKey : attemptModeKey ? draftKey(test.slug, attemptModeKey) : null;
    if (!key) return false;
    const payload = buildCurrentDraftPayload();
    // Preserve explicit clears after a draft has previously been saved.
    if (!hasMeaningfulDraftContent(payload) && payload.timerSeconds === (isCountdown ? totalSeconds : 0) && !payload.activeQuestionId && !readLocalDraft(key)) return false;
    const revision = revisionRef.current;
    const isDirty = `${payload.modeKey}:${draftSignature}` !== lastServerPayloadHashRef.current;
    if (
      !writeLocalDraft(key, {
        ...payload,
        revision: revision?.key === payload.modeKey ? revision.value : undefined,
        dirtySinceLastSync: isDirty,
      })
    ) {
      return false;
    }
    if (!isDaily && isAuthenticated && hasMeaningfulDraftContent(payload)) {
      rememberStudy(draftOwnerId, {
        skill: isListening ? "listening" : "reading", slug: test.slug, title: (isEn ? test.title_en : test.title_vi) || test.slug,
        mode: practiceMode, section: effectiveSectionIdx, group: activeGroupEntry?.group.id,
      });
    }
    if (isDaily && dailyAnnotationKey) writeAnnotationSnapshot(dailyAnnotationKey, payload.annotations);
    return true;
  }, [dialog, isCountdown, totalSeconds, attemptModeKey, dailyDraftKey, dailyAnnotationKey, draftReady, draftKey, isDaily, isPreview, graded, buildCurrentDraftPayload, draftSignature,
    test.slug, test.title_en, test.title_vi, isAuthenticated, draftOwnerId, isListening, isEn, practiceMode,
    effectiveSectionIdx, activeGroupEntry?.group.id]);

  const saveLocal = useEffectEvent(() => {
    if (persistCurrentLocalDraft()) setSaveStatus((prev) => prev === "idle" ? "local" : prev);
  });
  const flushOnPageHide = useEffectEvent(persistCurrentLocalDraft);

  useEffect(() => {
    if (isPreview || graded || !draftReady || (!attemptModeKey && !dailyDraftKey)) return;
    const flush = () => flushOnPageHide();
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [isPreview, graded, attemptModeKey, dailyDraftKey, draftReady]);

  useEffect(() => {
    if (isPreview || graded || !draftReady || (!attemptModeKey && !dailyDraftKey)) return;
    const timer = window.setTimeout(() => saveLocal(), 400);
    return () => window.clearTimeout(timer);
  }, [isPreview, graded, attemptModeKey, dailyDraftKey, draftReady, draftSignature]);

  useEffect(() => {
    if (draftReady && !dialog && !graded) flushOnPageHide();
  }, [questionId, effectiveSectionIdx, draftReady, dialog, graded, isTimerPaused]);

  // MASTER-106 & 112: Sync draft on reconnect instead of 5s idle localStorage polling
  useEffect(() => {
    if (!draftReady || dialog || graded || isPreview) return;
    const onOnline = () => { flushOnPageHide(); setOnlineSyncTick((n) => n + 1); };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [draftReady, dialog, graded, isPreview]);

  const latestDraft = useEffectEvent(buildCurrentDraftPayload);
  useEffect(() => {
    if (dialog || isDaily || isPreview || graded || !isAuthenticated || !draftOwnerId || !attemptModeKey) return;
    if (!serverDraftTableReadyRef.current) return;
    const signature = `${attemptModeKey}:${draftSignature}`;
    if (signature === lastServerPayloadHashRef.current) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const payload = latestDraft();
      if (payload.modeKey !== attemptModeKey) return;
      if (!hasMeaningfulDraftContent(payload) && savedAttemptKeyRef.current !== attemptModeKey &&
          !readLocalDraft(draftKey(payload.testSlug, attemptModeKey))) return;
      serverDraftQueueRef.current = serverDraftQueueRef.current.then(async () => {
        const revision = revisionRef.current;
        if (cancelled || !serverDraftTableReadyRef.current || revision?.key !== attemptModeKey || revision.conflict) return;
        setSaveStatus("saving");
        try {
          const res = await fetch("/api/tests/draft", {
            method: "PUT",
            headers: { "Content-Type": "application/json", [EXAM_DRAFT_OWNER_HEADER]: draftOwnerId },
            body: JSON.stringify({ ...payload, revision: revision.value }),
          });
          const data = await res.json().catch(() => null);
          if (revisionRef.current !== revision) return;
          if (res.status === 409 && data?.conflict) {
            revision.conflict = true;
            writeLocalDraft(draftKey(payload.testSlug, `conflict:${attemptModeKey}`), { ...payload, revision: revision.value });
            setSaveStatus("conflict");
            return;
          }
          if (res.ok && data?.saved && Number.isInteger(data.revision)) {
            revision.value = data.revision;
            writeLocalDraft(draftKey(payload.testSlug, attemptModeKey), {
              ...payload,
              revision: data.revision,
              dirtySinceLastSync: false,
            });
          }
          if (cancelled) return;
          if (data?.tableReady === false) serverDraftTableReadyRef.current = false;
          if (data?.saved) {
            savedAttemptKeyRef.current = attemptModeKey;
            lastServerPayloadHashRef.current = signature;
          }
          setSaveStatus(data?.saved ? "synced" : "local");
        } catch {
          if (!cancelled) setSaveStatus("local");
        }
      });
    }, 6000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [dialog, isDaily, isPreview, graded, isAuthenticated, attemptModeKey, draftSignature, draftKey, draftOwnerId, onlineSyncTick]);

  // Persist review-time annotations whenever the learner adds/edits/deletes highlights after submit
  useEffect(() => {
    if (!graded || isPreview || !submittedAttemptId) return;
    writeAnnotationSnapshot(`onielts_review_annotations_v1:${submittedAttemptId}`, annotations);
  }, [graded, isPreview, submittedAttemptId, annotations]);

  // Warn via beforeunload & in-app leave dialog when an unsubmitted exam has active progress.
  // Focusing a question alone (questionId !== "") is intentionally excluded so first touch never shifts layout or triggers leave guards.
  const hasUnsavedWork =
    !isPreview &&
    !graded &&
    dialog !== "restore" && draftReady &&
    (effectiveSectionIdx !== safeInitialSectionIdx || Object.values(flagged).some(Boolean) || scopedAnsweredCount > 0 ||
      notesText.trim().length > 0 ||
      annotations.length > 0);
  const shouldGuardLeave =
    isFocusLocked ||
    (!isPreview &&
      !graded &&
      draftReady &&
      dialog !== "restore" &&
      (hasUnsavedWork || isDaily || submitting || (isListening && practiceMode === "full" && listeningStarted)));
  const focusLock = useFocusLock({
    isLocked: isFocusLocked,
    focusMode,
    isEn,
    onBeforeUnloadFlush: persistCurrentLocalDraft,
  });
  const leaveGuard = useExamLeaveGuard({
    enabled: shouldGuardLeave,
    onBeforeLeave: () => {
      persistCurrentLocalDraft();
      if (audioRef.current) {
        audioRef.current.pause();
      }
      const listeningAudio = listeningAudioRef.current?.querySelector("audio");
      listeningAudio?.pause();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    },
  });

  // Cleanup TTS and annotation flash timer on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      if (flashTimerRef.current) {
        window.clearTimeout(flashTimerRef.current);
      }
      if (evidenceTimerRef.current) {
        window.clearTimeout(evidenceTimerRef.current);
      }
    };
  }, []);

  // GĐ4 Annotation CRUD & Undo stack (works in both Exam Mode and Review Mode)
  const handleAddAnnotations = useCallback(
    (items: ExamTextAnnotation[]) => {
      if (!draftReady || items.length === 0) return;
      setAnnotationHistory((hist) => pushAnnotationHistory(hist, annotations));
      setAnnotations(applyAnnotationsBatch(annotations, items));
    },
    [annotations, draftReady]
  );

  const handleUpdateAnnotation = useCallback(
    (id: string, patch: { color?: ExamAnnotationColor; note?: string | null }) => {
      setAnnotationHistory((hist) => pushAnnotationHistory(hist, annotations));
      setAnnotations(updateAnnotationById(annotations, id, patch));
    },
    [annotations]
  );

  const handleDeleteAnnotation = useCallback(
    (id: string) => {
      setAnnotationHistory((hist) => pushAnnotationHistory(hist, annotations));
      setAnnotations(removeAnnotationById(annotations, id));
    },
    [annotations]
  );

  const handleClearAllAnnotations = useCallback(() => {
    if (annotations.length === 0) return;
    setAnnotationHistory((hist) => pushAnnotationHistory(hist, annotations));
    setAnnotations(clearAnnotations(annotations));
  }, [annotations]);

  const handleUndoAnnotation = useCallback(() => {
    const { previous, nextHistory } = popAnnotationHistory(annotationHistory);
    if (!previous) return;
    setAnnotationHistory(nextHistory);
    setAnnotations(previous);
  }, [annotationHistory]);

  // Global Ctrl/Cmd+Z undo shortcut for annotations (never hijacks text inputs/textareas)
  useEffect(() => {
    if (annotationHistory.length === 0 || typeof window === "undefined") return;
    const handleUndoShortcut = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== "z") return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          active.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      handleUndoAnnotation();
    };
    window.addEventListener("keydown", handleUndoShortcut);
    return () => window.removeEventListener("keydown", handleUndoShortcut);
  }, [annotationHistory.length, handleUndoAnnotation]);

  // Sync playbackRate on HTML5 audio element
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = audioRate;
    }
  }, [audioRate, effectiveSectionIdx]);

  const stopAllAudio = () => {
    listeningAudioRef.current?.querySelector("audio")?.pause();
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setMp3Playing(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlayingTts(false);
  };

  const buildGuestSectionUnlockCopy = (targetPartNumber?: number) => {
    const unit =
      test.skill === "listening"
        ? "Part"
        : test.module === "general"
        ? "Section"
        : "Passage";
    const totalSections = Math.max(2, test.sections.length);
    const remainingRange =
      totalSections > 2 ? `${unit} 2–${totalSections}` : `${unit} 2`;
    const targetLabel =
      targetPartNumber && targetPartNumber > 1
        ? `${unit} ${targetPartNumber}`
        : remainingRange;
    return {
      title: isEn
        ? `Sign in free to unlock ${targetLabel}`
        : `Đăng nhập miễn phí để mở khóa ${targetLabel}`,
      description: isEn
        ? `You're trying ${unit} 1 as a guest. Sign in quickly with Google or Email (10 seconds, 100% free) to unlock ${remainingRange}, full timed tests, and save your Band score history.`
        : `Bạn đang làm thử miễn phí ${unit} 1. Đăng nhập nhanh bằng Google hoặc Email (mất 10 giây, miễn phí 100%) để mở khóa ${remainingRange}, thi đủ đề và lưu lịch sử điểm Band.`,
      continueLabel: isEn ? `Keep trying ${unit} 1` : `Tiếp tục làm ${unit} 1`,
    };
  };

  const switchSection = (
    nextIdx: number,
    continuePlayback = false,
    preserveQuestionId?: string,
  ): boolean => {
    if (submitting && practiceMode === "part") return false;
    if (nextIdx === activeSectionIdx || nextIdx < 0 || nextIdx >= test.sections.length) return false;
    if (!isAuthenticated && !isPreview && !isDaily && nextIdx > 0) {
      persistCurrentLocalDraft();
      setGuestLoginModal({
        open: true,
        loginHref: `/auth?next=${encodeURIComponent(`/tests/${test.slug}?mode=part&part=${nextIdx + 1}`)}`,
        ...buildGuestSectionUnlockCopy(nextIdx + 1),
      });
      return false;
    }
    setActiveEvidenceQuestion(null);
    setActiveExplanationQuestionId(null);
    if (practiceMode === "part") {
      persistCurrentLocalDraft();
      setDraftAttempt(null);
      setGraded(null);
      setReviewFilter("all");
      setSubmitError("");
    }
    if (isListening) {
      const audio = listeningAudioRef.current?.querySelector("audio");
      const wasPlaying = Boolean(audio && !audio.paused && !audio.ended);
      setAdvancePlayback(!graded && (continuePlayback || wasPlaying));
      setInitialAudioTime(0);
      listeningTime.current = 0;
    }
    stopAllAudio();
    setListeningEvidence(undefined);
    setTranscriptJump(undefined);
    setMp3Time(0);
    setMp3Duration(0);
    setActiveAudioParagraph(0);
    setQuestionId(preserveQuestionId ?? "");
    setActiveSectionIdx(nextIdx);
    return true;
  };

  const onSectionShortcut = useEffectEvent((delta: -1 | 1) => {
    if (practiceMode === "group" || test.sections.length <= 1) return;
    const nextIdx = effectiveSectionIdx + delta;
    if (nextIdx >= 0 && nextIdx < test.sections.length) {
      switchSection(nextIdx);
    }
  });

  // Alt+Left / Alt+Right quick Passage / Part switching (never hijacks inputs)
  useEffect(() => {
    if (typeof window === "undefined" || test.sections.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          active.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      onSectionShortcut(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [test.sections.length]);

  const handleChangePracticeMode = (nextMode: ExamPracticeMode) => {
    if (isDaily || submitting || isFocusLocked || nextMode === practiceMode) return;
    if (!isAuthenticated && !isPreview && nextMode !== "part") {
      persistCurrentLocalDraft();
      setGuestLoginModal({
        open: true,
        loginHref: `/auth?next=${encodeURIComponent(`/tests/${test.slug}`)}`,
        ...buildGuestSectionUnlockCopy(),
      });
      return;
    }
    persistCurrentLocalDraft();
    if (!isPreview) setDraftAttempt(null);
    stopAllAudio();
    if (isListening) {
      setAdvancePlayback(false);
      setInitialAudioTime(0);
      listeningTime.current = 0;
      setListeningEvidence(undefined);
      setTranscriptJump(undefined);
    }
    setMp3Time(0);
    setMp3Duration(0);
    setActiveAudioParagraph(0);
    setActiveExplanationQuestionId(null);
    setGraded(null);
    setReviewFilter("all");
    setSubmitError("");
    setShowFullPassage(false);
    if (nextMode === "group" && (isListening || !activeGroupId) && allGroupEntries[0]) {
      const entry = isListening ? currentSectionGroups[0] ?? allGroupEntries[0] : allGroupEntries[0];
      setActiveGroupId(entry.group.id);
    }
    setPracticeMode(nextMode);
  };

  const handleSelectGroup = (nextGroupId: string) => {
    if (submitting || nextGroupId === activeGroupId) return;
    const targetEntry = allGroupEntries.find((entry) => entry.group.id === nextGroupId);
    if (!isAuthenticated && !isPreview && !isDaily && targetEntry && targetEntry.sectionIdx > 0) {
      persistCurrentLocalDraft();
      setGuestLoginModal({
        open: true,
        loginHref: `/auth?next=${encodeURIComponent(
          `/tests/${test.slug}?mode=group&part=${targetEntry.sectionIdx + 1}&group=${targetEntry.group.id}`
        )}`,
        ...buildGuestSectionUnlockCopy(targetEntry.sectionIdx + 1),
      });
      return;
    }
    persistCurrentLocalDraft();
    if (!isPreview) setDraftAttempt(null);
    if (isListening) {
      const audio = listeningAudioRef.current?.querySelector("audio");
      setAdvancePlayback(Boolean(!graded && audio && !audio.paused && !audio.ended));
      setInitialAudioTime(0);
      listeningTime.current = 0;
      setListeningEvidence(undefined);
      setTranscriptJump(undefined);
    }
    stopAllAudio();
    setMp3Time(0);
    setMp3Duration(0);
    setActiveAudioParagraph(0);
    setActiveExplanationQuestionId(null);
    setGraded(null);
    setReviewFilter("all");
    setSubmitError("");
    setShowFullPassage(false);
    setActiveGroupId(nextGroupId);
  };

  const startNextAttempt = (activate: boolean) => {
    if (isDaily || isPreview) return;
    const nextId = createExamAttemptId();
    rememberActiveExamAttempt(ownedAttemptStorage, test.slug, modeKey, nextId);
    if (activate) {
      revisionRef.current = { key: buildAttemptModeKey(modeKey, nextId), value: 0 };
      setDraftAttempt({ scope: attemptScope, id: nextId });
    }
  };

  const clearDraft = () => {
    discarded.current = true;
    const key = dailyDraftKey ?? (attemptModeKey && draftKey(test.slug, attemptModeKey));
    try {
      if (key) localStorage.removeItem(key);
      if (!isDaily && !isPreview) localStorage.removeItem(draftKey(test.slug, modeKey));
    } catch { /* Storage unavailable */ }
    if (!isPreview && isAuthenticated && draftOwnerId && attemptModeKey && !isDaily) {
      const query = new URLSearchParams({ testSlug: test.slug, modeKey: attemptModeKey });
      const revision = revisionRef.current;
      serverDraftQueueRef.current = serverDraftQueueRef.current.then(async () => {
        if (revision?.key !== attemptModeKey || revision.conflict) return;
        query.set("revision", String(revision.value));
        await fetch(`/api/tests/draft?${query}`, {
          method: "DELETE",
          headers: { [EXAM_DRAFT_OWNER_HEADER]: draftOwnerId },
        });
      }).catch(() => {});
    }
  };
  useEffect(() => {
    if (!graded && !dialog && !submitting) discarded.current = false;
  }, [activeAttemptId, graded, dialog, submitting]);

  const handleResetSession = () => setDialog("retake");
  const resetSession = () => {
    if (submitting || !draftReady) return;
    stopAllAudio();
    try { localStorage.removeItem(snapshotKey); } catch { /* Storage unavailable */ }
    if (dailyAnnotationKey) writeAnnotationSnapshot(dailyAnnotationKey, []);
    setInitialAudioTime(0);
    listeningTime.current = 0;
    setListeningStarted(false);
    setAdvancePlayback(false);
    setAudioEpoch(epoch => epoch + 1);
    setListeningEvidence(undefined);
    setTranscriptJump(undefined);
    clearDraft();
    startNextAttempt(true);
    setQuestionId("");
    if (practiceMode === "full") setActiveSectionIdx(0);
    setShowScript(false);
    setResultSummaryCollapsed(true);
    setNotesOpen(false);
    setEvidenceHighlight(null);
    setActiveEvidenceQuestion(null);
    setActiveExplanationQuestionId(null);
    setIsFocusLocked(false);
    setPenMode(false);
    focusLock.resetDistractionCount();
    setDialog(null);

    setAnswers({});
    setFlagged({});
    setAnnotations([]);
    setNotesText("");
    setAnnotationHistory([]);
    if (isDaily && dailyDeadlineMsRef.current !== null) {
      setSecondsLeft(Math.max(0, Math.ceil((dailyDeadlineMsRef.current - Date.now()) / 1000)));
    } else {
      setSecondsLeft(totalSeconds);
    }
    setElapsedSeconds(0);
    setIsTimerPaused(false);
    setGraded(null);
    setSubmittedAttemptId(null);
    setReviewFilter("all");
    setSubmitError("");
    setRestoredInfo(null);
    setSaveStatus("idle");
    if (typeof window !== "undefined" && !isDaily && !isPreview) {
      const url = new URL(window.location.href);
      if (url.searchParams.has("attemptId")) {
        url.searchParams.delete("attemptId");
        window.history.replaceState(null, "", url.pathname + url.search);
      }
    }
  };

  const handleJumpToAnnotation = (ann: ExamTextAnnotation) => {
    const isTranscript = ann.sectionId.endsWith("::transcript");
    const baseSectionId = isTranscript
      ? ann.sectionId.slice(0, -"::transcript".length)
      : ann.sectionId.split("::questions:")[0];
    const targetSecIdx = test.sections.findIndex((s) => s.id === baseSectionId);

    if (isTranscript) {
      setShowScript(true);
    }
    if (targetSecIdx >= 0 && targetSecIdx !== effectiveSectionIdx && practiceMode !== "group") {
      switchSection(targetSecIdx);
    }
    if (passageResolution.isFiltered && !showFullPassage) {
      setShowFullPassage(true);
    }
    setMobilePane(ann.sectionId.includes("::questions:") ? "questions" : "passage");
    setNotesOpen(false);

    if (flashTimerRef.current) {
      window.clearTimeout(flashTimerRef.current);
    }
    setFlashedAnnotationId(ann.id);

    window.setTimeout(() => {
      const markEl = document.querySelector<HTMLElement>(
        `mark[data-annotation-id="${CSS.escape(ann.id)}"]`
      );
      const scopedBlock = document.querySelector<HTMLElement>(
        `[data-section-id="${CSS.escape(ann.sectionId)}"] [data-annotation-block="${ann.paragraphIndex}"]`
      );
      (markEl ?? scopedBlock)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 90);

    flashTimerRef.current = window.setTimeout(() => {
      setFlashedAnnotationId(null);
    }, 1900);
  };

  const audioParagraphs = useMemo(() => {
    const raw = currentSection?.audioScript ?? "";
    return raw
      .split(/\n\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [currentSection]);

  const audioPassageParagraphs = useMemo(
    () =>
      audioParagraphs.map((text, index) => ({
        index,
        text,
      })),
    [audioParagraphs]
  );

  const sectionEvidenceSpans = useMemo(() => {
    if (!graded || !currentSection) return [];
    const targetParagraphs = currentSection.passage
      ? allPassageParagraphs
      : audioPassageParagraphs;
    if (targetParagraphs.length === 0) return [];
    const promptById = new Map(currentSection.questions.map((q) => [q.id, q.prompt]));
    const sectionQIds = new Set(currentSection.questions.map((q) => q.id));
    const sectionDetails = graded.details
      .filter((d) => sectionQIds.has(d.questionId))
      .map((d) => ({
        ...d,
        prompt: promptById.get(d.questionId),
      }));
    return resolvePassageEvidenceSpans(targetParagraphs, sectionDetails);
  }, [graded, currentSection, allPassageParagraphs, audioPassageParagraphs]);

  const matchedEvidenceQuestionIds = useMemo(
    () =>
      new Set(
        sectionEvidenceSpans
          .filter((s) => s.matchedBy === "quote" || s.matchedBy === "quote_fuzzy")
          .map((s) => s.questionId)
      ),
    [sectionEvidenceSpans]
  );

  const handleClickEvidenceBadge = (questionNumber: number, questionId: string) => {
    setActiveEvidenceQuestion(questionNumber);
    setMobilePane("questions");
    window.setTimeout(() => {
      document
        .getElementById(`question-card-${questionId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
  };

  const handleLocateEvidence = (
    detail: QuestionGradeDetail,
    options?: { switchMobilePane?: boolean }
  ) => {
    const shouldSwitchMobilePane = options?.switchMobilePane ?? true;
    const ownerSectionIdx = test.sections.findIndex((sec) =>
      sec.questions.some((q) => q.id === detail.questionId)
    );
    if (ownerSectionIdx >= 0 && ownerSectionIdx !== effectiveSectionIdx) {
      const targetSec = test.sections[ownerSectionIdx];
      switchSection(ownerSectionIdx);
      setActiveEvidenceQuestion(detail.number);
      if (shouldSwitchMobilePane) setMobilePane("passage");
      if (evidenceTimerRef.current) {
        window.clearTimeout(evidenceTimerRef.current);
      }
      setEvidenceHighlight(null);
      window.setTimeout(() => {
        const badgeEl = document.querySelector<HTMLElement>(
          `[data-section-id="${CSS.escape(targetSec.id)}"] [data-evidence-badge="${detail.number}"]`
        );
        badgeEl?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 160);
      return;
    }

    if (!currentSection) return;
    const isReadingPassage = Boolean(currentSection.passage);
    const targetParagraphs = isReadingPassage
      ? allPassageParagraphs
      : audioPassageParagraphs;
    if (targetParagraphs.length === 0) return;

    const targetSectionId = isReadingPassage
      ? currentSection.id
      : `${currentSection.id}::transcript`;

    setActiveEvidenceQuestion(detail.number);

    const matchedSpan = sectionEvidenceSpans.find(
      (s) => s.questionId === detail.questionId
    );
    if (matchedSpan) {
      if (isReadingPassage && passageResolution.isFiltered && !showFullPassage) {
        const visibleIndices = new Set(passageResolution.paragraphs.map((p) => p.index));
        if (!visibleIndices.has(matchedSpan.paragraphIndex)) {
          setShowFullPassage(true);
        }
      }
      if (!isReadingPassage) {
        setShowScript(true);
      }
      if (shouldSwitchMobilePane) setMobilePane("passage");
      if (evidenceTimerRef.current) {
        window.clearTimeout(evidenceTimerRef.current);
      }
      setEvidenceHighlight(null);

      window.setTimeout(() => {
        const badgeEl = document.querySelector<HTMLElement>(
          `[data-section-id="${CSS.escape(targetSectionId)}"] [data-evidence-badge="${detail.number}"]`
        );
        const paraEl = document.querySelector<HTMLElement>(
          `[data-section-id="${CSS.escape(targetSectionId)}"] [data-paragraph-index="${matchedSpan.paragraphIndex}"]`
        );
        (badgeEl ?? paraEl)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 90);
      return;
    }

    const located = locateEvidenceParagraph(
      targetParagraphs,
      detail.sectionRef,
      detail.acceptedAnswers
    );
    if (!located) {
      if (shouldSwitchMobilePane) setMobilePane("passage");
      return;
    }
    const targetIdx = located.paragraphIndex;

    if (isReadingPassage && passageResolution.isFiltered && !showFullPassage) {
      setShowFullPassage(true);
    }
    if (!isReadingPassage) {
      setShowScript(true);
    }
    if (shouldSwitchMobilePane) setMobilePane("passage");

    const badgeLabel = isEn
      ? `Evidence · Q${detail.number}${detail.sectionRef ? ` (${detail.sectionRef})` : ""}`
      : `Đoạn chứa đáp án · Câu ${detail.number}${detail.sectionRef ? ` (${detail.sectionRef})` : ""}`;

    if (evidenceTimerRef.current) {
      window.clearTimeout(evidenceTimerRef.current);
    }
    setEvidenceHighlight({
      sectionId: targetSectionId,
      paragraphIndex: targetIdx,
      label: badgeLabel,
    });

    window.setTimeout(() => {
      const targetEl = document.querySelector<HTMLElement>(
        `[data-section-id="${CSS.escape(targetSectionId)}"] [data-paragraph-index="${targetIdx}"]`
      );
      targetEl?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 90);

    evidenceTimerRef.current = window.setTimeout(() => {
      setEvidenceHighlight(null);
    }, 4200);
  };

  const toggleMp3Play = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.playbackRate = audioRate;
      try { await el.play(); setMp3Playing(true); } catch { setMp3Playing(false); }
    } else { el.pause(); setMp3Playing(false); }
  };
  const restartMp3 = async () => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0; el.playbackRate = audioRate;
    try { await el.play(); setMp3Playing(true); } catch { setMp3Playing(false); }
  };

  const playTtsFrom = (startIdx: number) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    if (startIdx >= audioParagraphs.length) {
      setIsPlayingTts(false);
      return;
    }
    setIsPlayingTts(true);
    setActiveAudioParagraph(startIdx);

    const speakStep = (idx: number) => {
      if (idx >= audioParagraphs.length) {
        setIsPlayingTts(false);
        return;
      }
      setActiveAudioParagraph(idx);
      const utter = new SpeechSynthesisUtterance(audioParagraphs[idx]);
      utter.lang = "en-GB";
      utter.rate = audioRate;
      utter.onend = () => speakStep(idx + 1);
      utter.onerror = () => setIsPlayingTts(false);
      window.speechSynthesis.speak(utter);
    };
    speakStep(startIdx);
  };

  const openGuestSubmitModal = () => {
    persistCurrentLocalDraft();
    stopAllAudio();
    const returnUrl =
      typeof window !== "undefined"
        ? `${window.location.pathname}${window.location.search}`
        : `/tests/${test.slug}?mode=part&part=1`;
    const unit =
      test.skill === "listening"
        ? "Part"
        : test.module === "general"
        ? "Section"
        : "Passage";
    const hasAnsweredAny = scopedAnsweredCount > 0;
    setGuestLoginModal({
      open: true,
      loginHref: `/auth?next=${encodeURIComponent(returnUrl)}`,
      title: isEn
        ? "Sign in free to submit & see your score"
        : "Đăng nhập miễn phí để nộp bài & xem điểm",
      description: hasAnsweredAny
        ? isEn
          ? `Your ${scopedAnsweredCount} ${unit} 1 answer(s) are safely saved in this browser and will be restored right after sign-in (Google or Email, ~10 seconds) so you can submit and view bilingual explanations.`
          : `${scopedAnsweredCount} đáp án ${unit} 1 bạn vừa làm đã được lưu tạm và sẽ tự động khôi phục ngay sau khi đăng nhập (Google hoặc Email, mất ~10 giây, miễn phí 100%) để nộp bài, xem điểm và lời giải chi tiết.`
        : isEn
        ? `Sign in quickly with Google or Email (~10 seconds, 100% free) to submit ${unit} 1, unlock all sections, and view bilingual explanations.`
        : `Đăng nhập nhanh bằng Google hoặc Email (mất ~10 giây, miễn phí 100%) để nộp bài ${unit} 1, mở khóa toàn bộ đề thi và xem lời giải chi tiết.`,
      continueLabel: isEn ? `Keep practicing ${unit} 1` : `Tiếp tục làm ${unit} 1`,
    });
  };

  const scrollToResultTop = () => {
    requestAnimationFrame(() => {
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      document
        .getElementById("test-result-summary")
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };

  const handleSubmit = async () => {
    if (submittingRef.current || submitting || graded || !draftReady) return;
    if (!isAuthenticated && !isPreview && !isDaily) {
      submitDialogRef.current?.close();
      openGuestSubmitModal();
      return;
    }
    submittingRef.current = true;
    submitDialogRef.current?.close();
    persistCurrentLocalDraft();
    stopAllAudio();
    setSubmitting(true);
    setSubmitError("");
    try {
      if (onPreviewSubmit) {
        const res = await onPreviewSubmit(scopedAnswers);
        if (res) {
          setIsFocusLocked(false);
          setPenMode(false);
          setGraded(res);
          setReviewFilter("all");
          setMobilePane("questions");
          scrollToResultTop();
        } else {
          setSubmitError(
            isEn
              ? "Could not grade preview test."
              : "Không thể chấm điểm bản xem trước."
          );
        }
        return;
      }
      if (isDaily && onDailySubmit) {
        const res = await onDailySubmit(scopedAnswers);
        if (res) {
          try { localStorage.removeItem(snapshotKey); } catch { /* ignore */ }
          clearDraft();
          setIsFocusLocked(false);
          setPenMode(false);
          setGraded(res);
          setReviewFilter("all");
          setMobilePane("questions");
          scrollToResultTop();
          trackSubmitTest({
            testSlug: test.slug,
            skill: test.skill,
            mode: "daily",
            bandScore: res.bandScore,
            rawScore: res.rawScore,
            maxScore: res.maxScore,
          });
        } else {
          setSubmitError(
            isEn
              ? "Could not submit your Daily Exam. Please try clicking Submit again."
              : "Không thể nộp bài Đề thi mỗi ngày. Vui lòng thử bấm Nộp bài lại."
          );
        }
        return;
      }
      const durationSeconds = isCountdown
        ? Math.max(1, totalSeconds - secondsLeft)
        : Math.max(1, elapsedSeconds);

      const scopedSectionId =
        practiceMode === "part" || practiceMode === "group"
          ? currentSection?.id
          : undefined;
      const scopedGroupId =
        practiceMode === "group" ? activeGroupEntry?.group.id : undefined;

      const res = await fetch("/api/tests/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(draftOwnerId ? { [EXAM_DRAFT_OWNER_HEADER]: draftOwnerId } : {}),
        },
        body: JSON.stringify({
          testSlug: test.slug,
          submissionId: activeAttemptId ?? undefined,
          answers: scopedAnswers,
          durationSeconds,
          sectionDurations: { ...sectionDurationsRef.current },
          sectionId: scopedSectionId,
          groupId: scopedGroupId,
          listeningSectionId: isListening ? scopedSectionId : undefined,
          listeningGroupId: isListening ? scopedGroupId : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.graded || data.savedToAccount !== true || !data.attempt?.id) {
        setSubmitError(
          data?.error ||
            (isEn
              ? "Submission failed. Your answers are still preserved — please click Submit again."
              : "Chấm bài thất bại tạm thời. Đáp án của bạn vẫn được giữ nguyên — hãy bấm Nộp bài lại.")
        );
        return;
      }
      writeAnnotationSnapshot(`onielts_review_annotations_v1:${data.attempt.id}`, annotations);
      try { localStorage.removeItem(snapshotKey); } catch { /* ignore */ }
      clearDraft();
      startNextAttempt(false);
      setRestoredInfo(null);
      setSaveStatus("idle");
      setIsFocusLocked(false);
      setPenMode(false);
      setSubmittedAttemptId(String(data.attempt.id));
      setGraded(data.graded);
      invalidateCompletedTestsCache();
      setReviewFilter("all");
      setMobilePane("questions");
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("attemptId", String(data.attempt.id));
        window.history.replaceState(null, "", url.pathname + url.search);
      }
      scrollToResultTop();
      trackSubmitTest({
        testSlug: test.slug,
        skill: test.skill,
        mode: practiceMode,
        bandScore: data.graded?.bandScore ?? null,
        rawScore: data.graded?.rawScore,
        maxScore: data.graded?.maxScore,
      });
    } catch {
      setSubmitError(
        isEn
          ? "Network error while submitting your test. Your answers are still safe — please retry."
          : "Lỗi kết nối khi nộp bài. Đáp án của bạn vẫn còn nguyên — hãy kiểm tra mạng và bấm Nộp bài lại."
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const triggerTimeUpAutoSubmit = useEffectEvent(() => {
    void handleSubmit();
  });

  // Auto-submit cleanly when countdown reaches 00:00 in Full Test or Daily Exam mode
  useEffect(() => {
    if (!isCountdown || graded || submitting || !draftReady) return;
    if (!isDaily && dialog) return;
    if (secondsLeft > 0) {
      autoSubmittedRef.current = false;
      return;
    }
    if (autoSubmittedRef.current) return;
    autoSubmittedRef.current = true;
    triggerTimeUpAutoSubmit();
  }, [isCountdown, secondsLeft, graded, submitting, dialog, draftReady, isDaily]);

  const { scheduleJump } = useQuestionJumpFocus({
    practiceMode,
    effectiveSectionIdx,
    mobilePane,
    isReview: Boolean(graded),
  });

  const jumpToQuestion = (qId: string, sectionIndex: number) => {
    if (practiceMode === "full" && sectionIndex !== effectiveSectionIdx) {
      const switched = switchSection(sectionIndex, false, qId);
      if (!switched) return;
    } else {
      setQuestionId(qId);
    }
    setMobilePane("questions");
    if (graded) {
      const detail = graded.details.find((d) => d.questionId === qId);
      if (detail) {
        setActiveEvidenceQuestion(detail.number);
      }
      if (isListening) {
        const targetSection = test.sections[sectionIndex];
        const targetAudio = targetSection && graded.listeningSections?.find((s) => s.id === targetSection.id);
        const targetEvidence = detail && targetAudio?.transcript?.length
          ? findListeningAnswerEvidence(targetAudio.transcript, detail)
          : undefined;
        if (targetSection && targetEvidence) {
          setTranscriptJump({ sectionId: targetSection.id, cueId: targetEvidence.transcriptId });
        }
      }
    }
    scheduleJump(qId, sectionIndex);
  };

  const textSizeCls =
    fontSize === "sm"
      ? "text-[14px] leading-[1.7]"
      : fontSize === "lg"
      ? "text-[17.5px] leading-[1.82]"
      : "text-[15.5px] leading-[1.78]";

  const sectionUnitLabel =
    test.skill === "listening"
      ? "Part"
      : test.module === "general"
      ? "Section"
      : "Passage";

  const sectionLabelsById = useMemo(() => {
    const map: Record<string, string> = {};
    test.sections.forEach((sec, idx) => {
      map[sec.id] = `${sectionUnitLabel} ${idx + 1}`;
      map[`${sec.id}::transcript`] = `${sectionUnitLabel} ${idx + 1} (Transcript)`;
    });
    return map;
  }, [test.sections, sectionUnitLabel]);

  const listeningExam = isListening && !graded && practiceMode === "full" && !isPreview;
  const allowSelectionTranslate =
    Boolean(graded) || isPreview || (!isDaily && practiceMode !== "full");
  const reviewAudio = graded?.listeningSections?.find(section => section.id === currentSection?.id);
  const listeningSection = currentSection && { ...currentSection, transcript: undefined, audioScript: undefined };
  const isListeningReview = isListening && Boolean(graded);
  // Allow the Focus Mode container to scroll cleanly when showing an expanded result breakdown
  const allowFocusOuterScroll =
    focusMode && Boolean(graded) && !resultSummaryCollapsed;
  const scopedQuestionIdSet = useMemo(
    () => new Set(scopedQuestions.map((q) => q.id)),
    [scopedQuestions]
  );
  const scopedGradedDetails = useMemo(() => {
    if (!graded) return [];
    if (!subsetSummary) return graded.details;
    return graded.details.filter((d) => scopedQuestionIdSet.has(d.questionId));
  }, [graded, subsetSummary, scopedQuestionIdSet]);
  const unansweredNavigatorItems = useMemo(
    () => navigatorItems.filter(({ q }) => !Object.hasOwn(scopedAnswers, q.id)),
    [navigatorItems, scopedAnswers]
  );
  const flaggedNavigatorItems = useMemo(
    () => navigatorItems.filter(({ q }) => Boolean(flagged[q.id])),
    [navigatorItems, flagged]
  );
  const isStandaloneExam = !isPreview && !isDaily;
  const examSkill: "reading" | "listening" = isListening ? "listening" : "reading";
  const activeSkillSolidCls = isListening ? "bg-sky-700 text-white" : "bg-emerald-700 text-white";
  const activeSkillTextCls = isListening ? "text-sky-700 dark:text-sky-300" : "text-emerald-700 dark:text-emerald-300";
  const lockReadingDesktopViewport = !focusMode && !isListening && !graded && !isPreview;

  return (
    <div
      data-exam-room={!isPreview ? "true" : undefined}
      data-exam-standalone={isStandaloneExam ? "true" : undefined}
      onFocusCapture={event => {
      if (graded) return;
      setQuestionId((prev) => resolveFocusedQuestionId(event.target, prev) ?? prev);
    }}
      data-disable-translate={!allowSelectionTranslate ? "true" : undefined}
      className={`${examRoomClassName(examSkill)} ${
        focusMode
          ? `fixed inset-0 z-50 exam-focus-shell flex flex-col bg-slate-50 dark:bg-slate-950 ${
              allowFocusOuterScroll ? "overflow-y-auto exam-focus-pane" : "overflow-hidden"
            }`
          : isStandaloneExam
          ? `flex min-h-dvh flex-col ${
              lockReadingDesktopViewport
                ? "lg:h-dvh lg:min-h-[540px] lg:overflow-hidden"
                : ""
            }`
          : `mx-auto max-w-[1600px] space-y-2.5 px-2.5 py-2.5 sm:px-4 lg:px-5 ${
              lockReadingDesktopViewport
                ? "lg:flex lg:h-[calc(100dvh-4rem)] lg:min-h-[540px] lg:flex-col lg:gap-2 lg:space-y-0 lg:overflow-hidden"
                : ""
            }`
      }`}
    >
      <dialog
        ref={dialogRef}
        aria-labelledby="exam-progress-prompt"
        onCancel={(e) => {
          if (dialog === "restore") {
            e.preventDefault();
            return;
          }
          setDialog(null);
        }}
        onClick={(e) => {
          if (dialog === "retake" && e.target === dialogRef.current) {
            setDialog(null);
          }
        }}
        className="fixed inset-0 m-auto w-[min(92vw,26rem)] rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
      >
        <h2 id="exam-progress-prompt" className="text-base font-bold">
          {dialog === "restore"
            ? isEn
              ? "Restore your previous exam progress?"
              : "Bạn có muốn khôi phục bài đang làm dở không?"
            : isEn
            ? "Are you sure you want to retake this test?"
            : "Bạn có chắc chắn muốn làm lại bài thi này không?"}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {dialog === "restore"
            ? isEn
              ? "We found saved answers from your latest unfinished attempt on this browser."
              : "Hệ thống tìm thấy bài làm gần nhất chưa nộp trên trình duyệt này. Bạn có thể tiếp tục làm hoặc xóa để bắt đầu mới."
            : isEn
            ? "Your answers and timer will reset so you can start a fresh attempt."
            : "Đáp án cũ và đồng hồ sẽ được xóa để bắt đầu lượt làm bài mới."}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={resetSession}>
            {dialog === "restore"
              ? isEn
                ? "Start fresh"
                : "Làm lại từ đầu"
              : isEn
              ? "Retake"
              : "Làm lại"}
          </Button>
          <Button
            ref={dialogPrimaryBtnRef}
            autoFocus
            onClick={() => {
              const targetQId = questionId;
              const isRestore = dialog === "restore";
              if (isRestore && targetQId) {
                setMobilePane("questions");
              }
              setDialog(null);
              if (isRestore && targetQId) {
                window.requestAnimationFrame(() => {
                  window.requestAnimationFrame(() => {
                    document
                      .getElementById(`question-card-${targetQId}`)
                      ?.scrollIntoView({ block: "center" });
                  });
                });
              }
            }}
          >
            {dialog === "restore"
              ? isEn
                ? "Continue test"
                : "Tiếp tục làm bài"
              : isEn
              ? "Cancel"
              : "Hủy"}
          </Button>
        </div>
      </dialog>
      <ExamLeaveDialog
        open={leaveGuard.isOpen}
        isEn={isEn}
        onStay={leaveGuard.cancelLeave}
        onConfirmLeave={leaveGuard.confirmLeave}
      />
      {submitError && (
        <div
          role="alert"
          className="shrink-0 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
        >
          {submitError}
        </div>
      )}

      {/* Unified Computer-Delivered Top Exam Bar + Sticky Listening Player */}
      <div
        className={
          focusMode
            ? "shrink-0"
            : isPreview
            ? "sticky top-0 z-30"
            : isStandaloneExam
            ? "sticky top-0 z-30 shrink-0"
            : "sticky top-16 z-30 shrink-0"
        }
      >
        <div
          className={`${examRoomStyles.topBar} flex flex-wrap md:flex-nowrap lg:flex-nowrap items-center justify-between gap-x-2 gap-y-1.5 py-1.5 ${
            focusLock.needsFullscreenTopLeftInset ? "!pl-14" : ""
          }`}
        >
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
          {!isDaily && !isPreview && (
            <Link
              href={isListening ? "/tests/listening" : "/tests/reading"}
              aria-disabled={isFocusLocked}
              tabIndex={isFocusLocked ? -1 : undefined}
              onClick={(e) => {
                if (isFocusLocked) e.preventDefault();
              }}
              className={`inline-flex h-10 w-10 sm:h-8 sm:w-auto shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white sm:px-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 ${
                isFocusLocked ? "pointer-events-none opacity-45" : ""
              }`}
              title={
                isFocusLocked
                  ? isEn ? "Focus Lock is active" : "Đang khóa tập trung"
                  : isEn ? "Back to test list" : "Quay lại kho đề"
              }
              aria-label={isEn ? "Back to test list" : "Quay lại kho đề"}
            >
              <ArrowLeft className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden xl:inline">{isEn ? "Tests" : "Kho đề"}</span>
            </Link>
          )}
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2 overflow-hidden">
            <ExamSkillBadge
              skill={examSkill}
              className={!isDaily && saveStatus !== "idle" && !graded ? "max-sm:hidden" : ""}
            />
            <h1 className="ht-tests-exam-h1 min-w-0 truncate text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
              {isEn ? test.title_en : test.title_vi}
            </h1>
            {isDaily && <Badge variant="amber" className="shrink-0 text-[10px]">Daily Sprint</Badge>}
            {!isDaily && saveStatus !== "idle" && !graded && (
              <span
                aria-live="polite"
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              >
                {saveStatus === "conflict" ? (
                  <>
                    {isEn ? "Newer draft." : "Nháp mới hơn."}
                    <button type="button" className="font-bold underline" onClick={() => {
                      startNextAttempt(true);
                      setSaveStatus("local");
                    }}>
                      {isEn ? "Save separate" : "Lưu riêng"}
                    </button>
                  </>
                ) : saveStatus === "saving" ? (
                  <Loader2 className="h-3 w-3 animate-spin text-emerald-600" />
                ) : saveStatus === "synced" ? (
                  <>
                    <CloudCheck className="h-3 w-3 text-emerald-600" />
                    <span className="hidden 2xl:inline">{isEn ? "Saved" : "Đã lưu"}</span>
                  </>
                ) : (
                  <>
                    <HardDrive className="h-3 w-3 text-slate-500" />
                    <span className="hidden 2xl:inline">{isEn ? "Local" : "Cục bộ"}</span>
                  </>
                )}
              </span>
            )}
            {!draftReady && !graded && <DraftLoadingBadge isEn={isEn} />}
          </div>
        </div>

        <div className="contents md:flex md:shrink-0 md:items-center md:gap-1.5">
          <div className="order-last flex w-full flex-nowrap items-center justify-between gap-1.5 md:contents">
          {/* Timer */}
          <div className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800/80">
            <div
              data-exam-clock="true"
              title={graded ? (isEn ? "Total time taken" : "Tổng thời gian đã làm") : undefined}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold tabular-nums sm:text-sm ${
                !graded && isCountdown && secondsLeft < 300
                  ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
                  : "text-slate-900 dark:text-slate-100"
              }`}
            >
              <Clock className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${activeSkillTextCls}`} />
              {graded
                ? formatDuration(isCountdown ? Math.max(0, totalSeconds - secondsLeft) : elapsedSeconds)
                : formatDuration(isCountdown ? secondsLeft : elapsedSeconds)}
            </div>
            {!isCountdown && !graded && (
              <button
                type="button"
                onClick={() => setIsTimerPaused((v) => !v)}
                aria-label={isTimerPaused ? (isEn ? "Resume timer" : "Tiếp tục đếm giờ") : (isEn ? "Pause timer" : "Tạm dừng đồng hồ")}
                className="inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-md text-slate-600 transition hover:bg-white dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
                title={isTimerPaused ? (isEn ? "Resume" : "Tiếp tục") : (isEn ? "Pause" : "Tạm dừng")}
              >
                {isTimerPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              </button>
            )}
          </div>

          {/* Desktop tools (md+) */}
          <div className="hidden md:flex items-center gap-1">
            {annotationHistory.length > 0 && (
              <Button type="button" size="sm" variant="outline" onClick={handleUndoAnnotation}
                title={isEn ? "Undo highlight/note (Ctrl/Cmd+Z)" : "Hoàn tác tô sáng/ghi chú (Ctrl/Cmd+Z)"}
                aria-label={isEn ? "Undo highlight or note" : "Hoàn tác tô sáng hoặc ghi chú"}>
                <Undo2 className="h-3.5 w-3.5" />
              </Button>
            )}
            {currentSection && !graded && (
              <Button type="button" size="sm" variant={penMode ? "default" : "outline"} aria-pressed={penMode}
                onClick={() => setPenMode((prev) => !prev)}
                title={penMode ? (isEn ? "Turn off Pen Mode" : "Tắt Chế độ bút") : (isEn ? "Enable Pen Mode" : "Bật Chế độ bút")}>
                <PenTool className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">{isEn ? "Pen" : "Bút"}</span>
              </Button>
            )}
            <Button type="button" size="sm" variant={notesOpen ? "secondary" : "outline"}
              aria-label={isEn ? "My Notes" : "Ghi chú của tôi"} aria-expanded={notesOpen}
              onClick={() => setNotesOpen((v) => !v)}>
              <StickyNote className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{isEn ? "Notes" : "Ghi chú"}</span>
              {annotations.length > 0 && (
                <span className="rounded-full bg-emerald-700 px-1.5 text-[10px] font-bold tabular-nums text-white">{annotations.length}</span>
              )}
            </Button>
            <div role="group" aria-label={isEn ? "Font size" : "Cỡ chữ"} className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700">
              {(["sm", "base", "lg"] as const).map((sz) => (
                <button key={sz} type="button" aria-pressed={fontSize === sz} onClick={() => setFontSize(sz)}
                  className={`px-2 py-1 text-xs font-bold cursor-pointer ${
                    fontSize === sz ? `${activeSkillSolidCls} rounded-md` : "text-slate-600 dark:text-slate-300"
                  }`}>
                  {sz === "sm" ? "A-" : sz === "base" ? "A" : "A+"}
                </button>
              ))}
            </div>
            <ExamThemeToggle isEn={isEn} />
            <Button type="button" size="sm" variant={focusMode ? "default" : "outline"} aria-pressed={focusMode}
              aria-disabled={isFocusLocked} onClick={toggleFocusMode} className={isFocusLocked ? "opacity-65" : undefined}
              title={isFocusLocked ? (isEn ? "Focus Mode is locked" : "Đang khóa tập trung") : focusMode ? (isEn ? "Exit Focus (Esc)" : "Thoát tập trung (Esc)") : (isEn ? "Focus Mode" : "Chế độ Tập trung")}>
              {focusMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden 2xl:inline">{focusMode ? (isEn ? "Exit Focus" : "Thoát tập trung") : (isEn ? "Focus" : "Tập trung")}</span>
            </Button>
            {!graded && (
              <FocusLockButton isLocked={isFocusLocked} onLock={handleActivateFocusLock} onUnlock={handleReleaseFocusLock} isEn={isEn} hintSignal={lockHintSignal} />
            )}
            <FocusReenterFullscreenButton visible={focusLock.showReenterFullscreen} onReenter={focusLock.reenterFullscreen} isEn={isEn} />
          </div>

          {/* Mobile compact secondary tools (< md): quick Focus + Tools popover so top bar stays clean */}
          <div className="flex items-center gap-1 md:hidden">
            {currentSection && !graded && (
              <button type="button" aria-pressed={penMode} onClick={() => setPenMode((prev) => !prev)}
                aria-label={isEn ? "Pen Mode" : "Chế độ bút"}
                className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition cursor-pointer ${
                  penMode ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                }`}>
                <PenTool className="h-4 w-4" />
              </button>
            )}
            <button type="button" aria-pressed={focusMode} aria-disabled={isFocusLocked} onClick={toggleFocusMode}
              aria-label={focusMode ? (isEn ? "Exit Focus" : "Thoát tập trung") : (isEn ? "Focus Mode" : "Tập trung")}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition cursor-pointer ${
                focusMode ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              }`}>
              {focusMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
            <ExamToolsPopover label={isEn ? "Exam tools" : "Công cụ phòng thi"} badgeCount={annotations.length}>
              {(close) => (
                <>
                  <button type="button" onClick={() => { setNotesOpen((v) => !v); close(); }}
                    className="flex min-h-10 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer">
                    <span className="inline-flex items-center gap-2"><StickyNote className="h-4 w-4" />{isEn ? "My Notes" : "Ghi chú của tôi"}</span>
                    {annotations.length > 0 && <span className="rounded-full bg-emerald-700 px-1.5 text-[10px] font-bold text-white">{annotations.length}</span>}
                  </button>
                  <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{isEn ? "Text size" : "Cỡ chữ"}</span>
                    <div className="inline-flex items-center gap-1">
                      {(["sm", "base", "lg"] as const).map((sz) => (
                        <button key={sz} type="button" aria-pressed={fontSize === sz} onClick={() => setFontSize(sz)}
                          className={`min-h-8 min-w-8 rounded-md px-2 text-xs font-bold cursor-pointer ${
                            fontSize === sz ? activeSkillSolidCls : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          }`}>
                          {sz === "sm" ? "A-" : sz === "base" ? "A" : "A+"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <ExamThemeToggle isEn={isEn} showLabel />
                  {!graded && (
                    <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{isEn ? "Focus Lock" : "Khóa tập trung"}</span>
                      <FocusLockButton isLocked={isFocusLocked} onLock={handleActivateFocusLock} onUnlock={handleReleaseFocusLock} isEn={isEn} hintSignal={lockHintSignal} />
                    </div>
                  )}
                </>
              )}
            </ExamToolsPopover>
          </div>
          </div>

          {!graded ? (
            <Button
              type="button"
              id="submit-test-btn"
              size="sm"
              className="min-h-10 sm:min-h-9 shrink-0 px-3 text-xs font-bold"
              disabled={submitting || !draftReady}
              onClick={() => {
                if (!isAuthenticated && !isPreview && !isDaily) {
                  openGuestSubmitModal();
                  return;
                }
                if (submitDialogRef.current && !submitDialogRef.current.open) {
                  submitDialogRef.current.showModal();
                }
              }}
            >
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span className="tabular-nums">
                {isEn
                  ? `Submit (${scopedAnsweredCount}/${scopedQuestions.length})`
                  : `Nộp bài (${scopedAnsweredCount}/${scopedQuestions.length})`}
              </span>
            </Button>
          ) : (
            <div className="flex items-center gap-1.5 shrink-0">
              {!isDaily && (
                <Button type="button" variant="outline" size="sm" className="min-h-10 sm:min-h-9" onClick={handleResetSession}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  {isEn ? "Retry" : "Làm lại"}
                </Button>
              )}
            </div>
          )}
        </div>
        </div>

        <FocusIPadPwaTipBanner
          visible={focusLock.showIPadPwaTip}
          onDismiss={focusLock.dismissIPadPwaTip}
          onReenterFullscreen={focusLock.reenterFullscreen}
          isEn={isEn}
        />

        {penMode && currentSection && (
          <div className="flex justify-end border-b border-slate-200 bg-white px-3 py-1 dark:border-slate-800 dark:bg-slate-900">
            <PenModeToolbar
              tool={penController.tool}
              onToolChange={penController.setTool}
              penColor={penController.penColor}
              onPenColorChange={penController.setPenColor}
              highlighterColor={penController.highlighterColor}
              onHighlighterColorChange={penController.setHighlighterColor}
              palmRejection={penController.palmRejection}
              onTogglePalmRejection={() => penController.setPalmRejection((v) => !v)}
              canUndo={penController.canUndo}
              onUndo={penController.undo}
              canClear={penController.canClear}
              onClear={penController.clearAll}
              isEn={isEn}
              compactHint={
                isEn
                  ? "Pen to draw · Tap blanks with finger to type"
                  : "Bút để vẽ/khoanh · Dùng tay chạm ô trống để bật bàn phím"
              }
            />
          </div>
        )}

        {isListening && listeningSection?.audioUrl && (
          <div ref={listeningAudioRef} className="shrink-0 border-b border-sky-200/80 bg-white/95 dark:border-sky-900/60 dark:bg-slate-950/95">
            <ListeningPlayer
              key={`${listeningSection.id}:${modeKey}:${listeningExam}:${audioEpoch}:${draftReady}`}
              section={listeningSection}
              exam={listeningExam}
              hideTranscript={isListeningReview}
              isEn={isEn}
              autoplay={advancePlayback && draftReady && !graded && dialog !== "restore"}
              initialTime={
                listeningExam && draftReady
                  ? initialAudioTime
                  : practiceMode === "group" && activeGroupEntry
                  ? listeningSection.audioGroupStarts?.[activeGroupEntry.group.id] ?? 0
                  : 0
              }
              onProgress={seconds => {
                if (listeningExam) {
                  listeningTime.current = seconds;
                  if (seconds > 0 && !listeningStarted) setListeningStarted(true);
                }
              }}
              evidence={listeningEvidence}
              onEnded={() => {
                if (!listeningExam) return;
                const next = effectiveSectionIdx + 1;
                if (next < test.sections.length) switchSection(next, true);
                else if (!isAuthenticated && !isPreview && !isDaily) openGuestSubmitModal();
                else if (submitDialogRef.current && !submitDialogRef.current.open) {
                  submitDialogRef.current.showModal();
                }
              }}
            />
          </div>
        )}

        {/* Sticky Top Mobile View Switcher (< lg) for Reading & Listening Review — never overlaps passage or bottom palette */}
        {currentSection && (!isListening || isListeningReview) && (
          <div
            role="tablist"
            aria-label={isEn ? "Exam view switcher" : "Chuyển đổi khung xem"}
            className="grid grid-cols-2 gap-1.5 border-b border-slate-200 bg-white px-3 py-1.5 lg:hidden dark:border-slate-800 dark:bg-slate-900"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobilePane === "passage"}
              onClick={() => setMobilePane("passage")}
              className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition cursor-pointer ${
                mobilePane === "passage"
                  ? activeSkillSolidCls
                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              {isListeningReview ? <Headphones className="h-4 w-4" /> : <BookOpen className="h-4 w-4" />}
              {isListeningReview ? "Transcript" : isEn ? "Reading Passage" : "Bài đọc"}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobilePane === "questions"}
              onClick={() => setMobilePane("questions")}
              className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition cursor-pointer ${
                mobilePane === "questions"
                  ? activeSkillSolidCls
                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              <FileText className="h-4 w-4" />
              {graded
                ? isEn ? `Answer Review (${scopedQuestions.length})` : `Chữa bài (${scopedQuestions.length})`
                : isEn ? `Questions (${scopedAnsweredCount}/${scopedQuestions.length})` : `Câu hỏi (${scopedAnsweredCount}/${scopedQuestions.length})`}
            </button>
          </div>
        )}
      </div>

      <ChallengeIncomingBanner
        isEn={isEn}
        myResult={
          graded
            ? {
                bandScore: graded.bandScore,
                rawScore: subsetSummary ? subsetSummary.rawScore : graded.rawScore,
                maxScore: subsetSummary ? subsetSummary.maxScore : graded.maxScore,
                durationSeconds: isCountdown
                  ? Math.max(1, totalSeconds - secondsLeft)
                  : Math.max(1, elapsedSeconds),
              }
            : null
        }
      />

      {/* Unified Single-Row Practice Mode + Section / Group Bar (Hidden in Daily Sprint) */}
      {!isDaily && (
        <div className={`${examRoomStyles.subBar} shrink-0 flex flex-col gap-1.5 py-1.5 lg:flex-row lg:items-center lg:justify-between`}>
          {/* Practice Modes + optional Dictation action kept outside role="tablist" for strict ARIA semantics */}
          <div className="inline-flex shrink-0 flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 max-sm:flex max-sm:w-full max-sm:flex-nowrap dark:border-slate-700 dark:bg-slate-950">
            <div
              role="tablist"
              aria-label={isEn ? "Practice mode" : "Chế độ luyện tập"}
              className="inline-flex shrink-0 items-center gap-0.5 max-sm:grid max-sm:flex-1 max-sm:auto-cols-fr max-sm:grid-flow-col max-sm:[&>*]:min-h-9 max-sm:[&>*]:justify-center max-sm:[&>*]:px-1 max-sm:[&_svg:not([data-keep-mobile])]:hidden"
            >
              {(
                [
                  {
                    id: "full" as const,
                    labelVi: `Thi đủ đề (${totalQuestionCount})`,
                    labelEn: `Full (${totalQuestionCount}Q)`,
                    icon: CheckCircle2,
                  },
                  {
                    id: "part" as const,
                    labelVi: "Từng phần",
                    labelEn: "By Part",
                    icon: Layers,
                  },
                  {
                    id: "group" as const,
                    labelVi: "Theo dạng",
                    labelEn: isListening ? "By Type" : "By Group",
                    icon: ListChecks,
                  },
                ] as const
              ).filter(item => !isListening || item.id !== "part").map((item) => {
                const Icon = item.icon;
                const active = practiceMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleChangePracticeMode(item.id)}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                      active
                        ? `${activeSkillSolidCls} shadow-2xs`
                        : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" />
                    {isEn ? item.labelEn : item.labelVi}
                  </button>
                );
              })}
            </div>
            {hasListeningDictation && (
              !isAuthenticated && !isPreview ? (
                <button
                  type="button"
                  onClick={() => {
                    persistCurrentLocalDraft();
                    stopAllAudio();
                    setGuestLoginModal({
                      open: true,
                      loginHref: `/auth?next=${encodeURIComponent(
                        `/tests/${test.slug}?mode=dictation&part=${effectiveSectionIdx + 1}`
                      )}`,
                      title: isEn
                        ? "Sign in free to unlock Dictation mode"
                        : "Đăng nhập miễn phí để mở chế độ Nghe chép",
                      description: isEn
                        ? "Sign in with Google or Email (~10s, 100% free) to practise sentence-by-sentence Listening Dictation and save your progress."
                        : "Đăng nhập nhanh bằng Google hoặc Email (mất 10 giây, miễn phí 100%) để luyện Nghe chép từng câu và lưu tiến độ học.",
                      continueLabel: isEn ? "Keep practicing Part 1" : "Tiếp tục làm Phần 1",
                    });
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-md px-2.5 py-1 max-sm:min-h-10 max-sm:px-2 text-[11px] font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <Headphones className="h-3 w-3 shrink-0 max-sm:hidden" />
                  {isEn ? "Dictation" : "Nghe chép"}
                  <Lock data-keep-mobile="true" className="h-2.5 w-2.5 opacity-60" aria-hidden="true" />
                </button>
              ) : (
                <Link href={`/tests/${test.slug}?mode=dictation&part=${effectiveSectionIdx + 1}`} prefetch={false}
                  data-exam-leave-allow="true"
                  aria-disabled={isFocusLocked}
                  tabIndex={isFocusLocked ? -1 : undefined}
                  onClick={(e) => {
                    if (isFocusLocked) {
                      e.preventDefault();
                      setLockHintSignal((n) => n + 1);
                      return;
                    }
                    persistCurrentLocalDraft();
                    stopAllAudio();
                  }}
                  className={`inline-flex items-center justify-center gap-1 rounded-md px-2.5 py-1 max-sm:min-h-10 max-sm:px-2 text-[11px] font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap ${
                    isFocusLocked ? "pointer-events-none opacity-45" : ""
                  }`}>
                  <Headphones className="h-3 w-3 shrink-0 max-sm:hidden" />
                  {isEn ? "Dictation" : "Nghe chép"}
                </Link>
              )
            )}
          </div>

          {/* Right side: Section Pills / Group Picker + compact Prev/Next + Reset (always single-row height to prevent mobile tap shift) */}
          <div className="flex min-w-0 flex-1 flex-nowrap items-center justify-between gap-1.5 lg:justify-end">
            {/* Section Pills (Full & Part modes) */}
            {practiceMode !== "group" && test.sections.length > 1 && (
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1 sm:flex-initial max-sm:grid max-sm:grid-cols-[repeat(auto-fit,minmax(70px,1fr))]">
                {test.sections.map((sec, idx) => {
                  const secAnswered = Object.keys(getScopedExamAnswers(sec.questions, scopedAnswers)).length;
                  const secCorrect = graded
                    ? sec.questions.filter((q) =>
                        graded.details.some((d) => d.questionId === q.id && d.isCorrect)
                      ).length
                    : 0;
                  const qStart = sec.questions[0]?.number ?? 1;
                  const qEnd =
                    sec.questions[sec.questions.length - 1]?.number ??
                    sec.questions.length;
                  const isActive = idx === effectiveSectionIdx;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => switchSection(idx)}
                      aria-current={isActive ? "step" : undefined}
                      title={`${sectionUnitLabel} ${idx + 1} (Q${qStart}–${qEnd})`}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 max-sm:min-h-9 max-sm:flex-col max-sm:justify-center max-sm:gap-0.5 max-sm:px-0.5 py-1 text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                        isActive
                          ? `${activeSkillSolidCls} shadow-2xs`
                          : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                      }`}
                    >
                      <span>
                        {sectionUnitLabel} {idx + 1}
                        <span className="hidden 2xl:inline"> (Q{qStart}–{qEnd})</span>
                      </span>
                      <span
                        className={`rounded px-1 py-0.2 text-[10px] tabular-nums ${
                          isActive
                            ? "bg-white/20 text-white"
                            : graded
                            ? secCorrect === sec.questions.length
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                            : secAnswered === sec.questions.length
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            : "bg-slate-100 text-slate-500 dark:bg-slate-800"
                        }`}
                      >
                        {graded
                          ? `${secCorrect}/${sec.questions.length}`
                          : `${secAnswered}/${sec.questions.length}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Question Group Picker (Group Practice mode) */}
            {practiceMode === "group" && allGroupEntries.length > 0 && (
              <div className="flex min-w-0 flex-1 items-center gap-1.5 lg:max-w-md">
                <label
                  htmlFor="practice-group-select"
                  className="sr-only"
                >
                  {isEn ? "Select Question Group:" : "Chọn nhóm câu hỏi:"}
                </label>
                <select
                  id="practice-group-select"
                  value={activeGroupEntry?.group.id ?? ""}
                  onChange={(e) => handleSelectGroup(e.target.value)}
                  className="h-9 lg:h-8 min-w-[200px] w-full rounded-lg border border-slate-200 bg-white pl-2.5 pr-7 text-base lg:text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {allGroupEntries.map((entry) => {
                    const listeningType = isListening ? entry.groupQuestions[0]?.listeningType : undefined;
                    const typeLabel = listeningType
                      ? listeningType.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase())
                      : QUESTION_TYPE_LABELS[entry.group.type] ?? entry.group.type;
                    const rangeLabel =
                      entry.startNumber === entry.endNumber
                        ? `Q${entry.startNumber}`
                        : `Q${entry.startNumber}–${entry.endNumber}`;
                    return (
                      <option key={entry.group.id} value={entry.group.id}>
                        {sectionUnitLabel} {entry.sectionIdx + 1} · {rangeLabel}:{" "}
                        {typeLabel} ({entry.groupQuestions.length}{" "}
                        {isEn ? "qs" : "câu"})
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {/* Compact Prev / Next Section + Retake */}
            <div className="flex shrink-0 items-center gap-1">
              {practiceMode !== "group" && test.sections.length > 1 && (
                <div className="hidden items-center gap-1 sm:flex">
                  <button
                    type="button"
                    disabled={effectiveSectionIdx === 0}
                    onClick={() => switchSection(effectiveSectionIdx - 1)}
                    aria-label={isEn ? "Previous section" : "Phần trước"}
                    title={isEn ? "Previous section" : "Phần trước"}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={effectiveSectionIdx === test.sections.length - 1}
                    onClick={() => switchSection(effectiveSectionIdx + 1)}
                    aria-label={isEn ? "Next section" : "Phần tiếp"}
                    title={isEn ? "Next section" : "Phần tiếp"}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 cursor-pointer"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              {!graded && (
                <button
                  type="button"
                  disabled={isFocusLocked || !hasUnsavedWork}
                  onClick={handleResetSession}
                  aria-label={isEn ? "Retake test" : "Làm lại bài"}
                  title={isEn ? "Retake test" : "Làm lại bài"}
                  className="inline-flex h-10 w-10 sm:h-8 sm:w-auto sm:px-2 items-center justify-center gap-1 rounded-lg text-[11px] font-semibold text-slate-600 transition hover:bg-red-50 hover:text-red-600 disabled:pointer-events-none disabled:opacity-35 dark:text-slate-400 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                  <span className="hidden xl:inline">{isEn ? "Retake" : "Làm lại"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Restored Draft Notice */}
      {draftReady && restoredInfo && !graded && (
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          <span className="font-semibold">
            {isEn
              ? `Restored your latest saved progress (${restoredInfo.answeredCount} answered).`
              : `Đã khôi phục bài làm gần nhất (${restoredInfo.answeredCount} câu đã điền).`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetSession}
              className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
            >
              {isEn ? "Retake" : "Làm lại bài"}
            </button>
            <button
              type="button"
              onClick={() => setRestoredInfo(null)}
              aria-label={isEn ? "Dismiss notice" : "Đóng thông báo"}
              className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/60 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* GRADED RESULT SUMMARY + MISTAKE ANALYTICS */}
      {graded && isListening && (
        <div className="shrink-0 px-3 pt-2 sm:px-5">
          <ListeningReviewSummary
            graded={graded}
            isEn={isEn}
            isSubsetPractice={Boolean(subsetSummary)}
            onSwitchToFullTest={subsetSummary ? () => handleChangePracticeMode("full") : undefined}
            onRetake={!isDaily ? handleResetSession : undefined}
            challengePathname={isDaily ? "/daily-exam" : `/tests/${test.slug}`}
            challengeTitle={isEn ? test.title_en : test.title_vi}
            durationSeconds={
              isCountdown
                ? Math.max(1, totalSeconds - secondsLeft)
                : Math.max(1, elapsedSeconds)
            }
            distractionCount={focusLock.distractionCount}
            usedFocusLock={focusLock.usedFocusLock}
          />
        </div>
      )}
      {graded && !isListening && (
        <div className="shrink-0 px-3 pt-2 sm:px-5">
          <GradedResultSummary
            test={test}
            graded={graded}
            subsetSummary={subsetSummary}
            scopedQuestionIds={scopedQuestionIdSet}
            collapsed={resultSummaryCollapsed}
            onToggleCollapsed={setResultSummaryCollapsed}
            onSwitchToFullTest={() => handleChangePracticeMode("full")}
            onRetake={!isDaily ? handleResetSession : undefined}
            isDaily={isDaily}
            isEn={isEn}
            durationSeconds={
              isCountdown
                ? Math.max(1, totalSeconds - secondsLeft)
                : Math.max(1, elapsedSeconds)
            }
            distractionCount={focusLock.distractionCount}
            usedFocusLock={focusLock.usedFocusLock}
          />
        </div>
      )}

      {/* COMPUTER-DELIVERED RESIZABLE SPLIT-PANE WORKSPACE */}
      {currentSection && (
        <div
          key={currentSection.id}
          ref={splitContainerRef}
          style={{ "--exam-split": `${splitRatio}%` } as React.CSSProperties}
          className={
            isListeningReview
              ? `flex flex-col lg:flex-row lg:items-stretch w-full ${
                  focusMode
                    ? allowFocusOuterScroll
                      ? "shrink-0 lg:h-[76dvh] lg:min-h-[460px]"
                      : "flex-1 min-h-0"
                    : "flex-1 lg:min-h-[460px] lg:overflow-hidden"
                }`
              : isListening
              ? `w-full px-3 py-3 sm:px-5 ${
                  focusMode
                    ? allowFocusOuterScroll
                      ? "space-y-3"
                      : "flex-1 min-h-0 overflow-y-auto exam-focus-pane space-y-3"
                    : "flex-1 space-y-3"
                }`
              : `flex flex-col lg:flex-row lg:items-stretch ${
                  focusMode
                    ? allowFocusOuterScroll
                      ? "shrink-0 lg:h-[78dvh] lg:min-h-[460px]"
                      : "flex-1 min-h-0"
                    : lockReadingDesktopViewport
                    ? "flex-1 lg:min-h-0 lg:overflow-hidden"
                    : "flex-1 lg:min-h-[460px]"
                }`
          }
        >
          {isListeningReview && <ListeningReviewTranscript
            cues={reviewAudio?.transcript}
            script={reviewAudio?.audioScript}
            jump={transcriptJump?.sectionId === currentSection.id ? transcriptJump : undefined}
            details={graded?.details.filter(detail => detail.sectionId === currentSection.id) ?? []}
            playerRef={listeningAudioRef}
            isEn={isEn}
            focusMode={focusMode}
            fontSize={fontSize}
            activeQuestionNumber={activeEvidenceQuestion}
            onSelectQuestion={handleClickEvidenceBadge}
            className={`${mobilePane === "passage" ? "flex" : "hidden lg:flex"} rounded-none border-0 lg:border-r border-slate-200 dark:border-slate-800 lg:basis-[var(--exam-split)] lg:grow-0 lg:shrink-0 lg:min-w-0 lg:h-full`}
            onListen={evidence => setListeningEvidence({ ...evidence })}
          />}
          {/* Reading passage and optional legacy section material */}
          {!isListeningReview && (!isListening || currentSection.passage || currentSection.audioScript && !currentSection.audioUrl ||
            currentSection.headingBank || sectionGroupsList[effectiveSectionIdx]?.passageDiagram) && <div
            className={`${
              isListening ? "block rounded-2xl border border-slate-200 dark:border-slate-800 mx-auto max-w-5xl w-full" : mobilePane === "passage" ? "block" : "hidden lg:block"
            } bg-white dark:bg-slate-900 p-4 sm:p-6 xl:px-8 xl:py-6 space-y-4 ${isListening ? "" : "lg:basis-[var(--exam-split)] lg:grow-0 lg:shrink-0 lg:min-w-0 lg:h-full lg:overflow-y-auto lg:border-r lg:border-slate-200 dark:lg:border-slate-800"} ${
              focusMode && !isListening ? "flex-1 min-h-0 overflow-y-auto exam-focus-pane" : ""
            }`}
          >
            <div>
              <h2 className="ht-tests-h2 text-lg font-bold text-slate-900 dark:text-white">
                {test.skill === "reading" ? readingPassageTitle(currentSection.title, effectiveSectionIdx + 1) : currentSection.title}
              </h2>
              {currentSection.instruction && (
                <p data-section-instruction="true" className="mt-1 text-xs text-slate-500">
                  {normalizeInstructionSpacing(test.skill === "reading" ? syncSectionInstructionRange(currentSection.instruction, currentSection.questions) : currentSection.instruction)}
                </p>
              )}
            </div>

            <LegacySectionAudioCard
              section={currentSection}
              testTitle={isEn ? test.title_en : test.title_vi}
              isListening={isListening}
              isEn={isEn}
              graded={Boolean(graded)}
              textSizeCls={textSizeCls}
              audioRef={audioRef}
              mp3Playing={mp3Playing}
              mp3Time={mp3Time}
              mp3Duration={mp3Duration}
              audioRate={audioRate}
              isPlayingTts={isPlayingTts}
              activeAudioParagraph={activeAudioParagraph}
              showScript={showScript}
              audioPassageParagraphs={audioPassageParagraphs}
              annotations={annotations}
              flashedAnnotationId={flashedAnnotationId}
              evidenceHighlight={evidenceHighlight}
              sectionEvidenceSpans={sectionEvidenceSpans}
              activeEvidenceQuestion={activeEvidenceQuestion}
              allowSelectionTranslate={allowSelectionTranslate}
              onSetMp3Playing={setMp3Playing}
              onSetMp3Time={setMp3Time}
              onSetMp3Duration={setMp3Duration}
              onSetAudioRate={setAudioRate}
              onToggleMp3Play={toggleMp3Play}
              onRestartMp3={restartMp3}
              onPlayTtsFrom={playTtsFrom}
              onStopAllAudio={stopAllAudio}
              onToggleShowScript={() => setShowScript((v) => !v)}
              onClickEvidenceBadge={handleClickEvidenceBadge}
              onAddAnnotations={handleAddAnnotations}
              onUpdateAnnotation={handleUpdateAnnotation}
              onDeleteAnnotation={handleDeleteAnnotation}
            />

            {sectionGroupsList[effectiveSectionIdx]?.passageDiagram && (
              <DiagramViewer diagram={sectionGroupsList[effectiveSectionIdx].passageDiagram} isEn={isEn} />
            )}

            {/* HEADING BANK (only shown on left if not already embedded in a matching_headings group) */}
            {currentSection.headingBank &&
              !normalizeSectionToGroups(currentSection).some(
                (g) => g.type === "matching_headings"
              ) && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-xs font-bold uppercase text-slate-600 dark:text-slate-400">
                    List of Headings
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-800 dark:text-slate-200">
                    {currentSection.headingBank.map((h) => (
                      <li key={h.id}>
                        <strong className="text-emerald-700 dark:text-emerald-400">
                          {h.id}.
                        </strong>{" "}
                        {h.text}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

            {/* RELEVANT-PASSAGE NOTICE BANNER (Group Practice mode) */}
            {passageResolution.isFiltered && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Eye className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  {!showFullPassage
                    ? isEn
                      ? `Showing only the passage text relevant to this section (${passageResolution.paragraphs.length}/${passageResolution.totalParagraphs} paragraphs).`
                      : `Đang chỉ hiển thị các đoạn văn liên quan đến nhóm câu hỏi này (${passageResolution.paragraphs.length}/${passageResolution.totalParagraphs} đoạn).`
                    : isEn
                    ? `Showing full passage (${passageResolution.totalParagraphs} paragraphs).`
                    : `Đang hiển thị toàn bộ bài đọc (${passageResolution.totalParagraphs} đoạn).`}
                </span>
                <button
                  type="button"
                  onClick={() => setShowFullPassage((v) => !v)}
                  className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200 cursor-pointer"
                >
                  {!showFullPassage
                    ? isEn
                      ? "Show full passage"
                      : "Hiện toàn bộ đoạn văn"
                    : isEn
                    ? "Show relevant text only"
                    : "Chỉ hiện đoạn liên quan"}
                </button>
              </div>
            )}

            {/* READING PASSAGE WITH OFFSET-BASED HIGHLIGHT, NOTE, COPY & FLASHCARD TOOLBAR */}
            {currentSection.passage && (
              <PenDrawingSurface
                enabled={penMode}
                onEnableChange={setPenMode}
                controller={penController}
                surfaceId="passage"
                onDismissActiveInput={dismissPenGapEditSync}
                testId={test.id || test.slug}
                passageIndex={effectiveSectionIdx}
                isEn={isEn}
                persist={!isPreview}
              >
                <AnnotatablePassage
                  source={`${isEn ? test.title_en : test.title_vi} · ${currentSection.title}`}
                  sectionId={currentSection.id}
                  paragraphs={renderedParagraphs}
                  annotations={annotations}
                  textSizeClass={textSizeCls}
                  isEn={isEn}
                  flashedAnnotationId={flashedAnnotationId}
                  highlightedEvidenceParagraphIndex={
                    evidenceHighlight?.sectionId === currentSection.id
                      ? evidenceHighlight.paragraphIndex
                      : null
                  }
                  evidenceBadgeText={
                    evidenceHighlight?.sectionId === currentSection.id
                      ? evidenceHighlight.label
                      : null
                  }
                  evidenceSpans={sectionEvidenceSpans}
                  activeEvidenceQuestion={activeEvidenceQuestion}
                  onClickEvidenceBadge={handleClickEvidenceBadge}
                  onAddAnnotations={handleAddAnnotations}
                  onUpdateAnnotation={handleUpdateAnnotation}
                  onDeleteAnnotation={handleDeleteAnnotation}
                  allowTranslate={allowSelectionTranslate}
                  showHint={!graded}
                />
              </PenDrawingSurface>
            )}
          </div>}

          {/* DESKTOP DRAGGABLE SPLIT SEPARATOR (↔) — Reading & Listening Review */}
          {(!isListening || isListeningReview) && <div
            role="separator"
            aria-orientation="vertical"
            aria-label={
              isEn
                ? "Resize passage and questions panes"
                : "Kéo để thay đổi tỷ lệ khung bài đọc và câu hỏi"
            }
            aria-valuemin={MIN_SPLIT_RATIO}
            aria-valuemax={MAX_SPLIT_RATIO}
            aria-valuenow={Math.round(splitRatio)}
            tabIndex={0}
            title={
              isEn
                ? "Drag to resize · Double-click to reset 50/50"
                : "Kéo để thay đổi kích thước · Nhấn đúp để đặt lại 50/50"
            }
            onPointerDown={(e) => {
              e.preventDefault();
              setIsDraggingSplit(true);
            }}
            onDoubleClick={() => persistSplitRatio(DEFAULT_SPLIT_RATIO)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                persistSplitRatio(splitRatio - 3);
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                persistSplitRatio(splitRatio + 3);
              } else if (e.key === "Home") {
                e.preventDefault();
                persistSplitRatio(MIN_SPLIT_RATIO);
              } else if (e.key === "End") {
                e.preventDefault();
                persistSplitRatio(MAX_SPLIT_RATIO);
              } else if (e.key === "Enter" || e.key === "0") {
                e.preventDefault();
                persistSplitRatio(DEFAULT_SPLIT_RATIO);
              }
            }}
            className={`group relative hidden w-3 shrink-0 cursor-col-resize select-none items-center justify-center focus:outline-none lg:flex ${
              isDraggingSplit ? "text-emerald-600" : "text-slate-400"
            }`}
          >
            <div
              className={`h-full w-0.5 rounded-full transition ${
                isDraggingSplit
                  ? "bg-emerald-500"
                  : "bg-slate-200 group-hover:bg-emerald-400 group-focus-visible:bg-emerald-500 dark:bg-slate-800"
              }`}
            />
            <span
              className={`absolute flex h-7 w-4 items-center justify-center rounded-full border shadow-xs transition ${
                isDraggingSplit
                  ? "border-emerald-500 bg-emerald-600 text-white"
                  : "border-slate-200 bg-white text-slate-500 group-hover:border-emerald-400 group-hover:text-emerald-600 group-focus-visible:ring-2 group-focus-visible:ring-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              <MoveHorizontal className="h-3 w-3" />
            </span>
          </div>}

          {/* INTERACTIVE QUESTION GROUPS */}
          <div
            aria-hidden={Boolean(activeExplanationQuestionId)}
            className={`${
              isListeningReview
                ? `${mobilePane === "questions" ? "block" : "hidden lg:block"} lg:flex-1 lg:min-w-0 lg:h-full lg:overflow-y-auto p-3.5 sm:p-5 space-y-3.5 ${
                    focusMode ? "flex-1 min-h-0 overflow-y-auto exam-focus-pane" : ""
                  } [&_[id^=question-card-]]:scroll-mt-8`
                : isListening
                ? "mx-auto w-full max-w-5xl min-w-0 space-y-3.5 [&_[id^=question-card-]]:scroll-mt-44 [&_[id^=question-card-]]:scroll-mb-24"
                : `${
                    mobilePane === "questions" ? "block" : "hidden lg:block"
                  } lg:flex-1 lg:min-w-0 lg:h-full lg:overflow-y-auto p-3.5 sm:p-5 space-y-3.5 [&_[id^=question-card-]]:scroll-mt-8 [&_[id^=question-card-]]:scroll-mb-20 ${
                    focusMode ? "flex-1 min-h-0 overflow-y-auto exam-focus-pane" : ""
                  }`
            } ${
              activeExplanationQuestionId
                ? "pointer-events-none select-none opacity-55 transition-opacity"
                : "transition-opacity"
            }`}
          >
            <PenDrawingSurface
              enabled={penMode}
              onEnableChange={setPenMode}
              controller={penController}
              surfaceId="questions"
              allowInteractiveControls
              onDismissActiveInput={dismissPenGapEditSync}
              testId={test.id || test.slug}
              passageIndex={
                practiceMode === "group" && activeGroupEntry
                  ? `${effectiveSectionIdx}-group-${activeGroupEntry.group.id}`
                  : `${effectiveSectionIdx}-questions`
              }
              isEn={isEn}
              persist={!isPreview}
            >
              <div className="space-y-3.5" aria-busy={!draftReady && !graded}>
            {!draftReady && !graded && <DraftLoadingBanner isEn={isEn} />}
            {isListeningReview && <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200">{isEn ? "Answer review" : "Chữa bài"}</h2>}
            {visibleGroupEntries.map((entry) => (
              <AnnotationSurface key={entry.group.id} contextId={`${currentSection.id}::questions:${entry.group.id}`}
                source={`${isEn ? test.title_en : test.title_vi} · ${currentSection.title} · Q${entry.startNumber}–${entry.endNumber}`}
                richText={false} allowTranslate={allowSelectionTranslate} controls={{ annotations, onAddAnnotations: handleAddAnnotations,
                  onUpdateAnnotation: handleUpdateAnnotation, onDeleteAnnotation: handleDeleteAnnotation }}>
              <QuestionGroupRenderer
                group={entry.group}
                diagram={entry.diagram}
                questions={entry.groupQuestions}
                answers={scopedAnswers}
                flagged={flagged}
                graded={graded}
                disabled={!draftReady || submitting}
                fontSize={fontSize}
                isEn={isEn}
                onAnswerChange={(qId, value) => draftReady && !submitting && setAnswers((prev) => applyExamAnswerChange(prev, qId, value))}
                onAnswersPatch={(patch) => draftReady && !submitting && setAnswers((prev) => applyExamAnswersPatch(prev, patch))}
                onToggleFlag={(qId) => draftReady && !submitting && setFlagged((prev) => ({ ...prev, [qId]: !prev[qId] }))}
                onLocateEvidence={handleLocateEvidence}
                onOpenExplanation={(detail) => setActiveExplanationQuestionId(detail.questionId)}
                onJumpToTranscript={isListeningReview && reviewAudio?.transcript?.length ? detail => {
                  const targetEvidence = findListeningAnswerEvidence(reviewAudio.transcript ?? [], detail);
                  if (!targetEvidence) return;
                  setActiveEvidenceQuestion(detail.number);
                  setTranscriptJump({ sectionId: currentSection.id, cueId: targetEvidence.transcriptId });
                  setListeningEvidence({ ...targetEvidence });
                } : undefined}
                onListenEvidence={isListening ? (detail, evidence) => {
                  const index = test.sections.findIndex(section => section.id === detail.sectionId);
                  if (index >= 0 && index !== effectiveSectionIdx) switchSection(index);
                  setActiveEvidenceQuestion(detail.number);
                  if (detail.sectionId) setTranscriptJump({ sectionId: detail.sectionId, cueId: evidence.transcriptId });
                  setMobilePane("passage");
                  setListeningEvidence({ ...evidence });
                } : undefined}
                canLocateEvidence={Boolean(
                  currentSection.passage || currentSection.audioScript
                )}
                activeQuestionId={questionId || null}
                activeEvidenceQuestion={activeEvidenceQuestion}
                matchedEvidenceQuestionIds={matchedEvidenceQuestionIds}
                penMode={penMode}
                penEditingSlotKey={penEditingSlotKey}
                onOpenPenGapEdit={handleOpenPenGapEdit}
                onClosePenGapEdit={handleClosePenGapEdit}
              />
              </AnnotationSurface>
            ))}
              </div>
            </PenDrawingSurface>
          </div>
        </div>
      )}

      <ExamSubmitDialog
        dialogRef={submitDialogRef}
        isEn={isEn}
        answeredCount={scopedAnsweredCount}
        totalCount={scopedQuestions.length}
        unansweredItems={unansweredNavigatorItems}
        flaggedItems={flaggedNavigatorItems}
        submitting={submitting}
        draftReady={draftReady}
        onJumpToQuestion={jumpToQuestion}
        onSubmit={handleSubmit}
      />

      {/* Bottom Question Navigator (Scoped to Full / Part / Group) */}
      <ExamBottomNavigator
        navigatorItems={navigatorItems}
        scopedAnswers={scopedAnswers}
        scopedAnsweredCount={scopedAnsweredCount}
        flagged={flagged}
        graded={graded}
        subsetSummary={subsetSummary}
        reviewFilter={reviewFilter}
        onReviewFilterChange={setReviewFilter}
        effectiveSectionIdx={effectiveSectionIdx}
        activeQuestionId={questionId || null}
        focusMode={focusMode}
        isEn={isEn}
        skill={examSkill}
        onJumpToQuestion={jumpToQuestion}
      />

      {graded && !focusMode && (
        <RelatedTestsCard
          tests={relatedTests}
          hubHref={isListening ? "/tests/listening" : "/tests/reading"}
          hubLabel={
            isListening
              ? isEn
                ? "All Listening Tests"
                : "Xem tất cả đề Listening"
              : isEn
              ? "All Reading Tests"
              : "Xem tất cả đề Reading"
          }
          isEn={isEn}
          compact
        />
      )}

      {/* Focus Lock distraction reminder toast */}
      <FocusDistractionToast
        message={focusLock.distractionToast}
        onDismiss={focusLock.dismissDistractionToast}
        isEn={isEn}
      />

      {/* My Notes & Highlights Drawer (GĐ4) */}
      <AnnotationsDrawer
        open={notesOpen}
        onClose={() => setNotesOpen(false)}
        annotations={annotations}
        sectionLabelsById={sectionLabelsById}
        notesText={notesText}
        onNotesTextChange={setNotesText}
        canUndo={annotationHistory.length > 0}
        onUndo={handleUndoAnnotation}
        onJumpToAnnotation={handleJumpToAnnotation}
        onUpdateAnnotation={handleUpdateAnnotation}
        onDeleteAnnotation={handleDeleteAnnotation}
        onClearAllAnnotations={handleClearAllAnnotations}
        isEn={isEn}
      />

      <ExplanationDrawer
        detail={
          graded && activeExplanationQuestionId
            ? scopedGradedDetails.find((d) => d.questionId === activeExplanationQuestionId) ??
              graded.details.find((d) => d.questionId === activeExplanationQuestionId) ??
              null
            : null
        }
        allDetails={scopedGradedDetails}
        isEn={isEn}
        focusMode={focusMode}
        standalone={isStandaloneExam}
        onClose={() => setActiveExplanationQuestionId(null)}
        onSelectDetail={(next) => {
          setActiveExplanationQuestionId(next.questionId);
          if (practiceMode === "full") {
            const targetIdx = test.sections.findIndex((sec) =>
              sec.questions.some((q) => q.id === next.questionId)
            );
            if (targetIdx >= 0 && targetIdx !== effectiveSectionIdx) {
              setActiveSectionIdx(targetIdx);
            }
          }
        }}
        onLocateEvidence={handleLocateEvidence}
        onSyncReadingEvidence={
          !isListening
            ? (detail) => handleLocateEvidence(detail, { switchMobilePane: false })
            : undefined
        }
        desktopWidthPercent={
          !isListening ? Math.max(36, Math.min(54, 100 - splitRatio)) : undefined
        }
        onListenEvidence={
          isListening
            ? (detail, evidence) => {
                const index = test.sections.findIndex((section) => section.id === detail.sectionId);
                if (index >= 0 && index !== effectiveSectionIdx) switchSection(index);
                setActiveEvidenceQuestion(detail.number);
                if (detail.sectionId) {
                  setTranscriptJump({ sectionId: detail.sectionId, cueId: evidence.transcriptId });
                }
                setMobilePane("passage");
                setListeningEvidence({ ...evidence });
              }
            : undefined
        }
        matchedEvidenceQuestionIds={matchedEvidenceQuestionIds}
      />

      <GuestPartLoginModal
        open={guestLoginModal.open}
        onClose={() => setGuestLoginModal((prev) => ({ ...prev, open: false }))}
        loginHref={guestLoginModal.loginHref}
        title={guestLoginModal.title}
        description={guestLoginModal.description}
        continueLabel={guestLoginModal.continueLabel}
        isEn={isEn}
      />
    </div>
  );
}
