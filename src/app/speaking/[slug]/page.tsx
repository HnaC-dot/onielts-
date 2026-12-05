import React from 'react';
import { SPEAKING_PILOT_SLUG } from '@/lib/speaking-pilot';
import { notFound } from 'next/navigation';
import { buildPublicPageMetadata } from '@/lib/seo-server';
import { getSpeakingTestBySlug } from '@/lib/speaking-catalog';
import { SpeakingTestWorkspace } from '@/components/speaking/SpeakingTestWorkspace';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const test = await getSpeakingTestBySlug(slug);
  if (!test) notFound();

  return buildPublicPageMetadata({
    title: `${test.title} — Luyện thi IELTS Speaking`,
    description: slug === SPEAKING_PILOT_SLUG
      ? `Luyện ${test.title} đầy đủ ba Part với giọng đọc Anh-Anh và phản hồi về cách diễn đạt khi nộp bài.`
      : `Luyện thi ${test.title} (${test.source}) đầy đủ Part 1–3: nghe câu hỏi, thu âm trực tiếp và luyện nâng cấp bài nói.`,
    pathname: `/speaking/${test.slug}`,
    type: 'website',
  });
}

export default async function SpeakingTestPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const test = await getSpeakingTestBySlug(slug);
  if (!test) notFound();

  return (
    <SpeakingTestWorkspace
      key={test.slug}
      test={test}
      pilotFeedbackEnabled={slug === SPEAKING_PILOT_SLUG && Boolean(process.env.GROQ_API_KEY)}
    />
  );
}
