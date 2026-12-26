/**
 * Browser-side audio decoder & resampler that produces mono 16-bit PCM WAV
 * compatible with Azure AI Speech Pronunciation Assessment REST API.
 * - Keeps 16 kHz across full IELTS Part 2 duration (<= 125s, <= 4.0 MB) for maximum
 *   phoneme precision while remaining safely below Vercel Hobby's 4.5 MB request limit.
 * - Falls back to 8 kHz only if an uploaded/recorded clip exceeds 4.1 MB (~128s at 16 kHz).
 */

const HIGH_QUALITY_MAX_SEC = 125;
const HIGH_SAMPLE_RATE = 16000;
const LONG_SAMPLE_RATE = 8000;
const SILENCE_AMPLITUDE_THRESHOLD = 0.008;
const SILENCE_PAD_SECONDS = 0.2;
const MIN_TRIMMED_SECONDS = 0.6;
const TARGET_PEAK_AMPLITUDE = 0.85;
const MIN_NORMALIZE_PEAK = 0.015;
const MAX_NORMALIZE_GAIN = 6.0;

/**
 * Removes DC offset and gently boosts quiet microphone recordings so soft English
 * consonants (/s/, /t/, /d/, /n/, /θ/) remain crisp for Azure Speech recognition
 * without clipping or amplifying pure room silence.
 */
export function normalizeSpeechSamples(samples: Float32Array): Float32Array {
  if (samples.length === 0) return samples;

  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i];
  }
  const dcOffset = sum / samples.length;

  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i] - dcOffset);
    if (abs > peak) peak = abs;
  }

  if (peak < MIN_NORMALIZE_PEAK) return samples;

  const gain =
    peak < TARGET_PEAK_AMPLITUDE
      ? Math.min(MAX_NORMALIZE_GAIN, TARGET_PEAK_AMPLITUDE / peak)
      : peak > 0.99
      ? TARGET_PEAK_AMPLITUDE / peak
      : 1;

  if (Math.abs(dcOffset) < 1e-4 && Math.abs(gain - 1) < 0.05) {
    return samples;
  }

  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const val = (samples[i] - dcOffset) * gain;
    out[i] = val > 1 ? 1 : val < -1 ? -1 : val;
  }
  return out;
}

/**
 * Safely trims dead leading & trailing silence from mono PCM samples while keeping
 * 200ms natural padding on both ends so Azure Speech uploads and processes faster
 * without clipping initial/final consonants.
 */
export function trimLeadingTrailingSilence(
  samples: Float32Array,
  sampleRate: number
): Float32Array {
  const minSamples = Math.round(sampleRate * MIN_TRIMMED_SECONDS);
  if (samples.length <= minSamples) return samples;

  const padSamples = Math.round(sampleRate * SILENCE_PAD_SECONDS);
  let firstActive = -1;
  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i]) >= SILENCE_AMPLITUDE_THRESHOLD) {
      firstActive = i;
      break;
    }
  }
  if (firstActive === -1) return samples;

  let lastActive = samples.length - 1;
  for (let i = samples.length - 1; i >= firstActive; i--) {
    if (Math.abs(samples[i]) >= SILENCE_AMPLITUDE_THRESHOLD) {
      lastActive = i;
      break;
    }
  }

  const start = Math.max(0, firstActive - padSamples);
  const end = Math.min(samples.length, lastActive + padSamples + 1);
  if (end - start < minSamples) return samples;
  return samples.subarray(start, end);
}

function encodeMonoPcm16Wav(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM linear format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // 16-bit
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext ?? w.webkitAudioContext ?? null;
}

function getOfflineAudioContextCtor(): typeof OfflineAudioContext | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & { webkitOfflineAudioContext?: typeof OfflineAudioContext };
  return window.OfflineAudioContext ?? w.webkitOfflineAudioContext ?? null;
}

export async function convertAudioBlobToWav(
  blob: Blob,
  maxBytes = 4_100_000
): Promise<Blob | null> {
  const AudioCtx = getAudioContextCtor();
  const OfflineCtx = getOfflineAudioContextCtor();
  if (!AudioCtx || !OfflineCtx) return null;

  let decodeCtx: AudioContext | null = null;
  try {
    const arrayBuffer = await blob.arrayBuffer();
    decodeCtx = new AudioCtx();
    const decoded = await decodeCtx.decodeAudioData(arrayBuffer.slice(0));

    if (!decoded || decoded.duration <= 0.2) return null;

    let targetRate =
      decoded.duration <= HIGH_QUALITY_MAX_SEC ? HIGH_SAMPLE_RATE : LONG_SAMPLE_RATE;
    // If even 16kHz would exceed maxBytes, drop to 8kHz
    if (decoded.duration * targetRate * 2 + 44 > maxBytes) {
      targetRate = LONG_SAMPLE_RATE;
    }
    if (decoded.duration * targetRate * 2 + 44 > maxBytes) {
      return null;
    }

    const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate));
    const offline = new OfflineCtx(1, frameCount, targetRate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);

    const rendered = await offline.startRendering();
    const trimmed = trimLeadingTrailingSilence(
      rendered.getChannelData(0),
      targetRate
    );
    const channelData = normalizeSpeechSamples(trimmed);
    const wavBlob = encodeMonoPcm16Wav(channelData, targetRate);
    return wavBlob.size <= maxBytes ? wavBlob : null;
  } catch {
    return null;
  } finally {
    if (decodeCtx && decodeCtx.state !== "closed") {
      await decodeCtx.close().catch(() => {});
    }
  }
}
