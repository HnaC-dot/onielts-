"use client";

import Link from "next/link";
import { ArrowRight, FileSearch } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { buttonVariants } from "./ui/button";
import styles from "./home/home.module.css";

type Action = { label: string; href: string };

export function HomeActions({ primary, secondary }: { primary: Action; secondary: Action }) {
  return (
    <div className={styles.actions}>
      {[primary, secondary].map(({ href, label }, index) => {
        const destination = href === "/demo/writing?from=home" ? "writing_demo" : href === "/pricing" ? "premium" : href === "/tests" ? "tests"
          : href === "/writing" ? "writing" : "custom";
        const isPrimary = index === 0;
        return label && (
          <Link key={index} href={href} prefetch={destination === "writing_demo" ? false : null}
            id={destination === "premium" ? "hero-premium-cta" : destination === "tests" ? "hero-free-test-cta" : `hero-action-${index}`}
            onClick={() => trackEvent("home_cta_click", { destination, position: index + 1 })}
            className={buttonVariants({ size: "lg", variant: isPrimary ? "default" : "ghost" })}
          >
            {destination === "writing_demo" && <FileSearch aria-hidden className="size-5 shrink-0" />}
            <span>{label}</span>
            {isPrimary && <ArrowRight aria-hidden className="size-4 shrink-0" />}
          </Link>
        );
      })}
    </div>
  );
}
