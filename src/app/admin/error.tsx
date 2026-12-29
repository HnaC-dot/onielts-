"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useLocale } from "next-intl";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { reportClientBoundaryError } from "@/lib/client-error-reporter";
import { Button, buttonVariants } from "@/components/ui/button";

export default function AdminError({
  error, reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const en = useLocale() === "en";
  useEffect(() => {
    reportClientBoundaryError("route-error-boundary", error);
  }, [error]);

  return (
    <div role="alert" className="max-w-2xl space-y-4 rounded-2xl border border-border bg-surface p-5">
      <AlertTriangle className="text-amber-700 dark:text-amber-300" />
      <h1>{en ? "Could not load this page" : "Không tải được trang quản trị"}</h1>
      <p>{en ? "Try again. If the problem persists, contact your administrator."
        : "Hãy thử tải lại. Nếu lỗi vẫn tiếp diễn, liên hệ người quản trị hệ thống."}</p>
      {error.digest && <p className="text-muted-foreground">{en ? "Reference" : "Mã tham chiếu"} <code>{error.digest}</code></p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={reset}><RefreshCw size={18} />{en ? "Retry" : "Thử lại"}</Button>
        <Link href="/admin" className={buttonVariants({ variant: "ghost", className: "min-h-11" })}>Dashboard</Link>
      </div>
    </div>
  );
}
