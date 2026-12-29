import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { FREE_LIMITS } from "@/lib/usage-limits";
import { demoEnabled, essay, getFeedback, getNotes, prompt, revisions, wordCount } from "@/content/demo/writing";
import { WritingDemo } from "@/components/demo/writing-demo";
import { PublicBreadcrumb, PublicPageHeader, PublicPageShell, PublicSkillBadge } from "@/components/public/page-shell";

export async function generateMetadata(): Promise<Metadata> {
  return buildPublicPageMetadata({
    title: "Writing Task 2 · Bài chấm mẫu",
    description:
      "Bài chấm mẫu IELTS Writing Task 2 minh họa cách trợ lý Onie chấm điểm theo 4 tiêu chí và gạch chân sửa lỗi trực tiếp.",
    pathname: "/demo/writing",
    noindex: true,
  });
}

export default async function WritingDemoPage({ searchParams }: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  if (!demoEnabled()) notFound();
  const [locale, user, { from }] = await Promise.all([getLocale(), getCurrentUser(), searchParams]);
  const en = locale === "en";
  const placement = from === "home" || from === "pricing" ? from : "direct";
  return (
    <PublicPageShell pattern="workspace" tight>
      <PublicBreadcrumb
        items={[
          { label: en ? "Home" : "Trang chủ", href: "/" },
          { label: "Writing", href: "/writing" },
          { label: en ? "Sample assessment" : "Bài chấm mẫu" },
        ]}
      />
      <PublicPageHeader
        meta={
          <>
            <PublicSkillBadge skill="writing" />
            <span className="text-xs font-medium text-slate-600 tabular-nums dark:text-slate-300">
              Task 2 · {wordCount} {en ? "words" : "từ"} · {en ? "No credits used" : "Không trừ lượt chấm"}
            </span>
          </>
        }
        title={en ? "Sample assessment: Young people and exercise" : "Bài chấm mẫu về thói quen vận động của giới trẻ"}
        description={
          en
            ? "Sample walkthrough showing how Onie AI scores Task 2 across all 4 IELTS criteria and highlights edits inline (no credits used). Reference band applies to Task 2 only."
            : "Bài chấm mẫu minh họa cách trợ lý AI Onie chấm điểm theo 4 tiêu chí và gạch chân sửa lỗi trực tiếp (không trừ lượt chấm). Điểm tham khảo chỉ áp dụng cho Task 2."
        }
        headingClassName="ht-tests-h1 text-2xl sm:text-3xl font-bold"
      />
      <WritingDemo en={en} placement={placement} prompt={prompt} essay={essay} feedback={getFeedback(en)}
        notes={getNotes(en)} revisions={revisions} member={!!user?.isPremium}
        free={FREE_LIMITS.writing_eval.limit} />
    </PublicPageShell>
  );
}
