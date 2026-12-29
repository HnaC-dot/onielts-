"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Search, X } from "lucide-react";
import { isSafeNavHref, type AdminMenuGroup } from "@/lib/appearance-shared";
import { AdminDialog } from "./admin-dialog";
import { menuLabel } from "./admin-navigation";
import styles from "./admin-shell.module.css";

interface Hit {
  type: "module" | "test" | "blog" | "course" | "user";
  title: string;
  subtitle: string;
  href: string;
}

export function AdminSearch({ en, groups, close }: {
  en: boolean;
  groups: AdminMenuGroup[];
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ query: string; hits: Hit[] | null }>();
  const [attempt, setAttempt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const label = en ? "Search CMS" : "Tìm kiếm trong CMS";
  const text = query.trim().toLowerCase();

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/search?q=${encodeURIComponent(text)}`, { signal: controller.signal });
        if (!res.ok) throw new Error();
        const { results } = await res.json();
        if (!controller.signal.aborted) setResult({ query: text, hits: results ?? [] });
      } catch {
        if (!controller.signal.aborted) setResult({ query: text, hits: null });
      }
    }, 160);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [text, attempt]);

  const modules = groups.flatMap(group => group.items.flatMap(item =>
    [item, ...(item.children ?? [])].map(entry => ({
      title: menuLabel(entry, en), href: entry.href, type: "module" as const, subtitle: menuLabel(group, en),
    }))
  ));
  const hits = new Map<string, Hit>();
  if (result?.query === text && result.hits) {
    for (const hit of result.hits) {
      if (!hit.href || !isSafeNavHref(hit.href)) continue;
      const destination = modules.find(item => item.href === hit.href);
      hits.set(hit.href, hit.type === "module" && destination ? destination : hit);
    }
    for (const item of modules) {
      if (item.title.toLowerCase().includes(text)) hits.set(item.href, item);
    }
  }

  return (
    <AdminDialog label={label} onClose={close}>
      <div className={styles.palette} onKeyDown={event => {
        const links = Array.from(event.currentTarget.querySelectorAll("a"));
        const index = links.findIndex(link => link === event.target);
        if (event.key === "Enter" && event.target === input.current) {
          event.preventDefault();
          links[0]?.click();
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const next = index + (event.key === "ArrowDown" ? 1 : -1);
          (links[next] ?? input.current)?.focus();
        }
      }}>
        <div className={styles.query}>
          <Search size={20} aria-hidden />
          <input ref={input} role="searchbox" aria-label={label} autoComplete="off"
            placeholder={en ? "Tests, posts, tools…" : "Tìm đề, bài viết, công cụ…"}
            value={query} onChange={event => setQuery(event.target.value)} />
          <button type="button" onClick={close} aria-label={en ? "Close search" : "Đóng tìm kiếm"}>
            <X size={20} />
          </button>
        </div>
        <div className={styles.results}>
          {result?.query !== text ? (
            <p role="status">{en ? "Searching…" : "Đang tìm…"}</p>
          ) : !result.hits ? (
            <p role="alert">{en ? "Search failed." : "Không tải được kết quả."}
              <button type="button" onClick={() => { setResult(undefined); setAttempt(attempt + 1); input.current?.focus(); }}>
                {en ? "Try again" : "Thử lại"}
              </button>
            </p>
          ) : !hits.size ? (
            <p role="status">{en ? "No matches. Try a different keyword." : "Không có kết quả. Hãy thử từ khóa khác."}</p>
          ) : Array.from(hits.values(), hit => (
            <Link key={hit.href} href={hit.href} prefetch={false} onClick={close}>
              <span><strong>{hit.title}</strong><small>{hit.subtitle}</small></span>
              <ArrowUpRight size={16} aria-hidden />
            </Link>
          ))}
        </div>
      </div>
    </AdminDialog>
  );
}
