"use client";

/* eslint-disable @next/next/no-img-element */
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ExternalLink,
  FileUp,
  Video,
  Plus,
  Save,
  Subtitles,
} from "lucide-react";
import type { LearnVideo, SeoMeta } from "@/lib/types";
import { extractYoutubeVideoId } from "@/lib/sanitize";
import { slugifyVi } from "@/lib/seo-utils";
import {
  formatSecondsClock,
  parseSrtOrVtt,
  parseSubtitlesToTranscript,
} from "@/lib/subtitle-parser";
import { LearningList, RemoveDraftItem, useLearningList, type LearningPage } from "./learning-list";
import { SectionSwitcher } from "./management-controls";
import styles from "./management.module.css";
import { useAdminToast } from "./toast-provider";
import { ConfirmDialog } from "./confirm-dialog";
import { SeoPanel } from "./seo-panel";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type TranscriptRow = {
  startSec: number;
  endSec: number;
  en: string;
  vi: string;
};

type VideoForm = {
  id?: string;
  slug: string;
  youtube_input: string;
  title_vi: string;
  title_en: string;
  description_vi: string;
  description_en: string;
  level: string;
  duration_label: string;
  is_published: boolean;
  is_premium: boolean;
  seo_meta: SeoMeta;
  transcript: TranscriptRow[];
};

function createEmptyVideo(): VideoForm {
  return {
    slug: "",
    youtube_input: "",
    title_vi: "",
    title_en: "",
    description_vi: "",
    description_en: "",
    level: "Band 6.0–7.5",
    duration_label: "08:00",
    is_published: false,
    is_premium: false,
    seo_meta: {},
    transcript: [{ startSec: 0, endSec: 10, en: "", vi: "" }],
  };
}

function videoToForm(v: LearnVideo): VideoForm {
  return {
    id: v.id,
    slug: v.slug,
    youtube_input: v.youtube_id,
    title_vi: v.title_vi,
    title_en: v.title_en,
    description_vi: v.description_vi,
    description_en: v.description_en,
    level: v.level,
    duration_label: v.duration_label,
    is_published: v.is_published !== false,
    is_premium: Boolean(v.is_premium),
    seo_meta: v.seo_meta ?? {},
    transcript:
      v.transcript.length > 0
        ? v.transcript
        : [{ startSec: 0, endSec: 10, en: "", vi: "" }],
  };
}

