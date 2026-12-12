import type { WordPronunciationToken } from "./speaking.types";

const DEFAULT_FEMALE_VOICE = "en-GB-SoniaNeural";
const DEFAULT_ASSESSMENT_LOCALE = "en-US";
const MAX_TTS_CHARS = 2500;
const CHUNK_TARGET_SECONDS = 45;
const MAX_SINGLE_REQUEST_SECONDS = 52;
const AZURE_TIMEOUT_MS = 25_000;

export interface AzurePhonemeScore {
  phoneme: string;
  accuracyScore: number;
}

export interface AzurePronunciationAssessment {
  transcript: string;
  accuracyScore: number; // 0..100
  fluencyScore: number; // 0..100
  prosodyScore: number | null; // 0..100
  completenessScore: number; // 0..100
  pronScore: number; // 0..100
  pronunciationBand: number; // 0.0..9.0 in 0.5 increments
  words: WordPronunciationToken[];
  weakSummary: string[];
  locale: string;
}

export function getAzureSpeechConfig(): {
  key: string;
  region: string;
  femaleVoice: string;
  assessmentLocale: string;
} | null {
  const key = process.env.AZURE_SPEECH_KEY?.trim() || "";
  const region = process.env.AZURE_SPEECH_REGION?.trim() || "";
  if (!key || !region) return null;
  return {
    key,
    region,
    femaleVoice: process.env.AZURE_SPEECH_TTS_VOICE_FEMALE?.trim() || DEFAULT_FEMALE_VOICE,
    assessmentLocale:
      process.env.AZURE_SPEECH_LOCALE?.trim() || DEFAULT_ASSESSMENT_LOCALE,
  };
}

export function isAzureSpeechConfigured(): boolean {
  return getAzureSpeechConfig() !== null;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Strips markdown bullets/bold markers so Neural TTS reads natural IELTS English.
 */
export function prepareTtsPlainText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\\?\*+/g, "")
    .replace(/^[•\-–—]\s+/gm, "")
    .replace(/\n+/g, ". ")
    .replace(/\s*\.\s*\./g, ".")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TTS_CHARS);
}

/**
 * Synthesizes crisp British English Neural Female speech (`en-GB-SoniaNeural` by default)
 * as MP3 via Azure AI Speech REST TTS.
 */
export async function synthesizeAzureSpeechMp3(rawText: string): Promise<Buffer> {
  const cfg = getAzureSpeechConfig();
  if (!cfg) {
    throw new Error("Azure Speech chưa được cấu hình (AZURE_SPEECH_KEY / AZURE_SPEECH_REGION).");
  }

  const text = prepareTtsPlainText(rawText);
  if (!text) {
    throw new Error("Nội dung cần đọc không được để trống.");
  }

  const voiceLang = cfg.femaleVoice.split("-").slice(0, 2).join("-") || "en-GB";
  const ssml = `<speak version="1.0" xml:lang="${escapeXml(voiceLang)}"><voice name="${escapeXml(cfg.femaleVoice)}"><prosody rate="0%">${escapeXml(text)}</prosody></voice></speak>`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AZURE_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://${encodeURIComponent(cfg.region)}.tts.speech.microsoft.com/cognitiveservices/v1`,
      {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": cfg.key,
          "Content-Type": "application/ssml+xml",
          "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
          "User-Agent": "onielts-speaking-tts",
        },
        body: ssml,
        signal: controller.signal,
      }
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(
        `Azure TTS thất bại (HTTP ${res.status})${errBody ? `: ${errBody.slice(0, 140)}` : ""}`
      );
    }

    return Buffer.from(await res.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================================
// WAV PARSING & SILENCE-AWARE CHUNKING (> 52s Part 2 support for REST API)
// ============================================================================

interface ParsedWav {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  pcmData: Buffer;
}

export function parsePcmWav(buffer: Buffer): ParsedWav | null {
  if (buffer.length < 44) return null;
  if (
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return null;
  }

  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let pcmData: Buffer | null = null;

  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(buffer.length, dataStart + chunkSize);

    if (chunkId === "fmt " && dataEnd - dataStart >= 16) {
      audioFormat = buffer.readUInt16LE(dataStart);
      numChannels = buffer.readUInt16LE(dataStart + 2);
      sampleRate = buffer.readUInt32LE(dataStart + 4);
      bitsPerSample = buffer.readUInt16LE(dataStart + 14);
    } else if (chunkId === "data") {
      pcmData = buffer.subarray(dataStart, dataEnd);
      break;
    }

    // Chunks are word-aligned
    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  // Only accept uncompressed 16-bit mono PCM at 8kHz or 16kHz (standard Azure REST PCM)
  if (
    audioFormat !== 1 ||
    numChannels !== 1 ||
    bitsPerSample !== 16 ||
    (sampleRate !== 16000 && sampleRate !== 8000) ||
    !pcmData ||
    pcmData.length < sampleRate // < 0.5s
  ) {
    return null;
  }

  return { sampleRate, numChannels, bitsPerSample, pcmData };
}

export function wrapPcmAsWav(pcm: Buffer, sampleRate: number): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * 2;
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16); // PCM fmt size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(2, 32); // Block align
  header.writeUInt16LE(16, 34); // Bits per sample
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/**
 * Splits mono 16-bit PCM WAV into <= 52s chunks at low-energy silence valleys
 * so long IELTS Part 2 answers (up to 150-180s) are assessed cleanly via Azure REST.
 */
