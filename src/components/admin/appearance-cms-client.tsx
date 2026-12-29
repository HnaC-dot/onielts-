"use client";

import { PUBLIC_FEATURES } from "@/lib/public-navigation";

/* eslint-disable @next/next/no-img-element */
import React, { useEffect, useMemo, useState } from "react";
import { useLocale } from "next-intl";
import { AdminTitle } from "./admin-title";
import styles from "./appearance.module.css";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bell,
  CheckCircle2,
  ChevronDown,
  Eye,
  FileText,
  GripVertical,
  History,
  Image as ImageIcon,
  Languages,
  Layout,
  Menu as MenuIcon,
  Palette,
  Plus,
  Rocket,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Type,
} from "lucide-react";
import {
  APPEARANCE_FONTS,
  BORDER_RADIUS_OPTIONS,
  DEFAULT_THEME_CONFIG,
  DEFAULT_HOME_SECTIONS,
  DEFAULT_UI_TEXT_KEYS,
  buildThemeCssVariables,
  restoreDefaultMenuNames,
  type AppearanceFontId,
  type AppearanceVersionEntry,
  type BorderRadiusPreset,
  type ContentTitleSizeOverride,
  type HomeSectionConfig,
  type HomeSectionId,
  type SiteAppearanceConfig,
} from "@/lib/appearance-shared";
import { CONTENT_TITLE_SIZE_OPTIONS } from "@/lib/heading-typography";
import { GA4_ID_REGEX } from "@/lib/seo-cms-shared";
import type { MediaAsset } from "@/lib/types";
import { AppearanceMenusEditor } from "./appearance-menus-editor";
import { AppearanceHeadingTypography } from "./appearance-heading-typography";
import { MediaPickerModal } from "./media-picker-modal";
import { ConfirmDialog } from "./confirm-dialog";
import { useAdminToast } from "./toast-provider";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface AppearanceCmsClientProps {
  initialPublished: SiteAppearanceConfig;
  initialDraft: SiteAppearanceConfig;
  initialHistory: AppearanceVersionEntry[];
  initialHasUnpublished: boolean;
}

type MainTab =
  | "homepage"
  | "theme"
  | "headings"
  | "branding"
  | "menus"
  | "features"
  | "footer"
  | "widgets"
  | "analytics"
  | "texts"
  | "history";

type PickerTarget =
  | null
  | "logoLight"
  | "logoDark"
  | "favicon"
  | "popupImage";

const SECTION_DESCRIPTIONS: Record<HomeSectionId, string> = {
  hero: "Giới thiệu, bốn kỹ năng và góc luyện tập",
  testimonials: "Nội dung minh họa cho từng mục tiêu điểm",
  latestTests: "Danh sách đề Reading, Listening, Writing và Speaking",
  dailyExam: "Đề trong ngày và bảng xếp hạng",
  tools: "Công cụ AI và tiện ích học tập",
  courses: "Khóa học theo lộ trình",
  conversations: "Luyện hội thoại theo chủ đề",
  writingExercises: "Luyện viết lại câu",
  pronunciation: "Nghe và luyện âm IPA",
  dictation: "Nghe, điền từ và đọc theo",
  videos: "Luyện nghe qua video",
  featuredBlog: "Bài viết và chiến thuật làm bài",
};

function isoToVnLocalInput(iso: string): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const vn = new Date(ms + 7 * 60 * 60 * 1000);
  return vn.toISOString().slice(0, 16);
}

