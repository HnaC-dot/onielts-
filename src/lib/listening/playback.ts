import type { ListeningCue, ListeningEvidence, TestQuestion, TestSection } from "../types";

export function activeListeningCue(
  cues: readonly Pick<ListeningCue, "startTime" | "endTime">[],
  time: number,
): number {
  let low = 0;
  let high = cues.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (cues[mid].startTime <= time) low = mid + 1;
    else high = mid;
  }
  const index = low - 1;
  return index >= 0 && time < cues[index].endTime ? index : -1;
}

export function listeningEvidenceRange(evidence: ListeningEvidence, duration: number) {
  const { startTime, endTime } = evidence;
  if (!Number.isFinite(duration) || !Number.isFinite(startTime) || !Number.isFinite(endTime) ||
    startTime < 0 || startTime >= duration || endTime <= startTime) return null;
  return { start: startTime, end: Math.min(endTime, duration) };
}

const openingInstruction = /^(?:(?:listening\s+(?:test|part|section)|part|section|test|cd|practice)\s+(?:one|two|three|four|five|six|seven|eight|nine|ten|\d+|of the day)\b|(?:ielts\s+listening|this is the ielts listening test|version\s+\d+|following instructions from their tutor,?\s+you(?:['’]ll|\s+(?:will|are going to))\s+hear|before you (?:hear|listen)|in (?:this\s+)?(?:part|section)\b(?:\s+(?:one|two|three|four|[1-4]))?,?\s*(?:you(?:['’]ll|\s+(?:are going to|will))\s+hear|you hear)?|you(?:['’]ll|\s+(?:are going to|will))\s+hear\s+(?!that\b)|you hear (?:a|an|two|some)\b|(?:first,?\s*|now,?\s*)?you (?:first |will )?have (?:some )?time|you\s+now\s+have\s+(?:half\s+a\s+minute|one\s+minute|a\s+minute|\d+\s+(?:seconds?|minutes?))\s+to\s+check\s+your\s+answers\b|that(?:'s|’s|\s+is)\s+the\s+end\s+of\s+(?:the\s+)?(?:listening\s+)?(?:section|part|test)\b|now,?\s*listen(?: carefully)?(?: and answer|[.!]|$)|look at questions?\s+\d|there will be time for you to read|all the recordings will be played|the test is in four (?:sections|parts)|write all your answers|at the end of the test|now,?\s*turn to (?:section|part)|you will see that there is an example|that has been done for you\b|on this occasion only|you should answer the questions as you listen|listen carefully and answer|that was the example|now we (?:shall|will) begin|com\.?\s*$))/i;

const stageDirectionOnly = /^(?:[\[\]()*_\s.,;:-]+|\*?\([^)]{1,80}\)\*?|\*?\[[^\]]{1,80}\]\*?)$/;

const narratorDescriptionSentence = /^(?:(?:she|he|they|it|the\s+(?:professor|lecturer|speaker|tutor|man|woman|students?|two\s+students)|an?\s+(?:older\s+)?student(?:\s+called\s+\w+)?)\s+(?:is|are)\s+(?:describing|talking|discussing|giving\s+advice|explaining|working|speaking)\b|it describes\b)/i;

