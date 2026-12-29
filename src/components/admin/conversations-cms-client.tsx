"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bot,
  ExternalLink,
  Plus,
  Save,
  Sparkles,
} from "lucide-react";
import type { ContentPublishStatus, ConversationTopic, SeoMeta } from "@/lib/types";
import { CONVERSATION_PARTS } from "@/lib/learning-cms-shared";
import { slugifyVi } from "@/lib/seo-utils";
import { LearningList, RemoveDraftItem, useLearningList, type LearningPage } from "./learning-list";
import styles from "./management.module.css";
import { useAdminToast } from "./toast-provider";
import { ConfirmDialog } from "./confirm-dialog";
import { SeoPanel } from "./seo-panel";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type ConversationForm = {
  id?: string;
  slug: string;
  title_vi: string;
  title_en: string;
  part: ConversationTopic["part"];
  level: string;
  opener: string;
  description_vi: string;
  description_en: string;
  vocabText: string;
  sampleQuestions: string[];
  systemPrompt: string;
  status: ContentPublishStatus;
  is_premium: boolean;
  sort_order: number;
  seo_meta: SeoMeta;
};

const PROMPT_TEMPLATES = [
  {
    label: "Examiner thân thiện (Part 1)",
    text: "Act as a warm IELTS Speaking Part 1 examiner. Keep questions conversational and concise (2-3 sentences), encourage natural elaboration with reasons/examples, and highlight useful collocations in quickTipVi.",
  },
  {
    label: "Thảo luận học thuật sâu (Part 3)",
    text: "Act as an experienced IELTS Speaking Part 3 examiner. Ask analytical follow-up questions exploring social trends, pros/cons, and future predictions. Push the learner toward Band 7.5-8.5 hedging and academic vocabulary.",
  },
  {
    label: "Đóng vai đời sống (Daily Life)",
    text: "Role-play an everyday realistic situation with the learner. Stay in character, respond naturally in 2-3 sentences, and gently correct awkward phrasing or pronunciation-related word choices in quickTipVi.",
  },
];

function createEmptyConversation(): ConversationForm {
  return {
    slug: "",
    title_vi: "",
    title_en: "",
    part: "Part 1",
    level: "Band 6.0–7.5",
    opener: "Hello! Let's start today's IELTS Speaking practice. Could you tell me about your thoughts on this topic?",
    description_vi: "",
    description_en: "",
    vocabText: "",
    sampleQuestions: [""],
    systemPrompt: "",
    status: "published",
    is_premium: false,
    sort_order: 0,
    seo_meta: {},
  };
}

function topicToForm(t: ConversationTopic): ConversationForm {
  return {
    id: t.id,
    slug: t.slug,
    title_vi: t.title_vi,
    title_en: t.title_en,
    part: t.part,
    level: t.level,
    opener: t.opener,
    description_vi: t.description_vi,
    description_en: t.description_en,
    vocabText: (t.suggestedVocab ?? []).join(", "),
    sampleQuestions:
      t.sampleQuestions && t.sampleQuestions.length > 0
        ? t.sampleQuestions
        : [t.opener],
    systemPrompt: t.systemPrompt ?? "",
    status: t.status ?? "published",
    is_premium: Boolean(t.is_premium),
    sort_order: t.sort_order ?? 0,
    seo_meta: t.seo_meta ?? {},
  };
}

