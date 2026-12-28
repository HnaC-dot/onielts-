"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, BookOpen, Headphones, Mic, PenTool } from "lucide-react";
import styles from "./home/home.module.css";
import { readResume } from "@/lib/study-resume";
import { trackEvent } from "@/lib/analytics";

export function ResumeStudy({ owner, en, placement }: { owner: string; en: boolean; placement: "home" | "progress" }) {
  const [current, setCurrent] = useState<ReturnType<typeof readResume>>(null);
  useEffect(() => {
    const sync = () => {
      try { setCurrent(readResume(owner, window.localStorage)); }
      catch { setCurrent(null); }
    };
    const frame = requestAnimationFrame(sync);
    window.addEventListener("pageshow", sync);
    window.addEventListener("focus", sync);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pageshow", sync);
      window.removeEventListener("focus", sync);
    };
  }, [owner]);

  if (!current) return null;
  const skill = current.skill.charAt(0).toUpperCase() + current.skill.slice(1);
  const SkillIcon =
    current.skill === "listening"
      ? Headphones
      : current.skill === "writing"
      ? PenTool
      : current.skill === "speaking"
      ? Mic
      : BookOpen;
  return (
    <Link href={current.href} prefetch={false}
      onClick={() => trackEvent("resume_study", { placement, skill: current.skill })}
      className={placement === "home" ? styles.resume : "group flex min-w-0 items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950 hover:border-emerald-500 focus-visible:outline-2 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100"}>
      <SkillIcon aria-hidden className="size-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{en ? "Continue " + skill : "Học tiếp " + skill} · {en ? "Saved on this device" : "Đã lưu trên thiết bị này"}</span>
        <span className="mt-1 block break-words text-base font-bold">{current.title}</span>
      </span>
      <ArrowRight aria-hidden className="size-5 shrink-0" />
    </Link>
  );
}
