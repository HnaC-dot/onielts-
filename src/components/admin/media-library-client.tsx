"use client";

/* eslint-disable @next/next/no-img-element */
import React, { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { EmptyList, ListPager, ListSearch } from "./management-controls";
import styles from "./management.module.css";
import {
  Check,
  Copy,
  ExternalLink,
  FileAudio,
  FileCode2,
  FileText,
  Image as ImageIcon,
  Link2,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import type { MediaAsset } from "@/lib/types";
import { uploadCmsFile } from "@/lib/media-upload-client";
import { compressImageIfNeeded } from "@/lib/image-compress";
import { useAdminToast } from "./toast-provider";
import { ConfirmDialog } from "./confirm-dialog";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface MediaLibraryClientProps {
  initialItems: MediaAsset[];
  initialTotal: number;
  initialTableReady: boolean;
}

const FOLDERS = [
  { value: "general", label: "Chung (general)" },
  { value: "blog", label: "Blog & Mẹo thi" },
  { value: "tests", label: "Đề thi / Sơ đồ" },
  { value: "listening", label: "Audio Listening" },
  { value: "courses", label: "Khóa học" },
  { value: "ipa", label: "Phát âm IPA" },
  { value: "seo", label: "SEO / Ảnh OG" },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function MediaLibraryClient({
  initialItems,
  initialTotal,
  initialTableReady,
}: MediaLibraryClientProps) {
  const toast = useAdminToast();
  const en = useLocale() === "en";
  const currentRequest = useRef(0);
  const [loadError, setLoadError] = useState(false);
  const [filtered, setFiltered] = useState(false);
  const [items, setItems] = useState<MediaAsset[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [tableReady, setTableReady] = useState(initialTableReady);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"all" | "image" | "svg" | "audio" | "pdf">("all");
  const [folderFilter, setFolderFilter] = useState("");
  const [uploadFolder, setUploadFolder] = useState("blog");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [altDrafts, setAltDrafts] = useState<Record<string, string>>({});
  const [savingAltId, setSavingAltId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaAsset | null>(null);
  const [deleting, setDeleting] = useState(false);

  const pageSize = 24;

  const fetchMedia = useCallback(
    async (nextPage: number, search: string, nextKind: string, nextFolder: string) => {
      const request = ++currentRequest.current;
      setLoading(true);
      setLoadError(false);
      try {
        const params = new URLSearchParams({
          page: String(nextPage),
          pageSize: String(pageSize),
          kind: nextKind,
          includeUsage: "1",
        });
        if (search.trim()) params.set("q", search.trim());
        if (nextFolder) params.set("folder", nextFolder);
        const res = await fetch(`/api/admin/media?${params.toString()}`);
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (request === currentRequest.current) {
          setFiltered(Boolean(search.trim() || nextKind !== "all" || nextFolder));
          setItems(data.items ?? []);
          setTotal(data.total ?? 0);
          setTableReady(Boolean(data.tableReady));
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

  const uploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploading(true);
    let okCount = 0;
    try {
      for (const rawFile of files) {
        try {
          const processed = await compressImageIfNeeded(rawFile);
          await uploadCmsFile(processed, uploadFolder);
          okCount += 1;
          if (processed.wasCompressed) {
            toast.info(
              `Đã tự nén ${rawFile.name}: ${formatBytes(processed.originalSize)} → ${formatBytes(processed.compressedSize)}`
            );
          }
        } catch (err) {
          toast.error(rawFile.name + ": " + (err instanceof Error ? err.message : "Tải lên thất bại."));
        }
      }
      if (okCount > 0) {
        toast.success(`Đã tải lên thành công ${okCount}/${files.length} tệp.`);
        await fetchMedia(1, q, kind, folderFilter);
      }
    } finally {
      setUploading(false);
    }
  };

  const handleSaveAlt = async (asset: MediaAsset) => {
    const nextAlt = altDrafts[asset.id] ?? asset.alt_text;
    setSavingAltId(asset.id);
    try {
      const res = await fetch(`/api/admin/media/${asset.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alt_text: nextAlt }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Không thể lưu Alt Text.");
        return;
      }
      setItems((prev) =>
        prev.map((m) => (m.id === asset.id ? { ...m, alt_text: nextAlt } : m))
      );
      toast.success(`Đã cập nhật Alt Text cho ${asset.filename}`);
    } catch {
      toast.error("Không lưu được mô tả. Kiểm tra kết nối rồi thử lại.");
    } finally {
      setSavingAltId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const hasUsages = (deleteTarget.usages?.length ?? 0) > 0;
      const url = `/api/admin/media/${deleteTarget.id}${hasUsages ? "?force=1" : ""}`;
      const res = await fetch(url, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Không thể xóa tệp.");
        return;
      }
      toast.success(`Đã xóa tệp ${deleteTarget.filename}`);
      setDeleteTarget(null);
      await fetchMedia(page, q, kind, folderFilter);
    } catch {
      toast.error("Chưa xác nhận được thao tác xóa. Vui lòng kiểm tra lại.");
    } finally {
      setDeleting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-5">
      {!tableReady && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          Bảng <code>public.media_assets</code> hoặc bucket <code>cms-media</code> chưa sẵn sàng trên Supabase. Hãy đảm bảo đã chạy migration <code>0005_admin_cms_schema.sql</code>.
        </div>
      )}

      {/* Upload Dropzone */}
      <Card
        className={`p-4 border-dashed transition ${
          dragOver
            ? "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20"
            : "border-slate-200 dark:border-slate-800"
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files?.length) {
            void uploadFiles(e.dataTransfer.files);
          }
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 basis-80 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <Upload className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {en ? "Drop files here or choose from your device" : "Kéo thả tệp hoặc chọn từ thiết bị"}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {en ? "Images ≤ 5 MB · SVG ≤ 2 MB · Audio ≤ 25 MB · PDF ≤ 10 MB" : "Ảnh ≤ 5 MB (tự nén) · SVG ≤ 2 MB · Âm thanh ≤ 25 MB · PDF ≤ 10 MB"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={uploadFolder}
              onChange={(e) => setUploadFolder(e.target.value)}
              aria-label="Thư mục lưu file"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
            >
              {FOLDERS.map((f) => (
                <option key={f.value} value={f.value}>
                  Thư mục: {f.label}
                </option>
              ))}
            </select>
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover focus-within:ring-2 focus-within:ring-offset-2">
              <Upload className="h-4 w-4" />
              {uploading ? (en ? "Uploading…" : "Đang tải lên…") : (en ? "Upload files" : "Chọn tệp tải lên")}
              <input
                type="file"
                multiple
                disabled={uploading}
                className="sr-only"
                accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,audio/mpeg,audio/mp3,audio/wav,audio/ogg,application/pdf"
                onChange={(e) => {
                  if (e.target.files?.length) void uploadFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </div>
      </Card>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void fetchMedia(1, q, kind, folderFilter);
          }}
          className={styles.toolbar}
        >
          <ListSearch label={en ? "Find a file" : "Tìm tên hoặc mô tả tệp"} value={q} onChange={setQ} />
          <select
            value={kind}
            onChange={(e) => {
              const next = e.target.value as typeof kind;
              setKind(next);
              void fetchMedia(1, q, next, folderFilter);
            }}
            aria-label="Lọc định dạng"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="all">Định dạng</option>
            <option value="image">Ảnh (PNG/JPG/WEBP/GIF)</option>
            <option value="svg">Sơ đồ SVG</option>
            <option value="audio">Âm thanh MP3/WAV/OGG</option>
            <option value="pdf">Tài liệu PDF</option>
          </select>
          <select
            value={folderFilter}
            onChange={(e) => {
              setFolderFilter(e.target.value);
              void fetchMedia(1, q, kind, e.target.value);
            }}
            aria-label="Lọc thư mục"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">Thư mục</option>
            {FOLDERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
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

      {loading && <p role="status">{en ? "Loading…" : "Đang tải…"}</p>}
      {items.length === 0 ? (
        !loading && !loadError && (
          <EmptyList filtered={filtered} onReset={() => {
            setQ("");
            setKind("all");
            setFolderFilter("");
            void fetchMedia(1, "", "all", "");
          }}>
            <ImageIcon size={28} />
            {en ? "Upload a file to start your library." : "Thư viện đang trống. Chọn tệp tải lên để thêm tài liệu đầu tiên."}
          </EmptyList>
        )
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((asset) => {
            const isImage = asset.mime_type.startsWith("image/");
            const isSvg = asset.mime_type === "image/svg+xml";
            const isAudio = asset.mime_type.startsWith("audio/");
            const usages = asset.usages ?? [];
            const currentAlt = altDrafts[asset.id] ?? asset.alt_text;

            return (
              <Card key={asset.id} className="flex flex-col overflow-hidden">
                {/* Preview */}
                <div className="relative flex h-40 items-center justify-center bg-slate-100 dark:bg-slate-900">
                  {isImage ? (
                    <img
                      src={asset.public_url}
                      alt={asset.alt_text || asset.filename}
                      className={`h-full w-full ${isSvg ? "object-contain p-3" : "object-cover"}`}
                    />
                  ) : isAudio ? (
                    <div className="flex w-full flex-col items-center gap-2 px-4">
                      <FileAudio className="h-8 w-8 text-sky-600" />
                      <audio controls preload="none" src={asset.public_url} className="w-full h-8" />
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-amber-600">
                      <FileText className="h-10 w-10" />
                      <span className="text-[11px] font-bold">PDF Document</span>
                    </div>
                  )}
                  <span className="absolute left-2 top-2">
                    <Badge variant="secondary">{asset.folder}</Badge>
                  </span>
                  {isSvg && (
                    <span className="absolute right-2 top-2 inline-flex items-center gap-0.5 rounded-md bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      <FileCode2 className="h-3 w-3" /> SVG
                    </span>
                  )}
                </div>

                {/* Details */}
                <div className="flex flex-1 flex-col justify-between p-3.5 space-y-3 text-xs">
                  <div className="space-y-1.5">
                    <p
                      title={asset.filename}
                      className="truncate font-bold text-slate-900 dark:text-white"
                    >
                      {asset.filename}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {formatBytes(asset.size_bytes)}
                      {asset.width && asset.height
                        ? ` · ${asset.width}×${asset.height}px`
                        : ""}{" "}
                      · {new Date(asset.created_at).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                    </p>

                    {/* Alt Text Inline Editor */}
                    <div className="flex items-center gap-1 pt-1">
                      <input
                        type="text"
                        value={currentAlt}
                        onChange={(e) =>
                          setAltDrafts((prev) => ({
                            ...prev,
                            [asset.id]: e.target.value,
                          }))
                        }
                        aria-label={`Mô tả ${asset.filename}`}
                        placeholder="Nhập Alt Text (SEO)..."
                        className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveAlt(asset)}
                        disabled={savingAltId === asset.id}
                        title="Lưu Alt Text"
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        <Save className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Usage references */}
                    <div className="pt-1">
                      {usages.length === 0 ? (
                        <p className="text-[11px] text-slate-400">
                          Chưa gắn vào bài viết / đề thi nào
                        </p>
                      ) : (
                        <div className="space-y-1">
                          <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            <Link2 className="h-3 w-3" /> Đang dùng ở {usages.length} nơi:
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {usages.slice(0, 3).map((u) => (
                              <Link
                                key={`${u.entityType}-${u.entityId}`}
                                href={u.href}
                                className="max-w-full truncate rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 hover:underline dark:bg-emerald-950/60 dark:text-emerald-300"
                              >
                                {u.label}
                              </Link>
                            ))}
                            {usages.length > 3 && (
                              <span className="text-[10px] text-slate-400">
                                +{usages.length - 3} khác
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-between gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          void navigator.clipboard.writeText(asset.public_url);
                          setCopiedId(asset.id);
                          toast.info("Đã copy URL tệp Media");
                          setTimeout(() => setCopiedId(null), 1500);
                        }}
                      >
                        {copiedId === asset.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        URL
                      </Button>
                      <a
                        href={asset.public_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Mở trong tab mới"
                        className="inline-flex size-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Xóa ${asset.filename}`}
                      onClick={() => setDeleteTarget(asset)}
                      className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {total > 0 && (
        <ListPager page={page} pages={totalPages} total={total} loading={loading}
          onChange={(next) => void fetchMedia(next, q, kind, folderFilter)} />
      )}

      {/* Delete Confirm Dialog with Usage Warning */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xác nhận xóa tệp Media"
        description={
          deleteTarget && (deleteTarget.usages?.length ?? 0) > 0
            ? `CẢNH BÁO: Tệp "${deleteTarget.filename}" đang được gắn ở ${deleteTarget.usages!.length} nơi (${deleteTarget.usages!.map((u) => u.label).slice(0, 3).join(", ")}). Nếu xóa, ảnh/audio ở các trang đó sẽ bị lỗi hiển thị!`
            : `Xóa vĩnh viễn "${deleteTarget?.filename ?? ""}" khỏi Supabase Storage và Thư viện Media?`
        }
        confirmLabel={
          deleteTarget && (deleteTarget.usages?.length ?? 0) > 0
            ? "Vẫn xóa bắt buộc"
            : "Xóa vĩnh viễn"
        }
        destructive
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />

    </div>
  );
}
