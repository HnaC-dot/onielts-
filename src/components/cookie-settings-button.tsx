"use client";

import React from "react";
import { Cookie } from "lucide-react";
import { openCookieSettingsModal } from "@/lib/cookie-consent";

export function CookieSettingsButton({ isEn }: { isEn: boolean }) {
  return (
    <button
      type="button"
      onClick={openCookieSettingsModal}
      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 underline-offset-4 hover:text-emerald-700 hover:underline dark:text-slate-400 dark:hover:text-emerald-400 cursor-pointer"
    >
      <Cookie className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{isEn ? "Cookie Settings" : "Cài đặt cookie"}</span>
    </button>
  );
}
