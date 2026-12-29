"use client";

/* eslint-disable @next/next/no-img-element */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  FileAudio,
  FileText,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Upload,
  X,
} from "lucide-react";
import type { MediaAsset } from "@/lib/types";
import { uploadCmsFile } from "@/lib/media-upload-client";
import { compressImageIfNeeded } from "@/lib/image-compress";
import { useAdminToast } from "./toast-provider";
import { ListPager } from "./management-controls";
import { AdminDialog } from "./admin-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface MediaPickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (asset: MediaAsset) => void;
  acceptKind?: "all" | "image" | "svg" | "audio" | "pdf";
  defaultFolder?: string;
  title?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function MediaPickerModal({ open, ...props }: MediaPickerModalProps) {
  return open ? <MediaPicker {...props} /> : null;
}

function MediaPicker({
  onClose,
  onSelect,
  acceptKind = "all",
  defaultFolder = "blog",
  title = "Chọn từ Thư viện Media",
}: Omit<MediaPickerModalProps, "open">) {
  const toast = useAdminToast();
  const requestId = useRef(0);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [uploaded, setUploaded] = useState("");
  const [uploading, setUploading] = useState(false);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"all" | "image" | "svg" | "audio" | "pdf">(
    acceptKind
  );
  const [selected, setSelected] = useState<MediaAsset | null>(null);

  const loadAssets = useCallback(
    async (searchText: string, filterKind: string, nextPage = 1) => {
      const current = ++requestId.current;
      setSelected(null);
      setUploaded("");
      setSearch(searchText);
      setLoading(true);
      setLoadFailed(false);
      try {
        const params = new URLSearchParams({
          page: String(nextPage),
          pageSize: "24",
          kind: filterKind,
          includeUsage: "0",
        });
        if (searchText.trim()) params.set("q", searchText.trim());
        const res = await fetch(`/api/admin/media?${params.toString()}`);
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (current !== requestId.current) return;
        setItems(data.items ?? []);
        setPage(data.page ?? nextPage);
        setTotal(data.total ?? 0);
      } catch {
        if (current !== requestId.current) return;
        setItems([]);
        setLoadFailed(true);
      } finally {
        if (current === requestId.current) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void loadAssets("", acceptKind);
    });
    return () => {
      cancelled = true;
    };
  }, [acceptKind, loadAssets]);

  const handleQuickUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploaded("");
    setUploading(true);
    try {
      const processed = await compressImageIfNeeded(file);
      const asset = await uploadCmsFile(processed, defaultFolder);
      setItems((prev) => [asset, ...prev]);
      setSelected(asset);
      setUploaded(
        processed.wasCompressed
          ? `Đã nén & tải lên ${asset.filename} (${formatBytes(processed.originalSize)} → ${formatBytes(processed.compressedSize)})`
          : `Đã tải lên ${asset.filename}`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tải lên thất bại.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <AdminDialog label={title} onClose={onClose}>
      <div className="max-h-full w-full max-w-4xl overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="[@media(min-height:520px)]:sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="grid size-11 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-background px-3 py-3">
          <div
            role="search"
            className="flex min-w-0 flex-1 basis-96 flex-wrap items-center gap-2"
          >
            <div className="relative min-w-0 flex-1 basis-44">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                aria-label="Tìm theo tên hoặc mô tả tệp"
                value={q}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    if (!loading && !uploading) void loadAssets(q, kind);
                  }
                }}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Tên hoặc mô tả tệp"
                className="min-h-11 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-base"
              />
            </div>
            <select
              value={kind}
              onChange={(e) => {
                const next = e.target.value as typeof kind;
                setKind(next);
                void loadAssets(q, next);
              }}
              aria-label="Lọc loại file"
              className="min-h-11 min-w-0 flex-1 basis-36 rounded-xl border border-border bg-surface px-2 text-base"
            >
              <option value="all">Tất cả</option>
              <option value="image">Hình ảnh</option>
              <option value="svg">Sơ đồ SVG</option>
              <option value="audio">Âm thanh</option>
              <option value="pdf">Tài liệu PDF</option>
            </select>
            <Button type="button" onClick={() => void loadAssets(q, kind)} aria-label="Tìm tệp" className="min-h-11 min-w-11" size="sm" variant="outline" disabled={loading || uploading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>

          <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 focus-within:ring-2 focus-within:ring-offset-2 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">
            <Upload className="h-3.5 w-3.5" />
            {uploading ? "Đang tải lên..." : "Tải file mới"}
            <input
              type="file"
              className="sr-only"
              disabled={uploading || loading}
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,audio/mpeg,audio/mp3,audio/wav,audio/ogg,application/pdf"
              onChange={handleQuickUpload}
            />
          </label>
        </div>

        <p className="px-5 py-2 text-xs text-slate-500">Ảnh ≤ 5 MB · SVG ≤ 2 MB · PDF ≤ 10 MB · Âm thanh ≤ 25 MB</p>
        {/* Grid */}
        <div className="p-4">
          {uploaded && <p role="status" className="mb-3 text-sm text-muted-foreground wrap-anywhere">{uploaded}</p>}
          {items.length === 0 ? (
            <div role="status" className="py-3 text-center text-sm text-muted-foreground">
              <ImageIcon className="mx-auto mb-2 h-7 w-7 opacity-40" />
              {loading
                ? "Đang tải thư viện Media..."
                : loadFailed
                  ? "Không tải được thư viện. Bấm Tìm tệp để thử lại."
                  : search.trim() || kind !== "all"
                    ? "Không có tệp phù hợp. Đổi bộ lọc hoặc tải tệp mới."
                    : "Thư viện trống. Chọn Tải file mới để thêm tệp."}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {items.map((item) => {
                const isSelected = selected?.id === item.id;
                const isVisual = item.mime_type.startsWith("image/");
                const isAudio = item.mime_type.startsWith("audio/");
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isSelected}
                    disabled={loading || uploading}
                    onClick={() => {
                      setSelected(item);
                      setUploaded("");
                    }}
                    className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition cursor-pointer ${
                      isSelected
                        ? "border-emerald-500 ring-2 ring-emerald-500/30"
                        : "border-slate-200 hover:border-emerald-300 dark:border-slate-800"
                    }`}
                  >
                    <div className="relative flex h-24 w-full items-center justify-center bg-slate-100 dark:bg-slate-950">
                      {isVisual ? (
                        <img
                          src={item.public_url}
                          alt={item.alt_text || item.filename}
                          className="h-full w-full object-cover"
                        />
                      ) : isAudio ? (
                        <FileAudio className="h-9 w-9 text-sky-600" />
                      ) : (
                        <FileText className="h-9 w-9 text-amber-600" />
                      )}
                      {isSelected && (
                        <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white shadow">
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>
                    <div className="w-full p-2.5 space-y-0.5">
                      <p className="truncate text-[11px] font-semibold text-slate-900 dark:text-white">
                        {item.filename}
                      </p>
                      <div className="flex flex-wrap items-center justify-between text-xs text-slate-500">
                        <span>{formatBytes(item.size_bytes)}</span>
                        <Badge variant="secondary">{item.folder}</Badge>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {total > 24 && (
          <ListPager page={page} pages={Math.ceil(total / 24)} total={total} loading={loading || uploading}
            onChange={(next) => void loadAssets(search, kind, next)} />
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3 [@media(min-height:520px)]:sticky bottom-0 dark:border-slate-800 dark:bg-slate-900">
          <div className="min-w-0 flex-1 basis-48 text-xs text-slate-500">
            {selected ? (
              <span title={selected.filename} className="block line-clamp-2 wrap-anywhere">
                Đã chọn: <strong className="text-slate-900 dark:text-white">{selected.filename}</strong>{" "}
                ({formatBytes(selected.size_bytes)}
                {selected.width && selected.height ? ` · ${selected.width}×${selected.height}` : ""})
              </span>
            ) : (
              "Chọn 1 tệp để chèn vào biểu mẫu"
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Hủy
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!selected || uploading || loading}
              onClick={() => {
                if (selected) {
                  onSelect(selected);
                  onClose();
                }
              }}
            >
              Chèn tệp này
            </Button>
          </div>
        </div>
      </div>
    </AdminDialog>
  );
}
