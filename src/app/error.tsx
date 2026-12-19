"use client";

import React from "react";
import { RouteErrorCard } from "@/components/route-state-ui";

export default function GlobalError({
  error,
  reset,
  retry,
}: {
  error: unknown;
  reset: () => void;
  retry?: () => void;
}) {
  return <RouteErrorCard error={error} reset={reset} retry={retry} />;
}
