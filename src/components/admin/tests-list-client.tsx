"use client";

import React, { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Copy,
  Crown,
  ExternalLink,
  EyeOff,
  Headphones,
  Mic,
  Pencil,
  PenTool,
  Plus,
  SlidersHorizontal,
  FileUp,
  Search,
  Trash2,
} from "lucide-react";
import type { AdminTestCard } from "@/lib/cms-tests";
import { validateTestForPublish } from "@/lib/test-cms-shared";
import { useAdminToast } from "./toast-provider";
import { ConfirmDialog } from "./confirm-dialog";
import { ListPager, EmptyList } from "./management-controls";
import { AdminTitle } from "./admin-title";
import styles from "./tests-workspace.module.css";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";

interface TestsListClientProps {
  initialItems: AdminTestCard[];
  initialSkill?: string;
  initialTotal: number;
  initialSampleIds?: string[];
  initialSampleTotal?: number;
}

const SKILL_ICON = {
  reading: BookOpen,
  listening: Headphones,
  writing: PenTool,
  speaking: Mic,
} as const;

export function TestsListClient({
  initialItems,
  initialSkill = "",
  initialTotal,
  initialSampleIds = [],
  initialSampleTotal = 0,
}: TestsListClientProps) {
  const router = useRouter();
  const en = useLocale() === "en";
  const [moreFilters, setMoreFilters] = useState(false);
  const [failed, setFailed] = useState(false);
  const toast = useAdminToast();
  const [items, setItems] = useState<AdminTestCard[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [sampleIds, setSampleIds] = useState<Set<string>>(() => new Set(initialSampleIds));
  const [sampleTotal, setSampleTotal] = useState(initialSampleTotal);
  const [q, setQ] = useState("");
  const [skill, setSkill] = useState(initialSkill);
  const [mod, setMod] = useState("");
  const [published, setPublished] = useState("");
  const [premium, setPremium] = useState("");
  const [source, setSource] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminTestCard | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [bulkAction, setBulkAction] = useState<"unpublish" | "delete" | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [under40Warning, setUnder40Warning] = useState<{
    test: AdminTestCard;
    count: number;
  } | null>(null);

  const pageSize = 15;

  const latestRequest = useRef(0);
  const fetchTests = useCallback(
    async (
      nextPage: number,
      search: string,
      nextSkill: string,
      nextMod: string,
      nextPub: string,
      nextPrem: string,
      nextSource: string
    ) => {
      const request = ++latestRequest.current;
      setLoading(true);
      setFailed(false);
      try {
        const params = new URLSearchParams({
          compact: "1",
          page: String(nextPage),
          pageSize: String(pageSize),
        });
        if (search.trim()) params.set("q", search.trim());
        if (nextSkill) params.set("skill", nextSkill);
        if (nextMod) params.set("module", nextMod);
        if (nextPub) params.set("published", nextPub);
        if (nextPrem) params.set("premium", nextPrem);
        if (nextSource) params.set("source", nextSource);
        const res = await fetch(`/api/admin/tests?${params.toString()}`);
        if (!res.ok) throw new Error("Test list unavailable");
        const data = await res.json();
        if (request === latestRequest.current) {
          setItems((data.items ?? []).map((item: AdminTestCard | import("@/lib/types").IeltsTest) =>
            "check" in item ? item : { ...item, check: validateTestForPublish(item) }));
          setTotal(data.total ?? 0);
          const url = new URL(window.location.href);
          if (nextSkill) url.searchParams.set("skill", nextSkill);
          else url.searchParams.delete("skill");
          if (window.location.href !== url.href) window.history.replaceState(null, "", url);
          setPage(data.page ?? nextPage);
          setSampleIds(new Set<string>(Array.isArray(data.sampleIds) ? data.sampleIds : []));
          setSampleTotal(Number(data.sampleTotal ?? 0));
        }
      } catch {
        if (request === latestRequest.current) setFailed(true);
      } finally {
        if (request === latestRequest.current) setLoading(false);
      }
    },
    []
  );

  const handleBulkSamples = async () => {
    if (!bulkAction) return;
    setBulkBusy(true);
    try {
      const res = await fetch("/api/admin/tests/samples", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: bulkAction }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Không thể xử lý đề mẫu.");
        return;
      }
      toast.success(
        bulkAction === "delete"
          ? `Đã xóa ${data.affected ?? 0} đề mẫu — sẽ không tự xuất hiện lại.`
          : `Đã ẩn ${data.affected ?? 0} đề mẫu khỏi trang học viên.`
      );
      setBulkAction(null);
      await fetchTests(1, q, skill, mod, published, premium, source);
      router.refresh();
    } catch {
      toast.error("Không thể xử lý đề mẫu. Vui lòng thử lại.");
    } finally {
      setBulkBusy(false);
    }
  };

  const handleTogglePublish = async (test: AdminTestCard) => {
    const nextPub = !test.is_published;
    const isObj = test.skill === "reading" || test.skill === "listening";
    const check = test.check;

    if (nextPub && isObj && check.questionCount < 40) {
      setUnder40Warning({ test, count: check.questionCount });
      toast.error(
        `Cảnh báo: Đề ${test.skill === "reading" ? "Reading" : "Listening"} mới có ${check.questionCount}/40 câu — chưa đủ 40 câu để xuất bản!`
      );
      return;
    }

    setBusyId(test.id);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_test_publish",
          id: test.id,
          is_published: nextPub,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Không thể đổi trạng thái xuất bản đề thi.");
        return;
      }
      toast.success(
        nextPub
          ? `Đã công khai đề "${test.title_vi}"!`
          : `Đã ẩn (chuyển về Nháp) đề "${test.title_vi}".`
      );
      await fetchTests(page, q, skill, mod, published, premium, source);
      router.refresh();
    } catch {
      toast.error("Không thể cập nhật kho đề. Vui lòng thử lại.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (test: AdminTestCard) => {
    setBusyId(test.id);
    try {
      const res = await fetch(`/api/admin/tests/${test.id}`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Không thể nhân bản đề thi.");
        return;
      }
      toast.success(`Đã nhân bản thành đề nháp "${data.test.title_vi}"`);
      await fetchTests(1, q, skill, mod, published, premium, source);
      router.refresh();
    } catch {
      toast.error("Không thể cập nhật kho đề. Vui lòng thử lại.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/tests/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Không thể xóa đề thi.");
        return;
      }
      toast.success(`Đã xóa đề thi "${deleteTarget.title_vi}"`);
      const nextPage = items.length <= 1 && page > 1 ? page - 1 : page;
      setDeleteTarget(null);
      await fetchTests(nextPage, q, skill, mod, published, premium, source);
      router.refresh();
    } catch {
      toast.error("Không thể xóa đề. Vui lòng thử lại.");
    } finally {
      setDeleting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const extraCount = [mod, premium, source].filter(Boolean).length;
  const filtering = Boolean(q.trim() || skill || published || extraCount);
  const reset = () => {
    setQ("");
    setSkill("");
    setMod("");
    setPublished("");
    setPremium("");
    setSource("");
    void fetchTests(1, "", "", "", "", "", "");
  };

  return (
    <div className="space-y-5">
      <div className={styles.heading}>
        <AdminTitle>Đề thi IELTS</AdminTitle>
        <div className={styles.actions}>
          <Link href="/admin/tests/listening" className={buttonVariants({ variant: "ghost" })}>
            <Headphones size={18} /> Listening
          </Link>
          <Link href="/admin/tests/import" className={buttonVariants({ variant: "outline" })}>
            <FileUp size={18} /> {en ? "Import CSV/JSON" : "Nhập CSV/JSON"}
          </Link>
          <Link href="/admin/tests/new" className={buttonVariants()}>
            <Plus size={18} /> {en ? "Create test" : "Tạo đề"}
          </Link>
        </div>
      </div>

      <div className={styles.panel}>
        <form className={styles.filters} onSubmit={event => {
          event.preventDefault();
          void fetchTests(1, q, skill, mod, published, premium, source);
        }}>
          <div className={styles.search}>
            <input type="search" value={q} onChange={event => setQ(event.target.value)}
              aria-label={en ? "Search tests" : "Tìm đề thi"}
              placeholder={en ? "Title, slug or description" : "Tên đề, slug hoặc mô tả"} />
            <button type="submit" aria-label={en ? "Search" : "Tìm kiếm"} disabled={loading}>
              <Search size={18} />
            </button>
          </div>
          <select value={skill} aria-label={en ? "Skill" : "Lọc kỹ năng"} onChange={event => {
            setSkill(event.target.value);
            void fetchTests(1, q, event.target.value, mod, published, premium, source);
          }}>
            <option value="">{en ? "All skills" : "Mọi kỹ năng"}</option>
            <option value="reading">Reading</option>
            <option value="listening">Listening</option>
            <option value="writing">Writing</option>
            <option value="speaking">Speaking</option>
          </select>
          <select value={published} aria-label={en ? "Status" : "Lọc trạng thái"} onChange={event => {
            setPublished(event.target.value);
            void fetchTests(1, q, skill, mod, event.target.value, premium, source);
          }}>
            <option value="">{en ? "All statuses" : "Mọi trạng thái"}</option>
            <option value="true">{en ? "Published" : "Đã đăng"}</option>
            <option value="false">{en ? "Draft" : "Nháp"}</option>
          </select>
          <Button type="button" variant="outline" aria-expanded={moreFilters} aria-controls="test-filters"
            onClick={() => setMoreFilters(v => !v)}>
            <SlidersHorizontal size={16} /> {en ? "More filters" : "Bộ lọc khác"}{extraCount > 0 && ` (${extraCount})`}
          </Button>
          <div className={styles.extras} id="test-filters" hidden={!moreFilters}>
            <select value={mod} aria-label={en ? "Module" : "Lọc hình thức"} onChange={event => {
              setMod(event.target.value);
              void fetchTests(1, q, skill, event.target.value, published, premium, source);
            }}>
              <option value="">Academic &amp; General</option>
              <option value="academic">Academic</option>
              <option value="general">General Training</option>
            </select>
            <select value={premium} aria-label={en ? "Access" : "Lọc Free/Premium"} onChange={event => {
              setPremium(event.target.value);
              void fetchTests(1, q, skill, mod, published, event.target.value, source);
            }}>
              <option value="">Free &amp; Premium</option>
              <option value="false">{en ? "Free" : "Miễn phí"}</option>
              <option value="true">Premium</option>
            </select>
            <select value={source} aria-label={en ? "Source" : "Lọc nguồn đề"} onChange={event => {
              setSource(event.target.value);
              void fetchTests(1, q, skill, mod, published, premium, event.target.value);
            }}>
              <option value="">{en ? "All sources" : "Mọi nguồn đề"}</option>
              <option value="own">{en ? "My tests" : "Đề của tôi"}</option>
              <option value="sample">{en ? "Sample tests" : "Đề mẫu có sẵn"}</option>
            </select>
          </div>
        </form>
        <div className={styles.results}>
          <span role="status">
            {loading ? (en ? "Loading…" : "Đang tải…") : (
              <><strong>{total}</strong> {en ? "tests" : "đề thi"}</>
            )}
          </span>
          {filtering && (
            <button type="button" onClick={reset} className="underline">
              {en ? "Clear filters" : "Xóa bộ lọc"}
            </button>
          )}
          {sampleTotal > 0 && (
            <details>
              <summary>{en ? "Manage sample tests" : "Quản lý đề mẫu"} ({sampleTotal})</summary>
              <div className="flex flex-wrap gap-2 pb-3">
                <Button type="button" size="sm" variant="outline" disabled={bulkBusy} onClick={() => setBulkAction("unpublish")}>
                  <EyeOff size={16} /> {en ? "Hide all sample tests" : "Ẩn tất cả đề mẫu"}
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={bulkBusy} onClick={() => setBulkAction("delete")}
                  className="text-red-700 dark:text-red-300">
                  <Trash2 size={16} /> {en ? "Delete all sample tests" : "Xóa tất cả đề mẫu"}
                </Button>
              </div>
            </details>
          )}
        </div>
        {failed && (
          <div role="alert" className="flex flex-wrap items-center gap-2 px-4 pb-2 text-sm text-red-700 dark:text-red-300">
            {en ? "Refresh failed. Showing the previous results." : "Chưa tải được danh sách mới. Kết quả bên dưới chưa cập nhật."}
            <Button variant="outline" onClick={() => void fetchTests(1, q, skill, mod, published, premium, source)}>
              {en ? "Retry" : "Thử lại"}
            </Button>
          </div>
        )}
        <table aria-busy={loading} aria-label={en ? "IELTS tests" : "Danh sách đề thi IELTS"} className={styles.catalog}>
          <thead>
            <tr>
              <th scope="col">{en ? "Test" : "Tên đề thi"}</th>
              <th scope="col">{en ? "Skill" : "Kỹ năng"}</th>
              <th scope="col">{en ? "Validation" : "Kiểm tra"}</th>
              <th scope="col">{en ? "Status" : "Trạng thái"}</th>
              <th scope="col" className="text-right">{en ? "Actions" : "Thao tác"}</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} className={styles.empty}>
                  <EmptyList filtered={filtering} onReset={reset}>
                    {en ? "No tests yet. Create a test or import a file." : "Kho đề còn trống. Tạo đề mới hoặc nhập từ tệp."}
                  </EmptyList>
                </td>
              </tr>
            ) : (
              items.map(test => {
                const Icon = SKILL_ICON[test.skill];
                const check = test.check;
                const objective = test.skill === "reading" || test.skill === "listening";
                const previewUrl = `/tests/${test.slug}${test.is_published ? "" : "?preview=1"}`;
                const editUrl = `/admin/tests/${test.id}`;
                return (
                  <tr key={test.id}>
                    <td>
                      <Link href={editUrl} className={styles.testName}>{test.title_vi}</Link>
                      <p className={styles.meta}>
                        {sampleIds.has(test.id) && <span>{en ? "Sample" : "Đề mẫu"}</span>}
                        {test.is_premium && <span><Crown size={14} /> Premium</span>}
                        {test.is_daily_eligible && <span>{en ? "Daily exam" : "Đề mỗi ngày"}</span>}
                        <span>/tests/{test.slug}</span>
                      </p>
                    </td>
                    <td>
                      <strong className={styles.skill} data-skill={test.skill}>
                        <Icon size={17} /> {test.skill}
                      </strong>
                      <p><span className="capitalize">{test.module}</span> · {test.duration_minutes} {en ? "min" : "phút"}</p>
                      <span>{test.difficulty === "band_7_plus" ? "Band 7+" : test.difficulty === "band_6_7" ? "Band 6–7" : "Band 5–6"}</span>
                    </td>
                    <td>
                      {objective ? (
                        <span className={check.canPublish ? styles.ready : styles.invalid} title={check.errors.join(" | ")}>
                          {check.canPublish ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                          {check.questionCount}/40
                          {!check.canPublish && ` · ${check.errors.length} ${en ? "issues" : "lỗi"}`}
                        </span>
                      ) : test.skill === "writing" ? "Writing prompt" : "3 parts"}
                      {!check.canPublish && <p className="mt-1">{check.errors[0]}</p>}
                    </td>
                    <td>
                      <button type="button" disabled={busyId === test.id} onClick={() => void handleTogglePublish(test)}
                        title={test.is_published ? (en ? "Move to draft" : "Chuyển về nháp") : (en ? "Publish" : "Xuất bản")}>
                        <Badge variant={test.is_published ? "default" : "secondary"}>
                          {test.is_published ? (en ? "Published" : "Đã đăng") : (en ? "Draft" : "Nháp")}
                        </Badge>
                      </button>
                    </td>
                    <td>
                      <div className={styles.rowActions}>
                        <Link href={editUrl} aria-label={`${en ? "Edit" : "Sửa"} ${test.title_vi}`}>
                          <Pencil size={16} /> {en ? "Edit" : "Sửa"}
                        </Link>
                        <a href={previewUrl} target="_blank" rel="noopener noreferrer"
                          title={en ? "Preview test" : "Xem trước trang làm bài"}>
                          <ExternalLink size={16} />
                        </a>
                        <button type="button" disabled={busyId === test.id} onClick={() => void handleDuplicate(test)}
                          title={en ? "Duplicate as draft" : "Nhân bản thành đề nháp"}>
                          <Copy size={16} />
                        </button>
                        <button type="button" disabled={busyId === test.id} onClick={() => setDeleteTarget(test)}
                          title={en ? "Delete test" : "Xóa đề thi"}>
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        <ListPager page={page} pages={totalPages} total={total} loading={loading}
          onChange={next => void fetchTests(next, q, skill, mod, published, premium, source)} />
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xác nhận xóa đề thi IELTS"
        description={`Xóa vĩnh viễn đề "${deleteTarget?.title_vi ?? ""}" (/tests/${deleteTarget?.slug ?? ""})? Lịch sử làm bài của học viên với đề này cũng bị xóa theo. Nếu chỉ muốn ẩn, hãy bấm nhãn "Đã đăng" để chuyển về Nháp.`}
        confirmLabel="Xóa đề thi"
        destructive
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <ConfirmDialog
        open={Boolean(bulkAction)}
        title={bulkAction === "delete" ? "Xóa tất cả đề mẫu?" : "Ẩn tất cả đề mẫu?"}
        description={
          bulkAction === "delete"
            ? `Xóa vĩnh viễn ${sampleTotal} đề mẫu có sẵn của hệ thống (đề do bạn tạo/nhập như Cambridge KHÔNG bị ảnh hưởng). Lịch sử làm bài của học viên với các đề mẫu này cũng bị xóa theo, và đề mẫu sẽ không tự xuất hiện lại.`
            : `Chuyển ${sampleTotal} đề mẫu có sẵn về Nháp để học viên không thấy nữa. Dữ liệu và lịch sử làm bài được giữ nguyên, có thể đăng lại bất cứ lúc nào.`
        }
        confirmLabel={bulkAction === "delete" ? "Xóa tất cả đề mẫu" : "Ẩn tất cả đề mẫu"}
        destructive={bulkAction === "delete"}
        loading={bulkBusy}
        onCancel={() => setBulkAction(null)}
        onConfirm={handleBulkSamples}
      />

      <ConfirmDialog
        open={Boolean(under40Warning)}
        title="Cảnh báo: Đề chưa đủ 40 câu!"
        description={
          under40Warning
            ? `Đề ${under40Warning.test.skill === "reading" ? "Reading" : "Listening"} "${under40Warning.test.title_vi}" hiện chỉ có ${under40Warning.count}/40 câu. Hệ thống không cho phép xuất bản đề Reading/Listening dưới 40 câu để tránh sai lệch thang điểm Band IELTS.`
            : ""
        }
        confirmLabel="Mở trình sửa đề để bổ sung câu"
        cancelLabel="Đóng"
        destructive={false}
        onCancel={() => setUnder40Warning(null)}
        onConfirm={() => {
          if (under40Warning) {
            const targetId = under40Warning.test.id;
            setUnder40Warning(null);
            router.push(`/admin/tests/${targetId}`);
          }
        }}
      />
    </div>
  );
}
