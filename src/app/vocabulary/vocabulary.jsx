"use client";
import { useState, useRef, useEffect, useContext, useMemo, createContext } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import {
  BookOpen,
  Bookmark,
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Search,
  X,
  Volume2,
  Layers3,
  LibraryBig,
  Flame,
  Zap,
  BookMarked,
  Lightbulb,
  TrendingUp,
  Check,
  CheckCircle2,
  RotateCcw,
  Shuffle,
  ChartNoAxesColumn,
  ArrowLeftRight,
  Download,
  Sparkles,
  Languages,
  Quote,
  NotebookPen,
  LayoutGrid,
  MousePointerClick,
  Compass,
} from "lucide-react";
import {
  DEFAULT_VOCAB_AUDIO_SETTINGS,
  loadVocabAudioSettings,
  playVocabAudio,
  saveVocabAudioSettings,
  stopVocabAudio,
  subscribeVocabAudioSettings,
} from "@/lib/vocab-audio";
import {
  EMPTY_VOCABULARY_PROGRESS,
  mergeVocabularyProgress,
  sanitizeVocabularyProgress,
} from "@/lib/vocabulary-progress";
import {
  words,
  get,
  labels,
  labelsEn,
  lessons,
  extraTrials,
  subjects,
  frequent,
  decks,
  normal,
  search,
  mix,
  two,
} from "./lessons";
import { testNumbers } from "./catalog";
const Workspace = createContext(null),
  useStudy = () => useContext(Workspace);
const rootPath = "/vocabulary",
  url = (p) => rootPath + (p ? "/" + lessons[p - 1].slug : "");
const NOTEBOOK_VOCABLOOP_TITLE = "Săn từ cùng Onie · Sổ tay";
const paragraphLabel = (w, isEn = false) =>
  w.paragraph === "Mở bài"
    ? isEn
      ? "Introduction"
      : w.paragraph
    : (isEn ? "Paragraph " : "Đoạn ") + w.paragraph;
const posLabel = (pos, isEn = false) =>
  (isEn ? labelsEn[pos] : labels[pos]) ?? pos;
const deckTitle = (d, isEn = false) =>
  isEn ? d.titleEn || d.label || d.title : d.title;
const storeKeyForOwner = (ownerId) =>
  `onielts:vocabulary:cam21-t1:v2:${(ownerId && String(ownerId).trim()) || "guest"}`;
const init = EMPTY_VOCABULARY_PROGRESS;
const load = (ownerId) => {
  try {
    return sanitizeVocabularyProgress(
      JSON.parse(localStorage.getItem(storeKeyForOwner(ownerId)) || "{}"),
    );
  } catch {
    return init;
  }
};
const hasMeaningfulProgress = (s) =>
  s.saved.length > 0 ||
  s.sets.length > 0 ||
  s.known.length > 0 ||
  s.quiz.length > 0 ||
  s.days.length > 0 ||
  s.recent > 0;
function day(offset = 0) {
  let d = new Date();
  d.setDate(d.getDate() - offset);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join("-");
}
function streak(dates) {
  if (!Array.isArray(dates) || dates.length === 0) return 0;
  let n = 0,
    i = dates.includes(day()) ? 0 : 1;
  while (dates.includes(day(i++))) n++;
  return n;
}
const join = (list, id) =>
  list.includes(id) ? list.filter((i) => i !== id) : [...list, id];
/**
 * @param {{
 *   passage: number;
 *   notebook: boolean;
 *   ownerId?: string;
 *   authenticated?: boolean;
 *   initialProgress?: import("@/lib/vocabulary-progress").VocabularyProgressSnapshot | null;
 * }} props
 */
