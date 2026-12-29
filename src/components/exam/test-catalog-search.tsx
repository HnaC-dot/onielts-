"use client";

import React, { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { publicPageStyles as ps } from "@/components/public/page-shell";

export interface SearchableCatalogItem {
  id: string;
  searchText: string;
}

export function CatalogQuickSearch({
  totalCount,
  isEn,
  query,
  onQueryChange,
  placeholder,
  shownCount,
}: {
  totalCount: number;
  shownCount: number;
  isEn: boolean;
  query: string;
  onQueryChange: (next: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className={ps.searchField}>
        <Search className={ps.searchIcon} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={
            placeholder ??
            (isEn
              ? "Quick search by test title, topic, or Cambridge book..."
              : "Tìm nhanh theo tên đề, chủ đề hoặc bộ sách (Cambridge, Forecast)...")
          }
          aria-label={isEn ? "Search tests" : "Tìm kiếm đề thi"}
          className={ps.searchInput}
        />
        {query.trim().length > 0 && (
          <button
            type="button"
            onClick={() => onQueryChange("")}
            aria-label={isEn ? "Clear search" : "Xóa từ khóa tìm kiếm"}
            className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <p className="shrink-0 text-xs font-medium text-slate-600 tabular-nums dark:text-slate-400">
        {query.trim()
          ? isEn
            ? `${shownCount} of ${totalCount} tests on this page`
            : `${shownCount} / ${totalCount} đề trong trang`
          : isEn
          ? `${totalCount} ${totalCount === 1 ? "test" : "tests"}`
          : `${totalCount} đề`}
      </p>
    </div>
  );
}

export function useCatalogFilter<T extends SearchableCatalogItem>(items: T[]) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.searchText.toLowerCase().includes(q));
  }, [items, query]);
  return { query, setQuery, filtered };
}
