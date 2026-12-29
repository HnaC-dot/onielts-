import { NextResponse, type NextRequest } from "next/server";
import { getPublishedPublicFeatures } from "@/lib/cms-appearance";
import { featureApiForPath, legacyListeningRedirect, LISTENING_TESTS_HUB, publicFeatureForPath, READING_TESTS_HUB } from "@/lib/public-navigation";
import {
  checkPublicDynamicRouteExists,
  getPublicTestDestination,
  matchPublicDynamicRoute,
} from "@/lib/test-public-availability";
import { updateSession } from "@/lib/supabase/proxy";
import { findMatchingActiveRedirect } from "@/lib/seo-redirects-edge";
import {
  computeCanonicalDomainRedirect,
  isNoindexRoutePath,
} from "@/lib/domain-redirect";
import {
  isBlockedScraperUserAgent,
  isVulnerabilityProbePath,
} from "@/lib/bot-shield";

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

  // -1. Fast-reject vulnerability scanner probes & aggressive AI/SEO scrapers
  //     before any Supabase call or Next.js App Router SSR runs (<0.1ms CPU).
  if (isVulnerabilityProbePath(pathname)) {
    return new NextResponse(null, {
      status: 404,
      headers: {
        "Cache-Control": "public, max-age=86400, s-maxage=86400",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  }

  if (
    (request.method === "GET" || request.method === "HEAD") &&
    !pathname.startsWith("/api/") &&
    isBlockedScraperUserAgent(request.headers.get("user-agent"))
  ) {
    return new NextResponse("Forbidden", {
      status: 403,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  }

  // -0.5. Fast-path background Next.js Link prefetches on non-admin GET routes
  //       to avoid redundant DB session round-trips (~0.05ms CPU) while preserving X-Robots-Tag (MASTER-098).
  if (
    request.method === "GET" &&
    !pathname.startsWith("/admin") &&
    !pathname.startsWith("/api/") &&
    (request.headers.get("next-router-prefetch") === "1" ||
      request.headers.get("purpose") === "prefetch")
  ) {
    const prefetchRes = NextResponse.next();
    if (isNoindexRoutePath(pathname)) {
      prefetchRes.headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    return prefetchRes;
  }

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
    const destination = testSlug &&
      normalizedTestPath !== LISTENING_TESTS_HUB &&
      normalizedTestPath !== READING_TESTS_HUB &&
      request.nextUrl.searchParams.get("preview") !== "1"
      ? await getPublicTestDestination(testSlug)
      : undefined;
    if (destination && !destination.pathname.startsWith("/tests/")) {
      const target = new URL(destination.pathname, request.url);
      target.search = request.nextUrl.search;
      return NextResponse.redirect(target, 308);
    }
    if (destination === null) {
      const isEn = request.cookies.get("onielts_locale")?.value === "en";
      const title = isEn ? "IELTS test not found" : "Không tìm thấy đề thi IELTS này";
      const subtitle = isEn
        ? "This practice test may have been moved, unpublished, or the link is no longer valid."
        : "Đề thi có thể chưa được xuất bản, đã được cập nhật đường dẫn hoặc không tồn tại.";
      const backTests = isEn ? "Back to IELTS Test Catalog" : "Quay lại kho đề thi IELTS";
      const backHome = isEn ? "Back to Home" : "Về trang chủ";
      const html = `<!doctype html><html lang="${isEn ? "en" : "vi"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${title} | Ôn IELTS</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;background:#f8fafc;color:#0f172a;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}main{width:100%;max-width:460px;background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:32px;text-align:center;box-shadow:0 1px 3px rgba(15,23,42,.06)}.badge{display:inline-block;padding:4px 12px;border-radius:999px;background:#ecfdf5;color:#047857;font-size:12px;font-weight:700;margin-bottom:14px}h1{margin:0 0 10px;font-size:20px;line-height:1.35}p{margin:0 0 24px;font-size:14px;line-height:1.6;color:#475569}.actions{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}a{display:inline-flex;align-items:center;justify-content:center;padding:10px 16px;border-radius:12px;font-size:14px;font-weight:600;text-decoration:none}.primary{background:#047857;color:#fff}.primary:hover{background:#065f46}.secondary{border:1px solid #cbd5e1;color:#334155;background:#fff}.secondary:hover{background:#f8fafc}</style></head><body><main><span class="badge">404 · Ôn IELTS</span><h1>${title}</h1><p>${subtitle}</p><div class="actions"><a class="primary" href="/tests">${backTests}</a><a class="secondary" href="/">${backHome}</a></div></main></body></html>`;
      return new NextResponse(request.method === "HEAD" ? null : html, {
        status: 404,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "private, no-store",
          "X-Robots-Tag": "noindex, nofollow",
        },
      });
    }

    // MASTER-055: Pre-stream HTTP 404 check for /blog/*, /writing/*, /speaking/*, /videos/*, /legal/*
    // prevents Next.js loading.tsx from streaming Soft 404 HTTP 200 with contradictory meta robots.
    if (
      request.nextUrl.searchParams.get("preview") !== "1" &&
      matchPublicDynamicRoute(pathname)
    ) {
      const exists = await checkPublicDynamicRouteExists(pathname);
      if (exists === false) {
        const isEn = request.cookies.get("onielts_locale")?.value === "en";
        const title = isEn ? "Page not found" : "Không tìm thấy trang này";
        const subtitle = isEn
          ? "This page may have been removed, unpublished, or the link is no longer valid."
          : "Nội dung bạn tìm có thể đã được gỡ, chưa xuất bản hoặc đường dẫn không còn tồn tại.";
        const backCatalog = isEn ? "Explore IELTS Tests" : "Khám phá kho đề IELTS";
        const backHome = isEn ? "Back to Home" : "Về trang chủ";
        const html = `<!doctype html><html lang="${isEn ? "en" : "vi"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${title} | Ôn IELTS</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;background:#f8fafc;color:#0f172a;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}main{width:100%;max-width:460px;background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:32px;text-align:center;box-shadow:0 1px 3px rgba(15,23,42,.06)}.badge{display:inline-block;padding:4px 12px;border-radius:999px;background:#ecfdf5;color:#047857;font-size:12px;font-weight:700;margin-bottom:14px}h1{margin:0 0 10px;font-size:20px;line-height:1.35}p{margin:0 0 24px;font-size:14px;line-height:1.6;color:#475569}.actions{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}a{display:inline-flex;align-items:center;justify-content:center;padding:10px 16px;border-radius:12px;font-size:14px;font-weight:600;text-decoration:none}.primary{background:#047857;color:#fff}.primary:hover{background:#065f46}.secondary{border:1px solid #cbd5e1;color:#334155;background:#fff}.secondary:hover{background:#f8fafc}</style></head><body><main><span class="badge">404 · Ôn IELTS</span><h1>${title}</h1><p>${subtitle}</p><div class="actions"><a class="primary" href="/tests">${backCatalog}</a><a class="secondary" href="/">${backHome}</a></div></main></body></html>`;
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
  }

  const response = await updateSession(request);

  // 3. Enforce X-Robots-Tag: noindex, nofollow on preview deployments, /admin, /auth, /api, /demo, and personal pages
  if (process.env.VERCEL_ENV === "preview" || isNoindexRoutePath(pathname)) {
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
     * - static image/audio/font/script/style assets
     * - Next.js router prefetches (POST-015: skip auth/DB round-trips on hover prefetch)
     */
    {
      source:
        "/((?!_next/static|_next/image|favicon\\.ico|api/webhooks(?:/|$)|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|avif|mp3|m4a|ogg|aac|wav|webm|mp4|woff2?|webmanifest|xml|txt|pdf|css|js|map)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
