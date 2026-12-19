/**
 * Lightweight (<0.1ms) Edge Bot & Vulnerability Probe Shield for src/proxy.ts and robots.ts.
 *
 * Cuts Vercel Fluid Active CPU & Function Invocations by rejecting:
 * 1. WordPress/PHP/config vulnerability scanner probes (cached 404 at CDN)
 * 2. High-volume AI training & SEO scraper bots (while preserving 100% of search engines
 *    and social link-preview crawlers like Googlebot, Bingbot, CocCocBot, Facebook, Zalo).
 */

export const BLOCKED_SCRAPER_ROBOTS_AGENTS: readonly string[] = [
  "Bytespider",
  "PetalBot",
  "AhrefsBot",
  "SemrushBot",
  "MJ12bot",
  "DotBot",
  "BLEXBot",
  "DataForSeoBot",
  "ClaudeBot",
  "anthropic-ai",
  "GPTBot",
  "CCBot",
  "Amazonbot",
  "Diffbot",
  "Barkrowler",
  "Scrapy",
  "Sogou",
  "SeznamBot",
  "Meta-ExternalAgent",
  "Omgili",
  "ImageSiftBot",
];

const ALLOWED_GOOD_BOT_PATTERN =
  /googlebot|google-inspectiontool|adsbot-google|mediapartners-google|apis-google|bingbot|duckduckbot|applebot|coccocbot|facebookexternalhit|facebot|twitterbot|linkedinbot|zalo|telegrambot|discordbot|slackbot|whatsapp|pinterest/i;

const BLOCKED_SCRAPER_UA_PATTERN = new RegExp(
  [
    ...BLOCKED_SCRAPER_ROBOTS_AGENTS.map((a) =>
      a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    ),
    "oai-searchbot",
    "magpie-crawler",
    "omgilibot",
    "censysinspect",
    "zgrab",
    "masscan",
    "nikto",
    "sqlmap",
    "nuclei",
  ].join("|"),
  "i"
);

const PROBE_EXTENSION_PATTERN = /\.(?:php\d?|phtml|asp|aspx|jsp|cgi|sql|bak|old|orig|swp|ini|env|log|sh|tar|gz|zip|rar)$/i;

const PROBE_PATH_PREFIXES: readonly string[] = [
  "/wp-admin",
  "/wp-login",
  "/wp-content",
  "/wp-includes",
  "/wordpress",
  "/xmlrpc",
  "/phpmyadmin",
  "/pma",
  "/myadmin",
  "/cgi-bin",
  "/vendor/phpunit",
  "/.env",
  "/.git",
  "/.svn",
  "/.hg",
  "/.aws",
  "/.docker",
  "/.htaccess",
  "/.ds_store",
  "/actuator",
  "/boaform",
  "/autodiscover",
  "/ecp/",
  "/owa/",
  "/solr/",
  "/config.json",
  "/server-status",
];

/**
 * Returns true for common automated vulnerability scanner paths that never exist on Ôn IELTS.
 * Allows proxy.ts to short-circuit with a CDN-cached 404 before touching Supabase or SSR.
 */
export function isVulnerabilityProbePath(rawPathname: string): boolean {
  const path = (rawPathname || "").trim().toLowerCase();
  if (!path || path === "/") return false;
  if (PROBE_EXTENSION_PATTERN.test(path)) return true;
  return PROBE_PATH_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}.`)
  );
}

/**
 * Returns true for high-volume AI/SEO scrapers and exploit scanners.
 * Always returns false for legitimate search engines and social preview crawlers.
 */
export function isBlockedScraperUserAgent(userAgent: string | null | undefined): boolean {
  const ua = (userAgent ?? "").trim();
  if (!ua) return false;
  if (ALLOWED_GOOD_BOT_PATTERN.test(ua)) return false;
  return BLOCKED_SCRAPER_UA_PATTERN.test(ua);
}
