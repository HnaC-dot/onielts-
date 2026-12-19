"use client";

import { useEffect } from "react";
import { trackViewTest } from "@/lib/analytics";

export function ViewTestBeacon({
  testSlug,
  skill,
}: {
  testSlug: string;
  skill: "reading" | "listening" | "writing" | "speaking";
}) {
  useEffect(() => {
    return trackViewTest({ testSlug, skill });
  }, [testSlug, skill]);

  return null;
}
