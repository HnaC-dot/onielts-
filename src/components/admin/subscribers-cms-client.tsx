"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Download, RefreshCw, Trash2 } from "lucide-react";
import type { NewsletterSubscriber } from "@/lib/content-production-shared";
import { useAdminToast } from "./toast-provider";
import { ConfirmDialog } from "./confirm-dialog";
import { Card } from "@/components/ui/card";
import { EmptyList, ListSearch } from "./management-controls";
import styles from "./management.module.css";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface SubscribersCmsClientProps {
  initialItems: NewsletterSubscriber[];
  initialTableReady: boolean;
  isAdmin?: boolean;
}

export function SubscribersCmsClient({
  initialItems,
  initialTableReady,
  isAdmin = false,
}: SubscribersCmsClientProps) {
  const toast = useAdminToast();
  const [items, setItems] = useState<NewsletterSubscriber[]>(initialItems);
  const [tableReady, setTableReady] = useState(initialTableReady);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<NewsletterSubscriber | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return items;
    return items.filter(
      (s) =>
        s.email.toLowerCase().includes(query) ||
        (s.source_slug ?? "").toLowerCase().includes(query)
    );
  }, [items, q]);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/subscribers");
      if (res.ok) {
        const data = await res.json();
        setItems(data.items ?? []);
        if (typeof data.tableReady === "boolean") setTableReady(data.tableReady);
      } else toast.error("Không tải được danh sách mới.");
    } catch {
      toast.error("Không tải được danh sách mới.");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/admin/subscribers?id=${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Không thể xóa email.");
        return;
      }
      setItems((prev) => prev.filter((x) => x.id !== deleteTarget.id));
      toast.success(`Đã xóa ${deleteTarget.email} khỏi danh sách.`);
      setDeleteTarget(null);
    } catch {
      toast.error("Không thể xóa email.");
    } finally {
      setDeleting(false);
    }
  };

  const exportUrl = q.trim()
    ? `/api/admin/subscribers?format=csv&q=${encodeURIComponent(q.trim())}`
    : "/api/admin/subscribers?format=csv";

  return (
    <div className="space-y-4">
      {!tableReady && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          Danh sách đang lưu tạm an toàn trong <code>site_settings</code> vì bảng{" "}
          <code>public.newsletter_subscribers</code> chưa được tạo. Hãy chạy file{" "}
          <code>supabase/migrations/0007_content_production.sql</code> trong Supabase SQL Editor.
        </div>
      )}

      <div className={styles.toolbar}>
        <ListSearch label="Tìm email hoặc slug bài viết" value={q} onChange={setQ} />
        <span className={styles.count} role="status">{filtered.length} email</span>
        <Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => void handleRefresh()}>
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          Tải lại
        </Button>
        {isAdmin ? (
          <a href={filtered.length ? exportUrl : undefined} aria-disabled={!filtered.length} download
            className={buttonVariants({ className: "min-h-11 aria-disabled:cursor-default aria-disabled:opacity-50" })}>
            <Download size={16} />Xuất CSV
          </a>
        ) : <p>Email được ẩn một phần. Chỉ Admin có thể xuất CSV và xóa.</p>}
      </div>

      {!filtered.length ? (
        <EmptyList filtered={Boolean(q.trim())} onReset={() => setQ("")}>Chưa có email đăng ký.</EmptyList>
      ) : (
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Email đăng ký</th>
                <th className="px-4 py-3 font-semibold">Bài viết nguồn</th>
                <th className="px-4 py-3 font-semibold">Ngôn ngữ</th>
                <th className="px-4 py-3 font-semibold">Ngày đăng ký</th>
                {isAdmin && (
                  <th className="px-4 py-3 font-semibold text-right">Thao tác</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((sub) => (
                  <tr
                    key={sub.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-900/50"
                  >
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                      {sub.email}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      {sub.source_slug ? (
                        <Link
                          href={`/blog/${sub.source_slug}`}
                          target="_blank"
                          className="font-mono text-[11px] text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          /blog/{sub.source_slug}
                        </Link>
                      ) : (
                        <span className="text-slate-400">Trang Blog</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">{sub.locale.toUpperCase()}</Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {new Date(sub.subscribed_at).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeleteTarget(sub)}
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          aria-label={`Xóa ${sub.email}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Card>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xóa email đăng ký"
        description={`Xóa email "${deleteTarget?.email ?? ""}" khỏi danh sách nhận bài mới?`}
        confirmLabel="Xóa"
        destructive
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