export function splitWavIntoSilenceChunks(wav: ParsedWav): Buffer[] {
  const bytesPerSecond = wav.sampleRate * 2;
  const totalSeconds = wav.pcmData.length / bytesPerSecond;
  if (totalSeconds <= MAX_SINGLE_REQUEST_SECONDS) {
    return [wrapPcmAsWav(wav.pcmData, wav.sampleRate)];
  }

  const chunks: Buffer[] = [];
  let cursor = 0;
  const totalBytes = wav.pcmData.length;
  const windowSamples = Math.max(1, Math.round(wav.sampleRate * 0.15)); // 150ms RMS window
  const windowBytes = windowSamples * 2;

  while (cursor < totalBytes) {
    const remainingBytes = totalBytes - cursor;
    if (remainingBytes <= MAX_SINGLE_REQUEST_SECONDS * bytesPerSecond) {
      chunks.push(wrapPcmAsWav(wav.pcmData.subarray(cursor), wav.sampleRate));
      break;
    }

    // Search for the quietest pause between [35s, 50s] from cursor
    const searchStart = cursor + Math.round(35 * bytesPerSecond);
    const searchEnd = Math.min(
      totalBytes - windowBytes,
      cursor + Math.round(50 * bytesPerSecond)
    );
    let bestSplit = cursor + Math.round(CHUNK_TARGET_SECONDS * bytesPerSecond);
    let minEnergy = Number.POSITIVE_INFINITY;

    const stepBytes = Math.max(2, Math.round(wav.sampleRate * 0.05) * 2); // 50ms stride
    for (let pos = searchStart; pos < searchEnd; pos += stepBytes) {
      let energy = 0;
      for (let i = 0; i < windowBytes; i += 4) {
        const sample = wav.pcmData.readInt16LE(pos + i);
        energy += sample * sample;
      }
      if (energy < minEnergy) {
        minEnergy = energy;
        bestSplit = pos + Math.floor(windowBytes / 2);
      }
    }

    // Align to 2-byte sample boundary
    bestSplit = bestSplit - (bestSplit % 2);
    if (bestSplit <= cursor) {
      bestSplit = Math.min(totalBytes, cursor + Math.round(CHUNK_TARGET_SECONDS * bytesPerSecond));
      bestSplit = bestSplit - (bestSplit % 2);
    }

    chunks.push(wrapPcmAsWav(wav.pcmData.subarray(cursor, bestSplit), wav.sampleRate));
    cursor = bestSplit;
  }

  return chunks;
}

// ============================================================================
// AZURE PRONUNCIATION ASSESSMENT (UNSCRIPTED IELTS SPEAKING)
// ============================================================================

interface AzurePhonemeRaw {
  Phoneme?: string;
  AccuracyScore?: number;
}

interface AzureWordRaw {
  Word?: string;
  AccuracyScore?: number;
  ErrorType?: string;
  Phonemes?: AzurePhonemeRaw[];
}

interface AzureNBestRaw {
  Display?: string;
  Lexical?: string;
  AccuracyScore?: number;
  FluencyScore?: number;
  ProsodyScore?: number;
  CompletenessScore?: number;
  PronScore?: number;
  Words?: AzureWordRaw[];
}

