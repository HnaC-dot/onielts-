"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ExternalLink, Pencil, Plus, Save, Trash2 } from "lucide-react";
import type { ContentPublishStatus, FaqItem, SeoMeta, StaticPageItem } from "@/lib/types";
import { auditHeadingStructure } from "@/lib/heading-typography";
import { FAQ_CATEGORIES } from "@/lib/system-cms-shared";
import { useAdminToast } from "./toast-provider";
import { ConfirmDialog } from "./confirm-dialog";
import { RichTextEditor } from "./rich-text-editor";
import { SeoPanel } from "./seo-panel";
import { AdminTitle } from "./admin-title";
import { SectionSwitcher } from "./management-controls";
import styles from "./management.module.css";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function PagesCmsClient({
  isAdmin,
  initialPages,
  initialFaqs,
}: {
  isAdmin: boolean;
  initialPages: StaticPageItem[];
  initialFaqs: FaqItem[];
}) {
  const toast = useAdminToast();
  const [tab, setTab] = useState<"pages" | "faqs">("pages");
  const [pages, setPages] = useState<StaticPageItem[]>(initialPages);
  const [faqs, setFaqs] = useState<FaqItem[]>(initialFaqs);
  const [saving, setSaving] = useState(false);

  // Page editor state
  const [activePageSlug, setActivePageSlug] = useState<string>(
    initialPages[0]?.slug ?? "about"
  );
  const activePage = pages.find((p) => p.slug === activePageSlug) ?? pages[0] ?? null;
  const [showPageSeo, setShowPageSeo] = useState(false);
  const [publishHeadingWarnings, setPublishHeadingWarnings] = useState<string[] | null>(null);

  // FAQ editor state
  const [editingFaq, setEditingFaq] = useState<{
    id?: string;
    question_vi: string;
    question_en: string;
    answer_vi: string;
    answer_en: string;
    category: string;
    sort_order: number;
    is_published: boolean;
  } | null>(null);
  const [deleteFaqTarget, setDeleteFaqTarget] = useState<FaqItem | null>(null);

  const reloadBundle = async () => {
    const res = await fetch("/api/admin/pages");
    if (res.ok) {
      const data = await res.json();
      setPages(data.pages ?? []);
      setFaqs(data.faqs ?? []);
    }
  };

  const patchLocalPage = (slug: string, patch: Partial<StaticPageItem>) => {
    setPages((prev) => prev.map((p) => (p.slug === slug ? { ...p, ...patch } : p)));
  };

  const saveActivePage = async (bypassHeadingWarning = false) => {
    if (!activePage) return;

    if (activePage.status === "published" && !bypassHeadingWarning) {
      const viAudit = auditHeadingStructure(activePage.body_vi);
      const enAudit = activePage.body_en
        ? auditHeadingStructure(activePage.body_en)
        : { warnings: [] };
      const allWarnings = [
        ...viAudit.warnings,
        ...enAudit.warnings.map((w) => `[Bản EN] ${w}`),
      ];
      if (allWarnings.length > 0) {
        setPublishHeadingWarnings(allWarnings);
        return;
      }
    }

    setPublishHeadingWarnings(null);
    setSaving(true);
    try {
      const res = await fetch("/api/admin/pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "page",
          page: {
            id: activePage.id,
            slug: activePage.slug,
            title_vi: activePage.title_vi,
            title_en: activePage.title_en,
            body_vi: activePage.body_vi,
            body_en: activePage.body_en,
            status: activePage.status,
            seo_meta: activePage.seo_meta ?? {},
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Lưu trang tĩnh thất bại.");
        return;
      }
      toast.success(`Đã lưu nội dung trang /${activePage.slug}!`);
      await reloadBundle();
    } finally {
      setSaving(false);
    }
  };

  const saveFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFaq) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "faq", faq: editingFaq }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Lưu câu hỏi FAQ thất bại.");
        return;
      }
      toast.success(
        editingFaq.id ? "Đã cập nhật câu hỏi FAQ!" : "Đã thêm câu hỏi FAQ mới!"
      );
      setEditingFaq(null);
      await reloadBundle();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <AdminTitle>Trang tĩnh &amp; FAQs</AdminTitle>
      <SectionSwitcher label="Loại nội dung" value={tab} onChange={setTab}
        items={[
          { id: "pages", label: `Trang tĩnh (${pages.length})` },
          { id: "faqs", label: `FAQs (${faqs.length})` },
        ]}
      />
      {tab === "pages" && !activePage && <p className={styles.empty}>Chưa có trang tĩnh.</p>}

      {/* TAB 1: STATIC PAGES */}
      {tab === "pages" && activePage && (
        <div className="grid gap-6 lg:grid-cols-12">
          <label className="grid gap-2 text-sm font-semibold lg:hidden">
            Chọn trang cần sửa
            <select className="w-full rounded-xl border border-border bg-surface p-2" value={activePage.slug}
              onChange={event => setActivePageSlug(event.target.value)}>
              {pages.map(p => <option key={p.slug} value={p.slug}>{p.title_vi}</option>)}
            </select>
          </label>
          <Card className="hidden p-3 lg:block lg:col-span-3 space-y-1 h-fit">
            <p className="px-2 pb-1 text-sm font-semibold text-muted-foreground">
              Trang cần sửa
            </p>
            {pages.map((p) => (
              <button
                key={p.slug}
                type="button"
                aria-pressed={p.slug === activePage.slug}
                onClick={() => setActivePageSlug(p.slug)}
                className={`w-full rounded-xl px-3 py-2.5 text-left text-xs transition cursor-pointer ${
                  p.slug === activePage.slug
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <p className="font-bold">{p.title_vi}</p>
                <p
                  className={`font-mono text-[10px] ${
                    p.slug === activePage.slug ? "text-emerald-100" : "text-slate-400"
                  }`}
                >
                  /{p.slug}
                </p>
              </button>
            ))}
          </Card>

          <div className="lg:col-span-9 space-y-5">
            <Card className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <div>
                  <Badge>/{activePage.slug}</Badge>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Cập nhật lần cuối:{" "}
                    {new Date(activePage.updated_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/${activePage.slug}`}
                    target="_blank"
                    className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Xem trang
                  </Link>
                  <Button
                    type="button"
                    size="sm"
                    disabled={saving || (!isAdmin && activePage.slug.startsWith("legal/"))}
                    onClick={() => void saveActivePage(false)}
                  >
                    <Save className="h-4 w-4" />
                    {saving ? "Đang lưu..." : "Lưu trang"}
                  </Button>
                </div>
              </div>

              {!isAdmin && activePage.slug.startsWith("legal/") && (
                <p role="note" className="text-sm text-muted-foreground">Chỉ Admin có thể lưu trang pháp lý.</p>
              )}
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="pages-activePage-title_vi" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Tiêu đề (VI) *
                  </label>
                  <input id="pages-activePage-title_vi"
                    type="text"
                    value={activePage.title_vi}
                    onChange={(e) =>
                      patchLocalPage(activePage.slug, { title_vi: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label htmlFor="pages-activePage-title_en" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Tiêu đề (EN)
                  </label>
                  <input id="pages-activePage-title_en"
                    type="text"
                    value={activePage.title_en}
                    onChange={(e) =>
                      patchLocalPage(activePage.slug, { title_en: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label htmlFor="pages-activePage-status" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Trạng thái
                  </label>
                  <select id="pages-activePage-status"
                    value={activePage.status}
                    onChange={(e) =>
                      patchLocalPage(activePage.slug, {
                        status: e.target.value as ContentPublishStatus,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="published">Công khai</option>
                    <option value="draft">Bản nháp</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Nội dung trang (Tiếng Việt — Rich Text) *
                </label>
                <RichTextEditor
                  key={`${activePage.slug}-vi`}
                  preset="static-page"
                  value={activePage.body_vi}
                  onChange={(html) =>
                    patchLocalPage(activePage.slug, { body_vi: html })
                  }
                  placeholder="Nhập nội dung trang..."
                />
              </div>

              <div>
                <label htmlFor="pages-activePage-body_en" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Nội dung trang (Tiếng Anh — tùy chọn)
                </label>
                <textarea id="pages-activePage-body_en"
                  rows={4}
                  value={activePage.body_en}
                  onChange={(e) =>
                    patchLocalPage(activePage.slug, { body_en: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowPageSeo((v) => !v)}
              >
                {showPageSeo ? "Ẩn SEO trang này" : "Mở cấu hình SEO trang này"}
              </Button>
            </Card>

            {showPageSeo && (
              <SeoPanel
                seoMeta={activePage.seo_meta ?? {}}
                onChange={(seo_meta: SeoMeta) =>
                  patchLocalPage(activePage.slug, { seo_meta })
                }
                fallbackTitle={activePage.title_vi}
                fallbackDescription={activePage.seo_meta?.metaDescription || activePage.title_vi}
                slug={activePage.slug}
                basePath=""
                contentHtml={activePage.body_vi}
              />
            )}
          </div>
        </div>
      )}

      {/* TAB 2: FAQS */}
      {tab === "faqs" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  setEditingFaq({
                    question_vi: "",
                    question_en: "",
                    answer_vi: "",
                    answer_en: "",
                    category: "general",
                    sort_order: faqs.length + 1,
                    is_published: true,
                  })
                }
              >
                <Plus className="h-4 w-4" />
                Thêm câu hỏi FAQ
              </Button>
              <Link
                href="/legal/faqs"
                target="_blank"
                className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Xem trang /legal/faqs
              </Link>
            </div>
            <Badge variant="secondary">{faqs.length} câu hỏi</Badge>
          </div>

          {editingFaq && (
            <Card className="border-emerald-300 bg-emerald-50/30 p-5 dark:border-emerald-900 dark:bg-emerald-950/20">
              <form onSubmit={saveFaq} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {editingFaq.id ? "Chỉnh sửa FAQ" : "Thêm FAQ mới"}
                  </h2>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditingFaq(null)}
                  >
                    Đóng
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="pages-editingFaq-category" className="mb-1 block text-sm font-semibold">Nhóm chủ đề</label>
                    <select id="pages-editingFaq-category"
                      value={editingFaq.category}
                      onChange={(e) =>
                        setEditingFaq({ ...editingFaq, category: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {FAQ_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="pages-editingFaq-sort_order" className="mb-1 block text-sm font-semibold">Thứ tự hiển thị</label>
                    <input id="pages-editingFaq-sort_order"
                      type="number"
                      min={0}
                      value={editingFaq.sort_order}
                      onChange={(e) =>
                        setEditingFaq({
                          ...editingFaq,
                          sort_order: Number.parseInt(e.target.value, 10) || 0,
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <label className="flex items-center gap-2 pt-5 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingFaq.is_published}
                      onChange={(e) =>
                        setEditingFaq({ ...editingFaq, is_published: e.target.checked })
                      }
                      className="h-4 w-4 accent-emerald-600"
                    />
                    Hiển thị công khai
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="pages-editingFaq-question_vi" className="mb-1 block text-sm font-semibold">Câu hỏi (VI) *</label>
                    <input id="pages-editingFaq-question_vi"
                      type="text"
                      required
                      value={editingFaq.question_vi}
                      onChange={(e) =>
                        setEditingFaq({ ...editingFaq, question_vi: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor="pages-editingFaq-question_en" className="mb-1 block text-sm font-semibold">Câu hỏi (EN)</label>
                    <input id="pages-editingFaq-question_en"
                      type="text"
                      value={editingFaq.question_en}
                      onChange={(e) =>
                        setEditingFaq({ ...editingFaq, question_en: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="pages-editingFaq-answer_vi" className="mb-1 block text-sm font-semibold">Câu trả lời (VI) *</label>
                    <textarea id="pages-editingFaq-answer_vi"
                      rows={3}
                      required
                      value={editingFaq.answer_vi}
                      onChange={(e) =>
                        setEditingFaq({ ...editingFaq, answer_vi: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor="pages-editingFaq-answer_en" className="mb-1 block text-sm font-semibold">Câu trả lời (EN)</label>
                    <textarea id="pages-editingFaq-answer_en"
                      rows={3}
                      value={editingFaq.answer_en}
                      onChange={(e) =>
                        setEditingFaq({ ...editingFaq, answer_en: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>

                <Button type="submit" size="sm" disabled={saving}>
                  <Save className="h-3.5 w-3.5" />
                  {saving ? "Đang lưu..." : "Lưu câu hỏi FAQ"}
                </Button>
              </form>
            </Card>
          )}

          <div className={styles.rows}>
            {!faqs.length && <p className="p-4">Chưa có câu hỏi thường gặp.</p>}
            {faqs.map((f) => (
              <article key={f.id} className="p-4 flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5 flex-1 basis-60 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="secondary">#{f.sort_order}</Badge>
                    <Badge>{f.category}</Badge>
                    {!f.is_published && <Badge variant="amber">Đang ẩn</Badge>}
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {f.question_vi}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {f.answer_vi}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setEditingFaq({
                        id: f.id,
                        question_vi: f.question_vi,
                        question_en: f.question_en,
                        answer_vi: f.answer_vi,
                        answer_en: f.answer_en,
                        category: f.category,
                        sort_order: f.sort_order,
                        is_published: f.is_published,
                      })
                    }
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Sửa
                  </Button>
                  {isAdmin && <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-red-600"
                    aria-label={`Xóa ${f.question_vi}`}
                    onClick={() => setDeleteFaqTarget(f)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(publishHeadingWarnings && publishHeadingWarnings.length > 0)}
        title="Cảnh báo cấu trúc tiêu đề (SEO & Accessibility)"
        description={
          publishHeadingWarnings
            ? `Phát hiện vấn đề phân cấp tiêu đề trong trang /${activePage?.slug ?? ""}: ${publishHeadingWarnings.join(" • ")}`
            : ""
        }
        confirmLabel="Vẫn xuất bản"
        cancelLabel="Quay lại sửa"
        destructive={false}
        loading={saving}
        onCancel={() => setPublishHeadingWarnings(null)}
        onConfirm={() => void saveActivePage(true)}
      />

      <ConfirmDialog
        open={Boolean(deleteFaqTarget)}
        title="Xóa câu hỏi FAQ?"
        description={`Câu hỏi "${deleteFaqTarget?.question_vi ?? ""}" sẽ bị xóa khỏi /legal/faqs và /pricing.`}
        confirmLabel="Xóa FAQ"
        onCancel={() => setDeleteFaqTarget(null)}
        onConfirm={async () => {
          if (!deleteFaqTarget) return;
          const res = await fetch(
            `/api/admin/pages?kind=faq&id=${encodeURIComponent(deleteFaqTarget.id)}`,
            { method: "DELETE" }
          );
          if (res.ok) {
            toast.success("Đã xóa câu hỏi FAQ.");
            setDeleteFaqTarget(null);
            await reloadBundle();
          }
        }}
      />
    </div>
  );
}