export function ConversationsCmsClient({
  initial,
  canDelete,
  aiModel,
}: {
  initial: LearningPage<ConversationTopic>;
  canDelete: boolean;
  aiModel: string;
}) {
  const toast = useAdminToast();
  const list = useLearningList("conversations", initial);
  const { en, reloadItems } = list;
  const [editing, setEditing] = useState<ConversationForm | null>(null);
  const [slugLocked, setSlugLocked] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showSeo, setShowSeo] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ConversationTopic | null>(null);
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

  const updateForm = (patch: Partial<ConversationForm>) => {
    setEditing((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirty(true);
  };

  const handleSave = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const suggestedVocab = editing.vocabText
        .split(/[,\n]/)
        .map((v) => v.trim())
        .filter(Boolean);
      const sampleQuestions = editing.sampleQuestions
        .map((q) => q.trim())
        .filter(Boolean);

      const payload = {
        slug: editing.slug || slugifyVi(editing.title_en || editing.title_vi),
        title_vi: editing.title_vi,
        title_en: editing.title_en || editing.title_vi,
        part: editing.part,
        level: editing.level,
        opener: editing.opener,
        description_vi: editing.description_vi,
        description_en: editing.description_en || editing.description_vi,
        suggestedVocab,
        sampleQuestions,
        systemPrompt: editing.systemPrompt,
        status: editing.status,
        is_premium: editing.is_premium,
        sort_order: Number(editing.sort_order) || 0,
        seo_meta: editing.seo_meta,
      };

      const isEdit = Boolean(editing.id);
      const url = isEdit
        ? `/api/admin/learning/conversations/${editing.id}`
        : "/api/admin/learning/conversations";

      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Không thể lưu chủ đề hội thoại.");
        return;
      }

      toast.success(
        isEdit
          ? "Đã cập nhật chủ đề Hội thoại AI!"
          : "Đã thêm chủ đề Hội thoại AI mới!"
      );
      setDirty(false);
      reloadItems();
      setEditing(topicToForm(data.item));
      setSlugLocked(true);
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (t: ConversationTopic) => {
    const id = t.id ?? t.slug;
    const res = await fetch(`/api/admin/learning/conversations/${id}`, {
      method: "POST",
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Không thể nhân bản chủ đề.");
      return;
    }
    toast.success("Đã nhân bản chủ đề thành bản nháp!");
    reloadItems();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const id = deleteTarget.id ?? deleteTarget.slug;
      const res = await fetch(`/api/admin/learning/conversations/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = await res.json();
        toast.error(d.error || "Xóa thất bại.");
        return;
      }
      toast.success(`Đã xóa chủ đề "${deleteTarget.title_vi}".`);
      setDeleteTarget(null);
      reloadItems();
    } finally {
      setDeleting(false);
    }
  };

  if (editing) {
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
              Danh sách chủ đề
            </Button>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              {editing.id ? "Chỉnh sửa Chủ đề Hội thoại AI" : "Tạo Chủ đề Hội thoại AI mới"}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {editing.slug && (
              <Link
                href={`/conversations?topic=${editing.slug}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Mở thử với AI
              </Link>
            )}
            <Button type="button" size="sm" disabled={saving} onClick={handleSave}>
              <Save className="h-4 w-4" />
              {saving ? "Đang lưu..." : "Lưu chủ đề"}
            </Button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="conversations-editing-title_vi" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Tên chủ đề (Tiếng Việt) *
                </label>
                <input id="conversations-editing-title_vi"
                  type="text"
                  value={editing.title_vi}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateForm({
                      title_vi: val,
                      ...(!slugLocked ? { slug: slugifyVi(val) } : {}),
                    });
                  }}
                  placeholder="VD: Công việc & Sự nghiệp"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label htmlFor="conversations-editing-title_en" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Tên chủ đề (Tiếng Anh) *
                </label>
                <input id="conversations-editing-title_en"
                  type="text"
                  value={editing.title_en}
                  onChange={(e) => updateForm({ title_en: e.target.value })}
                  placeholder="Job & Career Goals"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="conversations-editing-slug" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Slug *
                </label>
                <input id="conversations-editing-slug"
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
                <label htmlFor="conversations-editing-part" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Phần thi Speaking
                </label>
                <select id="conversations-editing-part"
                  value={editing.part}
                  onChange={(e) =>
                    updateForm({ part: e.target.value as ConversationTopic["part"] })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {CONVERSATION_PARTS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="conversations-editing-level" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Trình độ Band
                </label>
                <input id="conversations-editing-level"
                  type="text"
                  value={editing.level}
                  onChange={(e) => updateForm({ level: e.target.value })}
                  placeholder="Band 6.0–8.0"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label htmlFor="conversations-editing-opener" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                Câu mở đầu hội thoại của AI (Tiếng Anh) *
              </label>
              <textarea id="conversations-editing-opener"
                rows={2}
                value={editing.opener}
                onChange={(e) => updateForm({ opener: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="conversations-editing-description_vi" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Mô tả ngắn (VI) *
                </label>
                <textarea id="conversations-editing-description_vi"
                  rows={2}
                  value={editing.description_vi}
                  onChange={(e) => updateForm({ description_vi: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label htmlFor="conversations-editing-description_en" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Mô tả ngắn (EN)
                </label>
                <textarea id="conversations-editing-description_en"
                  rows={2}
                  value={editing.description_en}
                  onChange={(e) => updateForm({ description_en: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label htmlFor="conversations-editing-vocabText" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                Từ vựng / Collocations gợi ý (phân tách bằng dấu phẩy)
              </label>
              <input id="conversations-editing-vocabText"
                type="text"
                value={editing.vocabText}
                onChange={(e) => updateForm({ vocabText: e.target.value })}
                placeholder="close-knit family, look up to, quality time, take after"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            {/* Sample Follow-up Questions */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Bộ câu hỏi mẫu trong chủ đề
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateForm({
                      sampleQuestions: [...editing.sampleQuestions, ""],
                    })
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm câu hỏi
                </Button>
              </div>
              {editing.sampleQuestions.map((q, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    value={q}
                    onChange={(e) => {
                      const next = [...editing.sampleQuestions];
                      next[idx] = e.target.value;
                      updateForm({ sampleQuestions: next });
                    }}
                    placeholder={`Câu hỏi mẫu #${idx + 1}...`}
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <RemoveDraftItem
                    name={`câu hỏi mẫu ${idx + 1}`}
                    onRemove={() =>
                      updateForm({
                        sampleQuestions: editing.sampleQuestions.filter(
                          (_, i) => i !== idx
                        ),
                      })
                    }
                  />
                </div>
              ))}
            </div>

            {/* AI System Prompt */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3 dark:border-emerald-900 dark:bg-emerald-950/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                  <Bot className="h-4 w-4 text-emerald-600" />
                  Prompt hướng dẫn vai trò AI ({aiModel})
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PROMPT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => updateForm({ systemPrompt: tpl.text })}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
                  >
                    <Sparkles className="h-3 w-3" />
                    {tpl.label}
                  </button>
                ))}
              </div>
              <textarea
                rows={4}
                value={editing.systemPrompt}
                onChange={(e) => updateForm({ systemPrompt: e.target.value })}
                placeholder="Để trống để dùng prompt mặc định của Ôn IELTS, hoặc nhập chỉ dẫn riêng cho chủ đề này (vai diễn, ngữ cảnh, tiêu chí sửa lỗi)..."
                className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </Card>

          <div className="space-y-4">
            <Card className="p-5 space-y-4">
              <h2 className="font-semibold text-foreground">
                Xuất bản & Thứ tự
              </h2>
              <div>
                <label htmlFor="conversations-editing-status" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Trạng thái
                </label>
                <select id="conversations-editing-status"
                  value={editing.status}
                  onChange={(e) =>
                    updateForm({ status: e.target.value as ContentPublishStatus })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="published">Đã xuất bản</option>
                  <option value="draft">Bản nháp (Ẩn khỏi học viên)</option>
                </select>
              </div>
              <div>
                <label htmlFor="conversations-editing-sort_order" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Thứ tự hiển thị
                </label>
                <input id="conversations-editing-sort_order"
                  type="number"
                  min={0}
                  value={editing.sort_order}
                  onChange={(e) =>
                    updateForm({ sort_order: Number.parseInt(e.target.value, 10) || 0 })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800 cursor-pointer">
                <span className="font-bold text-slate-900 dark:text-white">
                  Chủ đề Premium
                </span>
                <input
                  type="checkbox"
                  checked={editing.is_premium}
                  onChange={(e) => updateForm({ is_premium: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => setShowSeo((v) => !v)}
              >
                {showSeo ? "Ẩn tùy chọn SEO" : "Mở cấu hình SEO"}
              </Button>
            </Card>
          </div>
        </div>

        {showSeo && (
          <SeoPanel
            seoMeta={editing.seo_meta}
            onChange={(seo_meta) => updateForm({ seo_meta })}
            fallbackTitle={editing.title_vi}
            fallbackDescription={editing.description_vi}
            slug={editing.slug}
            basePath="/conversations"
            contentHtml={`<h2>${editing.title_vi}</h2><p>${editing.description_vi}</p><p>${editing.opener}</p>`}
          />
        )}
      </div>
    );
  }

  return (
    <>
      <LearningList
        list={list}
        title={en ? "AI conversations" : "Hội thoại AI"}
        createLabel={en ? "New topic" : "Thêm chủ đề"}
        searchLabel={en ? "Search topic, slug or description" : "Tìm tên chủ đề, slug, mô tả"}
        options={{
          label: en ? "All parts" : "Tất cả phần thi",
          values: CONVERSATION_PARTS.map(value => ({ value, name: value })),
        }}
        onCreate={() => {
          setEditing(createEmptyConversation());
          setSlugLocked(false);
          setDirty(false);
        }}
        onEdit={item => {
          setEditing(topicToForm(item));
          setSlugLocked(true);
          setDirty(false);
        }}
        onDuplicate={handleDuplicate}
        onDelete={canDelete ? setDeleteTarget : undefined}
        describe={item => ({
          published: item.status !== "draft",
          preview: `/conversations?topic=${item.slug}`,
          summary: <>{item.part} · {item.level}{item.systemPrompt?.trim() && " · Custom Prompt"}</>,
          details: <>{en ? item.title_vi : item.title_en}<p>{en ? item.description_en : item.description_vi}</p><p>{item.suggestedVocab.join(", ")}</p></>,
        })}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xóa chủ đề hội thoại?"
        description={`Chủ đề "${deleteTarget?.title_vi ?? ""}" sẽ bị xóa khỏi danh sách luyện nói AI.`}
        confirmLabel="Xóa chủ đề"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </>
  );
}
