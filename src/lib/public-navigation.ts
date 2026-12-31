import { getEffectiveSiteBaseUrl, normalizeBaseUrl } from "./domain-redirect";

export const PUBLIC_FEATURES = [
  { key: "courses", label: "Khóa học", paths: ["/courses"] },
  { key: "conversations", label: "Hội thoại với Onie", paths: ["/conversations"] },
  { key: "tools", label: "Công cụ", paths: ["/tools", "/mentor"] },
] as const;

export type PublicFeature = (typeof PUBLIC_FEATURES)[number]["key"];
export type PublicFeatures = Record<PublicFeature, boolean>;

export const DEFAULT_PUBLIC_FEATURES: PublicFeatures = {
  courses: true,
  conversations: true,
  tools: true,
};

export function publicFeaturesWithDefaults(value?: Partial<PublicFeatures> | null): PublicFeatures {
  return {
    courses: value?.courses !== false,
    conversations: value?.conversations !== false,
    tools: value?.tools !== false,
  };
}

export function publicFeatureForPath(pathname: string): PublicFeature | undefined {
  const path = pathname.toLowerCase();
  return PUBLIC_FEATURES.find(({ paths }) =>
    paths.some((prefix) => path === prefix || path.startsWith(prefix + "/"))
  )?.key;
}

export function internalNavigationPath(href: string): string | undefined {
  const origin = getEffectiveSiteBaseUrl();
  try {
    const url = new URL(href, origin);
    const alternateOrigins = [process.env.NEXT_PUBLIC_APP_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL];
    const appHosts = [new URL(origin).hostname, "onielts.vn", "www.onielts.vn"];
    for (const alternate of alternateOrigins) {
      const base = normalizeBaseUrl(alternate);
      if (base) appHosts.push(new URL(base).hostname);
    }
    if (["http:", "https:"].includes(url.protocol) && appHosts.includes(url.hostname)) {
      return url.pathname;
    }
  } catch {
    // Malformed CMS links are handled by its normal validation.
  }
}

export function featureApiForPath(pathname: string): PublicFeature | undefined {
  return pathname.startsWith("/api/") ? publicFeatureForPath(pathname.slice(4)) : undefined;
}

export function hideFromPublicNavigation(href: string): boolean {
  const path = internalNavigationPath(href);
  return Boolean(path && publicFeatureForPath(path));
}

export const LISTENING_HUB = "/luyen-nghe";
export const LISTENING_TESTS_HUB = "/tests/listening";
export const READING_TESTS_HUB = "/tests/reading";
export const LISTENING_TABS = ["cambridge", "video", "dictation", "shadowing"] as const;
export type ListeningTab = (typeof LISTENING_TABS)[number];

export function listeningHubHref(tab?: ListeningTab): string {
  return tab ? `${LISTENING_HUB}?tab=${tab}` : LISTENING_HUB;
}

export function cambridgeDictationHref(slug: string, part?: number): string {
  const base = `${LISTENING_HUB}/cambridge/${encodeURIComponent(slug)}`;
  if (part && part >= 1 && part <= 4) {
    return `${base}?part=${part}`;
  }
  return base;
}

export function dictationLessonHref(slug: string, mode: "dictation" | "shadowing" = "dictation"): string {
  const params = new URLSearchParams({ lesson: slug });
  if (mode === "shadowing") params.set("mode", mode);
  return `/dictation?${params}`;
}

export function legacyListeningRedirect(pathname: string, query: URLSearchParams): string | undefined {
  const path = pathname.replace(/\/$/, "");
  if (path !== "/videos" && path !== "/dictation") return;
  if (path === "/dictation" && query.get("lesson")?.trim()) return;

  const params = new URLSearchParams(query);
  const tab = path === "/videos" ? "video" : params.get("mode") === "shadowing" ? "shadowing" : "dictation";
  params.delete("mode");
  params.delete("lesson");
  params.set("tab", tab);
  return `${LISTENING_HUB}?${params}`;
}
