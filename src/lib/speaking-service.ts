import type {
  SpeakingQuestionGradingResult,
  SpeakingTest,
  SpeechRevisionComparison,
  SpeechRevisionMode,
} from './speaking.types';

const MAX_SPEAKING_UPLOAD_BYTES = 3_500_000;

export class SpeakingAiServiceError extends Error {
  status: number;
  limitReached: boolean;
  loginRequired: boolean;

  constructor(
    message: string,
    opts: { status: number; limitReached?: boolean; loginRequired?: boolean }
  ) {
    super(message);
    this.name = 'SpeakingAiServiceError';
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
    limitReached?: boolean;
    loginRequired?: boolean;
  };
  return new SpeakingAiServiceError(data.error || fallbackMessage, {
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
 * Submits a recorded/uploaded Speaking answer to `POST /api/speaking/submit` for real AI transcription & grading.
 */
export async function submitSpeakingAnswer(
  payload: {
    testSlug: string;
    questionNumber: number;
    audioBlob: Blob | File;
    speakingTimeSeconds: number;
  },
  test: SpeakingTest
): Promise<SpeakingQuestionGradingResult> {
  if (test.slug !== payload.testSlug) {
    throw new SpeakingAiServiceError('Đề bài Speaking không khớp với phiên làm bài.', {
      status: 400,
    });
  }

  if (payload.audioBlob.size > MAX_SPEAKING_UPLOAD_BYTES) {
    throw new SpeakingAiServiceError(
      'Bản ghi vượt quá 3,5 MB. Bạn có thể ghi ngắn hơn hoặc tải bản M4A/MP3 nhỏ hơn.',
      { status: 413 }
    );
  }

  const form = new FormData();
  form.set('audio', payload.audioBlob, inferAudioFilename(payload.audioBlob));
  form.set('testSlug', payload.testSlug);
  form.set('questionNumber', String(payload.questionNumber));
  form.set('speakingTimeSeconds', String(Math.max(1, Math.round(payload.speakingTimeSeconds || 1))));

  const res = await fetch('/api/speaking/submit', {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    throw await parseJsonError(
      res,
      'Không thể phân tích giọng nói lúc này. Bản ghi âm của bạn vẫn được giữ nguyên.'
    );
  }

  const data = (await res.json()) as { result?: SpeakingQuestionGradingResult };
  if (!data.result) {
    throw new SpeakingAiServiceError('Phản hồi chấm bài nói từ máy chủ không đầy đủ.', {
      status: 502,
    });
  }
  return data.result;
}

async function requestSpeechRevision(
  questionNumber: number,
  mode: SpeechRevisionMode,
  originalText: string,
  questionPrompt?: string
): Promise<SpeechRevisionComparison> {
  const res = await fetch('/api/speaking/revise', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      questionNumber,
      mode,
      originalText,
      questionPrompt: questionPrompt ?? '',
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
  questionPrompt?: string
): Promise<SpeechRevisionComparison> {
  return requestSpeechRevision(questionNumber, 'naturalness', originalText, questionPrompt);
}

/**
 * Upgrades vocabulary and complex structures to Band 8.0+ speech via `POST /api/speaking/revise`.
 */
export async function requestEnhancedSpeech(
  questionNumber: number,
  originalText: string,
  questionPrompt?: string
): Promise<SpeechRevisionComparison> {
  return requestSpeechRevision(questionNumber, 'enhanced', originalText, questionPrompt);
}

/**
 * Browser SpeechSynthesis helper that selects an English Male or Female voice when available.
 */
export function speakTextWithVoice(
  text: string,
  voiceGender: 'male' | 'female',
  onEnd?: () => void
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.();
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-GB';
  utterance.rate = 0.98;
  utterance.pitch = voiceGender === 'male' ? 0.88 : 1.12;

  const voices = window.speechSynthesis.getVoices();
  const englishVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));

  if (englishVoices.length > 0) {
    const maleRegex = /daniel|alex|arthur|oliver|george|james|david|mark|male/i;
    const femaleRegex = /samantha|serena|martha|karen|kate|victoria|moira|susan|zira|female/i;
    const preferred = englishVoices.find((v) =>
      voiceGender === 'male' ? maleRegex.test(v.name) : femaleRegex.test(v.name)
    );
    utterance.voice = preferred ?? englishVoices[0];
  }

  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utterance);
}

export function stopBrowserSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
