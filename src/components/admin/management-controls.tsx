"use client";

import type { ReactNode } from "react";
import { useLocale } from "next-intl";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import styles from "./management.module.css";

export function ListSearch({ value, onChange, label }: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <label className={styles.search}>
      <Search size={18} aria-hidden />
      <input type="search" aria-label={label} placeholder={label} value={value}
        onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

export function EmptyList({ children, filtered, onReset }: {
  children: ReactNode;
  filtered: boolean;
  onReset: () => void;
}) {
  const en = useLocale() === "en";
  return (
    <div className={styles.empty} role="status">
      {filtered ? (
        <>
          <p>{en ? "No matching results." : "Không có kết quả phù hợp."}</p>
          <Button variant="outline" type="button" onClick={onReset}>
            {en ? "Clear filters" : "Xóa bộ lọc"}
          </Button>
        </>
      ) : children}
    </div>
  );
}

export function ListPager({ page, pages, total, onChange, loading }: {
  page: number;
  pages: number;
  total: number;
  onChange: (page: number) => void;
  loading?: boolean;
}) {
  const en = useLocale() === "en";
  return (
    <div className={styles.pagination}>
      <span role="status">
        {loading ? en ? "Loading…" : "Đang tải…" :
          en ? `${total} results · Page ${page} of ${pages}` : `${total} kết quả · Trang ${page}/${pages}`}
      </span>
      <div>
        <Button type="button" variant="outline" size="sm" disabled={loading || page <= 1} onClick={() => onChange(page - 1)}>
          <ChevronLeft size={16} />{en ? "Previous" : "Trước"}
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={loading || page >= pages} onClick={() => onChange(page + 1)}>
          {en ? "Next" : "Sau"}<ChevronRight size={16} />
        </Button>
      </div>
    </div>
  );
}

export function SectionSwitcher<T extends string>({ label, items, value, onChange }: {
  label: string;
  items: ReadonlyArray<{ id: T; label: string }>;
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className={styles.switcher} role="group" aria-label={label}>
      {items.length > 2 && (
        <label>
          {label}
          <select value={value} onChange={event => onChange(event.target.value as T)}>
            {items.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
      )}
      {items.map(item => (
        <button key={item.id} type="button" aria-pressed={value === item.id} onClick={() => onChange(item.id)}>
          {item.label}
        </button>
      ))}
    </div>
  );
}
