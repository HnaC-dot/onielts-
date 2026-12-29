import React from "react";
import { getLocale } from "next-intl/server";
import { getConversationTopics } from "@/lib/db";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { ConversationsClient } from "@/components/conversations-client";
import { PublicBreadcrumb, PublicPageHeader, PublicPageShell } from "@/components/public/page-shell";

export async function generateMetadata() {
  const topics = await getConversationTopics(false);
  const topicText =
    topics.length > 0 ? `qua ${topics.length} chủ đề thực tế` : "qua các tình huống thực tế";
  const meta = await buildPublicPageMetadata({
    title: "Luyện IELTS Speaking qua hội thoại với Onie",
    description: `Thực hành giao tiếp và phản xạ Speaking IELTS ${topicText} có đầu vào/đầu ra giọng nói và gợi ý nâng cấp câu trả lời từng lượt.`,
    pathname: "/conversations",
    type: "website",
  });
  return topics.length === 0 ? { ...meta, robots: { index: false, follow: true } } : meta;
}

export default async function ConversationsPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string }>;
}) {
  const [locale, params, topics] = await Promise.all([
    getLocale(),
    searchParams,
    getConversationTopics(false),
  ]);
  const isEn = locale === "en";

  return (
    <PublicPageShell pattern="workspace">
      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "Speaking" : "Speaking", href: "/speaking" },
          { label: isEn ? "Role-play with Onie" : "Hội thoại cùng Onie" },
        ]}
      />
      <PublicPageHeader
        title={isEn ? "Role-play with Onie" : "Luyện hội thoại IELTS cùng Onie"}
        description={
          isEn
            ? "Build speaking fluency with voice-enabled IELTS role-plays, instant coaching tips, and Band 8 reply suggestions."
            : "Rèn phản xạ nói tiếng Anh tự nhiên với đầu vào/ra giọng nói, nhận xét tức thì và gợi ý câu trả lời chuẩn Band 8."
        }
        headingClassName="ht-pages-h1 text-2xl sm:text-3xl font-bold"
      />

      <ConversationsClient topics={topics} initialTopicSlug={params.topic} />
    </PublicPageShell>
  );
}
