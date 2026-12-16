"use client";

import { rememberStudy } from "@/lib/study-resume";
import { ListeningPlayer } from "./exam/listening-player";
import { ListeningReviewTranscript } from "./exam/listening-review-transcript";
import { ListeningReviewSummary } from "./exam/listening-review-summary";
import { TimePacingCard } from "./exam/time-pacing-card";
import {
  ChallengeIncomingBanner,
  ChallengeInviteButton,
} from "./exam/challenge-banner";
import { analyzeReadingPacing } from "@/lib/time-analytics";
import { ExamLeaveDialog, useExamLeaveGuard } from "./exam/exam-leave-guard";
import { invalidateCompletedTestsCache } from "./exam/completed-test-badge";
import type { ListeningEvidence } from "@/lib/types";
import React, { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  CloudCheck,
  Eye,
  FileText,
  Gauge,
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
  Volume2,
  X,
} from "lucide-react";
import type { IeltsTest, QuestionType } from "@/lib/types";
import type { GradedTestResult, QuestionGradeDetail } from "@/lib/test-grader";
import { normalizeInstructionSpacing, readingPassageTitle } from "@/lib/reading-display";
import { findListeningAnswerEvidence } from "@/lib/listening/playback";
import { locateEvidenceParagraph, resolvePassageEvidenceSpans } from "@/lib/exam-evidence";
import {
  normalizeSectionToGroups,
  resolveSectionDiagramPlacement,
  splitPassageParagraphs,
} from "@/lib/test-groups";
import {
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
import { getQuestionTypeLabel } from "@/lib/progress-shared";
import { trackStartTest, trackSubmitTest } from "@/lib/analytics";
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
import { Card } from "./ui/card";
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
  const [showEvidenceHighlights, setShowEvidenceHighlights] = useState(true);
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

  // Auto-save & submission state
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "local" | "synced" | "conflict">("idle");
  const [dialog, setDialog] = useState<"restore" | "retake" | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const discarded = useRef(false);
  const [questionId, setQuestionId] = useState("");
  useEffect(() => {
    if (dialog) {
      if (dialogRef.current && !dialogRef.current.open) {
        dialogRef.current.showModal();
      }
    } else if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
  }, [dialog]);
  const [restoredInfo, setRestoredInfo] = useState<{
    answeredCount: number;
    updatedAt: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [graded, setGraded] = useState<GradedTestResult | null>(
    () => initialReviewAttempt?.graded ?? null
  );
  const [submittedAttemptId, setSubmittedAttemptId] = useState<string | null>(
    () => initialReviewAttempt?.id ?? (dailyAttemptId ?? null)
  );
  const [reviewFilter, setReviewFilter] = useState<"all" | "wrong" | "blank" | "flagged">("all");
  const [activeExplanationQuestionId, setActiveExplanationQuestionId] = useState<string | null>(null);
  const [resultSummaryCollapsed, setResultSummaryCollapsed] = useState(false);
  const [showScript, setShowScript] = useState(false);
  const [listeningStarted, setListeningStarted] = useState(false);
  const [listeningPracticeControls, setListeningPracticeControls] = useState(false);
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
  const penController = usePenModeController({
    enabled: penMode,
    sectionKey: `${currentSection?.id ?? effectiveSectionIdx}:${practiceMode}:${activeGroupEntry?.group.id ?? "all"}`,
  });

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
    if (isPreview || startTrackedRef.current) return;
    startTrackedRef.current = true;
    trackStartTest({
      testSlug: test.slug,
      skill: test.skill,
      mode: isDaily ? "daily" : practiceMode,
    });
  }, [isPreview, test.slug, test.skill, isDaily, practiceMode]);
  useEffect(() => {
    if (currentSection?.id) {
      activeSectionIdRef.current = currentSection.id;
    }
  }, [currentSection?.id]);

  useEffect(() => {
    if (graded || dialog || !draftReady) return;
    if (!isCountdown && isTimerPaused) return;
    let lastTickMs = Date.now();
    const syncClock = () => {
      const now = Date.now();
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
    const id = setInterval(syncClock, 1000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncClock();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [graded, dialog, draftReady, isCountdown, isTimerPaused]);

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

  useEffect(() => {
    if (!isDaily || !dailyDraftKey || !dailyAnnotationKey) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = readScopedDraft(readLocalDraft(dailyDraftKey), "daily") ?? readScopedDraft(readLocalDraft(snapshotKey), "daily");
      restoreListeningAudio(saved, saved?.activeSectionIdx ?? 0);
      if (saved && (hasMeaningfulDraftContent(saved) || saved.timerSeconds !== totalSeconds)) {
        setDialog("restore");
        setSecondsLeft(Math.min(totalSeconds, saved.timerSeconds));
        setActiveSectionIdx(Math.min(test.sections.length - 1, saved.activeSectionIdx));
        setQuestionId(saved.activeQuestionId ?? "");
      }
      setAnswers(saved?.answers ?? {});
      setFlagged(saved?.flagged ?? {});
      setNotesText(saved?.notesText ?? "");
      setAnnotations(saved?.annotations ?? readAnnotationSnapshot(dailyAnnotationKey));
      setDailyLoadedKey(dailyDraftKey);
    });
    return () => { active = false; };
  }, [isDaily, dailyDraftKey, snapshotKey, dailyAnnotationKey, totalSeconds, test.sections.length]);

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
      const attemptId = remembered ?? createExamAttemptId();
      const nextKey = buildAttemptModeKey(modeKey, attemptId);
      const sourceKey = remembered ? nextKey : modeKey;
      // A legacy browser pointer is only a lookup hint for the API, which checks ownership.
      const legacyHint = !remembered && draftOwnerId
        ? readActiveExamAttempt(browserAttemptStorage, test.slug, modeKey)
        : null;
      const remoteKey = legacyHint ? buildAttemptModeKey(modeKey, legacyHint) : sourceKey;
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
      setQuestionId(merged?.activeQuestionId ?? localDraft?.activeQuestionId ?? "");
      if (merged) {
        restoreListeningAudio(localDraft ?? merged, merged.activeSectionIdx);
        if (hasMeaningfulDraftContent(merged) || merged.timerSeconds !== (isCountdown ? totalSeconds : 0)) setDialog("restore");
        setAnswers(merged.answers);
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
    isTimerPaused,
    flagged,
    annotations,
    notesText,
    isCountdown,
    secondsLeft,
    elapsedSeconds,
    effectiveSectionIdx,
  ]);

  const draftSignature = JSON.stringify({ attemptScope, scopedAnswers, flagged, annotations, notesText, effectiveSectionIdx, questionId, isTimerPaused });
  const savedAttemptKeyRef = useRef<string | null>(null);
  const persistCurrentLocalDraft = useCallback(() => {
    if (discarded.current || dialog || isPreview || graded || !draftReady) return false;
    const key = isDaily ? dailyDraftKey : attemptModeKey ? draftKey(test.slug, attemptModeKey) : null;
    if (!key) return false;
    const payload = buildCurrentDraftPayload();
    // Preserve explicit clears after a draft has previously been saved.
    if (!hasMeaningfulDraftContent(payload) && payload.timerSeconds === (isCountdown ? totalSeconds : 0) && !payload.activeQuestionId && !readLocalDraft(key)) return false;
    const revision = revisionRef.current;
    if (!writeLocalDraft(key, { ...payload, revision: revision?.key === payload.modeKey ? revision.value : undefined })) return false;
    if (!isDaily && isAuthenticated && hasMeaningfulDraftContent(payload)) {
      rememberStudy(draftOwnerId, {
        skill: isListening ? "listening" : "reading", slug: test.slug, title: (isEn ? test.title_en : test.title_vi) || test.slug,
        mode: practiceMode, section: effectiveSectionIdx, group: activeGroupEntry?.group.id,
      });
    }
    if (isDaily && dailyAnnotationKey) writeAnnotationSnapshot(dailyAnnotationKey, payload.annotations);
    return true;
  }, [dialog, isCountdown, totalSeconds, attemptModeKey, dailyDraftKey, dailyAnnotationKey, draftReady, draftKey, isDaily, isPreview, graded, buildCurrentDraftPayload,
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

  useEffect(() => {
    if (!draftReady || dialog || graded || isPreview) return;
    const timer = window.setInterval(() => saveLocal(), 5000);
    return () => window.clearInterval(timer);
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
    }, 2500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [dialog, isDaily, isPreview, graded, isAuthenticated, attemptModeKey, draftSignature, draftKey, draftOwnerId]);

  // Persist review-time annotations whenever the learner adds/edits/deletes highlights after submit
  useEffect(() => {
    if (!graded || isPreview || !submittedAttemptId) return;
    writeAnnotationSnapshot(`onielts_review_annotations_v1:${submittedAttemptId}`, annotations);
  }, [graded, isPreview, submittedAttemptId, annotations]);

  // Warn via beforeunload & in-app leave dialog when an unsubmitted exam has active progress
  const hasUnsavedWork =
    !isPreview &&
    !graded &&
    dialog !== "restore" && draftReady &&
    (effectiveSectionIdx !== safeInitialSectionIdx || questionId !== "" || Object.values(flagged).some(Boolean) || scopedAnsweredCount > 0 ||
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

  const switchSection = (nextIdx: number, continuePlayback = false) => {
    if (submitting && practiceMode === "part") return;
    if (nextIdx === activeSectionIdx || nextIdx < 0 || nextIdx >= test.sections.length) return;
    if (!isAuthenticated && !isPreview && !isDaily && nextIdx > 0) {
      setGuestLoginModal({
        open: true,
        loginHref: `/auth?next=${encodeURIComponent(`/tests/${test.slug}?mode=part&part=${nextIdx + 1}`)}`,
      });
      return;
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
    setQuestionId("");
    setActiveSectionIdx(nextIdx);
  };

  const handleChangePracticeMode = (nextMode: ExamPracticeMode) => {
    if (isDaily || submitting || isFocusLocked || nextMode === practiceMode) return;
    if (!isAuthenticated && !isPreview && nextMode !== "part") {
      setGuestLoginModal({
        open: true,
        loginHref: `/auth?next=${encodeURIComponent(`/tests/${test.slug}`)}`,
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
    setResultSummaryCollapsed(false);
    setNotesOpen(false);
    setEvidenceHighlight(null);
    setActiveEvidenceQuestion(null);
    setActiveExplanationQuestionId(null);
    setShowEvidenceHighlights(true);
    setIsFocusLocked(false);
    setPenMode(false);
    focusLock.resetDistractionCount();
    setDialog(null);

    setAnswers({});
    setFlagged({});
    setAnnotations([]);
    setNotesText("");
    setAnnotationHistory([]);
    setSecondsLeft(totalSeconds);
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
      setShowEvidenceHighlights(true);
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

    setShowEvidenceHighlights(true);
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
      await el.play();
      setMp3Playing(true);
    } else {
      el.pause();
      setMp3Playing(false);
    }
  };

  const restartMp3 = async () => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    el.playbackRate = audioRate;
    await el.play();
    setMp3Playing(true);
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
    setGuestLoginModal({
      open: true,
      loginHref: `/auth?next=${encodeURIComponent(returnUrl)}`,
      title: isEn
        ? "Sign in free to submit & see your score"
        : "Đăng nhập miễn phí để nộp bài & xem điểm",
      description: isEn
        ? "Your Part 1 answers are safely saved in this browser and will be restored right after sign-in (Google or Email, ~10 seconds) so you can submit and view bilingual explanations."
        : "Đáp án Phần 1 bạn vừa làm đã được lưu tạm và sẽ tự động khôi phục ngay sau khi đăng nhập (Google hoặc Email, mất ~10 giây, miễn phí 100%) để nộp bài, xem điểm và lời giải chi tiết.",
      continueLabel: isEn ? "Keep practicing Part 1" : "Tiếp tục làm Phần 1",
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
    if (submitting || graded || !draftReady) return;
    if (!isAuthenticated && !isPreview && !isDaily) {
      submitDialogRef.current?.close();
      openGuestSubmitModal();
      return;
    }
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
      setSubmitting(false);
    }
  };

  const triggerTimeUpAutoSubmit = useEffectEvent(() => {
    void handleSubmit();
  });

  // Auto-submit cleanly when countdown reaches 00:00 in Full Test or Daily Exam mode
  useEffect(() => {
    if (!isCountdown || graded || submitting || dialog || !draftReady) return;
    if (secondsLeft > 0) {
      autoSubmittedRef.current = false;
      return;
    }
    if (autoSubmittedRef.current) return;
    autoSubmittedRef.current = true;
    triggerTimeUpAutoSubmit();
  }, [isCountdown, secondsLeft, graded, submitting, dialog, draftReady]);

  const jumpToQuestion = (qId: string, sectionIndex: number) => {
    setQuestionId(qId);
    setMobilePane("questions");
    if (practiceMode === "full" && sectionIndex !== effectiveSectionIdx) {
      switchSection(sectionIndex);
    }
    if (isListening && graded) {
      const targetSection = test.sections[sectionIndex];
      const detail = graded.details.find((d) => d.questionId === qId);
      const targetAudio = targetSection && graded.listeningSections?.find((s) => s.id === targetSection.id);
      const targetEvidence = detail && targetAudio?.transcript?.length
        ? findListeningAnswerEvidence(targetAudio.transcript, detail)
        : undefined;
      if (targetSection && targetEvidence) {
        setTranscriptJump({ sectionId: targetSection.id, cueId: targetEvidence.transcriptId });
      }
    }
    setTimeout(() => {
      document.getElementById(`question-card-${qId}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, sectionIndex !== effectiveSectionIdx ? 60 : 20);
  };

  const textSizeCls =
    fontSize === "sm"
      ? "text-xs leading-6"
      : fontSize === "lg"
      ? "text-base leading-8"
      : "text-sm leading-7";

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
  // Allow the Focus Mode container to scroll cleanly when showing an expanded result summary
  const allowFocusOuterScroll =
    focusMode && (isListening || (Boolean(graded) && !resultSummaryCollapsed));

  return (
    <div
      data-disable-translate={!allowSelectionTranslate ? "true" : undefined}
      onFocusCapture={event => {
      const id = event.target.closest('[id^="question-card-"]')?.id;
      if (id && !graded) setQuestionId(id.slice("question-card-".length));
    }}
      className={
        focusMode
          ? `fixed inset-0 z-50 exam-focus-shell flex flex-col gap-3 bg-slate-50 px-3 py-3 sm:px-5 dark:bg-slate-950 ${
              allowFocusOuterScroll ? "overflow-y-auto exam-focus-pane" : "overflow-hidden"
            }`
          : "mx-auto max-w-[1440px] space-y-4 px-4 py-6 sm:px-6"
      }
    >
      <dialog ref={dialogRef} aria-labelledby="exam-progress-prompt" onCancel={e => e.preventDefault()}
        className="fixed inset-0 m-auto w-[min(92vw,26rem)] rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 dark:border-slate-800 dark:bg-slate-900 dark:text-white">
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
          <Button onClick={() => {
            if (dialog === "restore" && questionId) requestAnimationFrame(() => document.getElementById(`question-card-${questionId}`)?.scrollIntoView({ block: "center" }));
            setDialog(null);
          }}>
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

      {/* Computer-Delivered Top Exam Bar (grouped cleanly with Listening audio bar to prevent sticky collision) */}
      <div
        className={`${
          focusMode ? "shrink-0" : isPreview ? "sticky top-2 z-30" : "sticky top-16 z-30"
        } space-y-2`}
      >
        <div
          className={`flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white py-2.5 pr-3 sm:pr-4 max-sm:gap-1.5 max-sm:py-2 max-sm:pr-2 shadow-sm dark:border-slate-800 dark:bg-slate-900 ${
            focusLock.needsFullscreenTopLeftInset ? "pl-14" : "pl-3 sm:pl-4 max-sm:pl-2"
          }`}
        >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {!isDaily && !isPreview && (
            <Link
              href={isListening ? "/tests/listening" : "/tests/reading"}
              aria-disabled={isFocusLocked}
              tabIndex={isFocusLocked ? -1 : undefined}
              onClick={(e) => {
                if (isFocusLocked) e.preventDefault();
              }}
              className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 ${
                isFocusLocked ? "pointer-events-none opacity-45" : ""
              }`}
              title={
                isFocusLocked
                  ? isEn
                    ? "Focus Lock is active"
                    : "Đang khóa tập trung"
                  : isEn
                  ? "Back to test list"
                  : "Quay lại danh sách đề"
              }
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden xl:inline">{isEn ? "Tests" : "Kho đề"}</span>
            </Link>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge className={!isDaily && saveStatus !== "idle" && !graded ? "max-sm:hidden" : undefined}>{test.skill.toUpperCase()}</Badge>
              <Badge className="hidden 2xl:inline-flex" variant="secondary">
                {test.module === "academic" ? "Academic" : "General"}
              </Badge>
              <Badge className="hidden 2xl:inline-flex" variant="secondary">
                {scopedQuestions.length} {isEn ? "questions" : "câu"}
              </Badge>
              {isDaily && <Badge variant="amber">Daily Sprint</Badge>}
              {!isDaily && practiceMode === "part" && (
                <Badge variant="amber">
                  {isEn ? "Part Practice" : "Luyện từng phần"}
                </Badge>
              )}
              {!isDaily && practiceMode === "group" && (
                <Badge variant="amber">
                  {isEn ? "Group Practice" : "Luyện theo dạng"}
                </Badge>
              )}
              {!isDaily && saveStatus !== "idle" && !graded && (
                <span
                  aria-live="polite"
                  className="inline-flex max-sm:flex-wrap items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                >
                  {saveStatus === "conflict" ? (
                    <>
                      {isEn ? "A newer server draft exists." : "Máy chủ có bản nháp mới hơn."}
                      <button type="button" className="font-bold underline" onClick={() => {
                        startNextAttempt(true);
                        setSaveStatus("local");
                      }}>
                        {isEn ? "Save mine as a separate attempt" : "Lưu bản này thành lượt riêng"}
                      </button>
                    </>
                  ) : saveStatus === "saving" ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin text-emerald-600" />
                      {isEn ? "Saving..." : "Đang lưu..."}
                    </>
                  ) : saveStatus === "synced" ? (
                    <>
                      <CloudCheck className="h-3 w-3 text-emerald-600" />
                      {isEn ? "Synced" : "Đã đồng bộ"}
                    </>
                  ) : (
                    <>
                      <HardDrive className="h-3 w-3 text-emerald-600" />
                      {isEn ? "Saved locally" : "Đã lưu cục bộ"}
                    </>
                  )}
                </span>
              )}
            </div>
            <h1 className="ht-tests-exam-h1 mt-0.5 truncate text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              {isEn ? test.title_en : test.title_vi}
            </h1>
          </div>
        </div>

        <div className="contents sm:flex sm:shrink-0 sm:flex-wrap lg:flex-nowrap sm:items-center sm:gap-1.5">
          <div className="order-last flex w-full flex-wrap items-center justify-between gap-1 sm:contents max-sm:[&_button]:min-h-11 max-sm:[&_button]:min-w-11 max-sm:[&_button]:px-2">
          {/* Timer (Countdown for Full/Daily; Count-up + Pause/Resume for Part/Group; Elapsed taken after Submit) */}
          <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
            <div
              title={
                graded
                  ? isEn
                    ? "Total time taken"
                    : "Tổng thời gian đã làm"
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-bold tabular-nums ${
                !graded && isCountdown && secondsLeft < 300
                  ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
                  : "text-slate-800 dark:text-slate-100"
              }`}
            >
              <Clock className="h-4 w-4 text-emerald-600" />
              {graded
                ? formatDuration(
                    isCountdown ? Math.max(0, totalSeconds - secondsLeft) : elapsedSeconds
                  )
                : formatDuration(isCountdown ? secondsLeft : elapsedSeconds)}
            </div>
            {!isCountdown && !graded && (
              <button
                type="button"
                onClick={() => setIsTimerPaused((v) => !v)}
                aria-label={
                  isTimerPaused
                    ? isEn
                      ? "Resume practice timer"
                      : "Tiếp tục đếm giờ"
                    : isEn
                    ? "Pause practice timer"
                    : "Tạm dừng đồng hồ"
                }
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white hover:text-emerald-700 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
                title={
                  isTimerPaused
                    ? isEn
                      ? "Resume timer"
                      : "Tiếp tục"
                    : isEn
                    ? "Pause timer"
                    : "Tạm dừng"
                }
              >
                {isTimerPaused ? (
                  <Play className="h-3.5 w-3.5" />
                ) : (
                  <Pause className="h-3.5 w-3.5" />
                )}
              </button>
            )}
          </div>

          {/* Undo last highlight/note change (Ctrl/Cmd+Z) */}
          {annotationHistory.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleUndoAnnotation}
              title={isEn ? "Undo highlight/note (Ctrl/Cmd+Z)" : "Hoàn tác tô sáng/ghi chú (Ctrl/Cmd+Z)"}
              aria-label={isEn ? "Undo highlight or note" : "Hoàn tác tô sáng hoặc ghi chú"}
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span className="hidden 2xl:inline">
                {isEn ? "Undo" : "Hoàn tác"}
              </span>
            </Button>
          )}

          {/* Pen / Apple Pencil Mode toggle (shown during exam; hidden in review mode to reduce toolbar clutter) */}
          {currentSection && !graded && (
            <Button
              type="button"
              size="sm"
              variant={penMode ? "default" : "outline"}
              aria-pressed={penMode}
              onClick={() => setPenMode((prev) => !prev)}
              title={
                penMode
                  ? isEn
                    ? "Turn off Pen Mode (return to text selection)"
                    : "Tắt Chế độ bút (quay lại bôi đen văn bản)"
                  : isEn
                  ? "Enable Pen / Apple Pencil Mode on passage and questions"
                  : "Bật Chế độ bút để gạch chân, khoanh từ trực tiếp trên bài đọc và câu hỏi"
              }
            >
              <PenTool className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">
                {isEn ? "Pen Mode" : "Chế độ bút"}
              </span>
            </Button>
          )}

          {/* My Notes & Highlights drawer trigger */}
          <Button
            type="button"
            size="sm"
            variant={notesOpen ? "secondary" : "outline"}
            aria-label={isEn ? "My Notes" : "Ghi chú của tôi"}
            aria-expanded={notesOpen}
            onClick={() => setNotesOpen((v) => !v)}
          >
            <StickyNote className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">
              {isEn ? "My Notes" : "Ghi chú của tôi"}
            </span>
            {annotations.length > 0 && (
              <span className="rounded-full bg-emerald-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                {annotations.length}
              </span>
            )}
          </Button>

          {/* Font size: compact 1-tap cycle on mobile/tablet, full A-/A/A+ bar on md+ */}
          <button
            type="button"
            onClick={() =>
              setFontSize((prev) => (prev === "sm" ? "base" : prev === "base" ? "lg" : "sm"))
            }
            aria-label={isEn ? "Cycle font size" : "Đổi cỡ chữ"}
            title={
              isEn
                ? `Font size: ${fontSize.toUpperCase()} (tap to change)`
                : `Cỡ chữ: ${fontSize === "sm" ? "Nhỏ" : fontSize === "base" ? "Vừa" : "Lớn"} (bấm để đổi)`
            }
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 md:hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
          >
            {fontSize === "sm" ? "A-" : fontSize === "base" ? "Aa" : "A+"}
          </button>
          <div
            role="group"
            aria-label={isEn ? "Font size" : "Cỡ chữ"}
            className="hidden md:flex items-center rounded-lg border border-slate-200 dark:border-slate-700"
          >
            {(["sm", "base", "lg"] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                aria-pressed={fontSize === sz}
                onClick={() => setFontSize(sz)}
                className={`px-2 py-1 text-xs font-bold cursor-pointer ${
                  fontSize === sz
                    ? "bg-emerald-600 text-white rounded-md"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {sz === "sm" ? "A-" : sz === "base" ? "A" : "A+"}
              </button>
            ))}
          </div>

          {/* Focus Mode toggle */}
          <Button
            type="button"
            size="sm"
            variant={focusMode ? "default" : "outline"}
            aria-pressed={focusMode}
            aria-disabled={isFocusLocked}
            onClick={toggleFocusMode}
            className={isFocusLocked ? "opacity-65" : undefined}
            title={
              isFocusLocked
                ? isEn
                  ? "Focus Mode is locked — hold the lock button for 1.5s to unlock"
                  : "Đang khóa tập trung — Nhấn giữ nút ổ khóa 1,5 giây để mở"
                : focusMode
                ? isEn
                  ? "Exit Focus Mode (Esc)"
                  : "Thoát chế độ Tập trung (Esc)"
                : isEn
                ? "Enter Focus Mode"
                : "Chế độ Tập trung (Toàn màn hình)"
            }
          >
            {focusMode ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden xl:inline">
              {focusMode
                ? isEn
                  ? "Exit Focus"
                  : "Thoát tập trung"
                : isEn
                ? "Focus"
                : "Tập trung"}
            </span>
          </Button>

          {/* Focus Lock button (🔒 hold 1.5s to unlock) — hide on compact phones unless locked */}
          {!graded && (
            <div className={isFocusLocked ? "inline-flex" : "hidden sm:inline-flex"}>
              <FocusLockButton
                isLocked={isFocusLocked}
                onLock={handleActivateFocusLock}
                onUnlock={handleReleaseFocusLock}
                isEn={isEn}
                hintSignal={lockHintSignal}
              />
            </div>
          )}

          {/* 1-tap recovery back into native fullscreen if iPadOS Safari exited it */}
          <FocusReenterFullscreenButton
            visible={focusLock.showReenterFullscreen}
            onReenter={focusLock.reenterFullscreen}
            isEn={isEn}
          />

          </div>
          {!graded ? (
            <Button
              type="button"
              id="submit-test-btn"
              className="max-sm:min-h-11 max-sm:px-2.5 max-sm:text-xs"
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
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {isEn
                ? `Submit (${scopedAnsweredCount}/${scopedQuestions.length})`
                : `Nộp bài (${scopedAnsweredCount}/${scopedQuestions.length})`}
            </Button>
          ) : (
            <div className="flex items-center gap-1.5">
              {!isDaily && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="max-sm:min-h-10"
                  onClick={handleResetSession}
                >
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
          <div className="flex justify-end">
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
                  ? "Draw on passage & questions · Tap answers normally"
                  : "Vẽ được cả bài đọc & câu hỏi · Vẫn bấm chọn/gõ đáp án bình thường"
              }
            />
          </div>
        )}

        {isListening && listeningSection?.audioUrl && (
          <div ref={listeningAudioRef} className="shrink-0 space-y-1 rounded-xl bg-white/95 shadow-sm backdrop-blur-md dark:bg-slate-950/95">
            {listeningExam && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-1.5">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Audio · {listeningSection.title}
                </p>
                <button
                  type="button"
                  aria-pressed={listeningPracticeControls}
                  onClick={() => setListeningPracticeControls((prev) => !prev)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                    listeningPracticeControls
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:border-emerald-300 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                  title={
                    isEn
                      ? "Toggle -5s/+5s seek and playback speed without interrupting audio"
                      : "Bật/tắt nút tua ±5 giây và tốc độ phát mà không làm gián đoạn audio"
                  }
                >
                  <Gauge className="h-3 w-3 shrink-0" aria-hidden />
                  <span>
                    {listeningPracticeControls
                      ? isEn
                        ? "Seek & speed: On"
                        : "Tua & tốc độ: Đang mở"
                      : isEn
                        ? "Unlock seek & speed"
                        : "Mở tua & tốc độ"}
                  </span>
                </button>
              </div>
            )}
            <ListeningPlayer
              key={`${listeningSection.id}:${modeKey}:${listeningExam}:${audioEpoch}:${draftReady}`}
              section={listeningSection}
              exam={listeningExam && !listeningPracticeControls}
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

      {/* Practice Mode Selector + Section / Group Bar (Hidden in Daily Sprint) */}
      {!isDaily && (
        <div className="shrink-0 flex flex-col gap-2 rounded-2xl border border-slate-200 bg-slate-50/90 p-2.5 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* 3 Practice Modes */}
            <div
              role="tablist"
              aria-label={isEn ? "Practice mode" : "Chế độ luyện tập"}
              className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 max-sm:grid max-sm:w-full max-sm:auto-cols-fr max-sm:grid-flow-col max-sm:[&>*]:min-h-11 max-sm:[&>*]:justify-center max-sm:[&>*]:px-1 max-sm:[&_svg]:hidden dark:border-slate-700 dark:bg-slate-950"
            >
              {(
                [
                  {
                    id: "full" as const,
                    labelVi: `Thi đủ đề (${totalQuestionCount} câu)`,
                    labelEn: `Full Test (${totalQuestionCount}Q)`,
                    icon: CheckCircle2,
                  },
                  {
                    id: "part" as const,
                    labelVi: "Luyện từng phần",
                    labelEn: "Practice Part",
                    icon: Layers,
                  },
                  {
                    id: "group" as const,
                    labelVi: "Luyện theo dạng",
                    labelEn: isListening ? "Practice by Question Type" : "Practice Group",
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
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      active
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {isEn ? item.labelEn : item.labelVi}
                  </button>
                );
              })}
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
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Headphones className="h-3.5 w-3.5" />
                    {isEn ? "Dictation" : "Nghe chép"}
                    <Lock className="h-3 w-3 opacity-60" aria-hidden="true" />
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
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 ${
                      isFocusLocked ? "pointer-events-none opacity-45" : ""
                    }`}>
                    <Headphones className="h-3.5 w-3.5" />
                    {isEn ? "Dictation" : "Nghe chép"}
                  </Link>
                )
              )}
            </div>

            {/* Prev / Next Section (desktop/tablet; mobile uses direct section pills right below) or Reset */}
            <div className="flex flex-wrap items-center gap-1.5 max-sm:[&>button]:min-h-10">
              {practiceMode !== "group" && test.sections.length > 1 && (
                <div className="hidden items-center gap-1.5 sm:flex">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={effectiveSectionIdx === 0}
                    onClick={() => switchSection(effectiveSectionIdx - 1)}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    {isEn ? "Prev" : "Phần trước"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={effectiveSectionIdx === test.sections.length - 1}
                    onClick={() => switchSection(effectiveSectionIdx + 1)}
                  >
                    {isEn ? "Next" : "Phần tiếp"}
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
              {!graded && hasUnsavedWork && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={isFocusLocked}
                  onClick={handleResetSession}
                  className="text-slate-500 hover:text-red-600"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {isEn ? "Retake" : "Làm lại bài"}
                </Button>
              )}
            </div>
          </div>

          {/* Section Pills (Full & Part modes) */}
          {practiceMode !== "group" && test.sections.length > 1 && (
            <div className="flex flex-wrap gap-1.5 max-sm:grid max-sm:grid-cols-[repeat(auto-fit,minmax(70px,1fr))]">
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
                    className={`inline-flex items-center gap-2 rounded-xl px-3 max-sm:min-h-11 max-sm:flex-col max-sm:justify-center max-sm:gap-0.5 max-sm:px-0.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                      isActive
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span>
                      {sectionUnitLabel} {idx + 1} <span className="max-sm:sr-only">(Q{qStart}–{qEnd})</span>
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] ${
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
                        ? `${isEn ? "✓" : "Đúng"} ${secCorrect}/${sec.questions.length}`
                        : `${secAnswered}/${sec.questions.length}`}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Question Group Picker (Group Practice mode) */}
          {practiceMode === "group" && allGroupEntries.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="practice-group-select"
                className="text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                {isEn ? "Select Question Group:" : "Chọn nhóm câu hỏi:"}
              </label>
              <select
                id="practice-group-select"
                value={activeGroupEntry?.group.id ?? ""}
                onChange={(e) => handleSelectGroup(e.target.value)}
                className="min-w-[260px] flex-1 max-w-xl rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
        <div className="shrink-0 space-y-2">
          <ListeningReviewSummary
            graded={graded}
            isEn={isEn}
            isSubsetPractice={Boolean(subsetSummary)}
            onSwitchToFullTest={subsetSummary ? () => handleChangePracticeMode("full") : undefined}
            distractionCount={focusLock.distractionCount}
            usedFocusLock={focusLock.usedFocusLock}
          />
        </div>
      )}
      {graded && !isListening && (
        <div className="shrink-0 space-y-4">
        {resultSummaryCollapsed ? (
          <div
            id="test-result-summary"
            className="scroll-mt-44 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-2.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/40"
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-extrabold text-white">
                {subsetSummary
                  ? `${isEn ? "Practice" : "Luyện tập"} ${subsetSummary.accuracyPercent}%`
                  : graded.isFullIeltsTest && graded.bandScore !== null
                  ? `Band ${graded.bandScore.toFixed(1)}`
                  : `${graded.accuracyPercent}%`}
              </span>
              <span className="font-bold text-slate-900 dark:text-white">
                {subsetSummary
                  ? isEn
                    ? `Score: ${subsetSummary.rawScore}/${subsetSummary.maxScore} (${subsetSummary.accuracyPercent}%)`
                    : `Đúng ${subsetSummary.rawScore}/${subsetSummary.maxScore} câu (${subsetSummary.accuracyPercent}%)`
                  : isEn
                  ? `Score: ${graded.rawScore}/${graded.maxScore} (${graded.accuracyPercent}%)`
                  : `Đúng ${graded.rawScore}/${graded.maxScore} câu (${graded.accuracyPercent}%)`}
              </span>
              {(focusLock.distractionCount > 0 || focusLock.usedFocusLock) && (
                <span className="rounded-lg border border-slate-200 bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300">
                  {isEn
                    ? `Times left exam room: ${focusLock.distractionCount}`
                    : `Số lần rời phòng thi: ${focusLock.distractionCount}`}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/progress"
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                {isEn ? "Progress →" : "Xem Tiến độ →"}
              </Link>
              <button
                type="button"
                onClick={() => setResultSummaryCollapsed(false)}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
              >
                {isEn ? "Expand score & breakdown" : "Xem bảng điểm"}
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
        <div
          id="test-result-summary"
          className="scroll-mt-44 grid gap-5 lg:grid-cols-12"
        >
          <Card className="p-6 lg:col-span-5 flex items-center gap-5 bg-emerald-50/50 dark:bg-emerald-950/30">
            {subsetSummary ? (
              <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm dark:bg-emerald-700">
                <span className="text-[10px] font-semibold uppercase opacity-85">
                  {isEn ? "Practice" : "Luyện tập"}
                </span>
                <span className="text-3xl font-bold">
                  {subsetSummary.accuracyPercent}%
                </span>
              </div>
            ) : graded.isFullIeltsTest && graded.bandScore !== null ? (
              <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
                <span className="text-[11px] font-semibold uppercase opacity-85">
                  Band
                </span>
                <span className="text-4xl font-bold">
                  {graded.bandScore.toFixed(1)}
                </span>
              </div>
            ) : (
              <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm dark:bg-emerald-700">
                <span className="text-[10px] font-semibold uppercase opacity-85">
                  {isEn ? "Accuracy" : "Chính xác"}
                </span>
                <span className="text-3xl font-bold">
                  {graded.accuracyPercent}%
                </span>
              </div>
            )}
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {subsetSummary
                  ? isEn
                    ? "Practice Session Completed!"
                    : "Hoàn thành phiên luyện tập!"
                  : isEn
                  ? "Test Completed!"
                  : "Hoàn thành bài thi!"}
              </h2>
              <p className="mt-1 text-sm font-semibold text-slate-700 dark:text-slate-300">
                {(() => {
                  const scopedDetails = subsetSummary
                    ? graded.details.filter((d) => scopedQuestions.some((q) => q.id === d.questionId))
                    : graded.details;
                  const wrongCount = scopedDetails.filter((d) => !d.isCorrect && d.userAnswer.trim()).length;
                  const blankCount = scopedDetails.filter((d) => !d.userAnswer.trim()).length;
                  const raw = subsetSummary ? subsetSummary.rawScore : graded.rawScore;
                  const max = subsetSummary ? subsetSummary.maxScore : graded.maxScore;
                  const pct = subsetSummary ? subsetSummary.accuracyPercent : graded.accuracyPercent;
                  return isEn
                    ? `Correct ${raw}/${max} (${pct}%) · Wrong ${wrongCount} · Blank ${blankCount}`
                    : `Đúng ${raw}/${max} câu (${pct}%) · Sai ${wrongCount} · Bỏ trống ${blankCount}`;
                })()}
              </p>
              {subsetSummary ? (
                <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                  {isEn
                    ? "Part/Group practice mode: switch to Full Test (40 questions) for an official IELTS Band score."
                    : "Chế độ luyện từng phần / theo dạng: chuyển sang Thi đủ đề 40 câu để tính Band IELTS chính thức."}
                </p>
              ) : !graded.isFullIeltsTest ? (
                <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                  {isEn
                    ? "Short practice sprint (< 40 questions): official IELTS Band score is only calculated on full 40-question tests."
                    : "Đề rút gọn (< 40 câu): chỉ hiển thị tỷ lệ % chính xác, không quy đổi Band IELTS chính thức."}
                </p>
              ) : null}
              {(focusLock.distractionCount > 0 || focusLock.usedFocusLock) && (
                <p className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300">
                  {isEn
                    ? `Times left exam room: ${focusLock.distractionCount}`
                    : `Số lần rời phòng thi: ${focusLock.distractionCount}`}
                </p>
              )}
              <p className="mt-1 text-xs text-slate-500">
                {isEn
                  ? "Review bilingual explanations (VI + EN) for every question below."
                  : "Xem đáp án và giải thích chi tiết song ngữ VI + EN cho từng câu bên dưới."}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link
                  href="/progress"
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  {isEn ? "View Learning Progress →" : "Xem Tiến độ học tập →"}
                </Link>
                <ChallengeInviteButton
                  pathname={isDaily ? "/daily-exam" : `/tests/${test.slug}`}
                  testTitle={isEn ? test.title_en : test.title_vi}
                  bandScore={subsetSummary ? null : graded.bandScore}
                  rawScore={subsetSummary ? subsetSummary.rawScore : graded.rawScore}
                  maxScore={subsetSummary ? subsetSummary.maxScore : graded.maxScore}
                  durationSeconds={
                    isCountdown
                      ? Math.max(1, totalSeconds - secondsLeft)
                      : Math.max(1, elapsedSeconds)
                  }
                  isEn={isEn}
                />
                {subsetSummary && (
                  <button
                    type="button"
                    onClick={() => handleChangePracticeMode("full")}
                    className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
                  >
                    {isEn ? "Try Full 40-Q Test" : "Thi đủ đề 40 câu"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setResultSummaryCollapsed(true)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                >
                  {isEn ? "Collapse score summary" : "Thu gọn bảng điểm"}
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </Card>

          <Card className="p-6 lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {isEn
                  ? "Mistake Analysis by Question Type"
                  : "Phân tích độ chính xác theo từng dạng câu hỏi"}
              </h3>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(
                subsetSummary
                  ? subsetSummary.breakdownByType
                  : graded.breakdownByType
              ).map(([type, stat]) => {
                if (!stat) return null;
                const pct = Math.round(
                  (stat.correct / Math.max(1, stat.total)) * 100
                );
                return (
                  <div
                    key={type}
                    className="rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>
                        {getQuestionTypeLabel(type as QuestionType, isEn)}
                      </span>
                      <span
                        className={
                          pct >= 70 ? "text-emerald-600" : "text-amber-600"
                        }
                      >
                        {stat.correct}/{stat.total} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full ${
                          pct >= 70 ? "bg-emerald-600" : "bg-amber-500"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {test.skill === "reading" && (() => {
            const pacing = analyzeReadingPacing(
              test.sections,
              graded.sectionDurations
            );
            return pacing ? (
              <TimePacingCard
                report={pacing}
                isEn={isEn}
                className="lg:col-span-12"
              />
            ) : null;
          })()}
        </div>
        )}
        </div>
      )}

      {/* MOBILE VIEW SWITCHER (< lg) — Reading & Listening Review */}
      {currentSection && (!isListening || isListeningReview) && (
        <div
          role="tablist"
          aria-label={isEn ? "Exam view switcher" : "Chuyển đổi khung xem"}
          className="grid shrink-0 grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-slate-100 p-1 lg:hidden dark:border-slate-800 dark:bg-slate-900"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === "passage"}
            onClick={() => setMobilePane("passage")}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition cursor-pointer ${
              mobilePane === "passage"
                ? "bg-white text-emerald-700 shadow-xs dark:bg-slate-800 dark:text-emerald-300"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            {isListeningReview ? <Headphones className="h-4 w-4" /> : <BookOpen className="h-4 w-4" />}
            {isListeningReview
              ? "Transcript"
              : isEn
              ? "Reading Passage"
              : "Bài đọc"}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === "questions"}
            onClick={() => setMobilePane("questions")}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition cursor-pointer ${
              mobilePane === "questions"
                ? "bg-white text-emerald-700 shadow-xs dark:bg-slate-800 dark:text-emerald-300"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            <FileText className="h-4 w-4" />
            {graded
              ? isEn
                ? `Answer Review (${scopedQuestions.length})`
                : `Chữa bài (${scopedQuestions.length})`
              : isEn
              ? `Questions (${scopedAnsweredCount}/${scopedQuestions.length})`
              : `Câu hỏi (${scopedAnsweredCount}/${scopedQuestions.length})`}
          </button>
        </div>
      )}

      {/* COMPUTER-DELIVERED RESIZABLE SPLIT-PANE WORKSPACE */}
      {currentSection && (
        <div
          key={currentSection.id}
          ref={splitContainerRef}
          style={{ "--exam-split": `${splitRatio}%` } as React.CSSProperties}
          className={isListeningReview ? "grid w-full items-start gap-4 lg:grid-cols-2"
            : isListening ? "w-full space-y-4" : `flex flex-col lg:flex-row lg:items-stretch gap-4 lg:gap-0 ${
            focusMode
              ? allowFocusOuterScroll
                ? "shrink-0 lg:h-[74dvh] lg:min-h-[520px]"
                : "flex-1 min-h-0"
              : "lg:h-[calc(100vh-14rem)] lg:min-h-[540px] lg:max-h-[820px]"
          }`}
        >
          {isListeningReview && <ListeningReviewTranscript
            cues={reviewAudio?.transcript}
            script={reviewAudio?.audioScript}
            jump={transcriptJump?.sectionId === currentSection.id ? transcriptJump : undefined}
            details={graded?.details.filter(detail => detail.sectionId === currentSection.id) ?? []}
            playerRef={listeningAudioRef}
            isEn={isEn}
            focusMode={focusMode}
            className={mobilePane === "passage" ? "block" : "hidden lg:block"}
            onListen={evidence => setListeningEvidence({ ...evidence })}
          />}
          {/* Reading passage and optional legacy section material */}
          {!isListeningReview && (!isListening || currentSection.passage || currentSection.audioScript && !currentSection.audioUrl ||
            currentSection.headingBank || sectionGroupsList[effectiveSectionIdx]?.passageDiagram) && <Card
            className={`${
              isListening ? "block" : mobilePane === "passage" ? "block" : "hidden lg:block"
            } p-5 sm:p-6 space-y-5 ${isListening ? "" : "lg:basis-[var(--exam-split)] lg:grow-0 lg:shrink-0 lg:min-w-0 lg:h-full lg:overflow-y-auto"} ${
              focusMode && !isListening ? "flex-1 min-h-0 overflow-y-auto exam-focus-pane" : ""
            }`}
          >
            <div>
              <h2 className="ht-tests-h2 text-lg font-bold text-slate-900 dark:text-white">
                {test.skill === "reading" ? readingPassageTitle(currentSection.title, effectiveSectionIdx + 1) : currentSection.title}
              </h2>
              {currentSection.instruction && (
                <p className="mt-1 text-xs text-slate-500">
                  {normalizeInstructionSpacing(currentSection.instruction)}
                </p>
              )}
            </div>

            {/* REAL MP3 AUDIO PLAYER (Preferred when audioUrl is present) */}
            {currentSection.audioUrl && !isListening ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                <audio
                  ref={audioRef}
                  key={currentSection.audioUrl}
                  src={currentSection.audioUrl}
                  preload="metadata"
                  onTimeUpdate={(e) => setMp3Time(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) =>
                    setMp3Duration(e.currentTarget.duration || 0)
                  }
                  onEnded={() => setMp3Playing(false)}
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Button type="button" size="sm" onClick={toggleMp3Play}>
                      {mp3Playing ? (
                        <>
                          <Pause className="h-4 w-4" />
                          {isEn ? "Pause" : "Tạm dừng"}
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4" />
                          {isEn ? "Play Audio" : "Phát file nghe"}
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={restartMp3}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {isEn ? "Restart" : "Nghe lại"}
                    </Button>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <Headphones className="h-4 w-4 text-emerald-600" />
                    <select
                      aria-label={isEn ? "Playback speed" : "Tốc độ phát"}
                      value={audioRate}
                      onChange={(e) => setAudioRate(Number(e.target.value))}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value={0.85}>0.85x</option>
                      <option value={1.0}>{isEn ? "1.0x (Normal)" : "1.0x (Chuẩn)"}</option>
                      <option value={1.15}>1.15x</option>
                      <option value={1.25}>1.25x</option>
                    </select>
                  </div>
                </div>

                {/* Seekable Timeline */}
                <div className="flex items-center gap-3">
                  <span className="w-10 font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {formatDuration(Math.floor(mp3Time))}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, mp3Duration)}
                    step={0.5}
                    value={mp3Time}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      if (audioRef.current) audioRef.current.currentTime = next;
                      setMp3Time(next);
                    }}
                    className="h-2 flex-1 accent-emerald-600 cursor-pointer"
                  />
                  <span className="w-10 text-right font-mono text-[11px] text-slate-500">
                    {formatDuration(Math.floor(mp3Duration))}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-800 dark:text-emerald-300">
                    <Volume2 className="h-3.5 w-3.5" />
                    {isEn
                      ? "Real multi-speaker MP3 recording (UK / AU / US voices)"
                      : "Băng nghe MP3 thật (đa giọng Anh / Úc / Mỹ)"}
                  </span>
                  {currentSection.audioScript && (
                    <button
                      type="button"
                      onClick={() => setShowScript((v) => !v)}
                      className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                    >
                      {showScript
                        ? isEn
                          ? "Hide Transcript"
                          : "Ẩn bản ghi (Transcript)"
                        : isEn
                        ? "Show Transcript"
                        : "Xem bản ghi (Transcript)"}
                    </button>
                  )}
                </div>

                {currentSection.audioScript && (showScript || graded) && (
                  <div className="mt-2 rounded-xl bg-white p-3.5 dark:bg-slate-950">
                    <AnnotatablePassage
                      source={`${isEn ? test.title_en : test.title_vi} · ${currentSection.title} · Transcript`}
                      sectionId={`${currentSection.id}::transcript`}
                      paragraphs={audioPassageParagraphs}
                      annotations={annotations}
                      textSizeClass="text-xs leading-6"
                      isEn={isEn}
                      flashedAnnotationId={flashedAnnotationId}
                      highlightedEvidenceParagraphIndex={
                        evidenceHighlight?.sectionId === `${currentSection.id}::transcript`
                          ? evidenceHighlight.paragraphIndex
                          : null
                      }
                      evidenceBadgeText={
                        evidenceHighlight?.sectionId === `${currentSection.id}::transcript`
                          ? evidenceHighlight.label
                          : null
                      }
                      evidenceSpans={sectionEvidenceSpans}
                      activeEvidenceQuestion={activeEvidenceQuestion}
                      showEvidenceHighlights={showEvidenceHighlights}
                      onToggleEvidenceHighlights={setShowEvidenceHighlights}
                      onClickEvidenceBadge={handleClickEvidenceBadge}
                      onAddAnnotations={handleAddAnnotations}
                      onUpdateAnnotation={handleUpdateAnnotation}
                      onDeleteAnnotation={handleDeleteAnnotation}
                      allowTranslate={allowSelectionTranslate}
                      showHint={false}
                    />
                  </div>
                )}
              </div>
            ) : currentSection.audioScript ? (
              /* Fallback Web Speech player only for custom tests without MP3 */
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {!isPlayingTts ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => playTtsFrom(activeAudioParagraph)}
                      >
                        <Play className="h-4 w-4" />
                        {isEn ? "Play Audio" : "Phát băng nghe"}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={stopAllAudio}
                      >
                        <Pause className="h-4 w-4" />
                        {isEn ? "Pause" : "Tạm dừng"}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => playTtsFrom(0)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {isEn ? "Restart" : "Nghe lại từ đầu"}
                    </Button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowScript((v) => !v)}
                    className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                  >
                    {showScript
                      ? isEn
                        ? "Hide Transcript"
                        : "Ẩn bản ghi"
                      : isEn
                      ? "Show Transcript"
                      : "Xem bản ghi"}
                  </button>
                </div>
                {(showScript || graded) && (
                  <div className="mt-2 rounded-xl bg-white p-3.5 dark:bg-slate-950">
                    <AnnotatablePassage
                      source={`${isEn ? test.title_en : test.title_vi} · ${currentSection.title} · Transcript`}
                      sectionId={`${currentSection.id}::transcript`}
                      paragraphs={audioPassageParagraphs}
                      annotations={annotations}
                      textSizeClass="text-xs leading-6"
                      isEn={isEn}
                      flashedAnnotationId={flashedAnnotationId}
                      highlightedEvidenceParagraphIndex={
                        evidenceHighlight?.sectionId === `${currentSection.id}::transcript`
                          ? evidenceHighlight.paragraphIndex
                          : null
                      }
                      evidenceBadgeText={
                        evidenceHighlight?.sectionId === `${currentSection.id}::transcript`
                          ? evidenceHighlight.label
                          : null
                      }
                      evidenceSpans={sectionEvidenceSpans}
                      activeEvidenceQuestion={activeEvidenceQuestion}
                      showEvidenceHighlights={showEvidenceHighlights}
                      onToggleEvidenceHighlights={setShowEvidenceHighlights}
                      onClickEvidenceBadge={handleClickEvidenceBadge}
                      onAddAnnotations={handleAddAnnotations}
                      onUpdateAnnotation={handleUpdateAnnotation}
                      onDeleteAnnotation={handleDeleteAnnotation}
                      allowTranslate={allowSelectionTranslate}
                      showHint={false}
                    />
                  </div>
                )}
              </div>
            ) : null}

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
                  showEvidenceHighlights={showEvidenceHighlights}
                  onToggleEvidenceHighlights={setShowEvidenceHighlights}
                  onClickEvidenceBadge={handleClickEvidenceBadge}
                  onAddAnnotations={handleAddAnnotations}
                  onUpdateAnnotation={handleUpdateAnnotation}
                  onDeleteAnnotation={handleDeleteAnnotation}
                  allowTranslate={allowSelectionTranslate}
                />
              </PenDrawingSurface>
            )}
          </Card>}

          {/* DESKTOP DRAGGABLE SPLIT SEPARATOR (↔) */}
          {!isListening && <div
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
            className={`group relative hidden w-4 shrink-0 cursor-col-resize select-none items-center justify-center focus:outline-none lg:flex ${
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
              className={`absolute flex h-8 w-5 items-center justify-center rounded-full border shadow-xs transition ${
                isDraggingSplit
                  ? "border-emerald-500 bg-emerald-600 text-white"
                  : "border-slate-200 bg-white text-slate-500 group-hover:border-emerald-400 group-hover:text-emerald-600 group-focus-visible:ring-2 group-focus-visible:ring-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              <MoveHorizontal className="h-3.5 w-3.5" />
            </span>
          </div>}

          {/* INTERACTIVE QUESTION GROUPS */}
          <div
            aria-hidden={Boolean(activeExplanationQuestionId)}
            className={`${isListening ? `${isListeningReview ? (mobilePane === "questions" ? "block" : "hidden lg:block") : "block"} w-full min-w-0 space-y-5 [&_[id^=question-card-]]:scroll-mt-52` : `${
              mobilePane === "questions" ? "block" : "hidden lg:block"
            } lg:flex-1 lg:min-w-0 lg:h-full lg:overflow-y-auto space-y-5 lg:pr-1 ${
              focusMode ? "flex-1 min-h-0 overflow-y-auto exam-focus-pane" : ""
            }`} ${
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
              testId={test.id || test.slug}
              passageIndex={
                practiceMode === "group" && activeGroupEntry
                  ? `${effectiveSectionIdx}-group-${activeGroupEntry.group.id}`
                  : `${effectiveSectionIdx}-questions`
              }
              isEn={isEn}
              persist={!isPreview}
            >
              <div className="space-y-5">
            {isListeningReview && <h2 className="text-base font-bold">{isEn ? "Answer review" : "Chữa bài"}</h2>}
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
                isEn={isEn}
                onAnswerChange={(qId, value) =>
                  draftReady && !submitting && setAnswers((prev) => ({ ...prev, [qId]: value }))
                }
                onAnswersPatch={(patch) =>
                  draftReady && !submitting && setAnswers((prev) => ({ ...prev, ...patch }))
                }
                onToggleFlag={(qId) =>
                  draftReady && setFlagged((prev) => ({ ...prev, [qId]: !prev[qId] }))
                }
                onLocateEvidence={handleLocateEvidence}
                onOpenExplanation={(detail) => setActiveExplanationQuestionId(detail.questionId)}
                onJumpToTranscript={isListeningReview && reviewAudio?.transcript?.length ? detail => {
                  const targetEvidence = findListeningAnswerEvidence(reviewAudio.transcript ?? [], detail);
                  if (!targetEvidence) return;
                  setTranscriptJump({ sectionId: currentSection.id, cueId: targetEvidence.transcriptId });
                  setListeningEvidence({ ...targetEvidence });
                } : undefined}
                onListenEvidence={isListening ? (detail, evidence) => {
                  const index = test.sections.findIndex(section => section.id === detail.sectionId);
                  if (index >= 0 && index !== effectiveSectionIdx) switchSection(index);
                  if (detail.sectionId) setTranscriptJump({ sectionId: detail.sectionId, cueId: evidence.transcriptId });
                  setMobilePane("passage");
                  setListeningEvidence({ ...evidence });
                } : undefined}
                canLocateEvidence={Boolean(
                  currentSection.passage || currentSection.audioScript
                )}
                activeEvidenceQuestion={activeEvidenceQuestion}
                matchedEvidenceQuestionIds={matchedEvidenceQuestionIds}
              />
              </AnnotationSurface>
            ))}
              </div>
            </PenDrawingSurface>
          </div>
        </div>
      )}

      <dialog ref={submitDialogRef} aria-labelledby="confirm-test-submit-title"
        className="fixed inset-0 m-auto w-[min(90vw,28rem)] space-y-4 rounded-2xl bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/60 dark:bg-slate-900 dark:text-white">
        <h2 id="confirm-test-submit-title" className="font-bold">{isEn ? "Submit your answers?" : "Xác nhận nộp bài"}</h2>
        <p className="text-sm">
          {isEn
            ? `Answered: ${scopedAnsweredCount}/${scopedQuestions.length}.`
            : `Đã làm ${scopedAnsweredCount}/${scopedQuestions.length} câu.`}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => submitDialogRef.current?.close()}>
            {isEn ? "Keep working" : "Làm tiếp"}
          </Button>
          <Button type="button" disabled={submitting || !draftReady} onClick={handleSubmit}>
            {isEn ? "Submit" : "Nộp bài"}
          </Button>
        </div>
      </dialog>

      {/* Bottom Question Navigator (Scoped to Full / Part / Group) */}
      <Card className={`shrink-0 ${focusMode ? "p-2.5 sm:p-3" : "p-4"}`}>
        {(() => {
          const wrongItems = graded
            ? navigatorItems.filter(({ q }) => {
                const d = graded.details.find((item) => item.questionId === q.id);
                return Boolean(d && !d.isCorrect && d.userAnswer.trim());
              })
            : [];
          const blankItems = graded
            ? navigatorItems.filter(({ q }) => {
                const d = graded.details.find((item) => item.questionId === q.id);
                return Boolean(d && !d.userAnswer.trim());
              })
            : [];
          const flaggedItems = navigatorItems.filter(({ q }) => Boolean(flagged[q.id]));
          const filteredNavItems = graded
            ? reviewFilter === "wrong"
              ? wrongItems
              : reviewFilter === "blank"
              ? blankItems
              : reviewFilter === "flagged"
              ? flaggedItems
              : navigatorItems
            : navigatorItems;

          return (
            <>
              <div className={`flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 ${focusMode ? "mb-1.5 sm:mb-2.5" : "mb-2.5"}`}>
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                  <FileText className="h-4 w-4 text-emerald-600" />
                  {graded
                    ? isEn
                      ? `Answer Navigator (${graded.rawScore}/${scopedQuestions.length} correct)`
                      : `Chuyển nhanh chữa bài (Đúng ${subsetSummary ? subsetSummary.rawScore : graded.rawScore}/${scopedQuestions.length})`
                    : `${isEn ? "Question Navigator" : "Bảng chuyển nhanh câu hỏi"} (${scopedAnsweredCount}/${scopedQuestions.length})`}
                </span>
                {graded ? (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          { id: "all" as const, label: isEn ? `All (${navigatorItems.length})` : `Tất cả (${navigatorItems.length})` },
                          { id: "wrong" as const, label: isEn ? `Wrong (${wrongItems.length})` : `Sai (${wrongItems.length})` },
                          { id: "blank" as const, label: isEn ? `Blank (${blankItems.length})` : `Bỏ trống (${blankItems.length})` },
                          ...(flaggedItems.length > 0
                            ? [{ id: "flagged" as const, label: isEn ? `Flagged (${flaggedItems.length})` : `Đánh dấu (${flaggedItems.length})` }]
                            : []),
                        ]
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setReviewFilter(tab.id)}
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                            reviewFilter === tab.id
                              ? tab.id === "wrong"
                                ? "bg-red-600 text-white"
                                : "bg-emerald-600 text-white"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                    <span className="hidden sm:inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />{" "}
                      {isEn ? "Correct" : "Đúng"}
                    </span>
                    <span className="hidden sm:inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-red-500" />{" "}
                      {isEn ? "Wrong" : "Sai"}
                    </span>
                    <span className="hidden sm:inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full border-2 border-red-400 bg-slate-100 dark:bg-slate-800" />{" "}
                      {isEn ? "Blank" : "Bỏ trống"}
                    </span>
                  </div>
                ) : (
                  <div className={`${focusMode ? "hidden sm:flex" : "flex"} flex-wrap items-center gap-3 text-[11px]`}>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />{" "}
                      {isEn ? "Answered" : "Đã làm"}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />{" "}
                      {isEn ? "Flagged" : "Đánh dấu"}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full border border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900" />{" "}
                      {isEn ? "Unanswered" : "Chưa làm"}
                    </span>
                  </div>
                )}
              </div>

              {filteredNavItems.length === 0 ? (
                <p className="py-1.5 text-xs text-slate-500">
                  {isEn ? "No questions in this filter." : "Không có câu nào trong bộ lọc này."}
                </p>
              ) : (
                <div className={focusMode ? "flex gap-1.5 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:pb-1 sm:flex-wrap" : "flex flex-wrap gap-1.5"}>
                  {filteredNavItems.map(({ q, secIdx }) => {
                    const answered = Object.hasOwn(scopedAnswers, q.id);
                    const isFlagged = Boolean(flagged[q.id]);
                    const detail = graded?.details.find((d) => d.questionId === q.id);

                    let cls =
                      "border-slate-200 bg-white text-slate-700 hover:border-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300";
                    if (detail) {
                      if (detail.isCorrect) {
                        cls = "border-emerald-600 bg-emerald-600 text-white";
                      } else if (!detail.userAnswer.trim()) {
                        cls = "border-red-400 bg-slate-100 text-red-700 dark:border-red-500/80 dark:bg-slate-900 dark:text-red-300";
                      } else {
                        cls = "border-red-500 bg-red-500 text-white";
                      }
                    } else if (isFlagged && answered) {
                      cls =
                        "border-amber-500 bg-emerald-600 text-white ring-2 ring-amber-400/70";
                    } else if (isFlagged) {
                      cls =
                        "border-amber-400 bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200";
                    } else if (answered) {
                      cls = "border-emerald-600 bg-emerald-600 text-white";
                    }

                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => jumpToQuestion(q.id, secIdx)}
                        className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs font-bold transition cursor-pointer ${cls} ${
                          secIdx === effectiveSectionIdx
                            ? "ring-1 ring-emerald-500/40"
                            : "opacity-85"
                        }`}
                      >
                        {q.number}
                        {isFlagged && (
                          <span
                            aria-hidden="true"
                            title={isEn ? "Flagged during exam" : "Đã đánh dấu khi làm"}
                            className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-amber-400 ring-1 ring-white dark:ring-slate-900"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          );
        })()}
      </Card>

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
            ? graded.details.find((d) => d.questionId === activeExplanationQuestionId) ?? null
            : null
        }
        allDetails={graded?.details ?? []}
        isEn={isEn}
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
