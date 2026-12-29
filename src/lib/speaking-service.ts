import type { UsageCheckResult } from "./usage-limits";
import { readSubmissionReceipt, type SubmissionReceipt } from './submission-receipt';
import { convertAudioBlobToWav } from './audio-wav';
import type {
  SpeakingQuestionGradingResult,
  SpeakingTest,
  SpeechRevisionComparison,
  SpeechRevisionMode,
} from './speaking.types';

export type SpeakingDraftResult = SpeakingQuestionGradingResult & { storageWarning?: string };

export interface PersistedSpeakingState {
  activeQuestionNumber: number;
  elapsedSeconds: number;
  part2Notes: string;
  gradedByQuestion: Record<number, SpeakingDraftResult>;
  completed?: boolean;
  updatedAt: string;
}

// Keep notes and grades together, including grades the server could not persist.
export function saveSpeakingDraft(key: string, draft: Omit<PersistedSpeakingState, 'updatedAt'>) {
  try {
    window.localStorage.setItem(key, JSON.stringify({ ...draft, updatedAt: new Date().toISOString() }));
    return true;
  } catch {
    // Storage may be disabled or full. Keep the in-memory draft available.
    return false;
  }
}

// Fits full 120s 16 kHz mono PCM WAV (3,840,044 bytes) while staying under 4 MB multipart limit (POST-030)
const MAX_SPEAKING_UPLOAD_BYTES = 3_930_000;
const MAX_TTS_CACHE_ITEMS = 40;

const ttsAudioCache = new Map<string, string>();
let activeAudioEl: HTMLAudioElement | null = null;
let activeTtsAbort: AbortController | null = null;
let activePlaybackToken = 0;
let activeEndCallback: (() => void) | null = null;

export class SpeakingAiServiceError extends Error {
  status: number;
  usage?: UsageCheckResult;
  limitReached: boolean;
  loginRequired: boolean;

  constructor(
    message: string,
    opts: { usage?: UsageCheckResult; status: number; limitReached?: boolean; loginRequired?: boolean }
  ) {
    super(message);
    this.name = 'SpeakingAiServiceError';
    this.usage = opts.usage;
    this.status = opts.status;
    this.limitReached = Boolean(opts.limitReached);
    this.loginRequired = Boolean(opts.loginRequired);
  }
}

async function parseJsonError(
  res: Response,
  fallbackMessage: string
): Promise<SpeakingAiServiceError> {
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    usage?: UsageCheckResult;
    limitReached?: boolean;
    loginRequired?: boolean;
  };
  return new SpeakingAiServiceError(data.error || fallbackMessage, {
    usage: data.usage,
    status: res.status,
    limitReached: res.status === 402 || Boolean(data.limitReached),
    loginRequired: res.status === 401 || Boolean(data.loginRequired),
  });
}

function inferAudioFilename(blob: Blob | File): string {
  if ('name' in blob && typeof blob.name === 'string' && blob.name.trim()) {
    return blob.name;
  }
  const mime = (blob.type || '').toLowerCase();
  if (mime.includes('mp4') || mime.includes('m4a')) return 'recording.m4a';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'recording.mp3';
  if (mime.includes('wav')) return 'recording.wav';
  if (mime.includes('ogg')) return 'recording.ogg';
  if (mime.includes('aac')) return 'recording.aac';
  return 'recording.webm';
}

/**
 * Submits a recorded/uploaded Speaking answer to `POST /api/speaking/submit` for real
 * Azure Speech Pronunciation Assessment + Gemini IELTS evaluation.
 */
