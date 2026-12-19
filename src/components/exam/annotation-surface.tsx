"use client";

import { useLocale } from "next-intl";
import { useCallback, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { useAuthOwnerId } from "@/components/auth-hint-context";
import { applyAnnotationsBatch, removeAnnotationById, updateAnnotationById } from "@/lib/exam-annotations";
import type { ExamAnnotationColor, ExamTextAnnotation } from "@/lib/exam-session";
import { AnnotatablePassage } from "./annotatable-passage";

const eventName = "onielts:annotations";
const empty: ExamTextAnnotation[] = [];
function subscribe(listener: () => void) {
  window.addEventListener(eventName, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(eventName, listener);
    window.removeEventListener("storage", listener);
  };
}

export function readAnnotationSnapshot(key: string): ExamTextAnnotation[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) || "null");
    return Array.isArray(value) ? value : empty;
  } catch {
    return empty;
  }
}

export function writeAnnotationSnapshot(key: string, value: ExamTextAnnotation[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(eventName));
  } catch {
    // Browser storage may be disabled or full.
  }
}

export function useAnnotationStorage(key: string) {
  const snapshot = useSyncExternalStore(subscribe, () => {
    try { return window.localStorage.getItem(key); } catch { return null; }
  }, () => null);
  return useMemo(() => {
    try {
      const value = JSON.parse(snapshot || "null");
      return Array.isArray(value) ? value as ExamTextAnnotation[] : empty;
    } catch { return empty; }
  }, [snapshot]);
}

export interface AnnotationControls {
  annotations: ExamTextAnnotation[];
  onAddAnnotations: (annotations: ExamTextAnnotation[]) => void;
  onUpdateAnnotation: (id: string, patch: { color?: ExamAnnotationColor; note?: string | null }) => void;
  onDeleteAnnotation: (id: string) => void;
}

export function AnnotationSurface({ contextId, source, controls, children, richText = true, allowTranslate = true }: {
  contextId: string;
  source: string;
  controls?: AnnotationControls;
  children: ReactNode;
  richText?: boolean;
  allowTranslate?: boolean;
}) {
  const isEn = useLocale() === "en";
  const ownerId = useAuthOwnerId();
  const key = `onielts_annotations_v2:${ownerId}:${contextId}`;
  const local = useAnnotationStorage(key);
  const edit = useCallback((update: (items: ExamTextAnnotation[]) => ExamTextAnnotation[]) => {
    writeAnnotationSnapshot(key, update(readAnnotationSnapshot(key)));
  }, [key]);
  const bindings: AnnotationControls = controls ?? {
    annotations: local,
    onAddAnnotations: (items) => edit((state) => applyAnnotationsBatch(state, items)),
    onUpdateAnnotation: (id, patch) => edit((state) => updateAnnotationById(state, id, patch)),
    onDeleteAnnotation: (id) => edit((state) => removeAnnotationById(state, id)),
  };
  return <AnnotatablePassage key={contextId} sectionId={contextId} source={source} paragraphs={[]}
    isEn={isEn} textSizeClass="" showHint={false} richText={richText} allowTranslate={allowTranslate} {...bindings}>
    {children}
  </AnnotatablePassage>;
}
