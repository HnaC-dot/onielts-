import { buildListeningDictation, normalizeDictationPhrase } from "../src/lib/listening/dictation";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { listeningSchema, listeningShape, listeningTypes, toListeningTest, type ListeningImport } from "../src/lib/listening/schema";
import { readListeningFiles, validateListeningFiles } from "../src/lib/listening/import-files";
import { activeListeningCue, findListeningAnswerCue, groupListeningReviewCues, listeningEvidenceQuestionNumbers, listeningEvidenceRange } from "../src/lib/listening/playback";
import { parsePracticeModeQuery, selectListeningSubmissionSections } from "../src/lib/exam-session";
import { gradeObjectiveTest, sanitizeTestForClient } from "../src/lib/test-grader";
import { DEFAULT_BAND_CONVERSIONS } from "../src/lib/seed-data";

const fixture = (name = "ielts-listening-question-types") =>
  JSON.parse(readFileSync(`examples/${name}.json`, "utf8")) as ListeningImport;
const conversion = DEFAULT_BAND_CONVERSIONS;
const sample = () => toListeningTest(listeningSchema.parse(fixture()));

describe("Listening source schema and import validation", () => {
  it("ships both runnable examples and the exact generated structural schema", () => {
    expect(JSON.parse(readFileSync("schemas/ielts-listening.schema.json", "utf8"))).toEqual(z.toJSONSchema(listeningShape));
    const types = listeningSchema.parse(fixture());
    expect(new Set(types.sections.flatMap(s => s.groups.map(g => g.type)))).toEqual(new Set(Object.keys(listeningTypes)));
    expect(listeningSchema.parse(fixture("ielts-listening-example")).totalQuestions).toBe(40);
  });

  it("validates IDs, Cambridge part counts, evidence, choice count, blanks and media URLs", () => {
    const value = fixture();
    value.source = "Cambridge";
    value.sections[0].audioUrl = "javascript:alert(1)";
    expect(listeningSchema.safeParse(value).success).toBe(false);
    value.sections[0].audioUrl = "https://example.test/part1.mp3";
    value.bookNumber = 10;
    value.testNumber = 1;
    value.sections[0].transcript[2].endTime = value.sections[0].transcript[2].startTime;
    value.sections[0].groups[1].questions[0].correctAnswers = ["A", "A"];
    value.sections[0].groups[0].questions[0].evidence = [{ transcriptId: "p2-cue1" }];
    value.sections[0].groups[2].questions[0].prompt = "{{40}}";
    value.sections[0].groups[2].questions[1].id = value.sections[0].groups[2].questions[0].id;
    const errors = listeningSchema.safeParse(value).error?.issues.map(i => i.path.join(".")) ?? [];
    expect(errors).toEqual(expect.arrayContaining([
      "sections.0.transcript.2", "sections.0.groups.1.questions.0.correctAnswers", "sections.0.groups.0.questions.0.evidence.0",
      "sections.0.groups.2.sharedContent", "sections.0.groups.2.questions.1.id",
    ]));
    value.sections.pop();
    expect(listeningSchema.safeParse(value).error?.issues.some(i => i.path.join(".") === "totalQuestions")).toBe(true);
  });

  it("reports the failed file, skips invalid inputs and detects duplicate slugs and IDs", async () => {
    const good = JSON.stringify(fixture());
    const uploads = await readListeningFiles([new File([good], "one.json"), new File(["{"], "broken.json"),
      new File([good], "duplicate.json"), new File(["not a zip"], "broken.zip")]);
    const result = validateListeningFiles(uploads.files);
    expect(result.candidates.map(c => c.file)).toEqual(["one.json"]);
    expect(result.errors.map(e => e.file)).toEqual(["broken.json", "duplicate.json"]);
    expect(uploads.errors[0].file).toBe("broken.zip");
  });
});

