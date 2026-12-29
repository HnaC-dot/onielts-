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
  const staff = await requireStaffPage("editor");
  const initial = await listLearningItems("conversations", { page: 1, pageSize: 15 });
  return <ConversationsCmsClient initial={initial} canDelete={staff.role === "admin"} aiModel={getActiveAiModel()} />;
}
