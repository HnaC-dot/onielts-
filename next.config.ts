import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), geolocation=(), microphone=(self)",
  },
  { key: "X-DNS-Prefetch-Control", value: "on" },
];

const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://challenges.cloudflare.com https://accounts.google.com https://www.youtube.com https://s.ytimg.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://*.ytimg.com https://*.supabase.co https://*.r2.dev https://www.googletagmanager.com https://*.google-analytics.com",
  "media-src 'self' blob: https://*.supabase.co https://*.r2.dev",
  "connect-src 'self' https://*.supabase.co https://*.r2.dev https://api.dictionaryapi.dev https://api.datamuse.com https://translate.googleapis.com https://api.mymemory.translated.net https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://www.google.com https://challenges.cloudflare.com https://accounts.google.com",
  "frame-src 'self' https://challenges.cloudflare.com https://accounts.google.com https://www.youtube.com https://www.youtube-nocookie.com",
  "worker-src 'self' blob:",
].join("; ");

const REVALIDATE_PUBLIC_ASSET = {
  key: "Cache-Control",
  value: "public, max-age=3600, must-revalidate",
};
const LEGACY_SPEAKING_AUDIO = "/audio/speaking/cambridge-21-test-4";
const VERSIONED_SPEAKING_AUDIO = "/audio/speaking/v1/cambridge-21-test-4";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    staleTimes: {
      dynamic: 30,
      static: 300,
    },
  },
  images: {
    unoptimized: false,
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "*.ytimg.com" },
      { protocol: "https", hostname: "img.youtube.com" },
      { protocol: "https", hostname: "*.supabase.co" },
      { protocol: "https", hostname: "*.r2.dev" },
    ],
  },
  async redirects() {
    return [
      { source: "/demo", destination: "/demo/writing", permanent: false },
      { source: "/demo/speaking", destination: "/demo/writing", permanent: false },
      { source: "/tools/grammar-corrector", destination: "/tools/grammar-checker", permanent: true },
    ];
  },
  async rewrites() {
    return [{
      source: `${LEGACY_SPEAKING_AUDIO}/:file`,
      destination: `${VERSIONED_SPEAKING_AUDIO}/:file`,
    }];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          ...SECURITY_HEADERS,
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Content-Security-Policy-Report-Only", value: CSP_REPORT_ONLY }]
            : []),
        ],
      },
      {
        source: "/audio/:path*",
        headers: [REVALIDATE_PUBLIC_ASSET],
      },
      {
        source: "/images/:path*",
        headers: [REVALIDATE_PUBLIC_ASSET],
      },
      {
        // Keep published v1 files immutable. Changed audio gets a new URL.
        source: `${VERSIONED_SPEAKING_AUDIO}/q:number([1-9]|10|11).m4a`,
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        // Versioned focus ambient loops (v1) are immutable; bump version folder on replacement.
        source: "/audio/ambient/v1/:file",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/og-default.png",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        source: "/sitemap.xml",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400",
          },
        ],
      },
      {
        source: "/robots.txt",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400",
          },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        source: "/vocabulary-files/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        source: "/api/((?!search$|dictation/feed$|vocabulary/tts$).*)",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store, max-age=0",
          },
        ],
      },
      {
        source: "/api/(auth|checkout|profile|progress|flashcards|admin)/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store, max-age=0",
          },
        ],
      },
      {
        source: "/api/profile",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store, max-age=0",
          },
        ],
      },
      {
        source: "/api/tests/draft",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store, max-age=0",
          },
        ],
      },
      {
        source: "/api/(flashcards|checkout|admin|progress)",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store, max-age=0",
          },
        ],
      },
      {
        source:
          "/api/(writing/submissions|writing/submit|writing/revise|speaking/submit|speaking/revise|courses/progress|dictation/progress)",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store, max-age=0",
          },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        // Keep Next's local class names for CSS modules. The Tailwind loader
        // renames its output to *.css, which would turn them into global styles.
        condition: { not: { path: /\.module\.css$/ } },
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
