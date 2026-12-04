import sampleSpeakingJson from './speaking-test.sample.json';
import { countWords } from './writing-diff';
import type {
  SpeakingQuestion,
  SpeakingQuestionGradingResult,
  SpeakingSampleAnswer,
  SpeakingTest,
  SpeechRevisionComparison,
  WordPronunciationToken,
} from './speaking.types';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function getSpeakingTestCatalog(): Promise<SpeakingTest[]> {
  const base = sampleSpeakingJson as unknown as SpeakingTest;
  return base.status === 'published' ? [base] : [];
}

export async function getSpeakingTestBySlug(slug: string): Promise<SpeakingTest> {
  const base = sampleSpeakingJson as unknown as SpeakingTest;
  if (slug === base.slug) {
    return base;
  }

  const readableTitle = slug
    .split('-')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');

  return {
    ...base,
    slug,
    title: readableTitle || base.title,
  };
}

function findQuestionInTest(
  test: SpeakingTest,
  questionNumber: number
): SpeakingQuestion | undefined {
  for (const part of test.parts) {
    const found = part.questions.find((q) => q.questionNumber === questionNumber);
    if (found) return found;
  }
  return undefined;
}

const MOCK_IPA_LEXICON: Record<
  string,
  { ipa: string; score: number; errorType?: WordPronunciationToken['errorType']; feedback?: string }
> = {
  usually: {
    ipa: '/ˈjuː.ʒu.ə.li/',
    score: 72,
    errorType: 'mispronunciation',
    feedback: 'Chú ý âm /ʒ/ ở âm tiết thứ hai; tránh đọc cứng thành /z/ hoặc /dʒ/.',
  },
  morning: {
    ipa: '/ˈmɔː.nɪŋ/',
    score: 91,
    errorType: 'none',
    feedback: 'Phát âm rõ ràng, giữ tốt âm mũi /ŋ/ ở cuối từ.',
  },
  breakfast: {
    ipa: '/ˈbrek.fəst/',
    score: 68,
    errorType: 'mispronunciation',
    feedback: 'Âm tiết đầu đọc là /brek/ (nguyên âm ngắn), không đọc là /breɪk/.',
  },
  schedule: {
    ipa: '/ˈʃed.juːl/',
    score: 54,
    errorType: 'mispronunciation',
    feedback: 'Thiếu âm cuối /l/ và nhấn sai trọng âm. Nên đọc rõ trọng âm rơi vào âm tiết 1.',
  },
  practical: {
    ipa: '/ˈpræk.tɪ.kəl/',
    score: 76,
    errorType: 'mispronunciation',
    feedback: 'Cần mở khẩu hình rõ hơn cho nguyên âm /æ/ và giữ nhẹ âm tiết cuối /kəl/.',
  },
  tutorials: {
    ipa: '/tjuːˈtɔː.ri.əlz/',
    score: 58,
    errorType: 'mispronunciation',
    feedback: 'Trọng âm rơi vào âm tiết thứ 2 (/ˈtɔː/) và nhớ bật nhẹ âm cuối /z/.',
  },
  responsibilities: {
    ipa: '/rɪˌspɒn.səˈbɪl.ə.tiz/',
    score: 64,
    errorType: 'mispronunciation',
    feedback: 'Từ dài 6 âm tiết: chú ý trọng âm chính ở /ˈbɪl/ để giữ nhịp tự nhiên.',
  },
  flexibility: {
    ipa: '/ˌflek.səˈbɪl.ə.ti/',
    score: 74,
    errorType: 'mispronunciation',
    feedback: 'Âm /ks/ ở giữa hơi bị nuốt; tách nhẹ "flek-sə-BI-lə-ti".',
  },
  instructor: {
    ipa: '/ɪnˈstrʌk.tər/',
    score: 52,
    errorType: 'omission',
    feedback: 'Bị rơi cụm phụ âm /str/. Tập nối mượt /ɪn-strʌk-tər/.',
  },
  immediately: {
    ipa: '/ɪˈmiː.di.ət.li/',
    score: 78,
    errorType: 'none',
    feedback: 'Phát âm tương đối tốt, chú ý giữ nguyên âm dài /iː/ ở âm tiết thứ 2.',
  },
  comfortable: {
    ipa: '/ˈkʌmf.tə.bəl/',
    score: 56,
    errorType: 'mispronunciation',
    feedback: 'Thường đọc 3 âm tiết /ˈkʌmf.tə.bəl/, tránh tách thành 4 âm tiết cứng.',
  },
};

