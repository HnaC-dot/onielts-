import { describe, expect, it, vi } from "vitest";
import {
  getInflectionRootCandidates,
  lookupFreeDictionary,
} from "@/lib/dictionary-autofill";

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Free dictionary flashcard autofill", () => {
  it("generates root candidates for common English inflections", () => {
    expect(getInflectionRootCandidates("mitigating")).toContain("mitigate");
    expect(getInflectionRootCandidates("running")).toContain("run");
    expect(getInflectionRootCandidates("worked")).toContain("work");
    expect(getInflectionRootCandidates("created")).toContain("create");
    expect(getInflectionRootCandidates("policies")).toContain("policy");
    expect(getInflectionRootCandidates("boxes")).toContain("box");
    expect(getInflectionRootCandidates("mitigates")).toContain("mitigate");
    expect(getInflectionRootCandidates("climate change")).toEqual([]);
  });

  it("merges Free Dictionary IPA/POS/example and Google Translate Vietnamese meanings", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("api.dictionaryapi.dev/api/v2/entries/en/mitigate")) {
        return makeJsonResponse([
          {
            word: "mitigate",
            phonetic: "/ˈmɪtɪɡeɪt/",
            meanings: [
              {
                partOfSpeech: "verb",
                definitions: [
                  {
                    definition: "To reduce, lessen, or decrease.",
                    example: "Green roofs help mitigate extreme urban heat.",
                  },
                ],
              },
            ],
          },
        ]);
      }
      if (url.includes("translate.googleapis.com/translate_a/single")) {
        return makeJsonResponse([
          [["giảm nhẹ", "mitigate"]],
          [["verb", ["giảm nhẹ", "làm dịu", "làm giảm", "làm nhẹ bớt"]]],
          "en",
        ]);
      }
      return makeJsonResponse({ title: "No Definitions Found" }, 404);
    });

    const result = await lookupFreeDictionary("  Mitigate  ", {
      fetchImpl: fetchMock as unknown as typeof fetch,
      bypassCache: true,
    });

    expect(result).toEqual({
      ipa: "/ˈmɪtɪɡeɪt/",
      partOfSpeech: "verb",
      meaningVi: "giảm nhẹ, làm dịu, làm giảm",
      example: "Green roofs help mitigate extreme urban heat.",
    });
  });

  it("falls back to root form to recover IPA for inflected words", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith("/mitigating")) {
        return makeJsonResponse({ title: "No Definitions Found" }, 404);
      }
      if (url.endsWith("/mitigate")) {
        return makeJsonResponse([
          {
            word: "mitigate",
            phonetics: [{ text: "/ˈmɪtɪɡeɪt/", audio: "https://example.com/mitigate.mp3" }],
            meanings: [{ partOfSpeech: "verb", definitions: [] }],
          },
        ]);
      }
      if (url.includes("translate.googleapis.com/translate_a/single")) {
        return makeJsonResponse([[["giảm nhẹ", "mitigating"]], null, "en"]);
      }
      return makeJsonResponse({}, 404);
    });

    const result = await lookupFreeDictionary("mitigating", {
      fetchImpl: fetchMock as unknown as typeof fetch,
      bypassCache: true,
    });

    expect(result.ipa).toBe("/ˈmɪtɪɡeɪt/");
    expect(result.partOfSpeech).toBe("verb");
    expect(result.meaningVi).toBe("giảm nhẹ");
  });

  it("returns empty fields when neither dictionary nor translation recognizes gibberish", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("translate.googleapis.com/translate_a/single")) {
        return makeJsonResponse([[["zxqwy12345", "zxqwy12345"]], null, "en"]);
      }
      return makeJsonResponse({ title: "No Definitions Found" }, 404);
    });

    const result = await lookupFreeDictionary("zxqwy12345", {
      fetchImpl: fetchMock as unknown as typeof fetch,
      bypassCache: true,
    });

    expect(result).toEqual({
      ipa: "",
      partOfSpeech: "",
      meaningVi: "",
    });
  });

  it("stays resilient when one upstream source throws a network error", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("api.dictionaryapi.dev")) {
        throw new Error("Network timeout");
      }
      return makeJsonResponse([
        [["biến đổi khí hậu", "climate change"]],
        null,
        "en",
      ]);
    });

    const result = await lookupFreeDictionary("climate change", {
      fetchImpl: fetchMock as unknown as typeof fetch,
      bypassCache: true,
    });

    expect(result).toEqual({
      ipa: "",
      partOfSpeech: "",
      meaningVi: "biến đổi khí hậu",
    });
  });
});