export function isListeningInstructionCue(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || stageDirectionOnly.test(trimmed)) return true;
  const hasNarratorPrefix = /^(?:\*{0,2}(?:narrator|announcer|examiner)(?::\*{0,2}|\*{0,2}:)\s*)/i.test(trimmed);
  const stripped = trimmed.replace(/^(?:\*{0,2}(?:narrator|announcer|examiner)(?::\*{0,2}|\*{0,2}:)\s*)/i, "").trim();
  if (!stripped || stageDirectionOnly.test(stripped)) return true;
  const sentences = stripped.split(/(?<!\bDr\.)(?<!\bMr\.)(?<!\bMrs\.)(?<!\bMs\.)(?<!\bProf\.)(?<=[.!?])\s+/).filter(Boolean);
  if (!sentences.length) return false;
  // Mixed cues may already contain the first line of the conversation.
  let seenIntro = false;
  for (let i = 0; i < sentences.length; i++) {
    const sentence = sentences[i];
    if (stageDirectionOnly.test(sentence) || openingInstruction.test(sentence)) {
      seenIntro = true;
      continue;
    }
    // Narrator topic description right after or right before an explicit instruction sentence
    const nextIsIntro = i + 1 < sentences.length && openingInstruction.test(sentences[i + 1]);
    if (narratorDescriptionSentence.test(sentence) && (seenIntro || nextIsIntro)) continue;
    if (seenIntro && nextIsIntro && sentence.split(/\s+/).length <= 8) continue;
    if (hasNarratorPrefix && sentences.length === 1 && sentence.split(/\s+/).length <= 10 && !/[?!]/.test(sentence) && /\b(?:called|about|section|part|test|study|options|lecture|talk)\b/i.test(sentence)) {
      return true;
    }
    return false;
  }
  return true;
}

export function listeningContentStart(cues: readonly Pick<ListeningCue, "text" | "startTime">[]): number | undefined {
  const opening = cues.slice(0, 20);
  // Some editions repeat the start of the conversation as a worked example.
  const example = opening.findIndex(cue => /\b(?:there is an example|played as an example)\b/i.test(cue.text));
  const realStart = example < 0 ? -1 : opening.findIndex((cue, index) => index > example
    && /\bnow we (?:shall|will) begin\b/i.test(cue.text));
  let startIndex = realStart + 1;
  while (startIndex < cues.length) {
    const cue = cues[startIndex];
    if (isListeningInstructionCue(cue.text)) {
      startIndex++;
      continue;
    }
    // Skip a lowercase or narrator-description continuation fragment sandwiched between opening instructions.
    const prev = startIndex > 0 ? cues[startIndex - 1] : undefined;
    const next = startIndex + 1 < cues.length ? cues[startIndex + 1] : undefined;
    const isSandwichedContinuation = startIndex <= 5 && next && isListeningInstructionCue(next.text)
      && (!prev || (isListeningInstructionCue(prev.text) && !/\bexample\b/i.test(prev.text)))
      && (/^[a-z]/.test(cue.text.trim()) || narratorDescriptionSentence.test(cue.text.trim()));
    if (isSandwichedContinuation) {
      startIndex++;
      continue;
    }
    break;
  }
  const first = cues[startIndex];
  return first && Number.isFinite(first.startTime) && first.startTime >= 0 ? first.startTime : undefined;
}

/** Use a verified audio onset when the imported Part provides one, without overshooting dialogue. */
export function listeningSectionContentStart(
  section: Pick<TestSection, "audioContentStart" | "audioDuration" | "transcript">,
): number | undefined {
  const cues = section.transcript ?? [];
  const transcriptStart = listeningContentStart(cues);
  const start = section.audioContentStart;
  if (start !== undefined && Number.isFinite(start) && start >= 0 && start < (section.audioDuration ?? Infinity)) {
    // Guard against stale/miscomputed audioContentStart that cuts past the first real dialogue cue
    // when the transcript itself contains opening narrator instructions (MASTER-025).
    const hasOpeningIntroCues = cues.slice(0, 6).some((cue) => isListeningInstructionCue(cue.text));
    if (
      hasOpeningIntroCues &&
      transcriptStart !== undefined &&
      start > transcriptStart + 1.5
    ) {
      return Math.max(0, Number((transcriptStart - 0.5).toFixed(2)));
    }
    return start;
  }
  return transcriptStart;
}

