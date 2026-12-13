"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { trackEvent } from "@/lib/analytics";

export type Placement = "home" | "pricing" | "direct";
export const demoParams = (placement: Placement) => ({
  placement, skill: "writing", sample_version: "exercise_v1", variant: "sample",
});

// Count at most one view after a continuous second at least half visible.
export function DemoImpression({ placement, children }: {
  placement: Placement; children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    let timer: number | undefined;
    let visible = false;
    const sync = () => {
      window.clearTimeout(timer);
      if (visible && !document.hidden) {
        timer = window.setTimeout(() => {
          trackEvent("demo_impression", demoParams(placement));
          cleanup();
        }, 1000);
      }
    };
    const observer = new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].intersectionRatio >= 0.5;
      sync();
    }, { threshold: 0.5 });
    function cleanup() {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", sync);
      observer.disconnect();
    }
    document.addEventListener("visibilitychange", sync);
    observer.observe(node);
    return cleanup;
  }, [placement]);
  return <div ref={ref}>{children}</div>;
}
