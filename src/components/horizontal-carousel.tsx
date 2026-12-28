"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./home/home.module.css";

interface HorizontalCarouselSectionProps {
  title: string;
  subtitle: string;
  viewAllHref: string;
  viewAllLabel: string;
  titleSize?: "" | "lg" | "xl";
  children: ReactNode;
  en: boolean;
  compact?: boolean;
}

export function HorizontalCarouselSection({
  title, subtitle, viewAllHref, viewAllLabel, titleSize, children, en, compact,
}: HorizontalCarouselSectionProps) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const [edges, setEdges] = useState({ start: true, end: true });
  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    const measure = () => {
      const start = list.scrollLeft < 1;
      const end = list.scrollLeft + list.clientWidth >= list.scrollWidth - 1;
      setEdges(prev => prev.start === start && prev.end === end ? prev : { start, end });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    list.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", measure);
    };
  }, [children]);

  function move(direction: number) {
    const list = ref.current;
    if (!list) return;
    const [first, second] = list.children;
    if (!second) return;
    const step = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
    list.scrollBy({ left: step * direction, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  return (
    <section className={cn(styles.wrap, styles.section)} aria-labelledby={id}>
      <div className={styles.heading}>
        <div>
          <h2 id={id} className="ht-home-h2" data-title-size={titleSize || undefined}>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className={styles.controls}>
          <Link href={viewAllHref} className={styles.more}>
            {viewAllLabel} <ChevronRight aria-hidden className="size-4 shrink-0" />
          </Link>
          {!(edges.start && edges.end) && (
            <div className="flex gap-1">
              <button type="button" aria-label={en ? "Previous item" : "Mục trước"} aria-controls={id + "-list"}
                aria-disabled={edges.start} onClick={() => !edges.start && move(-1)}>
                <ChevronLeft className="size-5" aria-hidden />
              </button>
              <button type="button" aria-label={en ? "Next item" : "Mục tiếp theo"} aria-controls={id + "-list"}
                aria-disabled={edges.end} onClick={() => !edges.end && move(1)}>
                <ChevronRight className="size-5" aria-hidden />
              </button>
            </div>
          )}
        </div>
      </div>
      <div id={id + "-list"} ref={ref} className={cn(styles.rail, compact && styles.compact, "no-scrollbar")}>
        {children}
      </div>
    </section>
  );
}
