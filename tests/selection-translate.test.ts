import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  isShortDictionaryQuery,
  translateSelectionText,
} from "@/lib/text-translate";

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Selection quick translation", () => {
  it("distinguishes short dictionary queries from sentences", () => {
    expect(isShortDictionaryQuery("describe")).toBe(true);
    expect(isShortDictionaryQuery("climate change")).toBe(true);
    expect(isShortDictionaryQuery("take into account")).toBe(true);
    expect(isShortDictionaryQuery("Urban green roofs help mitigate extreme heat.")).toBe(false);
    expect(isShortDictionaryQuery("Hello.")).toBe(false);
  });

  it("returns dictionary metadata (IPA, POS, meaning) for single words", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("api.dictionaryapi.dev/api/v2/entries/en/describe")) {
        return makeJsonResponse([
          {
            word: "describe",
            phonetic: "/dəˈskɹaɪb/",
            meanings: [{ partOfSpeech: "verb", definitions: [] }],
          },
        ]);
      }
      if (url.includes("translate.googleapis.com")) {
        return makeJsonResponse([
          [["mô tả", "describe"]],
          [["verb", ["miêu tả", "tả lại"]]],
          "en",
        ]);
      }
      return makeJsonResponse({}, 404);
    });

    const result = await translateSelectionText("Describe", {
      fetchImpl: fetchMock as unknown as typeof fetch,
      bypassCache: true,
    });

    expect(result).toEqual({
      text: "Describe",
      mode: "word",
      translation: "mô tả, miêu tả, tả lại",
      ipa: "/dəˈskɹaɪb/",
      partOfSpeech: "verb",
    });
  });

  it("translates full sentences and falls back to MyMemory on 429", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("translate.googleapis.com")) {
        return makeJsonResponse({ error: "Too Many Requests" }, 429);
      }
      if (url.includes("api.mymemory.translated.net")) {
        return makeJsonResponse({
          responseData: {
            translatedText: "Mái nhà xanh giúp giảm nhiệt độ mùa hè khắc nghiệt.",
            match: 1,
          },
        });
      }
      return makeJsonResponse({}, 404);
    });

    const result = await translateSelectionText(
      "Green roofs help mitigate extreme summer heat.",
      {
        fetchImpl: fetchMock as unknown as typeof fetch,
        bypassCache: true,
      }
    );

    expect(result).toEqual({
      text: "Green roofs help mitigate extreme summer heat.",
      mode: "sentence",
      translation: "Mái nhà xanh giúp giảm nhiệt độ mùa hè khắc nghiệt.",
    });
  });

  it("gates Reading/Listening exam selection translate to practice-by-part and review modes", () => {
    const engineSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/test-engine-client.tsx"),
      "utf-8"
    );
    expect(engineSrc).toContain(
      'const allowSelectionTranslate =\n    Boolean(graded) || isPreview || (!isDaily && practiceMode !== "full");'
    );
    expect(engineSrc).toContain("data-disable-translate={!allowSelectionTranslate");
    expect(engineSrc).toContain("allowTranslate={allowSelectionTranslate}");
  });
});
