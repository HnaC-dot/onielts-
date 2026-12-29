import { getLocale } from "next-intl/server";

export default async function AdminLoading() {
  const en = (await getLocale()) === "en";
  return (
    <div role="status" aria-busy="true" className="space-y-5">
      <p className="py-2 text-base font-semibold">{en ? "Loading workspace…" : "Đang tải nội dung…"}</p>
      <div className="divide-y divide-border rounded-2xl border border-border bg-surface motion-safe:animate-pulse" aria-hidden>
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="flex items-center justify-between gap-4 p-5">
            <span className="h-4 w-1/2 rounded bg-surface-muted" />
            <span className="h-4 w-16 rounded bg-surface-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