describe("Listening playback and grading", () => {
  it("strips solutions, evidence and transcript in the Exam payload", () => {
    const test = sample();
    test.listeningImport = fixture();
    test.sections[0].transcript![0].startTime = 0.5;
    const exam = sanitizeTestForClient(test);
    expect(exam.listeningImport).toBeUndefined();
    expect(exam.sections[0].audioContentStart).toBe(0.5);
    expect(exam.sections[0].audioGroupStarts).toMatchObject({
      g1: 0.5,
      g2: test.sections[0].transcript![1].startTime,
      g4: test.sections[0].transcript![3].startTime,
    });
    expect(exam.sections.every(s => !s.transcript && !s.audioScript)).toBe(true);
    expect(exam.sections.flatMap(s => s.questions).every(q => !q.correctAnswers.length && !q.explanation_vi && !q.explanation_en && !q.evidence && !q.distractors)).toBe(true);
    const mode = parsePracticeModeQuery({ mode: "part", part: "2" }, test);
    expect(mode).toMatchObject({ practiceMode: "group", sectionIdx: 1, groupId: "g11" });
    const safePractice = sanitizeTestForClient(test);
    expect(safePractice.sections[1].transcript).toBeUndefined();
    const sections = selectListeningSubmissionSections(test, "part2", "g11");
    const result = gradeObjectiveTest({ ...test, sections }, { q11: "A", q12: "B" }, conversion);
    expect(result).toMatchObject({ rawScore: 2, maxScore: 2, bandScore: null });
    expect(result.listeningSections?.map(s => s.id)).toEqual(["part2"]);
    expect(result.listeningSections?.[0].transcript).toHaveLength(10);
    expect(selectListeningSubmissionSections(test, "part2", "g1")).toEqual([]);
  });

  it("scores 40 assigned positions, normalizes text, and counts distinct unordered selections", () => {
    const test = sample();
    const answers = Object.fromEntries(test.sections.flatMap(s => s.questions.map(q => [q.id, q.correctAnswers[0]])));
    answers.q2 = "B";
    answers["q2--3"] = "A";
    answers.q4 = "   GLOVES  ";
    const result = gradeObjectiveTest(test, answers, conversion);
    expect(result.rawScore).toBe(40);
    expect(result.maxScore).toBe(40);
    expect(result.bandScore).not.toBeNull();
    expect(result.breakdownByPart?.every(part => part.correct === 10)).toBe(true);
    expect(result.breakdownByType.form_completion).toEqual({ correct: 4, total: 4 });
    expect(result.details[0].evidence?.[0].transcriptId).toBe("p1-cue1");
    expect(result.details[0].distractors?.[0].value).toBe("B");
    expect(gradeObjectiveTest(test, { ...answers, "q2--3": "B", q4: "glove" }, conversion).rawScore).toBe(38);
    expect(gradeObjectiveTest(test, { ...answers, q4: "work gloves" }, conversion).details.find(d => d.questionId === "q4")?.wordLimitExceeded).toBe(true);
    expect(gradeObjectiveTest(test, { ...answers, q4: "gloves!" }, conversion).rawScore).toBe(39);
    expect(gradeObjectiveTest({ ...test, sections: [test.sections[0]] }, answers, conversion).bandScore).toBeNull();
  });

  it("uses Part-relative intervals with silence and clamps evidence to playable bounds", () => {
    const part = sample().sections[1];
    const cues = part.transcript!;
    expect(activeListeningCue(cues, cues[2].startTime)).toBe(2);
    expect(activeListeningCue(cues, cues[2].endTime)).toBe(-1);
    expect(activeListeningCue(cues, cues[3].startTime)).toBe(3);
    const evidence = part.questions[0].evidence![0];
    expect(listeningEvidenceRange(evidence, part.audioDuration!)).toEqual({ start: evidence.startTime, end: evidence.endTime });
    expect(listeningEvidenceRange({ ...evidence, startTime: -1 }, part.audioDuration!)).toBeNull();
  });
});

