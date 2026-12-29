import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { getPronunciationSounds } from "@/lib/db";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PublicBreadcrumb, PublicPageHeader, PublicPageShell } from "@/components/public/page-shell";

export async function generateMetadata() {
  const sounds = await getPronunciationSounds(false);
  const meta = await buildPublicPageMetadata({
    title:
      sounds.length > 0
        ? `Luyện phát âm tiếng Anh chuẩn bảng IPA (${sounds.length} âm)`
        : "Luyện phát âm tiếng Anh chuẩn bảng IPA",
    description:
      sounds.length > 0
        ? `Bảng ký hiệu ngữ âm IPA gồm ${sounds.length} nguyên âm đơn, nguyên âm đôi và phụ âm kèm hướng dẫn khẩu hình, mẹo sửa lỗi người Việt và nhận điểm phát âm tham khảo từ Onie.`
        : "Bảng ký hiệu ngữ âm IPA với nguyên âm đơn, nguyên âm đôi và phụ âm kèm hướng dẫn khẩu hình, mẹo sửa lỗi người Việt và nhận điểm phát âm tham khảo từ Onie.",
    pathname: "/pronunciation",
    type: "website",
  });
  return sounds.length === 0 ? { ...meta, robots: { index: false, follow: true } } : meta;
}

export default async function PronunciationIndexPage() {
  const [locale, allSounds] = await Promise.all([
    getLocale(),
    getPronunciationSounds(),
  ]);
  const isEn = locale === "en";

  const groups = [
    { id: "vowel", label: isEn ? "Single Vowels (Monophthongs)" : "Nguyên âm đơn (Vowels)" },
    { id: "diphthong", label: isEn ? "Diphthongs" : "Nguyên âm đôi (Diphthongs)" },
    { id: "consonant", label: isEn ? "Key Consonants for Vietnamese Learners" : "Phụ âm trọng tâm cho người Việt" },
  ] as const;

  return (
    <PublicPageShell pattern="catalog">
      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "IPA Pronunciation" : "Phát âm IPA" },
        ]}
      />
      <PublicPageHeader
        title={isEn ? "Interactive IPA Pronunciation Chart" : "Bảng luyện phát âm chuẩn IPA"}
        description={
          isEn
            ? "Select any IPA sound to view mouth placement, Vietnamese learner tips, audio examples, and feedback from Onie."
            : "Chọn từng âm IPA để xem khẩu hình, mẹo khắc phục lỗi phát âm người Việt, nghe từ mẫu và ghi âm chấm điểm tham khảo."
        }
        headingClassName="ht-pages-h1 text-2xl sm:text-3xl font-bold"
      />

      {allSounds.length === 0 ? (
        <Card className="p-8 text-center space-y-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {isEn
              ? "IPA pronunciation lessons are being updated"
              : "Bảng phát âm IPA đang được cập nhật"}
          </h2>
          <p className="mx-auto max-w-md text-sm text-slate-600 dark:text-slate-400">
            {isEn
              ? "No IPA sound lessons are published yet. Practise IELTS Speaking with pronunciation feedback or listen to authentic IELTS audio in the meantime."
              : "Hiện chưa có bài học âm IPA nào được xuất bản. Bạn có thể luyện nói trực tiếp trong phòng thi IELTS Speaking hoặc luyện nghe IELTS trong lúc chờ cập nhật."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link href="/speaking">
              <Button>{isEn ? "Practise IELTS Speaking" : "Luyện IELTS Speaking"}</Button>
            </Link>
            <Link href="/tests/listening">
              <Button variant="outline">{isEn ? "IELTS Listening Tests" : "Kho đề Listening"}</Button>
            </Link>
          </div>
        </Card>
      ) : (
        groups.map((g) => {
          const sounds = allSounds.filter((s) => s.category === g.id);
          if (sounds.length === 0) return null;
          return (
            <section key={g.id} className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">{g.label}</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {sounds.map((s) => (
                  <Link key={s.slug} href={`/pronunciation/${s.slug}`}>
                    <Card className="h-full p-5 transition hover:border-rose-400 dark:hover:border-rose-700">
                      <div className="flex items-center justify-between">
                        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-xl font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                          {s.symbol}
                        </span>
                        <Badge variant="secondary" className="tabular-nums">{s.examples.length} {isEn ? "words" : "từ"}</Badge>
                      </div>
                      <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                        {isEn ? s.title_en : s.title_vi}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {s.examples.map((e) => e.word).slice(0, 3).join(", ")}
                      </p>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          );
        })
      )}
    </PublicPageShell>
  );
}
