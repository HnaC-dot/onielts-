import React from "react";
import { requireStaffPage } from "@/lib/admin-auth";
import { getActiveAiModel } from "@/lib/ai";
import { listLearningItems } from "@/lib/cms-learning";
import { ConversationsCmsClient } from "@/components/admin/conversations-cms-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Quản lý Hội thoại AI · Admin CMS",
  robots: { index: false, follow: false },
};

export default async function AdminConversationsPage() {
  await requireStaffPage("editor");
  const { items } = await listLearningItems("conversations", { page: 1, pageSize: 100 });
  return <ConversationsCmsClient initialItems={items} aiModel={getActiveAiModel()} />;
}
