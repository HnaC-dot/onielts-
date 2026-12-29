import React from "react";
import { AdminTitle } from "@/components/admin/admin-title";
import { ShieldAlert } from "lucide-react";
import { listAuditLogs } from "@/lib/admin-auth";
import { getAuthState } from "@/lib/auth";
import { AuditLogsClient } from "@/components/admin/audit-logs-client";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Nhật ký hoạt động",
  robots: { index: false, follow: false },
};

export default async function AdminAuditPage() {
  const authState = await getAuthState();
  if (authState.user?.role !== "admin") {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center space-y-3">
        <ShieldAlert className="mx-auto h-8 w-8 text-red-500" />
        <h1 className="text-lg font-bold text-slate-900 dark:text-white">
          Chỉ tài khoản Admin mới được xem Nhật ký hoạt động (Audit Logs)
        </h1>
        <p className="text-xs text-slate-500">
          Nhật ký hệ thống chứa lịch sử thao tác quản trị, phân quyền và cấu hình bảo mật nên chỉ dành riêng cho quản trị viên.
        </p>
      </Card>
    );
  }

  const initial = await listAuditLogs({ page: 1, pageSize: 20 });

  return (
    <div className="space-y-5">
      <div>
        <AdminTitle>Nhật ký hoạt động</AdminTitle>
        <p className="mt-1 text-sm text-muted-foreground">Hoạt động của Admin và Editor theo giờ Việt Nam (UTC+7).</p>
      </div>

      <AuditLogsClient
        initialItems={initial.items}
        initialTotal={initial.total}
        initialTableReady={initial.tableReady}
      />
    </div>
  );
}
