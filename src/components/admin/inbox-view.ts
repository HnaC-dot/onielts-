import type { ContactMessageItem, FeatureRequestItem } from "@/lib/types";

export type InboxFilter = "contacts" | "unread" | "features" | "open";
export type InboxItem = ContactMessageItem | FeatureRequestItem;

export function inboxFilter(value: string | null): InboxFilter {
  return value === "unread" || value === "open" || value === "features" ? value : "contacts";
}

export function isUnread(item: ContactMessageItem) {
  return !item.is_read && item.status === "new";
}

export function filterInbox(items: InboxItem[], filter: InboxFilter, search: string) {
  const query = search.trim().toLowerCase();
  return items.filter(item => {
    if ("subject" in item) {
      if (filter === "unread" && !isUnread(item)) return false;
      return [item.name, item.email, item.subject, item.message].join(" ").toLowerCase().includes(query);
    }
    if (filter === "open" && item.status === "shipped") return false;
    return [item.title, item.description, item.status].join(" ").toLowerCase().includes(query);
  });
}
