import React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

export const CATALOG_PAGE_SIZE = 24;

export function parsePageParam(raw?: string | string[]): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !/^\d+$/.test(value.trim())) return 1;
  const parsed = Number.parseInt(value.trim(), 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

export function paginateItems<T>(
  items: T[],
  requestedPage: number,
  pageSize = CATALOG_PAGE_SIZE
): {
  pageItems: T[];
  currentPage: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
} {
  const safePageSize = Math.max(1, pageSize);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const currentPage = Math.min(Math.max(1, requestedPage), totalPages);
  const startOffset = (currentPage - 1) * safePageSize;
  const pageItems = items.slice(startOffset, startOffset + safePageSize);
  const startIndex = totalItems === 0 ? 0 : startOffset + 1;
  const endIndex = startOffset + pageItems.length;

  return {
    pageItems,
    currentPage,
    totalPages,
    totalItems,
    startIndex,
    endIndex,
  };
}

export function buildPaginatedHref(
  basePath: string,
  params: Record<string, string | number | undefined>,
  page: number
): string {
  const query = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== "" && val !== "all") {
      query.set(key, String(val));
    }
  }
  if (page > 1) {
    query.set("page", String(page));
  }
  const qs = query.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

function getVisiblePageNumbers(currentPage: number, totalPages: number): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const windowStart = Math.max(2, currentPage - 1);
  const windowEnd = Math.min(totalPages - 1, currentPage + 1);

  if (windowStart > 2) pages.push("ellipsis");
  for (let p = windowStart; p <= windowEnd; p += 1) {
    pages.push(p);
  }
  if (windowEnd < totalPages - 1) pages.push("ellipsis");
  pages.push(totalPages);
  return pages;
}

export interface CatalogPaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  basePath: string;
  queryParams?: Record<string, string | number | undefined>;
  isEn?: boolean;
}

export function CatalogPagination({
  currentPage,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  basePath,
  queryParams = {},
  isEn = false,
}: CatalogPaginationProps) {
  if (totalItems === 0 || totalPages <= 1) return null;

  const pageNumbers = getVisiblePageNumbers(currentPage, totalPages);
  const prevHref = buildPaginatedHref(basePath, queryParams, currentPage - 1);
  const nextHref = buildPaginatedHref(basePath, queryParams, currentPage + 1);

  const btnBase =
    "inline-flex min-h-11 min-w-11 sm:min-h-10 sm:min-w-10 items-center justify-center rounded-xl border px-3 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-emerald-700";

  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 pt-6 sm:flex-row dark:border-slate-800">
      <p className="text-xs font-medium text-slate-600 tabular-nums dark:text-slate-400">
        {isEn
          ? `Showing ${startIndex}–${endIndex} of ${totalItems} tests · Page ${currentPage}/${totalPages}`
          : `Hiển thị ${startIndex}–${endIndex} / ${totalItems} đề · Trang ${currentPage}/${totalPages}`}
      </p>

      <nav
        aria-label={isEn ? "Pagination" : "Phân trang danh sách đề"}
        className="flex flex-wrap items-center justify-center gap-1.5"
      >
        {currentPage > 1 ? (
          <Link
            href={prevHref}
            rel="prev"
            aria-label={isEn ? "Previous" : "Trang trước"}
            className={`${btnBase} gap-1 border-slate-200 bg-white text-slate-700 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200`}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{isEn ? "Previous" : "Trang trước"}</span>
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className={`${btnBase} gap-1 border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-600`}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{isEn ? "Previous" : "Trang trước"}</span>
          </span>
        )}

        {pageNumbers.map((entry, idx) =>
          entry === "ellipsis" ? (
            <span
              key={`ellipsis-${idx}`}
              aria-hidden="true"
              className="hidden sm:inline px-1.5 text-sm font-semibold text-slate-400 dark:text-slate-500"
            >
              …
            </span>
          ) : entry === currentPage ? (
            <span
              key={entry}
              aria-current="page"
              className={`${btnBase} border-emerald-700 bg-emerald-700 text-white`}
            >
              {entry}
            </span>
          ) : (
            <Link
              key={entry}
              href={buildPaginatedHref(basePath, queryParams, entry)}
              className={`${btnBase} ${Math.abs(entry - currentPage) > 1 ? "max-sm:hidden" : ""} border-slate-200 bg-white text-slate-700 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200`}
            >
              {entry}
            </Link>
          )
        )}

        {currentPage < totalPages ? (
          <Link
            href={nextHref}
            rel="next"
            aria-label={isEn ? "Next" : "Trang sau"}
            className={`${btnBase} gap-1 border-slate-200 bg-white text-slate-700 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200`}
          >
            <span className="hidden sm:inline">{isEn ? "Next" : "Trang sau"}</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className={`${btnBase} gap-1 border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-600`}
          >
            <span className="hidden sm:inline">{isEn ? "Next" : "Trang sau"}</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
      </nav>
    </div>
  );
}
