"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useLocale } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { EmptyList, ListSearch, SectionSwitcher } from "./management-controls";
import { ConfirmDialog } from "./confirm-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ImportIssue } from "@/lib/listening/import-files";

type Item = { id: string; slug: string; title: string; published: boolean; source?: string; bookNumber?: number; testNumber?: number };
type Report = {
  previews: {
    file: string; title: string; slug: string; parts: number; groups: number; questions: number; duplicate: boolean;
    sections: { part: number; title: string; groups: { type: string; start: number; end: number }[] }[];
  }[];
  errors: ImportIssue[]; warnings: ImportIssue[];
  results: { file: string; slug: string; status: string; error?: string }[];
};
const api = "/api/admin/listening";
const inputStyle = "w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-700";

export function ListeningAdmin({ initialItems, initialSource }: { initialItems: Item[]; initialSource?: string }) {
  const en = useLocale() === "en";
  const [tab, setTab] = useState<"list" | "source">(initialSource ? "source" : "list");
  const [deleting, setDeleting] = useState<Item | null>(null);
  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const [items, setItems] = useState(initialItems);
  const [files, setFiles] = useState<File[]>([]);
  const [sourceText, setSourceText] = useState(initialSource ?? "");
  const [duplicate, setDuplicate] = useState(initialSource ? "update" : "skip");
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [book, setBook] = useState("");
  const [testNo, setTestNo] = useState("");
  const [audioStatus, setAudioStatus] = useState<Record<number, string>>({});
  const [checkAudio, setCheckAudio] = useState(false);

  function jumpToPart(part: number) {
    const field = sourceRef.current;
    if (!field) return;
    const markers = [...sourceText.matchAll(/"partNumber"\s*:\s*\d+/g)];
    const marker = markers[part];
    if (!marker) return;
    field.focus();
    field.setSelectionRange(marker.index, marker.index + marker[0].length);
    const line = sourceText.slice(0, marker.index).split("\n").length;
    field.scrollTop = Math.max(0, (line - 3) * parseFloat(getComputedStyle(field).lineHeight));
    field.scrollIntoView({ block: "center", behavior: "instant" });
  }

  async function edit(id: string) {
    if ((sourceText.trim() || files.length) && !window.confirm(en
      ? "Opening this test replaces the current JSON and file selection. Continue?"
      : "Mở đề này sẽ thay thế JSON và tệp đã chọn trong trình soạn. Tiếp tục?")) return;
    setError("");
    const response = await fetch(`${api}?id=${encodeURIComponent(id)}`);
    if (!response.ok) throw new Error("Không thể mở JSON nguồn.");
    setSourceText(JSON.stringify(await response.json(), null, 2));
    setFiles([]);
    setDuplicate("update");
    setTab("source");
    setReport(undefined);
    setCheckAudio(false);
  }

  async function refresh() {
    const response = await fetch(api);
    if (!response.ok) throw new Error("Không thể tải lại danh sách đề.");
    setItems(await response.json());
  }

  async function submit(mode: "preview" | "import") {
    setBusy(true);
    setError("");
    try {
      const selected = sourceText.trim() ? [new File([sourceText], "listening.json")] : files;
      const tooLarge = "Tổng dung lượng gửi tối đa 4 MB, gồm cả dữ liệu biểu mẫu. Vui lòng chia nhỏ các file JSON/ZIP.";
      if (selected.reduce((bytes, file) => bytes + file.size, 0) > 4_000_000) throw new Error(tooLarge);
      const form = new FormData();
      for (const file of selected) form.append("files", file);
      form.set("mode", mode);
      form.set("duplicate", duplicate);
      const request = new Request(new URL(api, window.location.origin), { method: "POST", body: form });
      if ((await request.clone().blob()).size > 4_000_000) throw new Error(tooLarge);
      const response = await fetch(request);
      if (response.status === 413) throw new Error(tooLarge);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setReport(data);
      if (mode === "import") await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Lỗi nhập đề."); }
    finally { setBusy(false); }
  }

  function select(files: File[]) {
    setFiles(files);
    setSourceText("");
    setReport(undefined);
    setCheckAudio(false);
  }

  async function status(item: Item) {
    setError("");
    try {
      const response = await fetch(api, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, published: !item.published }) });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Không thể cập nhật trạng thái đề.");
      }
      await refresh();
    } catch (e) { setError((e as Error).message); }
  }

  async function deleteTest() {
    if (!deleting) return;
    setError("");
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/tests/${deleting.id}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? "Không thể xóa đề");
      }
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi kết nối khi xóa đề.");
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  }

  const filtered = items.filter(item => item.title.toLowerCase().includes(query.toLowerCase())
    && (!source || item.source === source) && (!book || String(item.bookNumber) === book) && (!testNo || String(item.testNumber) === testNo));
  let audioUrls: string[] = [];
  if (checkAudio) {
    try {
      const parsed: unknown = JSON.parse(sourceText);
      if (parsed && typeof parsed === "object" && "sections" in parsed && Array.isArray(parsed.sections)) {
        audioUrls = parsed.sections.slice(0, 4).map(s => typeof s?.audioUrl === "string" && /^(?:https?:\/\/|\/(?!\/))[a-zA-Z0-9][^\s\\]*$/.test(s.audioUrl) ? s.audioUrl : "");
      }
    } catch { /* Preview reports JSON syntax errors. */ }
  }

  return <div className="space-y-4">
    <SectionSwitcher value={tab} onChange={setTab} label={en ? "Listening tools" : "Công cụ Listening"} items={[
      { id: "list", label: en ? "All tests" : "Danh sách đề" },
      { id: "source", label: en ? "Import or edit JSON" : "Nhập hoặc sửa JSON" },
    ]} />
    {error && <p role="alert" className="text-red-700 dark:text-red-300">{error}</p>}
    <Card hidden={tab !== "source"} className="space-y-3 p-4">
      <h2 className="font-semibold">{en ? "Source JSON" : "JSON nguồn"}</h2>
      <label className="block rounded-lg border border-dashed p-4"
        onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); if (!busy) select(Array.from(event.dataTransfer.files)); }}>
        <span className="block pb-2 text-sm">{en ? "Choose or drop JSON / ZIP files, up to 4 MB" : "Kéo tệp vào đây hoặc chọn JSON / ZIP, tối đa 4 MB"}</span>
        <input disabled={busy} type="file" accept=".json,.zip" multiple onChange={event => select(Array.from(event.target.files ?? []))} />
      </label>
      {files.length > 0 && <p className="text-sm">{files.map(f => f.name).join(", ")}</p>}
      <textarea ref={sourceRef} wrap="off" rows={sourceText ? 12 : 5} spellCheck={false} aria-label="JSON nguồn" placeholder="Dán JSON của một đề" className={`${inputStyle} min-h-32 font-mono text-xs`} value={sourceText}
        onChange={event => { setSourceText(event.target.value); setReport(undefined); setCheckAudio(false); }} disabled={busy} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm">Trùng slug{" "}
          <select value={duplicate} onChange={event => { setDuplicate(event.target.value); setReport(undefined); }} disabled={busy}>
            <option value="skip">Skip</option><option value="update">Update</option>
          </select>
        </label>
        <Button variant={report?.previews.length ? "outline" : "default"} disabled={busy || (!sourceText.trim() && !files.length)} onClick={() => void submit("preview")}>Kiểm tra trước</Button>
        <Button variant={report?.previews.length ? "default" : "outline"} disabled={busy || !report?.previews.length} onClick={() => void submit("import")}>Xác nhận nhập</Button>
        <Button variant="outline" disabled={!sourceText.trim()} onClick={() => { setAudioStatus({}); setCheckAudio(true); }}>Kiểm tra audio trong JSON</Button>
      </div>
      {audioUrls.map((url, i) => <div key={i} className="text-sm">
        Part {i + 1} · {url ? audioStatus[i] ?? "Đang kiểm tra…" : "URL không hợp lệ"}
        {url && <audio controls preload="metadata" src={url}
          onLoadedMetadata={() => setAudioStatus(s => ({ ...s, [i]: "Đọc được audio" }))}
          onError={() => setAudioStatus(s => ({ ...s, [i]: "Lỗi tải audio" }))} />}
      </div>)}
      {busy && <p role="status">Đang xử lý…</p>}
      {report && <div aria-live="polite" className="space-y-2 text-sm">
        <p>{report.previews.length} đề · {report.previews.reduce((n, r) => n + r.parts, 0)} Parts · {report.previews.reduce((n, r) => n + r.groups, 0)} nhóm · {report.previews.reduce((n, r) => n + r.questions, 0)} câu</p>
        {report.previews.map(row => <details key={row.slug} className="rounded-lg border p-2">
          <summary>{row.file} · {row.title} · {row.parts} Parts/{row.groups} nhóm/{row.questions} câu {row.duplicate && "· Trùng slug"}</summary>
          <ul className="mt-2 space-y-1">{row.sections.map(section => <li key={section.part}>
            <strong>Part {section.part} · {section.title}</strong>
            {sourceText.trim() && <Button variant="ghost" onClick={() => jumpToPart(section.part - 1)}>
              {en ? "Go to part" : "Đến phần này"}
            </Button>}
            <ul className="list-inside list-disc">{section.groups.map(group => <li key={group.start}>Q{group.start}–{group.end} · {group.type}</li>)}</ul>
          </li>)}</ul>
        </details>)}
        {report.errors.map((issue, index) => {
          const part = /^sections\.(\d+)/.exec(issue.field);
          return <p key={index} className="text-red-700 dark:text-red-300">
            {issue.file} · {issue.field} · {issue.message}
            {part && sourceText.trim() && <Button variant="outline" onClick={() => jumpToPart(Number(part[1]))}>
              {en ? "Go to part" : "Đến phần này"}
            </Button>}
          </p>;
        })}
        {report.warnings.map((e, i) => <p key={i} className="text-amber-800 dark:text-amber-300">Cảnh báo · {e.file} · {e.field} · {e.message}</p>)}
        {report.results.map(r => <p key={r.slug}>{r.file} · {r.status} {r.error}</p>)}
      </div>}
    </Card>
    <Card hidden={tab !== "list"} className="space-y-4 p-4">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <ListSearch label={en ? "Search by title" : "Tìm theo tên"} value={query} onChange={setQuery} />
        <select className={inputStyle} aria-label="Bộ sách" value={source} onChange={e => setSource(e.target.value)}>
          <option value="">Tất cả bộ sách</option>{[...new Set(items.flatMap(t => t.source ? [t.source] : []))].sort().map(s => <option key={s}>{s}</option>)}
        </select>
        <input className={inputStyle} type="number" min={1} aria-label="Số cuốn" placeholder="Số cuốn" value={book} onChange={e => setBook(e.target.value)} />
        <input className={inputStyle} type="number" min={1} aria-label="Số test" placeholder="Số test" value={testNo} onChange={e => setTestNo(e.target.value)} />
      </div>
      <p role="status" className="text-sm text-muted-foreground">{filtered.length} {en ? "tests" : "đề thi"}</p>
      {!filtered.length && (
        <EmptyList filtered={Boolean(query || source || book || testNo)}
          onReset={() => { setQuery(""); setSource(""); setBook(""); setTestNo(""); }}>
          {en ? "No Listening tests yet." : "Chưa có đề Listening."}
        </EmptyList>
      )}
      {filtered.map(item => <div key={item.id} className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <div className="me-auto min-w-0 flex-1 basis-80 space-y-2">
          <p className="font-semibold">{item.title}</p>
          <Badge variant={item.published ? "default" : "secondary"}>
            {item.published ? (en ? "Published" : "Đã đăng") : (en ? "Draft" : "Nháp")}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {item.source ? <>
            <Button size="sm" variant="outline" onClick={() => void edit(item.id).catch(e => setError(e.message))}>
              {en ? "Edit JSON" : "Sửa JSON"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => void status(item)}>
              {item.published ? (en ? "Move to draft" : "Chuyển về nháp") : (en ? "Publish" : "Xuất bản")}
            </Button>
          </> : <Link className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 font-semibold" href={`/admin/tests/${item.id}`}>
            {en ? "Edit" : "Chỉnh sửa"}
          </Link>}
          <Link className="inline-flex min-h-11 items-center px-2 underline" href={`/tests/${item.slug}?preview=1`} target="_blank" rel="noopener">
            {en ? "Preview" : "Xem trước"}
          </Link>
          <Button size="sm" variant="ghost" className="text-red-700 dark:text-red-300" onClick={() => setDeleting(item)}>
            {en ? "Delete" : "Xóa"}
          </Button>
        </div>
      </div>)}
    </Card>
    <ConfirmDialog open={Boolean(deleting)}
      title={en ? "Delete Listening test?" : "Xóa đề Listening?"}
      description={en ? `Permanently delete “${deleting?.title}” and related attempts?` :
        `Xóa vĩnh viễn đề “${deleting?.title}” cùng các lượt làm liên quan?`}
      confirmLabel={en ? "Delete test" : "Xóa đề"} cancelLabel={en ? "Cancel" : "Hủy"}
      loading={busy} onCancel={() => setDeleting(null)} onConfirm={deleteTest} />
  </div>;
}