/** Locate the opening cue for each group using the preceding group's last evidence. */
export function listeningGroupStarts(
  section: Pick<TestSection, "transcript" | "questions" | "audioContentStart" | "audioDuration">,
  groups: readonly { id: string; questionIds: string[] }[],
): Record<string, number> {
  const cues = section.transcript ?? [];
  if (!cues.length) return {};

  const evidenceByQuestion = new Map(section.questions.map(q => [q.id, q.evidence ?? []]));
  const cueIndexById = new Map(cues.map((cue, index) => [cue.id, index]));
  let previousLastCue: number | undefined;

  return Object.fromEntries(groups.map((group, index) => {
    const evidenceIndexes = group.questionIds.flatMap(id =>
      (evidenceByQuestion.get(id) ?? []).flatMap(evidence => {
        const cueIndex = cueIndexById.get(evidence.transcriptId);
        return cueIndex === undefined ? [] : [cueIndex];
      }),
    );
    const firstEvidence = evidenceIndexes.length ? Math.min(...evidenceIndexes) : undefined;
    let start = 0;
    if (index > 0 && firstEvidence !== undefined) {
      start = previousLastCue !== undefined && previousLastCue < firstEvidence
        ? previousLastCue + 1
        : Math.max(0, firstEvidence - 1);
      // Skip over an omitted mid-part narrator break (>= 20s gap) before this group starts.
      for (let i = start + 1; i <= firstEvidence; i++) {
        if (cues[i].startTime - cues[i - 1].endTime >= 20) {
          start = i;
        }
      }
      while (start < firstEvidence && isListeningInstructionCue(cues[start].text)) {
        start++;
      }
    }
    previousLastCue = evidenceIndexes.length ? Math.max(...evidenceIndexes) : undefined;
    return [group.id, start === 0 ? listeningSectionContentStart(section) ?? cues[0].startTime : cues[start].startTime];
  }));
}

const NON_SPEAKER_LABELS = new Set([
  "note", "notes", "example", "examples", "tip", "tips", "warning", "remember",
  "important", "attention", "notice", "summary", "conclusion", "introduction",
  "part", "section", "question", "questions", "answer", "answers", "step",
  "item", "option", "title", "topic", "subject", "date", "time", "address",
  "phone", "telephone", "email", "website", "price", "cost", "fee", "total",
  "rule", "rules", "first", "second", "third", "finally", "however", "actually",
  "well", "yes", "no", "okay", "ok", "so", "right", "now", "next", "then",
  "here", "there", "please", "thank you", "thanks", "hello", "hi", "welcome",
  "for example", "in fact", "by the way", "such as", "specifically", "basically",
  "meanwhile", "therefore", "i",
]);

const NON_SPEAKER_NUMBERED_RE =
  /^(?:part|section|question|step|item|option|point|phase|stage|chapter|table|figure|chart|map|note|example)\s+[a-z0-9]+$/i;

const INLINE_SPEAKER_PREFIX_RE =
  /^\s*(?:\*\*|__)?([A-Za-z][A-Za-z0-9.'’-]*(?:\s+[A-Za-z0-9.'’-]+){0,2})\s*(?:\*\*|__)?\s*:\s*(?:\*\*|__)?\s+([\s\S]+)$/;

const NARRATOR_SPEAKER_RE = /^(?:narrator|announcer|examiner|recording|audio)$/i;

export interface ExtractedInlineSpeaker {
  speaker: string;
  text: string;
}

/** Extracts an explicit leading speaker label such as "AGENT: Hello..." or "**Dr. Smith:** Yes". */
export function extractInlineSpeakerPrefix(text: string): ExtractedInlineSpeaker | null {
  const match = INLINE_SPEAKER_PREFIX_RE.exec(text);
  if (!match) return null;
  const speaker = match[1].trim().replace(/\s+/g, " ");
  const body = match[2].trim();
  if (!speaker || !body || speaker.length > 28) return null;
  const lower = speaker.toLowerCase();
  if (NON_SPEAKER_LABELS.has(lower) || NON_SPEAKER_NUMBERED_RE.test(speaker)) return null;
  const words = speaker.split(" ");
  if (!words.every((w) => /^\d+$/.test(w) || /^[A-Z]/.test(w))) return null;
  return { speaker, text: body };
}

export interface ListeningReviewCueItem {
  cue: ListeningCue;
  speaker: string;
  text: string;
}

export interface ListeningReviewBlock {
  inline: boolean;
  speaker: string;
  isInstruction?: boolean;
  hasPauseBefore?: boolean;
  cues: ListeningCue[];
  items: ListeningReviewCueItem[];
}

