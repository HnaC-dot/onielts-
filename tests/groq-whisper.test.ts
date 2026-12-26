import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  alignWhisperTranscriptToChunks,
  buildWhisperContextPrompt,
  isSuspiciousWhisperTranscript,
  transcribeWithGroqWhisper,
} from "@/lib/groq-whisper";
import {
  assessPronunciationWithAzureDetailed,
  wrapPcmAsWav,
} from "@/lib/azure-speech";

function makeTestWav(durationSec = 2, sampleRate = 16000): Buffer {
  const totalSamples = Math.round(durationSec * sampleRate);
  const pcm = Buffer.alloc(totalSamples * 2);
  for (let i = 0; i < totalSamples; i++) {
    pcm.writeInt16LE(Math.round(Math.sin(i * 0.08) * 9000), i * 2);
  }
  return wrapPcmAsWav(pcm, sampleRate);
}

describe("Groq Whisper Pass-1 STT & 2-Pass Azure Pronunciation Assessment", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
  });

  it("cleans markdown and examiner cues when building Whisper context prompt", () => {
    const prompt = buildWhisperContextPrompt(
      "When you go shopping, do you usually pay by **cash** or **card**? [Why?]\n• Give an example"
    );
    expect(prompt).toBe(
      "When you go shopping, do you usually pay by cash or card? Give an example"
    );
    expect(prompt.length).toBeLessThanOrEqual(180);
  });

  it("filters out Whisper silence hallucinations and verbatim prompt echoes", () => {
    const question = "When you go shopping, do you usually pay for things by cash or by card?";
    expect(isSuspiciousWhisperTranscript("", question)).toBe(true);
    expect(isSuspiciousWhisperTranscript("Thank you for watching.", question)).toBe(true);
    expect(isSuspiciousWhisperTranscript("Thanks.", question)).toBe(true);
    expect(isSuspiciousWhisperTranscript(question, question)).toBe(true);
    expect(
      isSuspiciousWhisperTranscript(
        "Actually, I often scan a QR code to pay for things because it is quick.",
        question
      )
    ).toBe(false);
  });

  it("aligns single-chunk and multi-chunk Part 2 transcripts accurately by word timestamps", () => {
    const single = alignWhisperTranscriptToChunks([{ startSec: 0, endSec: 20 }], {
      text: "Actually I often scan a QR code.",
      words: [],
    });
    expect(single).toEqual(["Actually I often scan a QR code."]);

    const multi = alignWhisperTranscriptToChunks(
      [
        { startSec: 0, endSec: 24 },
        { startSec: 24, endSec: 48 },
      ],
      {
        text: "First I open my phone then I scan a QR code",
        words: [
          { word: "First", start: 0.5, end: 1.0 },
          { word: "I", start: 1.1, end: 1.3 },
          { word: "open", start: 1.4, end: 1.8 },
          { word: "my", start: 1.9, end: 2.1 },
          { word: "phone", start: 2.2, end: 2.8 },
          { word: "then", start: 24.2, end: 24.6 },
          { word: "I", start: 24.7, end: 24.9 },
          { word: "scan", start: 25.0, end: 25.5 },
          { word: "a", start: 25.6, end: 25.8 },
          { word: "QR", start: 25.9, end: 26.4 },
          { word: "code", start: 26.5, end: 27.1 },
        ],
      }
    );
    expect(multi).toEqual(["First I open my phone", "then I scan a QR code"]);

    // Multi-chunk without word timestamps returns null so caller falls back safely
    expect(
      alignWhisperTranscriptToChunks(
        [
          { startSec: 0, endSec: 24 },
          { startSec: 24, endSec: 48 },
        ],
        { text: "Some long answer without word timestamps", words: [] }
      )
    ).toBeNull();
  });

  it("returns null cleanly when GROQ_API_KEY is unset or Groq returns 429", async () => {
    delete process.env.GROQ_API_KEY;
    const wav = makeTestWav(2);
    expect(await transcribeWithGroqWhisper(wav)).toBeNull();

    process.env.GROQ_API_KEY = "gsk_test_key";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("rate limited", { status: 429 }))
    );
    expect(await transcribeWithGroqWhisper(wav)).toBeNull();
  });

  it("runs 2-pass Groq Whisper -> Azure guided pronunciation assessment and falls back on Groq failure", async () => {
    process.env.AZURE_SPEECH_KEY = "azure_test_key";
    process.env.AZURE_SPEECH_REGION = "southeastasia";
    process.env.GROQ_API_KEY = "gsk_test_key";

    let capturedPaHeader: Record<string, unknown> | null = null;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("api.groq.com")) {
        return new Response(
          JSON.stringify({
            text: "Actually, I often scan a QR code.",
            words: [
              { word: "Actually,", start: 0.1, end: 0.5 },
              { word: "I", start: 0.5, end: 0.6 },
              { word: "often", start: 0.6, end: 0.9 },
              { word: "scan", start: 0.9, end: 1.2 },
              { word: "a", start: 1.2, end: 1.3 },
              { word: "QR", start: 1.3, end: 1.6 },
              { word: "code.", start: 1.6, end: 1.9 },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      const headers = (init?.headers ?? {}) as Record<string, string>;
      const rawPa = headers["Pronunciation-Assessment"];
      capturedPaHeader = rawPa
        ? (JSON.parse(Buffer.from(rawPa, "base64").toString("utf8")) as Record<string, unknown>)
        : null;

      return new Response(
        JSON.stringify({
          RecognitionStatus: "Success",
          NBest: [
            {
              Display: "actually i often scan a qr code",
              AccuracyScore: 76,
              FluencyScore: 82,
              ProsodyScore: 72,
              CompletenessScore: 100,
              PronScore: 77,
              Words: [
                { Word: "actually", AccuracyScore: 95, ErrorType: "None" },
                { Word: "i", AccuracyScore: 96, ErrorType: "None" },
                { Word: "often", AccuracyScore: 74, ErrorType: "None" },
                { Word: "scan", AccuracyScore: 54, ErrorType: "Mispronunciation" },
                { Word: "a", AccuracyScore: 90, ErrorType: "None" },
                { Word: "qr", AccuracyScore: 62, ErrorType: "Mispronunciation" },
                { Word: "code", AccuracyScore: 88, ErrorType: "None" },
              ],
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const wav = makeTestWav(2);
    const result = await assessPronunciationWithAzureDetailed(wav, {
      questionPrompt: "When you go shopping, do you pay by cash or by card?",
    });

    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.assessment.transcript).toBe("Actually, I often scan a QR code.");
      expect(result.assessment.words.find((w) => w.word === "scan")?.accuracyScore).toBe(54);
    }
    expect(capturedPaHeader).not.toBeNull();
    expect(capturedPaHeader!.ReferenceText).toBe("Actually, I often scan a QR code.");
    expect(capturedPaHeader!.EnableMiscue).toBe(false);

    // Now simulate Groq 503 outage -> must automatically fall back to unscripted Azure
    capturedPaHeader = null;
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("api.groq.com")) {
        return new Response("service unavailable", { status: 503 });
      }
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const rawPa = headers["Pronunciation-Assessment"];
      capturedPaHeader = rawPa
        ? (JSON.parse(Buffer.from(rawPa, "base64").toString("utf8")) as Record<string, unknown>)
        : null;
      return new Response(
        JSON.stringify({
          RecognitionStatus: "Success",
          NBest: [
            {
              Display: "I pay by card.",
              AccuracyScore: 84,
              FluencyScore: 80,
              ProsodyScore: 75,
              CompletenessScore: 100,
              PronScore: 82,
              Words: [
                { Word: "I", AccuracyScore: 95, ErrorType: "None" },
                { Word: "pay", AccuracyScore: 80, ErrorType: "None" },
                { Word: "by", AccuracyScore: 82, ErrorType: "None" },
                { Word: "card", AccuracyScore: 79, ErrorType: "None" },
              ],
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    const fallback = await assessPronunciationWithAzureDetailed(wav, {
      questionPrompt: "When you go shopping, do you pay by cash or by card?",
    });
    expect(fallback.status).toBe("ok");
    if (fallback.status === "ok") {
      expect(fallback.assessment.transcript).toBe("I pay by card.");
    }
    expect(capturedPaHeader!.ReferenceText).toBe("");
    expect(capturedPaHeader!.EnableMiscue).toBe(false);
  });
});
