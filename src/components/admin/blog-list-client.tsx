"use client";

/* eslint-disable @next/next/no-img-element */
import React, { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { EmptyList, ListPager, ListSearch } from "./management-controls";
import styles from "./management.module.css";
import { useRouter } from "next/navigation";
import {
  Copy,
  ExternalLink,
  FileText,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { BlogPost } from "@/lib/types";
import { BLOG_CATEGORIES, resolveBlogStatus } from "@/lib/blog-shared";
import { evaluateSeoChecklist } from "@/lib/seo-utils";
import { useAdminToast } from "./toast-provider";
import { ConfirmDialog } from "./confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface BlogListClientProps {
  initialItems: BlogPost[];
  initialTotal: number;
}

export function BlogListClient({
  initialItems,
  initialTotal,
}: BlogListClientProps) {
  const router = useRouter();
  const toast = useAdminToast();
  const en = useLocale() === "en";
  const currentRequest = useRef(0);
  const [loadError, setLoadError] = useState(false);
  const [filtered, setFiltered] = useState(false);
  const [items, setItems] = useState<BlogPost[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState<"" | "draft" | "published" | "scheduled">("");
  const [featured, setFeatured] = useState<"" | "true" | "false">("");
  const [premium, setPremium] = useState<"" | "true" | "false">("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BlogPost | null>(null);
  const [deleting, setDeleting] = useState(false);

  const pageSize = 15;

  const fetchPosts = useCallback(
    async (
      nextPage: number,
      search: string,
      cat: string,
      st: string,
      feat: string,
      prem: string
    ) => {
      const request = ++currentRequest.current;
      setLoading(true);
      setLoadError(false);
      try {
        const params = new URLSearchParams({
          page: String(nextPage),
          pageSize: String(pageSize),
        });
        if (search.trim()) params.set("q", search.trim());
        if (cat) params.set("category", cat);
        if (st) params.set("status", st);
        if (feat) params.set("featured", feat);
        if (prem) params.set("premium", prem);
        const res = await fetch(`/api/admin/blog?${params.toString()}`);
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (request === currentRequest.current) {
          setFiltered(Boolean(search.trim() || cat || st || feat || prem));
          setItems(data.items ?? []);
          setTotal(data.total ?? 0);
          setPage(data.page ?? nextPage);
        }
      } catch {
        if (request === currentRequest.current) setLoadError(true);
      } finally {
        if (request === currentRequest.current) setLoading(false);
      }
    },
    []
  );

  const handleDuplicate = async (post: BlogPost) => {
    setBusyId(post.id);
    try {
      const res = await fetch(`/api/admin/blog/${post.id}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Không thể nhân bản bài viết.");
        return;
      }
      toast.success(`Đã nhân bản thành bản nháp "${data.post.title_vi}"`);
      await fetchPosts(1, q, category, status, featured, premium);
      router.refresh();
    } catch {
      toast.error("Không nhân bản được bài viết. Kiểm tra kết nối rồi thử lại.");
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/blog/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Không thể xóa bài viết.");
        return;
      }
      toast.success(`Đã xóa bài viết "${deleteTarget.title_vi}"`);
      setDeleteTarget(null);
      await fetchPosts(page, q, category, status, featured, premium);
      router.refresh();
    } catch {
      toast.error("Chưa xác nhận được thao tác xóa. Vui lòng kiểm tra lại.");
    } finally {
      setDeleting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void fetchPosts(1, q, category, status, featured, premium);
          }}
          className={styles.toolbar}
        >
          <ListSearch label={en ? "Find a post" : "Tìm bài viết hoặc tác giả"} value={q} onChange={setQ} />
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              void fetchPosts(1, q, e.target.value, status, featured, premium);
            }}
            aria-label="Lọc theo danh mục"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">{en ? "Category" : "Danh mục"}</option>
            {BLOG_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => {
              const next = e.target.value as typeof status;
              setStatus(next);
              void fetchPosts(1, q, category, next, featured, premium);
            }}
            aria-label="Lọc theo trạng thái"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">{en ? "Status" : "Trạng thái"}</option>
            <option value="published">{en ? "Published" : "Đã đăng"}</option>
            <option value="draft">{en ? "Draft" : "Nháp"}</option>
            <option value="scheduled">{en ? "Scheduled" : "Lên lịch"}</option>
          </select>
          <select
            value={featured}
            onChange={(e) => {
              const next = e.target.value as typeof featured;
              setFeatured(next);
              void fetchPosts(1, q, category, status, next, premium);
            }}
            aria-label="Lọc bài nổi bật"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">{en ? "Featured" : "Nổi bật"}</option>
            <option value="true">{en ? "Featured only" : "Bài nổi bật"}</option>
            <option value="false">{en ? "Standard" : "Bài thường"}</option>
          </select>
          <select
            value={premium}
            onChange={(e) => {
              const next = e.target.value as typeof premium;
              setPremium(next);
              void fetchPosts(1, q, category, status, featured, next);
            }}
            aria-label="Lọc Free/Premium"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">{en ? "Access" : "Gói đọc"}</option>
            <option value="false">{en ? "Free" : "Miễn phí"}</option>
            <option value="true">Premium</option>
          </select>
          <Button type="submit" size="sm" variant="outline" disabled={loading}>
            <RefreshCw size={16} className={loading ? "motion-safe:animate-spin" : ""} />
            {en ? "Filter" : "Lọc"}
          </Button>
        </form>

        {loadError && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">
            {en ? "Could not update the list. Retry using Filter." : "Chưa tải được danh sách mới. Chọn Lọc để thử lại."}
          </p>
        )}

      {items.length === 0 ? (
        !loadError && (loading ? <p role="status">{en ? "Loading…" : "Đang tải…"}</p> : (
          <EmptyList filtered={filtered} onReset={() => {
            setQ("");
            setCategory("");
            setStatus("");
            setFeatured("");
            setPremium("");
            void fetchPosts(1, "", "", "", "", "");
          }}>
            {en ? "No posts yet. Create your first post above." : "Chưa có bài viết. Chọn Viết bài mới để bắt đầu."}
          </EmptyList>
        ))
      ) : (
        <div className={styles.rows} aria-busy={loading}>
          {items.map((post) => {
            const st = resolveBlogStatus(post);
            const seo = evaluateSeoChecklist({
              title: post.title_vi,
              slug: post.slug,
              excerpt: post.excerpt_vi,
              contentHtml: post.content_vi,
              coverImageUrl: post.cover_image_url,
              seoMeta: post.seo_meta ?? {},
            });
            const previewHref = `/blog/${post.slug}${st === "published" ? "" : "?preview=1"}`;
            return (
              <article key={post.id} className={styles.material}>
                <div className={styles.subject}>
                  <span>
                    {post.cover_image_url ? (
                      <img src={post.cover_image_url} alt={post.seo_meta?.coverImageAlt || ""} />
                    ) : <FileText size={20} />}
                  </span>
                  <div>
                    <h2>
                      <Link className="inline-flex min-h-11 min-w-11 items-center hover:underline" href={`/admin/blog/${post.id}`}>
                        {(en && post.title_en) || post.title_vi}
                      </Link>
                    </h2>
                    <p>
                      {post.category} · {post.is_premium ? "Premium" : en ? "Free" : "Miễn phí"}
                      {post.is_featured && (en ? " · Featured" : " · Nổi bật")} · SEO {seo.score}/{seo.maxScore}
                    </p>
                    <details>
                      <summary>{en ? "URL & tags" : "Đường dẫn và thẻ"}</summary>
                      <p>/blog/{post.slug}</p>
                      <p>{post.tags?.map((tag) => `#${tag}`).join(" ")}</p>
                    </details>
                  </div>
                </div>
                <span>
                  <Badge variant={st === "published" ? "default" : st === "scheduled" ? "amber" : "secondary"}>
                    {st === "published" ? en ? "Published" : "Đã đăng"
                      : st === "scheduled" ? en ? "Scheduled" : "Lên lịch"
                      : en ? "Draft" : "Nháp"}
                  </Badge>
                  {st === "scheduled" && post.scheduled_at && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(post.scheduled_at).toLocaleString(en ? "en-GB" : "vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                    </p>
                  )}
                </span>
                <div className={styles.actions}>
                  <Link href={`/admin/blog/${post.id}`} title={en ? "Edit" : "Chỉnh sửa"} aria-label={`${en ? "Edit" : "Sửa"} ${post.title_vi}`}>
                    <Pencil size={17} />
                  </Link>
                  <Button variant="ghost" size="icon" type="button" disabled={busyId === post.id}
                    onClick={() => void handleDuplicate(post)} title={en ? "Duplicate as draft" : "Nhân bản thành bản nháp"}>
                    <Copy size={17} />
                  </Button>
                  <a href={previewHref} target="_blank" rel="noopener noreferrer" title={en ? "Preview" : "Xem trước"}>
                    <ExternalLink size={17} />
                  </a>
                  <Button variant="ghost" size="icon" type="button" className="text-red-700 dark:text-red-300"
                    onClick={() => setDeleteTarget(post)} title={en ? "Delete post" : "Xóa bài viết"}>
                    <Trash2 size={17} />
                  </Button>
                </div>
              </article>
            );
          })}
          <ListPager page={page} pages={totalPages} total={total} loading={loading}
            onChange={(next) => void fetchPosts(next, q, category, status, featured, premium)} />
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xác nhận xóa bài viết Blog"
        description={`Xóa vĩnh viễn bài viết "${deleteTarget?.title_vi ?? ""}" (/blog/${deleteTarget?.slug ?? ""})? Thao tác này không thể hoàn tác.`}
        confirmLabel="Xóa bài viết"
        destructive
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
