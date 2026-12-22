import { onieLabel } from "@/lib/onie-copy";
import { AnalyticsConsentLoader } from "@/components/analytics-consent-loader";
import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { ThemeProvider } from "@/components/theme-provider";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { DefaultSiteChrome, SiteWidgets } from "@/components/site-widgets";
import { GlobalFlashcardModal } from "@/components/flashcard-quick-add";
import { getAuthState } from "@/lib/auth";
import { getServerNowMs, getSiteSeoSettings } from "@/lib/site-content";
import {
  getEffectiveAppearance,
  getPublishedAppearance,
} from "@/lib/cms-appearance";
import {
  applyUiTextOverrides,
  buildCombinedGoogleFontsHref,
  buildThemeCssVariables,
  publicHeaderNavigation,
} from "@/lib/appearance-shared";
import { isValidSocialProfileUrl } from "@/lib/system-cms-shared";
import { GA4_ID_REGEX, GSC_TOKEN_REGEX } from "@/lib/seo-cms-shared";
import {
  buildWebSiteJsonLd,
  getAppBaseUrl,
  serializeJsonLd,
  syncDynamicTestCountDescription,
} from "@/lib/seo";
import { getPlatformCounts } from "@/lib/platform-stats";
import "./globals.css";

// MASTER-084: Trim preloaded weights from 5 -> 3 (~40% fewer .woff2 files on every page)
const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "600", "700"],
  preload: true,
  variable: "--font-be-vietnam-pro",
  display: "swap",
});