export default function Vocabulary({
  passage: p,
  notebook: vault,
  ownerId: rawOwnerId = "guest",
  authenticated = false,
  initialProgress = null,
}) {
  const ownerId = authenticated && rawOwnerId ? String(rawOwnerId) : "guest";
  const storeKey = storeKeyForOwner(ownerId);
  const router = useRouter();
  const locale = useLocale();
  const isEn = locale === "en";
  const [snapshot, setProfile] = useState(null),
    [modal, setModal] = useState(null),
    [toast, setToast] = useState(null),
    [tab, setTab] = useState(0),
    [query, setQuery] = useState(""),
    [syncingLoop, setSyncingLoop] = useState(false),
    [audioSettings, setAudioSettings] = useState(DEFAULT_VOCAB_AUDIO_SETTINGS);
  const timeout = useRef();
  const modalSeq = useRef(0);
  const lastSyncedJsonRef = useRef("");
  const latestSnapshotRef = useRef(null);
  const profile = snapshot ?? init;
  function alert(msg, opts = {}) {
    clearTimeout(timeout.current);
    setToast(
      msg
        ? {
            message: msg,
            actionLabel: opts.actionLabel ?? "",
            onAction: opts.onAction ?? null,
          }
        : null,
    );
    timeout.current = setTimeout(
      () => setToast(null),
      opts.duration ?? (opts.actionLabel ? 4600 : 2600),
    );
  }
  function set(change, touch = false) {
    setProfile((state) => {
      const old = state ?? load(ownerId);
      return {
        ...old,
        ...(typeof change === "function" ? change(old) : change),
        ...(touch && !old.days.includes(day())
          ? { days: [...old.days, day()] }
          : {}),
      };
    });
  }

  useEffect(() => {
    const sync = () => {
      // POST-003: Strictly isolate local progress by ownerId. Never auto-absorb legacy
      // unscoped v1 keys or another account's progress into an authenticated user.
      const localSaved = load(ownerId);
      const cloudSaved =
        authenticated && initialProgress
          ? sanitizeVocabularyProgress(initialProgress)
          : null;
      const base = cloudSaved
        ? mergeVocabularyProgress(cloudSaved, localSaved)
        : localSaved;
      const next = p ? { ...base, recent: p } : base;
      if (authenticated) {
        if (cloudSaved) {
          lastSyncedJsonRef.current = JSON.stringify(cloudSaved);
        } else if (!hasMeaningfulProgress(next)) {
          lastSyncedJsonRef.current = JSON.stringify(next);
        }
      }
      setProfile(next);
      setAudioSettings(loadVocabAudioSettings());
    };
    const frame = requestAnimationFrame(sync);
    const onStorage = (e) => {
      if (e.key === storeKey) setProfile(load(ownerId));
    };
    const unsubscribeAudio = subscribeVocabAudioSettings(setAudioSettings);
    window.addEventListener("storage", onStorage);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timeout.current);
      unsubscribeAudio();
      window.removeEventListener("storage", onStorage);
    };
  }, [p, ownerId, storeKey, authenticated, initialProgress]);
  function updateAudioSettings(patch) {
    setAudioSettings((prev) => {
      const next = { ...prev, ...patch };
      saveVocabAudioSettings(next);
      return next;
    });
  }
  useEffect(() => {
    latestSnapshotRef.current = snapshot;
    if (!snapshot) return;
    try {
      const value = JSON.stringify(snapshot);
      if (localStorage.getItem(storeKey) !== value)
        localStorage.setItem(storeKey, value);
    } catch {
      const timer = setTimeout(
        () =>
          alert(
            isEn
              ? "Progress is only saved for this session."
              : "Tiến độ chỉ được lưu trong phiên này.",
          ),
        0,
      );
      return () => clearTimeout(timer);
    }
  }, [snapshot, storeKey, isEn]);
  useEffect(() => {
    if (!authenticated || !snapshot || ownerId === "guest") return;
    const serialized = JSON.stringify(snapshot);
    if (serialized === lastSyncedJsonRef.current) return;
    const timer = setTimeout(() => {
      void fetch("/api/vocabulary/progress", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "X-Expected-Owner-Id": ownerId,
        },
        body: serialized,
      })
        .then((res) => {
          if (res.ok) lastSyncedJsonRef.current = serialized;
        })
        .catch(() => {
          // Local storage preserves progress; next mutation retries sync.
        });
    }, 2500);
    return () => clearTimeout(timer);
  }, [authenticated, ownerId, snapshot]);
  useEffect(() => {
    if (!authenticated || ownerId === "guest") return;
    const flushOnLeave = () => {
      const current = latestSnapshotRef.current;
      if (!current) return;
      const serialized = JSON.stringify(current);
      if (serialized === lastSyncedJsonRef.current) return;
      lastSyncedJsonRef.current = serialized;
      void fetch("/api/vocabulary/progress", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "X-Expected-Owner-Id": ownerId,
        },
        body: serialized,
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener("pagehide", flushOnLeave);
    return () => window.removeEventListener("pagehide", flushOnLeave);
  }, [authenticated, ownerId]);
  const go = (to, library = false, opts = {}) => {
    stopVocabAudio();
    setModal(null);
    if (opts.resetTab) {
      setTab(0);
      setQuery("");
    }
    if (opts.testFilter) {
      setTab(0);
      setQuery("");
      router.push(`${rootPath}?test=${opts.testFilter}#library`);
      return;
    }
    if (to === p && library === vault) {
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    router.push(library ? "/vocabulary/so-tay" : url(to));
  };
  async function syncToVocabLoop({
    deckId,
    wordIds,
    setTitle,
    openAfter = false,
    silent = false,
  }) {
    if (!authenticated) {
      if (!silent) {
        stopVocabAudio();
        setModal(null);
        alert(
          isEn
            ? "Please sign in to sync vocabulary to VocabLoop (FSRS)."
            : "Vui lòng đăng nhập để nạp từ sang VocabLoop (FSRS).",
        );
        const currentPath =
          typeof window !== "undefined"
            ? window.location.pathname + window.location.search
            : vault
              ? "/vocabulary/so-tay"
              : url(p);
        router.push("/auth?next=" + encodeURIComponent(currentPath));
      }
      return null;
    }
    if (!silent) setSyncingLoop(true);
    try {
      const res = await fetch("/api/flashcards/import-vocabulary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(deckId ? { deckId } : {}),
          ...(wordIds?.length ? { wordIds } : {}),
          ...(setTitle ? { setTitle } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (!silent) {
          alert(
            data.error ||
              (isEn
                ? "Could not sync to VocabLoop right now."
                : "Chưa thể nạp sang VocabLoop lúc này."),
          );
        }
        return null;
      }
      if (!silent) {
        const msg =
          data.importedCount > 0
            ? isEn
              ? `Synced ${data.importedCount} words to VocabLoop (FSRS)` +
                (data.skippedCount > 0
                  ? ` · ${data.skippedCount} already saved`
                  : "")
              : `Đã nạp ${data.importedCount} từ vào VocabLoop (FSRS)` +
                (data.skippedCount > 0
                  ? ` · ${data.skippedCount} từ đã có sẵn`
                  : "")
            : isEn
              ? "All selected words are already in VocabLoop!"
              : "Tất cả từ này đã có sẵn trong VocabLoop!";
        alert(msg);
      }
      if (openAfter && data.set?.id) {
        stopVocabAudio();
        setModal(null);
        router.push(
          "/flashcards?set=" + encodeURIComponent(data.set.id) + "&mode=flip",
        );
      }
      return data;
    } catch {
      if (!silent)
        alert(
          isEn
            ? "Network error while syncing to VocabLoop."
            : "Lỗi kết nối khi nạp sang VocabLoop.",
        );
      return null;
    } finally {
      if (!silent) setSyncingLoop(false);
    }
  }
  async function removeFromVocabLoop(wordId, wordLabel) {
    try {
      const res = await fetch("/api/flashcards/import-vocabulary", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wordIds: [wordId],
          setTitle: NOTEBOOK_VOCABLOOP_TITLE,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(
          data.error ||
            (isEn
              ? "Could not remove card from VocabLoop."
              : "Chưa thể gỡ thẻ khỏi VocabLoop lúc này."),
        );
        return;
      }
      if (data.removedCount > 0) {
        alert(
          isEn
            ? `Removed “${wordLabel}” from VocabLoop`
            : `Đã gỡ “${wordLabel}” khỏi VocabLoop`,
        );
      } else {
        alert(
          isEn
            ? `“${wordLabel}” was not in your VocabLoop Notebook set`
            : `“${wordLabel}” không có trong bộ Sổ tay của VocabLoop`,
        );
      }
    } catch {
      alert(
        isEn
          ? "Network error while updating VocabLoop."
          : "Lỗi kết nối khi cập nhật VocabLoop.",
      );
    }
  }
  function toggle(k, id) {
    const existed = profile[k].includes(id);
    const wordObj = k === "saved" ? get(id) : null;
    const wordLabel = wordObj?.word ?? "";
    set((s) => ({ [k]: join(s[k], id) }), k !== "sets");
    if (k === "saved" && !existed && authenticated) {
      alert(
        isEn
          ? `Saved “${wordLabel}” to Notebook…`
          : `Đã lưu “${wordLabel}” vào Sổ tay…`,
      );
      void syncToVocabLoop({
        wordIds: [id],
        setTitle: NOTEBOOK_VOCABLOOP_TITLE,
        silent: true,
      }).then((res) => {
        if (res?.ok) {
          alert(
            isEn
              ? `Saved “${wordLabel}” to Notebook & VocabLoop`
              : `Đã lưu “${wordLabel}” vào Sổ tay & VocabLoop`,
          );
        } else {
          alert(
            isEn
              ? `Saved “${wordLabel}” to Notebook (VocabLoop sync failed)`
              : `Đã lưu “${wordLabel}” vào Sổ tay (chưa đồng bộ được VocabLoop)`,
          );
        }
      });
      return;
    }
    if (k !== "known") {
      if (existed) {
        if (k === "saved" && authenticated) {
          alert(
            isEn
              ? `Removed “${wordLabel}” from Notebook`
              : `Đã bỏ “${wordLabel}” khỏi Sổ tay`,
            {
              actionLabel: isEn
                ? "Remove from VocabLoop"
                : "Xóa luôn ở VocabLoop",
              onAction: () => void removeFromVocabLoop(id, wordLabel),
              duration: 5000,
            },
          );
        } else {
          alert(isEn ? "Removed from saved" : "Đã bỏ lưu");
        }
      } else if (k === "sets") {
        alert(
          isEn ? "Saved deck to Notebook" : "Đã lưu bộ từ vào Sổ tay",
        );
      } else {
        alert(
          isEn
            ? `Saved “${wordLabel}” to Notebook`
            : `Đã lưu “${wordLabel}” vào Sổ tay`,
        );
      }
    }
  }
  function speak(w, opts = {}) {
    void playVocabAudio(w, {
      accent: opts.accent ?? audioSettings.accent,
      rate: opts.rate ?? audioSettings.rate,
      isAutoPlay: Boolean(opts.isAutoPlay),
    });
  }
  const present = (name, list = [], title = "", opt = {}) => {
    stopVocabAudio();
    modalSeq.current += 1;
    setModal({ seq: modalSeq.current, name, list, title, ...opt });
  };
  const openDeck = (d) =>
    d.id?.startsWith("p")
      ? go(d.ordinal)
      : present("set", d.items, deckTitle(d, isEn), { deck: d });
  const active = lessons[(p || profile.recent || 1) - 1] ?? lessons[0];
  const value = useMemo(
    () => ({
      isEn,
      profile,
      toast,
      set,
      toggle,
      go,
      speak,
      alert,
      present,
      openDeck,
      p,
      vault,
      active,
      close: () => {
        stopVocabAudio();
        setModal(null);
      },
      authenticated,
      syncingLoop,
      syncToVocabLoop,
      audioSettings,
      updateAudioSettings,
      tab,
      setTab,
      query,
      setQuery,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isEn, profile, toast, p, vault, active, authenticated, syncingLoop, audioSettings, tab, query],
  );
  return (
    <Workspace.Provider value={value}>
      <div id="vocabulary-app" lang={isEn ? "en" : "vi"}>
        <Header />
        {vault ? (
          <Notebook />
        ) : p ? (
          <Article key={p} lesson={active} />
        ) : (
          <Library />
        )}
        {modal && <Modal key={modal.seq} data={modal} />}
        {toast && !modal && <Toast toast={toast} />}
      </div>
    </Workspace.Provider>
  );
}
function Toast({ toast }) {
  return (
    <div
      className={"toast" + (toast.actionLabel ? " has-action" : "")}
      role="status"
    >
      <CheckCircle2 />
      <span>{toast.message}</span>
      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          className="toast-action-btn"
          onClick={toast.onAction}
        >
          {toast.actionLabel}
        </button>
      )}
    </div>
  );
}
function Header() {
  const { isEn, go, profile, present, vault, active } = useStudy();
  const streakCount = streak(profile.days);
  return (
    <div
      className="header subheader"
      role="navigation"
      aria-label={isEn ? "Vocabulary navigation" : "Điều hướng từ vựng"}
    >
      <div className="bound nav">
        <nav>
          <button
            type="button"
            className={!vault ? "here" : ""}
            onClick={() => go(0)}
          >
            <Compass />
            {isEn ? "Lessons" : "Học theo bài"}
          </button>
          <button
            type="button"
            className={vault ? "here" : ""}
            onClick={() => go(0, true)}
          >
            <Bookmark />
            {isEn ? "Notebook" : "Sổ tay"}
            {profile.saved.length > 0 && <small>{profile.saved.length}</small>}
          </button>
          <Link href="/flashcards" prefetch={false} className="vocabloop-link">
            <Zap />
            VocabLoop
            <span className="vocabloop-tag"> (FSRS)</span>
            <ArrowUpRight size={14} className="vocabloop-tag" />
          </Link>
        </nav>
        <div className="account">
          <button
            type="button"
            className="sub-action"
            aria-label={isEn ? "Quick Flip" : "Lật thẻ nhanh"}
            title={isEn ? "Quick Flip" : "Lật thẻ nhanh"}
            onClick={() => present("training", active.items, active.title)}
          >
            <Layers3 size={16} />
            <span className="sub-action-label">
              {isEn ? "Quick Flip" : "Lật thẻ nhanh"}
            </span>
          </button>
          <button
            type="button"
            className="streak"
            onClick={() => present("progress")}
            title={isEn ? "Study streak & progress" : "Chuỗi ngày học & Tiến độ"}
          >
            <Flame color="#f07823" fill="#ffb438" />
            {streakCount} {isEn ? (streakCount === 1 ? "day" : "days") : "ngày"}
          </button>
        </div>
      </div>
    </div>
  );
}
function Banner() {
  const { isEn, go, active, profile, present } = useStudy();
  const started = profile.recent !== 0;
  return (
    <section className="banner">
      <div className="hero-text">
        <div className="eyebrow">
          <Sparkles size={17} /> IELTS VOCABULARY
        </div>
        <h1>
          {isEn ? "Hunt Words with " : "Săn từ cùng "}
          <span>
            Onie
            <svg viewBox="0 0 134 15">
              <path
                d="M4 10 Q57 -1 130 8"
                fill="none"
                stroke="#ffbf38"
                strokeWidth="6"
                strokeLinecap="round"
              />
            </svg>
          </span>
        </h1>
        <p>
          {isEn ? (
            <>
              50 core words and 150 paraphrases per Reading passage.{" "}
              <br className="desktop" />
              Cambridge IELTS 21 · {testNumbers.length} Reading tests ·{" "}
              {words.length} entries.
            </>
          ) : (
            <>
              Mỗi bài đọc, 50 từ vựng và 150 cách diễn đạt gần nghĩa.{" "}
              <br className="desktop" />
              Cambridge IELTS 21 · {testNumbers.length} đề Reading ·{" "}
              {words.length} mục từ.
            </>
          )}
        </p>
        <div className="hero-cta">
          <button
            type="button"
            className="btn solid"
            onClick={() => go(active.ordinal)}
          >
            {started
              ? isEn
                ? "Continue learning"
                : "Học tiếp"
              : isEn
                ? "Start learning"
                : "Bắt đầu học"}
            <ArrowRight />
          </button>
          <button
            type="button"
            className="btn light"
            onClick={() =>
              present(
                "quiz",
                words,
                isEn ? "Quick Challenge" : "Thử thách nhanh",
              )
            }
          >
            <Zap fill="#ffbf38" color="#cf7a05" />
            {isEn ? "Quick Quiz" : "Quiz nhanh"}
          </button>
        </div>
      </div>
      <div className="hero-art">
        <div className="orbit" />
        <div className="onie" />
        <svg className="flight" viewBox="0 0 190 130" aria-hidden="true">
          <path
            d="M-8 95c73 23 104-38 68-42-42-5-25 85 83-14"
            strokeDasharray="5 7"
            stroke="#389f83"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <g transform="translate(112 19) rotate(-9)">
            <path
              d="M5 6L57 0 23 39 22 21Z"
              fill="#fff"
              stroke="#097c65"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M22 21L55 2 30 29 23 39Z"
              fill="#61cba2"
              stroke="#097c65"
              strokeWidth="1.6"
            />
          </g>
        </svg>
        <span className="abc">Aa</span>
        <span className="shine">✦</span>
      </div>
    </section>
  );
}
function Save({ id, set = false }) {
  const { isEn, profile, toggle } = useStudy(),
    key = set ? "sets" : "saved",
    on = profile[key].includes(id),
    targetDeck = set ? decks.find((d) => d.id === id) : null,
    targetName = set
      ? targetDeck
        ? deckTitle(targetDeck, isEn)
        : ""
      : get(id)?.word ?? "",
    desc = isEn
      ? `${on ? "Unsave" : "Save"} ${set ? "deck" : "word"} ${targetName}`
      : `${on ? "Bỏ lưu" : "Lưu"} ${set ? "bộ từ" : "từ"} ${targetName}`;
  return (
    <button
      type="button"
      aria-label={desc}
      title={desc}
      aria-pressed={on}
      className={"save " + (on ? "saved" : "")}
      onClick={(e) => {
        e.stopPropagation();
        toggle(key, id);
      }}
    >
      <Bookmark fill={on ? "currentColor" : "none"} />
    </button>
  );
}
const coverDescriptions = {
  p1: "Hai chị em ngắm tranh trong phòng trưng bày",
  p2: "Chiếc thuyền trên mặt hồ dưới trăng",
  p3: "Cánh đồng mía và bát đường",
  "p2-1": "Chú chó ngủ bên cửa sổ, ngoài kia thỏ trắng chạy trên đồng cỏ dưới trăng",
  "p2-2": "Tượng tê giác vàng và chuỗi hạt thủy tinh trước đồi Mapungubwe",
  "p2-3": "Bác sĩ quan sát mô hình não bộ trên màn hình",
  "p3-1": "Linh dương saiga chạy trên thảo nguyên lúc bình minh",
  "p3-2": "Xe buýt nhanh trên đại lộ ven biển Dar es Salaam",
  "p3-3": "Nhà nghiên cứu soi đèn vào những vết khắc trên vách hang",
  "p4-1": "Ngư dân chèo thuyền qua những đám bèo tây nở hoa trên hồ Victoria",
  "p4-2": "Hai học sinh đọc sách cùng cô giáo trong lớp học ở Ấn Độ",
  "p4-3": "Nghệ nhân ghép bản đồ lên quả địa cầu trong xưởng ở London",
};
function Art({ lesson }) {
  return (
    <div
      role="img"
      aria-label={coverDescriptions[lesson.id]}
      className={`art painting${lesson.testNumber} scene${lesson.p}`}
    />
  );
}
function Deck({ d }) {
  const { isEn, profile, openDeck } = useStudy(),
    n = d.items.filter((w) => profile.known.includes(w.id)).length,
    pct = d.items.length ? (n / d.items.length) * 100 : 0,
    actual = d.id.startsWith("p"),
    topic = d.id.startsWith("t"),
    lesson = lessons[(d.ordinal ?? d.p) - 1];
  return (
    <article className={"deck " + lesson.tone}>
      <div className="cover">
        <Art lesson={lesson} />
        <span className="p-num">
          {actual
            ? "Passage " + d.p
            : topic
              ? isEn
                ? "Topic"
                : "Chủ đề"
              : "Top 20"}
        </span>
        <Save id={d.id} set />
      </div>
      <div className="deck-text">
        <div className="deck-label">
          {actual
            ? "Cambridge 21  ·  Test " + d.testNumber
            : topic
              ? "Test " + d.testNumber + "  ·  Passage " + d.p
              : isEn
                ? "786-passage corpus"
                : "Kho 786 bài đọc"}
        </div>
        <h3>
          {actual ? (
            <Link prefetch={false} href={url(d.ordinal)} title={d.title}>
              {d.label}
            </Link>
          ) : (
            <button type="button" onClick={() => openDeck(d)}>
              {deckTitle(d, isEn)}
            </button>
          )}
        </h3>
        <div className="bits">
          <span>
            <BookOpen />
            {d.items.length} {isEn ? "words" : "từ"}
          </span>
          <span>
            <ArrowLeftRight />
            {d.items.length * 3} {isEn ? "synonyms" : "từ gần nghĩa"}
          </span>
        </div>
        <div className="cardfoot">
          <div className="tiny-progress">
            <div>
              <i style={{ width: pct + "%" }} />
            </div>
            {n}/{d.items.length}
          </div>
          <span className="open">
            {n ? (isEn ? "Continue" : "Học tiếp") : isEn ? "Explore" : "Khám phá"}
            <ArrowRight />
          </span>
        </div>
      </div>
    </article>
  );
}
function Decks({ all }) {
  return (
    <div className="decks">
      {all.map((d) => (
        <Deck d={d} key={d.id} />
      ))}
    </div>
  );
}
function Find({ q, setQ, placeholder }) {
  const { isEn } = useStudy();
  return (
    <label className="find">
      <Search />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {q && (
        <button
          type="button"
          onClick={() => setQ("")}
          aria-label={isEn ? "Clear search" : "Xóa tìm kiếm"}
        >
          <X />
        </button>
      )}
    </label>
  );
}
function TestTabs({ value, onSelect }) {
  const { isEn } = useStudy();
  return (
    <div
      className="testnav"
      role="group"
      aria-label={isEn ? "Choose Cambridge 21 test" : "Chọn đề Cambridge 21"}
    >
      {testNumbers.map((t) => (
        <button
          type="button"
          key={t}
          aria-pressed={value === t}
          onClick={() => onSelect(t)}
        >
          Test {t}
        </button>
      ))}
    </div>
  );
}
// Real links also filter the server-rendered list before hydration on slow devices.
function TestLinks({ value, onSelect }) {
  const { isEn } = useStudy();
  return (
    <nav
      className="testnav"
      aria-label={isEn ? "Choose Cambridge 21 test" : "Chọn đề Cambridge 21"}
    >
      {[0, ...testNumbers].map((t) => {
        const href = rootPath + (t ? "?test=" + t : "") + "#library";
        return (
          <a
            key={t}
            href={href}
            aria-current={value === t ? "page" : undefined}
            onClick={(e) => {
              if (
                e.metaKey ||
                e.ctrlKey ||
                e.shiftKey ||
                e.altKey ||
                e.button !== 0
              )
                return;
              e.preventDefault();
              onSelect(t);
            }}
          >
            {t ? "Test " + t : isEn ? "All" : "Tất cả"}
          </a>
        );
      })}
    </nav>
  );
}
function Library() {
  const searchParams = useSearchParams();
  const paramTest = Number(searchParams.get("test"));
  const resolvedParamTest = testNumbers.includes(paramTest) ? paramTest : 0;
  const [testOverride, setTestOverride] = useState({
    base: resolvedParamTest,
    value: resolvedParamTest,
  });
  const { isEn, profile, tab, setTab, query: q, setQuery: setQ, go } =
    useStudy();

  useEffect(() => {
    const onPopState = () => {
      const next = Number(
        new URLSearchParams(window.location.search).get("test"),
      );
      const valid = testNumbers.includes(next) ? next : 0;
      setTestOverride({ base: resolvedParamTest, value: valid });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [resolvedParamTest]);

  const selectTest = (t) => {
    setTestOverride({ base: resolvedParamTest, value: t });
    if (typeof window === "undefined") return;
    const nextPath = rootPath + (t ? "?test=" + t : "");
    const currentPath = window.location.pathname + window.location.search;
    if (currentPath !== nextPath) {
      window.history.pushState(null, "", nextPath);
    }
  };

  const test =
    testOverride.base === resolvedParamTest
      ? testOverride.value
      : resolvedParamTest;
  const options = [
    [isEn ? "By Test" : "Theo đề thi", BookOpen],
    [isEn ? "By Topic" : "Theo chủ đề", LayoutGrid],
    [isEn ? "High-Frequency" : "Từ hay gặp", TrendingUp],
    [isEn ? "Saved" : "Đã lưu", Bookmark],
  ];
  const all = [
    test ? lessons.filter((l) => l.testNumber === test) : lessons,
    subjects,
    frequent,
    decks.filter((d) => profile.sets.includes(d.id)),
  ][tab];
  const filtered = all.filter((d) => {
    const ref = d.testNumber
      ? `Cambridge 21 Test ${d.testNumber} Passage ${d.p} Cam 21 Test ${d.testNumber} Passage ${d.p} Cam21 T${d.testNumber} P${d.p}`
      : "";
    return normal(
      [d.title, d.titleEn, d.label, d.short, d.topicEn, d.subtitle, d.heading, ref].join(" "),
    ).includes(normal(q));
  });
  const normQ = normal(q);
  const results = normQ
    ? Array.from(
        new Map(
          all
            .flatMap((d) => d.items)
            .filter((w) => search(w, q))
            .map((w) => [w.id, w]),
        ).values(),
      )
    : [];
  const hasGlobalMatch =
    Boolean(normQ) &&
    tab === 0 &&
    test !== 0 &&
    !filtered.length &&
    !results.length &&
    (lessons.some((d) =>
      normal(
        [
          d.title,
          d.label,
          d.short,
          d.topicEn,
          `Cambridge 21 Test ${d.testNumber} Passage ${d.p}`,
        ].join(" "),
      ).includes(normQ),
    ) ||
      words.some((w) => search(w, q)));
  return (
    <div className="bound home">
      <Banner />
      <section className="library" id="library">
        <div className="spread lib-title">
          <h2>{isEn ? "Vocabulary Collections" : "Bộ sưu tập từ vựng"}</h2>
          <Find
            q={q}
            setQ={setQ}
            placeholder={
              isEn
                ? "Search decks or vocabulary…"
                : "Tìm bộ từ hoặc từ vựng…"
            }
          />
        </div>
        <div className="row filters">
          {options.map(([name, Icon], i) => (
            <button
              type="button"
              key={name}
              aria-pressed={tab === i}
              onClick={() => {
                setTab(i);
                setQ("");
              }}
            >
              <Icon />
              {name}
              {i === 3 && profile.sets.length > 0
                ? " (" + profile.sets.length + ")"
                : ""}
            </button>
          ))}
        </div>
        {tab === 0 && <TestLinks value={test} onSelect={selectTest} />}
        {tab === 2 && (
          <p className="explain">
            {isEn
              ? "Each deck selects the top 20 Cambridge 21 entries ranked by how many of 786 IELTS Reading passages contain that word family."
              : "Mỗi bộ chọn 20 mục trong 4 đề Cambridge 21 theo số bài có mặt từ này trong 786 bài đọc. Tần suất tính cả biến thể và từ đồng hình khác nghĩa."}
          </p>
        )}
        {filtered.length > 0 && <Decks all={filtered} />}
        {results.length > 0 && (
          <section className="results">
            <h3>
              {results.length}{" "}
              {isEn ? "matching words" : "từ phù hợp"}
            </h3>
            <WordList key={`${tab}-${test}-${q}`} list={results} compact />
          </section>
        )}
        {!results.length && !filtered.length && (
          <Empty
            text={
              tab === 3 && !q
                ? isEn
                  ? "Tap the bookmark icon on any deck cover to save your first collection."
                  : "Bấm biểu tượng đánh dấu trên bìa để lưu bộ từ đầu tiên."
                : hasGlobalMatch
                  ? isEn
                    ? `No matches in Test ${test}, but we found results across all 4 Cambridge 21 tests.`
                    : `Không có kết quả trong Test ${test}, nhưng tìm thấy trong các đề Cambridge 21 khác.`
                  : isEn
                    ? "No matching entries found. Try another keyword."
                    : "Không tìm thấy mục phù hợp. Thử từ khóa khác nhé."
            }
            action={
              tab === 3
                ? isEn
                  ? "Browse all decks"
                  : "Xem các bộ từ"
                : hasGlobalMatch
                  ? isEn
                    ? `Search “${q}” across all 4 tests`
                    : `Tìm “${q}” trong cả 4 đề`
                  : isEn
                    ? "Clear search"
                    : "Xóa tìm kiếm"
            }
            onClick={() => {
              if (hasGlobalMatch) {
                selectTest(0);
                return;
              }
              setQ("");
              if (tab === 3) setTab(0);
            }}
          />
        )}
      </section>
      <section className="feature">
        <div>
          <div className="eyebrow">
            <Lightbulb /> {isEn ? "READ WITH ONIE" : "ĐỌC CÙNG ONIE"}
          </div>
          <h2>
            {isEn
              ? "Does “champion” always mean a winner?"
              : "“Champion” có phải lúc nào cũng là nhà vô địch?"}
          </h2>
          <p>
            {isEn
              ? "Explore the academic meaning of “champion” through the art-collecting story of the Davies sisters."
              : "Khám phá hai nghĩa của một từ qua câu chuyện sưu tầm tranh của chị em Davies."}
          </p>
          <button type="button" className="link" onClick={() => go(1)}>
            {isEn ? "Read interactive lesson" : "Đọc bài tương tác"}{" "}
            <ArrowRight />
          </button>
        </div>
        <div className="sample">
          <div className="spread">
            <b>champion</b>
            <Speak word="champion" />
          </div>
          <div className="example" lang="en">
            a <mark>champion</mark> of contemporary French art
          </div>
          <span lang="vi">
            {isEn
              ? "an enthusiastic supporter · người nhiệt thành ủng hộ"
              : "người nhiệt thành ủng hộ"}
          </span>
        </div>
      </section>
    </div>
  );
}
function Empty({ text, action, onClick }) {
  return (
    <div className="empty">
      <BookMarked />
      <p>{text}</p>
      <button type="button" className="link" onClick={onClick}>
        {action}
        <ArrowRight />
      </button>
    </div>
  );
}
function Speak({ word }) {
  const { isEn, speak } = useStudy();
  const label = (isEn ? "Listen to " : "Nghe ") + word;
  return (
    <button
      type="button"
      className="speak"
      onClick={(e) => {
        e.stopPropagation();
        speak(word);
      }}
      title={label}
      aria-label={label}
    >
      <Volume2 />
    </button>
  );
}
function Notebook() {
  const {
    isEn,
    profile,
    present,
    go,
    authenticated,
    syncingLoop,
    syncToVocabLoop,
  } = useStudy();
  const list = profile.saved.map(get).filter(Boolean),
    sets = profile.sets
      .map((id) => decks.find((d) => d.id === id))
      .filter(Boolean);
  return (
    <div className="bound vault">
      <div className="eyebrow">
        <NotebookPen /> VOCABULARY
      </div>
      <h1>{isEn ? "My Vocabulary Notebook" : "Sổ tay của mình"}</h1>
      <p>
        {isEn ? (
          <>
            {sets.length} decks &nbsp;·&nbsp; {list.length} saved words
            {authenticated
              ? " · Auto-syncs new saved words to VocabLoop"
              : " in this browser"}
          </>
        ) : (
          <>
            {sets.length} bộ từ &nbsp;·&nbsp; {list.length} từ đã lưu
            {authenticated
              ? " · Tự động đồng bộ sang VocabLoop khi lưu từ mới"
              : " trên trình duyệt này"}
          </>
        )}
      </p>
      {!!sets.length && <Decks all={sets} />}
      <div className="spread shelf">
        <h2>{isEn ? "Saved words" : "Từ đã lưu"}</h2>
        <div className="row">
          {!!list.length && (
            <>
              <button
                type="button"
                className="btn solid"
                onClick={() =>
                  present(
                    "cards",
                    list,
                    isEn ? "My Notebook" : "Sổ tay của mình",
                  )
                }
              >
                <Layers3 />
                {isEn ? "3D Flashcards" : "Lật thẻ 3D"}
              </button>
              <button
                type="button"
                className="btn outline"
                disabled={syncingLoop}
                onClick={() =>
                  void syncToVocabLoop({
                    wordIds: list.map((w) => w.id),
                    setTitle: NOTEBOOK_VOCABLOOP_TITLE,
                    openAfter: true,
                  })
                }
              >
                <Zap />
                {syncingLoop
                  ? isEn
                    ? "Syncing..."
                    : "Đang nạp..."
                  : isEn
                    ? "Review FSRS in VocabLoop"
                    : "Ôn FSRS trong VocabLoop"}
              </button>
            </>
          )}
          {!list.length && (
            <Link href="/flashcards" prefetch={false} className="btn outline">
              <Zap />
              {isEn ? "Open VocabLoop (FSRS)" : "Mở VocabLoop (FSRS)"}
            </Link>
          )}
        </div>
      </div>
      {list.length ? (
        <WordList list={list} />
      ) : (
        <Empty
          text={
            isEn
              ? "Tap the bookmark icon next to any word to save it here (auto-syncs to VocabLoop when signed in)."
              : "Bấm biểu tượng đánh dấu bên cạnh một từ trong bài để lưu vào đây (tự đồng bộ sang VocabLoop khi đã đăng nhập)."
          }
          action={isEn ? "Browse lessons" : "Chọn bài để học"}
          onClick={() => go(0)}
        />
      )}
    </div>
  );
}
function Known({ w, full = false }) {
  const { isEn, profile, toggle } = useStudy(),
    on = profile.known.includes(w.id);
  return (
    <button
      type="button"
      className={"known " + (on ? "yes" : "")}
      aria-pressed={on}
      aria-label={
        (isEn
          ? on
            ? "Known "
            : "Mark as known "
          : on
            ? "Đã thuộc "
            : "Đánh dấu đã thuộc ") + w.word
      }
      title={
        isEn
          ? on
            ? "Unmark as known"
            : "Mark as known"
          : on
            ? "Bỏ đánh dấu đã thuộc"
            : "Đánh dấu đã thuộc"
      }
      onClick={() => toggle("known", w.id)}
    >
      {on ? <CheckCircle2 /> : <Check />}
      {full &&
        (isEn
          ? on
            ? "Known"
            : "Mark as known"
          : on
            ? "Đã thuộc"
            : "Đánh dấu đã thuộc")}
    </button>
  );
}
function highlight(text, term) {
  if (!text || !term) return text;
  const i = text.toLowerCase().indexOf(term.toLowerCase());
  return i < 0 ? (
    text
  ) : (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + term.length)}</mark>
      {text.slice(i + term.length)}
    </>
  );
}
function Synonyms({ w }) {
  return (
    <div className="equiv">
      {w.synonyms.map((a) => (
        <div key={a.en}>
          <b lang="en">{a.en}</b>
          <small>{a.vi}</small>
        </div>
      ))}
    </div>
  );
}
function WordLine({ w, close }) {
  const { isEn } = useStudy();
  const ref = useRef();
  useEffect(() => {
    const el = ref.current,
      b = el?.getBoundingClientRect();
    if (!b) return;
    if (b.bottom > innerHeight - 12) {
      const y = Math.min(b.bottom - innerHeight + 20, b.top - 205);
      if (y > 0)
        window.scrollBy({
          top: y,
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
        });
    }
  }, [w.id]);
  return (
    <div className="word-info" ref={ref}>
      <div className="split">
        <div className="row wordhead">
          <b lang="en">{w.word}</b>
          <Speak word={w.word} />
          <span className="ipa">/{w.ipa}/</span>
          <span className="pos">{posLabel(w.pos, isEn)}</span>
        </div>
        <div className="row tight">
          <Save id={w.id} />
          <Known w={w} />
          {close && (
            <button
              type="button"
              className="round"
              aria-label={isEn ? "Close word details" : "Đóng nghĩa từ"}
              onClick={close}
            >
              <X />
            </button>
          )}
        </div>
      </div>
      <p className="meaning" lang="vi">
        {w.meaning}
      </p>
      <Synonyms w={w} />
      <div className="note" lang="vi">
        <Lightbulb />
        <span>{w.note}</span>
      </div>
    </div>
  );
}
function PassageStop({ info, first }) {
  const { isEn } = useStudy();
  const [id, title, intro, sentence] = info,
    w = get(id);
  const [selected, select] = useState(null),
    [vi, setVi] = useState(false);
  return (
    <section className="stop">
      <h3 lang="vi">{title}</h3>
      <p lang="vi">{intro}</p>
      <div className="reading-box">
        <div className="split">
          <span>
            <Quote size={17} /> {paragraphLabel(w, isEn)}
          </span>
          <button
            type="button"
            className="link"
            aria-pressed={vi}
            onClick={() => setVi(!vi)}
          >
            <Languages />
            {vi
              ? isEn
                ? "Hide translation"
                : "Ẩn bản dịch"
              : isEn
                ? "Show translation"
                : "Xem bản dịch"}
          </button>
        </div>
        <div className="excerpt" lang="en">
          {sentence.split(/(\[\d+\|[^\]]+\])/).map((a, i) => {
            let m = a.match(/^\[(\d+)\|(.+)\]$/);
            if (!m) return a;
            const n = +m[1];
            return (
              <button
                type="button"
                key={i}
                className="inlineWord"
                aria-pressed={selected === n}
                onClick={() => select(selected === n ? null : n)}
              >
                {m[2]}
              </button>
            );
          })}
        </div>
        {vi && (
          <div className="translation" lang="vi">
            {w.translation}
          </div>
        )}
        {selected ? (
          <WordLine w={get(selected)} close={() => select(null)} />
        ) : (
          first && (
            <div className="hint">
              <MousePointerClick />
              {isEn
                ? "Tap any highlighted word to see its meaning and 3 paraphrases."
                : "Bấm vào từ được tô màu để xem nghĩa và ba cách diễn đạt gần nghĩa."}
            </div>
          )
        )}
      </div>
    </section>
  );
}
function WordRow({ w }) {
  const { isEn } = useStudy();
  const [open, setOpen] = useState(false);
  return (
    <div className={"wordrow " + (open ? "expanded" : "")}>
      <div className="wordtop">
        <button
          type="button"
          className="wtitle"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          <span className="ordinal">{two(w.number)}</span>
          <span>
            <strong lang="en">{w.word}</strong>
            <small className="ipa">/{w.ipa}/</small>
          </span>
        </button>
        <Speak word={w.word} />
        <button
          type="button"
          className="def"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          <span lang="vi">{w.meaning}</span>
          <small lang="en">{w.synonyms.map((a) => a.en).join(" · ")}</small>
        </button>
        <div className="row tight">
          <Save id={w.id} />
          <Known w={w} />
          <button
            type="button"
            className="round more"
            aria-expanded={open}
            aria-label={(isEn ? "View details for " : "Xem chi tiết ") + w.word}
            onClick={() => setOpen(!open)}
          >
            <ChevronDown />
          </button>
        </div>
      </div>
      {open && (
        <div className="detail">
          <div className="row tags">
            <span className="pos">{posLabel(w.pos, isEn)}</span>
            <span>
              Test {w.testNumber} · Passage {w.passage} ·{" "}
              {paragraphLabel(w, isEn)}
            </span>
            <span
              title={
                (isEn ? "Counted forms: " : "Các dạng được tính gồm ") +
                w.forms.join(", ")
              }
            >
              {isEn
                ? `In ${w.frequency}/786 passages`
                : `Có trong ${w.frequency}/786 bài`}
            </span>
          </div>
          <Synonyms w={w} />
          <div className="excerpt" lang="en">
            {highlight(w.source, w.phrase)}
          </div>
          <div className="translation" lang="vi">
            {w.translation}
          </div>
          <div className="note" lang="vi">
            <Lightbulb />
            <span>{w.note}</span>
          </div>
        </div>
      )}
    </div>
  );
}
function WordList({ list, compact = false }) {
  const [q, setQ] = useState(""),
    [sort, order] = useState("all"),
    [page, setPage] = useState(0),
    ref = useRef();
  const { isEn, profile } = useStudy();
  const filtered = list.filter(
    (w) =>
      search(w, q) &&
      (sort !== "new" || !profile.known.includes(w.id)) &&
      (sort !== "q" || w.note.startsWith("Câu ")),
  );
  if (sort === "freq") filtered.sort((a, b) => b.frequency - a.frequency);
  const count = Math.ceil(filtered.length / 10),
    maxPage = Math.max(count - 1, 0),
    cur = Math.min(page, maxPage);
  if (page > maxPage) {
    setPage(maxPage);
  }
  function goto(n) {
    setPage(n);
    ref.current?.scrollIntoView({ block: "start" });
  }
  return (
    <div ref={ref} className="wordlist">
      {!compact && (
        <div className="word-tools">
          <Find
            q={q}
            setQ={(s) => {
              setQ(s);
              setPage(0);
            }}
            placeholder={
              isEn ? "Search words in this list…" : "Tìm từ trong danh sách…"
            }
          />
          <select
            value={sort}
            aria-label={isEn ? "Filter and sort" : "Lọc và sắp xếp"}
            onChange={(e) => {
              order(e.target.value);
              setPage(0);
            }}
          >
            <option value="all">{isEn ? "All words" : "Tất cả từ"}</option>
            <option value="new">{isEn ? "Not learned yet" : "Chưa thuộc"}</option>
            <option value="freq">
              {isEn ? "Most frequent first" : "Hay gặp trước"}
            </option>
            <option value="q">
              {isEn ? "Linked to questions" : "Liên hệ câu hỏi"}
            </option>
          </select>
        </div>
      )}
      <div className="wordtable">
        {filtered.slice(cur * 10, cur * 10 + 10).map((w) => (
          <WordRow key={w.id} w={w} />
        ))}
        {!filtered.length && (
          <Empty
            text={
              sort === "new" && !q
                ? isEn
                  ? "You have mastered all words in this collection."
                  : "Bạn đã thuộc hết các từ trong bộ này."
                : isEn
                  ? "No matching words."
                  : "Chưa có từ phù hợp."
            }
            action={isEn ? "Show all" : "Xem tất cả"}
            onClick={() => {
              order("all");
              setQ("");
              setPage(0);
            }}
          />
        )}
      </div>
      {count > 1 && (
        <div className="pages">
          <button
            type="button"
            aria-label={isEn ? "Previous page" : "Trang trước"}
            disabled={!cur}
            onClick={() => goto(cur - 1)}
          >
            <ChevronLeft />
          </button>
          {Array.from({ length: count }, (_, i) => i)
            .filter((i) => Math.abs(cur - i) < 3 || count <= 5)
            .map((i) => (
              <button
                type="button"
                key={i}
                onClick={() => goto(i)}
                aria-current={i === cur ? "page" : undefined}
              >
                {i + 1}
              </button>
            ))}
          <button
            type="button"
            aria-label={isEn ? "Next page" : "Trang sau"}
            disabled={cur + 1 >= count}
            onClick={() => goto(cur + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  );
}
function Ring({ known, size }) {
  const pct = size > 0 ? Math.round((known / size) * 100) : 0;
  return (
    <div
      className="ring"
      style={{ "--fill": (size > 0 ? (known / size) * 100 : 0) + "%" }}
    >
      <b>{pct}%</b>
    </div>
  );
}
function Jump({ active, idx, children }) {
  return (
    <button
      type="button"
      className={idx === active ? "current" : ""}
      onClick={() =>
        document
          .getElementById("part-" + idx)
          ?.scrollIntoView({ behavior: "smooth" })
      }
    >
      <span>{two(idx)}</span>
      {children}
    </button>
  );
}
function Article({ lesson: l }) {
  const { isEn, go, present, profile, syncingLoop, syncToVocabLoop } =
    useStudy();
  const [section, setSection] = useState(1),
    n = l.items.filter((w) => profile.known.includes(w.id)).length;
  useEffect(() => {
    const scroll = () => {
      let s = 1;
      for (let i = 1; i <= 4; i++)
        if (
          (document.getElementById("part-" + i)?.getBoundingClientRect().top ??
            Infinity) < 200
        )
          s = i;
      if (innerHeight + scrollY > document.body.scrollHeight - 15) s = 4;
      setSection(s);
    };
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    return () => window.removeEventListener("scroll", scroll);
  }, []);
  const flash = () => present("cards", l.items, l.label);
  const quiz = () => present("quiz", l.test.map(get), l.label, { fixed: true });
  const next = lessons[l.ordinal % lessons.length];
  return (
    <div className={"bound article " + l.tone}>
      <div className="crumb">
        <button type="button" onClick={() => go(0, false, { resetTab: true })}>
          <ArrowLeft />
          Vocabulary
        </button>
        <ChevronRight />
        <button type="button" onClick={() => go(0, false, { resetTab: true })}>
          Cambridge 21
        </button>
        <ChevronRight />
        <button
          type="button"
          onClick={() => go(0, false, { testFilter: l.testNumber })}
        >
          Test {l.testNumber}
        </button>
        <ChevronRight />
        <b>Passage {l.p}</b>
      </div>
      <article>
        <div className="storyHead">
          <div className="storyTitle">
            <div className="eyebrow">
              <BookOpen />
              IELTS READING <i /> {isEn ? l.topicEn || l.short : l.short}
            </div>
            <h1 className={l.title.length > 42 ? "longtitle" : undefined} lang="en">
              {l.title}
            </h1>
            <p lang="vi">{l.lead}</p>
            <div className="row act">
              <button type="button" className="btn solid" onClick={flash}>
                <Layers3 />
                {isEn ? "3D Flashcards" : "Lật thẻ 3D"}
              </button>
              <button type="button" className="btn light" onClick={quiz}>
                <Zap color="#ce7904" fill="#ffc334" />
                {isEn ? "Quick Quiz" : "Quiz nhanh"}
              </button>
              <button
                type="button"
                className="btn light"
                disabled={syncingLoop}
                onClick={() =>
                  void syncToVocabLoop({
                    deckId: l.id,
                    openAfter: true,
                  })
                }
              >
                <ArrowUpRight />
                {syncingLoop
                  ? isEn
                    ? "Syncing..."
                    : "Đang nạp..."
                  : isEn
                    ? "Sync to VocabLoop"
                    : "Nạp VocabLoop"}
              </button>
              <Save set id={l.id} />
            </div>
          </div>
          <div className="storyCover">
            <Art lesson={l} />
          </div>
        </div>
        <div className="columns">
          <div className="prose">
            <section className="block" id="part-1">
              <div className="section-kicker">
                01 <i /> {isEn ? "Interactive Reading" : "Đọc tương tác"}
              </div>
              <h2 lang="vi">{l.heading}</h2>
              <p lang="vi">{l.intro}</p>
              {l.stops.map((s, i) => (
                <PassageStop key={s[0]} info={s} first={i === 0} />
              ))}
            </section>
            <section className="block" id="part-2">
              <div className="section-kicker">
                02 <i /> Paraphrase
              </div>
              <h2>
                {isEn
                  ? "How the questions paraphrase the text"
                  : "Đề bài đã đổi từ thế nào?"}
              </h2>
              <p>
                {isEn
                  ? "Compare each pair and guess the connection. Tap any row to check the explanation."
                  : "Đọc hai cách diễn đạt rồi thử đoán mối liên hệ. Bấm vào từng cặp để kiểm tra suy luận của bạn."}
              </p>
              <div className="pairs">
                {l.pairs.map(([no, a, b, ex]) => (
                  <details key={`${no}-${a}-${b}`}>
                    <summary>
                      <small>{isEn ? `Q${no}` : `Câu ${no}`}</small>
                      <span lang="en">{a}</span>
                      <ArrowLeftRight />
                      <b lang="en">{b}</b>
                      <ChevronDown />
                    </summary>
                    <p lang="vi">{ex}</p>
                  </details>
                ))}
              </div>
            </section>
            <section className="block" id="part-3">
              <div className="section-kicker">
                03 <i /> {isEn ? "Passage Vocabulary" : "Từ vựng theo bài"}
              </div>
              <h2>
                {isEn
                  ? `${l.items.length} key words & phrases`
                  : `${l.items.length} từ và cụm từ cần nhớ`}
              </h2>
              <p>
                {isEn
                  ? "Expand any entry to inspect the original sentence and context. The three suggested paraphrases may differ in register or structure."
                  : "Mở từng mục để xem câu gốc và cách dùng. Ba gợi ý gần nghĩa có thể khác nhau về sắc thái hoặc cấu trúc."}
              </p>
              <WordList list={l.items} />
            </section>
            <section className="block" id="part-4">
              <div className="section-kicker">
                04 <i /> {isEn ? "Self-Check" : "Tự kiểm tra"}
              </div>
              <div className="quiz-call">
                <div>
                  <h2>
                    {isEn
                      ? "How much do you remember?"
                      : "Bạn nhớ được bao nhiêu?"}
                  </h2>
                  <p>
                    {isEn
                      ? `Match the closest meaning for ${l.test.length} phrases taken directly from this passage.`
                      : `Chọn cách diễn đạt gần nghĩa trong ${l.test.length} cụm trích từ bài vừa đọc.`}
                  </p>
                  <button type="button" className="btn solid" onClick={quiz}>
                    {isEn ? "Start quiz now" : "Làm quiz ngay"}
                    <ArrowRight />
                  </button>
                </div>
                <div className="mini-onie" />
              </div>
              <div className="next-lesson">
                <span>{isEn ? "Up next" : "Đọc tiếp"}</span>
                <button
                  type="button"
                  className="link"
                  onClick={() => go(next.ordinal)}
                >
                  Test {next.testNumber} · Passage {next.p} · {next.label}
                  <ArrowRight />
                </button>
              </div>
            </section>
          </div>
          <aside className="side">
            <div className="aside-card">
              <div className="row">
                <Ring known={n} size={l.items.length} />
                <div>
                  <b>{isEn ? "Your progress" : "Tiến độ của bạn"}</b>
                  <span>
                    {isEn
                      ? `Known ${n}/${l.items.length} words`
                      : `Đã thuộc ${n}/${l.items.length} từ`}
                  </span>
                </div>
              </div>
              <div className="toc">
                <h4>{isEn ? "Lesson sections" : "Nội dung bài học"}</h4>
                <Jump idx={1} active={section}>
                  {isEn ? "Interactive reading" : "Đọc tương tác"}
                </Jump>
                <Jump idx={2} active={section}>
                  {isEn ? "Paraphrase pairs" : "Nhận diện paraphrase"}
                </Jump>
                <Jump idx={3} active={section}>
                  {isEn
                    ? `${l.items.length}-word list`
                    : `Danh sách ${l.items.length} từ`}
                </Jump>
                <Jump idx={4} active={section}>
                  {isEn ? "Quick quiz" : "Quiz cuối bài"}
                </Jump>
              </div>
              <a
                className="btn pdf"
                href={"/vocabulary-files/" + l.pdf}
                download={l.pdf}
              >
                <Download />
                {isEn ? "Download PDF deck" : "Tải bộ từ PDF"}
              </a>
              <a
                className="btn external"
                href={`/tests/${l.source}?mode=part&part=${l.p}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {isEn ? "Open full test on Ôn IELTS" : "Mở đề trên onielts.vn"}
                <ArrowUpRight />
              </a>
            </div>
          </aside>
        </div>
      </article>
    </div>
  );
}
const trials = {
  ...extraTrials,
  101: [
    "accumulated",
    "distributed",
    "inherited",
    "invested",
    "Amass nhấn mạnh quá trình tích lũy. Inherit có nghĩa là nhận tài sản thừa kế.",
  ],
  108: [
    "detailed",
    "personal",
    "unusual",
    "brief",
    "Trong cụm extensive notes, người viết nhắc đến những ghi chép kỹ và bao quát.",
  ],
  120: [
    "resources",
    "methods",
    "ambitions",
    "requests",
    "Beyond their means có nghĩa là vượt quá khả năng chi trả của họ.",
  ],
  123: [
    "supporter",
    "winner",
    "opponent",
    "collector",
    "Hugh Blaker ủng hộ nghệ thuật Pháp đương thời. Câu này không kể về một cuộc thi.",
  ],
  135: [
    "obtained",
    "exhibited",
    "restored",
    "donated",
    "Acquired cho biết Gwendoline đã có được hai bức tranh này.",
  ],
  203: [
    "essential",
    "recent",
    "unreliable",
    "detailed",
    "Vital nhấn mạnh sự thiết yếu của thông tin đối với sinh tồn.",
  ],
  213: [
    "danger",
    "benefit",
    "solution",
    "demand",
    "Noise được xem là mối nguy đối với sức khỏe.",
  ],
  222: [
    "softens",
    "records",
    "increases",
    "produces",
    "Cây xanh làm âm thanh yếu đi.",
  ],
  229: [
    "faint",
    "constant",
    "obvious",
    "musical",
    "Âm thanh ở đây rất nhẹ và khó nhận ra.",
  ],
  247: [
    "admits",
    "denies",
    "doubts",
    "demands",
    "Nhà nghiên cứu thừa nhận rằng một số người có thể không được lợi từ im lặng.",
  ],
  307: [
    "funded",
    "taxed",
    "imported",
    "banned",
    "Trợ cấp là một hình thức hỗ trợ tài chính.",
  ],
  320: [
    "hired",
    "dismissed",
    "trained",
    "replaced",
    "Trong ngữ cảnh lao động, employed có nghĩa là thuê người làm việc.",
  ],
  325: [
    "deep",
    "limited",
    "brief",
    "indirect",
    "Cụm profound influence nhấn mạnh tác động sâu sắc.",
  ],
  339: [
    "widespread",
    "expensive",
    "scarce",
    "natural",
    "Đường có mặt ở hầu như khắp nơi.",
  ],
  344: [
    "shocking",
    "temporary",
    "effective",
    "minor",
    "Appalling cho thấy tác giả đánh giá sự cản trở này rất tiêu cực.",
  ],
};
function Modal({ data: d }) {
  const { isEn, close, present, toast, syncingLoop, syncToVocabLoop } =
    useStudy();
  const ref = useRef();
  useEffect(() => {
    let el = ref.current,
      prev = document.activeElement,
      overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el?.showModal();
    el?.querySelector(".flip-card, .flip-target")?.focus({
      preventScroll: true,
    });
    return () => {
      stopVocabAudio();
      el?.close();
      document.body.style.overflow = overflow;
      if (prev?.isConnected) prev.focus({ preventScroll: true });
    };
  }, []);
  const info = {
    training: [isEn ? "Quick Practice" : "Luyện tập", Zap],
    progress: [isEn ? "Study Progress" : "Tiến độ học tập", ChartNoAxesColumn],
    cards: ["Flashcard", Layers3],
    quiz: [isEn ? "Quick Quiz" : "Quiz nhanh", Zap],
    set: [d.title, LibraryBig],
  };
  const [name, Icon] = info[d.name];
  return (
    <dialog
      ref={ref}
      className={"modal " + d.name + "-modal"}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label={name}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="inModal">
        <div className="modal-title split">
          <h3 className="row">
            <Icon />
            {name}
          </h3>
          <button
            type="button"
            aria-label={isEn ? "Close" : "Đóng"}
            className="round"
            onClick={close}
          >
            <X />
          </button>
        </div>
        {d.name === "training" && <Training />}
        {d.name === "progress" && <Progress />}
        {d.name === "cards" && <Cards d={d} />}
        {d.name === "quiz" && <Quiz d={d} />}
        {d.name === "set" && (
          <>
            <div className="row set-actions">
              <button
                type="button"
                className="btn solid"
                disabled={!d.list.length}
                onClick={() => present("cards", d.list, d.title)}
              >
                <Layers3 />
                {isEn
                  ? `Flip ${d.list.length} 3D cards`
                  : `Lật ${d.list.length} thẻ 3D`}
              </button>
              <button
                type="button"
                className="btn outline"
                disabled={syncingLoop || !d.deck?.id}
                onClick={() =>
                  void syncToVocabLoop({
                    deckId: d.deck.id,
                    openAfter: true,
                  })
                }
              >
                <Zap />
                {syncingLoop
                  ? isEn
                    ? "Syncing..."
                    : "Đang nạp..."
                  : isEn
                    ? "Sync to VocabLoop"
                    : "Nạp vào VocabLoop"}
              </button>
              <Save set id={d.deck.id} />
            </div>
            <WordList list={d.list} />
          </>
        )}
        {toast && <Toast toast={toast} />}
      </div>
    </dialog>
  );
}
function Training() {
  const { isEn, present, active, profile, vault } = useStudy();
  const savedItems = profile.saved.map(get).filter(Boolean);
  const [test, setTest] = useState(active.testNumber);
  const [selected, select] = useState(
    vault && savedItems.length > 0 ? "saved" : active.id,
  );
  const options = [
    ...lessons.filter((l) => l.testNumber === test),
    {
      id: "saved",
      title: isEn ? "Saved Notebook words" : "Từ trong sổ tay",
      items: savedItems,
    },
  ];
  const matched = options.find((l) => l.id === selected && l.items.length > 0);
  const set = matched ?? options[0];
  return (
    <div className="exercise">
      <h2>
        {isEn
          ? "What would you like to review today?"
          : "Hôm nay bạn muốn học gì?"}
      </h2>
      <TestTabs
        value={test}
        onSelect={(t) => {
          setTest(t);
          select(lessons.find((l) => l.testNumber === t).id);
        }}
      />
      <div className="choices">
        {options.map((l) => (
          <button
            type="button"
            key={l.id}
            disabled={!l.items.length}
            onClick={() => select(l.id)}
            aria-pressed={l.id === set.id}
          >
            {l.p ? <span>{two(l.p)}</span> : <Bookmark />}
            {l.label || l.title}
            <small>
              {l.items.length} {isEn ? "words" : "từ"}
            </small>
          </button>
        ))}
      </div>
      <div className="row">
        <button
          type="button"
          className="btn solid"
          disabled={!set?.items?.length}
          onClick={() => present("cards", set.items, set.label || set.title)}
        >
          <Layers3 />
          Flashcard
        </button>
        {set?.test && (
          <button
            type="button"
            className="btn outline"
            onClick={() =>
              present("quiz", set.test.map(get), set.label, { fixed: true })
            }
          >
            <Zap />
            {isEn ? "5-Question Quiz" : "Quiz 5 câu"}
          </button>
        )}
      </div>
    </div>
  );
}
function Progress() {
  const { isEn, profile, go, authenticated } = useStudy();
  const streakCount = streak(profile.days);
  return (
    <div className="progress-modal-content">
      <div className="row status">
        <Ring known={profile.known.length} size={words.length} />
        <div>
          <h3>
            {isEn
              ? `Known ${profile.known.length}/${words.length} words`
              : `Đã thuộc ${profile.known.length}/${words.length} từ`}
          </h3>
          <span>
            {isEn
              ? `${streakCount}-day streak · ${profile.saved.length} saved`
              : `${streakCount} ngày liên tiếp · ${profile.saved.length} từ đã lưu`}
          </span>
        </div>
      </div>
      {lessons.map((l) => {
        const n = l.items.filter((w) => profile.known.includes(w.id)).length;
        const pct = l.items.length
          ? Math.round((n / l.items.length) * 100)
          : 0;
        return (
          <button
            type="button"
            key={l.id}
            className="meter"
            onClick={() => go(l.ordinal)}
          >
            <span className="split">
              T{l.testNumber} · P{l.p} · {l.label}
              <small>
                {n}/{l.items.length} <ChevronRight />
              </small>
            </span>
            <i>
              <em style={{ width: pct + "%" }} />
            </i>
          </button>
        );
      })}
      <h4>{isEn ? "Recent quiz scores" : "Kết quả quiz gần đây"}</h4>
      {profile.quiz.length ? (
        profile.quiz.slice(0, 4).map((r, i) => (
          <div key={i} className="split score-line">
            {r.title}
            <b>
              {r.score} / {r.n}
            </b>
          </div>
        ))
      ) : (
        <p>
          {isEn
            ? "No quiz attempts yet. Complete a 5-question quiz to track your scores here."
            : "Bạn chưa làm quiz nào. Hoàn thành 5 câu để xem kết quả ở đây."}
        </p>
      )}
      <div className="note">
        <Flame />
        <span>
          {isEn
            ? authenticated
              ? "A study day is logged whenever you flip cards, save words, mark words as known, or finish a quiz. Progress syncs automatically to your account."
              : "A study day is logged whenever you flip cards, save words, mark words as known, or finish a quiz. Progress is saved in this browser."
            : authenticated
              ? "Tính một ngày học khi bạn lật thẻ, lưu từ, đánh dấu đã thuộc hoặc hoàn thành quiz. Tiến độ tự động đồng bộ theo tài khoản của bạn."
              : "Tính một ngày học khi bạn lật thẻ, lưu từ, đánh dấu đã thuộc hoặc hoàn thành quiz. Tiến độ được lưu trên trình duyệt này."}
        </span>
      </div>
    </div>
  );
}
function Cards({ d }) {
  const {
    isEn,
    profile,
    set,
    toggle,
    close,
    speak,
    alert,
    syncingLoop,
    syncToVocabLoop,
    audioSettings,
    updateAudioSettings,
  } = useStudy();
  const [list, update] = useState(() => (d.list ?? []).filter(Boolean)),
    [i, at] = useState(0),
    [flip, turn] = useState(false),
    [reverseMode, setReverseMode] = useState(false),
    [end, finish] = useState(false);
  const swipeStartRef = useRef(null);
  const didSwipeAtRef = useRef(0);
  const lastAutoSpokenKeyRef = useRef("");
  const w = list[i],
    remaining = list.filter((r) => !profile.known.includes(r.id));

  useEffect(() => {
    if (end || !w || !audioSettings.autoPlay) {
      lastAutoSpokenKeyRef.current = "";
      return;
    }
    const shouldSpeak = !reverseMode || flip;
    if (!shouldSpeak) {
      lastAutoSpokenKeyRef.current = "";
      stopVocabAudio();
      return;
    }
    const speakKey = `${i}:${w.id}:${reverseMode ? "rev" : "norm"}:${audioSettings.accent}:${audioSettings.rate}`;
    if (lastAutoSpokenKeyRef.current === speakKey) return;
    lastAutoSpokenKeyRef.current = speakKey;
    speak(w.word, { isAutoPlay: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, end, w?.id, reverseMode, flip, audioSettings.autoPlay, audioSettings.accent, audioSettings.rate]);

  useEffect(() => () => stopVocabAudio(), []);

  function reset(a, notifyShuffle = false) {
    stopVocabAudio();
    lastAutoSpokenKeyRef.current = "";
    update(a);
    at(0);
    turn(false);
    finish(false);
    if (notifyShuffle) {
      alert(isEn ? "Cards shuffled" : "Đã trộn thứ tự thẻ");
    }
  }
  function move(j) {
    if (j < 0) return;
    stopVocabAudio();
    lastAutoSpokenKeyRef.current = "";
    if (j >= list.length) {
      finish(true);
      return;
    }
    turn(false);
    at(j);
  }
  function reverse() {
    if (Date.now() - didSwipeAtRef.current < 300) return;
    if (!flip) set({}, true);
    turn((prev) => !prev);
  }
  function rate(yes) {
    if (!w) return;
    if (profile.known.includes(w.id) !== yes) toggle("known", w.id);
    move(i + 1);
  }
  useEffect(() => {
    function key(e) {
      if (end || !w || e.altKey || e.metaKey || e.ctrlKey) return;
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        reverse();
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        move(i + 1);
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        move(i - 1);
        return;
      }
      if (e.key.toLowerCase() === "a") {
        e.preventDefault();
        speak(w.word);
        return;
      }
      if (e.key.toLowerCase() === "e" && w.source) {
        e.preventDefault();
        speak(w.source);
        return;
      }
      if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        stopVocabAudio();
        lastAutoSpokenKeyRef.current = "";
        turn(false);
        setReverseMode((prev) => !prev);
        return;
      }
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        reset(mix(list), true);
        return;
      }
      if (flip && e.key === "1") {
        e.preventDefault();
        rate(false);
        return;
      }
      if (flip && e.key === "2") {
        e.preventDefault();
        rate(true);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  if (!list.length) {
    return (
      <Empty
        text={
          isEn
            ? "There are no words in this deck to practice yet."
            : "Bộ thẻ này chưa có từ nào để luyện tập."
        }
        action={isEn ? "Close" : "Đóng"}
        onClick={close}
      />
    );
  }

  if (end || !w)
    return (
      <div className="ending">
        <div className="mini-onie" />
        <h2>{isEn ? "Session complete!" : "Hoàn thành lượt ôn!"}</h2>
        <p>
          {isEn
            ? `You know ${list.length - remaining.length}/${list.length} words in this session.`
            : `Bạn đã thuộc ${list.length - remaining.length}/${list.length} từ trong lượt này.`}
        </p>
        <div
          className="row"
          style={{ flexWrap: "wrap", justifyContent: "center" }}
        >
          <button type="button" className="btn outline" onClick={close}>
            {isEn ? "Finish" : "Kết thúc"}
          </button>
          {remaining.length > 0 && (
            <button
              type="button"
              className="btn outline"
              disabled={syncingLoop}
              onClick={() =>
                void syncToVocabLoop({
                  wordIds: remaining.map((r) => r.id),
                  setTitle: `Cam 21 · ${d.title} (Cần ôn)`,
                  openAfter: true,
                })
              }
            >
              <Zap />
              {syncingLoop
                ? isEn
                  ? "Syncing..."
                  : "Đang nạp..."
                : isEn
                  ? `Send ${remaining.length} tricky words to VocabLoop`
                  : `Đưa ${remaining.length} từ chưa nhớ vào VocabLoop`}
            </button>
          )}
          <button
            type="button"
            className="btn solid"
            onClick={() => reset(remaining.length ? remaining : d.list)}
          >
            <RotateCcw />
            {remaining.length
              ? isEn
                ? `Review ${remaining.length} remaining`
                : "Ôn " + remaining.length + " từ còn lại"
              : isEn
                ? "Study again"
                : "Học lại"}
          </button>
        </div>
      </div>
    );
  return (
    <div className="practice">
      <div className="split deck-caption">
        <span>{d.title}</span>
        <button type="button" onClick={() => reset(mix(list), true)}>
          <Shuffle />
          {isEn ? "Shuffle" : "Trộn thẻ"}
        </button>
      </div>
      <div
        className="audio-bar"
        role="group"
        aria-label={isEn ? "Audio settings" : "Cài đặt âm thanh"}
      >
        <button
          type="button"
          className={"audio-pill" + (audioSettings.autoPlay ? " active" : "")}
          aria-pressed={audioSettings.autoPlay}
          onClick={() =>
            updateAudioSettings({ autoPlay: !audioSettings.autoPlay })
          }
        >
          <Volume2 size={14} />
          {isEn
            ? `Auto-read: ${audioSettings.autoPlay ? "On" : "Off"}`
            : `Tự động đọc: ${audioSettings.autoPlay ? "Bật" : "Tắt"}`}
        </button>
        <button
          type="button"
          className={"audio-pill" + (reverseMode ? " active" : "")}
          aria-pressed={reverseMode}
          onClick={() => {
            stopVocabAudio();
            lastAutoSpokenKeyRef.current = "";
            turn(false);
            setReverseMode((v) => !v);
          }}
        >
          <ArrowLeftRight size={14} />
          {reverseMode
            ? isEn
              ? "VI → EN"
              : "Việt → Anh"
            : isEn
              ? "EN → VI"
              : "Anh → Việt"}
        </button>
        <div
          className="audio-seg"
          role="group"
          aria-label={isEn ? "Select accent" : "Chọn giọng"}
        >
          <button
            type="button"
            className={audioSettings.accent === "en-GB" ? "active" : ""}
            onClick={() => updateAudioSettings({ accent: "en-GB" })}
          >
            UK
          </button>
          <button
            type="button"
            className={audioSettings.accent === "en-US" ? "active" : ""}
            onClick={() => updateAudioSettings({ accent: "en-US" })}
          >
            US
          </button>
        </div>
        <div
          className="audio-seg"
          role="group"
          aria-label={isEn ? "Playback speed" : "Tốc độ đọc"}
        >
          <button
            type="button"
            className={audioSettings.rate === 0.8 ? "active" : ""}
            onClick={() => updateAudioSettings({ rate: 0.8 })}
          >
            0.8x
          </button>
          <button
            type="button"
            className={audioSettings.rate === 1 ? "active" : ""}
            onClick={() => updateAudioSettings({ rate: 1 })}
          >
            1x
          </button>
        </div>
      </div>
      <div className="flip-scene">
        <div
          className={"flip-card" + (flip ? " is-flipped" : "")}
          role="button"
          tabIndex={0}
          aria-pressed={flip}
          aria-label={
            flip
              ? isEn
                ? "Showing back — press Space to flip to front"
                : "Đang xem mặt sau — nhấn Space để lật về mặt trước"
              : isEn
                ? "Press Space or tap card to flip"
                : "Nhấn Space hoặc bấm vào thẻ để lật xem nghĩa"
          }
          onClick={reverse}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target === e.currentTarget) {
              e.preventDefault();
              reverse();
            }
          }}
          onTouchStart={(e) => {
            const t = e.touches[0];
            if (t) swipeStartRef.current = { x: t.clientX, y: t.clientY };
          }}
          onTouchEnd={(e) => {
            const start = swipeStartRef.current;
            swipeStartRef.current = null;
            const t = e.changedTouches[0];
            if (!start || !t) return;
            const dx = t.clientX - start.x;
            const dy = t.clientY - start.y;
            if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              didSwipeAtRef.current = Date.now();
              if (dx < 0) move(i + 1);
              else move(i - 1);
            }
          }}
        >
          <div className="flip-face flip-front" aria-hidden={flip}>
            <div className="split" onClick={(e) => e.stopPropagation()}>
              <span className="pos">
                {posLabel(w.pos, isEn)} · {paragraphLabel(w, isEn)}
              </span>
              <Save id={w.id} />
            </div>
            <div className="flip-body">
              {reverseMode ? (
                <>
                  <p className="answerTitle" style={{ marginBottom: 10 }} lang="vi">
                    {w.meaning}
                  </p>
                  <Synonyms w={w} />
                </>
              ) : (
                <>
                  <div className="flip-target" lang="en">
                    <b>{w.word}</b>
                  </div>
                  <div
                    className="row center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="ipa">/{w.ipa}/</span>
                    <Speak word={w.word} />
                  </div>
                  <div className="example" lang="en">
                    {highlight(w.phrase, w.asRead)}
                  </div>
                </>
              )}
            </div>
            <div className="flip-prompt">
              <RotateCcw size={15} />
              {isEn ? "Tap card or press " : "Bấm thẻ hoặc nhấn "}
              <kbd>Space</kbd>{" "}
              {reverseMode
                ? isEn
                  ? "to reveal English word"
                  : "để xem từ tiếng Anh"
                : isEn
                  ? "to reveal meaning"
                  : "để lật xem nghĩa"}
            </div>
          </div>

          <div className="flip-face flip-back" aria-hidden={!flip}>
            <div className="split" onClick={(e) => e.stopPropagation()}>
              <span className="pos" lang="en">
                {w.word} · /{w.ipa}/
              </span>
              <div className="row tight">
                <Speak word={w.word} />
                <Save id={w.id} />
              </div>
            </div>
            <div className="flip-body flip-back-body">
              {reverseMode ? (
                <>
                  <div
                    className="flip-target"
                    style={{ margin: "4px auto 2px" }}
                    lang="en"
                  >
                    <b>{w.word}</b>
                  </div>
                  <p className="answerTitle" lang="vi">
                    {w.meaning}
                  </p>
                </>
              ) : (
                <>
                  <p className="answerTitle" lang="vi">
                    {w.meaning}
                  </p>
                  <Synonyms w={w} />
                </>
              )}
              {w.source && (
                <div
                  className="flip-context"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flip-context-head">
                    <span>
                      {isEn ? "Original passage sentence" : "Câu gốc trong bài"}
                    </span>
                    <button
                      type="button"
                      className="flip-listen-btn"
                      onClick={() => speak(w.source)}
                    >
                      <Volume2 size={14} />
                      {isEn ? "Listen" : "Nghe câu ví dụ"}
                    </button>
                  </div>
                  <p lang="en">{highlight(w.source, w.asRead)}</p>
                  {w.translation && <small lang="vi">{w.translation}</small>}
                </div>
              )}
            </div>
            <div className="flip-prompt">
              <RotateCcw size={15} />
              {isEn ? "Press " : "Nhấn "}
              <kbd>Space</kbd>{" "}
              {isEn ? "to flip back to front" : "để lật về mặt trước"}
            </div>
          </div>
        </div>
      </div>
      {flip ? (
        <div className="row rating">
          <button
            type="button"
            className="btn outline"
            onClick={() => rate(false)}
          >
            <kbd>1</kbd> {isEn ? "Review again" : "Cần ôn lại"}
          </button>
          <button
            type="button"
            className="btn solid"
            onClick={() => rate(true)}
          >
            <Check />
            <kbd>2</kbd> {isEn ? "Got it" : "Đã thuộc"}
          </button>
        </div>
      ) : (
        <div className="row rating">
          <button type="button" className="btn solid" onClick={reverse}>
            <RotateCcw />
            {isEn ? "Flip card" : "Lật thẻ"} (<kbd>Space</kbd>)
          </button>
        </div>
      )}
      <div className="split controls">
        <button
          type="button"
          className="round"
          disabled={!i}
          onClick={() => move(i - 1)}
          aria-label={isEn ? "Previous card" : "Thẻ trước"}
        >
          <ChevronLeft />
        </button>
        <span>
          {i + 1} / {list.length}
        </span>
        <button
          type="button"
          className="round"
          onClick={() => move(i + 1)}
          aria-label={isEn ? "Next card" : "Thẻ tiếp"}
        >
          <ChevronRight />
        </button>
      </div>
      <div className="flip-kbd-hints">
        <span>
          <kbd>Space</kbd> {isEn ? "Flip" : "Lật thẻ"}
        </span>
        <span>
          <kbd>←</kbd>
          <kbd>→</kbd> {isEn ? "Prev/Next" : "Chuyển thẻ"}
        </span>
        <span>
          <kbd>A</kbd> {isEn ? "Speak word" : "Đọc từ"}
        </span>
        <span>
          <kbd>E</kbd> {isEn ? "Speak example" : "Đọc ví dụ"}
        </span>
        <span>
          <kbd>R</kbd> {isEn ? "Reverse" : "Đảo mặt"}
        </span>
        <span>
          <kbd>S</kbd> {isEn ? "Shuffle" : "Trộn"}
        </span>
        <span>
          <kbd>1</kbd>/<kbd>2</kbd> {isEn ? "Rate" : "Chấm nhớ"}
        </span>
      </div>
    </div>
  );
}
function Quiz({ d }) {
  const { isEn, set, close, present, syncingLoop, syncToVocabLoop } =
    useStudy();
  const build = () =>
    (d.fixed
      ? (d.list ?? []).filter((w) => w && trials[w.id])
      : mix(words.filter((w) => trials[w.id])).slice(0, 5)
    ).map((w) => ({ w, answers: mix(trials[w.id].slice(0, 4)) }));
  const [pool, generate] = useState(build),
    [i, at] = useState(0),
    [given, answer] = useState([]),
    [done, end] = useState(false);

  const current = pool[i];
  const w = current?.w;
  const answers = current?.answers ?? [];
  const right = w ? trials[w.id][0] : "";
  const a = given[i];
  let missed = pool
      .filter(({ w: item }, j) => given[j] !== trials[item.id][0])
      .map(({ w: item }) => item),
    score = pool.length - missed.length;

  function choose(option) {
    if (a || !option) return;
    answer((prev) => (prev[i] ? prev : [...prev, option]));
  }

  function next() {
    if (!a) return;
    if (i < pool.length - 1) at(i + 1);
    else {
      end(true);
      set(
        (old) => ({
          quiz: [{ title: d.title, score, n: pool.length }, ...old.quiz].slice(
            0,
            10,
          ),
        }),
        true,
      );
    }
  }

  useEffect(() => {
    if (done || !w) return;
    function onKey(e) {
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (!a) {
        const lower = e.key.toLowerCase();
        const idx = ["1", "2", "3", "4"].indexOf(e.key);
        const letterIdx = ["a", "b", "c", "d"].indexOf(lower);
        const pick = idx >= 0 ? idx : letterIdx;
        if (pick >= 0 && answers[pick]) {
          e.preventDefault();
          choose(answers[pick]);
        }
        return;
      }
      if (e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        next();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!pool.length || !w) {
    return (
      <Empty
        text={
          isEn
            ? "No quiz questions are available for this selection."
            : "Chưa có câu hỏi quiz cho mục này."
        }
        action={isEn ? "Close" : "Đóng"}
        onClick={close}
      />
    );
  }

  if (done)
    return (
      <div className="ending">
        <div className="mini-onie" />
        <h2>
          {score} / {pool.length} {isEn ? "correct" : "câu chính xác"}
        </h2>
        <p>
          {missed.length
            ? isEn
              ? `Let's review ${missed.map((item) => item.word).join(", ")}.`
              : "Cùng ôn lại " +
                missed.map((item) => item.word).join(", ") +
                " nhé."
            : isEn
              ? `You nailed all ${pool.length}/${pool.length} expressions in this quiz!`
              : `Bạn đã nhận ra trọn vẹn ${pool.length}/${pool.length} cách diễn đạt trong bài.`}
        </p>
        <div
          className="row"
          style={{ flexWrap: "wrap", justifyContent: "center" }}
        >
          <button
            type="button"
            className="btn outline"
            onClick={() => {
              end(false);
              generate(build());
              at(0);
              answer([]);
            }}
          >
            <RotateCcw />
            {isEn ? "Try again" : "Làm lại"}
          </button>
          {missed.length ? (
            <>
              <button
                type="button"
                className="btn outline"
                disabled={syncingLoop}
                onClick={() =>
                  void syncToVocabLoop({
                    wordIds: missed.map((m) => m.id),
                    setTitle: `Cam 21 · ${d.title} (Câu sai)`,
                    openAfter: true,
                  })
                }
              >
                <Zap />
                {syncingLoop
                  ? isEn
                    ? "Syncing..."
                    : "Đang nạp..."
                  : isEn
                    ? "Send missed words to VocabLoop"
                    : "Đưa câu sai vào VocabLoop"}
              </button>
              <button
                type="button"
                className="btn solid"
                onClick={() =>
                  present(
                    "cards",
                    missed,
                    isEn ? "Review missed words" : "Ôn câu sai",
                  )
                }
              >
                {isEn ? "Review missed" : "Ôn câu sai"}
              </button>
            </>
          ) : (
            <button type="button" className="btn solid" onClick={close}>
              {isEn ? "Done" : "Hoàn thành"}
            </button>
          )}
        </div>
      </div>
    );
  return (
    <div className="practice quiz">
      <div className="split deck-caption">
        <span>{d.title}</span>
        <b>
          {isEn ? "Question" : "Câu"} {i + 1} / {pool.length}
        </b>
      </div>
      <div className="steps">
        {pool.map(({ w: item }, j) => (
          <i
            key={item.id}
            className={
              given[j]
                ? given[j] === trials[item.id][0]
                  ? "correct"
                  : "incorrect"
                : j === i
                  ? "current"
                  : ""
            }
          />
        ))}
      </div>
      <h3>
        {isEn
          ? "Which expression is closest in meaning to the highlighted word?"
          : "Cách diễn đạt nào gần nghĩa nhất với từ được tô màu?"}
      </h3>
      <div className="quiz-q" lang="en">
        {highlight(w.phrase, w.asRead)}
      </div>
      <div className="choicegrid">
        {answers.map((o, j) => (
          <button
            type="button"
            key={j}
            disabled={!!a}
            className={
              a && o === right ? "correct" : a === o ? "incorrect" : ""
            }
            onClick={() => choose(o)}
          >
            <b>{"ABCD"[j]}</b>
            <span lang="en">{o}</span>
            {a && o === right && <Check />}
            {a === o && o !== right && <X />}
          </button>
        ))}
      </div>
      {a && (
        <div className="feedback" role="status">
          <b>
            {a === right
              ? isEn
                ? "Correct!"
                : "Chính xác!"
              : isEn
                ? `The correct answer is “${right}”.`
                : "Đáp án đúng là “" + right + "”."}
          </b>{" "}
          <span lang="vi">{trials[w.id][4]}</span>
        </div>
      )}
      <button
        type="button"
        className="btn solid continue"
        disabled={!a}
        onClick={next}
      >
        {i === pool.length - 1
          ? isEn
            ? "See results"
            : "Xem kết quả"
          : isEn
            ? "Next question"
            : "Câu tiếp theo"}
        <ArrowRight />
      </button>
      <div className="flip-kbd-hints">
        <span>
          <kbd>A</kbd>–<kbd>D</kbd> / <kbd>1</kbd>–<kbd>4</kbd>{" "}
          {isEn ? "Pick answer" : "Chọn đáp án"}
        </span>
        <span>
          <kbd>Enter</kbd> {isEn ? "Continue" : "Tiếp tục"}
        </span>
      </div>
    </div>
  );
}