interface AzureSttResponseRaw {
  RecognitionStatus?: string;
  DisplayText?: string;
  NBest?: AzureNBestRaw[];
}

function normalizeErrorType(
  raw?: string
): WordPronunciationToken["errorType"] {
  const lower = (raw || "").toLowerCase();
  if (lower === "mispronunciation") return "mispronunciation";
  if (lower === "omission") return "omission";
  if (lower === "insertion") return "insertion";
  return "none";
}

function buildVietnameseWordFeedback(
  word: string,
  score: number,
  errorType: WordPronunciationToken["errorType"],
  phonemes: AzurePhonemeScore[]
): string {
  const weakPhonemes = phonemes
    .filter((p) => p.accuracyScore < 72 && p.phoneme.trim())
    .sort((a, b) => a.accuracyScore - b.accuracyScore)
    .slice(0, 3)
    .map((p) => `/${p.phoneme}/`);

  if (errorType === "omission") {
    return `Từ "${word}" bị đọc lướt hoặc bỏ sót âm. Hãy đọc rõ đầy đủ các âm tiết.`;
  }
  if (errorType === "insertion") {
    return `Từ "${word}" có âm thừa so với phát âm chuẩn (${score}/100).`;
  }
  if (score >= 85) {
    return `Phát âm rõ ràng, chính xác (${score}/100).`;
  }
  if (score >= 70) {
    return weakPhonemes.length > 0
      ? `Phát âm khá rõ (${score}/100), chú ý làm nét hơn âm ${weakPhonemes.join(", ")}.`
      : `Phát âm khá rõ (${score}/100), chú ý giữ rõ âm cuối và trọng âm từ.`;
  }
  if (weakPhonemes.length > 0) {
    return `Cần luyện lại âm ${weakPhonemes.join(", ")} trong từ "${word}" (điểm ${score}/100). Bấm biểu tượng loa để nghe và lặp lại.`;
  }
  return `Từ "${word}" chưa rõ âm vị (${score}/100). Bấm biểu tượng loa để nghe phát âm chuẩn và đọc chậm lại.`;
}

/**
 * Maps Azure Speech Pronunciation Score (0..100) to an IELTS Speaking Pronunciation Band (0.0..9.0, 0.5 step).
 */
export function azureScoreToIeltsBand(pronScore: number): number {
  const clamped = Math.max(0, Math.min(100, pronScore));
  if (clamped >= 93) return 8.5;
  if (clamped >= 87) return 8.0;
  if (clamped >= 81) return 7.5;
  if (clamped >= 75) return 7.0;
  if (clamped >= 68) return 6.5;
  if (clamped >= 60) return 6.0;
  if (clamped >= 52) return 5.5;
  if (clamped >= 44) return 5.0;
  if (clamped >= 34) return 4.5;
  if (clamped >= 22) return 4.0;
  return 3.5;
}

async function callAzurePronunciationChunk(
  wavChunk: Buffer,
  sampleRate: number,
  cfg: NonNullable<ReturnType<typeof getAzureSpeechConfig>>,
  referenceText = "",
  signal?: AbortSignal
): Promise<AzureNBestRaw | null> {
  const cleanReference = referenceText.trim();
  const paConfig = {
    ReferenceText: cleanReference,
    GradingSystem: "HundredMark",
    Granularity: "Phoneme",
    Dimension: "Comprehensive",
    PhonemeAlphabet: "IPA",
    EnableMiscue: Boolean(cleanReference),
    EnableProsodyAssessment: true,
  };
  const paHeader = Buffer.from(JSON.stringify(paConfig)).toString("base64");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AZURE_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://${encodeURIComponent(cfg.region)}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=${encodeURIComponent(cfg.assessmentLocale)}&format=detailed`,
      {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": cfg.key,
          "Content-Type": `audio/wav; codecs=audio/pcm; samplerate=${sampleRate}`,
          "Pronunciation-Assessment": paHeader,
          Accept: "application/json",
        },
        body: new Uint8Array(wavChunk),
        signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
      }
    );

    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as AzureSttResponseRaw;
    if (data.RecognitionStatus !== "Success" || !data.NBest?.[0]) {
      return null;
    }
    return data.NBest[0];
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Evaluates an IELTS Speaking WAV recording via Azure AI Speech Pronunciation Assessment.
 * Returns `null` if Azure is unconfigured, the buffer is not valid PCM WAV, or no speech is detected.
 */
