import React from 'react';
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
    description: `Luyện thi ${test.title} (${test.source}) đầy đủ Part 1–3: nghe câu hỏi TTS, thu âm trực tiếp, chấm phát âm từng từ IPA, chấm 5 tiêu chí và nâng cấp bài nói.`,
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

  return <SpeakingTestWorkspace key={test.slug} test={test} />;
}
