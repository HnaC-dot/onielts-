import { afterEach, describe, expect, it, vi } from "vitest";
import { catalogMetadata, catalogSelection } from "@/lib/catalog-seo";
import { buildNextMetadata, buildCollectionItemListJsonLd } from "@/lib/seo";
import { buildAttemptModeKey, buildDraftStorageKey, buildModeKey, rememberActiveExamAttempt, scopeExamStorageKey } from "@/lib/exam-session";
import { readResume, rememberStudy } from "@/lib/study-resume";

const tests = Array.from({ length: 60 }, (_, i) => ({ source: i < 30 ? "Series A" : "Series B" }));
describe("Catalog URLs", () => {
  it.each(["Reading", "Listening", "Writing", "Speaking"] as const)("keeps page 2 distinct for %s", skill => {
    const key = skill === "Listening" ? "collection" : "source";
    const path = (skill === "Reading" || skill === "Listening" ? "/tests/" : "/") + skill.toLowerCase();
    const page = catalogSelection(tests, t => t.source, { page: "2", [key]: " Series A " }, key, path);
    const meta = catalogMetadata(skill, page, false);
    expect(meta.pathname).toBe(path + "?" + key + "=Series+A&page=2");
    expect(meta.title).toContain("Trang 2");
    expect(meta.description).toContain("25–30");
    expect(page.pagination.pageItems).toHaveLength(6);
    const built = buildNextMetadata(meta);
    const schema = buildCollectionItemListJsonLd({ ...meta, name: meta.title, items: [] });
    expect(built.alternates?.canonical).toBe(schema.url);
    expect(built.openGraph?.url).toBe(schema.url);
  });
  it("does not echo unrecognized filters and normalizes out-of-range pages", () => {
    const first = catalogSelection(tests, t => t.source, { source: "invalid", page: "-1" }, "source", "/writing");
    expect(first.canonical).toBe("/writing");
    expect(catalogMetadata("Writing", first, true).title).not.toContain("invalid");
    const last = catalogSelection(tests, t => t.source, { page: "9999" }, "source", "/writing");
    expect(last.canonical).toBe("/writing?page=3");
    expect(catalogSelection(tests, t => t.source, { page: "2" }, "source", "/writing", true).canonical).toBe("/writing");
  });
});

const owner = "learner";
const slug = "ielts-lesson";
const title = "Exam one";
function browserStore() {
  const data = new Map<string, string>();
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) };
  vi.stubGlobal("localStorage", storage);
  const set = (key: string, value: string) => storage.setItem(scopeExamStorageKey(owner, key), value);
  return { data, storage, set };
}
afterEach(() => vi.unstubAllGlobals());
describe("Study resume", () => {
  it.each(["full", "part", "group"] as const)("restores the active %s draft for its owner only", mode => {
    const { storage, set, data } = browserStore();
    const group = "group-1";
    const modeKey = buildModeKey(mode, 1, group);
    const attempt = "b".repeat(32);
    const key = buildAttemptModeKey(modeKey, attempt);
    rememberActiveExamAttempt({ getItem: storage.getItem, setItem: set }, slug, modeKey, attempt);
    const draftKey = buildDraftStorageKey(slug, key);
    set(draftKey, JSON.stringify({ testSlug: slug, modeKey: key, answers: { q1: "private" } }));
    rememberStudy(owner, { skill: mode === "group" ? "listening" : "reading", slug, title, section: 1, mode, group });
    const href = readResume(owner, storage)?.href;
    expect(href).toBe("/tests/" + slug + "?mode=" + mode + (mode === "full" ? "" : "&part=2") + (mode === "group" ? "&group=group-1" : ""));
    expect(readResume("other", storage)).toBeNull();
    expect(data.get(scopeExamStorageKey(owner, "resume:v1"))).not.toContain("private");
    data.delete(scopeExamStorageKey(owner, draftKey));
    expect(readResume(owner, storage)).toBeNull();
  });
  it.each(["writing", "speaking"] as const)("checks the saved %s work before offering resume", skill => {
    const { storage, set } = browserStore();
    const key = "on-ielts:" + skill + "-session:" + slug;
    rememberStudy(owner, { skill, title, slug });
    set(key, JSON.stringify({ answers: { 1: "  " }, part2Notes: "" }));
    expect(readResume(owner, storage)).toBeNull();
    set(key, JSON.stringify(skill === "writing" ? { answers: { 2: "Essay" } } : { gradedByQuestion: { 1: {} } }));
    expect(readResume(owner, storage)?.href).toBe("/" + skill + "/" + slug);
    expect(readResume("other", storage)).toBeNull();
  });
  it("ignores malformed, unavailable and unsafe local state", () => {
    const { storage, set } = browserStore();
    set("resume:v1", "{");
    expect(readResume(owner, storage)).toBeNull();
    rememberStudy(owner, { skill: "writing", title, slug: "../../auth" });
    expect(readResume(owner, storage)).toBeNull();
    expect(readResume(owner, { getItem() { throw new Error(); } })).toBeNull();
  });
});
