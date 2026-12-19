import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { getUserMistakeNotebook } from "@/lib/mistake-notebook-server";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { MistakeNotebookClient } from "@/components/mistake-notebook-client";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return buildPublicPageMetadata({
    title: "Sổ tay lỗi sai & Ôn lại câu từng sai IELTS",
    description:
      "Tự động tổng hợp các câu làm sai ở IELTS Reading và Listening để luyện lại cho đến khi thuộc hoàn toàn.",
    pathname: "/mistakes",
    type: "website",
    noindex: true,
  });
}

export default async function MistakeNotebookPage() {
  const [locale, user] = await Promise.all([getLocale(), getCurrentUser()]);
  const isEn = locale === "en";

  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <Card className="p-8 space-y-4">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {isEn
              ? "Sign in to open your Mistake Notebook"
              : "Đăng nhập để mở Sổ tay lỗi sai của bạn"}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isEn
              ? "Every Reading and Listening mistake you make is automatically saved so you can re-drill until mastered."
              : "Mọi câu làm sai trong Reading & Listening đều được tự động lưu riêng tư để bạn luyện lại đến khi thuộc hẳn."}
          </p>
          <Link
            href="/auth?next=/mistakes"
            className={buttonVariants({ className: "min-h-11 w-full sm:w-auto whitespace-normal" })}
          >
            {isEn ? "Sign in" : "Đăng nhập ngay"}
          </Link>
        </Card>
      </div>
    );
  }

  const initialData = await getUserMistakeNotebook(user.id);
  return <MistakeNotebookClient initialData={initialData} isEn={isEn} />;
}
