import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearVocabAudioCachesForTest,
  isSingleDictionaryWord,
  pickDictionaryAudioUrl,
  playVocabAudio,
  resolveDictionaryAudioUrl,
} from "../src/lib/vocab-audio";

describe("vocabulary audio: client-side Free Dictionary API priority for single words", () => {
  beforeEach(() => {
    clearVocabAudioCachesForTest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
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

    const usOnly = [
      { phonetics: [{ audio: "//api.dictionaryapi.dev/media/pronunciations/en/region-us.mp3" }] },
    ];
    expect(pickDictionaryAudioUrl(usOnly, "en-GB")).toBe(
      "https://api.dictionaryapi.dev/media/pronunciations/en/region-us.mp3"
    );

    const untrusted = [
      { phonetics: [{ audio: "http://127.0.0.1/evil.mp3" }, { audio: "https://evil.example/x.mp3" }] },
    ];
    expect(pickDictionaryAudioUrl(untrusted, "en-GB")).toBeNull();
  });

  it("caches resolved Dictionary API URLs per word & accent", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            phonetics: [
              { audio: "https://api.dictionaryapi.dev/media/pronunciations/en/process-1-uk.mp3" },
            ],
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const first = await resolveDictionaryAudioUrl("Process", "en-GB");
    const second = await resolveDictionaryAudioUrl("process", "en-GB");
    expect(first).toBe("https://api.dictionaryapi.dev/media/pronunciations/en/process-1-uk.mp3");
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("plays Free Dictionary API audio directly in browser for single words without calling /api/vocabulary/tts", async () => {
    const playedSrcs: string[] = [];
    vi.stubGlobal("window", {
      localStorage: { getItem: () => null, setItem: () => {} },
    });
    vi.stubGlobal(
      "Audio",
      class FakeAudio {
        src: string;
        playbackRate = 1;
        currentTime = 0;
        constructor(src: string) {
          this.src = src;
        }
        pause() {}
        async play() {
          playedSrcs.push(this.src);
        }
      }
    );

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("api.dictionaryapi.dev/api/v2/entries/en/process")) {
        return new Response(
          JSON.stringify([
            {
              phonetics: [
                { audio: "https://api.dictionaryapi.dev/media/pronunciations/en/process-1-uk.mp3" },
              ],
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      throw new Error(`Should not have fetched ${url}`);
    });

    await playVocabAudio("process", { accent: "en-GB", rate: 1 });
    expect(playedSrcs).toEqual([
      "https://api.dictionaryapi.dev/media/pronunciations/en/process-1-uk.mp3",
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back to /api/vocabulary/tts for multi-word phrases and words without Dictionary audio", async () => {
    const playedSrcs: string[] = [];
    vi.stubGlobal("window", {
      localStorage: { getItem: () => null, setItem: () => {} },
    });
    vi.stubGlobal(
      "Audio",
      class FakeAudio {
        src: string;
        playbackRate = 1;
        currentTime = 0;
        constructor(src: string) {
          this.src = src;
        }
        pause() {}
        async play() {
          playedSrcs.push(this.src);
        }
      }
    );
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-tts");

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("api.dictionaryapi.dev/api/v2/entries/en/visual")) {
        return new Response(JSON.stringify([{ phonetics: [{ audio: "" }] }]), { status: 200 });
      }
      if (url.startsWith("/api/vocabulary/tts?")) {
        return new Response(new Uint8Array(200).fill(0x55), {
          status: 200,
          headers: { "content-type": "audio/mpeg" },
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    await playVocabAudio("related to", { accent: "en-GB", rate: 1 });
    await playVocabAudio("visual", { accent: "en-GB", rate: 1 });

    expect(playedSrcs).toEqual(["blob:mock-tts", "blob:mock-tts"]);
    // 1 call for "related to" (TTS only) + 2 calls for "visual" (Dictionary API + TTS fallback)
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
