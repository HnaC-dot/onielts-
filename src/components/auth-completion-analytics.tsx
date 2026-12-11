"use client";

import { useEffect } from "react";
import { drainVerifiedAuthAnalytics } from "@/lib/analytics";

export function AuthCompletionAnalytics() {
  useEffect(() => {
    drainVerifiedAuthAnalytics();
    window.addEventListener("onielts:ga-ready", drainVerifiedAuthAnalytics);
    return () => window.removeEventListener("onielts:ga-ready", drainVerifiedAuthAnalytics);
  }, []);
  return null;
}
