import React from "react";
import type { WritingExam } from "@/lib/writing-exam-schema";
import { AnnotationSurface } from "@/components/exam/annotation-surface";
import { Card } from "@/components/ui/card";

export function WritingExamPrompts({ exam, slug, title, isEn }: {
  exam: WritingExam;
  slug: string;
  title: string;
  isEn: boolean;
}) {
  return (
    <div className="grid gap-4">
      {exam.tasks.map((task) => (
        <Card key={task.partNumber} className="space-y-4 p-5 sm:p-6">
          <h2 className="text-xl font-semibold" id={`writing-task-${task.partNumber}`}>Task {task.partNumber}</h2>
          <AnnotationSurface contextId={`writing:${slug}:task-${task.partNumber}`} source={`${title} · Task ${task.partNumber}`}>
            <div className="space-y-3 leading-relaxed">
              <p className="text-sm text-slate-600 dark:text-slate-400">{task.announcement}</p>
              {task.promptParagraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
            </div>
          </AnnotationSurface>
          {task.imageUrl && (
            <figure className="space-y-2">
              {/* The uploaded diagram can be hosted on any authorized HTTPS source. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={task.imageUrl} alt={task.imageAlt?.trim() || `${title} — Task ${task.partNumber} visual`} className="mx-auto h-auto max-w-full rounded-lg bg-white" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
              {task.imageDescription && <figcaption className="text-sm text-slate-600 dark:text-slate-400">{task.imageDescription}</figcaption>}
            </figure>
          )}
          {task.samples.map((sample) => (
            <details key={sample.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <summary className="cursor-pointer font-medium">
                {sample.title ?? (isEn ? "Sample response" : "Bài mẫu")} · Band {sample.band.toFixed(1)}
              </summary>
              <div className="mt-3 space-y-3 leading-relaxed">
                {sample.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                <p className="text-sm text-slate-600 dark:text-slate-400">{sample.wordCount} {isEn ? "words" : "từ"}</p>
                {Boolean(sample.keyVocabulary?.length) && <p>{sample.keyVocabulary?.join(", ")}</p>}
              </div>
            </details>
          ))}
        </Card>
      ))}
    </div>
  );
}
