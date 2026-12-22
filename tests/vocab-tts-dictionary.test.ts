import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearVocabAudioCachesForTest, playVocabAudio } from "../src/lib/vocab-audio";

describe("vocabulary audio: direct /api/vocabulary/tts playback with caching", () => {
  beforeEach(() => {
    clearVocabAudioCachesForTest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("plays single words and phrases directly via /api/vocabulary/tts without calling dead dictionary MP3 endpoints", async () => {
    const played: Array<{ src: string; rate: number }> = [];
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
          played.push({ src: this.src, rate: this.playbackRate });
        }
      }
    );
    let blobIdx = 0;
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:tts-${++blobIdx}`);

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("api.dictionaryapi.dev")) {
        throw new Error("Should not call dead api.dictionaryapi.dev audio endpoints");
      }
      if (url.startsWith("/api/vocabulary/tts?")) {
        return new Response(new Uint8Array(256).fill(0x55), {
          status: 200,
          headers: { "content-type": "audio/mpeg" },
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    await playVocabAudio("process", { accent: "en-GB", rate: 1 });
    await playVocabAudio("process", { accent: "en-GB", rate: 0.8 }); // cached blob hit
    await playVocabAudio("related to", { accent: "en-US", rate: 1 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(played).toEqual([
      { src: "blob:tts-1", rate: 1 },
      { src: "blob:tts-1", rate: 0.8 },
      { src: "blob:tts-2", rate: 1 },
    ]);
  });

  it("prefers explicit custom audioUrl when provided", async () => {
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
    const fetchMock = vi.spyOn(globalThis, "fetch");

    await playVocabAudio("process", {
      audioUrl: "https://pub-example.r2.dev/vocab/process.mp3",
    });

    expect(playedSrcs).toEqual(["https://pub-example.r2.dev/vocab/process.mp3"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
