/**
 * Zero-dependency Web Audio API synthesized sound cues for VocabLoop
 * + safe audio_url -> speechSynthesis pronunciation playback.
 */
import { speakEnglish } from "./audio-recorder";

export type VocabSoundEffect = "correct" | "combo" | "wrong" | "finish";

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!sharedCtx || sharedCtx.state === "closed") {
      sharedCtx = new Ctor();
    }
    if (sharedCtx.state === "suspended") {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType = "sine",
  gainPeak = 0.08
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playVocabSound(effect: VocabSoundEffect, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (effect === "correct") {
      playTone(ctx, 523.25, 0, 0.12, "triangle", 0.08);
      playTone(ctx, 659.25, 0.08, 0.16, "triangle", 0.08);
    } else if (effect === "combo") {
      playTone(ctx, 587.33, 0, 0.1, "triangle", 0.08);
      playTone(ctx, 739.99, 0.07, 0.1, "triangle", 0.09);
      playTone(ctx, 880, 0.14, 0.2, "sine", 0.09);
    } else if (effect === "wrong") {
      playTone(ctx, 240, 0, 0.16, "sawtooth", 0.045);
      playTone(ctx, 196, 0.11, 0.2, "sawtooth", 0.045);
    } else if (effect === "finish") {
      playTone(ctx, 523.25, 0, 0.11, "triangle", 0.08);
      playTone(ctx, 659.25, 0.09, 0.11, "triangle", 0.08);
      playTone(ctx, 783.99, 0.18, 0.12, "triangle", 0.08);
      playTone(ctx, 1046.5, 0.27, 0.28, "sine", 0.1);
    }
  } catch {
    // Ignore Web Audio errors on restricted devices
  }
}

export function playCardPronunciation(
  term: string,
  audioUrl?: string,
  accent: "en-GB" | "en-US" = "en-GB"
): void {
  if (typeof window === "undefined") return;
  const trimmedUrl = (audioUrl ?? "").trim();
  if (trimmedUrl && /^https?:\/\//i.test(trimmedUrl)) {
    try {
      const audio = new Audio(trimmedUrl);
      void audio.play().catch(() => {
        speakEnglish(term, accent);
      });
      return;
    } catch {
      // Fallback to browser TTS below
    }
  }
  speakEnglish(term, accent);
}
