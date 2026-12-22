import {
  LISTENING_HUB,
  LISTENING_TESTS_HUB,
  READING_TESTS_HUB,
} from "./public-navigation";
import type { BrandingConfig, PublicHeaderMenuItem } from "./appearance-shared";

export const DEFAULT_BRANDING_CONFIG: BrandingConfig = {
  siteName: "Ôn IELTS",
  taglineVi: "Nền tảng tự học & luyện thi IELTS toàn diện tích hợp Onie",
  taglineEn: "All-in-one IELTS self-study platform powered by Onie",
  logoLightUrl: "",
  logoDarkUrl: "",
  faviconUrl: "",
};

export const DEFAULT_LISTENING_HEADER_ITEM: PublicHeaderMenuItem = {
  id: "hdr-listening",
  labelVi: "Video chép chính tả",
  labelEn: "Video Dictation",
  href: LISTENING_HUB,
  icon: "Video",
  visible: true,
  isSystem: true,
  children: [],
};

export const DEFAULT_VOCABULARY_HEADER_ITEM: PublicHeaderMenuItem = {
  id: "hdr-vocabulary",
  labelVi: "Từ vựng",
  labelEn: "Vocabulary",
  href: "/vocabulary",
  icon: "BookOpen",
  visible: true,
  isSystem: true,
  children: [],
};

export const DEFAULT_PUBLIC_HEADER_MENU: PublicHeaderMenuItem[] = [
  { id: "hdr-ielts-r", labelVi: "IELTS Reading", labelEn: "IELTS Reading", href: READING_TESTS_HUB, icon: "BookOpen", visible: true, isSystem: true, children: [] },
  { id: "hdr-ielts-l", labelVi: "IELTS Listening", labelEn: "IELTS Listening", href: LISTENING_TESTS_HUB, icon: "Headphones", visible: true, isSystem: true, children: [] },
  { id: "hdr-ielts-w", labelVi: "IELTS Writing", labelEn: "IELTS Writing", href: "/writing", icon: "PenTool", visible: true, isSystem: true, children: [] },
  { id: "hdr-ielts-s", labelVi: "IELTS Speaking", labelEn: "IELTS Speaking", href: "/speaking", icon: "Mic", visible: true, isSystem: true, children: [] },
  DEFAULT_LISTENING_HEADER_ITEM,
  DEFAULT_VOCABULARY_HEADER_ITEM,
  { id: "hdr-fc", labelVi: "Flashcards", labelEn: "Flashcards", href: "/flashcards", icon: "Layers", visible: true, isSystem: true, children: [] },
];

export function isSafeNavHref(raw?: string | null): boolean {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return true;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;
  if (trimmed.startsWith("/")) {
    // Reject protocol-relative //evil.com, backslash tricks /\, and whitespace
    if (trimmed.startsWith("//") || trimmed.startsWith("/\\") || /\s/.test(trimmed)) {
      return false;
    }
    return true;
  }
  if (/^https:\/\//i.test(trimmed)) {
    if (/\s/.test(trimmed)) return false;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === "https:" && Boolean(parsed.hostname);
    } catch {
      return false;
    }
  }
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(trimmed)) return true;
  if (/^tel:[+\d\s().-]+$/i.test(trimmed)) return true;
  return false;
}

export function isWithinScheduleWindow(
  startsAt: string | undefined,
  endsAt: string | undefined,
  nowMs: number
): boolean {
  if (startsAt && startsAt.trim()) {
    const startMs = Date.parse(startsAt);
    if (Number.isFinite(startMs) && nowMs < startMs) return false;
  }
  if (endsAt && endsAt.trim()) {
    const endMs = Date.parse(endsAt);
    if (Number.isFinite(endMs) && nowMs > endMs) return false;
  }
  return true;
}
