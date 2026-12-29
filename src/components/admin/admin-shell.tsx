"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { ChevronDown, ChevronRight, ExternalLink, Globe, Menu, Moon, Search, Sun, X } from "lucide-react";
import type { SessionUser } from "@/lib/types";
import { isSafeNavHref, type AdminMenuGroup, type BrandingConfig, type PublicHeaderMenuItem } from "@/lib/appearance-shared";
import { BrandLogo } from "../brand-logo";
import { AccountLinks } from "../site-header";
import { DynamicMenuIcon } from "./icon-registry";
import { AdminDialog } from "./admin-dialog";
import { AdminSearch } from "./admin-search";
import { AdminTitleContext } from "./admin-title";
import { adminLocation, menuLabel, visibleAdminNavigation } from "./admin-navigation";
import { useAdminToast } from "./toast-provider";
import styles from "./admin-shell.module.css";

function watchHash(update: () => void) {
  window.addEventListener("hashchange", update);
  return () => window.removeEventListener("hashchange", update);
}

export function AdminShell({ user, adminMenu, locale, branding, publicMenu, children }: {
  user: SessionUser;
  adminMenu: AdminMenuGroup[];
  locale: string;
  branding: BrandingConfig;
  publicMenu: PublicHeaderMenuItem[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const hash = useSyncExternalStore(watchHash, () => window.location.hash, () => "");
  const router = useRouter();
  const toast = useAdminToast();
  const en = locale === "en";
  const [switching, startTransition] = useTransition();
  const { resolvedTheme, setTheme } = useTheme();
  const [panel, setPanel] = useState<"drawer" | "account" | "search" | null>(null);
  const desktopNav = useRef<HTMLElement>(null);
  const close = () => setPanel(null);
  const groups = visibleAdminNavigation(adminMenu, user.role === "admin");
  const { group, item, parent, label, subLabel } = adminLocation(groups, pathname, query, hash, en);
  const dashboard = groups.flatMap(g => g.items).find(it => it.href === "/admin");
  const siteLabel = en ? "View website" : "Về website";
  const searchLabel = en ? "Search CMS" : "Tìm kiếm trong CMS";
  const accountLabel = en ? "Account menu" : "Menu tài khoản";
  const title = [subLabel, label].filter(Boolean).join(" · ");

  useEffect(() => {
    if (title) document.title = `${title} | CMS ${branding.siteName}`;
    const current = desktopNav.current?.querySelector<HTMLElement>("[aria-current]");
    if (current && current.offsetHeight) {
      const nav = current.closest("nav");
      const rect = current.getBoundingClientRect();
      if (nav && (rect.top < nav.getBoundingClientRect().top || rect.bottom > nav.getBoundingClientRect().bottom)) {
        nav.scrollTop += rect.top - nav.getBoundingClientRect().top - nav.clientHeight / 2;
      }
    }
  }, [title, branding.siteName, pathname, query]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1280px)");
    const resize = () => {
      if (desktop.matches) setPanel(current => current === "drawer" ? null : current);
    };
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      if (!document.querySelector('dialog[open], [role="dialog"]')) setPanel("search");
    };
    desktop.addEventListener("change", resize);
    window.addEventListener("popstate", close);
    document.addEventListener("keydown", onKey);
    return () => {
      desktop.removeEventListener("change", resize);
      window.removeEventListener("popstate", close);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  function switchLanguage() {
    startTransition(async () => {
      try {
        const response = await fetch("/api/locale", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ locale: en ? "vi" : "en" }),
        });
        if (!response.ok) throw new Error();
        // Refresh server labels without discarding the current client-side draft.
        router.refresh();
      } catch {
        toast.error(en ? "Could not change language." : "Không đổi được ngôn ngữ.");
      }
    });
  }

  const navigation = (
    <nav className={styles.navigation} aria-label={en ? "Admin navigation" : "Điều hướng quản trị"}>
      {groups.map(section => (
        <div key={section.id}>
          {!(section.items.length === 1 && menuLabel(section, en) === menuLabel(section.items[0], en)) &&
            <p>{menuLabel(section, en)}</p>}
          {section.items.map(entry => (
            <div key={entry.id}>
              <Link href={entry.href} prefetch={false} onClick={close}
                aria-current={entry === item ? (subLabel ? "location" : "page") : undefined}>
                <DynamicMenuIcon name={entry.icon} className="size-[18px] shrink-0" />
                <span>{menuLabel(entry, en)}</span>
              </Link>
              {entry.children.map(child => (
                <Link key={child.id} href={child.href} prefetch={false} onClick={close}
                  className={styles.child} aria-current={child === item ? "page" : undefined}>
                  {menuLabel(child, en)}
                </Link>
              ))}
            </div>
          ))}
        </div>
      ))}
    </nav>
  );

  return (
    <div className={styles.shell} data-admin-workspace="">
      <header className={styles.header}>
        <div className={styles.bar}>
          <button type="button" className={styles.opener} onClick={() => setPanel("drawer")}
            aria-expanded={panel === "drawer"} aria-haspopup="dialog" aria-label={en ? "Open admin menu" : "Mở menu quản trị"}>
            <Menu size={22} />
          </button>
          <Link href="/" aria-label={siteLabel} className={styles.brand}><BrandLogo branding={branding} /></Link>
          <button className={styles.search} type="button" onClick={() => setPanel("search")}
            aria-haspopup="dialog" aria-label={searchLabel} aria-keyshortcuts="Control+k Meta+k">
            <Search size={18} aria-hidden /><span>{searchLabel}</span><kbd>Ctrl / ⌘ K</kbd>
          </button>
          <Link className={styles.website} href="/" target="_blank" rel="noopener">
            {siteLabel}<ExternalLink size={16} aria-hidden />
          </Link>
          <button type="button" id="header-locale-btn" aria-label={en ? "Chuyển sang tiếng Việt" : "Switch to English"}
            aria-busy={switching} disabled={switching} onClick={switchLanguage}>
            <Globe size={17} aria-hidden />{locale.toUpperCase()}
          </button>
          <button type="button" id="header-theme-btn" aria-label={en ? "Toggle color mode" : "Đổi chế độ sáng tối"}
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
            <Sun size={19} className="hidden dark:block" /><Moon size={19} className="dark:hidden" />
          </button>
          <button type="button" id="header-avatar-btn" aria-label={accountLabel}
            className={styles.account} aria-expanded={panel === "account"} aria-haspopup="dialog" onClick={() => setPanel("account")}>
            <span>{user.full_name.slice(0, 1).toUpperCase()}</span>
            <span>{user.full_name}<small>{user.role === "admin" ? "Admin" : "Editor"}</small></span>
            <ChevronDown size={16} />
          </button>
        </div>
      </header>

      {panel === "search" && <AdminSearch groups={groups} en={en} close={close} />}
      {panel === "drawer" && (
        <AdminDialog label={en ? "Admin menu" : "Menu quản trị"} drawer onClose={close}>
          <div className={styles.drawer}>
            <div className={styles.drawerTitle}>
              <strong>{en ? "Admin menu" : "Menu quản trị"}</strong>
              <button type="button" onClick={close} aria-label={en ? "Close menu" : "Đóng menu"}><X size={20} /></button>
            </div>
            {navigation}
          </div>
        </AdminDialog>
      )}
      {panel === "account" && (
        <AdminDialog label={accountLabel} onClose={close}>
          <div className={styles.profile}>
            <div className={styles.drawerTitle}>
              <div><strong>{user.full_name}</strong><small>{user.email} · {user.role}</small></div>
              <button type="button" onClick={close} aria-label={en ? "Close" : "Đóng"}><X size={20} /></button>
            </div>
            <Link href="/" onClick={close}><ExternalLink size={16} /> {siteLabel}</Link>
            <details>
              <summary>{en ? "Learning tools" : "Tiện ích học tập"}</summary>
              {publicMenu.filter(it => it.visible).flatMap(it => [it, ...(it.children ?? [])])
                .filter(it => it.visible && it.href && isSafeNavHref(it.href)).map(it =>
                  <Link key={it.id} href={it.href} onClick={close}>{menuLabel(it, en)}</Link>)}
            </details>
            <AccountLinks user={user} setAvatarOpen={close} />
          </div>
        </AdminDialog>
      )}

      <div className={styles.frame}>
        <aside ref={desktopNav} className={styles.sidebar}>{navigation}</aside>
        <div className={styles.content}>
          {pathname !== "/admin" && (
            <nav aria-label={en ? "Breadcrumb" : "Đường dẫn"} className={styles.crumbs}>
              <Link href="/admin">{dashboard ? menuLabel(dashboard, en) : "Admin"}</Link>
              {group && menuLabel(group, en) !== label && <><ChevronRight size={14} /><span>{menuLabel(group, en)}</span></>}
              {parent && <><ChevronRight size={14} /><Link href={parent.href}>{menuLabel(parent, en)}</Link></>}
              {subLabel && item && <><ChevronRight size={14} /><Link href={item.href}>{label}</Link></>}
              {title && <span className="sr-only" aria-current="page">{subLabel ?? label}</span>}
            </nav>
          )}
          <AdminTitleContext.Provider value={subLabel ? null : label}>
            {children}
          </AdminTitleContext.Provider>
        </div>
      </div>
    </div>
  );
}
