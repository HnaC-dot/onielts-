"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { buttonVariants } from "./ui/button";
import { cn } from "@/lib/utils";

export function PremiumTextLink({ label }: { label: string }) {
  return (
    <Link href="/pricing" id="hero-premium-cta"
      onClick={() => trackEvent("home_cta_click", { destination: "premium", position: 3 })}
      className="ml-1 inline-block font-semibold text-emerald-800 underline underline-offset-4 dark:text-emerald-300">
      {label}
    </Link>
  );
}

type Action = { label: string; href: string };

export function HomeActions({ primary, secondary }: { primary: Action; secondary: Action }) {
  return (
    <div className="grid gap-2.5 pt-1 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
      {[primary, secondary].map(({ href, label }, index) => {
        const destination = href === "/demo/writing?from=home" ? "writing_demo" : href === "/pricing" ? "premium" : href === "/tests" ? "tests"
          : href === "/writing" ? "writing" : "custom";
        return label && (
          <Link key={index} href={href} prefetch={destination === "writing_demo" ? false : null}
            id={destination === "premium" ? "hero-premium-cta" : destination === "tests" ? "hero-free-test-cta" : `hero-action-${index}`}
            onClick={() => trackEvent("home_cta_click", { destination, position: index + 1 })}
            className={cn(buttonVariants({ size: "lg", variant: index ? "outline" : "default" }),
              "h-auto min-h-12 whitespace-normal py-2 text-center",
              destination === "premium" && index === 1 && "border-emerald-600 text-emerald-800 dark:text-emerald-300")}
          >
            {label}
            {index === 0 && <ArrowRight aria-hidden className="size-4 shrink-0" />}
          </Link>
        );
      })}
    </div>
  );
}
