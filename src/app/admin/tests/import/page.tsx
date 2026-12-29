import { getLocale } from "next-intl/server";
import { TestsImportClient } from "@/components/admin/tests-import-client";

export const metadata = {
  title: "Nhập hàng loạt đề thi (CSV / JSON)",
  robots: { index: false, follow: false },
};

export default async function AdminTestsImportPage() {
  const en = (await getLocale()) === "en";
  return (
    <div className="space-y-5">
      <div>
        <h1>{en ? "Import tests" : "Nhập đề thi"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {en ? "Validate CSV or JSON first. Imported tests are saved as drafts."
            : "Kiểm tra dữ liệu CSV hoặc JSON trước khi nhập. Các đề mới sẽ được lưu dưới dạng bản nháp."}
        </p>
      </div>

      <TestsImportClient />
    </div>
  );
}