const MOCK_USER_TRANSCRIPTS: Record<number, { actual: string; polished: string }> = {
  1: {
    actual:
      'Usually right after waking up in the morning, I drink a glass of warm water and check my schedule before making breakfast. It helps me feel comfortable and ready for work.',
    polished:
      'Usually, right after waking up in the morning, I drink a glass of warm water and review my schedule before preparing breakfast, which helps me feel refreshed and ready for the day.',
  },
  2: {
    actual:
      'Yes, my morning routine changed a lot. When I was a child, my parents prepared breakfast and I just rushed to school, but now I wake up earlier to organize my schedule calmly.',
    polished:
      'Yes, my morning routine has changed considerably. As a child, my parents took care of breakfast while I hurried off to school, whereas nowadays I wake up earlier to organize my schedule at a calmer pace.',
  },
  3: {
    actual:
      'A practical skill I learned recently is video editing. I started learning it through free online tutorials on weekends because I wanted to make short travel videos. I use it twice a week and it feels very useful and comfortable now.',
    polished:
      'A practical skill I recently picked up is basic video editing. I taught myself through free online tutorials on weekends so I could put together neat short clips from my trips. I now use it a couple of times a week, and it has become genuinely useful for both personal and work projects.',
  },
  4: {
    actual:
      'I think adults find it harder because they have many work and family responsibilities, so they have less free time to practice. Younger people usually have a more flexible schedule for learning.',
    polished:
      'I think adults often struggle more because they have to juggle demanding work and family responsibilities, leaving very little time for focused practice. Younger learners, by contrast, usually benefit from a more flexible schedule.',
  },
  5: {
    actual:
      'Online courses give great flexibility and save travel time, so more people choose them. However, for practical skills, having an instructor give feedback immediately is still very important.',
    polished:
      'Online courses offer remarkable flexibility and save commuting time, which explains their growing popularity. Nevertheless, when it comes to hands-on practical skills, receiving immediate guidance from an in-person instructor remains irreplaceable.',
  },
};

