import { getLocale } from "next-intl/server";
import { AdminTitle } from "@/components/admin/admin-title";
import { redirect } from "next/navigation";
import { getAuthState } from "@/lib/auth";
import { isStaffRole } from "@/lib/admin-auth";
import { listListeningImports, readListeningSource } from "@/lib/listening/admin";
import { ListeningAdmin } from "@/components/admin/listening-admin";

export const metadata = { title: "Quản lý IELTS Listening", robots: { index: false } };

export default async function ListeningAdminPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { user } = await getAuthState();
  if (!user || user.is_locked || !isStaffRole(user.role)) redirect("/auth");
  const [{ edit }, items, locale] = await Promise.all([searchParams, listListeningImports(), getLocale()]);
  const source = edit ? await readListeningSource(edit) : null;
  return <div className="space-y-4">
    <AdminTitle>{locale === "en" ? "Listening tests" : "Đề Listening"}</AdminTitle>
    <ListeningAdmin initialItems={items} initialSource={source ? JSON.stringify(source, null, 2) : undefined} />
  </div>;
}
