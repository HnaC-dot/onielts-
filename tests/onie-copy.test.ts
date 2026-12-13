import { describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE_CONFIG } from "@/lib/appearance-shared";
import { onieAppearance, onieFeatureText, onieLabel, onieSeo } from "@/lib/onie-copy";
import vi from "../messages/vi.json";
import en from "../messages/en.json";

describe("Onie learner-facing copy", () => {
  it("updates old CMS labels without changing saved configuration or navigation", () => {
    const saved = structuredClone(DEFAULT_APPEARANCE_CONFIG);
    const hero = saved.homepage.sections.find(s => s.id === "hero")!;
    hero.titleVi = "Ôn luyện IELTS thông minh cùng AI";
    hero.subtitleEn = hero.subtitleEn.replace("feedback from Onie", "AI feedback");
    hero.ctaPrimaryHref = "/tests/AI";
    saved.footer.disclaimerVi = "Điểm AI chỉ để tham khảo.";
    saved.uiTexts["home.heroTitle"] = { vi: "Học cùng AI", en: "Study with AI" };
    const view = onieAppearance(saved);
    const displayed = view.homepage.sections.find(s => s.id === "hero")!;
    expect(displayed.titleVi).toBe("Ôn luyện IELTS thông minh cùng Onie");
    expect(displayed.subtitleEn).toBe(DEFAULT_APPEARANCE_CONFIG.homepage.sections.find(s => s.id === "hero")!.subtitleEn);
    expect(displayed.ctaPrimaryHref).toBe("/tests/AI");
    expect(view.footer.disclaimerVi).toBe("Điểm do Onie chấm chỉ để tham khảo.");
    expect(view.uiTexts["home.heroTitle"].en).toBe("Study with Onie");
    expect(hero.titleVi).toContain("cùng AI");
    expect(view.menus.adminSidebar).toEqual(saved.menus.adminSidebar);
    expect(onieAppearance(view)).toEqual(view);
  });

  it("uses Onie in both locales and legacy assessment notes", () => {
    for (const messages of [vi, en]) {
      expect(messages.home.heroTitle).toContain("Onie");
      expect(JSON.stringify(messages)).not.toMatch(/\b(?:Azure|DeepSeek|OpenAI|Gemini|ChatGPT|Groq)\b/i);
    }
    expect(onieLabel("Chấm phát âm thật bằng Azure AI Speech (Accuracy 78%)"))
      .toBe("Chấm phát âm thật bằng Onie (Accuracy 78%)");
    expect(onieLabel("DeepSeek")).toBe("Onie");
    expect(onieLabel("Bạn học với ai?")).toBe("Bạn học với ai?");
  });

  it("updates saved metadata and related article labels without touching keywords about AI or URLs", () => {
    const meta = onieSeo({
      metaTitle: "Ôn luyện IELTS thông minh cùng AI | Ôn IELTS",
      secondaryKeywords: ["AI in schools", "chấm Writing AI"],
      canonicalUrl: "https://onielts.vn/blog/AI",
      ogImageAlt: "Tự học tại nhà cùng AI trên Ôn IELTS",
      faqEn: [{ question: "AI and employment?", answer: "Get AI examiner feedback." }],
    });
    expect(meta?.metaTitle).toContain("cùng Onie");
    expect(meta?.secondaryKeywords).toEqual(["AI in schools", "chấm Writing với Onie"]);
    expect(meta?.canonicalUrl).toBe("https://onielts.vn/blog/AI");
    expect(meta?.ogImageAlt).toContain("cùng Onie");
    expect(meta?.faqEn?.[0]).toEqual({ question: "AI and employment?", answer: "Get Onie examiner feedback." });
    expect(onieFeatureText("AI pronunciation and fluency feedback")).toBe("Onie pronunciation and fluency feedback");
  });

  it("leaves exam topics alone while updating catalog feature descriptions", () => {
    expect(onieFeatureText("Education & AI. AI in schools. Hỗ trợ chấm điểm AI 4 tiêu chí."))
      .toBe("Education & AI. AI in schools. Hỗ trợ chấm điểm theo 4 tiêu chí với Onie.");
    expect(onieFeatureText("IELTS Speaking with AI pronunciation scoring."))
      .toBe("IELTS Speaking with Onie pronunciation scoring.");
  });
});