function buildWordTokens(sentence: string): WordPronunciationToken[] {
  const words = sentence.split(/\s+/).filter(Boolean);
  return words.map((rawWord, idx) => {
    const clean = rawWord.toLowerCase().replace(/[^a-z']/g, '');
    const match = MOCK_IPA_LEXICON[clean];
    if (match) {
      return {
        word: rawWord,
        accuracyScore: match.score,
        ipa: match.ipa,
        errorType: match.errorType ?? 'none',
        feedback: match.feedback,
      };
    }

    // Deterministic pleasant distribution for remaining words
    const hash = (clean.length * 17 + idx * 13) % 25;
    const score = Math.min(99, 78 + hash);
    return {
      word: rawWord,
      accuracyScore: score,
      ipa: `/${clean || rawWord.toLowerCase()}/`,
      errorType: score < 80 ? 'mispronunciation' : 'none',
      feedback:
        score >= 80
          ? 'Phát âm rõ ràng, tự nhiên và dễ nghe với người bản xứ.'
          : 'Có thể kéo rõ hơn nguyên âm chính và giữ âm cuối nhẹ nhàng.',
    };
  });
}

function buildExtraSamples(
  questionNumber: number,
  baseSamples: SpeakingSampleAnswer[]
): SpeakingSampleAnswer[] {
  const first = baseSamples[0];
  const extraBand75: SpeakingSampleAnswer = {
    id: `sp-q${questionNumber}-b75`,
    band: 7.5,
    title: 'Band 7.5 Sample',
    text:
      first?.text
        ? first.text
            .replace(/substantial|tremendously|bandwidth/gi, 'very')
            .replace(/Whereas/gi, 'While')
        : 'I usually try to keep my answer clear, structured, and supported with a concrete example from daily life.',
    wordCount: first ? first.wordCount : 19,
    keyVocabulary: first?.keyVocabulary?.slice(0, 2) ?? ['daily life', 'concrete example'],
  };

  const merged = [...baseSamples, extraBand75];
  return merged.filter(
    (s, idx, arr) => arr.findIndex((item) => item.id === s.id) === idx
  );
}

/**
 * Placeholder service: submits a recorded/uploaded Speaking answer for AI grading.
 * Replace with `POST /api/speaking/submit` (FormData with audio file) when Backend is ready.
 */
export async function submitSpeakingAnswer(payload: {
  testSlug: string;
  questionNumber: number;
  audioBlob: Blob | File;
  speakingTimeSeconds: number;
}): Promise<SpeakingQuestionGradingResult> {
  await sleep(1150);

  const test = await getSpeakingTestBySlug(payload.testSlug);
  const question = findQuestionInTest(test, payload.questionNumber);
  const mockPair = MOCK_USER_TRANSCRIPTS[payload.questionNumber] ?? MOCK_USER_TRANSCRIPTS[1];

  const actualWords = buildWordTokens(mockPair.actual);
  const avgAccuracy = Math.round(
    actualWords.reduce((sum, item) => sum + item.accuracyScore, 0) /
      Math.max(1, actualWords.length)
  );

  const speakingTime = Math.max(
    question?.minRecordingSeconds ?? 5,
    Math.round(payload.speakingTimeSeconds || 18)
  );

  const pronScore = avgAccuracy >= 85 ? 7.5 : avgAccuracy >= 75 ? 7.0 : 6.5;
  const trScore = payload.questionNumber === 3 ? 7.5 : 7.0;
  const fcScore = speakingTime >= (question?.minRecordingSeconds ?? 5) ? 7.5 : 6.5;
  const lrScore = 7.0;
  const graScore = 7.0;
  const overallBand =
    Math.round(((pronScore + trScore + fcScore + lrScore + graScore) / 5) * 2) / 2;

  return {
    questionNumber: payload.questionNumber,
    overallBand,
    speakingTimeSeconds: speakingTime,
    wordCount: countWords(mockPair.actual),
    pronunciation: {
      accuracyPercent: avgAccuracy,
      polishedTranscript: mockPair.polished,
      actualTranscriptWords: actualWords,
      maleAudioUrl: null,
      femaleAudioUrl: null,
    },
    summaryMetrics: {
      vocabularyComplexity:
        overallBand >= 7.5 ? 'C1 - Advanced' : 'B2 - Upper Intermediate',
      vocabularyRepetition: 'Low',
    },
    criteria: {
      pronunciation: {
        score: pronScore,
        comment:
          'Ngữ điệu tự nhiên và dễ hiểu. Cần chú ý thêm một số từ đa âm tiết có trọng âm đặc biệt và âm cuối /s/, /z/, /l/ (bấm vào các từ màu vàng/đỏ phía trên để xem IPA chi tiết).',
      },
      taskResponse: {
        score: trScore,
        comment:
          'Trả lời trực diện câu hỏi và có mở rộng ý kèm lý do/ví dụ thực tế phù hợp với ngữ cảnh IELTS Speaking.',
      },
      fluencyCoherence: {
        score: fcScore,
        comment:
          'Tốc độ nói ổn định, ít ngập ngừng kéo dài. Có sử dụng từ nối tự nhiên ("before", "whereas", "however") để liên kết mạch ý.',
      },
      lexicalResource: {
        score: lrScore,
        comment:
          'Vốn từ phù hợp chủ đề, ít lặp từ. Có thể bổ sung thêm idiomatic expressions và collocation tự nhiên hơn để chạm Band 8.0.',
      },
      grammaticalRangeAccuracy: {
        score: graScore,
        comment:
          'Kết hợp tốt câu đơn và câu phức (mệnh đề thời gian, mệnh đề quan hệ). Chú ý kiểm soát thì quá khứ và hòa hợp chủ-vị khi nói nhanh.',
      },
    },
    samples: buildExtraSamples(payload.questionNumber, question?.samples ?? []),
  };
}

/**
 * Placeholder service: rewrites spoken transcript to sound more natural and idiomatic.
 * Replace with `POST /api/speaking/revise` (mode: 'naturalness').
 */
export async function requestNaturalSpeech(
  questionNumber: number,
  originalText: string
): Promise<SpeechRevisionComparison> {
  await sleep(600);
  const cleanOriginal =
    originalText.trim() ||
    (MOCK_USER_TRANSCRIPTS[questionNumber]?.actual ?? MOCK_USER_TRANSCRIPTS[1].actual);

  const revisedText = cleanOriginal
    .replace(/\bUsually right after waking up in the morning,/gi, 'First thing in the morning,')
    .replace(/\bfeel comfortable and ready for work/gi, 'feel refreshed and mentally set for the day')
    .replace(/\bchanged a lot/gi, 'shifted quite a bit')
    .replace(/\bprepared breakfast/gi, 'took care of breakfast')
    .replace(/\bstarted learning it through free online tutorials/gi, 'picked it up through free YouTube tutorials')
    .replace(/\bvery useful and comfortable now/gi, 'genuinely handy and second nature to me now')
    .replace(/\bhave many work and family responsibilities/gi, 'are constantly juggling work and family commitments')
    .replace(/\bgive great flexibility/gi, 'offer unbeatable flexibility');

  const finalRevised =
    revisedText === cleanOriginal
      ? `To be honest, ${cleanOriginal.charAt(0).toLowerCase()}${cleanOriginal.slice(1)} On top of that, it really makes a noticeable difference in my day-to-day routine.`
      : revisedText;

  return {
    questionNumber,
    mode: 'naturalness',
    originalText: cleanOriginal,
    revisedText: finalRevised,
    originalWordCount: countWords(cleanOriginal),
    revisedWordCount: countWords(finalRevised),
    maleAudioUrl: null,
    femaleAudioUrl: null,
  };
}

/**
 * Placeholder service: upgrades vocabulary and complex structures to Band 8.0+ speech.
 * Replace with `POST /api/speaking/revise` (mode: 'enhanced').
 */
export async function requestEnhancedSpeech(
  questionNumber: number,
  originalText: string
): Promise<SpeechRevisionComparison> {
  await sleep(650);
  const cleanOriginal =
    originalText.trim() ||
    (MOCK_USER_TRANSCRIPTS[questionNumber]?.actual ?? MOCK_USER_TRANSCRIPTS[1].actual);

  const enhancedByQuestion: Record<number, string> = {
    1: 'The very first thing I do upon waking up is hydrate with a large glass of warm water, then glance over my daily priorities before preparing a light breakfast. That brief ritual puts me in a calm, focused frame of mind for the rest of the day.',
    2: 'My morning routine has evolved dramatically since childhood. Back then, my parents handled everything while I scrambled to catch the school bus, whereas nowadays I deliberately wake up earlier to savor a unhurried start before diving into work.',
    3: 'One genuinely practical skill I have cultivated over the past few months is video editing. Initially, I taught myself through curated online tutorials over the weekends so I could assemble concise highlights from my travels. I now rely on it a couple of times a week, and it has proven invaluable for storytelling and workplace presentations alike.',
    4: 'From my perspective, adults encounter steeper hurdles mainly due to competing life commitments and mental fatigue. While younger learners inhabit structured environments tailored for rapid habit formation, adults must carve out time for deliberate practice amid demanding careers and family duties.',
    5: 'While online courses will undeniably expand thanks to their unmatched convenience and affordability, I remain skeptical that they will render traditional classrooms obsolete. Mastering hands-on skills still depends heavily on real-time physical demonstrations and nuanced feedback from an experienced mentor.',
  };

  const revisedText = enhancedByQuestion[questionNumber] ?? enhancedByQuestion[1];

  return {
    questionNumber,
    mode: 'enhanced',
    originalText: cleanOriginal,
    revisedText,
    originalWordCount: countWords(cleanOriginal),
    revisedWordCount: countWords(revisedText),
    maleAudioUrl: null,
    femaleAudioUrl: null,
  };
}

/**
 * Placeholder service: synthesizes or fetches downloadable audio for Male/Female voice.
 * Replace with `POST /api/speaking/tts` returning an MP3/WAV URL when Backend is connected.
 * Currently generates a valid short WAV chime/placeholder blob so Download Male/Female works cleanly offline.
 */
export async function synthesizeSpeechAudio(
  text: string,
  voice: 'male' | 'female'
): Promise<{ audioUrl: string; filename: string }> {
  await sleep(250);
  const sampleRate = 22050;
  const durationSec = Math.min(3, Math.max(1, Math.ceil(countWords(text) / 35)));
  const numSamples = sampleRate * durationSec;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  // Subtle soft tone envelope (distinct pitch for male vs female mock download)
  const freq = voice === 'male' ? 165 : 260;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const envelope = Math.sin(Math.min(1, t / 0.15) * (Math.PI / 2)) *
      Math.max(0, 1 - t / durationSec);
    const sample = Math.sin(2 * Math.PI * freq * t) * 0.08 * envelope;
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  const audioUrl = URL.createObjectURL(blob);
  const filename = `ielts-speaking-${voice}-sample.wav`;
  return { audioUrl, filename };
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
