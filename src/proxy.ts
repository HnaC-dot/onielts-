import { NextResponse, type NextRequest } from "next/server";
import { getPublishedPublicFeatures } from "@/lib/cms-appearance";
import { featureApiForPath, legacyListeningRedirect, LISTENING_TESTS_HUB, publicFeatureForPath, READING_TESTS_HUB } from "@/lib/public-navigation";
import { isPublishedTestSlug } from "@/lib/test-public-availability";
import { updateSession } from "@/lib/supabase/proxy";
import { findMatchingActiveRedirect } from "@/lib/seo-redirects-edge";
import {
  computeCanonicalDomainRedirect,
  isNoindexRoutePath,
} from "@/lib/domain-redirect";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function verifyApiSameOrigin(request: NextRequest): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }

  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const hasCookie = Boolean(request.headers.get("cookie"));

  if (!origin && !referer) {
    // Reject browser-cookie requests missing both Origin and Referer unless browser certifies same-origin
    if (hasCookie && secFetchSite !== "same-origin") {
      return false;
    }
    return true;
  }

  const allowedHosts = new Set<string>();
  const reqHost = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    request.nextUrl.host ||
    ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (reqHost) allowedHosts.add(reqHost);

  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    ""
  ).trim();
  if (siteUrl) {
    try {
      allowedHosts.add(new URL(siteUrl).host.toLowerCase());
    } catch {
      // ignore invalid URL
    }
  }

  const candidate = origin || referer || "";
  try {
    const parsedHost = new URL(candidate).host.toLowerCase();
    return allowedHosts.size > 0 && allowedHosts.has(parsedHost);
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // 0. Central CSRF same-origin enforcement for mutating /api/* routes
  //    (Excludes HMAC/Bearer-authenticated machine endpoints: webhooks, cron, RFC 8058 unsubscribe)
  if (
    pathname.startsWith("/api/") &&
    !pathname.startsWith("/api/webhooks/") &&
    !pathname.startsWith("/api/cron/") &&
    pathname !== "/api/newsletter/unsubscribe" &&
    MUTATING_METHODS.has(request.method.toUpperCase())
  ) {
    if (!verifyApiSameOrigin(request)) {
      return NextResponse.json(
        { error: "Yêu cầu không hợp lệ (CSRF origin mismatch)." },
        { status: 403 }
      );
    }
  }

  const apiFeature = featureApiForPath(pathname);
  if (apiFeature && !(await getPublishedPublicFeatures())[apiFeature]) {
    return NextResponse.json({ error: "Tính năng hiện đang tắt." }, {
      status: 404,
      headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" },
    });
  }

  if (request.method === "GET" || request.method === "HEAD") {
    // 1. Permanent 301 canonical domain redirect (*.vercel.app & www/non-www -> NEXT_PUBLIC_SITE_URL)
    const requestHost =
      request.headers.get("x-forwarded-host") ||
      request.headers.get("host") ||
      request.nextUrl.host;
    const domainRedirectTarget = computeCanonicalDomainRedirect({
      requestHost,
      pathname,
      search: request.nextUrl.search,
    });
    if (domainRedirectTarget) {
      return NextResponse.redirect(domainRedirectTarget, { status: 301 });
    }

    const feature = publicFeatureForPath(pathname);
    if (feature && !(await getPublishedPublicFeatures())[feature]) {
      const response = NextResponse.redirect(new URL("/", request.url), 301);
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }

    const listeningTarget = legacyListeningRedirect(pathname, request.nextUrl.searchParams);
    if (listeningTarget) {
      return NextResponse.redirect(new URL(listeningTarget, request.url), 301);
    }

    // 2. Active CMS 301/302 path redirects on public GET/HEAD navigation paths
    const matched = await findMatchingActiveRedirect(pathname);
    if (matched) {
      const targetUrl = new URL(matched.destination_path, request.nextUrl.origin);
      // Preserve incoming query params (e.g. UTM tags) if destination has none
      if (!targetUrl.search && request.nextUrl.search) {
        targetUrl.search = request.nextUrl.search;
      }
      return NextResponse.redirect(targetUrl, { status: matched.status_code });
    }
    // Resolve missing public tests before the App Router can stream its loading shell.
    const testSlug = pathname.match(/^\/tests\/([a-z0-9-]+)\/?$/i)?.[1];
    const normalizedTestPath = testSlug ? `/tests/${testSlug.toLowerCase()}` : "";
    if (
      testSlug &&
      normalizedTestPath !== LISTENING_TESTS_HUB &&
      normalizedTestPath !== READING_TESTS_HUB &&
      request.nextUrl.searchParams.get("preview") !== "1" &&
      (await isPublishedTestSlug(testSlug)) === false
    ) {
      const isEn = request.cookies.get("onielts_locale")?.value === "en";
      const title = isEn ? "IELTS test not found" : "Không tìm thấy đề thi IELTS này";
      const back = isEn ? "Back to the test catalog" : "Quay lại kho đề thi";
      const html = `<!doctype html><html lang="${isEn ? "en" : "vi"}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex, nofollow"><title>${title}</title><body><main><h1>${title}</h1><a href="/tests">${back}</a></main></body></html>`;
      return new NextResponse(request.method === "HEAD" ? null : html, {
        status: 404,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "private, no-store",
          "X-Robots-Tag": "noindex, nofollow",
        },
      });
    }
  }

  const response = await updateSession(request);

  // 3. Enforce X-Robots-Tag: noindex, nofollow on /admin, /auth, /api, and personal pages
  if (isNoindexRoutePath(pathname)) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - /api/webhooks/* (external webhook endpoints, e.g. PayOS)
     * - static image/audio/font assets
     */
    "/((?!_next/static|_next/image|favicon\\.ico|api/webhooks(?:/|$)|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|avif|mp3|wav|woff2?)$).*)",
  ],
};
