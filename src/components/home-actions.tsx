"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { buttonVariants } from "./ui/button";
import { cn } from "@/lib/utils";

type Action = { label: string; href: string };

export function HomeActions({ primary, secondary }: { primary: Action; secondary: Action }) {
  return (
    <div className="grid gap-2.5 pt-1 sm:flex sm:flex-wrap sm:items-center sm:gap-3.5">
      {[primary, secondary].map(({ href, label }, index) => {
        const destination = href === "/demo/writing?from=home" ? "writing_demo" : href === "/pricing" ? "premium" : href === "/tests" ? "tests"
          : href === "/writing" ? "writing" : "custom";
        const isPrimary = index === 0;
        return label && (
          <Link key={index} href={href} prefetch={destination === "writing_demo" ? false : null}
            id={destination === "premium" ? "hero-premium-cta" : destination === "tests" ? "hero-free-test-cta" : `hero-action-${index}`}
            onClick={() => trackEvent("home_cta_click", { destination, position: index + 1 })}
            className={cn(
              buttonVariants({ size: "lg", variant: isPrimary ? "default" : "ghost" }),
              "h-auto min-h-12 whitespace-normal text-center",
              isPrimary
                ? "px-7 py-3 text-base font-bold shadow-md shadow-emerald-900/15"
                : "px-4 py-2.5 text-sm sm:text-base font-semibold text-slate-700 underline decoration-slate-300 underline-offset-4 hover:bg-slate-100 hover:text-emerald-800 hover:decoration-emerald-600 dark:text-slate-200 dark:decoration-slate-600 dark:hover:bg-slate-800 dark:hover:text-emerald-300",
              destination === "premium" && !isPrimary && "text-emerald-800 decoration-emerald-400 dark:text-emerald-300"
            )}
          >
            {label}
            {isPrimary && <ArrowRight aria-hidden className="size-4 shrink-0" />}
          </Link>
        );
      })}
    </div>
  );
}