function vnLocalInputToIso(val: string): string {
  if (!val) return "";
  const ms = Date.parse(`${val}:00+07:00`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : "";
}

function moveArr<T>(arr: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return arr;
  const copy = [...arr];
  const [picked] = copy.splice(from, 1);
  copy.splice(to, 0, picked);
  return copy;
}

export function AppearanceCmsClient({
  initialPublished,
  initialDraft,
  initialHistory,
  initialHasUnpublished,
}: AppearanceCmsClientProps) {
  const router = useRouter();
  const en = useLocale() === "en";
  const toast = useAdminToast();
  const [tab, setTab] = useState<MainTab>("homepage");
  const [config, setConfig] = useState<SiteAppearanceConfig>(initialDraft);
  const [saved, setSaved] = useState(initialDraft);
  const [published, setPublished] = useState(initialPublished);
  const [expanded, setExpanded] = useState<HomeSectionId | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [restore, setRestore] = useState<{ entry: AppearanceVersionEntry; publish: boolean } | null>(null);
  const [resetText, setResetText] = useState<string | null>(null);
  const [failure, setFailure] = useState("");
  const [previewLink, setPreviewLink] = useState(false);
  const [history, setHistory] = useState<AppearanceVersionEntry[]>(initialHistory);
  const [hasUnpublished, setHasUnpublished] = useState(initialHasUnpublished);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState<"save_draft" | "publish" | "restore_version" | "reset_defaults" | "preview" | null>(null);
  const busy = pending !== null;
  const [pickerTarget, setPickerTarget] = useState<PickerTarget>(null);
  const [dragSectionIdx, setDragSectionIdx] = useState<number | null>(null);
  const [confirmReset, setConfirmReset] = useState<
    null | {
      scope:
        | "all"
        | "theme"
        | "heading_typography"
        | "menus"
        | "features"
        | "homepage"
        | "ui_texts";
      label: string;
    }
  >(null);

  // UI Text table filters
  const [textQuery, setTextQuery] = useState("");
  const [newTextKey, setNewTextKey] = useState("");
  const [newTextVi, setNewTextVi] = useState("");
  const [newTextEn, setNewTextEn] = useState("");

  const dirty = useMemo(
    () => JSON.stringify(config) !== JSON.stringify(saved),
    [config, saved]
  );

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const themeCssPreview = useMemo(
    () => buildThemeCssVariables(config.theme, config.headingTypography),
    [config.theme, config.headingTypography]
  );

  const latest = history[0];
  const live = history.find((entry) => entry.action === "publish");
  const status = pending === "preview" ? (en ? "Opening preview…" : "Đang mở bản xem trước…")
    : pending === "publish" ? (en ? "Publishing…" : "Đang xuất bản…")
    : busy ? (en ? "Saving…" : "Đang lưu…")
    : dirty ? (en ? "Unsaved changes" : "Chưa lưu")
    : hasUnpublished ? (en ? "Draft saved" : "Đã lưu nháp")
    : (en ? "Published" : "Đã xuất bản");

  type Change =
    | { action: "save_draft" | "publish"; config: SiteAppearanceConfig; note: string }
    | { action: "restore_version"; versionId: string; publishNow: boolean }
    | { action: "reset_defaults"; scope: string; publishNow: false };

  const applyChange = async (request: Change, message: string) => {
    setPending(request.action);
    setFailure("");
    setPreviewLink(false);
    try {
      const res = await fetch("/api/admin/appearance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const data = await res.json();
      if (!res.ok || !data.draft) {
        throw new Error(data.error || (en ? "Could not save changes. Try again." : "Không lưu được thay đổi. Hãy thử lại."));
      }
      const draft: SiteAppearanceConfig = data.draft;
      setSaved(draft);
      // Keep any edits made while a save was in flight.
      setConfig((current) => current === config ? draft : current);
      if (data.published) setPublished(data.published);
      if (Array.isArray(data.history)) setHistory(data.history);
      setHasUnpublished(JSON.stringify(draft) !== JSON.stringify(data.published ?? published));
      if ("note" in request) setNote((current) => current === note ? "" : current);
      setConfirmPublish(false);
      setConfirmReset(null);
      setRestore(null);
      toast.success(message);
      if (request.action === "publish" || ("publishNow" in request && request.publishNow)) router.refresh();
      return true;
    } catch (error) {
      const reason = error instanceof Error && !(error instanceof TypeError || error instanceof SyntaxError)
        ? error.message
        : en ? "Could not confirm changes. Check your connection and try again." : "Chưa xác nhận được thay đổi. Hãy kiểm tra kết nối và thử lại.";
      setFailure(reason);
      toast.error(reason);
      return false;
    } finally {
      setPending(null);
    }
  };

  const saveDraft = () => applyChange(
    { action: "save_draft", config, note: note.trim() || "Lưu bản nháp Giao diện & Trang chủ" },
    en ? "Draft saved. Visitors still see the published version." : "Đã lưu nháp. Khách vẫn thấy bản đã xuất bản."
  );

  const handleOpenDraftPreview = async () => {
    // Open immediately for browsers that block popups after a network request.
    const preview = window.open("", "_blank");
    if (preview) preview.opener = null;
    setPreviewLink(false);
    setFailure("");
    try {
      if ((dirty || !latest || note.trim()) && !(await saveDraft())) {
        preview?.close();
        return;
      }
      setPending("preview");
      const res = await fetch("/api/admin/appearance/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: true }),
      });
      if (!res.ok) throw new Error();
      if (preview && !preview.closed) preview.location.replace("/");
      else setPreviewLink(true);
    } catch {
      preview?.close();
      const message = en ? "Could not open preview. Try again." : "Không thể mở bản xem trước. Hãy thử lại.";
      setFailure(message);
      toast.error(message);
    } finally {
      setPending(null);
    }
  };

  const moveSection = (from: number, to: number, button?: HTMLButtonElement) => {
    const sections = moveArr(config.homepage.sections, from, to);
    if (sections === config.homepage.sections) return;
    setConfig({ ...config, homepage: { sections } });
    const title = (en && sections[to].titleEn) || sections[to].titleVi;
    setAnnouncement(en ? `${title}, position ${to + 1} of ${sections.length}` : `${title}, vị trí ${to + 1} trên ${sections.length}`);
    if (button) requestAnimationFrame(() => {
      const target = button.disabled
        ? button.parentElement?.querySelector("button:enabled") : button;
      if (target instanceof HTMLButtonElement) {
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "nearest" });
      }
    });
  };

  const updateSection = (idx: number, patch: Partial<HomeSectionConfig>) => {
    const next = [...config.homepage.sections];
    next[idx] = { ...next[idx], ...patch };
    setConfig({ ...config, homepage: { sections: next } });
  };

  // Reflect the same template copy as the public hero without rewriting saved drafts.
  const hero = DEFAULT_HOME_SECTIONS.find(section => section.id === "hero");
  const intro = DEFAULT_UI_TEXT_KEYS.find(row => row.key === "home.heroSubtitle");
  const customIntro = config.uiTexts["home.heroSubtitle"];

  // Merged rows for UI Text table
  const uiTextRows = useMemo(() => {
    const map = new Map<
      string,
      { key: string; group: string; defaultVi: string; defaultEn: string; vi: string; en: string; isCustom: boolean }
    >();
    for (const def of DEFAULT_UI_TEXT_KEYS) {
      const ov = config.uiTexts[def.key];
      map.set(def.key, {
        key: def.key,
        group: def.group,
        defaultVi: def.defaultVi,
        defaultEn: def.defaultEn,
        vi: ov?.vi ?? def.defaultVi,
        en: ov?.en ?? def.defaultEn,
        isCustom: Boolean(ov && (ov.vi !== def.defaultVi || ov.en !== def.defaultEn)),
      });
    }
    for (const [k, pair] of Object.entries(config.uiTexts)) {
      if (!map.has(k)) {
        map.set(k, {
          key: k,
          group: "Tùy chỉnh",
          defaultVi: "",
          defaultEn: "",
          vi: pair.vi,
          en: pair.en,
          isCustom: true,
        });
      }
    }
    const q = textQuery.trim().toLowerCase();
    return Array.from(map.values()).filter((r) => {
      if (!q) return true;
      return `${r.key} ${r.group} ${r.vi} ${r.en}`.toLowerCase().includes(q);
    });
  }, [config.uiTexts, textQuery]);

  const ga4Valid =
    !config.analytics.googleAnalyticsId ||
    GA4_ID_REGEX.test(config.analytics.googleAnalyticsId.trim());

  const tabs = [
    { id: "homepage", label: en ? "Home" : "Trang chủ", icon: Layout },
    { id: "theme", label: en ? "Colors & fonts" : "Màu & phông chữ", icon: Palette },
    { id: "headings", label: en ? "Heading styles" : "Kiểu chữ tiêu đề", icon: Type },
    { id: "branding", label: en ? "Brand" : "Thương hiệu", icon: Sparkles },
    { id: "features", label: en ? "Feature visibility" : "Ẩn tính năng", icon: Eye },
    { id: "menus", label: en ? "Menus" : "Menu", icon: MenuIcon },
    { id: "footer", label: en ? "Footer & social" : "Chân trang & MXH", icon: FileText },
    { id: "widgets", label: en ? "Widgets & alerts" : "Tiện ích & thông báo", icon: Bell },
    { id: "analytics", label: en ? "Google tools" : "Công cụ Google", icon: BarChart3 },
    { id: "texts", label: en ? "UI text VI/EN" : "Văn bản VI/EN", icon: Languages },
    { id: "history", label: `${en ? "History" : "Lịch sử"} (${history.length})`, icon: History },
  ] as const;
  const sectionLabel = en ? "Editing" : "Khu vực tùy chỉnh";

  return (
    <div className={styles.editor}>
      <div className={styles.heading}>
        <AdminTitle>Giao diện &amp; Trang chủ</AdminTitle>
        <div className={styles.status} role="status">
          <Badge variant={dirty ? "amber" : hasUnpublished ? "secondary" : "default"}>{status}</Badge>
          {latest && (
            <button type="button" onClick={() => setTab("history")} className={styles.version}>
              <History size={16} />
              {latest.versionId}
            </button>
          )}
          {(dirty || hasUnpublished) && (
            <span>{en ? "Live site" : "Đang hiển thị"} · {live?.versionId || (en ? "Published version" : "Bản đã xuất bản")}</span>
          )}
          {config.widgets.maintenance.enabled && (
            <Badge variant="amber"><ShieldAlert size={16} /> {en ? "Maintenance" : "Bảo trì"}</Badge>
          )}
        </div>
      </div>

      <div className={styles.commands} aria-busy={busy}>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-label={en ? "Version note" : "Ghi chú phiên bản"}
          placeholder={en ? "Version note (optional)" : "Ghi chú phiên bản (tùy chọn)"}
          maxLength={140}
          className={styles.note}
        />
        <div className={styles.actions}>
          <Button type="button" disabled={busy} onClick={() => void saveDraft()}>
            <Save size={16} /> {en ? "Save draft" : "Lưu nháp"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            title={en ? "Save any changes and preview the draft" : "Tự lưu thay đổi rồi mở bản nháp"}
            onClick={() => void handleOpenDraftPreview()}
          >
            <Eye size={16} /> {en ? "Preview" : "Xem trước"}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmPublish(true)}>
            <Rocket size={16} /> {en ? "Publish" : "Xuất bản"}
          </Button>
        </div>
      </div>
      {failure && <p role="alert" className="py-2 text-sm font-semibold text-red-700 dark:text-red-300">{failure}</p>}
      {previewLink && (
        <a className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline" href="/" target="_blank" rel="noopener noreferrer">
          <Eye size={16} /> {en ? "Open draft preview" : "Mở bản xem trước"}
        </a>
      )}

      <div className={styles.workspace}>
        <label className={styles.selector}>
          {sectionLabel}
          <select
            value={tab}
            onChange={(event) => setTab(event.target.value as MainTab)}
            aria-label={sectionLabel}
          >
            {tabs.map((item) => (
              <option key={item.id} value={item.id}>{item.label}</option>
            ))}
          </select>
        </label>
        <nav aria-label={sectionLabel} className={styles.navigation}>
          {tabs.map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => {
                setTab(id);
                window.scrollTo({ top: 0 });
              }}
            >
              <Icon size={17} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="min-w-0">

      {tab === "homepage" && (
        <div className={styles.sections}>
          <div className={styles.instructions}>
            <div>
              <h2>{en ? "Home page layout" : "Bố cục trang chủ"}</h2>
              <p>{en ? "Drag or use the arrows to reorder. Select a title to edit." : "Sắp xếp bằng cách kéo thả hoặc dùng mũi tên."}</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setConfirmReset({ scope: "homepage", label: "Bố cục Trang chủ" })}
            >
              <RotateCcw size={16} /> {en ? "Reset layout" : "Khôi phục mặc định"}
            </Button>
          </div>
          <span role="status" className="sr-only">{announcement}</span>
          <ol>
            {config.homepage.sections.map((sec, idx) => (
              <li
                key={sec.id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragSectionIdx !== null) moveSection(dragSectionIdx, idx);
                  setDragSectionIdx(null);
                }}
                data-expanded={expanded === sec.id}
              >
                <div className={styles.row}>
                  <div
                    className={styles.grip}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", sec.id);
                      setDragSectionIdx(idx);
                    }}
                    onDragEnd={() => setDragSectionIdx(null)}
                  >
                    <GripVertical size={18} />
                    {idx + 1}
                  </div>
                  <button
                    className={styles.disclosure}
                    type="button"
                    aria-expanded={expanded === sec.id}
                    aria-controls={`section-${sec.id}`}
                    onClick={() => setExpanded(expanded === sec.id ? null : sec.id)}
                  >
                    <span>
                      {(en && sec.titleEn) || sec.titleVi || sec.id}
                      {!en && <small>{SECTION_DESCRIPTIONS[sec.id]}</small>}
                    </span>
                    <ChevronDown size={17} />
                  </button>
                  <div className={styles.controls}>
                    <label>
                      <input
                        type="checkbox"
                        aria-label={en ? `Show ${sec.titleEn || sec.titleVi}` : `Hiện khối ${sec.titleVi}`}
                        checked={sec.enabled}
                        onChange={(e) => updateSection(idx, { enabled: e.target.checked })}
                      />
                      {sec.enabled ? (en ? "Visible" : "Đang hiện") : (en ? "Hidden" : "Đã ẩn")}
                    </label>
                    <button
                      type="button"
                      aria-label={en ? `Move ${sec.titleEn || sec.titleVi} up` : `Di chuyển ${sec.titleVi} lên`}
                      disabled={idx === 0}
                      onClick={(e) => moveSection(idx, idx - 1, e.currentTarget)}
                    >
                      <ArrowUp size={17} />
                    </button>
                    <button
                      type="button"
                      aria-label={en ? `Move ${sec.titleEn || sec.titleVi} down` : `Di chuyển ${sec.titleVi} xuống`}
                      disabled={idx === config.homepage.sections.length - 1}
                      onClick={(e) => moveSection(idx, idx + 1, e.currentTarget)}
                    >
                      <ArrowDown size={17} />
                    </button>
                  </div>
                </div>
                <div hidden={expanded !== sec.id} id={`section-${sec.id}`} className={styles.fields}>
                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <label htmlFor={`home-${sec.id}-titleVi`} className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      Tiêu đề (VI) *
                    </label>
                    <input
                      type="text"
                      id={`home-${sec.id}-titleVi`}
                      value={sec.titleVi}
                      onChange={(e) => updateSection(idx, { titleVi: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor={`home-${sec.id}-titleEn`} className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      Tiêu đề (EN)
                    </label>
                    <input
                      type="text"
                      id={`home-${sec.id}-titleEn`}
                      value={sec.titleEn}
                      onChange={(e) => updateSection(idx, { titleEn: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor={`home-${sec.id}-subtitleVi`} className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      Mô tả ngắn (VI)
                    </label>
                    <textarea
                      rows={2}
                      id={`home-${sec.id}-subtitleVi`}
                      value={sec.id === "hero" && sec.subtitleVi === hero?.subtitleVi
                        ? customIntro?.vi?.trim() || intro?.defaultVi || sec.subtitleVi
                        : sec.subtitleVi}
                      onChange={(e) => updateSection(idx, { subtitleVi: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor={`home-${sec.id}-subtitleEn`} className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      Mô tả ngắn (EN)
                    </label>
                    <textarea
                      rows={2}
                      id={`home-${sec.id}-subtitleEn`}
                      value={sec.id === "hero" && sec.subtitleEn === hero?.subtitleEn
                        ? customIntro?.en?.trim() || intro?.defaultEn || sec.subtitleEn
                        : sec.subtitleEn}
                      onChange={(e) => updateSection(idx, { subtitleEn: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>

                {sec.id === "hero" && (
                  <p className="text-sm text-muted-foreground">
                    Khi giữ nút mặc định, trang chủ ưu tiên làm đề miễn phí. Nút còn lại thay đổi theo trạng thái đăng nhập
                    và bài chấm mẫu. Bạn có thể đặt nhãn và liên kết riêng cho từng nút.
                  </p>
                )}
                {(sec.id === "courses" || sec.id === "conversations") && (
                  <p className="text-sm text-muted-foreground">
                    Khối này được giữ cho cấu hình cũ. Trang chủ hiện ẩn các liên kết đến mục này.
                  </p>
                )}

                {/* Section-specific controls */}
                <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
                  <div>
                    <label htmlFor={`home-${sec.id}-titleSize`} className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      Cỡ tiêu đề khối
                    </label>
                    <select
                      id={`home-${sec.id}-titleSize`}
                      value={sec.titleSize ?? ""}
                      onChange={(e) =>
                        updateSection(idx, {
                          titleSize: e.target.value as ContentTitleSizeOverride,
                        })
                      }
                      aria-label={`Cỡ tiêu đề khối ${sec.titleVi}`}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {CONTENT_TITLE_SIZE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {sec.id !== "hero" && (
                    <div>
                      <label htmlFor={`home-${sec.id}-limit`} className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                        Số mục hiển thị
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        id={`home-${sec.id}-limit`}
                        value={sec.limit}
                        onChange={(e) =>
                          updateSection(idx, {
                            limit: Math.max(1, Math.min(30, Number(e.target.value) || 4)),
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                  )}

                  {sec.id === "testimonials" && (
                    <>
                      <div>
                        <label htmlFor={`home-${sec.id}-badgeVi`} className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                          Nhãn minh họa (VI)
                        </label>
                        <input
                          type="text"
                          id={`home-${sec.id}-badgeVi`}
                          value={sec.badgeVi ?? ""}
                          onChange={(e) => updateSection(idx, { badgeVi: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label htmlFor={`home-${sec.id}-badgeEn`} className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                          Badge (EN)
                        </label>
                        <input
                          type="text"
                          id={`home-${sec.id}-badgeEn`}
                          value={sec.badgeEn ?? ""}
                          onChange={(e) => updateSection(idx, { badgeEn: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                    </>
                  )}

                  {(sec.id === "hero" || sec.id === "dailyExam") &&
                    ([
                      ["ctaPrimaryVi", "Nút chính (VI)"],
                      ["ctaPrimaryEn", "Nút chính (EN)"],
                      ["ctaPrimaryHref", "Link nút chính"],
                      ["ctaSecondaryVi", "Nút phụ (VI)"],
                      ["ctaSecondaryEn", "Nút phụ (EN)"],
                      ["ctaSecondaryHref", "Link nút phụ"],
                    ] as const).map(([key, label]) => (
                      <label key={key} className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                        {label}
                        <input
                          type="text"
                          value={sec[key] ?? ""}
                          onChange={(e) => updateSection(idx, { [key]: e.target.value })}
                          className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-foreground dark:border-slate-700 dark:bg-slate-950"
                        />
                      </label>
                    ))}

                  {sec.id !== "hero" && sec.id !== "testimonials" && sec.id !== "dailyExam" &&
                    (["viewAllLabelVi", "viewAllLabelEn"] as const).map((key) => (
                      <label key={key} className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                        {key === "viewAllLabelVi" ? "Nhãn nút Xem tất cả (VI)" : "Nhãn nút View all (EN)"}
                        <input
                          type="text"
                          value={sec[key] ?? ""}
                          onChange={(e) => updateSection(idx, { [key]: e.target.value })}
                          className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-foreground dark:border-slate-700 dark:bg-slate-950"
                        />
                      </label>
                    ))}
                </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: THEME, COLORS, GOOGLE FONTS, BORDER RADIUS, CSS VARIABLES      */}
      {/* ===================================================================== */}
      {tab === "theme" && (
        <div className="grid gap-6 lg:grid-cols-5">
          <Card className="p-5 lg:col-span-3 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Màu sắc, Phông chữ &amp; Bo góc (CSS Variables)
              </h2>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setConfig({
                    ...config,
                    theme: structuredClone(DEFAULT_THEME_CONFIG),
                  })
                }
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Khôi phục mặc định
              </Button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {[
                { key: "primaryColor" as const, label: "Màu chủ đạo (Primary)" },
                { key: "secondaryColor" as const, label: "Màu phụ (Secondary)" },
                { key: "backgroundLight" as const, label: "Màu nền Sáng (Light BG)" },
                { key: "backgroundDark" as const, label: "Màu nền Tối (Dark BG)" },
              ].map((c) => (
                <div key={c.key}>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    {c.label}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={config.theme[c.key]}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          theme: { ...config.theme, [c.key]: e.target.value },
                        })
                      }
                      className="h-9 w-12 cursor-pointer rounded-lg border border-slate-200 p-0.5 dark:border-slate-700"
                    />
                    <input
                      type="text"
                      value={config.theme[c.key]}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          theme: { ...config.theme, [c.key]: e.target.value },
                        })
                      }
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs uppercase dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Phông chữ (Google Fonts)
                </label>
                <select
                  value={config.theme.fontFamily}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      theme: {
                        ...config.theme,
                        fontFamily: e.target.value as AppearanceFontId,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {APPEARANCE_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Độ bo góc (Border Radius)
                </label>
                <select
                  value={config.theme.borderRadius}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      theme: {
                        ...config.theme,
                        borderRadius: e.target.value as BorderRadiusPreset,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {BORDER_RADIUS_OPTIONS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Chế độ sáng/tối mặc định
                </label>
                <select
                  value={config.theme.defaultColorMode}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      theme: {
                        ...config.theme,
                        defaultColorMode: e.target.value as "light" | "dark" | "system",
                      },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="light">Sáng (Light)</option>
                  <option value="dark">Tối (Dark)</option>
                  <option value="system">Theo thiết bị (System)</option>
                </select>
              </div>
            </div>
          </Card>

          <Card className="p-5 lg:col-span-2 space-y-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Xem trước trực tiếp &amp; CSS Variables
            </p>
            <div
              className="border border-slate-200 p-5 space-y-3"
              style={{
                backgroundColor: config.theme.backgroundLight,
                borderRadius:
                  BORDER_RADIUS_OPTIONS.find((r) => r.id === config.theme.borderRadius)
                    ?.cssValue ?? "16px",
              }}
            >
              <span
                className="inline-block px-2.5 py-1 text-[11px] font-bold text-white"
                style={{
                  backgroundColor: config.theme.secondaryColor,
                  borderRadius: "999px",
                }}
              >
                {config.theme.fontFamily}
              </span>
              <h3 className="text-base font-bold text-slate-900">
                {config.branding.siteName} — Giao diện xem trước
              </h3>
              <p className="text-xs text-slate-600">{config.branding.taglineVi}</p>
              <div className="flex gap-2">
                <span
                  className="px-3.5 py-1.5 text-xs font-bold text-white"
                  style={{
                    backgroundColor: config.theme.primaryColor,
                    borderRadius:
                      BORDER_RADIUS_OPTIONS.find((r) => r.id === config.theme.borderRadius)
                        ?.cssValue ?? "12px",
                  }}
                >
                  Nút chính
                </span>
                <span
                  className="border px-3.5 py-1.5 text-xs font-bold"
                  style={{
                    borderColor: config.theme.primaryColor,
                    color: config.theme.primaryColor,
                    borderRadius:
                      BORDER_RADIUS_OPTIONS.find((r) => r.id === config.theme.borderRadius)
                        ?.cssValue ?? "12px",
                  }}
                >
                  Nút viền
                </span>
              </div>
            </div>

            <pre className="overflow-x-auto rounded-xl bg-slate-900 p-3 text-[11px] text-emerald-300 font-mono leading-relaxed">
              {themeCssPreview}
            </pre>
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2B: HEADING TYPOGRAPHY (PER-AREA CLAMP CSS VARS + LIVE PREVIEW)   */}
      {/* ===================================================================== */}
      {tab === "headings" && (
        <AppearanceHeadingTypography
          value={config.headingTypography}
          homeSections={config.homepage.sections}
          theme={config.theme}
          onChange={(nextHeadings) =>
            setConfig({
              ...config,
              headingTypography: nextHeadings,
            })
          }
          onRequestResetAll={() =>
            setConfirmReset({
              scope: "heading_typography",
              label: "Kiểu chữ tiêu đề (tất cả 5 khu vực)",
            })
          }
        />
      )}

      {/* ===================================================================== */}
      {/* TAB 3: BRANDING (LOGO LIGHT / DARK, FAVICON, SITE NAME, SLOGAN)       */}
      {/* ===================================================================== */}
      {tab === "branding" && (
        <Card className="p-5 space-y-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Thương hiệu: Logo Sáng / Tối, Favicon, Tên Website &amp; Slogan
          </h2>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold">Tên Website *</label>
              <input
                type="text"
                maxLength={60}
                value={config.branding.siteName}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    branding: { ...config.branding, siteName: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Slogan (Tiếng Việt)</label>
              <input
                type="text"
                value={config.branding.taglineVi}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    branding: { ...config.branding, taglineVi: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Slogan (English)</label>
              <input
                type="text"
                value={config.branding.taglineEn}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    branding: { ...config.branding, taglineEn: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {[
              {
                key: "logoLightUrl" as const,
                picker: "logoLight" as const,
                label: "Logo chế độ Sáng (Light Mode)",
                previewBg: "bg-white border-slate-200",
              },
              {
                key: "logoDarkUrl" as const,
                picker: "logoDark" as const,
                label: "Logo chế độ Tối (Dark Mode)",
                previewBg: "bg-slate-900 border-slate-700",
              },
              {
                key: "faviconUrl" as const,
                picker: "favicon" as const,
                label: "Favicon (biểu tượng tab trình duyệt)",
                previewBg: "bg-slate-50 border-slate-200",
              },
            ].map((item) => (
              <div key={item.key} className="space-y-2">
                <label className="block text-xs font-bold">{item.label}</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={config.branding[item.key]}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        branding: { ...config.branding, [item.key]: e.target.value },
                      })
                    }
                    placeholder="Để trống để dùng mặc định"
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={`Chọn ${item.label}`}
                    onClick={() => setPickerTarget(item.picker)}
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div
                  className={`flex h-20 items-center justify-center rounded-xl border p-3 ${item.previewBg}`}
                >
                  {config.branding[item.key] ? (
                    <img
                      src={config.branding[item.key]}
                      alt={item.label}
                      className="max-h-12 w-auto object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-slate-400">
                      Đang dùng mặc định Ôn IELTS
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: MENUS (ADMIN SIDEBAR, HEADER PUBLIC, FOOTER PUBLIC)            */}
      {/* ===================================================================== */}
      {tab === "features" && (
        <Card className="space-y-4 p-5">
          <div>
            <h2 className="text-lg font-bold">Ẩn tính năng</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Bật để giữ các URL cũ truy cập được. Tắt rồi chọn Xuất bản ngay để chuyển hướng 301 về trang chủ và gỡ khỏi sitemap. Menu công khai giữ nguyên khi đổi công tắc.
            </p>
          </div>
          {PUBLIC_FEATURES.map(({ key, label }) => (
            <label key={key} className="flex min-h-12 items-center justify-between gap-4 rounded-xl border border-slate-200 px-4 dark:border-slate-700">
              <span className="font-medium">{label}</span>
              <span className="flex items-center gap-2 text-sm">
                {config.features[key] ? "Đang bật" : "Đã tắt"}
                <input
                  type="checkbox"
                  role="switch"
                  aria-label={label}
                  checked={config.features[key]}
                  onChange={(event) => {
                    const enabled = event.currentTarget.checked;
                    setConfig((previous) => ({ ...previous, features: { ...previous.features, [key]: enabled } }));
                  }}
                  className="size-5 accent-emerald-600"
                />
              </span>
            </label>
          ))}
        </Card>
      )}

      {tab === "menus" && (
        <AppearanceMenusEditor
          menus={config.menus}
          onChange={(nextMenus) => setConfig({ ...config, menus: nextMenus })}
          onRestoreNames={() => {
            setConfig((prev) => restoreDefaultMenuNames(prev));
            toast.success("Đã khôi phục tên mặc định cho các nhóm và mục mặc định hiện có (giữ nguyên thứ tự).");
          }}
          onResetAllMenus={() =>
            setConfirmReset({
              scope: "menus",
              label: "Toàn bộ menu mặc định (Sidebar Admin, Header & Footer)",
            })
          }
        />
      )}

      {/* ===================================================================== */}
      {/* TAB 5: FOOTER CONTENT, CONTACT & SOCIALS                              */}
      {/* ===================================================================== */}
      {tab === "footer" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Mô tả Footer, Bản quyền &amp; Miễn trừ trách nhiệm
            </h2>
            <div className="grid gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold">Mô tả ngắn (VI)</label>
                <textarea
                  rows={2}
                  value={config.footer.descriptionVi}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      footer: { ...config.footer, descriptionVi: e.target.value },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Description (EN)</label>
                <textarea
                  rows={2}
                  value={config.footer.descriptionEn}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      footer: { ...config.footer, descriptionEn: e.target.value },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Miễn trừ trách nhiệm (VI)</label>
                <textarea
                  rows={3}
                  value={config.footer.disclaimerVi}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      footer: { ...config.footer, disclaimerVi: e.target.value },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Disclaimer (EN)</label>
                <textarea
                  rows={2}
                  value={config.footer.disclaimerEn}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      footer: { ...config.footer, disclaimerEn: e.target.value },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold">Bản quyền (VI, hỗ trợ {"{year}"})</label>
                  <input
                    type="text"
                    value={config.footer.copyrightVi}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        footer: { ...config.footer, copyrightVi: e.target.value },
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">Copyright (EN)</label>
                  <input
                    type="text"
                    value={config.footer.copyrightEn}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        footer: { ...config.footer, copyrightEn: e.target.value },
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Liên hệ &amp; Mạng xã hội (đồng bộ với Cài đặt chung)
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold">Email hỗ trợ</label>
                <input
                  type="email"
                  value={config.footer.email}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      footer: { ...config.footer, email: e.target.value },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Điện thoại / Hotline</label>
                <input
                  type="text"
                  value={config.footer.phone}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      footer: { ...config.footer, phone: e.target.value },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Địa chỉ</label>
              <input
                type="text"
                value={config.footer.address}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    footer: { ...config.footer, address: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              {[
                { key: "socialYoutube" as const, label: "YouTube Channel", ph: "https://youtube.com/@onielts" },
                { key: "socialFacebook" as const, label: "Facebook Page", ph: "https://facebook.com/onielts.vn" },
                { key: "socialTiktok" as const, label: "TikTok Profile", ph: "https://tiktok.com/@onielts" },
                { key: "socialZalo" as const, label: "Zalo OA / Nhóm", ph: "https://zalo.me/..." },
              ].map((s) => (
                <div key={s.key}>
                  <label className="mb-1 block text-xs font-bold">{s.label}</label>
                  <input
                    type="url"
                    value={config.footer[s.key]}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        footer: { ...config.footer, [s.key]: e.target.value },
                      })
                    }
                    placeholder={s.ph}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">
              Để bật/tắt từng cột link ở Footer hoặc thêm/sửa link trong cột, chuyển sang tab{" "}
              <button
                type="button"
                onClick={() => setTab("menus")}
                className="font-bold text-emerald-700 underline cursor-pointer"
              >
                Menu → Cột Link Footer Public
              </button>
              .
            </p>
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 6: BANNER, POPUP, FLOATING CHAT, COOKIE, 404 & MAINTENANCE        */}
      {/* ===================================================================== */}
      {tab === "widgets" && (
        <div className="space-y-5">
          {/* 6.1 Top Banner */}
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                1. Thanh Banner thông báo trên cùng (có hẹn giờ bắt đầu – kết thúc)
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.widgets.topBanner.enabled}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      widgets: {
                        ...config.widgets,
                        topBanner: { ...config.widgets.topBanner, enabled: e.target.checked },
                      },
                    })
                  }
                  className="h-4 w-4 accent-emerald-600"
                />
                Bật Banner
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={config.widgets.topBanner.textVi}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      topBanner: { ...config.widgets.topBanner, textVi: e.target.value },
                    },
                  })
                }
                placeholder="Nội dung thông báo (VI)"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={config.widgets.topBanner.textEn}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      topBanner: { ...config.widgets.topBanner, textEn: e.target.value },
                    },
                  })
                }
                placeholder="Banner text (EN)"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-bold">Đường dẫn khi bấm</label>
                <input
                  type="text"
                  value={config.widgets.topBanner.href}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      widgets: {
                        ...config.widgets,
                        topBanner: { ...config.widgets.topBanner, href: e.target.value },
                      },
                    })
                  }
                  placeholder="/pricing"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold">Bắt đầu (Giờ VN · tùy chọn)</label>
                <input
                  type="datetime-local"
                  value={isoToVnLocalInput(config.widgets.topBanner.startsAt)}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      widgets: {
                        ...config.widgets,
                        topBanner: {
                          ...config.widgets.topBanner,
                          startsAt: vnLocalInputToIso(e.target.value),
                        },
                      },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold">Kết thúc (Giờ VN · tùy chọn)</label>
                <input
                  type="datetime-local"
                  value={isoToVnLocalInput(config.widgets.topBanner.endsAt)}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      widgets: {
                        ...config.widgets,
                        topBanner: {
                          ...config.widgets.topBanner,
                          endsAt: vnLocalInputToIso(e.target.value),
                        },
                      },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold">Màu nền Banner</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={config.widgets.topBanner.bgColor}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        widgets: {
                          ...config.widgets,
                          topBanner: { ...config.widgets.topBanner, bgColor: e.target.value },
                        },
                      })
                    }
                    className="h-8 w-10 rounded border"
                  />
                  <span className="font-mono text-xs">{config.widgets.topBanner.bgColor}</span>
                </div>
              </div>
            </div>
          </Card>

          {/* 6.2 Popup Notice */}
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                2. Popup thông báo nổi (có lịch chạy &amp; giới hạn tần suất)
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.widgets.popup.enabled}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      widgets: {
                        ...config.widgets,
                        popup: { ...config.widgets.popup, enabled: e.target.checked },
                      },
                    })
                  }
                  className="h-4 w-4 accent-emerald-600"
                />
                Bật Popup
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={config.widgets.popup.titleVi}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      popup: { ...config.widgets.popup, titleVi: e.target.value },
                    },
                  })
                }
                placeholder="Tiêu đề Popup (VI)"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={config.widgets.popup.titleEn}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      popup: { ...config.widgets.popup, titleEn: e.target.value },
                    },
                  })
                }
                placeholder="Popup title (EN)"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <textarea
                rows={2}
                value={config.widgets.popup.bodyVi}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      popup: { ...config.widgets.popup, bodyVi: e.target.value },
                    },
                  })
                }
                placeholder="Nội dung Popup (VI)"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <textarea
                rows={2}
                value={config.widgets.popup.bodyEn}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      popup: { ...config.widgets.popup, bodyEn: e.target.value },
                    },
                  })
                }
                placeholder="Popup body (EN)"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={config.widgets.popup.imageUrl}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      widgets: {
                        ...config.widgets,
                        popup: { ...config.widgets.popup, imageUrl: e.target.value },
                      },
                    })
                  }
                  placeholder="Ảnh Popup (tùy chọn)"
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label="Chọn ảnh thông báo"
                  onClick={() => setPickerTarget("popupImage")}
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                </Button>
              </div>
              <input
                type="text"
                value={config.widgets.popup.ctaLabelVi}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      popup: { ...config.widgets.popup, ctaLabelVi: e.target.value },
                    },
                  })
                }
                placeholder="Nhãn nút CTA (VI)"
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={config.widgets.popup.ctaHref}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      popup: { ...config.widgets.popup, ctaHref: e.target.value },
                    },
                  })
                }
                placeholder="/pricing"
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                value={config.widgets.popup.frequency}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      popup: {
                        ...config.widgets.popup,
                        frequency: e.target.value as "once_per_session" | "once_per_day",
                      },
                    },
                  })
                }
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="once_per_day">1 lần / ngày</option>
                <option value="once_per_session">1 lần / phiên trình duyệt</option>
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold">Bắt đầu hiện (Giờ VN)</label>
                <input
                  type="datetime-local"
                  value={isoToVnLocalInput(config.widgets.popup.startsAt)}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      widgets: {
                        ...config.widgets,
                        popup: {
                          ...config.widgets.popup,
                          startsAt: vnLocalInputToIso(e.target.value),
                        },
                      },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold">Kết thúc hiện (Giờ VN)</label>
                <input
                  type="datetime-local"
                  value={isoToVnLocalInput(config.widgets.popup.endsAt)}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      widgets: {
                        ...config.widgets,
                        popup: {
                          ...config.widgets.popup,
                          endsAt: vnLocalInputToIso(e.target.value),
                        },
                      },
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
          </Card>

          {/* 6.3 Floating Chat & Cookie Banner */}
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  3. Nút Chat nổi (Messenger / Zalo)
                </h2>
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.widgets.floatingChat.enabled}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        widgets: {
                          ...config.widgets,
                          floatingChat: {
                            ...config.widgets.floatingChat,
                            enabled: e.target.checked,
                          },
                        },
                      })
                    }
                    className="h-4 w-4 accent-emerald-600"
                  />
                  Bật nút Chat
                </label>
              </div>
              <input
                type="url"
                value={config.widgets.floatingChat.messengerUrl}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      floatingChat: {
                        ...config.widgets.floatingChat,
                        messengerUrl: e.target.value,
                      },
                    },
                  })
                }
                placeholder="Messenger URL (VD: https://m.me/onielts.vn)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="url"
                value={config.widgets.floatingChat.zaloUrl}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      floatingChat: {
                        ...config.widgets.floatingChat,
                        zaloUrl: e.target.value,
                      },
                    },
                  })
                }
                placeholder="Zalo URL (VD: https://zalo.me/0909123456)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </Card>

            <Card className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  4. Cookie Banner
                </h2>
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.widgets.cookieBanner.enabled}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        widgets: {
                          ...config.widgets,
                          cookieBanner: {
                            ...config.widgets.cookieBanner,
                            enabled: e.target.checked,
                          },
                        },
                      })
                    }
                    className="h-4 w-4 accent-emerald-600"
                  />
                  Bật Cookie Banner
                </label>
              </div>
              <textarea
                rows={2}
                value={config.widgets.cookieBanner.textVi}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      cookieBanner: {
                        ...config.widgets.cookieBanner,
                        textVi: e.target.value,
                      },
                    },
                  })
                }
                placeholder="Thông báo cookie (VI)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={config.widgets.cookieBanner.acceptLabelVi}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      widgets: {
                        ...config.widgets,
                        cookieBanner: {
                          ...config.widgets.cookieBanner,
                          acceptLabelVi: e.target.value,
                        },
                      },
                    })
                  }
                  placeholder="Nút đồng ý (VI)"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={config.widgets.cookieBanner.policyHref}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      widgets: {
                        ...config.widgets,
                        cookieBanner: {
                          ...config.widgets.cookieBanner,
                          policyHref: e.target.value,
                        },
                      },
                    })
                  }
                  placeholder="/legal/privacy"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </Card>
          </div>

          {/* 6.4 404 Page & Maintenance Mode */}
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                5. Nội dung Trang lỗi 404 (/not-found)
              </h2>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={config.widgets.notFoundPage.titleVi}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      widgets: {
                        ...config.widgets,
                        notFoundPage: {
                          ...config.widgets.notFoundPage,
                          titleVi: e.target.value,
                        },
                      },
                    })
                  }
                  placeholder="Tiêu đề 404 (VI)"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={config.widgets.notFoundPage.buttonLabelVi}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      widgets: {
                        ...config.widgets,
                        notFoundPage: {
                          ...config.widgets.notFoundPage,
                          buttonLabelVi: e.target.value,
                        },
                      },
                    })
                  }
                  placeholder="Nhãn nút về trang chủ"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <textarea
                rows={2}
                value={config.widgets.notFoundPage.descriptionVi}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      notFoundPage: {
                        ...config.widgets.notFoundPage,
                        descriptionVi: e.target.value,
                      },
                    },
                  })
                }
                placeholder="Mô tả 404 (VI)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </Card>

            <Card
              className={`p-5 space-y-3 border-2 ${
                config.widgets.maintenance.enabled
                  ? "border-amber-400 bg-amber-50/40 dark:border-amber-700 dark:bg-amber-950/20"
                  : ""
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  6. Chế độ Bảo trì (Admin vẫn truy cập bình thường)
                </h2>
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.widgets.maintenance.enabled}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        widgets: {
                          ...config.widgets,
                          maintenance: {
                            ...config.widgets.maintenance,
                            enabled: e.target.checked,
                          },
                        },
                      })
                    }
                    className="h-4 w-4 accent-amber-600"
                  />
                  {config.widgets.maintenance.enabled ? "ĐANG BẬT BẢO TRÌ" : "Tắt"}
                </label>
              </div>
              <input
                type="text"
                value={config.widgets.maintenance.titleVi}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      maintenance: {
                        ...config.widgets.maintenance,
                        titleVi: e.target.value,
                      },
                    },
                  })
                }
                placeholder="Tiêu đề bảo trì (VI)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
              />
              <textarea
                rows={2}
                value={config.widgets.maintenance.messageVi}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      maintenance: {
                        ...config.widgets.maintenance,
                        messageVi: e.target.value,
                      },
                    },
                  })
                }
                placeholder="Thông báo bảo trì gửi học viên (VI)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={config.widgets.maintenance.expectedReturnText}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    widgets: {
                      ...config.widgets,
                      maintenance: {
                        ...config.widgets.maintenance,
                        expectedReturnText: e.target.value,
                      },
                    },
                  })
                }
                placeholder="Thời gian dự kiến mở lại (VD: 22:00 hôm nay)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </Card>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 7: ANALYTICS EMBED (STRICTLY GA4 & SEARCH CONSOLE ONLY)           */}
      {/* ===================================================================== */}
      {tab === "analytics" && (
        <Card className="p-5 space-y-4 max-w-3xl">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Mã nhúng đo lường an toàn (Chỉ Google Analytics 4 &amp; Google Search Console)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Để bảo mật tuyệt đối (chống XSS), hệ thống <strong>không cho phép dán mã &lt;script&gt; tùy ý</strong> — chỉ nhận đúng mã định danh GA4 và mã xác minh Search Console, tự đồng bộ với mục SEO toàn trang.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold">
                Google Analytics 4 Measurement ID
              </label>
              <input
                type="text"
                value={config.analytics.googleAnalyticsId}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    analytics: {
                      ...config.analytics,
                      googleAnalyticsId: e.target.value.toUpperCase(),
                    },
                  })
                }
                placeholder="G-XXXXXXXXXX"
                className={`w-full rounded-xl border bg-white px-3 py-2 font-mono text-xs dark:bg-slate-950 ${
                  ga4Valid ? "border-slate-200 dark:border-slate-700" : "border-red-400"
                }`}
              />
              {!ga4Valid && (
                <p className="mt-1 text-[11px] font-semibold text-red-600">
                  Mã GA4 phải có dạng G-XXXXXXXXXX (chỉ chữ hoa và số).
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold">
                Google Search Console Verification Token
              </label>
              <input
                type="text"
                value={config.analytics.googleSiteVerification}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    analytics: {
                      ...config.analytics,
                      googleSiteVerification: e.target.value,
                    },
                  })
                }
                placeholder="Chuỗi content=... (không dán cả thẻ <meta>)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
        </Card>
      )}

      {/* ===================================================================== */}
      {/* TAB 8: UI TEXTS TABLE (VI / EN KEY -> VALUE)                          */}
      {/* ===================================================================== */}
      {tab === "texts" && (
        <div className="space-y-4">
          <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={textQuery}
                onChange={(e) => setTextQuery(e.target.value)}
                placeholder="Tìm theo key (VD: home.ctaPrimary) hoặc nội dung..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setConfirmReset({ scope: "ui_texts", label: "Toàn bộ văn bản giao diện" })
              }
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Xóa toàn bộ ghi đè văn bản
            </Button>
          </Card>

          {/* Add custom key row */}
          <Card className="p-4 space-y-2.5">
            <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Thêm key văn bản giao diện mới (VD: <code>footer.resources</code>)
            </p>
            <div className="grid gap-2 sm:grid-cols-12">
              <input
                type="text"
                value={newTextKey}
                onChange={(e) => setNewTextKey(e.target.value)}
                placeholder="key.duong.dan"
                className="sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={newTextVi}
                onChange={(e) => setNewTextVi(e.target.value)}
                placeholder="Nội dung tiếng Việt"
                className="sm:col-span-4 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={newTextEn}
                onChange={(e) => setNewTextEn(e.target.value)}
                placeholder="English text"
                className="sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <Button
                type="button"
                size="sm"
                className="sm:col-span-2"
                onClick={() => {
                  const k = newTextKey.trim();
                  if (!/^[a-zA-Z0-9._-]+$/.test(k)) {
                    toast.error("Key chỉ gồm chữ, số, dấu chấm và gạch ngang.");
                    return;
                  }
                  setConfig({
                    ...config,
                    uiTexts: {
                      ...config.uiTexts,
                      [k]: { vi: newTextVi.trim(), en: newTextEn.trim() || newTextVi.trim() },
                    },
                  });
                  setNewTextKey("");
                  setNewTextVi("");
                  setNewTextEn("");
                  toast.success(`Đã thêm key "${k}".`);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Thêm key
              </Button>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  <tr>
                    <th className="px-4 py-2.5">Key &amp; Nhóm</th>
                    <th className="px-4 py-2.5">Tiếng Việt (VI)</th>
                    <th className="px-4 py-2.5">Tiếng Anh (EN)</th>
                    <th className="px-4 py-2.5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {uiTextRows.length === 0 && (
                    <tr><td className="p-4" colSpan={4}>Không tìm thấy văn bản phù hợp.</td></tr>
                  )}
                  {uiTextRows.map((row) => (
                    <tr key={row.key}>
                      <td className="px-4 py-2.5 align-top whitespace-nowrap">
                        <p className="font-mono font-bold text-slate-900 dark:text-white">
                          {row.key}
                        </p>
                        <div className="mt-1 flex items-center gap-1">
                          <Badge variant="secondary">{row.group}</Badge>
                          {row.isCustom && <Badge variant="default">Đã sửa</Badge>}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          type="text"
                          aria-label={`${row.key} (VI)`}
                          value={row.vi}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              uiTexts: {
                                ...config.uiTexts,
                                [row.key]: { vi: e.target.value, en: row.en },
                              },
                            })
                          }
                          className="w-full min-w-[200px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          type="text"
                          aria-label={`${row.key} (EN)`}
                          value={row.en}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              uiTexts: {
                                ...config.uiTexts,
                                [row.key]: { vi: row.vi, en: e.target.value },
                              },
                            })
                          }
                          className="w-full min-w-[200px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {config.uiTexts[row.key] && (
                          <button
                            type="button"
                            title="Khôi phục mặc định key này"
                            onClick={() => setResetText(row.key)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50 dark:border-slate-700 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" /> Mặc định
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 9: VERSION HISTORY & RESTORE                                      */}
      {/* ===================================================================== */}
      {tab === "history" && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Lịch sử phiên bản Giao diện &amp; Trang chủ (tối đa 20 bản gần nhất)
              </h2>
              <p className="text-xs text-slate-500">
                Mỗi lần Lưu Nháp hoặc Xuất bản đều tự động lưu bản sao lưu để bạn khôi phục bất cứ lúc nào.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setConfirmReset({ scope: "all", label: "TOÀN BỘ Giao diện & Trang chủ" })
              }
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Khôi phục toàn bộ mặc định gốc
            </Button>
          </div>

          {history.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 dark:border-slate-800">
              Chọn <strong>Lưu nháp</strong> hoặc <strong>Xuất bản</strong> để tạo phiên bản đầu tiên.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.map((entry) => (
                <div
                  key={entry.versionId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={entry.action === "publish" ? "default" : "secondary"}
                      >
                        {entry.versionId === live?.versionId
                          ? "Đang xuất bản"
                          : entry.action === "publish"
                          ? "Đã xuất bản"
                          : entry.action === "draft"
                          ? "Bản nháp"
                          : "Khôi phục"}
                      </Badge>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {entry.note}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {entry.versionId} · {entry.actorEmail} ·{" "}
                      {new Date(entry.savedAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setRestore({ entry, publish: false })}
                    >
                      Nạp về Nháp
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => setRestore({ entry, publish: true })}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Khôi phục &amp; Xuất bản
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

        </div>
      </div>
      {/* Media Picker Modal */}
      <MediaPickerModal
        open={pickerTarget !== null}
        onClose={() => setPickerTarget(null)}
        acceptKind="image"
        defaultFolder="branding"
        title="Chọn ảnh từ Thư viện Media"
        onSelect={(asset: MediaAsset) => {
          if (pickerTarget === "logoLight") {
            setConfig((prev) => ({
              ...prev,
              branding: { ...prev.branding, logoLightUrl: asset.public_url },
            }));
          } else if (pickerTarget === "logoDark") {
            setConfig((prev) => ({
              ...prev,
              branding: { ...prev.branding, logoDarkUrl: asset.public_url },
            }));
          } else if (pickerTarget === "favicon") {
            setConfig((prev) => ({
              ...prev,
              branding: { ...prev.branding, faviconUrl: asset.public_url },
            }));
          } else if (pickerTarget === "popupImage") {
            setConfig((prev) => ({
              ...prev,
              widgets: {
                ...prev.widgets,
                popup: { ...prev.widgets.popup, imageUrl: asset.public_url },
              },
            }));
          }
          setPickerTarget(null);
        }}
      />

      <ConfirmDialog
        open={confirmPublish}
        title={en ? "Publish site appearance?" : "Xuất bản giao diện?"}
        description={en
          ? "All visitors will see the current settings, including unsaved edits. The current draft will also be replaced."
          : "Tất cả khách truy cập sẽ thấy giao diện đang chỉnh sửa, gồm cả thay đổi chưa lưu. Bản nháp cũng sẽ được cập nhật."}
        confirmLabel={en ? "Publish now" : "Xuất bản ngay"}
        destructive={false}
        loading={busy}
        onCancel={() => setConfirmPublish(false)}
        onConfirm={async () => {
          await applyChange({ action: "publish", config, note: note.trim() || "Xuất bản Giao diện & Trang chủ" },
            en ? "Appearance published." : "Đã xuất bản giao diện.");
        }}
      />
      <ConfirmDialog
        open={Boolean(restore)}
        title={restore?.publish ? "Khôi phục và xuất bản?" : "Thay thế bản nháp?"}
        description={`Phiên bản ${restore?.entry.versionId} sẽ thay thế bản nháp và các chỉnh sửa chưa lưu. ${restore?.publish ? "Tất cả khách truy cập sẽ thấy phiên bản này ngay." : "Giao diện đang xuất bản được giữ nguyên."}`}
        confirmLabel={restore?.publish ? "Khôi phục và xuất bản" : "Thay thế bản nháp"}
        destructive={false}
        loading={busy}
        onCancel={() => setRestore(null)}
        onConfirm={async () => {
          if (restore) await applyChange({
            action: "restore_version", versionId: restore.entry.versionId, publishNow: restore.publish,
          }, restore.publish ? "Đã khôi phục và xuất bản." : "Đã khôi phục vào bản nháp.");
        }}
      />
      <ConfirmDialog
        open={Boolean(resetText)}
        title="Khôi phục văn bản mặc định?"
        description={`Gỡ nội dung VI và EN tùy chỉnh của “${resetText}” trong bản đang sửa. Văn bản mặc định sẽ được dùng nếu có.`}
        confirmLabel="Gỡ tùy chỉnh"
        onCancel={() => setResetText(null)}
        onConfirm={() => {
          if (!resetText) return;
          const uiTexts = { ...config.uiTexts };
          delete uiTexts[resetText];
          setConfig({ ...config, uiTexts });
          setResetText(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmReset)}
        title="Khôi phục cấu hình mặc định?"
        description={`Đặt lại “${confirmReset?.label ?? ""}” trong bản nháp đã lưu. Các thay đổi chưa lưu ở mọi mục sẽ mất. Bản đang xuất bản được giữ nguyên.`}
        confirmLabel="Khôi phục về Nháp"
        destructive={false}
        loading={busy}
        onCancel={() => setConfirmReset(null)}
        onConfirm={async () => {
          if (confirmReset) await applyChange({
            action: "reset_defaults", scope: confirmReset.scope, publishNow: false,
          }, `Đã khôi phục mặc định “${confirmReset.label}” vào bản nháp.`);
        }}
      />
    </div>
  );
}
