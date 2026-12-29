"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { Copy, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import type { LearningModuleKey } from "@/lib/learning-cms-shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AdminTitle } from "./admin-title";
import { ConfirmDialog } from "./confirm-dialog";
import { EmptyList, ListPager, ListSearch } from "./management-controls";
import styles from "./management.module.css";

export interface LearningPage<T> {
  items: T[];
  page: number;
  total: number;
  pageSize: number;
}

const firstPage = { q: "", filter: "", published: "", page: 1 };

// Retain the query and current page while the editor replaces the list.
// The existing endpoint searches the collection, including later pages.
export function useLearningList<T>(module: LearningModuleKey, initial: LearningPage<T>) {
  const [result, setResult] = useState(initial);
  const [query, setQuery] = useState(firstPage);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<"ready" | "loading" | "error">("ready");
  const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
  const en = useLocale() === "en";

  function request(next = query) {
    setQuery(next);
    setState("loading");
    setRevision(n => n + 1);
  }
  useEffect(() => {
    if (!revision) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams({
        ...query, page: String(query.page), pageSize: String(initial.pageSize),
      });
      try {
        const response = await fetch(`/api/admin/learning/${module}?${params}`, { signal });
        if (!response.ok) throw new Error();
        const data: LearningPage<T> = await response.json();
        if (signal.aborted) return;
        const last = Math.max(1, Math.ceil(data.total / data.pageSize));
        if (query.page > last) {
          setQuery({ ...query, page: last });
          return;
        }
        setResult(data);
        setState("ready");
      } catch {
        if (!signal.aborted) setState("error");
      }
    }, query.q ? 200 : 0);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [revision, query, module, initial.pageSize]);

  return {
    result, pages, query, request, state, en,
    reloadItems: () => request(),
  };
}

type Material = { id?: string; slug: string; title_vi: string; title_en?: string };
interface LearningListProps<T extends Material> {
  list: ReturnType<typeof useLearningList<T>>;
  title: string;
  createLabel: string;
  searchLabel: string;
  options?: { label: string; values: { value: string; name: string }[] };
  onCreate: () => void;
  onEdit: (item: T) => void;
  onDuplicate: (item: T) => Promise<void>;
  onDelete?: (item: T) => void;
  describe: (item: T) => {
    published: boolean;
    preview: string;
    summary: ReactNode;
    details: ReactNode;
    thumbnail?: ReactNode;
  };
}

export function LearningList<T extends Material>({
  list, title, createLabel, searchLabel, options, onCreate, onEdit, onDuplicate, onDelete, describe,
}: LearningListProps<T>) {
  const { en, result, query, request, state, pages } = list;
  const filtered = Boolean(query.q.trim() || query.published || query.filter);
  const change = (patch: Partial<typeof query>) => request({ ...query, page: 1, ...patch });
  return (
    <div className="space-y-4">
      <div className={styles.heading}>
        <AdminTitle>{title}</AdminTitle>
        <Button type="button" onClick={onCreate}><Plus size={18} />{createLabel}</Button>
      </div>
      <div className={styles.toolbar}>
        <ListSearch label={searchLabel} value={query.q} onChange={q => change({ q })} />
        {options && (
          <select value={query.filter} aria-label={options.label} onChange={event => change({ filter: event.target.value })}>
            <option value="">{options.label}</option>
            {options.values.map(({ value, name }) => <option key={value} value={value}>{name}</option>)}
          </select>
        )}
        <select value={query.published} aria-label={en ? "Publication status" : "Trạng thái xuất bản"}
          onChange={event => change({ published: event.target.value })}>
          <option value="">{en ? "All statuses" : "Tất cả trạng thái"}</option>
          <option value="true">{en ? "Published" : "Đã xuất bản"}</option>
          <option value="false">{en ? "Draft" : "Bản nháp"}</option>
        </select>
        <span role="status" className={styles.count}>
          {state === "ready" && <>{result.total} {en ? "results" : "kết quả"}</>}
          {state === "loading" && (en ? "Loading…" : "Đang tải…")}
        </span>
      </div>
      {state === "error" ? (
        <div className={styles.empty} role="alert">
          {en ? "Could not load the list." : "Không tải được danh sách."}
          <Button type="button" variant="outline" onClick={list.reloadItems}>{en ? "Try again" : "Thử lại"}</Button>
        </div>
      ) : state === "ready" && !result.items.length ? (
        <EmptyList filtered={filtered} onReset={() => request(firstPage)}>
          {en ? "No materials yet." : "Chưa có học liệu nào."}
        </EmptyList>
      ) : (
        <div className={styles.rows} aria-busy={state === "loading"}>
          {result.items.map(item => {
            const { published, preview, summary, details, thumbnail } = describe(item);
            const name = (en && item.title_en) || item.title_vi;
            const duplicate = (en ? "Duplicate " : "Nhân bản ") + name;
            const view = (en ? "Preview " : "Xem trước ") + name;
            const remove = (en ? "Delete " : "Xóa ") + name;
            return (
              <article className={styles.material} key={item.id ?? item.slug}>
                <div className={styles.subject}>
                  {thumbnail && <span>{thumbnail}</span>}
                  <div>
                    <h2>{name}</h2>
                    <p>{summary}</p>
                    <details>
                      <summary>{en ? "Details" : "Chi tiết"}</summary>
                      {details}
                    </details>
                  </div>
                </div>
                <Badge variant={published ? "default" : "secondary"}>
                  {published ? en ? "Published" : "Đã xuất bản" : en ? "Draft" : "Bản nháp"}
                </Badge>
                <div className={styles.actions}>
                  <Button type="button" variant="outline" disabled={state === "loading"} onClick={() => onEdit(item)}>
                    <Pencil size={16} />{en ? "Edit" : "Sửa"}
                  </Button>
                  <Button type="button" variant="ghost" size="icon" disabled={state === "loading"}
                    title={duplicate} aria-label={duplicate} onClick={() => onDuplicate(item)}>
                    <Copy size={17} />
                  </Button>
                  <Link href={preview} target="_blank" rel="noopener noreferrer" title={view} aria-label={view}>
                    <ExternalLink size={17} />
                  </Link>
                  {onDelete && (
                    <Button type="button" variant="ghost" size="icon" disabled={state === "loading"}
                      title={remove} aria-label={remove} className="text-red-700 dark:text-red-300" onClick={() => onDelete(item)}>
                      <Trash2 size={17} />
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
          {pages > 1 && <ListPager page={result.page} pages={pages} total={result.total}
            loading={state === "loading"} onChange={page => change({ page })} />}
        </div>
      )}
    </div>
  );
}

/** Local edits in a lesson or transcript are only persisted on Save. */
export function RemoveDraftItem({ name, onRemove, disabled }: {
  name: string;
  onRemove: () => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="ghost" size="icon" className="text-red-700 dark:text-red-300"
        disabled={disabled} aria-label={`Xóa ${name}`} onClick={event => { event.stopPropagation(); setOpen(true); }}>
        <Trash2 size={16} />
      </Button>
      <ConfirmDialog open={open} title={`Xóa ${name}?`} confirmLabel="Xóa"
        description={`Nội dung của ${name} sẽ bị bỏ khỏi bản đang sửa. Thay đổi có hiệu lực khi lưu.`}
        onCancel={() => setOpen(false)} onConfirm={() => { setOpen(false); onRemove(); }} />
    </>
  );
}