export async function submitSpeakingAnswer(
  payload: {
    testSlug: string;
    questionNumber: number;
    audioBlob: Blob | File;
    speakingTimeSeconds: number;
    submissionId?: string;
  },
  test: SpeakingTest
): Promise<{ result: SpeakingQuestionGradingResult; usage?: UsageCheckResult; mocked?: boolean } & SubmissionReceipt> {
  if (test.slug !== payload.testSlug) {
    throw new SpeakingAiServiceError('Đề bài Speaking không khớp với phiên làm bài.', {
      status: 400,
    });
  }

  // Convert recorded/uploaded audio to mono 16-bit PCM WAV so Azure Speech can assess phonemes directly
  const wavBlob = await convertAudioBlobToWav(
    payload.audioBlob,
    MAX_SPEAKING_UPLOAD_BYTES - 64_000
  );
  const isRawWav =
    (payload.audioBlob.type || '').toLowerCase().includes('wav') ||
    inferAudioFilename(payload.audioBlob).toLowerCase().endsWith('.wav');
  if (!wavBlob && !isRawWav) {
    throw new SpeakingAiServiceError(
      'Không thể chuyển tệp âm thanh sang chuẩn PCM WAV trên trình duyệt (hoặc tệp quá dài). Vui lòng thu âm trực tiếp dưới 3 phút hoặc chọn tệp .m4a/.mp3/.wav nhỏ hơn 3,5 MB.',
      { status: 415 }
    );
  }
  const uploadBlob = wavBlob ?? payload.audioBlob;
  const uploadName = wavBlob ? 'recording.wav' : inferAudioFilename(payload.audioBlob);

  if (uploadBlob.size > MAX_SPEAKING_UPLOAD_BYTES) {
    throw new SpeakingAiServiceError(
      'Bản ghi vượt quá 3,5 MB. Bạn có thể ghi ngắn hơn hoặc tải bản M4A/MP3 nhỏ hơn.',
      { status: 413 }
    );
  }

  const form = new FormData();
  form.set('audio', uploadBlob, uploadName);
  form.set('testSlug', payload.testSlug);
  form.set('questionNumber', String(payload.questionNumber));
  form.set('speakingTimeSeconds', String(Math.max(1, Math.round(payload.speakingTimeSeconds || 1))));
  if (payload.submissionId?.trim()) {
    form.set('submissionId', payload.submissionId.trim());
  }

  const res = await fetch('/api/speaking/submit', {
    method: 'POST',
    body: form,
  });

  if (res.status === 413) {
    throw new SpeakingAiServiceError('Bản ghi tối đa 3,5 MB. Hãy rút ngắn đoạn ghi âm.', { status: 413 });
  }
  if (!res.ok) {
    throw await parseJsonError(
      res,
      'Không thể phân tích giọng nói lúc này. Bản ghi âm của bạn vẫn được giữ nguyên.'
    );
  }

  const data = (await res.json()) as { result?: SpeakingQuestionGradingResult; usage?: UsageCheckResult; mocked?: boolean } & Partial<SubmissionReceipt>;
  if (!data.result) {
    throw new SpeakingAiServiceError('Phản hồi chấm bài nói từ máy chủ không đầy đủ.', {
      status: 502,
    });
  }
  return { result: data.result, usage: data.usage, mocked: data.mocked, ...readSubmissionReceipt(data) };
}

async function requestSpeechRevision(
  questionNumber: number,
  mode: SpeechRevisionMode,
  originalText: string,
  questionPrompt?: string,
  targetBand?: number
): Promise<SpeechRevisionComparison> {
  const res = await fetch('/api/speaking/revise', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      questionNumber,
      mode,
      originalText,
      questionPrompt: questionPrompt ?? '',
      ...(typeof targetBand === 'number' ? { targetBand } : {}),
    }),
  });

  if (!res.ok) {
    throw await parseJsonError(res, 'Không thể tạo bản nâng cấp bài nói lúc này.');
  }

  const data = (await res.json()) as { comparison?: SpeechRevisionComparison };
  if (!data.comparison) {
    throw new SpeakingAiServiceError('Phản hồi nâng cấp bài nói không đầy đủ.', {
      status: 502,
    });
  }
  return data.comparison;
}

/**
 * Rewrites spoken transcript to sound more natural and idiomatic via `POST /api/speaking/revise`.
 */
export async function requestNaturalSpeech(
  questionNumber: number,
  originalText: string,
  questionPrompt?: string,
  targetBand?: number
): Promise<SpeechRevisionComparison> {
  return requestSpeechRevision(
    questionNumber,
    'naturalness',
    originalText,
    questionPrompt,
    targetBand
  );
}

/**
 * Upgrades vocabulary and complex structures to the requested target band via `POST /api/speaking/revise`.
 */
export async function requestEnhancedSpeech(
  questionNumber: number,
  originalText: string,
  questionPrompt?: string,
  targetBand?: number
): Promise<SpeechRevisionComparison> {
  return requestSpeechRevision(
    questionNumber,
    'enhanced',
    originalText,
    questionPrompt,
    targetBand
  );
}

function speakWithBrowserFallback(
  text: string,
  voiceGender: 'male' | 'female',
  token: number,
  onEnd?: () => void
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    if (token === activePlaybackToken) onEnd?.();
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-GB';
  utterance.rate = 0.98;
  utterance.pitch = voiceGender === 'male' ? 0.88 : 1.06;

  const voices = window.speechSynthesis.getVoices();
  const englishVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));

  if (englishVoices.length > 0) {
    const femaleRegex = /sonia|libby|samantha|serena|martha|karen|kate|victoria|moira|susan|zira|female/i;
    const maleRegex = /ryan|daniel|arthur|oliver|george|alex|david|mark|fred|thomas|male/i;
    const preferred =
      voiceGender === 'male'
        ? englishVoices.find((v) => maleRegex.test(v.name))
        : englishVoices.find((v) => femaleRegex.test(v.name));
    utterance.voice = preferred ?? englishVoices[0];
  }

  const finish = () => {
    if (token === activePlaybackToken) {
      const cb = activeEndCallback;
      activeEndCallback = null;
      cb?.();
    }
  };
  utterance.onend = finish;
  utterance.onerror = finish;
  window.speechSynthesis.speak(utterance);
}

