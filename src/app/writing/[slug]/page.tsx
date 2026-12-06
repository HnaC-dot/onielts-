import React from 'react';
import { notFound } from 'next/navigation';
import { getWritingTestBySlug } from '@/lib/writing-catalog';
import { buildPublicPageMetadata } from '@/lib/seo-server';
import { buildExamReturnPath, requireExamAuth } from '@/lib/exam-auth';
import { WritingTestWorkspace } from '@/components/writing/WritingTestWorkspace';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const test = await getWritingTestBySlug(slug);
  if (!test) notFound();

  return buildPublicPageMetadata({
    title: `${test.title} — Luyện thi IELTS Writing`,
    description: `Làm bài ${test.title} (${test.source}) với đủ Task 1, Task 2 và ảnh biểu đồ trong phòng thi IELTS trên máy tính.`,
    pathname: `/writing/${test.slug}`,
    type: 'website',
  });
}

export default async function WritingTestPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ part?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const test = await getWritingTestBySlug(slug);
  if (!test) notFound();
  const initialPart: 1 | 2 = query.part === '2' ? 2 : 1;

  await requireExamAuth(
    buildExamReturnPath(`/writing/${test.slug}`, {
      part: query.part === '2' ? '2' : undefined,
    })
  );

  return <WritingTestWorkspace test={test} initialPart={initialPart} />;
}
