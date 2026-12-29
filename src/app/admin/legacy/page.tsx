import React from "react";
import { AdminTitle } from "@/components/admin/admin-title";

import { getAuthState } from "@/lib/auth";
import { isStaffRole } from "@/lib/admin-auth";
import {
  getBandConversionTables,
  getBlogPosts,
  getIeltsTestSummaries,
  getPricingPlans,
  getPromoBanner,
  getPromoCodes,
  listAiUsageLogs,
  listAllProfiles,
  listOrders,
} from "@/lib/db";
import { AdminClient, type AdminLegacyTab } from "@/components/admin-client";

export const metadata = {
  title: "Quản trị nhanh (6 Tab)",
  robots: { index: false, follow: false },
};

const VALID_TABS: AdminLegacyTab[] = [
  "ai",
  "bands",
  "pricing",
  "tests",
  "content",
  "users",
];

const EDITOR_ALLOWED_TABS = new Set<AdminLegacyTab>(["tests", "content", "ai"]);

export default async function AdminLegacyPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [params, authState] = await Promise.all([searchParams, getAuthState()]);
  const user = authState.user;

  if (!user || !isStaffRole(user.role) || user.is_locked) {
    return null;
  }

  const isAdmin = user.role === "admin";
  const requestedTab = VALID_TABS.includes(params.tab as AdminLegacyTab)
    ? (params.tab as AdminLegacyTab)
    : isAdmin
    ? "ai"
    : "tests";

  const initialTab: AdminLegacyTab =
    !isAdmin && !EDITOR_ALLOWED_TABS.has(requestedTab) ? "tests" : requestedTab;

  const [aiLogs, tests, blogPosts, banner] = await Promise.all([
    listAiUsageLogs(100),
    getIeltsTestSummaries(true),
    getBlogPosts(true),
    getPromoBanner(),
  ]);

  const [profiles, bandRows, plans, promoCodes, orders] = isAdmin
    ? await Promise.all([
        listAllProfiles(),
        getBandConversionTables(),
        getPricingPlans(true),
        getPromoCodes(),
        listOrders(),
      ])
    : [[], [], [], [], []];

  return (
    <div className="space-y-5">
      <AdminTitle>Quản trị nhanh</AdminTitle>

      <AdminClient
        key={initialTab}
        initialTab={initialTab}
        userRole={user.role}
        currentUserId={user.id}
        profiles={profiles}
        bandRows={bandRows}
        plans={plans}
        banner={banner}
        promoCodes={promoCodes}
        orders={orders}
        aiLogs={aiLogs}
        tests={tests}
        blogPosts={blogPosts}
      />
    </div>
  );
}
