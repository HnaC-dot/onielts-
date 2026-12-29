import React from "react";
import { AdminTitle } from "@/components/admin/admin-title";
import { requireStaffPage } from "@/lib/admin-auth";
import { listMediaAssets } from "@/lib/cms-media";
import { MediaLibraryClient } from "@/components/admin/media-library-client";

export const metadata = {
  title: "Thư viện Media",
  robots: { index: false, follow: false },
};

export default async function AdminMediaPage() {
  await requireStaffPage("editor");
  const initial = await listMediaAssets({
    page: 1,
    pageSize: 24,
    includeUsage: true,
  });

  return (
    <div className="space-y-5">
      <AdminTitle>Thư viện Media</AdminTitle>

      <MediaLibraryClient
        initialItems={initial.items}
        initialTotal={initial.total}
        initialTableReady={initial.tableReady}
      />
    </div>
  );
}
