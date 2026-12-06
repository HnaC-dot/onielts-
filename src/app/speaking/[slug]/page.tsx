import React from 'react';
import { SPEAKING_PILOT_SLUG } from '@/lib/speaking-pilot';
import { notFound } from 'next/navigation';
import { buildPublicPageMetadata } from '@/lib/seo-server';
import { buildExamReturnPath, requireExamAuth } from '@/lib/exam-auth';
import { getSpeakingTestBySlug } from '@/lib/speaking-catalog';
import type { SpeakingPartNumber } from '@/lib/speaking.types';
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

function parsePracticePart(
  mode?: string,
  part?: string
): SpeakingPartNumber | null {
  if (part === '1') return 1;
  if (part === '2') return 2;
  if (part === '3') return 3;
  if (mode === 'part') return 1;
  return null;
}

export default async function SpeakingTestPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ mode?: string; part?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const test = await getSpeakingTestBySlug(slug);
  if (!test) notFound();

  const initialPracticePart = parsePracticePart(query.mode, query.part);

  await requireExamAuth(
    buildExamReturnPath(`/speaking/${test.slug}`, {
      mode: query.mode,
      part: query.part,
    })
  );

  return (
    <SpeakingTestWorkspace
      key={`${test.slug}-${initialPracticePart ?? 'full'}`}
      test={test}
      initialPracticePart={initialPracticePart}
      pilotFeedbackEnabled={slug === SPEAKING_PILOT_SLUG && Boolean(process.env.GROQ_API_KEY)}
    />
  );
}
