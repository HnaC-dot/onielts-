import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { GET } from "../src/app/api/vocabulary/tts/route";
import { isSingleDictionaryWord, pickDictionaryAudioUrl } from "../src/lib/vocab-audio";

describe("vocabulary TTS: Free Dictionary API priority for single words", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("identifies single vocabulary words vs multi-word phrases and sentences", () => {
    expect(isSingleDictionaryWord("region")).toBe(true);
    expect(isSingleDictionaryWord("process")).toBe(true);
    expect(isSingleDictionaryWord("well-known")).toBe(true);
    expect(isSingleDictionaryWord("related to")).toBe(false);
    expect(isSingleDictionaryWord("have a hand in")).toBe(false);
    expect(isSingleDictionaryWord("Amassed a fortune in shipping.")).toBe(false);
  });

  it("picks accent-matched human MP3 URL from Free Dictionary API phonetics", () => {
    const payload = [
      {
        phonetics: [
          { audio: "https://api.dictionaryapi.dev/media/pronunciations/en/ubiquitous-au.mp3" },
          { audio: "https://api.dictionaryapi.dev/media/pronunciations/en/ubiquitous-uk.mp3" },
          { audio: "https://api.dictionaryapi.dev/media/pronunciations/en/ubiquitous-us.mp3" },
        ],
      },
    ];
    expect(pickDictionaryAudioUrl(payload, "en-GB")).toBe(
      "https://api.dictionaryapi.dev/media/pronunciations/en/ubiquitous-uk.mp3"
    );
    expect(pickDictionaryAudioUrl(payload, "en-US")).toBe(
      "https://api.dictionaryapi.dev/media/pronunciations/en/ubiquitous-us.mp3"
    );

    // Falls back to available US human recording when UK is absent
    const usOnly = [
      { phonetics: [{ audio: "//api.dictionaryapi.dev/media/pronunciations/en/region-us.mp3" }] },
    ];
    expect(pickDictionaryAudioUrl(usOnly, "en-GB")).toBe(
      "https://api.dictionaryapi.dev/media/pronunciations/en/region-us.mp3"
    );

    // Blocks untrusted/non-https audio hosts
    const untrusted = [
      { phonetics: [{ audio: "http://127.0.0.1/evil.mp3" }, { audio: "https://evil.example/x.mp3" }] },
    ];
    expect(pickDictionaryAudioUrl(untrusted, "en-GB")).toBeNull();
  });

  it("serves Free Dictionary API MP3 for single words with X-Vocab-Audio-Source=dictionary-api", async () => {
    const fakeMp3 = new Uint8Array(256).fill(0x55);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("api.dictionaryapi.dev/api/v2/entries/en/process")) {
        return new Response(
          JSON.stringify([
            {
              phonetics: [
                { audio: "https://api.dictionaryapi.dev/media/pronunciations/en/process-1-uk.mp3" },
                { audio: "https://api.dictionaryapi.dev/media/pronunciations/en/process-1-us.mp3" },
              ],
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url === "https://api.dictionaryapi.dev/media/pronunciations/en/process-1-uk.mp3") {
        return new Response(fakeMp3, { status: 200, headers: { "content-type": "audio/mpeg" } });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const req = new Request("https://onielts.vn/api/vocabulary/tts?lang=en-GB&text=process");
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Vocab-Audio-Source")).toBe("dictionary-api");
    expect(res.headers.get("Content-Type")).toBe("audio/mpeg");
    expect((await res.arrayBuffer()).byteLength).toBe(256);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("falls back to Google TTS when Dictionary API has no audio for a single word", async () => {
    const fakeTts = new Uint8Array(220).fill(0x66);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("api.dictionaryapi.dev/api/v2/entries/en/visual")) {
        return new Response(JSON.stringify([{ phonetics: [{ text: "/ˈvɪʒuəl/", audio: "" }] }]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("translate.googleapis.com/translate_tts")) {
        return new Response(fakeTts, { status: 200, headers: { "content-type": "audio/mpeg" } });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const req = new Request("https://onielts.vn/api/vocabulary/tts?lang=en-GB&text=visual");
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Vocab-Audio-Source")).toBe("google-tts");
    expect((await res.arrayBuffer()).byteLength).toBe(220);
  });

  it("skips Dictionary API and uses Google TTS directly for multi-word phrases", async () => {
    const fakeTts = new Uint8Array(240).fill(0x77);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("api.dictionaryapi.dev")) {
        throw new Error("Should not call Dictionary API for multi-word phrase");
      }
      if (url.includes("translate.googleapis.com/translate_tts")) {
        return new Response(fakeTts, { status: 200, headers: { "content-type": "audio/mpeg" } });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const req = new Request("https://onielts.vn/api/vocabulary/tts?lang=en-GB&text=related%20to");
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Vocab-Audio-Source")).toBe("google-tts");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
