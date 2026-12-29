import React from "react";
import Link from "next/link";
import { BookOpen, Headphones, Mic, PenTool } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./page-shell.module.css";

export type PublicSkill = "reading" | "listening" | "writing" | "speaking";

export const PUBLIC_SKILL_META: Record<
  PublicSkill,
  {
    label: string;
    icon: typeof BookOpen;
    badgeCls: string;
    accentTextCls: string;
    softSurfaceCls: string;
    borderHoverCls: string;
  }
> = {
  reading: {
    label: "Reading",
    icon: BookOpen,
    badgeCls:
      "border-emerald-200/80 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300",
    accentTextCls: "text-emerald-700 dark:text-emerald-400",
    softSurfaceCls: "bg-emerald-50/60 dark:bg-emerald-950/30",
    borderHoverCls: "hover:border-emerald-400 dark:hover:border-emerald-700",
  },
  listening: {
    label: "Listening",
    icon: Headphones,
    badgeCls:
      "border-sky-200/80 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/60 dark:text-sky-300",
    accentTextCls: "text-sky-700 dark:text-sky-400",
    softSurfaceCls: "bg-sky-50/60 dark:bg-sky-950/30",
    borderHoverCls: "hover:border-sky-400 dark:hover:border-sky-700",
  },
  writing: {
    label: "Writing",
    icon: PenTool,
    badgeCls:
      "border-amber-200/80 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-300",
    accentTextCls: "text-amber-700 dark:text-amber-400",
    softSurfaceCls: "bg-amber-50/60 dark:bg-amber-950/30",
    borderHoverCls: "hover:border-amber-400 dark:hover:border-amber-700",
  },
  speaking: {
    label: "Speaking",
    icon: Mic,
    badgeCls:
      "border-rose-200/80 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300",
    accentTextCls: "text-rose-700 dark:text-rose-400",
    softSurfaceCls: "bg-rose-50/60 dark:bg-rose-950/30",
    borderHoverCls: "hover:border-rose-400 dark:hover:border-rose-700",
  },
};

export function PublicSkillBadge({
  skill,
  className,
}: {
  skill: PublicSkill;
  className?: string;
}) {
  const meta = PUBLIC_SKILL_META[skill];
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        meta.badgeCls,
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

export function PublicPageShell({
  width = "default",
  pattern = "catalog",
  tight = false,
  className,
  children,
}: {
  width?: "default" | "medium" | "narrow" | "wide";
  pattern?: "catalog" | "workspace" | "editorial";
  tight?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const widthCls =
    width === "medium"
      ? styles.medium
      : width === "narrow"
      ? styles.narrow
      : width === "wide"
      ? styles.wide
      : "";

  return (
    <div
      data-page-pattern={pattern}
      className={cn(
        styles.page,
        widthCls,
        tight ? styles.stackTight : styles.stack,
        className
      )}
    >
      {children}
    </div>
  );
}

export function PublicBreadcrumb({
  items,
  ariaLabel = "Breadcrumb",
}: {
  items: Array<{ label: string; href?: string }>;
  ariaLabel?: string;
}) {
  return (
    <nav aria-label={ariaLabel} className={styles.breadcrumb}>
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <React.Fragment key={`${item.label}-${idx}`}>
            {idx > 0 && <span aria-hidden="true">/</span>}
            {item.href && !isLast ? (
              <Link href={item.href} prefetch={false}>
                {item.label}
              </Link>
            ) : (
              <span
                aria-current={isLast ? "page" : undefined}
                className={isLast ? styles.breadcrumbCurrent : undefined}
              >
                {item.label}
              </span>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}

export function PublicPageHeader({
  title,
  description,
  headingClassName = "ht-pages-h1 text-2xl sm:text-3xl font-bold",
  actions,
  meta,
  borderless = false,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  headingClassName?: string;
  actions?: React.ReactNode;
  meta?: React.ReactNode;
  borderless?: boolean;
  className?: string;
}) {
  return (
    <header
      className={cn(
        styles.header,
        borderless && styles.headerBorderless,
        className
      )}
    >
      <div className={styles.headerBody}>
        {meta && <div className="mb-2 flex flex-wrap items-center gap-2">{meta}</div>}
        <h1 className={cn(styles.title, headingClassName)}>{title}</h1>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {actions && <div className={styles.headerActions}>{actions}</div>}
    </header>
  );
}

export function PublicFilterPill({
  href,
  label,
  count,
  active,
  prefetch = false,
}: {
  href: string;
  label: string;
  count?: number;
  active?: boolean;
  prefetch?: boolean;
}) {
  return (
    <Link
      href={href}
      rel={href.includes("?") ? "nofollow" : undefined}
      prefetch={prefetch}
      aria-current={active ? "page" : undefined}
      className={cn(styles.pill, active && styles.pillActive)}
    >
      <span>{label}</span>
      {count !== undefined && <span className={styles.pillCount}>({count})</span>}
    </Link>
  );
}

export { styles as publicPageStyles };