export function VideosCmsClient({
  initial,
  canDelete,
}: {
  initial: LearningPage<LearnVideo>;
  canDelete: boolean;
}) {
  const toast = useAdminToast();
  const list = useLearningList("videos", initial);
  const { en, reloadItems } = list;
  const [editing, setEditing] = useState<VideoForm | null>(null);
  const [slugLocked, setSlugLocked] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<"info" | "subtitles" | "seo">("info");

  // Subtitle file / raw paste import state
  const enFileRef = useRef<HTMLInputElement>(null);
  const viFileRef = useRef<HTMLInputElement>(null);
  const [pasteBoxOpen, setPasteBoxOpen] = useState(false);
  const [rawPasteText, setRawPasteText] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<LearnVideo | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!dirty || !editing) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty, editing]);

  const updateForm = (patch: Partial<VideoForm>) => {
    setEditing((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirty(true);
  };

  const updateLine = (idx: number, patch: Partial<TranscriptRow>) => {
    setEditing((prev) => {
      if (!prev) return prev;
      const next = [...prev.transcript];
      if (!next[idx]) return prev;
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, transcript: next };
    });
    setDirty(true);
  };

  const handleImportEnSubtitleFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !editing) return;
    const raw = await file.text();
    const parsed = parseSubtitlesToTranscript(raw);
    if (parsed.length === 0) {
      toast.error("Không đọc được dòng phụ đề hợp lệ từ file .srt/.vtt này.");
      return;
    }
    updateForm({ transcript: parsed });
    toast.success(`Đã nhập thành công ${parsed.length} dòng phụ đề tiếng Anh!`);
  };

  const handleMergeViSubtitleFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !editing) return;
    const raw = await file.text();
    const viCues = parseSrtOrVtt(raw);
    if (viCues.length === 0) {
      toast.error("Không đọc được phụ đề tiếng Việt hợp lệ từ file này.");
      return;
    }
    const merged = editing.transcript.map((line, idx) => {
      const byTime = viCues.find(
        (v) => Math.abs(v.startSec - line.startSec) <= 2
      );
      const vi = byTime?.text ?? viCues[idx]?.text ?? line.vi;
      return { ...line, vi };
    });
    updateForm({ transcript: merged });
    toast.success(`Đã ghép bản dịch tiếng Việt (${viCues.length} dòng)!`);
  };

  const handlePasteImport = () => {
    if (!editing || !rawPasteText.trim()) return;
    const parsed = parseSubtitlesToTranscript(rawPasteText);
    if (parsed.length === 0) {
      toast.error("Định dạng SRT/VTT chưa hợp lệ. Kiểm tra mốc thời gian dạng 00:00:05,000 --> 00:00:12,000.");
      return;
    }
    updateForm({ transcript: parsed });
    setRawPasteText("");
    setPasteBoxOpen(false);
    toast.success(`Đã nhập ${parsed.length} dòng phụ đề từ nội dung dán!`);
  };

  const handleSave = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const payload = {
        slug: editing.slug || slugifyVi(editing.title_vi),
        youtube_input: editing.youtube_input,
        title_vi: editing.title_vi,
        title_en: editing.title_en || editing.title_vi,
        description_vi: editing.description_vi,
        description_en: editing.description_en || editing.description_vi,
        level: editing.level,
        duration_label: editing.duration_label,
        is_published: editing.is_published,
        is_premium: editing.is_premium,
        seo_meta: editing.seo_meta,
        transcript: editing.transcript.filter((l) => l.en.trim()),
      };

      const isEdit = Boolean(editing.id);
      const url = isEdit
        ? `/api/admin/learning/videos/${editing.id}`
        : "/api/admin/learning/videos";
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Không thể lưu video.");
        return;
      }

      toast.success(
        isEdit
          ? data.redirectCreated
            ? "Đã lưu video và tự tạo Redirect 301!"
            : "Đã cập nhật video thành công!"
          : "Đã tạo video tương tác mới!"
      );
      setDirty(false);
      reloadItems();
      setEditing(videoToForm(data.item));
      setSlugLocked(true);
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (v: LearnVideo) => {
    const res = await fetch(`/api/admin/learning/videos/${v.id}`, {
      method: "POST",
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Nhân bản thất bại.");
      return;
    }
    toast.success("Đã nhân bản video thành bản nháp!");
    reloadItems();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/learning/videos/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = await res.json();
        toast.error(d.error || "Xóa thất bại.");
        return;
      }
      toast.success(`Đã xóa video "${deleteTarget.title_vi}".`);
      setDeleteTarget(null);
      reloadItems();
    } finally {
      setDeleting(false);
    }
  };

  if (editing) {
    const parsedYtId = extractYoutubeVideoId(editing.youtube_input);
    const ytThumb = parsedYtId
      ? `https://i.ytimg.com/vi/${parsedYtId}/hqdefault.jpg`
      : null;

    return (
      <div className="space-y-5">
        <div className={styles.editorBar}>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (dirty && !window.confirm("Bạn có thay đổi chưa lưu. Rời trang?")) return;
                setEditing(null);
                setDirty(false);
              }}
            >
              <ArrowLeft className="h-4 w-4" />
              Danh sách Video
            </Button>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                {editing.id ? "Chỉnh sửa Video chép chính tả" : "Thêm Video chép chính tả mới"}
              </h1>
              <p className="text-xs text-slate-500">
                {editing.transcript.length} dòng phụ đề · YouTube ID:{" "}
                <span className="font-mono">{parsedYtId ?? "chưa hợp lệ"}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {editing.slug && (
              <Link
                href={`/videos/${editing.slug}?preview=1`}
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Xem trước
              </Link>
            )}
            <Button type="button" size="sm" disabled={saving} onClick={handleSave}>
              <Save className="h-4 w-4" />
              {saving ? "Đang lưu..." : "Lưu Video"}
            </Button>
          </div>
        </div>

        <SectionSwitcher
          label="Nội dung"
          value={activeTab}
          onChange={setActiveTab}
          items={[
            { id: "info", label: "Thông tin và YouTube" },
            { id: "subtitles", label: `Phụ đề và nhập SRT/VTT (${editing.transcript.length})` },
            { id: "seo", label: "SEO và VideoObject" },
          ]}
        />

        {/* TAB 1: INFO */}
        {activeTab === "info" && (
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2 space-y-4">
              <div>
                <label htmlFor="videos-editing-youtube_input" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Link YouTube hoặc YouTube Video ID *
                </label>
                <input id="videos-editing-youtube_input"
                  type="text"
                  value={editing.youtube_input}
                  onChange={(e) => updateForm({ youtube_input: e.target.value })}
                  placeholder="https://www.youtube.com/watch?v=M7lc1UVf-VE hoặc M7lc1UVf-VE"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Hỗ trợ tự tách ID từ link <code>youtube.com/watch?v=...</code>,{" "}
                  <code>youtu.be/...</code>, <code>youtube.com/shorts/...</code> hoặc 11 ký tự ID.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="videos-editing-title_vi" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Tiêu đề Video (VI) *
                  </label>
                  <input id="videos-editing-title_vi"
                    type="text"
                    value={editing.title_vi}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateForm({
                        title_vi: val,
                        ...(!slugLocked ? { slug: slugifyVi(val) } : {}),
                      });
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label htmlFor="videos-editing-title_en" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Tiêu đề Video (EN)
                  </label>
                  <input id="videos-editing-title_en"
                    type="text"
                    value={editing.title_en}
                    onChange={(e) => updateForm({ title_en: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="videos-editing-slug" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Slug (/videos/...) *
                  </label>
                  <input id="videos-editing-slug"
                    type="text"
                    value={editing.slug}
                    onChange={(e) => {
                      setSlugLocked(true);
                      updateForm({ slug: e.target.value });
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label htmlFor="videos-editing-level" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Trình độ (Level)
                  </label>
                  <input id="videos-editing-level"
                    type="text"
                    value={editing.level}
                    onChange={(e) => updateForm({ level: e.target.value })}
                    placeholder="Band 6.0–7.5"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label htmlFor="videos-editing-duration_label" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Thời lượng (MM:SS)
                  </label>
                  <input id="videos-editing-duration_label"
                    type="text"
                    value={editing.duration_label}
                    onChange={(e) => updateForm({ duration_label: e.target.value })}
                    placeholder="08:45"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="videos-editing-description_vi" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Mô tả Video (VI) *
                </label>
                <textarea id="videos-editing-description_vi"
                  rows={3}
                  value={editing.description_vi}
                  onChange={(e) => updateForm({ description_vi: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label htmlFor="videos-editing-description_en" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Mô tả Video (EN)
                </label>
                <textarea id="videos-editing-description_en"
                  rows={2}
                  value={editing.description_en}
                  onChange={(e) => updateForm({ description_en: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </Card>

            <div className="space-y-4">
              <Card className="p-5 space-y-3">
                <h2 className="font-semibold text-foreground">
                  Xem trước YouTube
                </h2>
                {ytThumb ? (
                  <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                    <img
                      src={ytThumb}
                      key={ytThumb}
                      onError={event => { event.currentTarget.hidden = true; }}
                      alt={editing.title_vi || "YouTube thumbnail"}
                      className="aspect-video w-full object-cover"
                    />
                    <p className="bg-slate-50 px-3 py-2 font-mono text-[11px] text-emerald-700 dark:bg-slate-900 dark:text-emerald-400">
                      ✓ Đã nhận diện ID: {parsedYtId}
                    </p>
                  </div>
                ) : (
                  <div className="flex aspect-video items-center justify-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400 dark:border-slate-700">
                    Dán link YouTube để xem trước
                  </div>
                )}
              </Card>

              <Card className="p-5 space-y-3">
                <h2 className="font-semibold text-foreground">
                  Xuất bản
                </h2>
                <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800 cursor-pointer">
                  <span className="font-bold">Xuất bản công khai</span>
                  <input
                    type="checkbox"
                    checked={editing.is_published}
                    onChange={(e) => updateForm({ is_published: e.target.checked })}
                    className="h-4 w-4 accent-emerald-600"
                  />
                </label>
                <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800 cursor-pointer">
                  <span className="font-bold">Video Premium</span>
                  <input
                    type="checkbox"
                    checked={editing.is_premium}
                    onChange={(e) => updateForm({ is_premium: e.target.checked })}
                    className="h-4 w-4 accent-emerald-600"
                  />
                </label>
              </Card>
            </div>
          </div>
        )}

        {/* TAB 2: SUBTITLE EDITOR + SRT/VTT IMPORTER */}
        {activeTab === "subtitles" && (
          <div className="space-y-4">
            <Card className="p-4 flex flex-wrap items-center justify-between gap-3 bg-emerald-50/40 border-emerald-200 dark:border-emerald-900 dark:bg-emerald-950/20">
              <div className="space-y-0.5">
                <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                  <Subtitles className="h-4 w-4 text-emerald-600" />
                  Nhập nhanh phụ đề từ file .SRT / .VTT
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Tải file phụ đề tiếng Anh (tự động tách mốc giây), sau đó có thể ghép thêm file dịch tiếng Việt cùng mốc thời gian.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={enFileRef}
                  type="file"
                  accept=".srt,.vtt,.txt"
                  onChange={handleImportEnSubtitleFile}
                  className="hidden"
                />
                <input
                  ref={viFileRef}
                  type="file"
                  accept=".srt,.vtt,.txt"
                  onChange={handleMergeViSubtitleFile}
                  className="hidden"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => enFileRef.current?.click()}
                >
                  <FileUp className="h-3.5 w-3.5" />
                  Nhập .SRT/.VTT (EN)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => viFileRef.current?.click()}
                >
                  <FileUp className="h-3.5 w-3.5" />
                  Ghép dịch .SRT/.VTT (VI)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPasteBoxOpen((v) => !v)}
                >
                  Dán nội dung SRT/VTT
                </Button>
              </div>
            </Card>

            {pasteBoxOpen && (
              <Card className="p-4 space-y-3">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Dán trực tiếp nội dung file .SRT hoặc WebVTT:
                </label>
                <textarea
                  rows={6}
                  value={rawPasteText}
                  onChange={(e) => setRawPasteText(e.target.value)}
                  placeholder={"1\n00:00:00,000 --> 00:00:12,000\nWelcome back to Ôn IELTS.\n\n2\n00:00:12,000 --> 00:00:25,000\nToday we will explore five paraphrasing strategies."}
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <div className="flex gap-2">
                  <Button type="button" size="sm" onClick={handlePasteImport}>
                    Phân tích & Nhập dòng phụ đề
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setPasteBoxOpen(false)}
                  >
                    Đóng
                  </Button>
                </div>
              </Card>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Tổng cộng {editing.transcript.length} dòng phụ đề tương tác
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const last = editing.transcript[editing.transcript.length - 1];
                  const nextStart = last ? last.endSec : 0;
                  updateForm({
                    transcript: [
                      ...editing.transcript,
                      {
                        startSec: nextStart,
                        endSec: nextStart + 12,
                        en: "",
                        vi: "",
                      },
                    ],
                  });
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm dòng phụ đề
              </Button>
            </div>

            <div className="space-y-3">
              {editing.transcript.map((line, idx) => (
                <Card key={idx} className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Badge>#{idx + 1}</Badge>
                      <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                        {formatSecondsClock(line.startSec)} → {formatSecondsClock(line.endSec)}
                      </span>
                      <label className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        Bắt đầu (s):
                        <input
                          type="number"
                          min={0}
                          value={line.startSec}
                          onChange={(e) =>
                            updateLine(idx, {
                              startSec: Number.parseInt(e.target.value, 10) || 0,
                            })
                          }
                          className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        Kết thúc (s):
                        <input
                          type="number"
                          min={1}
                          value={line.endSec}
                          onChange={(e) =>
                            updateLine(idx, {
                              endSec: Number.parseInt(e.target.value, 10) || 1,
                            })
                          }
                          className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </label>
                    </div>
                    <RemoveDraftItem
                      name={`dòng phụ đề ${idx + 1}`}
                      disabled={editing.transcript.length <= 1}
                      onRemove={() =>
                        updateForm({
                          transcript: editing.transcript.filter((_, i) => i !== idx),
                        })
                      }
                    />
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <input
                      type="text"
                      value={line.en}
                      onChange={(e) => updateLine(idx, { en: e.target.value })}
                      placeholder="Phụ đề tiếng Anh (EN)..."
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      type="text"
                      value={line.vi}
                      onChange={(e) => updateLine(idx, { vi: e.target.value })}
                      placeholder="Bản dịch tiếng Việt (VI)..."
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: SEO */}
        {activeTab === "seo" && (
          <SeoPanel
            seoMeta={editing.seo_meta}
            onChange={(seo_meta) => updateForm({ seo_meta })}
            fallbackTitle={editing.title_vi}
            fallbackDescription={editing.description_vi}
            slug={editing.slug}
            basePath="/videos"
            contentHtml={`<h2>${editing.title_vi}</h2><p>${editing.description_vi}</p><p>${editing.transcript
              .map((l) => l.en)
              .join(" ")}</p>`}
            coverImageUrl={ytThumb}
          />
        )}
      </div>
    );
  }

  return (
    <>
      <LearningList
        list={list}
        title={en ? "Video dictation" : "Video chép chính tả"}
        createLabel={en ? "New video" : "Thêm video"}
        searchLabel={en ? "Search title, YouTube ID or level" : "Tìm tên video, YouTube ID, trình độ"}
        onCreate={() => {
          setEditing(createEmptyVideo());
          setSlugLocked(false);
          setActiveTab("info");
          setDirty(false);
        }}
        onEdit={item => {
          setEditing(videoToForm(item));
          setSlugLocked(true);
          setActiveTab("info");
          setDirty(false);
        }}
        onDuplicate={handleDuplicate}
        onDelete={canDelete ? setDeleteTarget : undefined}
        describe={item => ({
          published: item.is_published !== false,
          preview: `/videos/${item.slug}?preview=1`,
          thumbnail: <Video size={22} />,
          summary: <>{item.level} · {item.duration_label} · {item.transcript.length} {en ? "captions" : "dòng phụ đề"}</>,
          details: <>{en ? item.description_en : item.description_vi}<p>YouTube ID {item.youtube_id}</p></>,
        })}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xóa Video chép chính tả?"
        description={`Video "${deleteTarget?.title_vi ?? ""}" và toàn bộ phụ đề song ngữ sẽ bị xóa vĩnh viễn.`}
        confirmLabel="Xóa Video"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </>
  );
}
