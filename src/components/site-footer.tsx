import { onieLabel } from "@/lib/onie-copy";
import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { getAuthState } from "@/lib/auth";
import { getEffectiveAppearance } from "@/lib/cms-appearance";
import { getSiteGeneralSettings } from "@/lib/site-content";
import { internalNavigationPath } from "@/lib/public-navigation";
import { isSafeNavHref, publicFooterNavigation } from "@/lib/appearance-shared";
import { isValidSocialProfileUrl } from "@/lib/system-cms-shared";
import { BrandLogo } from "./brand-logo";
import { CookieSettingsButton } from "./cookie-settings-button";
import styles from "./home-footer.module.css";

function isExternalUrl(href: string): boolean {
  return /^https?:\/\//i.test(href.trim());
}

export async function SiteFooter() {
  const [locale, authState, general] = await Promise.all([
    getLocale(),
    getAuthState(),
    getSiteGeneralSettings(),
  ]);
  const isAdmin = authState.user?.role === "admin";
  const { config: appearance } = await getEffectiveAppearance(isAdmin);

  const isEn = locale === "en";
  const year = new Date().getFullYear();
  const { branding, footer, menus } = appearance;

  const email = (footer.email || general.supportEmail || "").trim();
  const phone = (footer.phone || general.hotline || "").trim();
  const address = (footer.address || general.address || "").trim();

  const description = isEn
    ? footer.descriptionEn || footer.descriptionVi || branding.taglineEn || general.taglineEn
    : footer.descriptionVi || branding.taglineVi || general.taglineVi;
  const disclaimer = isEn
    ? footer.disclaimerEn || footer.disclaimerVi || general.disclaimerEn
    : footer.disclaimerVi || general.disclaimerVi;
  const rawCopyright = isEn
    ? footer.copyrightEn || footer.copyrightVi
    : footer.copyrightVi || general.footerCopyrightVi;
  const copyrightText = rawCopyright
    ? rawCopyright.replace("{year}", String(year))
    : `© ${year} ${branding.siteName}.`;

  const socials = [
    { label: "YouTube", href: footer.socialYoutube || general.socialYoutube },
    { label: "Facebook", href: footer.socialFacebook || general.socialFacebook },
    { label: "TikTok", href: footer.socialTiktok || general.socialTiktok },
    { label: "Zalo", href: footer.socialZalo || general.socialZalo },
  ].filter((s) => isValidSocialProfileUrl(s.href));

  const visibleColumns = publicFooterNavigation(menus.publicFooter).filter((c) => c.visible && c.links.some((link) => link.visible));
  const hasBandLink = visibleColumns.some((column) => column.links.some((link) =>
    link.visible && internalNavigationPath(link.href) === "/band-calculator"));
  const hasDmcaLink = visibleColumns.some((column) => column.links.some((link) =>
    link.visible && internalNavigationPath(link.href) === "/legal/dmca"));
  const outerGridColsClass =
    visibleColumns.length === 0
      ? "lg:grid-cols-2"
      : visibleColumns.length === 1
      ? "lg:grid-cols-3"
      : visibleColumns.length === 2
      ? "lg:grid-cols-4"
      : visibleColumns.length === 3
      ? "lg:grid-cols-5"
      : "lg:grid-cols-6";
  const innerSpanClass =
    visibleColumns.length === 1
      ? "lg:col-span-1 grid-cols-1"
      : visibleColumns.length === 2
      ? "lg:col-span-2 grid-cols-2"
      : visibleColumns.length === 3
      ? "lg:col-span-3 grid-cols-3"
      : "lg:col-span-4 grid-cols-2 sm:grid-cols-4";

  return (
    <footer
      data-site-footer="true"
      data-nosnippet=""
      className={`print:hidden mt-20 border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950 ${styles.footer}`}
    >
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className={`grid gap-8 lg:gap-10 ${outerGridColsClass} ${styles.layout}`}>
          {/* Brand + Contact + Disclaimer + Socials */}
          <div className={`lg:col-span-2 space-y-4 ${styles.identity}`}>
            <Link href="/" prefetch={false} className="inline-block">
              <BrandLogo branding={branding} />
            </Link>
            {description && (
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {onieLabel(description)}
              </p>
            )}
            {(email || phone || address) && (
              <div className="space-y-1 text-sm text-slate-600 dark:text-slate-300">
                {(email || phone) && (
                  <p>
                    {email && (
                      <span>
                        Email:{" "}
                        <a
                          href={`mailto:${email}`}
                          className="font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
                        >
                          {email}
                        </a>
                      </span>
                    )}
                    {email && phone ? " · " : ""}
                    {phone && (
                      <span>
                        Hotline:{" "}
                        <a
                          href={`tel:${phone.replace(/[^\d+]/g, "")}`}
                          className="font-semibold text-slate-700 hover:underline dark:text-slate-200"
                        >
                          {phone}
                        </a>
                      </span>
                    )}
                  </p>
                )}
                {address && <p>{address}</p>}
              </div>
            )}
            {disclaimer && (
              <p className={`rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 ${styles.disclaimer}`}>
                {onieLabel(disclaimer)}
              </p>
            )}
            {socials.length > 0 && (
              <div className="flex flex-wrap items-center gap-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
                {socials.map((s) => (
                  <a
                    key={s.label}
                    href={s.href.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg border border-slate-200 px-3 py-1.5 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:hover:text-emerald-300"
                  >
                    {s.label}
                  </a>
                ))}
              </div>
            )}
          </div>

          {!hasBandLink && (
            <Link href="/band-calculator" prefetch={false} className="self-start text-sm font-medium hover:underline">
              {isEn ? "IELTS Band Calculator" : "Tính điểm Band IELTS"}
            </Link>
          )}
          {/* Dynamic Footer Columns (horizontal balanced row on mobile & desktop) */}
          {visibleColumns.length > 0 && (
            <div className={`grid gap-x-4 gap-y-6 sm:gap-x-8 ${innerSpanClass} ${styles.links}`}>
              {visibleColumns.map((col) => {
                const visibleLinks = (col.links ?? []).filter(
                  (l) => l.visible && l.href.trim().length > 0 && isSafeNavHref(l.href)
                );
                const isLegalCol =
                  col.id === "fcol-legal" ||
                  visibleLinks.some((l) => internalNavigationPath(l.href)?.startsWith("/legal/"));
                const displayLinks =
                  isLegalCol && !hasDmcaLink
                    ? [
                        ...visibleLinks,
                        {
                          id: "fl-dmca-fallback",
                          labelVi: "Bản quyền & DMCA",
                          labelEn: "Copyright & DMCA",
                          href: "/legal/dmca",
                          visible: true,
                        },
                      ]
                    : visibleLinks;
                return (
                  <div key={col.id} className="min-w-0">
                    <h2 className="text-sm font-bold leading-snug text-slate-900 dark:text-white">
                      {isEn ? col.labelEn || col.labelVi : col.labelVi}
                    </h2>
                    <ul className="mt-2.5 space-y-2 text-sm leading-snug text-slate-700 sm:mt-3 sm:space-y-2.5 dark:text-slate-300">
                      {displayLinks.map((link) => {
                        const text = isEn
                          ? link.labelEn || link.labelVi
                          : link.labelVi;
                        return (
                          <li key={link.id}>
                            {isExternalUrl(link.href) ? (
                              <a
                                href={link.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:text-emerald-700 dark:hover:text-emerald-300"
                              >
                                {text}
                              </a>
                            ) : (
                              <Link href={link.href} prefetch={false} className="hover:text-emerald-700 dark:hover:text-emerald-300">
                                {text}
                              </Link>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-slate-200 pt-6 text-center text-sm text-slate-600 dark:border-slate-800 dark:text-slate-300">
          <span>{copyrightText}</span>
          <span aria-hidden="true">·</span>
          <CookieSettingsButton isEn={isEn} />
        </div>
      </div>
    </footer>
  );
}
