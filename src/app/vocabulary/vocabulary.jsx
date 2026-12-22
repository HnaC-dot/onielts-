"use client";
import { useState, useRef, useEffect, useContext, createContext } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  MoonStar,
  Landmark,
  BrainCircuit,
  Rabbit,
  BusFront,
  History,
  Flower2,
  School,
  Globe,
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
  words,
  get,
  labels,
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
const paragraphLabel = (w) =>
  w.paragraph === "Mở bài" ? w.paragraph : "Đoạn " + w.paragraph;
const storeKey = "onielts:vocabulary:cam21-t1:v1";
const init = { saved: [], sets: [], known: [], quiz: [], days: [], recent: 0 };
const load = () => {
  try {
    return { ...init, ...JSON.parse(localStorage.getItem(storeKey) || "{}") };
  } catch {
    return init;
  }
};
function day(offset = 0) {
  let d = new Date();
  d.setDate(d.getDate() - offset);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join("-");
}
function streak(dates) {
  let n = 0,
    i = dates.includes(day()) ? 0 : 1;
  while (dates.includes(day(i++))) n++;
  return n;
}
const join = (list, id) =>
  list.includes(id) ? list.filter((i) => i !== id) : [...list, id];
export default function Vocabulary({
  passage: p,
  notebook: vault,
  authenticated = false,
}) {
  const router = useRouter();
  const [snapshot, setProfile] = useState(null),
    [modal, setModal] = useState(null),
    [toast, setToast] = useState(""),
    [tab, setTab] = useState(0),
    [query, setQuery] = useState(""),
    [syncingLoop, setSyncingLoop] = useState(false),
    [audioSettings, setAudioSettings] = useState(DEFAULT_VOCAB_AUDIO_SETTINGS);
  const timeout = useRef();
  const profile = snapshot ?? init;
  function alert(msg) {
    clearTimeout(timeout.current);
    setToast(msg);
    timeout.current = setTimeout(() => setToast(""), 2400);
  }
  function set(change, touch = false) {
    setProfile((state) => {
      const old = state ?? load();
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
      const saved = load();
      setProfile(p ? { ...saved, recent: p } : saved);
      setAudioSettings(loadVocabAudioSettings());
    };
    const frame = requestAnimationFrame(sync);
    const onStorage = (e) => {
      if (e.key === storeKey) setProfile(load());
    };
    const unsubscribeAudio = subscribeVocabAudioSettings(setAudioSettings);
    window.addEventListener("storage", onStorage);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timeout.current);
      unsubscribeAudio();
      window.removeEventListener("storage", onStorage);
    };
  }, [p]);
  function updateAudioSettings(patch) {
    setAudioSettings((prev) => {
      const next = { ...prev, ...patch };
      saveVocabAudioSettings(next);
      return next;
    });
  }
  useEffect(() => {
    if (!snapshot) return;
    try {
      const value = JSON.stringify(snapshot);
      if (localStorage.getItem(storeKey) !== value)
        localStorage.setItem(storeKey, value);
    } catch {
      const timer = setTimeout(
        () => alert("Tiến độ chỉ được lưu trong phiên này."),
        0,
      );
      return () => clearTimeout(timer);
    }
  }, [snapshot]);
  const go = (to, library = false) => {
    setModal(null);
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
        alert("Vui lòng đăng nhập để nạp từ sang VocabLoop (FSRS).");
        router.push("/auth?next=" + encodeURIComponent(vault ? "/vocabulary/so-tay" : url(p)));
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
          alert(data.error || "Chưa thể nạp sang VocabLoop lúc này.");
        }
        return null;
      }
      if (!silent) {
        const msg =
          data.importedCount > 0
            ? `Đã nạp ${data.importedCount} từ vào VocabLoop (FSRS)` +
              (data.skippedCount > 0 ? ` · ${data.skippedCount} từ đã có sẵn` : "")
            : "Tất cả từ này đã có sẵn trong VocabLoop!";
        alert(msg);
      }
      if (openAfter && data.set?.id) {
        setModal(null);
        router.push(
          "/flashcards?set=" + encodeURIComponent(data.set.id) + "&mode=flip",
        );
      }
      return data;
    } catch {
      if (!silent) alert("Lỗi kết nối khi nạp sang VocabLoop.");
      return null;
    } finally {
      if (!silent) setSyncingLoop(false);
    }
  }
  function toggle(k, id) {
    const existed = profile[k].includes(id);
    set((s) => ({ [k]: join(s[k], id) }), k !== "sets");
    if (k === "saved" && !existed && authenticated) {
      void syncToVocabLoop({ wordIds: [id], silent: true });
      alert("Đã lưu “" + get(id).word + "” vào Sổ tay & VocabLoop");
      return;
    }
    if (k !== "known")
      alert(
        existed
          ? "Đã bỏ lưu"
          : k === "sets"
            ? "Đã lưu bộ từ vào Sổ tay"
            : "Đã lưu “" + get(id).word + "” vào Sổ tay",
      );
  }
  function speak(w, opts = {}) {
    void playVocabAudio(w, {
      accent: opts.accent ?? audioSettings.accent,
      rate: opts.rate ?? audioSettings.rate,
      isAutoPlay: Boolean(opts.isAutoPlay),
    });
  }
  const present = (name, list = [], title = "", opt = {}) => {
    setModal({ name, list, title, ...opt });
  };
  const openDeck = (d) =>
    d.id?.startsWith("p")
      ? go(d.ordinal)
      : present("set", d.items, d.title, { deck: d });
  const active = lessons[(p || profile.recent || 1) - 1] ?? lessons[0];
  const value = {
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
    close: () => setModal(null),
    authenticated,
    syncingLoop,
    syncToVocabLoop,
    audioSettings,
    updateAudioSettings,
    tab,
    setTab,
    query,
    setQuery,
  };
  return (
    <Workspace.Provider value={value}>
      <div id="vocabulary-app" lang="vi">
        <Header />
        {vault ? (
          <Notebook />
        ) : p ? (
          <Article key={p} lesson={active} />
        ) : (
          <Library />
        )}
        {modal && <Modal key={modal.name} data={modal} />}
        {toast && !modal && (
          <div className="toast" role="status">
            <CheckCircle2 />
            {toast}
          </div>
        )}
      </div>
    </Workspace.Provider>
  );
}
function Header() {
  const { go, profile, present, vault, active } = useStudy();
  return (
    <div className="header subheader" role="navigation" aria-label="Điều hướng từ vựng">
      <div className="bound nav">
        <nav>
          <button className={!vault ? "here" : ""} onClick={() => go(0)}>
            <Compass />
            Học theo bài
          </button>
          <button className={vault ? "here" : ""} onClick={() => go(0, true)}>
            <Bookmark />
            Sổ tay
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
            className="sub-action"
            onClick={() => present("training", active.items, active.title)}
          >
            <Layers3 size={16} />
            Lật thẻ nhanh
          </button>
          <button
            className="streak"
            onClick={() => present("progress")}
            title="Chuỗi ngày học & Tiến độ"
          >
            <Flame color="#f07823" fill="#ffb438" />
            {streak(profile.days)} ngày
          </button>
        </div>
      </div>
    </div>
  );
}
function Banner() {
  const { go, active, profile, present } = useStudy();
  const started = profile.recent !== 0;
  return (
    <section className="banner">
      <div className="hero-text">
        <div className="eyebrow">
          <Sparkles size={17} /> IELTS VOCABULARY
        </div>
        <h1>
          Săn từ cùng{" "}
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
          Mỗi bài đọc, 50 từ vựng và 150 cách diễn đạt gần nghĩa.{" "}
          <br className="desktop" />
          Cambridge IELTS 21 · {testNumbers.length} đề Reading · {words.length} mục từ.
        </p>
        <div className="hero-cta">
          <button className="btn solid" onClick={() => go(active.ordinal)}>
            {started ? "Học tiếp" : "Bắt đầu học"}
            <ArrowRight />
          </button>
          <button
            className="btn light"
            onClick={() => present("quiz", words, "Thử thách nhanh")}
          >
            <Zap fill="#ffbf38" color="#cf7a05" />
            Quiz nhanh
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
  const { profile, toggle } = useStudy(),
    key = set ? "sets" : "saved",
    on = profile[key].includes(id),
    desc =
      (on ? "Bỏ lưu " : "Lưu ") +
      (set ? "bộ từ" : "từ") +
      " " +
      (set ? decks.find((d) => d.id === id)?.title : get(id)?.word);
  return (
    <button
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
const covers = {
  "p2-1": [MoonStar, "#142b56", "#5666a8", "#fde9bf"],
  "p2-2": [Landmark, "#874f37", "#cd8350", "#ffe2ae"],
  "p2-3": [BrainCircuit, "#005759", "#188a88", "#b5f7df"],
  "p3-1": [Rabbit, "#6b502d", "#b39659", "#fff6ba"],
  "p3-2": [BusFront, "#7d382d", "#db7554", "#ffe5ae"],
  "p3-3": [History, "#413754", "#967392", "#fce0c0"],
  "p4-1": [Flower2, "#24584b", "#55937c", "#eaf7b0"],
  "p4-2": [School, "#294671", "#5487b0", "#ffe7b4"],
  "p4-3": [Globe, "#6f3f32", "#b67a4b", "#ffecb6"],
};
function Art({ lesson }) {
  const { id, short, p } = lesson;
  if (covers[id]) {
    const [Icon, deep, mid, ink] = covers[id];
    return (
      <div
        className="symbol"
        aria-label={short}
        role="img"
        style={{ "--deep": deep, "--mid": mid, "--cover-ink": ink }}
      >
        <div className="circle" />
        <div className="focusicon"><Icon /></div>
        <div className="letter">{short}</div>
        <i>✦</i><em>✦</em>
      </div>
    );
  }
  return (
    <div
      role="img"
      aria-label={
        [
          "Hai chị em ngắm tranh trong phòng trưng bày",
          "Chiếc thuyền trên mặt hồ dưới trăng",
          "Cánh đồng mía và bát đường",
        ][p - 1]
      }
      className={"art scene" + p}
    />
  );
}
function Deck({ d }) {
  const { profile, openDeck } = useStudy(),
    n = d.items.filter((w) => profile.known.includes(w.id)).length,
    actual = d.id.startsWith("p"),
    topic = d.id.startsWith("t"),
    lesson = lessons[(d.ordinal ?? d.p) - 1];
  return (
    <article className={"deck " + lesson.tone}>
      <div className="cover">
        <Art lesson={lesson} />
        <span className="p-num">
          {actual ? "Passage " + d.p : topic ? "Chủ đề" : "Top 20"}
        </span>
        <Save id={d.id} set />
      </div>
      <div className="deck-text">
        <div className="deck-label">
          {actual
            ? "Cambridge 21  ·  Test " + d.testNumber
            : topic
              ? "Test " + d.testNumber + "  ·  Passage " + d.p
              : "Kho 786 bài đọc"}
        </div>
        <h3>
          {actual ? (
            <Link prefetch={false} href={url(d.ordinal)} title={d.title}>
              {d.label}
            </Link>
          ) : (
            <button onClick={() => openDeck(d)}>{d.title}</button>
          )}
        </h3>
        <div className="bits">
          <span>
            <BookOpen />
            {d.items.length} từ
          </span>
          <span>
            <ArrowLeftRight />
            {d.items.length * 3} từ gần nghĩa
          </span>
        </div>
        <div className="cardfoot">
          <div className="tiny-progress">
            <div>
              <i style={{ width: (n / d.items.length) * 100 + "%" }} />
            </div>
            {n}/{d.items.length}
          </div>
          <span className="open">
            {n ? "Học tiếp" : "Khám phá"}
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
        <button onClick={() => setQ("")} aria-label="Xóa tìm kiếm">
          <X />
        </button>
      )}
    </label>
  );
}
function TestTabs({ value, onSelect }) {
  return (
    <div className="testnav" role="group" aria-label="Chọn đề Cambridge 21">
      {testNumbers.map((t) => (
        <button key={t} aria-pressed={value === t} onClick={() => onSelect(t)}>
          Test {t}
        </button>
      ))}
    </div>
  );
}
// Real links also filter the server-rendered list before hydration on slow devices.
function TestLinks({ value }) {
  return (
    <nav className="testnav" aria-label="Chọn đề Cambridge 21">
      {[0, ...testNumbers].map((t) => {
        const href = rootPath + (t ? "?test=" + t : "") + "#library";
        return (
          <a
            key={t}
            href={href}
            aria-current={value === t ? "page" : undefined}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              window.history.replaceState(null, "", href);
            }}
          >
            {t ? "Test " + t : "Tất cả"}
          </a>
        );
      })}
    </nav>
  );
}
function Library() {
  const requested = Number(useSearchParams().get("test"));
  const test = testNumbers.includes(requested) ? requested : 0;
  const { profile, tab, setTab, query: q, setQuery: setQ, go } = useStudy();
  const options = [
    ["Theo đề thi", BookOpen],
    ["Theo chủ đề", LayoutGrid],
    ["Từ hay gặp", TrendingUp],
    ["Đã lưu", Bookmark],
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
    return normal([d.title, d.label, d.short, d.subtitle, d.heading, ref].join(" ")).includes(normal(q));
  });
  const results = normal(q)
    ? [...new Set(all.flatMap((d) => d.items))].filter((w) => search(w, q))
    : [];
  return (
    <div className="bound home">
      <Banner />
      <section className="library" id="library">
        <div className="spread lib-title">
          <h2>Bộ sưu tập từ vựng</h2>
          <Find q={q} setQ={setQ} placeholder="Tìm bộ từ hoặc từ vựng…" />
        </div>
        <div className="row filters">
          {options.map(([name, Icon], i) => (
            <button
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
        {tab === 0 && <TestLinks value={test} />}
        {tab === 2 && (
          <p className="explain">
            Mỗi bộ chọn 20 mục trong 4 đề Cambridge 21 theo số bài có mặt từ này trong 786
            bài đọc. Tần suất tính cả biến thể và từ đồng hình khác nghĩa.
          </p>
        )}
        {filtered.length > 0 && <Decks all={filtered} />}
        {results.length > 0 && (
          <section className="results">
            <h3>{results.length} từ phù hợp</h3>
            <WordList key={test + "-" + q} list={results} compact />
          </section>
        )}
        {!results.length && !filtered.length && (
          <Empty
            text={
              tab === 3 && !q
                ? "Bấm biểu tượng đánh dấu trên bìa để lưu bộ từ đầu tiên."
                : "Không tìm thấy mục phù hợp. Thử từ khóa khác nhé."
            }
            action={tab === 3 ? "Xem các bộ từ" : "Xóa tìm kiếm"}
            onClick={() => {
              setQ("");
              if (tab === 3) setTab(0);
            }}
          />
        )}
      </section>
      <section className="feature">
        <div>
          <div className="eyebrow">
            <Lightbulb /> ĐỌC CÙNG ONIE
          </div>
          <h2>“Champion” có phải lúc nào cũng là nhà vô địch?</h2>
          <p>
            Khám phá hai nghĩa của một từ qua câu chuyện sưu tầm tranh của chị
            em Davies.
          </p>
          <button className="link" onClick={() => go(1)}>
            Đọc bài tương tác <ArrowRight />
          </button>
        </div>
        <div className="sample">
          <div className="spread">
            <b>champion</b>
            <Speak word="champion" />
          </div>
          <div className="example">
            a <mark>champion</mark> of contemporary French art
          </div>
          <span>người nhiệt thành ủng hộ</span>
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
      <button className="link" onClick={onClick}>
        {action}
        <ArrowRight />
      </button>
    </div>
  );
}
function Speak({ word }) {
  const { speak } = useStudy();
  return (
    <button
      className="speak"
      onClick={() => speak(word)}
      title={"Nghe " + word}
      aria-label={"Nghe " + word}
    >
      <Volume2 />
    </button>
  );
}
function Notebook() {
  const { profile, present, go, authenticated, syncingLoop, syncToVocabLoop } =
    useStudy();
  const list = profile.saved.map(get).filter(Boolean),
    sets = profile.sets
      .map((id) => decks.find((d) => d.id === id))
      .filter(Boolean);
  return (
    <div className="bound vault">
      <div className="eyebrow">
        <NotebookPen /> VOCABULARY
      </div>
      <h1>Sổ tay của mình</h1>
      <p>
        {sets.length} bộ từ &nbsp;·&nbsp; {list.length} từ đã lưu
        {authenticated
          ? " · Tự động đồng bộ sang VocabLoop khi lưu từ mới"
          : " trên trình duyệt này"}
      </p>
      {!!sets.length && <Decks all={sets} />}
      <div className="spread shelf">
        <h2>Từ đã lưu</h2>
        <div className="row">
          {!!list.length && (
            <>
              <button
                className="btn solid"
                onClick={() => present("cards", list, "Sổ tay của mình")}
              >
                <Layers3 />
                Lật thẻ 3D
              </button>
              <button
                className="btn outline"
                disabled={syncingLoop}
                onClick={() =>
                  void syncToVocabLoop({
                    wordIds: list.map((w) => w.id),
                    setTitle: "Săn từ cùng Onie · Sổ tay",
                    openAfter: true,
                  })
                }
              >
                <Zap />
                {syncingLoop ? "Đang nạp..." : "Ôn FSRS trong VocabLoop"}
              </button>
            </>
          )}
          {!list.length && (
            <Link href="/flashcards" prefetch={false} className="btn outline">
              <Zap />
              Mở VocabLoop (FSRS)
            </Link>
          )}
        </div>
      </div>
      {list.length ? (
        <WordList list={list} />
      ) : (
        <Empty
          text="Bấm biểu tượng đánh dấu bên cạnh một từ trong bài để lưu vào đây (tự đồng bộ sang VocabLoop khi đã đăng nhập)."
          action="Chọn bài để học"
          onClick={() => go(0)}
        />
      )}
    </div>
  );
}
function Known({ w, full = false }) {
  const { profile, toggle } = useStudy(),
    on = profile.known.includes(w.id);
  return (
    <button
      className={"known " + (on ? "yes" : "")}
      aria-pressed={on}
      aria-label={(on ? "Đã thuộc " : "Đánh dấu đã thuộc ") + w.word}
      title={on ? "Bỏ đánh dấu đã thuộc" : "Đánh dấu đã thuộc"}
      onClick={() => toggle("known", w.id)}
    >
      {on ? <CheckCircle2 /> : <Check />}
      {full && (on ? "Đã thuộc" : "Đánh dấu đã thuộc")}
    </button>
  );
}
function highlight(text, term) {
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
  const ref = useRef();
  useEffect(() => {
    const el = ref.current,
      b = el.getBoundingClientRect();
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
          <b>{w.word}</b>
          <Speak word={w.word} />
          <span className="ipa">/{w.ipa}/</span>
          <span className="pos">{labels[w.pos]}</span>
        </div>
        <div className="row tight">
          <Save id={w.id} />
          <Known w={w} />
          {close && (
            <button
              className="round"
              aria-label="Đóng nghĩa từ"
              onClick={close}
            >
              <X />
            </button>
          )}
        </div>
      </div>
      <p className="meaning">{w.meaning}</p>
      <Synonyms w={w} />
      <div className="note">
        <Lightbulb />
        <span>{w.note}</span>
      </div>
    </div>
  );
}
function PassageStop({ info, first }) {
  const [id, title, intro, sentence] = info,
    w = get(id);
  const [selected, select] = useState(null),
    [vi, setVi] = useState(false);
  return (
    <section className="stop">
      <h3>{title}</h3>
      <p>{intro}</p>
      <div className="reading-box">
        <div className="split">
          <span>
            <Quote size={17} /> {paragraphLabel(w)}
          </span>
          <button className="link" aria-pressed={vi} onClick={() => setVi(!vi)}>
            <Languages />
            {vi ? "Ẩn bản dịch" : "Xem bản dịch"}
          </button>
        </div>
        <div className="excerpt" lang="en">
          {sentence.split(/(\[\d+\|[^\]]+\])/).map((a, i) => {
            let m = a.match(/^\[(\d+)\|(.+)\]$/);
            if (!m) return a;
            const n = +m[1];
            return (
              <button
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
        {vi && <div className="translation">{w.translation}</div>}
        {selected ? (
          <WordLine w={get(selected)} close={() => select(null)} />
        ) : (
          first && (
            <div className="hint">
              <MousePointerClick />
              Bấm vào từ được tô màu để xem nghĩa và ba cách diễn đạt gần nghĩa.
            </div>
          )
        )}
      </div>
    </section>
  );
}
function WordRow({ w }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={"wordrow " + (open ? "expanded" : "")}>
      <div className="wordtop">
        <button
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
          className="def"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          <span>{w.meaning}</span>
          <small>{w.synonyms.map((a) => a.en).join(" · ")}</small>
        </button>
        <div className="row tight">
          <Save id={w.id} />
          <Known w={w} />
          <button
            className="round more"
            aria-expanded={open}
            aria-label={"Xem chi tiết " + w.word}
            onClick={() => setOpen(!open)}
          >
            <ChevronDown />
          </button>
        </div>
      </div>
      {open && (
        <div className="detail">
          <div className="row tags">
            <span className="pos">{labels[w.pos]}</span>
            <span>
              Test {w.testNumber} · Passage {w.passage} · {paragraphLabel(w)}
            </span>
            <span title={"Các dạng được tính gồm " + w.forms.join(", ")}>
              Có trong {w.frequency}/786 bài
            </span>
          </div>
          <Synonyms w={w} />
          <div className="excerpt" lang="en">
            {highlight(w.source, w.phrase)}
          </div>
          <div className="translation">{w.translation}</div>
          <div className="note">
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
  const { profile } = useStudy();
  const filtered = list.filter(
    (w) =>
      search(w, q) &&
      (sort !== "new" || !profile.known.includes(w.id)) &&
      (sort !== "q" || w.note.startsWith("Câu ")),
  );
  if (sort === "freq") filtered.sort((a, b) => b.frequency - a.frequency);
  const count = Math.ceil(filtered.length / 10),
    cur = Math.min(page, Math.max(count - 1, 0));
  function goto(n) {
    setPage(n);
    ref.current.scrollIntoView({ block: "start" });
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
            placeholder="Tìm từ trong danh sách…"
          />
          <select
            value={sort}
            aria-label="Lọc và sắp xếp"
            onChange={(e) => {
              order(e.target.value);
              setPage(0);
            }}
          >
            <option value="all">Tất cả từ</option>
            <option value="new">Chưa thuộc</option>
            <option value="freq">Hay gặp trước</option>
            <option value="q">Liên hệ câu hỏi</option>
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
                ? "Bạn đã thuộc hết các từ trong bộ này."
                : "Chưa có từ phù hợp."
            }
            action="Xem tất cả"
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
            aria-label="Trang trước"
            disabled={!cur}
            onClick={() => goto(cur - 1)}
          >
            <ChevronLeft />
          </button>
          {Array.from({ length: count }, (_, i) => i)
            .filter((i) => Math.abs(cur - i) < 3 || count <= 5)
            .map((i) => (
              <button
                key={i}
                onClick={() => goto(i)}
                aria-current={i === cur ? "page" : undefined}
              >
                {i + 1}
              </button>
            ))}
          <button
            aria-label="Trang sau"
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
  return (
    <div className="ring" style={{ "--fill": (known / size) * 100 + "%" }}>
      <b>{Math.round((known / size) * 100)}%</b>
    </div>
  );
}
function Jump({ active, idx, children }) {
  return (
    <button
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
  const { go, present, profile, syncingLoop, syncToVocabLoop } = useStudy();
  const [section, setSection] = useState(1),
    n = l.items.filter((w) => profile.known.includes(w.id)).length;
  useEffect(() => {
    const scroll = () => {
      let s = 1;
      for (let i = 1; i <= 4; i++)
        if (
          (document.getElementById("part-" + i)?.getBoundingClientRect().top ??
            Infinity) < 180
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
        <button onClick={() => go(0)}>
          <ArrowLeft />
          Vocabulary
        </button>
        <ChevronRight />
        <button onClick={() => go(0)}>Cambridge 21</button>
        <ChevronRight />
        <span>Test {l.testNumber}</span>
        <ChevronRight />
        <b>Passage {l.p}</b>
      </div>
      <article>
        <div className="storyHead">
          <div className="storyTitle">
            <div className="eyebrow">
              <BookOpen />
              IELTS READING <i /> {l.short}
            </div>
            <h1 className={l.title.length > 42 ? "longtitle" : undefined}>{l.title}</h1>
            <p>{l.lead}</p>
            <div className="row act">
              <button className="btn solid" onClick={flash}>
                <Layers3 />
                Lật thẻ 3D
              </button>
              <button className="btn light" onClick={quiz}>
                <Zap color="#ce7904" fill="#ffc334" />
                Quiz nhanh
              </button>
              <button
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
                {syncingLoop ? "Đang nạp..." : "Nạp VocabLoop"}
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
                01 <i /> Đọc tương tác
              </div>
              <h2>{l.heading}</h2>
              <p>{l.intro}</p>
              {l.stops.map((s, i) => (
                <PassageStop key={s[0]} info={s} first={i === 0} />
              ))}
            </section>
            <section className="block" id="part-2">
              <div className="section-kicker">
                02 <i /> Paraphrase
              </div>
              <h2>Đề bài đã đổi từ thế nào?</h2>
              <p>
                Đọc hai cách diễn đạt rồi thử đoán mối liên hệ. Bấm vào từng cặp
                để kiểm tra suy luận của bạn.
              </p>
              <div className="pairs">
                {l.pairs.map(([no, a, b, ex]) => (
                  <details key={a}>
                    <summary>
                      <small>Câu {no}</small>
                      <span>{a}</span>
                      <ArrowLeftRight />
                      <b>{b}</b>
                      <ChevronDown />
                    </summary>
                    <p>{ex}</p>
                  </details>
                ))}
              </div>
            </section>
            <section className="block" id="part-3">
              <div className="section-kicker">
                03 <i /> Từ vựng theo bài
              </div>
              <h2>50 từ và cụm từ cần nhớ</h2>
              <p>
                Mở từng mục để xem câu gốc và cách dùng. Ba gợi ý gần nghĩa có
                thể khác nhau về sắc thái hoặc cấu trúc.
              </p>
              <WordList list={l.items} />
            </section>
            <section className="block" id="part-4">
              <div className="section-kicker">
                04 <i /> Tự kiểm tra
              </div>
              <div className="quiz-call">
                <div>
                  <h2>Bạn nhớ được bao nhiêu?</h2>
                  <p>
                    Chọn cách diễn đạt gần nghĩa trong 5 cụm trích từ bài vừa
                    đọc.
                  </p>
                  <button className="btn solid" onClick={quiz}>
                    Làm quiz ngay
                    <ArrowRight />
                  </button>
                </div>
                <div className="mini-onie" />
              </div>
              <div className="next-lesson">
                <span>Đọc tiếp</span>
                <button className="link" onClick={() => go(next.ordinal)}>
                  Test {next.testNumber} · Passage {next.p} · {next.label}
                  <ArrowRight />
                </button>
              </div>
            </section>
          </div>
          <aside className="side">
            <div className="aside-card">
              <div className="row">
                <Ring known={n} size={50} />
                <div>
                  <b>Tiến độ của bạn</b>
                  <span>Đã thuộc {n}/50 từ</span>
                </div>
              </div>
              <div className="toc">
                <h4>Nội dung bài học</h4>
                <Jump idx={1} active={section}>
                  Đọc tương tác
                </Jump>
                <Jump idx={2} active={section}>
                  Nhận diện paraphrase
                </Jump>
                <Jump idx={3} active={section}>
                  Danh sách 50 từ
                </Jump>
                <Jump idx={4} active={section}>
                  Quiz cuối bài
                </Jump>
              </div>
              <a
                className="btn pdf"
                href={"/vocabulary-files/" + l.pdf}
                download={l.pdf}
              >
                <Download />
                Tải bộ từ PDF
              </a>
              <a
                className="btn external"
                href={`/tests/${l.source}?mode=part&part=${l.p}`}
                target="_blank"
                rel="noreferrer"
              >
                Mở đề trên onielts.vn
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
  const { close, present, toast, syncingLoop, syncToVocabLoop } = useStudy();
  const ref = useRef();
  useEffect(() => {
    let el = ref.current,
      prev = document.activeElement,
      overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    el.querySelector(".flip-card, .flip-target")?.focus({ preventScroll: true });
    return () => {
      el.close();
      document.body.style.overflow = overflow;
      if (prev?.isConnected) prev.focus({ preventScroll: true });
    };
  }, []);
  const info = {
    training: ["Luyện tập", Zap],
    progress: ["Tiến độ học tập", ChartNoAxesColumn],
    cards: ["Flashcard", Layers3],
    quiz: ["Quiz nhanh", Zap],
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
          <button aria-label="Đóng" className="round" onClick={close}>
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
                className="btn solid"
                onClick={() => present("cards", d.list, d.title)}
              >
                <Layers3 />
                Lật {d.list.length} thẻ 3D
              </button>
              <button
                className="btn outline"
                disabled={syncingLoop}
                onClick={() =>
                  void syncToVocabLoop({
                    deckId: d.deck.id,
                    openAfter: true,
                  })
                }
              >
                <Zap />
                {syncingLoop ? "Đang nạp..." : "Nạp vào VocabLoop"}
              </button>
              <Save set id={d.deck.id} />
            </div>
            <WordList list={d.list} />
          </>
        )}
        {toast && (
          <div className="toast" role="status">
            <CheckCircle2 />
            {toast}
          </div>
        )}
      </div>
    </dialog>
  );
}
function Training() {
  const { present, active, profile } = useStudy();
  const [test, setTest] = useState(active.testNumber);
  const [selected, select] = useState(active.id);
  const options = [
    ...lessons.filter((l) => l.testNumber === test),
    { id: "saved", title: "Từ trong sổ tay", items: profile.saved.map(get).filter(Boolean) },
  ];
  const set = options.find((l) => l.id === selected) ?? options[0];
  return (
    <div className="exercise">
      <h2>Hôm nay bạn muốn học gì?</h2>
      <TestTabs value={test} onSelect={(t) => {
        setTest(t);
        select(lessons.find((l) => l.testNumber === t).id);
      }} />
      <div className="choices">
        {options.map((l) => (
          <button
            key={l.id}
            disabled={!l.items.length}
            onClick={() => select(l.id)}
            aria-pressed={l.id === selected}
          >
            {l.p ? <span>{two(l.p)}</span> : <Bookmark />}
            {l.label || l.title}
            <small>{l.items.length} từ</small>
          </button>
        ))}
      </div>
      <div className="row">
        <button
          className="btn solid"
          onClick={() => present("cards", set.items, set.label || set.title)}
        >
          <Layers3 />
          Flashcard
        </button>
        {set.test && (
          <button
            className="btn outline"
            onClick={() =>
              present("quiz", set.test.map(get), set.label, { fixed: true })
            }
          >
            <Zap />
            Quiz 5 câu
          </button>
        )}
      </div>
    </div>
  );
}
function Progress() {
  const { profile, go } = useStudy();
  return (
    <div className="progress-modal-content">
      <div className="row status">
        <Ring known={profile.known.length} size={words.length} />
        <div>
          <h3>Đã thuộc {profile.known.length}/{words.length} từ</h3>
          <span>
            {streak(profile.days)} ngày liên tiếp · {profile.saved.length} từ đã
            lưu
          </span>
        </div>
      </div>
      {lessons.map((l) => {
        const n = l.items.filter((w) => profile.known.includes(w.id)).length;
        return (
          <button key={l.id} className="meter" onClick={() => go(l.ordinal)}>
            <span className="split">
              T{l.testNumber} · P{l.p} · {l.label}
              <small>
                {n}/50 <ChevronRight />
              </small>
            </span>
            <i>
              <em style={{ width: n * 2 + "%" }} />
            </i>
          </button>
        );
      })}
      <h4>Kết quả quiz gần đây</h4>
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
        <p>Bạn chưa làm quiz nào. Hoàn thành 5 câu để xem kết quả ở đây.</p>
      )}
      <div className="note">
        <Flame />
        <span>
          Tính một ngày học khi bạn lật thẻ, lưu từ, đánh dấu đã thuộc hoặc hoàn
          thành quiz. Tiến độ được lưu trên trình duyệt này.
        </span>
      </div>
    </div>
  );
}
function Cards({ d }) {
  const {
    profile,
    set,
    toggle,
    close,
    speak,
    syncingLoop,
    syncToVocabLoop,
    audioSettings,
    updateAudioSettings,
  } = useStudy();
  const [list, update] = useState(d.list),
    [i, at] = useState(0),
    [flip, turn] = useState(false),
    [reverseMode, setReverseMode] = useState(false),
    [end, finish] = useState(false);
  const swipeStartRef = useRef(null);
  const w = list[i],
    remaining = list.filter((r) => !profile.known.includes(r.id));
  useEffect(() => {
    if (end || !w || !audioSettings.autoPlay) return;
    if (reverseMode && !flip) return;
    speak(w.word, { isAutoPlay: true });
    return () => stopVocabAudio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, end, w?.id, reverseMode, flip, audioSettings.autoPlay, audioSettings.accent, audioSettings.rate]);
  function reset(a) {
    update(a);
    at(0);
    turn(false);
    finish(false);
  }
  function move(j) {
    if (j < 0) return;
    if (j >= list.length) {
      finish(true);
      return;
    }
    turn(false);
    at(j);
  }
  function reverse() {
    if (!flip) set({}, true);
    turn((prev) => !prev);
  }
  function rate(yes) {
    if (profile.known.includes(w.id) !== yes) toggle("known", w.id);
    move(i + 1);
  }
  useEffect(() => {
    function key(e) {
      if (end || e.altKey || e.metaKey || e.ctrlKey) return;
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
      if (e.key.toLowerCase() === "a" && w) {
        e.preventDefault();
        speak(w.word);
        return;
      }
      if (e.key.toLowerCase() === "e" && w?.source) {
        e.preventDefault();
        speak(w.source);
        return;
      }
      if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        turn(false);
        setReverseMode((prev) => !prev);
        return;
      }
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        reset(mix(list));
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
  if (end)
    return (
      <div className="ending">
        <div className="mini-onie" />
        <h2>Hoàn thành lượt ôn!</h2>
        <p>
          Bạn đã thuộc {list.length - remaining.length}/{list.length} từ trong
          lượt này.
        </p>
        <div className="row" style={{ flexWrap: "wrap", justifyContent: "center" }}>
          <button className="btn outline" onClick={close}>
            Kết thúc
          </button>
          {remaining.length > 0 && (
            <button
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
                ? "Đang nạp..."
                : `Đưa ${remaining.length} từ chưa nhớ vào VocabLoop`}
            </button>
          )}
          <button
            className="btn solid"
            onClick={() => reset(remaining.length ? remaining : d.list)}
          >
            <RotateCcw />
            {remaining.length
              ? "Ôn " + remaining.length + " từ còn lại"
              : "Học lại"}
          </button>
        </div>
      </div>
    );
  return (
    <div className="practice">
      <div className="split deck-caption">
        <span>{d.title}</span>
        <button onClick={() => reset(mix(list))}>
          <Shuffle />
          Trộn thẻ
        </button>
      </div>
      <div className="audio-bar" role="group" aria-label="Cài đặt âm thanh">
        <button
          type="button"
          className={"audio-pill" + (audioSettings.autoPlay ? " active" : "")}
          aria-pressed={audioSettings.autoPlay}
          onClick={() =>
            updateAudioSettings({ autoPlay: !audioSettings.autoPlay })
          }
        >
          <Volume2 size={14} />
          Tự động đọc: {audioSettings.autoPlay ? "Bật" : "Tắt"}
        </button>
        <button
          type="button"
          className={"audio-pill" + (reverseMode ? " active" : "")}
          aria-pressed={reverseMode}
          onClick={() => {
            turn(false);
            setReverseMode((v) => !v);
          }}
        >
          <ArrowLeftRight size={14} />
          {reverseMode ? "Việt → Anh" : "Anh → Việt"}
        </button>
        <div className="audio-seg" role="group" aria-label="Chọn giọng">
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
        <div className="audio-seg" role="group" aria-label="Tốc độ đọc">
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
          aria-label={flip ? "Đang xem mặt sau — nhấn Space để lật về mặt trước" : "Nhấn Space hoặc bấm vào thẻ để lật xem nghĩa"}
          onClick={reverse}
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
              if (dx < 0) move(i + 1);
              else move(i - 1);
            }
          }}
        >
          <div className="flip-face flip-front">
            <div className="split" onClick={(e) => e.stopPropagation()}>
              <span className="pos">
                {labels[w.pos]} · {paragraphLabel(w)}
              </span>
              <Save id={w.id} />
            </div>
            <div className="flip-body">
              {reverseMode ? (
                <>
                  <p className="answerTitle" style={{ marginBottom: 10 }}>
                    {w.meaning}
                  </p>
                  <Synonyms w={w} />
                </>
              ) : (
                <>
                  <div className="flip-target">
                    <b>{w.word}</b>
                  </div>
                  <div className="row center" onClick={(e) => e.stopPropagation()}>
                    <span className="ipa">/{w.ipa}/</span>
                    <Speak word={w.word} />
                  </div>
                  <div className="example">{highlight(w.phrase, w.asRead)}</div>
                </>
              )}
            </div>
            <div className="flip-prompt">
              <RotateCcw size={15} />
              {reverseMode
                ? "Bấm thẻ hoặc nhấn "
                : "Bấm thẻ hoặc nhấn "}
              <kbd>Space</kbd>{" "}
              {reverseMode ? "để xem từ tiếng Anh" : "để lật xem nghĩa"}
            </div>
          </div>

          <div className="flip-face flip-back">
            <div className="split" onClick={(e) => e.stopPropagation()}>
              <span className="pos">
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
                  <div className="flip-target" style={{ margin: "4px auto 2px" }}>
                    <b>{w.word}</b>
                  </div>
                  <p className="answerTitle">{w.meaning}</p>
                </>
              ) : (
                <>
                  <p className="answerTitle">{w.meaning}</p>
                  <Synonyms w={w} />
                </>
              )}
              {w.source && (
                <div className="flip-context" onClick={(e) => e.stopPropagation()}>
                  <div className="flip-context-head">
                    <span>Câu gốc trong bài</span>
                    <button
                      type="button"
                      className="flip-listen-btn"
                      onClick={() => speak(w.source)}
                    >
                      <Volume2 size={14} />
                      Nghe câu ví dụ
                    </button>
                  </div>
                  <p lang="en">{highlight(w.source, w.asRead)}</p>
                  {w.translation && <small>{w.translation}</small>}
                </div>
              )}
            </div>
            <div className="flip-prompt">
              <RotateCcw size={15} />
              Nhấn <kbd>Space</kbd> để lật về mặt trước
            </div>
          </div>
        </div>
      </div>
      {flip ? (
        <div className="row rating">
          <button className="btn outline" onClick={() => rate(false)}>
            <kbd>1</kbd> Cần ôn lại
          </button>
          <button className="btn solid" onClick={() => rate(true)}>
            <Check />
            <kbd>2</kbd> Đã thuộc
          </button>
        </div>
      ) : (
        <div className="row rating">
          <button className="btn solid" onClick={reverse}>
            <RotateCcw />
            Lật thẻ (<kbd>Space</kbd>)
          </button>
        </div>
      )}
      <div className="split controls">
        <button
          className="round"
          disabled={!i}
          onClick={() => move(i - 1)}
          aria-label="Thẻ trước"
        >
          <ChevronLeft />
        </button>
        <span>
          {i + 1} / {list.length}
        </span>
        <button
          className="round"
          onClick={() => move(i + 1)}
          aria-label="Thẻ tiếp"
        >
          <ChevronRight />
        </button>
      </div>
      <div className="flip-kbd-hints">
        <span><kbd>Space</kbd> Lật thẻ</span>
        <span><kbd>←</kbd><kbd>→</kbd> Chuyển thẻ</span>
        <span><kbd>A</kbd> Đọc từ</span>
        <span><kbd>E</kbd> Đọc ví dụ</span>
        <span><kbd>R</kbd> Đảo mặt</span>
        <span><kbd>1</kbd>/<kbd>2</kbd> Chấm nhớ</span>
      </div>
    </div>
  );
}
function Quiz({ d }) {
  const { set, close, present, syncingLoop, syncToVocabLoop } = useStudy();
  const build = () =>
    (d.fixed ? d.list : mix(words.filter((w) => trials[w.id])).slice(0, 5)).map(
      (w) => ({ w, answers: mix(trials[w.id].slice(0, 4)) }),
    );
  const [pool, generate] = useState(build),
    [i, at] = useState(0),
    [given, answer] = useState([]),
    [done, end] = useState(false);
  const { w, answers } = pool[i],
    right = trials[w.id][0],
    a = given[i];
  let missed = pool
      .filter(({ w }, j) => given[j] !== trials[w.id][0])
      .map(({ w }) => w),
    score = pool.length - missed.length;
  function next() {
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
  if (done)
    return (
      <div className="ending">
        <div className="mini-onie" />
        <h2>
          {score} / {pool.length} câu chính xác
        </h2>
        <p>
          {missed.length
            ? "Cùng ôn lại " + missed.map((w) => w.word).join(", ") + " nhé."
            : "Bạn đã nhận ra cả năm cách diễn đạt trong bài."}
        </p>
        <div className="row" style={{ flexWrap: "wrap", justifyContent: "center" }}>
          <button
            className="btn outline"
            onClick={() => {
              end(false);
              generate(build());
              at(0);
              answer([]);
            }}
          >
            <RotateCcw />
            Làm lại
          </button>
          {missed.length ? (
            <>
              <button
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
                {syncingLoop ? "Đang nạp..." : "Đưa câu sai vào VocabLoop"}
              </button>
              <button
                className="btn solid"
                onClick={() => present("cards", missed, "Ôn câu sai")}
              >
                Ôn câu sai
              </button>
            </>
          ) : (
            <button className="btn solid" onClick={close}>
              Hoàn thành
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
          Câu {i + 1} / {pool.length}
        </b>
      </div>
      <div className="steps">
        {pool.map(({ w }, j) => (
          <i
            key={w.id}
            className={
              given[j]
                ? given[j] === trials[w.id][0]
                  ? "correct"
                  : "incorrect"
                : j === i
                  ? "current"
                  : ""
            }
          />
        ))}
      </div>
      <h3>Cách diễn đạt nào gần nghĩa nhất với từ được tô màu?</h3>
      <div className="quiz-q">{highlight(w.phrase, w.asRead)}</div>
      <div className="choicegrid">
        {answers.map((o, j) => (
          <button
            key={j}
            disabled={!!a}
            className={
              a && o === right ? "correct" : a === o ? "incorrect" : ""
            }
            onClick={() => answer([...given, o])}
          >
            <b>{"ABCD"[j]}</b>
            {o}
            {a && o === right && <Check />}
            {a === o && o !== right && <X />}
          </button>
        ))}
      </div>
      {a && (
        <div className="feedback" role="status">
          <b>
            {a === right ? "Chính xác!" : "Đáp án đúng là “" + right + "”."}
          </b>{" "}
          {trials[w.id][4]}
        </div>
      )}
      <button className="btn solid continue" disabled={!a} onClick={next}>
        {i === pool.length - 1 ? "Xem kết quả" : "Câu tiếp theo"}
        <ArrowRight />
      </button>
    </div>
  );
}