export async function assessPronunciationWithAzure(
  audioBuffer: Buffer,
  referenceText?: string,
  signal?: AbortSignal
): Promise<AzurePronunciationAssessment | null> {
  const cfg = getAzureSpeechConfig();
  if (!cfg) return null;

  const parsed = parsePcmWav(audioBuffer);
  if (!parsed) return null;

  const cleanReference = referenceText?.trim() || "";
  const wavChunks = splitWavIntoSilenceChunks(parsed);
  const chunkResults = await Promise.all(
    wavChunks.map((chunk) =>
      callAzurePronunciationChunk(chunk, parsed.sampleRate, cfg, cleanReference, signal)
    )
  );

  const validResults = chunkResults.filter((r): r is AzureNBestRaw => Boolean(r));
  if (validResults.length === 0) return null;

  const transcripts: string[] = [];
  const words: WordPronunciationToken[] = [];
  let totalWeight = 0;
  let accSum = 0;
  let fluSum = 0;
  let proSum = 0;
  let proWeight = 0;
  let compSum = 0;
  let pronSum = 0;

  for (const nbest of validResults) {
    const display = (nbest.Display || nbest.Lexical || "").trim();
    if (display) transcripts.push(display);

    const rawWords = nbest.Words ?? [];
    const weight = Math.max(1, rawWords.length);
    totalWeight += weight;

    accSum += (nbest.AccuracyScore ?? 0) * weight;
    fluSum += (nbest.FluencyScore ?? 0) * weight;
    compSum += (nbest.CompletenessScore ?? 100) * weight;
    pronSum += (nbest.PronScore ?? nbest.AccuracyScore ?? 0) * weight;
    if (typeof nbest.ProsodyScore === "number" && Number.isFinite(nbest.ProsodyScore)) {
      proSum += nbest.ProsodyScore * weight;
      proWeight += weight;
    }

    for (const rw of rawWords) {
      const wordText = (rw.Word || "").trim();
      if (!wordText) continue;
      const score = Math.min(100, Math.max(0, Math.round(rw.AccuracyScore ?? 0)));
      const errorType = normalizeErrorType(rw.ErrorType);
      const phonemes: AzurePhonemeScore[] = (rw.Phonemes ?? [])
        .filter((p) => typeof p.Phoneme === "string" && p.Phoneme.trim().length > 0)
        .map((p) => ({
          phoneme: p.Phoneme!.trim(),
          accuracyScore: Math.round(p.AccuracyScore ?? score),
        }));
      const ipa = phonemes.length > 0 ? `/${phonemes.map((p) => p.phoneme).join("")}/` : undefined;

      words.push({
        word: wordText,
        accuracyScore: score,
        ipa,
        errorType,
        feedback: buildVietnameseWordFeedback(wordText, score, errorType, phonemes),
      });
    }
  }

  const transcript = transcripts.join(" ").replace(/\s+/g, " ").trim();
  const minWords = cleanReference ? 1 : 2;
  if (!transcript || words.length < minWords) return null;

  const accuracyScore = Math.round(accSum / totalWeight);
  const fluencyScore = Math.round(fluSum / totalWeight);
  const prosodyScore = proWeight > 0 ? Math.round(proSum / proWeight) : null;
  const completenessScore = Math.round(compSum / totalWeight);
  const pronScore = Math.round(pronSum / totalWeight);

  // Calibrate overall IELTS Pronunciation Band from Azure's acoustic metrics
  const composite =
    prosodyScore !== null
      ? accuracyScore * 0.45 + fluencyScore * 0.25 + prosodyScore * 0.3
      : accuracyScore * 0.65 + fluencyScore * 0.35;
  const pronunciationBand = azureScoreToIeltsBand(composite);

  const weakSummary = words
    .filter((w) => w.accuracyScore < 75 || (w.errorType && w.errorType !== "none"))
    .sort((a, b) => a.accuracyScore - b.accuracyScore)
    .slice(0, 8)
    .map((w) => `${w.word} (${w.accuracyScore}/100${w.ipa ? ` ${w.ipa}` : ""})`);

  return {
    transcript,
    accuracyScore,
    fluencyScore,
    prosodyScore,
    completenessScore,
    pronScore,
    pronunciationBand,
    words,
    weakSummary,
    locale: cfg.assessmentLocale,
  };
}
