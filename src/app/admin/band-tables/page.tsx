import React from "react";
import { AdminTitle } from "@/components/admin/admin-title";
import { ShieldAlert } from "lucide-react";
import { getAuthState } from "@/lib/auth";
import { getBandConversionTables } from "@/lib/db";
import { BandTablesClient } from "@/components/admin/band-tables-client";
import { Card } from "@/components/ui/card";

export const metadata = {
  title: "Bảng quy đổi điểm Band IELTS",
  robots: { index: false, follow: false },
};

export default async function AdminBandTablesPage() {
  const authState = await getAuthState();
  if (authState.user?.role !== "admin") {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center space-y-3">
        <ShieldAlert className="mx-auto h-8 w-8 text-red-500" />
        <h1 className="text-lg font-bold text-slate-900 dark:text-white">
          Chỉ tài khoản Admin mới được chỉnh Bảng quy đổi Band
        </h1>
        <p className="text-xs text-slate-500">
          Tài khoản Editor chỉ có quyền tạo/sửa nội dung và đề thi, không được thay đổi cấu hình quy đổi điểm toàn hệ thống.
        </p>
      </Card>
    );
  }

  const rows = await getBandConversionTables();

  return (
    <div className="space-y-5">
      <div>
        <AdminTitle>Bảng quy đổi Band</AdminTitle>
        <p className="mt-1 text-sm text-muted-foreground">Các khoảng điểm áp dụng cho công cụ tính Band và đề Reading, Listening 40 câu.</p>
      </div>

      <BandTablesClient initialRows={rows} />
    </div>
  );
}
