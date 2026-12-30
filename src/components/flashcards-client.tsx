"use client";

import { catalog as vocabCatalog, totalEntries } from "@/app/vocabulary/catalog";

function createReviewEventId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `rev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

import React, { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  BatteryCharging,
  BatteryLow,
  BatteryMedium,
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Flame,
  FolderPlus,
  Headphones,
  HelpCircle,
  Layers,
  Lightbulb,
  Loader2,
  Pause,
  Pencil,
  Play,
  RotateCw,
  Search,
  Shield,
  Shuffle,
  Sparkles,
  Star,
  Timer,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import type { FlashcardItem, FlashcardSet, UserVocabStats } from "@/lib/types";
import { buildAnkiCsv } from "@/lib/flashcard-csv";
import { buildClozeQuestion, checkFlashcardClozeAnswer } from "@/lib/flashcard-quiz";
import { reportMascotAnswer } from "@/lib/mascot-activity";
import {
  buildMcqChoices,
  classifyCardEnergy,
  computeCardEnergy,
  evaluateShortSentence,
  isCardLeech,
  mapBehaviorToFsrsRating,
  normalizeCardMasteryLevel,
  previewFsrsIntervalLabels,
  scheduleVocabLoopCard,
  type CardEnergyStatus,
  type VocabExerciseLevel,
  type VocabFsrsRating,
} from "@/lib/vocab-fsrs";
import { playCardPronunciation, playVocabSound } from "@/lib/vocabloop-sound";
import {
  DEFAULT_VOCAB_AUDIO_SETTINGS,
  loadVocabAudioSettings,
  playVocabAudio,
  saveVocabAudioSettings,
  stopVocabAudio,
  subscribeVocabAudioSettings,
  type VocabAudioSettings,
} from "@/lib/vocab-audio";
import { useAuthOwnerId } from "./auth-hint-context";
import { openAddFlashcardModal } from "./flashcard-quick-add";
import { Card } from "./ui/card";
import { Button, buttonVariants } from "./ui/button";
import { Badge } from "./ui/badge";
import { useDialogA11y } from "./ui/accessible-dialog";

const SOUND_STORAGE_KEY = "onielts_vocabloop_sound_v1";
const starredStorageKey = (ownerId: string) =>
  `onielts:vocabloop:starred:v2:${ownerId || "guest"}`;
const SPEED_RECALL_LIMIT_MS = 8000;
const SPEED_BONUS_MS = 4500;
const SESSION_TARGET_SIZE = 12;

type MainTab = "charge" | "flip" | "vault";
type EnergyFilter = "all" | CardEnergyStatus | "leech";
type FlipQuickFilter = "all" | "weak" | "starred";

interface FlipUndoSnapshot {
  card: FlashcardItem;
  stats: UserVocabStats;
  sessionIdx: number;
  sessionQueue: QueueEntry[];
  sessionXp: number;
  combo: number;
  maxCombo: number;
  sessionCorrect: number;
  sessionAnswered: number;
  cardId: string;
}

const CAM21_TOPIC_DECKS = [
  { id: "t0", titleVi: "Nghệ thuật & sưu tầm", titleEn: "Art & Collecting", count: 15 },
  { id: "t1", titleVi: "Âm thanh & sức khỏe", titleEn: "Sound & Health", count: 15 },
  { id: "t2", titleVi: "Kinh tế & sản xuất", titleEn: "Economy & Production", count: 15 },
  { id: "t3", titleVi: "Tiền bạc & xã hội", titleEn: "Wealth & Society", count: 10 },
  { id: "t4", titleVi: "Nghiên cứu khoa học", titleEn: "Scientific Research", count: 12 },
  { id: "t5", titleVi: "Lập luận & đánh giá", titleEn: "Arguments & Claims", count: 12 },
  ...vocabCatalog.filter((l) => l.testNumber > 1).map((l) => ({
    id: "t-" + l.id,
    titleVi: l.short,
    titleEn: l.topicEn ?? l.short,
    count: 15,
  })),
] as const;

const CAM21_PASSAGE_DECKS = vocabCatalog.map((l) => ({
  id: l.id,
  title: `Test ${l.testNumber} · P${l.p} · ${l.label}`,
  count: 50,
}));

interface AnswerFeedback {
  isCorrect: boolean;
  rating: VocabFsrsRating;
  exerciseLevel: VocabExerciseLevel;
  nextMasteryLevel?: VocabExerciseLevel;
  xpAwarded: number;
  speedBonus: boolean;
  responseMs: number;
  selectedOptionId?: string;
  timedOut?: boolean;
  message: string;
}

interface SentenceAiFeedback {
  isNatural: boolean;
  feedbackVi: string;
  upgradeSentence: string;
}

interface QueueEntry {
  cardId: string;
  isRescueRetry?: boolean;
}

function defaultStatsFallback(): UserVocabStats {
  return {
    user_id: "guest",
    current_streak: 0,
    longest_streak: 0,
    streak_shields: 2,
    total_xp: 0,
    daily_goal: 12,
    last_study_date: null,
    updated_at: new Date().toISOString(),
  };
}

function formatCompactSourceRef(raw: string): string {
  const cleaned = raw
    .replace(/\s*\|\s*Ôn IELTS.*$/i, "")
    .replace(/^\d+\s+đề luyện thi\s+/i, "")
    .replace(/\s+có đáp án.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= 34) return cleaned;
  const cut = cleaned.slice(0, 34);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 18 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

function energyBarTone(status: CardEnergyStatus): string {
  if (status === "critical") return "bg-rose-500";
  if (status === "fading") return "bg-amber-500";
  return "bg-emerald-500";
}

function energyBadgeTone(status: CardEnergyStatus): string {
  if (status === "critical") {
    return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900";
  }
  if (status === "fading") {
    return "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900";
  }
  return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900";
}

function resolveOnieReaction(params: {
  sessionDone: boolean;
  feedback: AnswerFeedback | null;
  combo: number;
  isEn: boolean;
}): { img: string; caption: string } {
  const { sessionDone, feedback, combo, isEn } = params;
  if (sessionDone) {
    return {
      img: "/images/mascot/celebrate.webp?v=4",
      caption: isEn
        ? "Battery 100% charged! Onie is super proud of you."
        : "Trạm sạc đầy pin 100%! Onie tự hào về bạn lắm luôn.",
    };
  }
  if (feedback && !feedback.isCorrect) {
    return {
      img: "/images/mascot/milk-tea.webp?v=4",
      caption: isEn
        ? "No worries! Peek at the Keyword cue — we'll rescue this word at the end."
        : "Không sao đâu! Xem mẹo Keyword rồi lát cuối phiên mình giải cứu lại từ này nhé.",
    };
  }
  if (combo >= 5) {
    return {
      img: "/images/mascot/celebrate.webp?v=4",
      caption: isEn
        ? `Unstoppable x${combo} combo! Your IELTS vocab is glowing.`
        : `Combo x${combo} cháy quá! Từ vựng đang vào não siêu mượt luôn.`,
    };
  }
  if (combo >= 3) {
    return {
      img: "/images/mascot/football.webp?v=4",
      caption: isEn
        ? `x${combo} combo streak! Keep the momentum going.`
        : `Đang vào chuỗi Combo x${combo}! Giữ nhịp này cực đỉnh nhé.`,
    };
  }
  if (feedback?.isCorrect) {
    return {
      img: "/images/mascot/blush.webp?v=4",
      caption: feedback.speedBonus
        ? isEn
          ? "Lightning recall! +10 bonus XP unlocked."
          : "Phản xạ siêu tốc! Cộng nóng +10 XP tốc độ."
        : isEn
        ? "Spot on! Memory energy recharged."
        : "Chuẩn chỉnh! Năng lượng từ vừa được sạc đầy.",
    };
  }
  return {
    img: "/images/mascot/reading.webp?v=4",
    caption: isEn
      ? "Ready for a 3-minute VocabLoop charge?"
      : "Cùng Onie sạc nhanh 10–15 từ trong 3 phút nhé!",
  };
}

function computeElapsedMs(startedAtMs: number): number {
  return Math.max(150, Date.now() - startedAtMs);
}

function isCardDueForReview(card: FlashcardItem, isPublic: boolean, nowMs: number): boolean {
  if (isPublic || nowMs <= 0) return true;
  if (!card.next_review_at || card.repetitions <= 0) return true;
  const dueAt = Date.parse(card.next_review_at);
  return Number.isNaN(dueAt) || dueAt <= nowMs;
}

export function FlashcardsClient({
  initialSets,
  initialCards,
  initialStats,
  serverNowMs = 0,
  initialTab = "vault",
  initialSetId,
}: {
  initialSets: FlashcardSet[];
  initialCards: FlashcardItem[];
  initialStats?: UserVocabStats;
  serverNowMs?: number;
  initialTab?: MainTab;
  initialSetId?: string;
}) {
  const locale = useLocale();
  const isEn = locale === "en";
  const ownerId = useAuthOwnerId();
  const ownerStarredKey = starredStorageKey(ownerId);

  const [sets, setSets] = useState<FlashcardSet[]>(initialSets);
  const [cards, setCards] = useState<FlashcardItem[]>(initialCards);
  const [stats, setStats] = useState<UserVocabStats>(initialStats ?? defaultStatsFallback());
  const [nowMs, setNowMs] = useState<number>(serverNowMs);

  const resolvedInitialSetId =
    initialSetId && initialSets.some((s) => s.id === initialSetId)
      ? initialSetId
      : "all";
  const [activeTab, setActiveTab] = useState<MainTab>(initialTab);
  const [selectedSetId, setSelectedSetId] = useState<string>(resolvedInitialSetId);
  const [energyFilter, setEnergyFilter] = useState<EnergyFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [cardFlipped, setCardFlipped] = useState(false);
  const [reverseSides, setReverseSides] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [flipFilter, setFlipFilter] = useState<FlipQuickFilter>("all");
  const [starredIds, setStarredIds] = useState<string[]>([]);
  const [flipUndo, setFlipUndo] = useState<FlipUndoSnapshot | null>(null);
  const [undoToast, setUndoToast] = useState("");
  const pendingFlipSyncRef = useRef<{ timer: number; flush: () => void } | null>(null);
  const flipTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [importingDeckId, setImportingDeckId] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<{
    message: string;
    setId: string;
  } | null>(null);

  // Sound & pronunciation settings persisted in localStorage
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [audioSettings, setAudioSettings] = useState<VocabAudioSettings>(
    DEFAULT_VOCAB_AUDIO_SETTINGS
  );
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      try {
        const saved = window.localStorage.getItem(SOUND_STORAGE_KEY);
        if (saved === "0") {
          setSoundEnabled(false);
        }
        const rawStars = window.localStorage.getItem(ownerStarredKey);
        if (rawStars) {
          const parsed = JSON.parse(rawStars);
          if (Array.isArray(parsed)) {
            setStarredIds(parsed.filter((item): item is string => typeof item === "string"));
          }
        } else {
          setStarredIds([]);
        }
      } catch {
        // ignore storage errors
      }
      setAudioSettings(loadVocabAudioSettings());
    });
    const unsubscribeAudio = subscribeVocabAudioSettings(setAudioSettings);
    return () => {
      window.cancelAnimationFrame(id);
      unsubscribeAudio();
    };
  }, [ownerStarredKey]);

  const flushPendingFlipSync = useCallback(() => {
    const pending = pendingFlipSyncRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingFlipSyncRef.current = null;
    pending.flush();
  }, []);

  useEffect(() => {
    const onPageHide = () => flushPendingFlipSync();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      flushPendingFlipSync();
    };
  }, [flushPendingFlipSync]);

  const toggleStarCard = useCallback((cardId: string) => {
    setStarredIds((prev) => {
      const next = prev.includes(cardId)
        ? prev.filter((id) => id !== cardId)
        : [cardId, ...prev];
      try {
        window.localStorage.setItem(ownerStarredKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, [ownerStarredKey]);

  const updateAudioSettings = useCallback((patch: Partial<VocabAudioSettings>) => {
    setAudioSettings((prev) => {
      const next = { ...prev, ...patch };
      saveVocabAudioSettings(next);
      return next;
    });
  }, []);

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SOUND_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Micro-session state (Tab 1 & 3D Flip) — initialized deterministically from initialCards + serverNowMs
  const [sessionQueue, setSessionQueue] = useState<QueueEntry[]>(() => {
    const scoped =
      resolvedInitialSetId !== "all"
        ? initialCards.filter((c) => c.set_id === resolvedInitialSetId)
        : initialCards;
    const sourceCards = scoped.length > 0 ? scoped : initialCards;
    if (sourceCards.length === 0) return [];
    const sorted = [...sourceCards].sort((a, b) => {
      const aLeech = isCardLeech(a);
      const bLeech = isCardLeech(b);
      if (aLeech !== bLeech) return aLeech ? -1 : 1;
      return computeCardEnergy(a, serverNowMs) - computeCardEnergy(b, serverNowMs);
    });
    return sorted.slice(0, SESSION_TARGET_SIZE).map((c) => ({ cardId: c.id }));
  });
  const [sessionIdx, setSessionIdx] = useState(0);
  const [sessionDone, setSessionDone] = useState(false);
  const [sessionSalt, setSessionSalt] = useState("s1");
  const [sessionXp, setSessionXp] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [sessionCorrect, setSessionCorrect] = useState(0);
  const [sessionAnswered, setSessionAnswered] = useState(0);
  const [shieldNotice, setShieldNotice] = useState(false);

  // Per-card exercise state
  const [levelOverride, setLevelOverride] = useState<VocabExerciseLevel | null>(null);
  const [clozeInput, setClozeInput] = useState("");
  const [clozeHintShown, setClozeHintShown] = useState(false);
  const [speedInput, setSpeedInput] = useState("");
  const [speedElapsedMs, setSpeedElapsedMs] = useState(0);
  const [sentenceInput, setSentenceInput] = useState("");
  const [sentenceAiFeedback, setSentenceAiFeedback] = useState<SentenceAiFeedback | null>(null);
  const [loadingSentenceAi, setLoadingSentenceAi] = useState(false);
  const [feedback, setFeedback] = useState<AnswerFeedback | null>(null);
  const cardShownAtRef = useRef<number>(serverNowMs);
  const cardSyncSeqRef = useRef<Record<string, number>>({});
  const statsSyncSeqRef = useRef<number>(0);

  // Keyword Method Rescue drawer state
  const [keywordOpen, setKeywordOpen] = useState(false);
  const [loadingKeyword, setLoadingKeyword] = useState(false);
  const [mnemonicDraft, setMnemonicDraft] = useState<string>(() => {
    const firstId = initialCards[0]?.id;
    const first = initialCards.find((c) => c.id === firstId);
    return first?.user_mnemonic ?? "";
  });
  const [savingMnemonic, setSavingMnemonic] = useState(false);
  const [mnemonicSavedMsg, setMnemonicSavedMsg] = useState("");

  // CRUD modals & error state
  const [actionError, setActionError] = useState("");
  const [modalError, setModalError] = useState<{ message: string; requiresAuth?: boolean } | null>(null);
  const [editingCard, setEditingCard] = useState<FlashcardItem | null>(null);
  const [editTerm, setEditTerm] = useState("");
  const [editPhonetic, setEditPhonetic] = useState("");
  const [editPos, setEditPos] = useState("");
  const [editDefVi, setEditDefVi] = useState("");
  const [editExample, setEditExample] = useState("");
  const [editSetId, setEditSetId] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [setModalMode, setSetModalMode] = useState<"create" | "rename" | null>(null);
  const [setTitleDraft, setSetTitleDraft] = useState("");
  const [savingSet, setSavingSet] = useState(false);
  const [confirmDeleteSet, setConfirmDeleteSet] = useState<FlashcardSet | null>(null);
  const [deletingSet, setDeletingSet] = useState(false);

  const editCardDialogRef = useRef<HTMLDivElement | null>(null);
  const deckModalDialogRef = useRef<HTMLDivElement | null>(null);
  const deckTitleInputRef = useRef<HTMLInputElement | null>(null);
  const deleteDeckDialogRef = useRef<HTMLDivElement | null>(null);
  const deleteDeckCancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useDialogA11y({
    open: Boolean(editingCard),
    containerRef: editCardDialogRef,
    onClose: () => {
      if (!savingEdit) {
        setEditingCard(null);
        setModalError(null);
      }
    },
  });
  useDialogA11y({
    open: Boolean(setModalMode),
    containerRef: deckModalDialogRef,
    initialFocusRef: deckTitleInputRef,
    onClose: () => {
      if (!savingSet) {
        setSetModalMode(null);
        setModalError(null);
      }
    },
  });
  useDialogA11y({
    open: Boolean(confirmDeleteSet),
    containerRef: deleteDeckDialogRef,
    initialFocusRef: deleteDeckCancelBtnRef,
    onClose: () => {
      if (!deletingSet) {
        setConfirmDeleteSet(null);
        setModalError(null);
      }
    },
  });

  const userOwnedSets = useMemo(
    () => sets.filter((s) => s.user_id !== "public"),
    [sets]
  );

  const activeSet = useMemo(
    () => (selectedSetId === "all" ? null : sets.find((s) => s.id === selectedSetId) ?? null),
    [sets, selectedSetId]
  );
  const activeSetIsEditable = Boolean(activeSet && activeSet.user_id !== "public");

  const publicSetIds = useMemo(
    () => new Set(sets.filter((s) => s.user_id === "public").map((s) => s.id)),
    [sets]
  );

  const isPublicCard = useCallback(
    (card: FlashcardItem) => card.user_id === "public" || publicSetIds.has(card.set_id),
    [publicSetIds]
  );

  const cardsById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const cardsWithEnergy = useMemo(() => {
    return cards.map((card) => {
      const energy = computeCardEnergy(card, nowMs);
      const status = classifyCardEnergy(energy);
      const leech = isCardLeech(card);
      return { card, energy, status, leech };
    });
  }, [cards, nowMs]);

  const deckScopedCards = useMemo(() => {
    if (selectedSetId === "all") return cardsWithEnergy;
    return cardsWithEnergy.filter((item) => item.card.set_id === selectedSetId);
  }, [cardsWithEnergy, selectedSetId]);

  const dueDeckCards = useMemo(
    () =>
      deckScopedCards.filter((item) =>
        isCardDueForReview(item.card, isPublicCard(item.card), nowMs)
      ),
    [deckScopedCards, isPublicCard, nowMs]
  );

  const energyStats = useMemo(() => {
    let critical = 0;
    let fading = 0;
    let fresh = 0;
    let leech = 0;
    for (const item of deckScopedCards) {
      if (item.status === "critical") critical += 1;
      else if (item.status === "fading") fading += 1;
      else fresh += 1;
      if (item.leech) leech += 1;
    }
    return { critical, fading, fresh, leech, total: deckScopedCards.length };
  }, [deckScopedCards]);

  const filteredVaultCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return deckScopedCards
      .filter((item) => {
        if (energyFilter === "leech") return item.leech;
        if (energyFilter !== "all" && item.status !== energyFilter) return false;
        if (!q) return true;
        return (
          item.card.term.toLowerCase().includes(q) ||
          item.card.definition_vi.toLowerCase().includes(q) ||
          (item.card.source_ref ?? "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.energy - b.energy);
  }, [deckScopedCards, energyFilter, searchQuery]);

  const buildMicroSessionQueue = useCallback(
    (sourceList: typeof deckScopedCards, rescueOnly = false, limit = SESSION_TARGET_SIZE): QueueEntry[] => {
      const pool = rescueOnly
        ? sourceList.filter((item) => item.energy < 75 || item.leech)
        : sourceList;
      const effectivePool = pool.length > 0 ? pool : sourceList;
      const sorted = [...effectivePool].sort((a, b) => {
        if (a.leech !== b.leech) return a.leech ? -1 : 1;
        return a.energy - b.energy;
      });
      return sorted.slice(0, Math.min(15, Math.max(1, limit))).map((item) => ({
        cardId: item.card.id,
      }));
    },
    []
  );

  const resetCardInteractionState = useCallback((card: FlashcardItem | undefined) => {
    setLevelOverride(null);
    setCardFlipped(false);
    setClozeInput("");
    setClozeHintShown(false);
    setSpeedInput("");
    setSpeedElapsedMs(0);
    setSentenceInput("");
    setSentenceAiFeedback(null);
    setFeedback(null);
    setKeywordOpen(false);
    setMnemonicSavedMsg("");
    setMnemonicDraft(card?.user_mnemonic ?? "");
    cardShownAtRef.current = Date.now();
  }, []);

  const startSession = useCallback(
    (entries: QueueEntry[], targetTab: "charge" | "flip" = "charge") => {
      if (entries.length === 0) return;
      const now = Date.now();
      setNowMs(now);
      setSessionQueue(entries);
      setSessionIdx(0);
      setSessionDone(false);
      setSessionSalt(`s-${now}`);
      setSessionXp(0);
      setCombo(0);
      setMaxCombo(0);
      setSessionCorrect(0);
      setSessionAnswered(0);
      setShieldNotice(false);
      setActionError("");
      setActiveTab(targetTab);
      resetCardInteractionState(cardsById.get(entries[0].cardId));
    },
    [cardsById, resetCardInteractionState]
  );

  const handleImportCuratedDeck = async (deckId: string) => {
    if (importingDeckId) return;
    setImportingDeckId(deckId);
    setActionError("");
    setImportNotice(null);
    try {
      const res = await fetch("/api/flashcards/import-vocabulary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deckId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(
          data.error ||
            (isEn
              ? "Please sign in to import Cambridge 21 vocabulary into VocabLoop."
              : "Vui lòng đăng nhập để nạp bộ từ Cambridge 21 vào VocabLoop.")
        );
        return;
      }
      const importedSet = data.set as FlashcardSet | undefined;
      const importedCards = (data.cards ?? []) as FlashcardItem[];
      if (importedSet) {
        setSets((prev) =>
          prev.some((s) => s.id === importedSet.id) ? prev : [importedSet, ...prev]
        );
        setSelectedSetId(importedSet.id);
      }
      if (importedCards.length > 0) {
        setCards((prev) => {
          const existingIds = new Set(prev.map((c) => c.id));
          const merged = importedCards.filter((c) => !existingIds.has(c.id));
          return [...merged, ...prev];
        });
      }
      const msg =
        data.importedCount > 0
          ? isEn
            ? `Imported ${data.importedCount} words into "${importedSet?.title ?? "VocabLoop"}"!`
            : `Đã nạp ${data.importedCount} từ vào bộ “${importedSet?.title ?? "VocabLoop"}”` +
              (data.skippedCount > 0 ? ` (${data.skippedCount} từ đã có sẵn).` : "!")
          : isEn
          ? `All words from this set are already in "${importedSet?.title ?? "VocabLoop"}".`
          : `Bộ “${importedSet?.title ?? "VocabLoop"}” đã có đủ các từ này rồi.`;
      if (importedSet) {
        setImportNotice({ message: msg, setId: importedSet.id });
      }
    } catch {
      setActionError(
        isEn ? "Network error while importing vocabulary." : "Lỗi kết nối khi nạp bộ từ vựng."
      );
    } finally {
      setImportingDeckId(null);
    }
  };

  // Sync initial client clock on mount so responseMs starts from actual view time
  useEffect(() => {
    cardShownAtRef.current = Date.now();
  }, []);

  const refreshCards = useCallback(async () => {
    try {
      const res = await fetch("/api/flashcards");
      if (res.ok) {
        const d = await res.json().catch(() => ({}));
        setSets(d.sets ?? []);
        setCards(d.cards ?? []);
        if (d.stats) setStats(d.stats);
        setNowMs(Date.now());
        setActionError("");
      }
    } catch {
      setActionError(
        isEn
          ? "Could not refresh flashcards. Please try again."
          : "Không thể tải lại danh sách thẻ. Vui lòng thử lại."
      );
    }
  }, [isEn]);

  useEffect(() => {
    const onSaved = () => {
      void refreshCards();
    };
    window.addEventListener("onielts:flashcard-saved", onSaved);
    return () => window.removeEventListener("onielts:flashcard-saved", onSaved);
  }, [refreshCards]);

  const currentEntry = sessionQueue[sessionIdx];
  const currentCard = currentEntry ? cardsById.get(currentEntry.cardId) : undefined;
  // Lock displayed exercise level to the level that was actually answered while feedback is visible,
  // so FSRS upgrading mastery_level (e.g. 1 -> 2) never swaps the card into an unanswered Level 2 mid-feedback.
  const activeLevel: VocabExerciseLevel = currentCard
    ? feedback?.exerciseLevel ?? levelOverride ?? normalizeCardMasteryLevel(currentCard)
    : 1;

  const currentCardEnergy = currentCard ? computeCardEnergy(currentCard, nowMs) : 25;
  const currentCardEnergyStatus = classifyCardEnergy(currentCardEnergy);
  const currentCardLeech = currentCard ? isCardLeech(currentCard) : false;

  const flipIntervalPreviews = currentCard
    ? previewFsrsIntervalLabels(currentCard, nowMs || serverNowMs, isEn)
    : null;

  const starredSet = useMemo(() => new Set(starredIds), [starredIds]);
  const weakFlipCards = useMemo(
    () => deckScopedCards.filter((item) => item.energy < 50 || item.leech),
    [deckScopedCards]
  );
  const starredFlipCards = useMemo(
    () => deckScopedCards.filter((item) => starredSet.has(item.card.id)),
    [deckScopedCards, starredSet]
  );

  const mcqOptions = currentCard
    ? buildMcqChoices(
        currentCard,
        cards,
        isEn ? "en" : "vi",
        `${sessionSalt}-${sessionIdx}`
      )
    : [];

  const clozePrompt = currentCard ? buildClozeQuestion(currentCard) : null;

  // Core review submission: instant 0ms optimistic UI + non-blocking FSRS sync via /api/flashcards/review
  const submitReviewOutcome = (params: {
    isCorrect: boolean;
    explicitRating?: VocabFsrsRating;
    autoAdvance?: boolean;
    usedHint?: boolean;
    speedRecallBonus?: boolean;
    selectedOptionId?: string;
    timedOut?: boolean;
    customMessage?: string;
  }) => {
      if (!currentCard || feedback) return;
      const cardSnapshot = currentCard;
      const cardId = cardSnapshot.id;
      const submittedLevel = activeLevel;
      const responseMs = computeElapsedMs(cardShownAtRef.current);
      const rating =
        params.explicitRating ??
        mapBehaviorToFsrsRating({
          isCorrect: params.isCorrect,
          responseMs,
          usedHint: params.usedHint,
          exerciseLevel: submittedLevel,
        });

      const speedBonus = Boolean(
        params.isCorrect &&
          submittedLevel === 3 &&
          params.speedRecallBonus &&
          responseMs <= SPEED_BONUS_MS
      );

      // Update combo & audio cues immediately for snappy feel
      reportMascotAnswer(params.isCorrect);
      const nextCombo = params.isCorrect ? combo + 1 : 0;
      setCombo(nextCombo);
      setMaxCombo((prev) => Math.max(prev, nextCombo));
      setSessionAnswered((prev) => prev + 1);
      if (params.isCorrect) {
        setSessionCorrect((prev) => prev + 1);
        playVocabSound(nextCombo >= 3 ? "combo" : "correct", soundEnabled);
      } else {
        playVocabSound("wrong", soundEnabled);
        // Auto-open Keyword Method rescue card when learner gets it wrong
        setKeywordOpen(true);
        // Push missed card to end of current micro-session for immediate rescue (cap at 1 extra retry per miss)
        if (!currentEntry?.isRescueRetry) {
          setSessionQueue((prev) => [...prev, { cardId, isRescueRetry: true }]);
        }
      }

      const defaultMsg = params.timedOut
        ? isEn
          ? `Time's up! Answer: "${cardSnapshot.term}"`
          : `Hết 8 giây! Đáp án là "${cardSnapshot.term}" — Onie đã xếp lại cuối phiên để giải cứu.`
        : params.isCorrect
        ? speedBonus
          ? isEn
            ? `Blazing fast (${(responseMs / 1000).toFixed(1)}s)! +10 bonus XP.`
            : `Phản xạ cực nhanh (${(responseMs / 1000).toFixed(1)}s)! Thưởng nóng +10 XP.`
          : isEn
          ? "Great job! FSRS interval & memory energy updated."
          : "Chính xác! Đã sạc lại năng lượng ghi nhớ theo lịch FSRS."
        : isEn
        ? `Not quite — answer is "${cardSnapshot.term}". Check Keyword rescue below!`
        : `Chưa đúng rồi — đáp án là "${cardSnapshot.term}". Xem mẹo Keyword bên dưới và lát cuối phiên mình gỡ lại nhé!`;

      // Optimistic client-side ts-fsrs calculation -> 0ms instant UI response (zero network wait)
      const scheduled = scheduleVocabLoopCard(cardSnapshot, {
        rating,
        exerciseLevel: submittedLevel,
        responseMs,
        speedRecallBonus: speedBonus,
      });
      const prevCard = cardSnapshot;
      const prevStats = stats;
      const xpDelta = scheduled.xp_delta;

      setCards((prev) =>
        prev.map((c) => (c.id === cardId ? { ...c, ...scheduled } : c))
      );
      setSessionXp((prev) => prev + xpDelta);
      setStats((prev) => ({ ...prev, total_xp: prev.total_xp + xpDelta }));
      setActionError("");
      if (params.autoAdvance) {
        flushPendingFlipSync();
        setFlipUndo({
          card: prevCard,
          stats: prevStats,
          sessionIdx,
          sessionQueue,
          sessionXp,
          combo,
          maxCombo,
          sessionCorrect,
          sessionAnswered,
          cardId,
        });
        setUndoToast("");
        const nextQueue =
          !params.isCorrect && !currentEntry?.isRescueRetry
            ? [...sessionQueue, { cardId, isRescueRetry: true }]
            : sessionQueue;
        const nextIdx = sessionIdx + 1;
        const nextNow = cardShownAtRef.current + responseMs;
        if (nextIdx < nextQueue.length) {
          setSessionIdx(nextIdx);
          setNowMs(nextNow);
          resetCardInteractionState(cardsById.get(nextQueue[nextIdx].cardId));
        } else {
          setSessionDone(true);
          setHandsFree(false);
          setNowMs(nextNow);
          playVocabSound("finish", soundEnabled);
        }
      } else {
        setFeedback({
          isCorrect: params.isCorrect,
          rating,
          exerciseLevel: submittedLevel,
          nextMasteryLevel: scheduled.mastery_level,
          xpAwarded: xpDelta,
          speedBonus,
          responseMs,
          selectedOptionId: params.selectedOptionId,
          timedOut: params.timedOut,
          message: params.customMessage || defaultMsg,
        });
      }

      // Public sample cards stay local; learner cards persist asynchronously in the background
      if (isPublicCard(cardSnapshot)) {
        return;
      }

      const cardSeq = (cardSyncSeqRef.current[cardId] ?? 0) + 1;
      cardSyncSeqRef.current[cardId] = cardSeq;
      const statsSeq = ++statsSyncSeqRef.current;
      const reviewEventId = createReviewEventId();

      const rollbackOptimistic = () => {
        if (cardSyncSeqRef.current[cardId] === cardSeq) {
          setCards((prev) => prev.map((c) => (c.id === cardId ? prevCard : c)));
        }
        if (statsSyncSeqRef.current === statsSeq) {
          setStats(prevStats);
          setSessionXp((prev) => Math.max(0, prev - xpDelta));
        }
      };

      const dispatchPersist = () => {
        void (async () => {
          try {
            const res = await fetch("/api/flashcards/review", {
              method: "POST",
              keepalive: true,
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                cardId,
                rating,
                exerciseLevel: submittedLevel,
                responseMs,
                usedHint: Boolean(params.usedHint),
                speedRecallBonus: speedBonus,
                reviewEventId,
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              rollbackOptimistic();
              setActionError(
                data.error ||
                  (isEn ? "Could not save review progress." : "Không thể lưu tiến độ ôn tập.")
              );
              return;
            }
            if (data.card && cardSyncSeqRef.current[cardId] === cardSeq) {
              setCards((prev) => prev.map((c) => (c.id === cardId ? data.card : c)));
            }
            if (data.stats && statsSyncSeqRef.current === statsSeq) {
              setStats(data.stats);
            }
            if (data.shieldUsed) {
              setShieldNotice(true);
            }
          } catch {
            rollbackOptimistic();
            setActionError(
              isEn
                ? "Network error while saving review."
                : "Lỗi kết nối máy chủ khi lưu tiến độ sạc từ."
            );
          }
        })();
      };

      if (params.autoAdvance) {
        const timer = window.setTimeout(() => {
          if (pendingFlipSyncRef.current?.timer === timer) {
            pendingFlipSyncRef.current = null;
          }
          dispatchPersist();
        }, 3500);
        pendingFlipSyncRef.current = { timer, flush: dispatchPersist };
      } else {
        dispatchPersist();
      }
  };

  // Speed Recall 8-second live timer for Level 3
  const onSpeedTimeout = useEffectEvent(() => {
    submitReviewOutcome({
      isCorrect: false,
      timedOut: true,
    });
  });

  useEffect(() => {
    if (
      activeTab !== "charge" ||
      sessionDone ||
      !currentCard ||
      activeLevel !== 3 ||
      Boolean(feedback)
    ) {
      return;
    }
    const started = Date.now();
    cardShownAtRef.current = started;

    const interval = window.setInterval(() => {
      const elapsed = Date.now() - started;
      if (elapsed >= SPEED_RECALL_LIMIT_MS) {
        setSpeedElapsedMs(SPEED_RECALL_LIMIT_MS);
        window.clearInterval(interval);
        onSpeedTimeout();
      } else {
        setSpeedElapsedMs(elapsed);
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [activeTab, sessionDone, currentCard, sessionIdx, activeLevel, feedback]);

  const advanceToNextCard = useCallback(() => {
    if (sessionIdx + 1 < sessionQueue.length) {
      const nextIdx = sessionIdx + 1;
      setSessionIdx(nextIdx);
      setNowMs(Date.now());
      resetCardInteractionState(cardsById.get(sessionQueue[nextIdx].cardId));
    } else {
      setSessionDone(true);
      setNowMs(Date.now());
      playVocabSound("finish", soundEnabled);
    }
  }, [sessionIdx, sessionQueue, cardsById, resetCardInteractionState, soundEnabled]);

  const goToPrevCard = useCallback(() => {
    if (sessionIdx <= 0) return;
    const prevIdx = sessionIdx - 1;
    setSessionIdx(prevIdx);
    setNowMs(Date.now());
    resetCardInteractionState(cardsById.get(sessionQueue[prevIdx].cardId));
  }, [sessionIdx, sessionQueue, cardsById, resetCardInteractionState]);

  const shuffleCurrentQueue = useCallback(() => {
    if (sessionQueue.length <= 1) return;
    const shuffled = [...sessionQueue];
    for (let idx = shuffled.length - 1; idx > 0; idx--) {
      const swap = Math.floor(Math.random() * (idx + 1));
      [shuffled[idx], shuffled[swap]] = [shuffled[swap], shuffled[idx]];
    }
    setSessionQueue(shuffled);
    setSessionIdx(0);
    setSessionDone(false);
    setNowMs(Date.now());
    resetCardInteractionState(cardsById.get(shuffled[0].cardId));
  }, [sessionQueue, cardsById, resetCardInteractionState]);

  const handleUndoFlipRating = useCallback(() => {
    if (!flipUndo) return;
    if (pendingFlipSyncRef.current) {
      window.clearTimeout(pendingFlipSyncRef.current.timer);
      pendingFlipSyncRef.current = null;
    }
    cardSyncSeqRef.current[flipUndo.cardId] = (cardSyncSeqRef.current[flipUndo.cardId] ?? 0) + 1;
    statsSyncSeqRef.current++;
    setCards((prev) =>
      prev.map((c) => (c.id === flipUndo.cardId ? flipUndo.card : c))
    );
    setStats(flipUndo.stats);
    setSessionQueue(flipUndo.sessionQueue);
    setSessionIdx(flipUndo.sessionIdx);
    setSessionDone(false);
    setSessionXp(flipUndo.sessionXp);
    setCombo(flipUndo.combo);
    setMaxCombo(flipUndo.maxCombo);
    setSessionCorrect(flipUndo.sessionCorrect);
    setSessionAnswered(flipUndo.sessionAnswered);
    setFlipUndo(null);
    resetCardInteractionState(flipUndo.card);
    setCardFlipped(true);
    setUndoToast(isEn ? "Undid last rating." : "Đã hoàn tác thẻ vừa chấm.");
  }, [flipUndo, resetCardInteractionState, isEn]);

  const applyFlipFilter = useCallback(
    (nextFilter: FlipQuickFilter) => {
      setFlipFilter(nextFilter);
      setHandsFree(false);
      const pool =
        nextFilter === "weak"
          ? weakFlipCards
          : nextFilter === "starred"
          ? starredFlipCards
          : deckScopedCards;
      if (pool.length === 0) {
        setSessionQueue([]);
        setSessionIdx(0);
        setSessionDone(false);
        return;
      }
      startSession(
        buildMicroSessionQueue(pool, false, SESSION_TARGET_SIZE),
        "flip"
      );
    },
    [weakFlipCards, starredFlipCards, deckScopedCards, startSession, buildMicroSessionQueue]
  );

  // Keyboard shortcuts for 3D Flip (Space + Arrows + A/E/R/S/F/H/Z + 1-4), Level 1 MCQ (1-4), and Enter/Space to advance after feedback
  const onChargeKey = useEffectEvent((e: KeyboardEvent) => {
    if (
      (activeTab !== "charge" && activeTab !== "flip") ||
      editingCard ||
      setModalMode ||
      confirmDeleteSet
    ) {
      return;
    }
    const activeEl = document.activeElement as HTMLElement | null;
    const isTyping =
      activeEl &&
      (activeEl.tagName === "INPUT" ||
        activeEl.tagName === "TEXTAREA" ||
        activeEl.tagName === "SELECT" ||
        activeEl.isContentEditable);

    if (isTyping) return;

    const lowerKey = e.key.toLowerCase();
    if (activeTab === "flip" && lowerKey === "z" && !e.altKey && flipUndo) {
      e.preventDefault();
      handleUndoFlipRating();
      return;
    }

    if (sessionDone || !currentCard || e.metaKey || e.ctrlKey || e.altKey) return;

    if (lowerKey === "a") {
      e.preventDefault();
      playCardPronunciation(currentCard.term, currentCard.audio_url);
      return;
    }

    if (activeTab === "flip") {
      if (e.code === "Space") {
        e.preventDefault();
        setCardFlipped((prev) => !prev);
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        advanceToNextCard();
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        goToPrevCard();
        return;
      }
      if (lowerKey === "e" && currentCard.example_sentence) {
        e.preventDefault();
        void playVocabAudio(currentCard.example_sentence.split("\n\n— ")[0]);
        return;
      }
      if (lowerKey === "r") {
        e.preventDefault();
        setCardFlipped(false);
        setReverseSides((prev) => !prev);
        return;
      }
      if (lowerKey === "s") {
        e.preventDefault();
        shuffleCurrentQueue();
        return;
      }
      if (lowerKey === "f") {
        e.preventDefault();
        toggleStarCard(currentCard.id);
        return;
      }
      if (lowerKey === "h") {
        e.preventDefault();
        setHandsFree((prev) => !prev);
        return;
      }
      if (cardFlipped && ["1", "2", "3", "4"].includes(e.key)) {
        e.preventDefault();
        const r = Number(e.key) as VocabFsrsRating;
        submitReviewOutcome({
          isCorrect: r >= 2,
          explicitRating: r,
          autoAdvance: true,
        });
      }
      return;
    }

    if (feedback && (e.key === "Enter" || e.code === "Space")) {
      e.preventDefault();
      advanceToNextCard();
      return;
    }

    if (feedback) return;

    if (activeLevel === 1 && ["1", "2", "3", "4"].includes(e.key)) {
      const idx = Number(e.key) - 1;
      const option = mcqOptions[idx];
      if (option) {
        e.preventDefault();
        void submitReviewOutcome({
          isCorrect: option.isCorrect,
          selectedOptionId: option.id,
        });
      }
    }
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handler = (e: KeyboardEvent) => onChargeKey(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Auto-play pronunciation when moving to a new card in 3D Flip or Level 1 MCQ.
  // In Reverse mode (VI -> EN), wait until the learner flips to reveal the English term.
  // Avoid re-speaking on front <-> back flips in normal mode (EN -> VI).
  const lastAutoSpokenKeyRef = useRef<string>("");
  useEffect(() => {
    if (sessionDone || !currentCard || !audioSettings.autoPlay) {
      lastAutoSpokenKeyRef.current = "";
      return;
    }
    const shouldAutoSpeak =
      (activeTab === "flip" && (!reverseSides || cardFlipped)) ||
      (activeTab === "charge" && activeLevel === 1 && !feedback);
    if (!shouldAutoSpeak) {
      lastAutoSpokenKeyRef.current = "";
      stopVocabAudio();
      return;
    }
    const speakKey = `${activeTab}:${sessionIdx}:${currentCard.id}:${reverseSides ? "rev" : "norm"}:${audioSettings.accent}:${audioSettings.rate}`;
    if (lastAutoSpokenKeyRef.current === speakKey) return;
    lastAutoSpokenKeyRef.current = speakKey;

    playCardPronunciation(currentCard.term, currentCard.audio_url, audioSettings.accent, {
      rate: audioSettings.rate,
      isAutoPlay: true,
    });
  }, [
    activeTab,
    activeLevel,
    sessionDone,
    sessionIdx,
    currentCard,
    feedback,
    reverseSides,
    cardFlipped,
    audioSettings.autoPlay,
    audioSettings.accent,
    audioSettings.rate,
  ]);

  useEffect(() => () => stopVocabAudio(), []);

  // Hands-free passive listening mode in 3D Flip:
  // Front (3.2s) -> auto-flip + read example sentence -> wait (4.5s) -> next card
  useEffect(() => {
    if (!handsFree || activeTab !== "flip" || sessionDone || !currentCard) {
      return;
    }
    if (!cardFlipped) {
      const flipTimer = window.setTimeout(() => {
        setCardFlipped(true);
      }, 3200);
      return () => window.clearTimeout(flipTimer);
    }

    const exampleText = currentCard.example_sentence?.split("\n\n— ")[0]?.trim();
    if (!reverseSides && exampleText) {
      void playVocabAudio(exampleText, {
        accent: audioSettings.accent,
        rate: audioSettings.rate,
        isAutoPlay: true,
      });
    }
    const nextTimer = window.setTimeout(() => {
      if (sessionIdx + 1 < sessionQueue.length) {
        advanceToNextCard();
      } else {
        setHandsFree(false);
        advanceToNextCard();
      }
    }, exampleText ? 4600 : 3200);
    return () => window.clearTimeout(nextTimer);
  }, [
    handsFree,
    activeTab,
    sessionDone,
    currentCard,
    cardFlipped,
    reverseSides,
    sessionIdx,
    sessionQueue.length,
    advanceToNextCard,
    audioSettings.accent,
    audioSettings.rate,
  ]);

  const handleClozeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentCard || !clozeInput.trim()) return;
    const isCorrect = checkFlashcardClozeAnswer(currentCard.term, clozeInput);
    void submitReviewOutcome({ isCorrect, usedHint: clozeHintShown });
  };

  const handleSpeedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentCard || !speedInput.trim()) return;
    const isCorrect = checkFlashcardClozeAnswer(currentCard.term, speedInput);
    void submitReviewOutcome({ isCorrect, speedRecallBonus: true });
  };

  const handleSentenceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentCard || !sentenceInput.trim()) return;
    const check = evaluateShortSentence(currentCard.term, sentenceInput);
    if (!check.valid) {
      setActionError(
        check.reason === "too_short"
          ? isEn
            ? `Write at least 5 words (currently ${check.wordCount} words).`
            : `Hãy viết câu ít nhất 5 từ để luyện ngữ cảnh (hiện mới ${check.wordCount} từ).`
          : isEn
          ? `Your sentence needs to include "${currentCard.term}" (or its inflected form).`
          : `Câu của bạn cần có chứa từ "${currentCard.term}" (hoặc biến thể của từ).`
      );
      return;
    }
    setActionError("");
    void submitReviewOutcome({
      isCorrect: true,
      customMessage: isEn
        ? "Nice sentence! You can optionally ask Onie for Band 7.5+ feedback below."
        : "Đặt câu hợp lệ! Bạn có thể bấm nhờ Onie góp ý thêm để nâng câu lên Band 7.5+.",
    });
  };

  const handleRequestKeywordAi = async () => {
    if (!currentCard || loadingKeyword) return;
    setLoadingKeyword(true);
    setActionError("");
    try {
      const res = await fetch("/api/flashcards/keyword", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardId: currentCard.id,
          action: "generate",
          term: currentCard.term,
          definitionVi: currentCard.definition_vi,
          locale: isEn ? "en" : "vi",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(
          data.error ||
            (isEn
              ? "Onie could not generate a Keyword cue right now."
              : "Onie chưa thể tạo mẹo Keyword lúc này.")
        );
        return;
      }
      setCards((prev) =>
        prev.map((c) =>
          c.id === currentCard.id
            ? {
                ...c,
                keyword_cue: data.keywordCue ?? c.keyword_cue,
                keyword_story: data.keywordStory ?? c.keyword_story,
              }
            : c
        )
      );
    } catch {
      setActionError(isEn ? "Network error." : "Lỗi kết nối máy chủ.");
    } finally {
      setLoadingKeyword(false);
    }
  };

  const handleSaveUserMnemonic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentCard || savingMnemonic) return;
    if (isPublicCard(currentCard)) {
      setCards((prev) =>
        prev.map((c) =>
          c.id === currentCard.id ? { ...c, user_mnemonic: mnemonicDraft.trim() } : c
        )
      );
      setMnemonicSavedMsg(isEn ? "Saved locally!" : "Đã lưu tạm trong phiên!");
      return;
    }

    setSavingMnemonic(true);
    setActionError("");
    setMnemonicSavedMsg("");
    try {
      const res = await fetch("/api/flashcards/keyword", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardId: currentCard.id,
          action: "save_mnemonic",
          userMnemonic: mnemonicDraft.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.card) {
        setActionError(data.error || (isEn ? "Could not save mnemonic." : "Không thể lưu mẹo nhớ."));
        return;
      }
      setCards((prev) => prev.map((c) => (c.id === currentCard.id ? data.card : c)));
      setMnemonicSavedMsg(isEn ? "Mnemonic saved!" : "Đã lưu mẹo nhớ của bạn!");
    } catch {
      setActionError(isEn ? "Network error." : "Lỗi kết nối máy chủ.");
    } finally {
      setSavingMnemonic(false);
    }
  };

  const handleAskOnieSentenceFeedback = async () => {
    if (!currentCard || !sentenceInput.trim() || loadingSentenceAi) return;
    setLoadingSentenceAi(true);
    setActionError("");
    try {
      const res = await fetch("/api/flashcards/keyword", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardId: currentCard.id,
          action: "sentence_feedback",
          term: currentCard.term,
          definitionVi: currentCard.definition_vi,
          sentence: sentenceInput.trim(),
          locale: isEn ? "en" : "vi",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.feedback) {
        setActionError(
          data.error || (isEn ? "Onie could not review your sentence." : "Onie chưa thể góp ý câu này.")
        );
        return;
      }
      setSentenceAiFeedback(data.feedback);
    } catch {
      setActionError(isEn ? "Network error." : "Lỗi kết nối máy chủ.");
    } finally {
      setLoadingSentenceAi(false);
    }
  };

  // Existing Card & Deck CRUD handlers (100% preserved)
  const handleDeleteCard = async (cardId: string) => {
    const target = cardsById.get(cardId);
    if (!target || isPublicCard(target)) return;
    setActionError("");
    try {
      const res = await fetch("/api/flashcards/review", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        setActionError(
          data.error || (isEn ? "Could not delete flashcard." : "Không thể xóa thẻ lúc này.")
        );
        return;
      }
      setCards((prev) => prev.filter((c) => c.id !== cardId));
      setSessionQueue((prev) => prev.filter((q) => q.cardId !== cardId));
    } catch {
      setActionError(
        isEn ? "Network error while deleting flashcard." : "Lỗi kết nối máy chủ khi xóa thẻ."
      );
    }
  };

  const openEditModal = (card: FlashcardItem) => {
    if (isPublicCard(card)) return;
    setActionError("");
    setEditingCard(card);
    setEditTerm(card.term);
    setEditPhonetic(card.phonetic || "");
    setEditPos(card.part_of_speech || "");
    setEditDefVi(card.definition_vi || "");
    setEditExample(card.example_sentence || "");
    setEditSetId(card.set_id);
  };

  const handleSaveCardEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCard || savingEdit) return;
    const cleanTerm = editTerm.trim();
    const cleanDef = editDefVi.trim();
    if (!cleanTerm || !cleanDef) {
      setModalError({
        message: isEn
          ? "Please enter both the term and Vietnamese meaning."
          : "Vui lòng nhập đầy đủ từ vựng và nghĩa tiếng Việt.",
      });
      return;
    }
    setSavingEdit(true);
    setActionError("");
    setModalError(null);
    try {
      const res = await fetch(`/api/flashcards/${encodeURIComponent(editingCard.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: cleanTerm,
          phonetic: editPhonetic.trim(),
          part_of_speech: editPos.trim(),
          definition_vi: cleanDef,
          example_sentence: editExample.trim(),
          ...(editSetId && editSetId !== editingCard.set_id ? { set_id: editSetId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.card) {
        setModalError({
          message:
            data.error ||
            (isEn ? "Could not update flashcard." : "Không thể cập nhật thẻ lúc này."),
          requiresAuth: res.status === 401,
        });
        return;
      }
      setCards((prev) => prev.map((c) => (c.id === editingCard.id ? data.card : c)));
      setEditingCard(null);
      setModalError(null);
    } catch {
      setModalError({
        message: isEn
          ? "Network error while updating flashcard."
          : "Lỗi kết nối máy chủ khi cập nhật thẻ.",
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSubmitSetModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setModalMode || savingSet) return;
    const cleanTitle = setTitleDraft.trim();
    if (!cleanTitle) return;

    setSavingSet(true);
    setActionError("");
    setModalError(null);
    try {
      const isCreate = setModalMode === "create";
      const res = await fetch("/api/flashcards/sets", {
        method: isCreate ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isCreate ? { title: cleanTitle } : { setId: activeSet?.id, title: cleanTitle }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.set) {
        setModalError({
          message:
            data.error ||
            (res.status === 401
              ? isEn
                ? "Please sign in to create or manage Flashcard decks."
                : "Vui lòng đăng nhập để tạo và lưu bộ thẻ Flashcard."
              : isEn
              ? "Could not save deck."
              : "Không thể lưu bộ thẻ lúc này."),
          requiresAuth: res.status === 401,
        });
        return;
      }
      if (isCreate) {
        setSets((prev) => [data.set, ...prev]);
        setSelectedSetId(data.set.id);
      } else {
        setSets((prev) => prev.map((s) => (s.id === data.set.id ? data.set : s)));
      }
      setSetModalMode(null);
      setSetTitleDraft("");
      setModalError(null);
    } catch {
      setModalError({
        message: isEn
          ? "Network error while saving deck."
          : "Lỗi kết nối máy chủ khi lưu bộ thẻ.",
      });
    } finally {
      setSavingSet(false);
    }
  };

  const handleConfirmDeleteSet = async () => {
    if (!confirmDeleteSet || deletingSet) return;
    setDeletingSet(true);
    setActionError("");
    setModalError(null);
    try {
      const res = await fetch("/api/flashcards/sets", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setId: confirmDeleteSet.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        setModalError({
          message:
            data.error ||
            (isEn ? "Could not delete deck." : "Không thể xóa bộ thẻ lúc này."),
          requiresAuth: res.status === 401,
        });
        return;
      }
      const deletedId = confirmDeleteSet.id;
      setSets((prev) => prev.filter((s) => s.id !== deletedId));
      setCards((prev) => prev.filter((c) => c.set_id !== deletedId));
      if (selectedSetId === deletedId) setSelectedSetId("all");
      setConfirmDeleteSet(null);
      setModalError(null);
    } catch {
      setModalError({
        message: isEn
          ? "Network error while deleting deck."
          : "Lỗi kết nối máy chủ khi xóa bộ thẻ.",
      });
    } finally {
      setDeletingSet(false);
    }
  };

  const handleExportAnkiCsv = () => {
    const targetCards = deckScopedCards.map((item) => item.card);
    if (targetCards.length === 0 || typeof window === "undefined") return;
    const deckNamesById = new Map(sets.map((s) => [s.id, s.title]));
    const csv = buildAnkiCsv(targetCards, deckNamesById);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const slug =
      (activeSet?.title ?? "all")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "deck";
    const link = document.createElement("a");
    link.href = url;
    link.download = `onielts-flashcards-${slug}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const onieReaction = resolveOnieReaction({
    sessionDone,
    feedback,
    combo,
    isEn,
  });

  const speedProgressPercent = Math.max(
    0,
    Math.min(100, 100 - (speedElapsedMs / SPEED_RECALL_LIMIT_MS) * 100)
  );
  const speedRemainingSec = Math.max(0, (SPEED_RECALL_LIMIT_MS - speedElapsedMs) / 1000);

  return (
    <div className="space-y-5">
      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError("")}
            aria-label={isEn ? "Close" : "Đóng"}
            className="rounded p-0.5 hover:bg-red-100 dark:hover:bg-red-900/50 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {shieldNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          <Shield className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            {isEn
              ? "Streak Shield activated! Your study streak survived a missed day."
              : "Khiên bảo vệ Streak đã kích hoạt! Chuỗi ngày học của bạn vừa được cứu nguyên vẹn."}
          </span>
        </div>
      )}

      {/* Top Tabs + Quick Utility Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div
          role="tablist"
          aria-label={isEn ? "VocabLoop modes" : "Chế độ học VocabLoop"}
          className="grid grid-cols-3 w-full sm:w-auto sm:inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "charge"}
            onClick={() => setActiveTab("charge")}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === "charge"
                ? "bg-emerald-700 text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{isEn ? "Quick Charge" : "Sạc nhanh"}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "flip"}
            onClick={() => {
              setCardFlipped(false);
              setFeedback(null);
              setActiveTab("flip");
            }}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === "flip"
                ? "bg-emerald-700 text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              <span className="sm:hidden">{isEn ? "Flip" : "Lật thẻ"}</span>
              <span className="hidden sm:inline">{isEn ? "Flip Cards (Space)" : "Lật thẻ (Space)"}</span>
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "vault"}
            onClick={() => setActiveTab("vault")}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3.5 py-2 text-xs font-bold transition cursor-pointer tabular-nums ${
              activeTab === "vault"
                ? "bg-emerald-700 text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            <BatteryCharging className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {isEn ? `Vault (${cards.length})` : `Kho từ (${cards.length})`}
            </span>
          </button>
        </div>

        <div
          className={`${
            activeTab === "vault" ? "flex" : "hidden sm:flex"
          } flex-wrap items-center gap-2`}
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            onClick={() => {
              setActionError("");
              setSetTitleDraft("");
              setSetModalMode("create");
            }}
          >
            <FolderPlus className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            {isEn ? "New Deck" : "Tạo bộ thẻ"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            onClick={() => openAddFlashcardModal("")}
          >
            <BookmarkPlus className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            {isEn ? "Add Card" : "Thêm thẻ mới"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            disabled={deckScopedCards.length === 0}
            onClick={handleExportAnkiCsv}
          >
            <Download className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            {isEn ? "Anki CSV" : "Xuất CSV"}
          </Button>
          {dueDeckCards.length > 0 && (
            <Button
              type="button"
              size="sm"
              className="min-h-11 tabular-nums"
              onClick={() =>
                startSession(
                  buildMicroSessionQueue(dueDeckCards, false, SESSION_TARGET_SIZE)
                )
              }
            >
              <Zap className="h-4 w-4" aria-hidden="true" />
              {dueDeckCards.length < deckScopedCards.length
                ? isEn
                  ? `Study Due (${dueDeckCards.length})`
                  : `Ôn thẻ đến hạn (${dueDeckCards.length})`
                : isEn
                ? `Charge (${Math.min(SESSION_TARGET_SIZE, dueDeckCards.length)})`
                : `Sạc nhanh (${Math.min(SESSION_TARGET_SIZE, dueDeckCards.length)})`}
            </Button>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: PHÒNG SẠC TỪ (VOCABLOOP 3-LEVEL MICRO-SESSION)              */}
      {/* ================================================================= */}
      {activeTab === "charge" && (
        <div className="space-y-4">
          {/* 1-Line HUD */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs font-bold">
              <span
                className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                title={isEn ? "Vietnam daily study streak" : "Chuỗi ngày sạc từ liên tiếp"}
              >
                <Flame className="h-3.5 w-3.5 text-amber-500" />
                {stats.current_streak} {isEn ? "days" : "ngày"}
              </span>
              <span
                className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
                title={isEn ? "Auto-saves streak if you miss 1 day" : "Khiên tự cứu Streak nếu quên 1 ngày"}
              >
                <Shield className="h-3.5 w-3.5 text-sky-500" />
                {stats.streak_shields}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition ${
                  combo >= 3
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                Combo x{combo}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />+{sessionXp} XP
                <span className="hidden sm:inline font-medium opacity-75">
                  ({stats.total_xp} XP)
                </span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => updateAudioSettings({ autoPlay: !audioSettings.autoPlay })}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                  audioSettings.autoPlay
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                    : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                <Volume2 className="h-3.5 w-3.5" />
                {isEn
                  ? `Auto: ${audioSettings.autoPlay ? "On" : "Off"}`
                  : `Tự đọc: ${audioSettings.autoPlay ? "Bật" : "Tắt"}`}
              </button>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => updateAudioSettings({ accent: "en-GB" })}
                  className={`rounded-lg px-2 py-0.5 cursor-pointer ${
                    audioSettings.accent === "en-GB"
                      ? "bg-emerald-600 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  UK
                </button>
                <button
                  type="button"
                  onClick={() => updateAudioSettings({ accent: "en-US" })}
                  className={`rounded-lg px-2 py-0.5 cursor-pointer ${
                    audioSettings.accent === "en-US"
                      ? "bg-emerald-600 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  US
                </button>
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => updateAudioSettings({ rate: 0.8 })}
                  className={`rounded-lg px-2 py-0.5 cursor-pointer ${
                    audioSettings.rate === 0.8
                      ? "bg-emerald-600 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  0.8x
                </button>
                <button
                  type="button"
                  onClick={() => updateAudioSettings({ rate: 1 })}
                  className={`rounded-lg px-2 py-0.5 cursor-pointer ${
                    audioSettings.rate === 1
                      ? "bg-emerald-600 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  1x
                </button>
              </div>
              {sessionQueue.length > 0 && !sessionDone && (
                <span className="text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
                  {Math.min(sessionIdx + 1, sessionQueue.length)} / {sessionQueue.length}
                </span>
              )}
              <button
                type="button"
                onClick={toggleSound}
                aria-label={soundEnabled ? (isEn ? "Mute sounds" : "Tắt âm thanh") : (isEn ? "Enable sounds" : "Bật âm thanh")}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Onie Live Mascot Reaction Strip */}
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-200/80 bg-gradient-to-r from-emerald-50/70 via-white to-white px-4 py-2.5 dark:border-emerald-900/60 dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900">
            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-emerald-200 bg-white p-0.5 dark:border-emerald-800 dark:bg-slate-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={onieReaction.img}
                alt="Onie"
                className="h-full w-full object-contain"
              />
            </div>
            <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100">
              {onieReaction.caption}
            </p>
          </div>

          {cards.length === 0 ? (
            <Card className="p-8 text-center space-y-3">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {isEn
                  ? "No flashcards to charge yet."
                  : "Chưa có từ vựng nào trong trạm sạc."}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? "Highlight any English word on Ôn IELTS or add your first card now."
                  : "Bôi đen bất kỳ từ tiếng Anh nào khi làm đề Reading/Listening hoặc tự thêm thẻ đầu tiên."}
              </p>
              <Button type="button" size="sm" onClick={() => openAddFlashcardModal("")}>
                <BookmarkPlus className="h-4 w-4" />
                {isEn ? "Add First Card" : "Thêm thẻ đầu tiên"}
              </Button>
            </Card>
          ) : sessionDone || !currentCard ? (
            /* Micro-session Complete Summary */
            <Card className="mx-auto max-w-2xl p-6 sm:p-8 text-center space-y-5 border-emerald-200 dark:border-emerald-900">
              <div className="mx-auto h-24 w-24 overflow-hidden rounded-3xl border border-emerald-200 bg-emerald-50/60 p-1.5 dark:border-emerald-800 dark:bg-emerald-950/40">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/mascot/celebrate.webp?v=4"
                  alt="Onie celebrating"
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                  {isEn ? "Micro-session Charged!" : "Hoàn thành phiên sạc từ!"}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  {isEn
                    ? "Your FSRS memory intervals and Vietnam daily streak have been updated."
                    : "Lịch lặp lại FSRS và chuỗi Streak ngày Việt Nam đã được cập nhật."}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-[11px] font-semibold text-slate-500">
                    {isEn ? "Accuracy" : "Chính xác"}
                  </p>
                  <p className="mt-1 text-xl font-extrabold text-emerald-600 tabular-nums">
                    {sessionAnswered > 0
                      ? Math.round((sessionCorrect / sessionAnswered) * 100)
                      : 100}
                    %
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-[11px] font-semibold text-slate-500">
                    {isEn ? "Max Combo" : "Combo cao nhất"}
                  </p>
                  <p className="mt-1 text-xl font-extrabold text-amber-600 tabular-nums">
                    x{maxCombo}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-[11px] font-semibold text-slate-500">
                    {isEn ? "XP Earned" : "XP nhận được"}
                  </p>
                  <p className="mt-1 text-xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    +{sessionXp}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                <Button
                  type="button"
                  onClick={() =>
                    startSession(
                      buildMicroSessionQueue(deckScopedCards, false, SESSION_TARGET_SIZE)
                    )
                  }
                >
                  <RotateCw className="h-4 w-4" />
                  {isEn ? "Charge Another 12 Cards" : "Sạc thêm phiên mới (12 thẻ)"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setActiveTab("vault")}
                >
                  {isEn ? "Open Vocab Vault" : "Xem Kho từ & Năng lượng"}
                </Button>
              </div>
            </Card>
          ) : (
            /* Active Card Exercise Arena */
            <Card className="mx-auto max-w-2xl p-5 sm:p-7 space-y-5 border-slate-200/90 dark:border-slate-800">
              {/* Progress Bar + Card Meta + Manual Level Switcher */}
              <div className="space-y-3">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                    style={{
                      width: `${Math.round(((sessionIdx + 1) / Math.max(1, sessionQueue.length)) * 100)}%`,
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${energyBadgeTone(
                        currentCardEnergyStatus
                      )}`}
                    >
                      <BatteryCharging className="h-3 w-3" />
                      {currentCardEnergy}%
                    </span>
                    {currentCardLeech && (
                      <Badge
                        variant="amber"
                        className="bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300 text-[11px]"
                      >
                        <AlertTriangle className="mr-1 h-3 w-3" />
                        {isEn ? "Stubborn word" : "Từ cứng đầu"}
                      </Badge>
                    )}
                    {currentEntry?.isRescueRetry && (
                      <Badge variant="secondary" className="text-[11px]">
                        {isEn ? "Rescue round" : "Giải cứu lại"}
                      </Badge>
                    )}
                    {currentCard.source_ref && (
                      <span
                        title={currentCard.source_ref}
                        className="hidden sm:inline-flex max-w-[220px] truncate rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {formatCompactSourceRef(currentCard.source_ref)}
                      </span>
                    )}
                  </div>

                  {/* 4-Level Switcher Pills */}
                  <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
                    {([1, 2, 3, 4] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => {
                          if (lvl === activeLevel) return;
                          setLevelOverride(lvl);
                          setFeedback(null);
                          setClozeInput("");
                          setClozeHintShown(false);
                          setSpeedInput("");
                          setSpeedElapsedMs(0);
                          setSentenceInput("");
                          setSentenceAiFeedback(null);
                          setActionError("");
                          cardShownAtRef.current = Date.now();
                        }}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                          activeLevel === lvl
                            ? "bg-emerald-600 text-white shadow-2xs"
                            : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                        }`}
                      >
                        {isEn ? `Lv ${lvl}` : `Cấp ${lvl}`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* LEVEL 1: QUICK RECOGNITION (MCQ 4 OPTIONS) */}
              {activeLevel === 1 && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 text-center space-y-2.5 dark:border-emerald-900/70 dark:bg-emerald-950/30">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      {isEn
                        ? "Level 1 · Quick Recognition"
                        : "Cấp 1 · Nhận diện nhanh"}
                    </p>
                    <h2 className="break-words text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
                      {currentCard.term}
                    </h2>
                    <p className="text-xs sm:text-sm font-mono text-emerald-700 dark:text-emerald-400">
                      {currentCard.phonetic}{" "}
                      {currentCard.part_of_speech && `(${currentCard.part_of_speech})`}
                    </p>
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          playCardPronunciation(currentCard.term, currentCard.audio_url, "en-GB")
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold text-emerald-700 shadow-2xs hover:bg-emerald-50 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        UK
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          playCardPronunciation(currentCard.term, currentCard.audio_url, "en-US")
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold text-sky-700 shadow-2xs hover:bg-sky-50 dark:bg-slate-900 dark:text-sky-300 cursor-pointer"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        US
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {mcqOptions.map((opt, idx) => {
                      const isChosen = feedback?.selectedOptionId === opt.id;
                      let btnStyle =
                        "border-slate-200 bg-white text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/40 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100";
                      if (feedback) {
                        if (opt.isCorrect) {
                          btnStyle =
                            "border-emerald-500 bg-emerald-50 text-emerald-950 dark:border-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-100";
                        } else if (isChosen && !opt.isCorrect) {
                          btnStyle =
                            "border-rose-500 bg-rose-50 text-rose-950 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-100";
                        } else {
                          btnStyle =
                            "border-slate-200/70 bg-slate-50/60 text-slate-400 dark:border-slate-800/70 dark:bg-slate-950/40 dark:text-slate-500";
                        }
                      }
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={Boolean(feedback)}
                          onClick={() =>
                            submitReviewOutcome({
                              isCorrect: opt.isCorrect,
                              selectedOptionId: opt.id,
                            })
                          }
                          className={`flex min-h-14 items-start gap-2.5 rounded-xl border p-3.5 text-left text-xs sm:text-sm font-semibold transition cursor-pointer disabled:cursor-default ${btnStyle}`}
                        >
                          <kbd className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 font-mono text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {idx + 1}
                          </kbd>
                          <span className="leading-snug">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="hidden sm:block text-center text-[11px] text-slate-400">
                    {isEn
                      ? "Shortcuts: 1–4 to answer · A to listen · Enter for next card"
                      : "Phím tắt: 1–4 chọn nhanh · A nghe phát âm · Enter sang thẻ tiếp"}
                  </p>
                </div>
              )}

              {/* LEVEL 2: CONTEXT CLOZE */}
              {activeLevel === 2 && clozePrompt && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-3 dark:border-emerald-900/70 dark:bg-emerald-950/30">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      {isEn
                        ? "Level 2 · Context Cloze"
                        : "Cấp 2 · Điền từ trong ngữ cảnh"}
                    </p>
                    {clozePrompt.maskedSentence ? (
                      <p className="text-base sm:text-lg font-bold leading-relaxed text-slate-900 dark:text-white">
                        “{clozePrompt.maskedSentence}”
                      </p>
                    ) : (
                      <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                        {isEn
                          ? "Type the English word that matches this IELTS meaning:"
                          : "Gõ từ tiếng Anh khớp với nghĩa bên dưới:"}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-emerald-800 dark:text-emerald-300">
                        {clozePrompt.definitionVi}
                      </span>
                      {clozePrompt.partOfSpeech && (
                        <Badge variant="secondary">{clozePrompt.partOfSpeech}</Badge>
                      )}
                      {clozePrompt.phonetic && (
                        <span className="font-mono text-slate-500">{clozePrompt.phonetic}</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          playCardPronunciation(currentCard.term, currentCard.audio_url, "en-GB")
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-emerald-700 shadow-2xs hover:bg-emerald-50 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        {isEn ? "Listen" : "Nghe từ"}
                      </button>
                      {!clozeHintShown && !feedback && (
                        <button
                          type="button"
                          onClick={() => setClozeHintShown(true)}
                          className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 cursor-pointer"
                        >
                          <HelpCircle className="h-3.5 w-3.5" />
                          {isEn ? "First letter & length" : "Gợi ý chữ đầu & số ký tự"}
                        </button>
                      )}
                    </div>

                    {clozeHintShown && !feedback && (
                      <p className="font-mono text-sm font-bold tracking-wider text-amber-700 dark:text-amber-300">
                        {clozePrompt.maskHint}{" "}
                        <span className="font-sans text-xs font-semibold">
                          ({currentCard.term.replace(/\s+/g, "").length}{" "}
                          {isEn ? "letters" : "ký tự"})
                        </span>
                      </p>
                    )}
                  </div>

                  <form onSubmit={handleClozeSubmit} className="space-y-3">
                    <input
                      type="text"
                      autoFocus
                      value={clozeInput}
                      disabled={Boolean(feedback)}
                      onChange={(e) => setClozeInput(e.target.value)}
                      placeholder={
                        isEn
                          ? "Type the missing English word..."
                          : "Gõ từ tiếng Anh còn thiếu..."
                      }
                      className="h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    {!feedback && (
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void submitReviewOutcome({ isCorrect: false })}
                        >
                          {isEn ? "I forgot" : "Mình quên rồi"}
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={!clozeInput.trim()}
                        >
                          {isEn ? "Check Answer" : "Kiểm tra"}
                        </Button>
                      </div>
                    )}
                  </form>
                </div>
              )}

              {/* LEVEL 3: SPEED RECALL 8s */}
              {activeLevel === 3 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                      <Timer className="h-3.5 w-3.5" />
                      {isEn
                        ? "Level 3 · Speed Recall (8s)"
                        : "Cấp 3 · Phản xạ nhanh 8 giây"}
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/70 via-white to-emerald-50/40 p-5 space-y-3 dark:border-amber-900/60 dark:from-amber-950/30 dark:via-slate-900 dark:to-emerald-950/20">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-amber-700 dark:text-amber-300">
                          {isEn
                            ? "Answer within 4.5s for +10 XP bonus!"
                            : "Trả lời trong 4.5s để nhận thưởng +10 XP!"}
                        </span>
                        <span className="font-mono text-sm tabular-nums text-slate-900 dark:text-white">
                          {speedRemainingSec.toFixed(1)}s
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all duration-100 ${
                            speedElapsedMs <= SPEED_BONUS_MS
                              ? "bg-emerald-500"
                              : speedRemainingSec > 2
                              ? "bg-amber-500"
                              : "bg-rose-500"
                          }`}
                          style={{ width: `${speedProgressPercent}%` }}
                        />
                      </div>
                      <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                        {currentCard.definition_vi}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {currentCard.part_of_speech && (
                          <Badge variant="secondary">{currentCard.part_of_speech}</Badge>
                        )}
                        <span>
                          {currentCard.term.replace(/\s+/g, "").length}{" "}
                          {isEn ? "letters" : "ký tự"}
                        </span>
                      </div>
                    </div>

                    <form onSubmit={handleSpeedSubmit} className="space-y-3">
                      <input
                        type="text"
                        autoFocus
                        value={speedInput}
                        disabled={Boolean(feedback)}
                        onChange={(e) => setSpeedInput(e.target.value)}
                        placeholder={
                          isEn ? "Type the English word fast..." : "Gõ thật nhanh từ tiếng Anh..."
                        }
                        className="h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                      {!feedback && (
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => submitReviewOutcome({ isCorrect: false })}
                          >
                            {isEn ? "Show answer" : "Xem đáp án"}
                          </Button>
                          <Button
                            type="submit"
                            size="sm"
                            disabled={!speedInput.trim()}
                          >
                            <Zap className="h-3.5 w-3.5" />
                            {isEn ? "Submit Fast" : "Chốt ngay"}
                          </Button>
                        </div>
                      )}
                    </form>
                  </div>
                </div>
              )}

              {/* LEVEL 4: SHORT SENTENCE PRODUCTION */}
              {activeLevel === 4 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      <Pencil className="h-3.5 w-3.5" />
                      {isEn
                        ? "Level 4 · Short Sentence Production"
                        : "Cấp 4 · Tự đặt câu ngắn"}
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-2 dark:border-emerald-900/70 dark:bg-emerald-950/30">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                          {currentCard.term}
                        </h2>
                        <button
                          type="button"
                          onClick={() =>
                            playCardPronunciation(
                              currentCard.term,
                              currentCard.audio_url,
                              "en-GB"
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-emerald-700 shadow-2xs dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                          UK
                        </button>
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                        {currentCard.definition_vi}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {isEn
                          ? `Write 1 short English sentence (>= 5 words) using "${currentCard.term}".`
                          : `Đặt 1 câu tiếng Anh ngắn (tối thiểu 5 từ) có chứa "${currentCard.term}".`}
                      </p>
                    </div>

                    <form onSubmit={handleSentenceSubmit} className="space-y-3">
                      <textarea
                        rows={2}
                        autoFocus
                        value={sentenceInput}
                        disabled={Boolean(feedback)}
                        onChange={(e) => setSentenceInput(e.target.value)}
                        placeholder={
                          isEn
                            ? `e.g. Cities can ${currentCard.term} traffic delays by expanding metro lines.`
                            : `VD: Cities can ${currentCard.term} traffic delays by expanding metro lines.`
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                      {!feedback && (
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => submitReviewOutcome({ isCorrect: false })}
                          >
                            {isEn ? "Skip & review later" : "Chưa đặt được"}
                          </Button>
                          <Button
                            type="submit"
                            size="sm"
                            disabled={!sentenceInput.trim()}
                          >
                            {isEn ? "Check Sentence" : "Kiểm tra câu"}
                          </Button>
                        </div>
                      )}
                    </form>

                    {feedback && feedback.isCorrect && (
                      <div className="space-y-2">
                        {!sentenceAiFeedback ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={loadingSentenceAi}
                            onClick={() => void handleAskOnieSentenceFeedback()}
                          >
                            {loadingSentenceAi ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                            )}
                            {isEn
                              ? "Ask Onie for Band 7.5+ feedback"
                              : "Nhờ Onie góp ý câu này (Band 7.5+)"}
                          </Button>
                        ) : (
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs space-y-1.5 dark:border-emerald-900 dark:bg-emerald-950/40">
                            <p className="font-bold text-emerald-800 dark:text-emerald-300">
                              {isEn ? "Onie's Sentence Tip" : "Góp ý từ Onie"}
                            </p>
                            <p className="text-slate-800 dark:text-slate-200">
                              {sentenceAiFeedback.feedbackVi}
                            </p>
                            <p className="rounded-lg bg-white/80 p-2 font-semibold italic text-slate-900 dark:bg-slate-900 dark:text-white">
                              “{sentenceAiFeedback.upgradeSentence}”
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Answer Feedback Banner + Next Button */}
              {feedback && (
                <div
                  className={`rounded-xl border p-4 text-xs space-y-2 ${
                    feedback.isCorrect
                      ? "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100"
                      : "border-rose-200 bg-rose-50 text-rose-950 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold flex items-center gap-1.5">
                      {feedback.isCorrect ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                      )}
                      {feedback.message}
                    </p>
                    <div className="flex items-center gap-1.5">
                      {feedback.isCorrect &&
                        feedback.nextMasteryLevel &&
                        feedback.nextMasteryLevel > feedback.exerciseLevel && (
                          <Badge variant="amber">
                            {isEn
                              ? `Unlocked Lv ${feedback.nextMasteryLevel}!`
                              : `Lên Cấp ${feedback.nextMasteryLevel}!`}
                          </Badge>
                        )}
                      <Badge variant={feedback.isCorrect ? "default" : "secondary"}>
                        +{feedback.xpAwarded} XP
                      </Badge>
                    </div>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">
                    <strong>{currentCard.term}</strong>{" "}
                    {currentCard.phonetic && (
                      <span className="font-mono text-emerald-700 dark:text-emerald-400">
                        {currentCard.phonetic}
                      </span>
                    )}{" "}
                    — {currentCard.definition_vi}
                  </p>
                  {currentCard.example_sentence && (
                    <p className="italic opacity-90">
                      “{currentCard.example_sentence.split("\n\n— ")[0]}”
                    </p>
                  )}
                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    {feedback.isCorrect &&
                      feedback.nextMasteryLevel &&
                      feedback.nextMasteryLevel > feedback.exerciseLevel && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const targetLvl = feedback.nextMasteryLevel!;
                            setLevelOverride(targetLvl);
                            setFeedback(null);
                            setClozeInput("");
                            setClozeHintShown(false);
                            setSpeedInput("");
                            setSpeedElapsedMs(0);
                            setSentenceInput("");
                            setSentenceAiFeedback(null);
                            setActionError("");
                            cardShownAtRef.current = Date.now();
                          }}
                          className="border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                        >
                          {isEn
                            ? `Try Level ${feedback.nextMasteryLevel} Now →`
                            : `Luyện ngay Cấp ${feedback.nextMasteryLevel} →`}
                        </Button>
                      )}
                    <Button type="button" size="sm" onClick={advanceToNextCard}>
                      {sessionIdx + 1 < sessionQueue.length
                        ? isEn
                          ? "Next Card →"
                          : "Thẻ tiếp theo →"
                        : isEn
                        ? "Finish Session"
                        : "Hoàn thành phiên sạc"}
                    </Button>
                  </div>
                </div>
              )}

              {/* Keyword Method Rescue Strip (always accessible + auto-opens on wrong answer) */}
              <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setKeywordOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 hover:text-amber-800 dark:text-amber-400 cursor-pointer"
                >
                  <Lightbulb className="h-4 w-4" />
                  {keywordOpen
                    ? isEn
                      ? "Hide Keyword Rescue"
                      : "Thu gọn Mẹo nhớ Keyword"
                    : isEn
                    ? "Keyword Memory Rescue"
                    : "Mẹo nhớ Keyword"}
                  {currentCardLeech && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                      {isEn ? "Leech" : "Từ cứng đầu"}
                    </span>
                  )}
                </button>

                {keywordOpen && (
                  <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/25">
                    {currentCard.keyword_cue || currentCard.keyword_story ? (
                      <div className="space-y-1.5">
                        <p className="font-extrabold text-amber-900 dark:text-amber-200">
                          {isEn ? "Onie Keyword Cue:" : "Từ khóa âm thanh từ Onie:"}{" "}
                          <span className="text-emerald-800 dark:text-emerald-300">
                            {currentCard.keyword_cue}
                          </span>
                        </p>
                        <p className="leading-relaxed text-slate-700 dark:text-slate-300">
                          {currentCard.keyword_story}
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-slate-600 dark:text-slate-300">
                          {isEn
                            ? "Let Onie create a vivid sound-alike story (cached free forever after first run)."
                            : "Nhờ Onie tạo câu chuyện liên tưởng âm thanh tiếng Việt (tự lưu để lần sau xem miễn phí)."}
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={loadingKeyword}
                          onClick={() => void handleRequestKeywordAi()}
                        >
                          {loadingKeyword ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                          )}
                          {isEn ? "Ask Onie for Keyword Cue" : "Nhờ Onie gợi ý Keyword"}
                        </Button>
                      </div>
                    )}

                    <form onSubmit={handleSaveUserMnemonic} className="space-y-2 pt-2 border-t border-amber-200/70 dark:border-amber-900/50">
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        {isEn ? "Your personal mnemonic note" : "Mẹo nhớ tự ghi của riêng bạn"}
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          maxLength={400}
                          value={mnemonicDraft}
                          onChange={(e) => {
                            setMnemonicDraft(e.target.value);
                            if (mnemonicSavedMsg) setMnemonicSavedMsg("");
                          }}
                          placeholder={
                            isEn
                              ? "Write your own funny image or hook..."
                              : "Ghi câu liên tưởng theo cách riêng của bạn..."
                          }
                          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                        <Button type="submit" size="sm" variant="outline" disabled={savingMnemonic}>
                          {savingMnemonic ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : isEn ? (
                            "Save"
                          ) : (
                            "Lưu mẹo"
                          )}
                        </Button>
                      </div>
                      {mnemonicSavedMsg && (
                        <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          {mnemonicSavedMsg}
                        </p>
                      )}
                    </form>
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: LẬT THẺ 3D (SPACE TO FLIP + 1-4 FSRS RATING)               */}
      {/* ================================================================= */}
      {activeTab === "flip" && (
        <div className="space-y-4">
          {/* Compact HUD + Deck Picker */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                <Flame className="h-3.5 w-3.5 text-amber-500" />
                {stats.current_streak} {isEn ? "days" : "ngày"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />+{sessionXp} XP
              </span>
              {sets.length > 0 && (
                <select
                  aria-label={isEn ? "Select deck" : "Chọn bộ thẻ"}
                  value={selectedSetId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedSetId(nextId);
                    const nextPool =
                      nextId === "all"
                        ? cardsWithEnergy
                        : cardsWithEnergy.filter((item) => item.card.set_id === nextId);
                    if (nextPool.length > 0) {
                      startSession(
                        buildMicroSessionQueue(nextPool, false, SESSION_TARGET_SIZE),
                        "flip"
                      );
                    }
                  }}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="all">
                    {isEn ? `All decks (${cards.length})` : `Tất cả bộ thẻ (${cards.length})`}
                  </option>
                  {sets.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => updateAudioSettings({ autoPlay: !audioSettings.autoPlay })}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                  audioSettings.autoPlay
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                    : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                <Volume2 className="h-3.5 w-3.5" />
                {isEn
                  ? `Auto: ${audioSettings.autoPlay ? "On" : "Off"}`
                  : `Tự đọc: ${audioSettings.autoPlay ? "Bật" : "Tắt"}`}
              </button>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => updateAudioSettings({ accent: "en-GB" })}
                  className={`rounded-lg px-2 py-0.5 cursor-pointer ${
                    audioSettings.accent === "en-GB"
                      ? "bg-emerald-600 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  UK
                </button>
                <button
                  type="button"
                  onClick={() => updateAudioSettings({ accent: "en-US" })}
                  className={`rounded-lg px-2 py-0.5 cursor-pointer ${
                    audioSettings.accent === "en-US"
                      ? "bg-emerald-600 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  US
                </button>
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => updateAudioSettings({ rate: 0.8 })}
                  className={`rounded-lg px-2 py-0.5 cursor-pointer ${
                    audioSettings.rate === 0.8
                      ? "bg-emerald-600 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  0.8x
                </button>
                <button
                  type="button"
                  onClick={() => updateAudioSettings({ rate: 1 })}
                  className={`rounded-lg px-2 py-0.5 cursor-pointer ${
                    audioSettings.rate === 1
                      ? "bg-emerald-600 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  1x
                </button>
              </div>
              {sessionQueue.length > 0 && !sessionDone && (
                <span className="text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
                  {Math.min(sessionIdx + 1, sessionQueue.length)} / {sessionQueue.length}
                </span>
              )}
              <button
                type="button"
                onClick={toggleSound}
                aria-label={soundEnabled ? (isEn ? "Mute sounds" : "Tắt âm thanh") : (isEn ? "Enable sounds" : "Bật âm thanh")}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {cards.length === 0 ? (
            <Card className="p-8 text-center space-y-3">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {isEn ? "No flashcards to flip yet." : "Chưa có thẻ từ vựng nào để lật."}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? "Import a Cambridge 21 topic pack from the Vault tab or add your first card."
                  : "Vào tab Kho từ để nạp nhanh chùm 10–15 từ Cambridge 21 hoặc tự thêm thẻ đầu tiên."}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button type="button" size="sm" onClick={() => setActiveTab("vault")}>
                  <BookOpen className="h-4 w-4" />
                  {isEn ? "Import Cam 21 Pack" : "Nạp bộ từ Cam 21"}
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => openAddFlashcardModal("")}>
                  <BookmarkPlus className="h-4 w-4" />
                  {isEn ? "Add Card" : "Thêm thẻ mới"}
                </Button>
              </div>
            </Card>
          ) : !currentCard && !sessionDone && flipFilter !== "all" ? (
            <Card className="mx-auto max-w-2xl p-6 sm:p-8 text-center space-y-4 border-slate-200 dark:border-slate-800">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {flipFilter === "starred"
                  ? isEn
                    ? "No starred cards in this deck yet."
                    : "Chưa có thẻ nào được gắn sao ⭐ trong bộ này."
                  : isEn
                  ? "Great! No weak cards (<50% energy) right now."
                  : "Tuyệt vời! Hiện không có từ yếu (<50% pin nhớ) nào trong bộ này."}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {flipFilter === "starred"
                  ? isEn
                    ? "Press F or click the star icon on any card to pin priority IELTS words."
                    : "Nhấn phím F hoặc bấm biểu tượng ⭐ trên thẻ bất kỳ để đánh dấu từ tủ cần ôn."
                  : isEn
                  ? "Switch back to All Cards to continue reviewing."
                  : "Chuyển lại sang Tất cả thẻ để tiếp tục ôn tập."}
              </p>
              <Button type="button" size="sm" onClick={() => applyFlipFilter("all")}>
                {isEn ? "Show All Cards" : "Xem tất cả thẻ"}
              </Button>
            </Card>
          ) : sessionDone || !currentCard ? (
            <Card className="mx-auto max-w-2xl p-6 sm:p-8 text-center space-y-5 border-emerald-200 dark:border-emerald-900">
              <div className="mx-auto h-20 w-20 overflow-hidden rounded-3xl border border-emerald-200 bg-emerald-50/60 p-1.5 dark:border-emerald-800 dark:bg-emerald-950/40">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/mascot/celebrate.webp?v=4"
                  alt="Onie celebrating"
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                  {isEn ? "3D Flip Session Complete!" : "Hoàn thành lượt lật thẻ 3D!"}
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  {isEn
                    ? `Reviewed ${sessionAnswered} cards · Earned +${sessionXp} XP`
                    : `Đã ôn ${sessionAnswered} thẻ theo lịch FSRS · Cộng +${sessionXp} XP`}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5">
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    startSession(
                      buildMicroSessionQueue(deckScopedCards, true, SESSION_TARGET_SIZE),
                      "flip"
                    )
                  }
                >
                  <RotateCw className="h-4 w-4" />
                  {isEn ? "Flip Another Round" : "Lật thêm 1 lượt"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    startSession(
                      buildMicroSessionQueue(deckScopedCards, true, SESSION_TARGET_SIZE),
                      "charge"
                    )
                  }
                >
                  <Zap className="h-4 w-4 text-emerald-600" />
                  {isEn ? "Switch to 4-Level Charge" : "Sang Phòng Sạc 4 Cấp"}
                </Button>
              </div>
            </Card>
          ) : (
            <div className="mx-auto max-w-2xl space-y-4">
              {/* Flip Toolbar: Quick Filter + Reverse Mode + Shuffle + Hands-Free + Undo */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 font-bold dark:border-slate-700 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => applyFlipFilter("all")}
                        className={`rounded-lg px-2.5 py-1 cursor-pointer ${
                          flipFilter === "all"
                            ? "bg-emerald-600 text-white"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {isEn ? "All" : "Tất cả"}
                      </button>
                      <button
                        type="button"
                        onClick={() => applyFlipFilter("weak")}
                        className={`rounded-lg px-2.5 py-1 cursor-pointer ${
                          flipFilter === "weak"
                            ? "bg-rose-600 text-white"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {isEn
                          ? `Weak (${weakFlipCards.length})`
                          : `Từ yếu (${weakFlipCards.length})`}
                      </button>
                      <button
                        type="button"
                        onClick={() => applyFlipFilter("starred")}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 cursor-pointer ${
                          flipFilter === "starred"
                            ? "bg-amber-500 text-white"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        <Star className="h-3 w-3" />
                        {starredFlipCards.length}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCardFlipped(false);
                        setReverseSides((v) => !v);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 font-bold transition cursor-pointer ${
                        reverseSides
                          ? "border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "border-slate-200 bg-white text-slate-600 hover:border-emerald-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      }`}
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      {reverseSides
                        ? isEn
                          ? "VI → EN"
                          : "Việt → Anh"
                        : isEn
                        ? "EN → VI"
                        : "Anh → Việt"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setHandsFree((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 font-bold transition cursor-pointer ${
                        handsFree
                          ? "border-sky-400 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
                          : "border-slate-200 bg-white text-slate-600 hover:border-sky-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      }`}
                    >
                      {handsFree ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Headphones className="h-3.5 w-3.5" />
                      )}
                      {handsFree
                        ? isEn
                          ? "Hands-free ON"
                          : "Đang chạy rảnh tay"
                        : isEn
                        ? "Hands-free (H)"
                        : "Rảnh tay (H)"}
                    </button>
                    <button
                      type="button"
                      onClick={shuffleCurrentQueue}
                      disabled={sessionQueue.length <= 1}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-600 transition hover:border-emerald-300 hover:text-emerald-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                      {isEn ? "Shuffle" : "Trộn"}
                    </button>
                    {flipUndo && (
                      <button
                        type="button"
                        onClick={handleUndoFlipRating}
                        className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 font-bold text-amber-800 transition hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300 cursor-pointer"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        {isEn ? "Undo (Z)" : "Hoàn tác (Z)"}
                      </button>
                    )}
                  </div>
                  <span className="font-bold tabular-nums text-slate-500 dark:text-slate-400">
                    {Math.round(((sessionIdx + 1) / Math.max(1, sessionQueue.length)) * 100)}%
                  </span>
                </div>
                {undoToast && (
                  <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                    {undoToast}
                  </p>
                )}
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{
                      width: `${Math.min(
                        100,
                        ((sessionIdx + 1) / Math.max(1, sessionQueue.length)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>

              {/* 3D Flip Card Stage (supports click, Spacebar, and mobile swipe left/right) */}
              <div style={{ perspective: "1200px" }} className="w-full">
                <div
                  role="button"
                  tabIndex={0}
                  aria-pressed={cardFlipped}
                  aria-label={
                    cardFlipped
                      ? isEn
                        ? "Card back — press Space to flip to front"
                        : "Mặt sau thẻ — nhấn Space để lật về mặt trước"
                      : isEn
                      ? "Card front — press Space or click to flip"
                      : "Mặt trước thẻ — nhấn Space hoặc bấm vào thẻ để lật"
                  }
                  onClick={() => setCardFlipped((v) => !v)}
                  onTouchStart={(e) => {
                    const touch = e.touches[0];
                    if (touch) {
                      flipTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
                    }
                  }}
                  onTouchEnd={(e) => {
                    const start = flipTouchStartRef.current;
                    flipTouchStartRef.current = null;
                    const touch = e.changedTouches[0];
                    if (!start || !touch) return;
                    const dx = touch.clientX - start.x;
                    const dy = touch.clientY - start.y;
                    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                      if (dx < 0) advanceToNextCard();
                      else goToPrevCard();
                    }
                  }}
                  style={{
                    transformStyle: "preserve-3d",
                    transition: "transform 0.52s cubic-bezier(0.22, 1, 0.36, 1)",
                    transform: cardFlipped ? "rotateY(180deg)" : "rotateY(0deg)",
                  }}
                  className="grid relative min-h-[300px] sm:min-h-[350px] w-full cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-3xl"
                >
                  {/* FRONT FACE */}
                  <div
                    aria-hidden={cardFlipped}
                    style={{
                      gridArea: "1 / 1",
                      backfaceVisibility: "hidden",
                      WebkitBackfaceVisibility: "hidden",
                    }}
                    className={`relative flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 shadow-xs dark:border-slate-800 dark:bg-slate-900 ${
                      cardFlipped ? "pointer-events-none" : ""
                    }`}
                  >
                    <div
                      className="flex items-center justify-between gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        {currentCard.part_of_speech && (
                          <Badge variant="secondary">{currentCard.part_of_speech}</Badge>
                        )}
                        {currentCard.source_ref && (
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {formatCompactSourceRef(currentCard.source_ref)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleStarCard(currentCard.id)}
                          aria-label={
                            starredSet.has(currentCard.id)
                              ? isEn
                                ? "Remove star"
                                : "Bỏ gắn sao"
                              : isEn
                              ? "Star priority word"
                              : "Gắn sao từ ưu tiên"
                          }
                          aria-pressed={starredSet.has(currentCard.id)}
                          className={`inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-full border transition cursor-pointer ${
                            starredSet.has(currentCard.id)
                              ? "border-amber-300 bg-amber-50 text-amber-500 dark:border-amber-700 dark:bg-amber-950/60"
                              : "border-slate-200 bg-white text-slate-400 hover:text-amber-500 dark:border-slate-700 dark:bg-slate-900"
                          }`}
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${
                              starredSet.has(currentCard.id) ? "fill-amber-400" : ""
                            }`}
                          />
                        </button>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            currentCardEnergyStatus === "critical"
                              ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                              : currentCardEnergyStatus === "fading"
                              ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                              : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          }`}
                        >
                          {Math.round(currentCardEnergy)}% {isEn ? "energy" : "pin nhớ"}
                        </span>
                      </div>
                    </div>

                    <div className="my-auto flex flex-col items-center justify-center py-4 text-center space-y-3">
                      {reverseSides ? (
                        <>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                            {isEn ? "Recall the English word" : "Đoán từ tiếng Anh tương ứng"}
                          </span>
                          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                            {currentCard.definition_vi}
                          </h2>
                          {currentCard.definition_en && (
                            <p className="rounded-full border border-emerald-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 dark:border-emerald-800 dark:bg-slate-950 dark:text-slate-300">
                              {currentCard.definition_en}
                            </p>
                          )}
                        </>
                      ) : (
                        <>
                          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                            {currentCard.term}
                          </h2>
                          <div
                            className="flex items-center justify-center gap-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {currentCard.phonetic && (
                              <span className="font-mono text-base text-emerald-700 dark:text-emerald-400">
                                {currentCard.phonetic}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                playCardPronunciation(
                                  currentCard.term,
                                  currentCard.audio_url
                                )
                              }
                              aria-label={isEn ? "Pronounce word" : "Phát âm từ"}
                              className="inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-full border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-950 dark:text-emerald-300 cursor-pointer"
                            >
                              <Volume2 className="h-4 w-4" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center justify-center gap-1.5 border-t border-dashed border-emerald-200/80 pt-3 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <RotateCw className="h-3.5 w-3.5 text-emerald-600" />
                      {isEn ? "Click card or press" : "Bấm thẻ hoặc nhấn"}
                      <kbd className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700 shadow-2xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        Space
                      </kbd>
                      {reverseSides
                        ? isEn
                          ? "to reveal answer"
                          : "để xem đáp án tiếng Anh"
                        : isEn
                        ? "to flip"
                        : "để lật xem nghĩa"}
                    </div>
                  </div>

                  {/* BACK FACE */}
                  <div
                    aria-hidden={!cardFlipped}
                    style={{
                      gridArea: "1 / 1",
                      backfaceVisibility: "hidden",
                      WebkitBackfaceVisibility: "hidden",
                      transform: "rotateY(180deg)",
                    }}
                    className={`relative flex flex-col justify-between rounded-3xl border border-emerald-400/70 bg-white p-5 sm:p-8 shadow-sm dark:border-emerald-700/70 dark:bg-slate-900 ${
                      !cardFlipped ? "pointer-events-none" : ""
                    }`}
                  >
                    <div
                      className="flex items-center justify-between gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {currentCard.term}
                        </span>
                        {currentCard.phonetic && (
                          <span className="font-mono text-xs text-emerald-700 dark:text-emerald-400">
                            {currentCard.phonetic}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleStarCard(currentCard.id)}
                          aria-label={
                            starredSet.has(currentCard.id)
                              ? isEn
                                ? "Remove star"
                                : "Bỏ gắn sao"
                              : isEn
                              ? "Star priority word"
                              : "Gắn sao từ ưu tiên"
                          }
                          aria-pressed={starredSet.has(currentCard.id)}
                          className={`inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-full border transition cursor-pointer ${
                            starredSet.has(currentCard.id)
                              ? "border-amber-300 bg-amber-50 text-amber-500 dark:border-amber-700 dark:bg-amber-950/60"
                              : "border-slate-200 bg-white text-slate-400 hover:text-amber-500 dark:border-slate-700 dark:bg-slate-900"
                          }`}
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${
                              starredSet.has(currentCard.id) ? "fill-amber-400" : ""
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            playCardPronunciation(
                              currentCard.term,
                              currentCard.audio_url
                            )
                          }
                          aria-label={isEn ? "Pronounce word" : "Phát âm từ"}
                          className="inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-full border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-950 dark:text-emerald-300 cursor-pointer"
                        >
                          <Volume2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="my-auto space-y-3 overflow-y-auto py-3 text-center">
                      {reverseSides ? (
                        <>
                          <p className="text-2xl sm:text-3xl font-extrabold text-emerald-800 dark:text-emerald-300">
                            {currentCard.term}
                          </p>
                          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                            {currentCard.definition_vi}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-xl sm:text-2xl font-extrabold text-emerald-800 dark:text-emerald-300">
                            {currentCard.definition_vi}
                          </p>
                          {currentCard.definition_en && (
                            <p className="inline-flex flex-wrap justify-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                              <span className="rounded-full border border-emerald-200 bg-white px-3 py-1 dark:border-emerald-800 dark:bg-slate-950">
                                {currentCard.definition_en}
                              </span>
                            </p>
                          )}
                        </>
                      )}
                      {currentCard.example_sentence && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mx-auto max-w-lg rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-2.5 text-left space-y-1.5 dark:border-slate-800 dark:bg-slate-950/70"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                              {isEn ? "Example" : "Câu ví dụ"}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void playVocabAudio(
                                  currentCard.example_sentence.split("\n\n— ")[0]
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 cursor-pointer"
                            >
                              <Volume2 className="h-3 w-3" />
                              {isEn ? "Listen (E)" : "Nghe câu (E)"}
                            </button>
                          </div>
                          <p className="text-xs sm:text-sm italic leading-relaxed text-slate-700 dark:text-slate-300">
                            “{currentCard.example_sentence.split("\n\n— ")[0]}”
                          </p>
                        </div>
                      )}
                      {(currentCard.user_mnemonic || currentCard.keyword_story) && (
                        <p className="mx-auto max-w-lg rounded-xl bg-amber-50 px-3 py-2 text-left text-xs text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                          💡 {currentCard.user_mnemonic || currentCard.keyword_story}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-center gap-1.5 border-t border-dashed border-emerald-200/80 pt-3 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      {isEn ? "Press 1–4 to rate FSRS or" : "Nhấn 1–4 để chấm FSRS hoặc"}
                      <kbd className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700 shadow-2xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        Space
                      </kbd>
                      {isEn ? "to flip back" : "để lật lại"}
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick Prev / Flip / Next Navigation Bar */}
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={sessionIdx <= 0}
                  onClick={goToPrevCard}
                  aria-label={isEn ? "Previous card" : "Thẻ trước"}
                  className="inline-flex h-11 items-center gap-1 rounded-2xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 transition hover:border-emerald-400 hover:text-emerald-700 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span className="hidden sm:inline">{isEn ? "Prev" : "Trước"}</span>
                  <kbd className="hidden sm:inline rounded border border-slate-300 bg-slate-50 px-1 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                    ←
                  </kbd>
                </button>

                {!cardFlipped ? (
                  <Button
                    type="button"
                    size="lg"
                    onClick={() => setCardFlipped(true)}
                    className="flex-1 sm:max-w-[280px]"
                  >
                    <RotateCw className="h-4 w-4" />
                    {isEn ? "Flip Card (Space)" : "Lật thẻ (Space)"}
                  </Button>
                ) : (
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                    {sessionIdx + 1} / {sessionQueue.length}
                  </span>
                )}

                <button
                  type="button"
                  onClick={advanceToNextCard}
                  aria-label={isEn ? "Next card" : "Thẻ tiếp theo"}
                  className="inline-flex h-11 items-center gap-1 rounded-2xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 transition hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                >
                  <kbd className="hidden sm:inline rounded border border-slate-300 bg-slate-50 px-1 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                    →
                  </kbd>
                  <span className="hidden sm:inline">{isEn ? "Next" : "Tiếp"}</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {/* FSRS 4-Level Rating Controls (shown once flipped) */}
              {cardFlipped && (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {(
                    [
                      {
                        rating: 1 as VocabFsrsRating,
                        key: "1",
                        vi: "Quên",
                        en: "Again",
                        subVi: "Ôn lại ngay",
                        subEn: "Retry now",
                        cls: "border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200",
                      },
                      {
                        rating: 2 as VocabFsrsRating,
                        key: "2",
                        vi: "Khó",
                        en: "Hard",
                        subVi: "Nhắc sớm",
                        subEn: "Soon",
                        cls: "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
                      },
                      {
                        rating: 3 as VocabFsrsRating,
                        key: "3",
                        vi: "Tốt",
                        en: "Good",
                        subVi: "Đúng nhịp",
                        subEn: "On track",
                        cls: "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
                      },
                      {
                        rating: 4 as VocabFsrsRating,
                        key: "4",
                        vi: "Dễ",
                        en: "Easy",
                        subVi: "Giãn lịch dài",
                        subEn: "Longer",
                        cls: "border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.rating}
                      type="button"
                      onClick={() =>
                        submitReviewOutcome({
                          isCorrect: opt.rating >= 2,
                          explicitRating: opt.rating,
                          autoAdvance: true,
                        })
                      }
                      className={`flex min-h-[56px] flex-col items-center justify-center rounded-2xl border px-3 py-2.5 text-center transition cursor-pointer ${opt.cls}`}
                    >
                      <span className="flex items-center gap-1.5 text-sm font-extrabold">
                        <kbd className="rounded border border-current/30 bg-white/70 px-1.5 py-0.5 font-mono text-[10px] dark:bg-slate-900/50">
                          {opt.key}
                        </kbd>
                        {isEn ? opt.en : opt.vi}
                      </span>
                      <span className="mt-0.5 text-[11px] font-semibold opacity-85">
                        {flipIntervalPreviews?.[opt.rating] ??
                          (isEn ? opt.subEn : opt.subVi)}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Keyboard Shortcuts Footer (desktop) & Touch Hint (mobile) */}
              <p className="flex sm:hidden items-center justify-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {isEn
                  ? "Tap card to flip · Swipe left/right to navigate"
                  : "Chạm thẻ để lật · Vuốt trái/phải để chuyển thẻ"}
              </p>
              <div className="hidden sm:flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                    Space
                  </kbd>{" "}
                  {isEn ? "Flip" : "Lật thẻ"}
                </span>
                <span>
                  <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                    ←
                  </kbd>
                  <kbd className="ml-0.5 rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                    →
                  </kbd>{" "}
                  {isEn ? "Prev/Next" : "Chuyển thẻ"}
                </span>
                <span>
                  <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                    A
                  </kbd>{" "}
                  {isEn ? "Word" : "Đọc từ"}
                </span>
                <span>
                  <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                    E
                  </kbd>{" "}
                  {isEn ? "Sentence" : "Đọc ví dụ"}
                </span>
                <span>
                  <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                    R
                  </kbd>{" "}
                  {isEn ? "Reverse" : "Đảo mặt"}
                </span>
                <span>
                  <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                    F
                  </kbd>{" "}
                  {isEn ? "Star" : "Gắn sao"}
                </span>
                <span>
                  <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                    H
                  </kbd>{" "}
                  {isEn ? "Hands-free" : "Rảnh tay"}
                </span>
                <span>
                  <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                    Z
                  </kbd>{" "}
                  {isEn ? "Undo" : "Hoàn tác"}
                </span>
                <span>
                  <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                    1–4
                  </kbd>{" "}
                  {isEn ? "Rate FSRS" : "Chấm nhớ"}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: KHO TỪ & NĂNG LƯỢNG                                         */}
      {/* ================================================================= */}
      {activeTab === "vault" && (
        <div className="space-y-5">
          {/* Curated Cambridge 21 Vocabulary Import Panel */}
          <Card className="p-4 sm:p-5 border-emerald-200/80 bg-gradient-to-br from-emerald-50/40 via-white to-white dark:border-emerald-900/60 dark:from-emerald-950/20 dark:via-slate-900 dark:to-slate-900 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  <BookOpen className="h-3.5 w-3.5" />
                  {isEn
                    ? `Cambridge 21 Reading Vocabulary (${totalEntries} words)`
                    : `Kho từ vựng Cambridge 21 · Săn từ cùng Onie (${totalEntries} từ)`}
                </div>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  {isEn
                    ? "Pick a focused 10–15 word topic pack (recommended for FSRS) or import a full 50-word passage."
                    : "Khuyên nạp theo chùm nhỏ 10–15 từ mỗi ngày để giữ nhịp FSRS gọn nhẹ, hoặc nạp cả Passage (50 từ)."}
                </p>
              </div>
              <Link
                href="/vocabulary"
                prefetch={false}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
              >
                {isEn ? "Read Passages" : "Đọc ngữ cảnh bài"}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {importNotice && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                <span className="font-semibold">{importNotice.message}</span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      const targetCards = cardsWithEnergy.filter(
                        (item) => item.card.set_id === importNotice.setId
                      );
                      if (targetCards.length > 0) {
                        startSession(
                          buildMicroSessionQueue(targetCards, false, SESSION_TARGET_SIZE),
                          "flip"
                        );
                      }
                    }}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    {isEn ? "3D Flip Now" : "Lật thẻ 3D ngay"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const targetCards = cardsWithEnergy.filter(
                        (item) => item.card.set_id === importNotice.setId
                      );
                      if (targetCards.length > 0) {
                        startSession(
                          buildMicroSessionQueue(targetCards, false, SESSION_TARGET_SIZE),
                          "charge"
                        );
                      }
                    }}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    {isEn ? "4-Level Charge" : "Sạc 4 cấp"}
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {isEn ? "Recommended Topic Packs (10–15 words)" : "Chùm nhỏ theo chủ đề (10–15 từ · Khuyên dùng)"}
              </p>
              <div className="flex flex-wrap gap-2">
                {CAM21_TOPIC_DECKS.map((deck) => (
                  <button
                    key={deck.id}
                    type="button"
                    disabled={Boolean(importingDeckId)}
                    onClick={() => void handleImportCuratedDeck(deck.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50/70 hover:text-emerald-800 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-emerald-700 cursor-pointer"
                  >
                    {importingDeckId === deck.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                    ) : (
                      <BookmarkPlus className="h-3.5 w-3.5 text-emerald-600" />
                    )}
                    {isEn ? deck.titleEn : deck.titleVi}
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {deck.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {isEn ? "Full Passages (50 words each)" : "Trọn bài theo Passage (50 từ / bài)"}
              </p>
              <div className="flex flex-wrap gap-2">
                {CAM21_PASSAGE_DECKS.map((deck) => (
                  <button
                    key={deck.id}
                    type="button"
                    disabled={Boolean(importingDeckId)}
                    onClick={() => void handleImportCuratedDeck(deck.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50/70 hover:text-emerald-800 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:border-emerald-700 cursor-pointer"
                  >
                    {importingDeckId === deck.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                    ) : (
                      <BookmarkPlus className="h-3.5 w-3.5 text-emerald-600" />
                    )}
                    {deck.title}
                    <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                      {deck.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {/* 3 Energy Stat Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() =>
                setEnergyFilter((prev) => (prev === "critical" ? "all" : "critical"))
              }
              className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
                energyFilter === "critical"
                  ? "border-rose-500 bg-rose-50 ring-1 ring-rose-500/30 dark:bg-rose-950/50"
                  : "border-slate-200 bg-white hover:border-rose-300 dark:border-slate-800 dark:bg-slate-900"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                  <BatteryLow className="h-4 w-4" />
                  {isEn ? "Forgetting Alert (<40%)" : "Báo động quên (<40%)"}
                </span>
                <span className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                  {energyStats.critical}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {isEn ? "Needs urgent recharge today" : "Cần giải cứu sạc lại ngay hôm nay"}
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setEnergyFilter((prev) => (prev === "fading" ? "all" : "fading"))
              }
              className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
                energyFilter === "fading"
                  ? "border-amber-500 bg-amber-50 ring-1 ring-amber-500/30 dark:bg-amber-950/50"
                  : "border-slate-200 bg-white hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                  <BatteryMedium className="h-4 w-4" />
                  {isEn ? "Fading Soon (40–74%)" : "Sắp phai (40–74%)"}
                </span>
                <span className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                  {energyStats.fading}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {isEn ? "Ideal window for FSRS consolidation" : "Đúng điểm vàng để ôn củng cố trí nhớ"}
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setEnergyFilter((prev) => (prev === "fresh" ? "all" : "fresh"))
              }
              className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
                energyFilter === "fresh"
                  ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500/30 dark:bg-emerald-950/50"
                  : "border-slate-200 bg-white hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  <BatteryCharging className="h-4 w-4" />
                  {isEn ? "Fresh Memory (>=75%)" : "Đang tươi (>=75%)"}
                </span>
                <span className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                  {energyStats.fresh}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {isEn ? "Locked safely in long-term memory" : "Đang ghi nhớ chắc trong trí nhớ dài hạn"}
              </p>
            </button>
          </div>

          {/* Rescue Banner + Deck Management Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/25">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {energyStats.critical + energyStats.fading > 0
                  ? isEn
                    ? `${energyStats.critical + energyStats.fading} words need recharging!`
                    : `Có ${energyStats.critical + energyStats.fading} từ đang tụt năng lượng cần sạc lại!`
                  : isEn
                  ? "All words look fresh — keep practicing to lock in Level 3!"
                  : "Toàn bộ từ đang khá tươi — sạc thêm để đẩy lên Cấp 4 nhé!"}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {isEn
                  ? "VocabLoop prioritizes your lowest-energy and stubborn words automatically."
                  : "VocabLoop tự ưu tiên các từ báo động quên và từ cứng đầu lên đầu phiên sạc."}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={deckScopedCards.length === 0}
              onClick={() =>
                startSession(
                  buildMicroSessionQueue(deckScopedCards, true, SESSION_TARGET_SIZE)
                )
              }
            >
              <Zap className="h-4 w-4" />
              {isEn ? "Rescue Fading Words" : "Giải cứu từ sắp quên"}
            </Button>
          </div>

          {/* Deck Pills + Leech Filter + Search + New Deck */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedSetId("all")}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
                  selectedSetId === "all"
                    ? "bg-emerald-600 text-white"
                    : "border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                }`}
              >
                {isEn ? `All Decks (${cards.length})` : `Tất cả bộ (${cards.length})`}
              </button>
              {sets.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSetId(s.id)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
                    selectedSetId === s.id
                      ? "bg-emerald-600 text-white"
                      : "border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  {s.title}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  setEnergyFilter((prev) => (prev === "leech" ? "all" : "leech"))
                }
                className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer ${
                  energyFilter === "leech"
                    ? "bg-rose-600 text-white"
                    : "border border-rose-200 bg-rose-50/70 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {isEn
                  ? `Stubborn (${energyStats.leech})`
                  : `Từ cứng đầu (${energyStats.leech})`}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isEn ? "Search word..." : "Tìm từ vựng..."}
                  className="h-9 rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setActionError("");
                  setSetTitleDraft("");
                  setSetModalMode("create");
                }}
              >
                <FolderPlus className="h-4 w-4 text-emerald-600" />
                {isEn ? "New Deck" : "Tạo bộ thẻ"}
              </Button>
            </div>
          </div>

          {/* Selected Deck Rename / Delete Strip */}
          {activeSet && activeSetIsEditable && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-900 dark:text-white">
                  {activeSet.title}
                </span>
                <Badge variant="secondary">
                  {deckScopedCards.length} {isEn ? "cards" : "thẻ"}
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActionError("");
                    setSetTitleDraft(activeSet.title);
                    setSetModalMode("rename");
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  {isEn ? "Rename Deck" : "Đổi tên bộ"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteSet(activeSet)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isEn ? "Delete Deck" : "Xóa bộ"}
                </button>
              </div>
            </div>
          )}

          {/* Cards Grid with Live Energy Bars */}
          {filteredVaultCards.length === 0 ? (
            <Card className="p-8 text-center space-y-2">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {deckScopedCards.length === 0
                  ? isEn
                    ? "No flashcards in this deck yet."
                    : "Chưa có thẻ từ vựng nào trong bộ này."
                  : isEn
                  ? "No cards match this filter."
                  : "Không có từ vựng nào khớp với bộ lọc hiện tại."}
              </p>
              {energyFilter !== "all" || searchQuery ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setEnergyFilter("all");
                    setSearchQuery("");
                  }}
                >
                  {isEn ? "Clear Filters" : "Xóa bộ lọc"}
                </Button>
              ) : (
                <Button type="button" size="sm" onClick={() => openAddFlashcardModal("")}>
                  <BookmarkPlus className="h-4 w-4" />
                  {isEn ? "Add Card" : "Thêm thẻ mới"}
                </Button>
              )}
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredVaultCards.map(({ card, energy, status, leech }) => {
                const cardIsPublic = isPublicCard(card);
                const level = normalizeCardMasteryLevel(card);
                return (
                  <Card key={card.id} className="flex flex-col justify-between p-5">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h2 className="truncate text-lg font-bold text-slate-900 dark:text-white">
                              {card.term}
                            </h2>
                            <Badge variant="secondary" className="text-[10px]">
                              {isEn ? `Lv ${level}` : `Cấp ${level}`}
                            </Badge>
                            {leech && (
                              <Badge
                                variant="amber"
                                className="bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300 text-[10px]"
                              >
                                {isEn ? "Stubborn" : "Cứng đầu"}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                            {card.phonetic} {card.part_of_speech && `· ${card.part_of_speech}`}
                          </p>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              playCardPronunciation(card.term, card.audio_url, "en-GB")
                            }
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800 cursor-pointer"
                            aria-label={isEn ? "Listen" : "Nghe phát âm"}
                          >
                            <Volume2 className="h-4 w-4" />
                          </button>
                          {!cardIsPublic && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(card)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/30 cursor-pointer"
                                aria-label={isEn ? "Edit card" : "Sửa thẻ"}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteCard(card.id)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 cursor-pointer"
                                aria-label={isEn ? "Delete" : "Xóa thẻ"}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Live Memory Energy Bar */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="text-slate-500 dark:text-slate-400">
                            {status === "critical"
                              ? isEn
                                ? "Forgetting Alert"
                                : "Báo động quên"
                              : status === "fading"
                              ? isEn
                                ? "Fading"
                                : "Sắp phai"
                              : isEn
                              ? "Fresh"
                              : "Đang tươi"}
                          </span>
                          <span className="tabular-nums text-slate-700 dark:text-slate-200">
                            {energy}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className={`h-full rounded-full transition-all ${energyBarTone(
                              status
                            )}`}
                            style={{ width: `${Math.max(6, energy)}%` }}
                          />
                        </div>
                      </div>

                      <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                        {card.definition_vi}
                      </p>

                      {card.example_sentence && (
                        <p className="rounded-xl bg-slate-50 p-2.5 text-xs italic text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                          “{card.example_sentence.split("\n\n— ")[0]}”
                        </p>
                      )}

                      {(card.user_mnemonic || card.keyword_cue) && (
                        <p className="flex items-start gap-1.5 rounded-xl bg-amber-50/70 px-2.5 py-2 text-[11px] text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                          <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                          <span>{card.user_mnemonic || card.keyword_cue}</span>
                        </p>
                      )}

                      {card.source_ref && (
                        <p className="truncate text-[11px] text-slate-400">
                          {isEn ? "Source:" : "Nguồn:"} {card.source_ref}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <span className="text-[11px] text-slate-500">
                        {cardIsPublic
                          ? isEn
                            ? "Sample deck"
                            : "Bộ thẻ mẫu"
                          : isEn
                          ? `Reps: ${card.repetitions} · Next: ${card.interval_days}d`
                          : `Lặp: ${card.repetitions} · Chu kỳ: ${card.interval_days}d`}
                      </span>
                      <button
                        type="button"
                        onClick={() => startSession([{ cardId: card.id }])}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 cursor-pointer"
                      >
                        <Play className="h-3 w-3" />
                        {isEn ? "Study This Word" : "Ôn riêng từ này"}
                      </button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODALS: EDIT CARD / CREATE & RENAME DECK / DELETE DECK            */}
      {/* ================================================================= */}
      {editingCard && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-flashcard-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!savingEdit) {
              setEditingCard(null);
              setModalError(null);
            }
          }}
        >
          <div
            ref={editCardDialogRef}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
              <h2
                id="edit-flashcard-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                {isEn ? "Edit Flashcard" : "Chỉnh sửa thẻ Flashcard"}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingCard(null);
                  setModalError(null);
                }}
                aria-label={isEn ? "Close" : "Đóng"}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCardEdit} className="mt-4 space-y-3.5">
              {modalError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300 space-y-2"
                >
                  <p>{modalError.message}</p>
                  {modalError.requiresAuth && (
                    <Link href="/auth?next=/flashcards" className={buttonVariants({ size: "sm" })}>
                      {isEn ? "Sign in now" : "Đăng nhập ngay"}
                    </Link>
                  )}
                </div>
              )}
              <div>
                <label htmlFor="fc-edit-term" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isEn ? "Term" : "Từ vựng"}
                </label>
                <input
                  id="fc-edit-term"
                  type="text"
                  required
                  maxLength={120}
                  value={editTerm}
                  onChange={(e) => {
                    setEditTerm(e.target.value);
                    if (modalError) setModalError(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fc-edit-ipa" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    IPA
                  </label>
                  <input
                    id="fc-edit-ipa"
                    type="text"
                    maxLength={120}
                    value={editPhonetic}
                    onChange={(e) => setEditPhonetic(e.target.value)}
                    placeholder="/.../"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label htmlFor="fc-edit-pos" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isEn ? "Part of speech" : "Từ loại"}
                  </label>
                  <input
                    id="fc-edit-pos"
                    type="text"
                    maxLength={60}
                    value={editPos}
                    onChange={(e) => setEditPos(e.target.value)}
                    placeholder="noun / verb / adj"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="fc-edit-def" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isEn ? "Vietnamese meaning" : "Nghĩa tiếng Việt"}
                </label>
                <input
                  id="fc-edit-def"
                  type="text"
                  required
                  maxLength={400}
                  value={editDefVi}
                  onChange={(e) => {
                    setEditDefVi(e.target.value);
                    if (modalError) setModalError(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label htmlFor="fc-edit-example" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isEn ? "Example sentence" : "Câu ví dụ"}
                </label>
                <textarea
                  id="fc-edit-example"
                  rows={2}
                  maxLength={500}
                  value={editExample}
                  onChange={(e) => setEditExample(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              {userOwnedSets.length > 0 && (
                <div>
                  <label htmlFor="fc-edit-set" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isEn ? "Deck" : "Bộ thẻ"}
                  </label>
                  <select
                    id="fc-edit-set"
                    value={editSetId}
                    onChange={(e) => setEditSetId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {userOwnedSets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditingCard(null);
                    setModalError(null);
                  }}
                >
                  {isEn ? "Cancel" : "Hủy"}
                </Button>
                <Button type="submit" disabled={savingEdit}>
                  {savingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isEn ? "Save Changes" : "Lưu thay đổi"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {setModalMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="deck-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!savingSet) {
              setSetModalMode(null);
              setModalError(null);
            }
          }}
        >
          <div
            ref={deckModalDialogRef}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2
                id="deck-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                {setModalMode === "create"
                  ? isEn
                    ? "Create Flashcard Deck"
                    : "Tạo bộ thẻ mới"
                  : isEn
                  ? "Rename Flashcard Deck"
                  : "Đổi tên bộ thẻ"}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setSetModalMode(null);
                  setModalError(null);
                }}
                aria-label={isEn ? "Close" : "Đóng"}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitSetModal} className="mt-4 space-y-4">
              {modalError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300 space-y-2"
                >
                  <p>{modalError.message}</p>
                  {modalError.requiresAuth && (
                    <Link href="/auth?next=/flashcards" className={buttonVariants({ size: "sm" })}>
                      {isEn ? "Sign in to save deck" : "Đăng nhập để tạo bộ thẻ"}
                    </Link>
                  )}
                </div>
              )}
              <div>
                <label htmlFor="fc-deck-title" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isEn ? "Deck name" : "Tên bộ thẻ"}
                </label>
                <input
                  id="fc-deck-title"
                  ref={deckTitleInputRef}
                  type="text"
                  required
                  maxLength={120}
                  value={setTitleDraft}
                  onChange={(e) => {
                    setSetTitleDraft(e.target.value);
                    if (modalError) setModalError(null);
                  }}
                  placeholder={
                    isEn
                      ? "e.g., Reading Passage 1 Vocabulary"
                      : "VD: Từ vựng IELTS Reading Cam 21"
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setSetModalMode(null);
                    setModalError(null);
                  }}
                >
                  {isEn ? "Cancel" : "Hủy"}
                </Button>
                <Button type="submit" disabled={savingSet || !setTitleDraft.trim()}>
                  {savingSet && <Loader2 className="h-4 w-4 animate-spin" />}
                  {setModalMode === "create"
                    ? isEn
                      ? "Create Deck"
                      : "Tạo bộ thẻ"
                    : isEn
                    ? "Save Name"
                    : "Lưu tên mới"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmDeleteSet && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-deck-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!deletingSet) {
              setConfirmDeleteSet(null);
              setModalError(null);
            }
          }}
        >
          <div
            ref={deleteDeckDialogRef}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="delete-deck-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              {isEn ? "Delete this flashcard deck?" : "Xóa bộ thẻ Flashcard này?"}
            </h2>
            {modalError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
              >
                {modalError.message}
              </div>
            )}
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {isEn
                ? `Deck "${confirmDeleteSet.title}" and all ${cards.filter((c) => c.set_id === confirmDeleteSet.id).length} cards inside it will be permanently deleted.`
                : `Bộ thẻ "${confirmDeleteSet.title}" cùng toàn bộ ${cards.filter((c) => c.set_id === confirmDeleteSet.id).length} thẻ bên trong sẽ bị xóa vĩnh viễn.`}
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button
                ref={deleteDeckCancelBtnRef}
                type="button"
                variant="outline"
                onClick={() => {
                  setConfirmDeleteSet(null);
                  setModalError(null);
                }}
              >
                {isEn ? "Cancel" : "Hủy"}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={deletingSet}
                onClick={() => void handleConfirmDeleteSet()}
              >
                {deletingSet && <Loader2 className="h-4 w-4 animate-spin" />}
                {isEn ? "Delete Deck" : "Xóa vĩnh viễn"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
