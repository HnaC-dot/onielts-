import React from 'react';
import { getWritingTestBySlug } from '@/lib/writing-service';
import { buildPublicPageMetadata } from '@/lib/seo-server';
import { WritingTestWorkspace } from '@/components/writing/WritingTestWorkspace';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const test = await getWritingTestBySlug(slug);

  return buildPublicPageMetadata({
    title: `${test.title} — Luyện thi IELTS Writing`,
    description: `Làm bài ${test.title} (${test.source}) theo giao diện Computer-Delivered IELTS, chấm điểm 4 tiêu chí và so sánh bản sửa bài trực quan.`,
    pathname: `/writing/${test.slug}`,
    type: 'website',
  });
}

export default async function WritingTestPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const test = await getWritingTestBySlug(slug);

  return <WritingTestWorkspace test={test} />;
}
