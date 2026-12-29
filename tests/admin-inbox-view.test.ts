import { expect, it } from "vitest";
import { filterInbox, inboxFilter } from "@/components/admin/inbox-view";
import type { ContactMessageItem, FeatureRequestItem } from "@/lib/types";

const contact: ContactMessageItem = {
  id: "c1", name: "Nam", email: "nam@example.com", subject: "Bài nghe",
  message: "Volume", status: "new", created_at: "2026-12-01",
};
const feature: FeatureRequestItem = {
  id: "f1", title: "Audio", description: "Nghe chậm", votes: 2,
  status: "open", created_at: "2026-12-01",
};

it("matches unread contacts, joins the search with the dashboard filter and retains read items in All", () => {
  const contacts: ContactMessageItem[] = [contact, { ...contact, id: "c2", is_read: true }, { ...contact, id: "c3", status: "replied" }];
  expect(filterInbox(contacts, "unread", " NAM@")).toEqual([contact]);
  expect(filterInbox(contacts, "unread", "nothing")).toHaveLength(0);
  expect(filterInbox(contacts, inboxFilter("invalid"), "")).toHaveLength(3);
});

it("keeps planned requests in the dashboard's open count and excludes shipped requests", () => {
  const features: FeatureRequestItem[] = [feature, { ...feature, id: "f2", status: "planned" }, { ...feature, id: "f3", status: "shipped" }];
  expect(filterInbox(features, "open", "nghe")).toEqual(features.slice(0, 2));
  expect(filterInbox(features, "features", "shipped")).toEqual(features.slice(2));
});