describe("Listening dictation", () => {
  it("returns exactly one numbered blank per question without serializing the answer key", () => {
    const source = fixture("ielts-listening-example");
    source.sections[0].groups[0].questions[4].correctAnswers = ["twelve", "12"];
    const exercise = buildListeningDictation(toListeningTest(listeningSchema.parse(source)));
    expect(exercise).not.toBeNull();
    expect(exercise?.parts.flatMap(part => part.cues.flatMap(cue => cue.segments.flatMap(segment =>
      "blank" in segment ? [segment.blank] : []
    )))).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    expect(exercise?.parts[0].cues[0].segments).toContainEqual({ blank: 1 });
    expect(exercise?.parts[0].cues[0].segments).not.toContainEqual(expect.objectContaining({ text: expect.stringMatching(/Leigh/) }));
    expect(exercise?.key[1]).toBe("Leigh");
    expect(exercise?.key[5]).toBe("twelve");
  });

  it("keeps dictation available when an imported question has no matching spoken answer", () => {
    const source = fixture("ielts-listening-example");
    source.sections[0].groups[0].questions[4].correctAnswers = ["twelve", "12"];
    source.sections[0].groups[0].questions[0].evidence = [];
    const exercise = buildListeningDictation(toListeningTest(listeningSchema.parse(source)));
    expect(Object.keys(exercise?.key ?? {})).toHaveLength(39);
    expect(exercise?.key[1]).toBeUndefined();
    expect(exercise?.parts.map(part => part.questions.length)).toEqual([9, 10, 10, 10]);
    expect(exercise?.parts[0].cues[0].segments.every(segment => "text" in segment)).toBe(true);
  });

  it("uses edited transcript timestamps for dictation and review evidence", () => {
    const source = fixture("ielts-listening-example");
    const section = source.sections[0];
    section.groups[0].questions[4].correctAnswers = ["twelve", "12"];
    const cue = section.transcript[0];
    cue.startTime += 0.1;
    cue.endTime -= 0.1;
    for (const group of section.groups) {
      for (const q of group.questions) {
        for (const evidence of q.evidence ?? []) {
          if (evidence.transcriptId === cue.id) {
            delete evidence.startTime;
            delete evidence.endTime;
          }
        }
      }
    }
    const test = toListeningTest(listeningSchema.parse(source));
    const timing = { startTime: cue.startTime, endTime: cue.endTime };
    expect(buildListeningDictation(test)?.parts[0].cues[0]).toMatchObject(timing);
    expect(test.sections[0].questions[0].evidence?.[0]).toMatchObject(timing);
  });

  it("accepts punctuation, casing and written numbers while preserving spelling", () => {
    expect(normalizeDictationPhrase("Seventy-six restaurants worldwide!")).toBe(normalizeDictationPhrase("76 restaurants worldwide"));
    expect(normalizeDictationPhrase("  LEIGH  ")).toBe("leigh");
    expect(normalizeDictationPhrase("Lee")).not.toBe("leigh");
  });
});

describe("Listening review transcript", () => {
  const cues = [
    { id: "intro", speaker: "NARRATOR", text: "First sentence.", startTime: 1, endTime: 5 },
    { id: "answer", speaker: " narrator ", text: "Second sentence.", startTime: 5, endTime: 10 },
    { id: "next", speaker: "NARRATOR", text: "Different paragraph.", startTime: 35, endTime: 39 },
  ];

  it("flows one speaker as prose while keeping dialogue in separate turns", () => {
    expect(groupListeningReviewCues(cues).map(block => [block.inline, block.cues.length])).toEqual([[true, 2], [true, 1]]);
    expect(groupListeningReviewCues([cues[0], { ...cues[1], speaker: "GUEST" }])
      .map(block => [block.inline, block.cues.length])).toEqual([[false, 1], [false, 1]]);
  });

  it("jumps to the exact answer within this question's evidence, falling back to the first cue", () => {
    const cues = [
      { id: "earlier", speaker: "NARRATOR", text: "Avoid distraction.", startTime: 1, endTime: 2 },
      { id: "context", speaker: "NARRATOR", text: "It helped patients.", startTime: 2, endTime: 3 },
      { id: "answer", speaker: "NARRATOR", text: "It worked by distraction.", startTime: 3, endTime: 4 },
    ];
    const evidence = cues.slice(1).map(cue => ({ ...cue, transcriptId: cue.id }));
    expect(findListeningAnswerCue(cues, { acceptedAnswers: ["Distraction"], evidence })?.id).toBe("answer");
    expect(findListeningAnswerCue(cues, { acceptedAnswers: ["A"], evidence })?.id).toBe("context");
    expect(findListeningAnswerCue(cues, { acceptedAnswers: ["Distraction"], evidence: [] })).toBeUndefined();
  });

  it("links every graded evidence cue to its question even without playback", () => {
    const item = { transcriptId: "answer", text: "Second sentence.", startTime: 5, endTime: 10 };
    const marks = listeningEvidenceQuestionNumbers([{ number: 1, evidence: [item, item] }, { number: 2, evidence: [item] }]);
    expect(marks.get("answer")).toEqual([1, 2]);
    expect(marks.has("intro")).toBe(false);
  });
});