export interface ListeningScriptTurn {
  speaker: string;
  text: string;
  isInstruction?: boolean;
}

/** Splits a plain fallback transcript string into turns when multiple SPEAKER: prefixes exist. */
export function parseListeningScriptTurns(script: string): ListeningScriptTurn[] | null {
  const trimmed = script.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(
    /([.!?]["'’”]?)\s+(?=(?:\*\*|__)?[A-Z][A-Z0-9.'’-]{1,18}(?:\s+[A-Z0-9.'’-]{1,12}){0,2}(?:\*\*|__)?\s*:\s+)/g,
    "$1\n"
  );
  const lines = normalized.split(/\r?\n+/).map((line) => line.trim()).filter(Boolean);
  const parsed = lines.map((line) => ({ line, extracted: extractInlineSpeakerPrefix(line) }));
  const speakers = new Set(
    parsed.flatMap((p) => (p.extracted ? [p.extracted.speaker.toLowerCase()] : []))
  );
  if (speakers.size < 2) return null;

  const turns: ListeningScriptTurn[] = [];
  for (const { line, extracted } of parsed) {
    if (extracted) {
      const isInstruction =
        NARRATOR_SPEAKER_RE.test(extracted.speaker) && isListeningInstructionCue(line);
      const prev = turns.at(-1);
      if (
        prev &&
        !isInstruction &&
        !prev.isInstruction &&
        prev.speaker.toLowerCase() === extracted.speaker.toLowerCase()
      ) {
        prev.text = `${prev.text} ${extracted.text}`;
      } else {
        turns.push({ speaker: extracted.speaker, text: extracted.text, isInstruction });
      }
      continue;
    }
    const isInstruction = isListeningInstructionCue(line);
    const prev = turns.at(-1);
    if (prev && !isInstruction && !prev.isInstruction) {
      prev.text = `${prev.text} ${line}`;
    } else {
      turns.push({ speaker: "", text: line, isInstruction });
    }
  }
  return turns;
}

/**
 * Dialogue stays in turn-grouped blocks (detecting speakers from both `cue.speaker`
 * and inline `SPEAKER:` prefixes inside `cue.text`). Single-speaker monologues flow
 * as prose paragraphs with breaks at long pauses or natural sentence boundaries.
 */
export function groupListeningReviewCues(cues: readonly ListeningCue[]): ListeningReviewBlock[] {
  if (!cues.length) return [];

  const fieldSpeakers = new Set(
    cues.map((cue) => cue.speaker.trim().toLowerCase()).filter(Boolean)
  );
  const extracted = cues.map((cue) => extractInlineSpeakerPrefix(cue.text));
  const inlineSpeakers = new Set(
    extracted.flatMap((item) => (item ? [item.speaker.toLowerCase()] : []))
  );
  const inlineLabeledCount = extracted.filter(Boolean).length;

  const isMultiFieldSpeaker = fieldSpeakers.size > 1;
  const isInlineDialogue =
    !isMultiFieldSpeaker && inlineSpeakers.size >= 2 && inlineLabeledCount >= 2;
  const isDialogue = isMultiFieldSpeaker || isInlineDialogue;

  if (!isDialogue) {
    const fieldSpeaker = cues[0].speaker.trim();
    const isGenericFieldSpeaker = !fieldSpeaker || /^speaker$/i.test(fieldSpeaker);
    const stripSameInline =
      (inlineLabeledCount >= 2 &&
        inlineSpeakers.size === 1 &&
        Boolean(fieldSpeaker) &&
        inlineSpeakers.has(fieldSpeaker.toLowerCase())) ||
      (isGenericFieldSpeaker && inlineLabeledCount >= 1 && inlineSpeakers.size === 1);

    const blocks: ListeningReviewBlock[] = [];
    for (let i = 0; i < cues.length; i++) {
      const cue = cues[i];
      const prefix = extracted[i];
      const text = stripSameInline && prefix ? prefix.text : cue.text;
      const item: ListeningReviewCueItem = { cue, speaker: fieldSpeaker, text };
      const block = blocks.at(-1);
      const previous = block?.cues.at(-1);
      if (
        !block ||
        !previous ||
        cue.startTime - previous.endTime > 8 ||
        (block.cues.length >= 5 && /[.!?]['"’”]?$/.test(previous.text.trim()))
      ) {
        blocks.push({ inline: true, speaker: fieldSpeaker, cues: [cue], items: [item] });
      } else {
        block.cues.push(cue);
        block.items.push(item);
      }
    }
    return blocks;
  }

  let lastDialogueSpeaker = "";
  const resolved = cues.map((cue, index) => {
    const prefix = extracted[index];
    const fieldSpeaker = cue.speaker.trim();
    const instruction = isListeningInstructionCue(cue.text);

    const useInlinePrefix =
      Boolean(prefix) &&
      (!isMultiFieldSpeaker ||
        !fieldSpeaker ||
        NARRATOR_SPEAKER_RE.test(fieldSpeaker) ||
        prefix!.speaker.toLowerCase() === fieldSpeaker.toLowerCase());

    if (useInlinePrefix && prefix) {
      const isNarrator = NARRATOR_SPEAKER_RE.test(prefix.speaker);
      const isInstruction = isNarrator && instruction;
      if (!isInstruction && !isNarrator) {
        lastDialogueSpeaker = prefix.speaker;
      }
      return {
        cue,
        speaker: prefix.speaker,
        text: prefix.text,
        isInstruction,
      };
    }

    if (isMultiFieldSpeaker) {
      const isNarrator = NARRATOR_SPEAKER_RE.test(fieldSpeaker);
      const isInstruction = instruction;
      if (!isInstruction && !isNarrator && fieldSpeaker) {
        lastDialogueSpeaker = fieldSpeaker;
      }
      return {
        cue,
        speaker: isInstruction ? (isNarrator ? fieldSpeaker : "") : fieldSpeaker,
        text: cue.text,
        isInstruction,
      };
    }

    if (instruction) {
      return {
        cue,
        speaker: "",
        text: cue.text,
        isInstruction: true,
      };
    }

    const inheritedSpeaker = lastDialogueSpeaker || fieldSpeaker;
    return {
      cue,
      speaker: inheritedSpeaker,
      text: cue.text,
      isInstruction: false,
    };
  });

  const blocks: ListeningReviewBlock[] = [];
  for (const entry of resolved) {
    const prevBlock = blocks.at(-1);
    const prevCue = prevBlock?.cues.at(-1);
    const gap = prevCue ? entry.cue.startTime - prevCue.endTime : 0;
    const hasLongPause = Boolean(prevCue && gap > 8);
    const sameSpeaker =
      Boolean(prevBlock) &&
      Boolean(prevBlock!.isInstruction) === entry.isInstruction &&
      prevBlock!.speaker.trim().toLowerCase() === entry.speaker.trim().toLowerCase();
    const tooLongTurn =
      Boolean(prevBlock && prevCue) &&
      prevBlock!.cues.length >= 6 &&
      /[.!?]['"’”]?$/.test(prevCue!.text.trim());

    if (prevBlock && sameSpeaker && !hasLongPause && !tooLongTurn) {
      prevBlock.cues.push(entry.cue);
      prevBlock.items.push({ cue: entry.cue, speaker: entry.speaker, text: entry.text });
    } else {
      blocks.push({
        inline: false,
        speaker: entry.speaker,
        isInstruction: entry.isInstruction,
        hasPauseBefore: hasLongPause,
        cues: [entry.cue],
        items: [{ cue: entry.cue, speaker: entry.speaker, text: entry.text }],
      });
    }
  }
  return blocks;
}

export function listeningEvidenceQuestionNumbers(details: readonly { number: number; evidence?: ListeningEvidence[] }[]) {
  const map = new Map<string, number[]>();
  for (const detail of details) {
    for (const item of detail.evidence ?? []) {
      const numbers = map.get(item.transcriptId) ?? [];
      if (!numbers.includes(detail.number)) numbers.push(detail.number);
      map.set(item.transcriptId, numbers);
    }
  }
  return map;
}

export function resolveQuestionListeningEvidence(
  question: Pick<TestQuestion, "number" | "evidence" | "dictation">,
  audioDuration?: number,
): ListeningEvidence[] | undefined {
  if (!question.evidence?.length) return question.evidence;
  const playbacks = new Map<string, { startTime: number; endTime: number }>();
  for (const item of question.dictation ?? []) {
    if ((item.questionNumber ?? question.number) !== question.number) continue;
    const pb = item.playback;
    if (!pb || !Number.isFinite(pb.startTime) || !Number.isFinite(pb.endTime)) continue;
    if (pb.startTime < 0 || pb.endTime <= pb.startTime) continue;
    if (audioDuration !== undefined && Number.isFinite(audioDuration) && pb.endTime > audioDuration) continue;
    playbacks.set(item.transcriptId, pb);
  }
  if (!playbacks.size) return question.evidence;
  return question.evidence.map(item => {
    const pb = playbacks.get(item.transcriptId);
    return pb ? { ...item, startTime: pb.startTime, endTime: pb.endTime } : item;
  });
}

export function findListeningAnswerCue(
  cues: readonly ListeningCue[],
  detail: { acceptedAnswers: readonly string[]; evidence?: ListeningEvidence[] },
): ListeningCue | undefined {
  const evidenceIds = new Set(detail.evidence?.map(item => item.transcriptId));
  const evidenceCues = cues.filter(cue => evidenceIds.has(cue.id));
  const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const answers = detail.acceptedAnswers.map(normalize).filter(answer => answer.length > 1);
  return evidenceCues.find(cue => {
    const text = ` ${normalize(cue.text)} `;
    return answers.some(answer => text.includes(` ${answer} `));
  }) ?? evidenceCues[0];
}

export function findListeningAnswerEvidence(
  cues: readonly ListeningCue[],
  detail: { acceptedAnswers: readonly string[]; evidence?: ListeningEvidence[] },
): ListeningEvidence | undefined {
  const byId = new Map((detail.evidence ?? []).map(item => [item.transcriptId, item]));
  const isPlayable = (item?: ListeningEvidence) => Boolean(item && item.endTime - item.startTime >= 0.4);
  const cue = findListeningAnswerCue(cues, detail);
  const matched = cue ? byId.get(cue.id) : undefined;
  if (cue && matched && isPlayable(matched)) {
    return { transcriptId: cue.id, text: cue.text, startTime: matched.startTime, endTime: matched.endTime };
  }
  const playableEvidence = detail.evidence?.find(isPlayable);
  if (playableEvidence) return playableEvidence;
  if (cue) {
    return matched
      ? { transcriptId: cue.id, text: cue.text, startTime: matched.startTime, endTime: matched.endTime }
      : { transcriptId: cue.id, text: cue.text, startTime: cue.startTime, endTime: cue.endTime };
  }
  return detail.evidence?.[0];
}

export function resolveReviewCuePlayback(
  cue: ListeningCue,
  details: readonly { evidence?: ListeningEvidence[] }[],
): ListeningEvidence {
  const ranges = details.flatMap(detail =>
    (detail.evidence ?? []).filter(item =>
      item.transcriptId === cue.id && (item.startTime !== cue.startTime || item.endTime !== cue.endTime),
    ),
  );
  if (ranges.length === 1) {
    return { transcriptId: cue.id, text: cue.text, startTime: ranges[0].startTime, endTime: ranges[0].endTime };
  }
  if (ranges.length > 1 && cue.endTime - cue.startTime < 0.4) {
    const startTime = Math.min(...ranges.map(item => item.startTime));
    const endTime = Math.max(...ranges.map(item => item.endTime));
    if (endTime > startTime) {
      return { transcriptId: cue.id, text: cue.text, startTime, endTime };
    }
  }
  return { transcriptId: cue.id, text: cue.text, startTime: cue.startTime, endTime: cue.endTime };
}
