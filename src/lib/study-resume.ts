import { hasMeaningfulDraftContent, buildAttemptModeKey, buildDraftStorageKey, buildModeKey, readActiveExamAttempt, scopeExamStorageKey } from "./exam-session";

type Resume = { slug: string; title: string } & (
  | { skill: "writing" | "speaking" }
  | { skill: "reading" | "listening"; mode: "full" | "part" | "group"; section: number; group?: string }
);

type StorageReader = Pick<Storage, "getItem">;
const resumeKey = (owner: string) => scopeExamStorageKey(owner, "resume:v1");

// Save only a pointer to a successfully stored draft. Never duplicate answers, audio or grades.
export function rememberStudy(owner: string | undefined, item: Resume) {
  if (!owner) return;
  try {
    const key = resumeKey(owner);
    const raw = JSON.stringify(item);
    if (localStorage.getItem(key) !== raw) localStorage.setItem(key, raw);
  } catch { /* Disabled or full storage must not interrupt autosave. */ }
}

export function clearRememberedStudy(owner: string | undefined, slug?: string) {
  if (!owner) return;
  try {
    const key = resumeKey(owner);
    if (!slug) {
      localStorage.removeItem(key);
      return;
    }
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const item = JSON.parse(raw) as Partial<Resume> | null;
    if (item?.slug === slug) {
      localStorage.removeItem(key);
    }
  } catch { /* ignore storage errors */ }
}

export function readResume(owner: string, storage: StorageReader) {
  if (!owner) return null;
  try {
    const scoped = (key: string) => storage.getItem(scopeExamStorageKey(owner, key));
    const item: Resume = JSON.parse(storage.getItem(resumeKey(owner)) || "null");
    if (!item || typeof item.slug !== "string" || !/^[a-z0-9_-]{1,220}$/i.test(item.slug) ||
        typeof item.title !== "string" || !item.title.trim()) return null;
    const { skill, slug, title } = item;
    if (skill === "writing" || skill === "speaking") {
      const draft = JSON.parse(scoped("on-ielts:" + skill + "-session:" + slug) || "null");
      if (draft?.completed === true) return null;
      const saved = skill === "writing"
        ? draft?.answers?.[1]?.trim() || draft?.answers?.[2]?.trim()
        : draft?.part2Notes?.trim() || Object.keys(draft?.gradedByQuestion ?? {}).length > 0;
      return saved ? { title, skill, href: "/" + skill + "/" + slug } : null;
    }
    if (item.skill !== "reading" && item.skill !== "listening") return null;
    if (!["full", "part", "group"].includes(item.mode) || !Number.isInteger(item.section) || item.section < 0) return null;
    if (item.mode === "group" && (!item.group || typeof item.group !== "string")) return null;
    const mode = buildModeKey(item.mode, item.section, item.group);
    const attempt = readActiveExamAttempt({ getItem: scoped }, slug, mode);
    if (!attempt) return null;
    const modeKey = buildAttemptModeKey(mode, attempt);
    const draft = JSON.parse(scoped(buildDraftStorageKey(slug, modeKey)) || "null");
    if (draft?.testSlug !== slug || draft?.modeKey !== modeKey || !hasMeaningfulDraftContent(draft)) return null;
    const query = new URLSearchParams({ mode: item.mode });
    if (item.mode !== "full") query.set("part", String(item.section + 1));
    if (item.mode === "group" && item.group) query.set("group", item.group);
    return { title, skill, href: "/tests/" + slug + "?" + query };
  } catch {
    return null;
  }
}
