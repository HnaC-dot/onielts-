import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthState } from "@/lib/auth";
import { isStaffRole } from "@/lib/admin-auth";
import { listListeningImports, readListeningSource } from "@/lib/listening/admin";
import { ListeningAdmin } from "@/components/admin/listening-admin";

export const metadata = { title: "Quản lý IELTS Listening", robots: { index: false } };

export default async function ListeningAdminPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { user } = await getAuthState();
  if (!user || user.is_locked || !isStaffRole(user.role)) redirect("/auth");
  const [{ edit }, items] = await Promise.all([searchParams, listListeningImports()]);
  const source = edit ? await readListeningSource(edit) : null;
  return <div className="space-y-4">
    <Link href="/admin/tests" className="text-sm font-semibold text-emerald-700">Kho đề thi IELTS</Link>
    <h1 className="text-2xl font-bold">Quản lý IELTS Listening</h1>
    <ListeningAdmin initialItems={items} initialSource={source ? JSON.stringify(source, null, 2) : undefined} />
  </div>;
}