function toAbsoluteUrl(raw: string | undefined, baseUrl: string): string | undefined {
  const trimmed = (raw || "").trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `${baseUrl}${trimmed.startsWith("/") ? "" : "/"}${trimmed}`;
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1120" },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  const baseUrl = getAppBaseUrl();
  const [seo, appearance, platformCounts] = await Promise.all([
    getSiteSeoSettings(),
    getPublishedAppearance(),
    getPlatformCounts(),
  ]);

  const siteName = appearance.branding.siteName || "Ôn IELTS";
  const gscCandidate = (
    seo.googleSiteVerification ||
    appearance.analytics.googleSiteVerification ||
    process.env.NEXT_PUBLIC_GSC_VERIFICATION ||
    ""
  ).trim();
  const gscToken =
    gscCandidate && GSC_TOKEN_REGEX.test(gscCandidate) ? gscCandidate : "";
  const faviconUrl = appearance.branding.faviconUrl?.trim();

  const isPreviewDeployment = process.env.VERCEL_ENV === "preview";

  return {
    metadataBase: new URL(baseUrl),
    applicationName: siteName,
    title: {
      default: onieLabel(seo.defaultMetaTitle),
      template: seo.titleTemplate.includes("%s")
        ? onieLabel(seo.titleTemplate)
        : `%s | ${siteName}`,
    },
    description: syncDynamicTestCountDescription(
      onieLabel(seo.defaultMetaDescription),
      platformCounts.publishedTestCount
    ),
    keywords: seo.defaultKeywords.length > 0 ? seo.defaultKeywords.map(onieLabel) : undefined,
    icons: faviconUrl
      ? {
          icon: faviconUrl,
          shortcut: faviconUrl,
        }
      : {
          icon: [
            { url: "/favicon.ico", sizes: "48x48" },
            { url: "/favicon-48x48.png", sizes: "48x48", type: "image/png" },
            { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
            { url: "/icon.svg", type: "image/svg+xml" },
          ],
        },
    appleWebApp: {
      capable: true,
      title: siteName,
      statusBarStyle: "default",
    },
    verification: gscToken ? { google: gscToken } : undefined,
    robots: isPreviewDeployment
      ? { index: false, follow: false }
      : { index: true, follow: true },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const baseUrl = getAppBaseUrl();
  const [locale, messages, authState, seoSettings, publishedAppearance, platformCounts] =
    await Promise.all([
      getLocale(),
      getMessages(),
      getAuthState(),
      getSiteSeoSettings(),
      getPublishedAppearance(),
      getPlatformCounts(),
    ]);

  const isAdmin = authState.user?.role === "admin";
  const { config: appearance, isPreviewingDraft } = isAdmin
    ? await getEffectiveAppearance(true)
    : { config: publishedAppearance, isPreviewingDraft: false };
  const serverNowMs = getServerNowMs();

  // `src/i18n/request.ts` already applies published/preview uiTexts to `messages`;
  // only re-apply when an admin preview draft diverges from the initial request pass.
  const mergedMessages = isPreviewingDraft
    ? applyUiTextOverrides(
        messages as Record<string, unknown>,
        appearance.uiTexts,
        locale
      )
    : messages;

  const sameAs = [
    appearance.footer.socialYoutube,
    appearance.footer.socialFacebook,
    appearance.footer.socialTiktok,
    appearance.footer.socialZalo,
  ].filter((u) => isValidSocialProfileUrl(u));

  const orgLogoUrl = toAbsoluteUrl(
    seoSettings.organizationLogo || appearance.branding.logoLightUrl || "/icon-512.png",
    baseUrl
  );

  const syncedSiteDescription = syncDynamicTestCountDescription(
    onieLabel(seoSettings.defaultMetaDescription),
    platformCounts.publishedTestCount
  );
  const orgJsonLd = {
    "@context": "https://schema.org",
    "@type": "EducationalOrganization",
    name: appearance.branding.siteName || "Ôn IELTS",
    url: baseUrl,
    logo: orgLogoUrl,
    email: appearance.footer.email || "support@onielts.vn",
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: appearance.footer.email || "support@onielts.vn",
      availableLanguage: ["Vietnamese", "English"],
    },
    description:
      syncDynamicTestCountDescription(
        appearance.branding.taglineVi || onieLabel(seoSettings.defaultMetaDescription),
        platformCounts.publishedTestCount
      ) ||
      "Nền tảng tự học và luyện thi IELTS toàn diện tích hợp Onie cho người học Việt Nam.",
    sameAs: sameAs.length > 0 ? sameAs : undefined,
  };
  const webSiteJsonLd = buildWebSiteJsonLd(
    {
      siteName: appearance.branding.siteName || "Ôn IELTS",
      description: syncedSiteDescription,
    },
    baseUrl
  );

  // Strict allowlist check before rendering GA4 script (supports CMS + env var fallback)
  const ga4Candidate = (
    seoSettings.googleAnalyticsId ||
    appearance.analytics.googleAnalyticsId ||
    process.env.NEXT_PUBLIC_GA_ID ||
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ||
    ""
  ).trim();
  const ga4Id =
    ga4Candidate && GA4_ID_REGEX.test(ga4Candidate) ? ga4Candidate : "";

  const googleFontHref = buildCombinedGoogleFontsHref(
    appearance.theme.fontFamily,
    appearance.headingTypography
  );
  const themeCss = buildThemeCssVariables(
    appearance.theme,
    appearance.headingTypography
  );

  return (
    <html lang={locale} suppressHydrationWarning className={beVietnamPro.variable}>
      <head>
        <link rel="apple-touch-icon" href="/icon-192.png" sizes="192x192" />
        {googleFontHref && (
          <>
            <link rel="preconnect" href="https://fonts.googleapis.com" />
            <link
              rel="preconnect"
              href="https://fonts.gstatic.com"
              crossOrigin="anonymous"
            />
            <link rel="stylesheet" href={googleFontHref} />
          </>
        )}
        <style
          id="cms-theme-vars"
          dangerouslySetInnerHTML={{ __html: themeCss }}
        />
      </head>
      <body className="min-h-screen flex flex-col bg-background text-foreground antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(orgJsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(webSiteJsonLd) }}
        />
        <AnalyticsConsentLoader ga4Id={ga4Id} />
        <ThemeProvider defaultTheme={appearance.theme.defaultColorMode}>
          <NextIntlClientProvider locale={locale} messages={mergedMessages}>
            <SiteWidgets
              widgets={appearance.widgets}
              authenticated={Boolean(authState.user)}
              userId={authState.user?.id ?? null}
              isAdmin={isAdmin}
              isPreviewingDraft={isPreviewingDraft}
              locale={locale}
              serverNowMs={serverNowMs}
            >
              <a
                href="#main-content"
                className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-white focus:shadow-lg"
              >
                {locale === "en" ? "Skip to main content" : "Chuyển tới nội dung chính"}
              </a>
              <DefaultSiteChrome>
                <SiteHeader
                  user={authState.user}
                  authStatus={authState.status}
                  branding={appearance.branding}
                  headerMenu={publicHeaderNavigation(appearance.menus.publicHeader)}
                />
              </DefaultSiteChrome>
              <main id="main-content" tabIndex={-1} className="flex-1 min-h-[calc(100svh-4rem)] focus:outline-none">
                {children}
              </main>
              <DefaultSiteChrome>
                <SiteFooter />
                <GlobalFlashcardModal authenticated={Boolean(authState.user)} />
              </DefaultSiteChrome>
            </SiteWidgets>
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
