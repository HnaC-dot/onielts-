import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  azureScoreToIeltsBand,
  parsePcmWav,
  prepareTtsPlainText,
  splitWavIntoSilenceChunks,
  wrapPcmAsWav,
} from "@/lib/azure-speech";
import { normalizeSpeechSamples, trimLeadingTrailingSilence } from "@/lib/audio-wav";

describe("Azure AI Speech — Neural Female TTS & Real Pronunciation Assessment", () => {
  it("normalizes Speaking prompts and markdown bullets cleanly for SSML TTS", () => {
    const raw =
      "Describe a quiet place.\nYou should say:\n• **Where** it is\n• *Why* you like it";
    expect(prepareTtsPlainText(raw)).toBe(
      "Describe a quiet place. You should say:. Where it is. Why you like it"
    );
  });

  it("maps Azure acoustic pronunciation scores to 0.5-increment IELTS bands (full 0.0–9.0 range)", () => {
    expect(azureScoreToIeltsBand(97)).toBe(9.0);
    expect(azureScoreToIeltsBand(95)).toBe(8.5);
    expect(azureScoreToIeltsBand(88)).toBe(8.0);
    expect(azureScoreToIeltsBand(82)).toBe(7.5);
    expect(azureScoreToIeltsBand(76)).toBe(7.0);
    expect(azureScoreToIeltsBand(70)).toBe(6.5);
    expect(azureScoreToIeltsBand(62)).toBe(6.0);
    expect(azureScoreToIeltsBand(45)).toBe(5.0);
    expect(azureScoreToIeltsBand(15)).toBe(3.0);
    expect(azureScoreToIeltsBand(0)).toBe(0.0);
  });

  it("parses valid mono PCM WAV headers, rejects invalid buffers, and splits long Part 2 WAVs at silence valleys", () => {
    expect(parsePcmWav(Buffer.from("not a wav file"))).toBeNull();

    // Build a 110-second 8kHz mono PCM WAV with an explicit silent pause around 42s and 84s
    const sampleRate = 8000;
    const totalSamples = 110 * sampleRate;
    const pcm = Buffer.alloc(totalSamples * 2);
    for (let i = 0; i < totalSamples; i++) {
      const sec = i / sampleRate;
      const inPause = (sec >= 41.5 && sec <= 42.5) || (sec >= 83.5 && sec <= 84.5);
      const val = inPause ? 0 : Math.round(Math.sin(i * 0.1) * 12000);
      pcm.writeInt16LE(val, i * 2);
    }
    const wav = wrapPcmAsWav(pcm, sampleRate);
    const parsed = parsePcmWav(wav);
    expect(parsed).not.toBeNull();
    expect(parsed!.sampleRate).toBe(8000);

    const chunks = splitWavIntoSilenceChunks(parsed!);
    // <= 28s chunk limit (Azure Speech REST 30s cap): 110s splits into >= 4 chunks
    expect(chunks.length).toBeGreaterThanOrEqual(4);

    let totalChunkPcmBytes = 0;
    for (const chunk of chunks) {
      const p = parsePcmWav(chunk);
      expect(p).not.toBeNull();
      const durationSec = p!.pcmData.length / (sampleRate * 2);
      expect(durationSec).toBeLessThanOrEqual(28);
      totalChunkPcmBytes += p!.pcmData.length;
    }
    expect(totalChunkPcmBytes).toBe(pcm.length);
  });

  it("trims dead leading/trailing silence while preserving 200ms natural speech padding", () => {
    const sr = 16000;
    // 2s leading silence + 3s speech + 2s trailing silence = 7s total
    const samples = new Float32Array(7 * sr);
    for (let i = 2 * sr; i < 5 * sr; i++) {
      samples[i] = 0.25 * Math.sin(i * 0.05);
    }
    const trimmed = trimLeadingTrailingSilence(samples, sr);
    const trimmedSec = trimmed.length / sr;
    expect(trimmedSec).toBeGreaterThanOrEqual(3.3);
    expect(trimmedSec).toBeLessThanOrEqual(3.5);
  });

  it("removes DC offset and gently normalizes quiet speech without amplifying silence", () => {
    const quietSpeech = new Float32Array(1600);
    for (let i = 0; i < quietSpeech.length; i++) {
      quietSpeech[i] = 0.04 + 0.1 * Math.sin((i / 1600) * Math.PI * 20);
    }
    const normalized = normalizeSpeechSamples(quietSpeech);
    let peak = 0;
    let sum = 0;
    for (let i = 0; i < normalized.length; i++) {
      peak = Math.max(peak, Math.abs(normalized[i]));
      sum += normalized[i];
    }
    expect(Math.abs(sum / normalized.length)).toBeLessThan(0.01);
    expect(peak).toBeGreaterThan(0.55);
    expect(peak).toBeLessThanOrEqual(0.86);

    const silence = new Float32Array(800).fill(0.001);
    expect(normalizeSpeechSamples(silence)).toBe(silence);
  });

  it("enforces auth, CSRF, rate-limit, and zero hardcoded secrets across Azure Speaking routes", () => {
    const root = process.cwd();
    const ttsSrc = fs.readFileSync(
      path.join(root, "src/app/api/speaking/tts/route.ts"),
      "utf8"
    );
    const submitSrc = fs.readFileSync(
      path.join(root, "src/app/api/speaking/submit/route.ts"),
      "utf8"
    );
    const azureLibSrc = fs.readFileSync(
      path.join(root, "src/lib/azure-speech.ts"),
      "utf8"
    );
    const speakingSvcSrc = fs.readFileSync(
      path.join(root, "src/lib/speaking-service.ts"),
      "utf8"
    );

    expect(ttsSrc).toContain("verifySameOrigin(");
    expect(ttsSrc).toContain("await getCurrentUser()");
    expect(ttsSrc).toContain("checkRateLimit(");
    expect(ttsSrc).toContain("synthesizeAzureSpeechMp3(");

    expect(submitSrc).toContain("assessPronunciationWithAzure(");
    expect(speakingSvcSrc).toContain("/api/speaking/tts");
    expect(speakingSvcSrc).toContain("convertAudioBlobToWav(");

    // Ensure key is strictly read from env vars and never hardcoded
    expect(azureLibSrc).toContain("process.env.AZURE_SPEECH_KEY");
    expect(azureLibSrc).toContain("process.env.AZURE_SPEECH_REGION");
    expect(azureLibSrc).not.toMatch(/[A-Za-z0-9]{40,}/);
  });
});