function cacheTtsUrl(key: string, url: string) {
  if (ttsAudioCache.size >= MAX_TTS_CACHE_ITEMS) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) {
      const oldestUrl = ttsAudioCache.get(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
      ttsAudioCache.delete(oldestKey);
    }
  }
  ttsAudioCache.set(key, url);
}

function playCachedAudioUrl(url: string, token: number) {
  const audio = new Audio(url);
  activeAudioEl = audio;
  const finish = () => {
    if (activeAudioEl === audio) {
      activeAudioEl = null;
    }
    if (token === activePlaybackToken) {
      const cb = activeEndCallback;
      activeEndCallback = null;
      cb?.();
    }
  };
  audio.onended = finish;
  audio.onerror = finish;
  void audio.play().catch(finish);
}

/**
 * Formats Speaking promptParagraphs into natural speech text for TTS:
 * - Strips examiner-only bracketed follow-up cues such as `[Why?]` or `[Why/Why not?]`
 *   while preserving inline examples like `[e.g. by car, plane, boat]`.
 * - Avoids duplicate punctuation (`..`, `:.`) when joining Part 2 Cue Card lines.
 */
export function formatSpeakingPromptForTts(paragraphs: string[]): string {
  const cleaned = paragraphs
    .map((p) =>
      p
        .replace(/\s*\[[^\]]*\?\]\s*/g, ' ')
        // MASTER-073: Also strip parenthetical examiner follow-up cues like "(Why?)" / "(Why/Why not?)"
        // while preserving example clauses like "(e.g. by car, plane, boat)".
        .replace(
          /\s*\(\s*(?:why(?:\s*\/\s*why\s*not|\s+or\s+why\s*not)?|how|what|when|where)[^)]{0,24}\?\s*\)\s*/gi,
          ' '
        )
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean);

  return cleaned
    .map((para, idx) => {
      if (idx === cleaned.length - 1) return para;
      return /[.!?:]$/.test(para) ? para : `${para}.`;
    })
    .join(' ');
}

/**
 * Plays English text using Azure AI Speech Neural Female voice (`POST /api/speaking/tts`)
 * with in-memory blob caching and automatic fallback to browser SpeechSynthesis.
 */
export function speakTextWithVoice(
  text: string,
  voiceGender: 'male' | 'female' = 'female',
  onEnd?: () => void
): void {
  if (typeof window === 'undefined') {
    onEnd?.();
    return;
  }

  const cleaned = text.trim();
  if (!cleaned) {
    onEnd?.();
    return;
  }

  stopBrowserSpeech();
  const token = ++activePlaybackToken;
  activeEndCallback = onEnd ?? null;
  const cacheKey = cleaned.slice(0, 2500);

  const cached = ttsAudioCache.get(cacheKey);
  if (cached) {
    playCachedAudioUrl(cached, token);
    return;
  }

  const controller = new AbortController();
  activeTtsAbort = controller;

  void (async () => {
    try {
      const res = await fetch('/api/speaking/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cacheKey }),
        signal: controller.signal,
      });

      if (token !== activePlaybackToken) return;
      if (!res.ok) {
        speakWithBrowserFallback(cleaned, voiceGender, token, onEnd);
        return;
      }

      const blob = await res.blob();
      if (token !== activePlaybackToken) return;
      if (blob.size === 0) {
        speakWithBrowserFallback(cleaned, voiceGender, token, onEnd);
        return;
      }

      const url = URL.createObjectURL(blob);
      cacheTtsUrl(cacheKey, url);
      playCachedAudioUrl(url, token);
    } catch {
      if (token !== activePlaybackToken || controller.signal.aborted) return;
      speakWithBrowserFallback(cleaned, voiceGender, token, onEnd);
    } finally {
      if (activeTtsAbort === controller) {
        activeTtsAbort = null;
      }
    }
  })();
}

export function stopBrowserSpeech(): void {
  activePlaybackToken += 1;
  if (activeTtsAbort) {
    activeTtsAbort.abort();
    activeTtsAbort = null;
  }
  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl.currentTime = 0;
    activeAudioEl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  if (activeEndCallback) {
    const cb = activeEndCallback;
    activeEndCallback = null;
    cb();
  }
}
