"use client";

import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { ArrowLeft, ChevronRight, Mail, MailOpen, Paperclip, ThumbsUp, Trash2 } from "lucide-react";
import type { ContactMessageItem, FeatureRequestItem } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AdminDialog } from "./admin-dialog";
import { AdminTitle } from "./admin-title";
import { ConfirmDialog } from "./confirm-dialog";
import { useAdminToast } from "./toast-provider";
import { EmptyList, ListSearch, SectionSwitcher } from "./management-controls";
import { filterInbox, inboxFilter, isUnread, type InboxFilter, type InboxItem } from "./inbox-view";
import ui from "./management.module.css";
import styles from "./inbox.module.css";

export function InboxCmsClient({ initialContacts, initialFeatureRequests, canDelete }: {
  initialContacts: ContactMessageItem[];
  initialFeatureRequests: FeatureRequestItem[];
  canDelete: boolean;
}) {
  const toast = useAdminToast();
  const en = useLocale() === "en";
  const params = useSearchParams();
  const filter = inboxFilter(params.get("filter"));
  const requests = filter === "features" || filter === "open";
  const [contacts, setContacts] = useState(initialContacts);
  const [features, setFeatures] = useState(initialFeatureRequests);
  const [search, setSearch] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const results = useRef<HTMLDivElement>(null);

  const source = requests ? features : contacts;
  const items = filterInbox(source, filter, search);
  const current = source.find(item => item.id === params.get("message"));
  const kind = requests ? "feature_request" : "contact";
  const noteKey = kind + "-" + current?.id;
  const note = notes[noteKey] ?? current?.admin_note ?? "";
  const unread = contacts.filter(isUnread).length;
  const open = features.filter(item => item.status !== "shipped").length;
  const status = {
    new: en ? "New" : "Mới",
    processing: en ? "Processing" : "Đang xử lý",
    replied: en ? "Resolved" : "Đã xử lý",
    open: en ? "Open" : "Đang tiếp nhận",
    planned: en ? "Planned" : "Đã lên kế hoạch",
    shipped: en ? "Shipped" : "Đã phát hành",
  };
  const title = (item: InboxItem) => "subject" in item ? item.subject : item.title;
  const date = (item: InboxItem) => new Date(item.created_at).toLocaleString(en ? "en-GB" : "vi-VN", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
  });

  // Only put the filter and opaque record id in browser history. Keep searches
  // and staff notes in this mounted component, including across Back/Forward.
  function chooseFilter(next: InboxFilter) {
    const url = new URL(window.location.href);
    url.searchParams.set("filter", next);
    url.searchParams.delete("message");
    window.history.replaceState(null, "", url);
  }
  function openMessage(id: string) {
    setDeleteId(null);
    const url = new URL(window.location.href);
    url.searchParams.set("message", id);
    window.history.pushState({ fromInbox: true }, "", url);
  }
  function closeMessage() {
    setDeleteId(null);
    if (window.history.state?.fromInbox) window.history.back();
    else chooseFilter(filter);
    if (!items.some(item => item.id === current?.id)) results.current?.focus();
  }

  async function save(patch: { status?: InboxItem["status"]; is_read?: boolean; admin_note?: string } | null) {
    if (!current || busy) return;
    setBusy(true);
    const id = current.id;
    try {
      const response = patch
        ? await fetch("/api/admin/inbox", {
            method: "PATCH", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind, id, ...patch }),
          })
        : await fetch("/api/admin/inbox?" + new URLSearchParams({ kind, id }), { method: "DELETE" });
      if (!response.ok) throw new Error();
      const refreshed = await fetch("/api/admin/inbox", { cache: "no-store" });
      if (!refreshed.ok) {
        toast.error(en ? "Saved. Reload to refresh the list." : "Đã lưu. Hãy tải lại để cập nhật danh sách.");
        return;
      }
      const data = await refreshed.json();
      setContacts(data.contacts);
      setFeatures(data.featureRequests);
      if (!patch && new URL(window.location.href).searchParams.get("message") === id) closeMessage();
      toast.success(patch ? en ? "Changes saved." : "Đã lưu thay đổi." : en ? "Deleted." : "Đã xóa.");
    } catch {
      toast.error(en ? "Could not update the inbox. Try again." : "Không cập nhật được hộp thư. Hãy thử lại.");
    } finally {
      setBusy(false);
    }
  }

  const all = requests ? "features" : "contacts";
  return (
    <div className="space-y-4">
      <div className={ui.heading}>
        <AdminTitle>{en ? "Inbox" : "Hộp thư"}</AdminTitle>
        <span className={ui.count}>
          {en ? `${unread} unread · ${open} open requests` : `${unread} chưa đọc · ${open} đề xuất mở`}
        </span>
      </div>
      <SectionSwitcher<InboxFilter>
        label={en ? "Inbox" : "Hộp thư"}
        value={all}
        items={[
          { id: "contacts", label: (en ? "Messages" : "Liên hệ & Onie") + " (" + contacts.length + ")" },
          { id: "features", label: (en ? "Requests" : "Đề xuất") + " (" + features.length + ")" },
        ]}
        onChange={chooseFilter}
      />
      <div className={ui.toolbar}>
        <ListSearch label={en ? "Search inbox" : "Tìm trong hộp thư"} value={search} onChange={setSearch} />
        <select aria-label={en ? "Filter status" : "Lọc trạng thái"} value={filter}
          onChange={event => chooseFilter(inboxFilter(event.target.value))}>
          <option value={all}>{en ? "All" : "Tất cả"}</option>
          {requests
            ? <option value="open">{en ? "Open or planned" : "Đề xuất mở"} ({open})</option>
            : <option value="unread">{en ? "Unread" : "Chưa đọc"} ({unread})</option>}
        </select>
        <span className={ui.count} role="status">{items.length} {en ? "results" : "kết quả"}</span>
      </div>

      <div ref={results} tabIndex={-1} aria-label={en ? "Results" : "Kết quả"} role="region">
        {!items.length ? (
          <EmptyList filtered={Boolean(search.trim()) || filter !== all}
            onReset={() => { setSearch(""); chooseFilter(all); }}>
            {requests ? en ? "No requests yet." : "Chưa có đề xuất nào." : en ? "No messages yet." : "Chưa có tin nhắn nào."}
          </EmptyList>
        ) : (
          <ul className={ui.rows}>
            {items.map(item => {
              const isNew = "subject" in item && isUnread(item);
              return (
                <li key={item.id}>
                  <button type="button" className={styles.row} onClick={() => openMessage(item.id)} aria-haspopup="dialog">
                    <span className={styles.body}>
                      <span className={styles.info}>
                        {"subject" in item
                          ? <>{item.onie_category && "Onie · "}{item.name}{item.has_image && <Paperclip size={16} />}</>
                          : <><ThumbsUp size={16} /> {item.votes}</>}
                        <time dateTime={item.created_at}>{date(item)}</time>
                      </span>
                      <strong>{title(item)}</strong>
                      <span className={styles.snippet}>{"subject" in item ? item.message : item.description}</span>
                    </span>
                    <Badge variant={isNew ? "default" : "secondary"}>
                      {isNew ? en ? "Unread" : "Chưa đọc" : item.status === "new" ? en ? "Read" : "Đã đọc" : status[item.status]}
                    </Badge>
                    <ChevronRight size={18} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {current && (
        <AdminDialog label={title(current)} onClose={closeMessage}>
          <article className={styles.reader}>
            <div className={styles.actions}>
              <Button type="button" variant="outline" onClick={closeMessage}>
                <ArrowLeft size={16} />{en ? "Back to list" : "Quay lại danh sách"}
              </Button>
              {canDelete && <Button type="button" variant="ghost" disabled={busy}
                className="text-red-700 dark:text-red-300" onClick={() => setDeleteId(current.id)}>
                <Trash2 size={16} />{en ? "Delete" : "Xóa"}
              </Button>}
            </div>
            <div>
              <h2>{title(current)}</h2>
              <p className={styles.info}>
                {"name" in current ? current.name : <><ThumbsUp size={16} /> {current.votes}</>}
                {current.email && <span>{current.email}</span>}
                <time dateTime={current.created_at}>{date(current)}</time>
              </p>
            </div>
            <p className={styles.message}>{"subject" in current ? current.message : current.description}</p>
            {"subject" in current && current.has_image && (
              <a href={"/api/admin/inbox/image?id=" + encodeURIComponent(current.id)} target="_blank" rel="noopener noreferrer">
                <Paperclip size={16} />{en ? "View attachment" : "Xem ảnh đính kèm"}
              </a>
            )}
            <div className={styles.actions}>
              {"subject" in current ? (
                <>
                  {current.email && <a href={`mailto:${encodeURIComponent(current.email)}?subject=${encodeURIComponent("Re: " + current.subject)}`}>
                    <Mail size={16} />{en ? "Email reply" : "Trả lời email"}
                  </a>}
                  <Button type="button" variant="outline" disabled={busy}
                    onClick={() => save({ is_read: !current.is_read })}>
                    <MailOpen size={16} />
                    {current.is_read ? en ? "Mark unread" : "Đánh dấu chưa đọc" : en ? "Mark read" : "Đánh dấu đã đọc"}
                  </Button>
                  {current.onie_category ? (
                    <select aria-label={en ? "Feedback status" : "Trạng thái góp ý"} disabled={busy} value={current.status}
                      onChange={event => save({ status: event.target.value as ContactMessageItem["status"], is_read: event.target.value !== "new" })}>
                      {(["new", "processing", "replied"] as const).map(key => <option key={key} value={key}>{status[key]}</option>)}
                    </select>
                  ) : (
                    <Button type="button" variant="outline" disabled={busy}
                      onClick={() => save({ status: current.status === "replied" ? "new" : "replied", is_read: true })}>
                      {current.status === "replied" ? en ? "Reopen" : "Mở lại" : en ? "Mark resolved" : "Đánh dấu đã xử lý"}
                    </Button>
                  )}
                </>
              ) : (
                <select aria-label={en ? "Request status" : "Trạng thái đề xuất"} value={current.status} disabled={busy}
                  onChange={event => save({ status: event.target.value as FeatureRequestItem["status"] })}>
                  {(["open", "planned", "shipped"] as const).map(key => <option key={key} value={key}>{status[key]}</option>)}
                </select>
              )}
            </div>
            <label>
              {en ? "Internal note" : "Ghi chú nội bộ"}
              <textarea rows={3} value={note} onChange={event => setNotes({ ...notes, [noteKey]: event.target.value })} />
            </label>
            <Button type="button" disabled={busy}
              onClick={() => save(requests ? { admin_note: note } : { admin_note: note, is_read: true })}>
              {busy ? en ? "Saving…" : "Đang lưu…" : en ? "Save note" : "Lưu ghi chú"}
            </Button>
          </article>
        </AdminDialog>
      )}
      {current && canDelete && (
        <ConfirmDialog open={deleteId === current.id}
          title={en ? "Delete this item?" : "Xóa mục này?"}
          description={en ? `“${title(current)}” and its notes will be permanently deleted.` : `“${title(current)}” và ghi chú kèm theo sẽ bị xóa vĩnh viễn.`}
          confirmLabel={en ? "Delete" : "Xóa"} cancelLabel={en ? "Cancel" : "Hủy"} loading={busy}
          onCancel={() => setDeleteId(null)} onConfirm={() => save(null)} />
      )}
    </div>
  );
}
