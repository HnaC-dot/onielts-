import { buildListeningDictation, normalizeDictationPhrase } from "../src/lib/listening/dictation";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { listeningSchema, listeningShape, listeningTypes, toListeningTest, type ListeningImport } from "../src/lib/listening/schema";
import { readListeningFiles, validateListeningFiles } from "../src/lib/listening/import-files";
import { activeListeningCue, extractInlineSpeakerPrefix, findListeningAnswerCue, findListeningAnswerEvidence, groupListeningReviewCues, listeningContentStart, listeningEvidenceQuestionNumbers, listeningEvidenceRange, listeningGroupStarts, parseListeningScriptTurns, resolveReviewCuePlayback } from "../src/lib/listening/playback";
import { parsePracticeModeQuery, selectListeningSubmissionSections } from "../src/lib/exam-session";
import { evaluateAnswer, gradeObjectiveTest, sanitizeTestForClient } from "../src/lib/test-grader";
import { validateTestForPublish } from "../src/lib/test-cms-shared";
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

  it("populates fallback diagram alt text on Listening imports so CMS publish validation passes", () => {
    const source = fixture("ielts-listening-question-types");
    const labGroup = source.sections.flatMap(s => s.groups).find(g => g.type.endsWith("_labelling"))!;
    expect(labGroup).toBeDefined();
    delete labGroup.diagram;
    labGroup.imageUrl = "https://example.test/map.png";

    const converted = toListeningTest(listeningSchema.parse(source));
    const convertedGroup = converted.sections.flatMap(s => s.groups ?? []).find(g => g.id === labGroup.id)!;
    expect(convertedGroup.diagram?.imageUrl).toBe("https://example.test/map.png");
    expect(convertedGroup.diagram?.alt).toBeTruthy();
    expect(convertedGroup.diagram?.alt).not.toMatch(/Part\s+\d+:\s*Part\s+\d+/i);

    const report = validateTestForPublish(converted);
    expect(report.canPublish).toBe(true);
    expect(report.errors).toEqual([]);
  });
});

describe("Listening playback and grading", () => {
  it("keeps a mixed opening cue and skips only pure opening instructions", () => {
    const cues = [
      { text: "Narrator: Part 2. You will hear a talk.", startTime: 0 },
      { text: "Now listen carefully and answer questions 11 to 14.", startTime: 22 },
      { text: "Welcome to the zoo.", startTime: 34 },
    ];
    expect(listeningContentStart(cues)).toBe(34);
    expect(listeningContentStart(cues.slice(0, 2))).toBeUndefined();
    cues[1].text += " Good morning.";
    expect(listeningContentStart(cues)).toBe(22);
    expect(listeningContentStart([{ text: "You will hear that insects caused the damage.", startTime: 2 }])).toBe(2);
    expect(listeningContentStart([
      { text: "You will see that there is an example.", startTime: 12 },
      { text: "Good morning, how may I help you?", startTime: 28 },
      { text: "That was the example. Now we shall begin.", startTime: 42 },
      { text: "You should answer the questions as you listen.", startTime: 50 },
      { text: "Good morning, how may I help you?", startTime: 56 },
    ])).toBe(56);
  });

  it("accepts equivalent spacing in Listening numbers and postcodes", () => {
    const options = { exactText: true, wordLimit: { maxWords: 1, allowNumber: true } };
    expect(evaluateAnswer("PE9 7QT", ["PE97QT"], "note_completion", options).isCorrect).toBe(true);
    expect(evaluateAnswer("219 442 9785", ["2194429785"], "note_completion", options).isCorrect).toBe(true);
    expect(evaluateAnswer("PE9 7QP", ["PE97QT"], "note_completion", options).isCorrect).toBe(false);
    expect(evaluateAnswer("north west", ["northwest"], "note_completion", options).isCorrect).toBe(false);
    expect(evaluateAnswer("half past four", ["4.30"], "note_completion", options).isCorrect).toBe(true);
    expect(evaluateAnswer("4.30 p.m.", ["4:30 pm"], "note_completion", options).isCorrect).toBe(true);
    expect(evaluateAnswer("4:30 am", ["4:30 pm"], "note_completion", options).isCorrect).toBe(false);
  });

  it("awards one point to a single-number multi-select only for the complete set", () => {
    const source = fixture();
    const group = source.sections[0].groups[1];
    // Use a standalone part so the example's following positions do not have to be renumbered.
    const example = group.questions[0];
    const { questionNumbers: _expanded, ...question } = example;
    void _expanded;
    source.sections = [{
      ...source.sections[0],
      groups: [{ ...group, questionRange: { start: 1, end: 1 },
        questions: [{ ...question, questionNumber: 1, prompt: "Choose two options." }] }],
    }];
    source.totalQuestions = 1;
    const test = toListeningTest(listeningSchema.parse(source));
    const [a, b] = example.correctAnswers;
    expect(gradeObjectiveTest(test, { [question.id]: `${b}, ${a}` }, conversion).rawScore).toBe(1);
    expect(gradeObjectiveTest(test, { [question.id]: a }, conversion).rawScore).toBe(0);
  });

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
  it("uses an exact source quote in one evidence cue when the choice is a paraphrase", () => {
    const test = sample();
    const section = test.sections[0];
    const question = section.questions[0];
    const clue = "we made plans to go by train";
    const cue = section.transcript![0];
    cue.text = clue + ". But we haven't booked yet.";
    question.options = ["A. Travel by rail", "B. Travel on foot"];
    question.correctAnswers = ["A"];
    question.explanation_vi = `Đáp án đúng: A. Trích dẫn: "${clue}"`;
    expect(buildListeningDictation(test)?.key[question.number]).toBe(clue);

    const second = section.transcript![1];
    second.text = clue;
    question.evidence!.push({ transcriptId: second.id, text: second.text, startTime: second.startTime, endTime: second.endTime });
    expect(buildListeningDictation(test)?.key[question.number]).toBeUndefined();
  });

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

  it("accepts punctuation, casing, diacritics and written numbers while preserving spelling", () => {
    expect(normalizeDictationPhrase("Seventy-six restaurants worldwide!")).toBe(normalizeDictationPhrase("76 restaurants worldwide"));
    expect(normalizeDictationPhrase("  LEIGH  ")).toBe("leigh");
    expect(normalizeDictationPhrase("cafe")).toBe(normalizeDictationPhrase("café"));
    expect(normalizeDictationPhrase("Lee")).not.toBe("leigh");
  });

  it("validates and uses importer-managed question dictation targets and strips them in Exam mode", () => {
    const source = fixture();
    const cue = source.sections[0].transcript[0];
    cue.text = "We decided to take the overnight train instead of flying.";
    const question = source.sections[0].groups[0].questions[0];
    const playback = { startTime: cue.endTime + 0.5, endTime: cue.endTime + 2 };
    const target = { transcriptId: cue.id, phrase: "take the overnight train", playback };
    question.dictation = [target];
    const test = toListeningTest(listeningSchema.parse(source));
    const dictation = buildListeningDictation(test);
    expect(dictation?.key[1]).toBe("take the overnight train");
    expect(dictation?.parts[0].blankPlayback).toEqual({ 1: playback });
    expect(dictation?.parts[0].cues[0]?.endTime).toBe(cue.endTime);
    const graded = gradeObjectiveTest(test, {}, conversion);
    const q1Detail = graded.details.find(d => d.number === 1)!;
    expect(q1Detail.evidence?.[0]).toMatchObject(playback);
    expect(findListeningAnswerEvidence(test.sections[0].transcript!, q1Detail)).toMatchObject({ transcriptId: cue.id, ...playback });
    expect(resolveReviewCuePlayback(test.sections[0].transcript![0], graded.details)).toMatchObject({ transcriptId: cue.id, ...playback });
    expect(findListeningAnswerEvidence(test.sections[0].transcript!, {
      acceptedAnswers: ["A"],
      evidence: [
        { transcriptId: cue.id, text: cue.text, startTime: 10, endTime: 10.08 },
        { transcriptId: source.sections[0].transcript[1].id, text: source.sections[0].transcript[1].text, startTime: 20, endTime: 24 },
      ],
    })).toMatchObject({ transcriptId: source.sections[0].transcript[1].id, startTime: 20, endTime: 24 });
    const exam = sanitizeTestForClient(test);
    expect(exam.sections[0].questions[0].dictation).toBeUndefined();

    question.dictation = [{ ...target, playback: { startTime: 4, endTime: 2 } }];
    expect(listeningSchema.safeParse(source).success).toBe(false);
    question.dictation = [{ ...target, playback: { startTime: source.sections[0].audioDuration, endTime: source.sections[0].audioDuration + 1 } }];
    expect(listeningSchema.safeParse(source).success).toBe(false);
    question.dictation = [{ ...target, phrase: "nonexistent phrase" }];
    expect(listeningSchema.safeParse(source).success).toBe(false);
  });

  it("matches spelled-out postcodes in dictation and skips extended opening/mid-part instructions", () => {
    const test = sample();
    test.sections[0].transcript![0].text = "It’s actually G-T-8, 2-L-C.";
    test.sections[0].questions[0].options = undefined;
    test.sections[0].questions[0].correctAnswers = ["GT8 2LC"];
    expect(buildListeningDictation(test)?.key[1]).toBe("G-T-8, 2-L-C");
    expect(normalizeDictationPhrase("G-T-8, 2-L-C")).toBe(normalizeDictationPhrase("G T 8 2 L C"));
    expect(normalizeDictationPhrase("G-T-8, 2-L-C")).toBe(normalizeDictationPhrase("GT8 2LC"));
    expect(normalizeDictationPhrase("G-T-8, 2-L-C")).toBe(normalizeDictationPhrase("GT82LC"));
    expect(normalizeDictationPhrase("2,020")).toBe(normalizeDictationPhrase("2020"));
    expect(normalizeDictationPhrase("07788 136711")).toBe(normalizeDictationPhrase("07788136711"));
    expect(normalizeDictationPhrase("10.00 p.m.")).toBe(normalizeDictationPhrase("10:00 pm"));
    expect(normalizeDictationPhrase("75 cm")).toBe("75 cm");
    expect(normalizeDictationPhrase("8:30")).toBe("8 30");

    expect(listeningContentStart([
      { text: "**Narrator:** Test 5, Section 2. You will hear a museum guide.", startTime: 0 },
      { text: "*(Silence while questions are reviewed)*", startTime: 12 },
      { text: "[20 seconds]", startTime: 18 },
      { text: "Now, listen carefully and answer questions 11 to 15.", startTime: 25 },
      { text: "Welcome to the museum.", startTime: 32 },
    ])).toBe(32);

    expect(listeningContentStart([
      { text: "]", startTime: 0 },
      { text: "Now turn to section 2.", startTime: 0.438 },
      { text: "LISTENING SECTION 2", startTime: 2.631 },
      { text: "You will hear an audio guide to a public library. First you have some time to look at questions 11 to 15.", startTime: 3.946 },
      { text: "Now listen carefully and answer questions 11 to 15.", startTime: 20.82 },
      { text: "Welcome to the Selmore Public Library.", startTime: 28.02 },
    ])).toBe(28.02);

    expect(listeningContentStart([
      { text: "The test is in four parts. At the end of the test, you will be given 10 minutes to transfer your answers to the answer sheet. Now turn to part one.", startTime: 26.29 },
      { text: "Part one, you'll hear a woman calling about repairing her broken fridge.", startTime: 40.844 },
      { text: "CLERK: Good morning. Ken's appliance. Can I help you?", startTime: 56.806 },
    ])).toBe(56.806);

    expect(listeningContentStart([
      { text: "In particular, I'd like to talk about tracking technology.", startTime: 0 },
    ])).toBe(0);
  });
});

describe("Imported Skip start", () => {
  it("uses the same verified onset for exam, listening groups and dictation", () => {
    const data = fixture("ielts-listening-example");
    data.sections[0].audioContentStart = 18.42;
    const item = toListeningTest(listeningSchema.parse(data));
    const safe = sanitizeTestForClient(item).sections[0];
    expect(safe.audioContentStart).toBe(18.42);
    expect(safe.audioGroupStarts?.[item.sections[0].groups![0].id]).toBe(18.42);
    expect(buildListeningDictation(item)?.parts[0].audioContentStart).toBe(18.42);
    data.sections[0].audioContentStart = data.sections[0].audioDuration;
    expect(listeningSchema.safeParse(data).success).toBe(false);
  });

  it("skips omitted mid-part silence gaps when jumping to a later question group", () => {
    const cues = [
      { id: "c0", speaker: "A", text: "Shall we go through our project?", startTime: 45, endTime: 49 },
      { id: "c1", speaker: "B", text: "Answer for group 1.", startTime: 130, endTime: 140 },
      { id: "c2", speaker: "A", text: "Trailing remark before break.", startTime: 143, endTime: 156 },
      { id: "c3", speaker: "A", text: "Shall we talk about the next topic?", startTime: 203, endTime: 207 },
      { id: "c4", speaker: "B", text: "Answer for group 2.", startTime: 210, endTime: 216 },
    ];
    const starts = listeningGroupStarts({
      transcript: cues,
      questions: [
        { id: "q1", number: 21, type: "mcq", prompt: "", correctAnswers: ["A"], explanation_vi: "", explanation_en: "", evidence: [{ transcriptId: "c1", text: cues[1].text, startTime: 130, endTime: 140 }] },
        { id: "q2", number: 25, type: "matching_features", prompt: "", correctAnswers: ["B"], explanation_vi: "", explanation_en: "", evidence: [{ transcriptId: "c4", text: cues[4].text, startTime: 210, endTime: 216 }] },
      ],
    }, [
      { id: "g1", questionIds: ["q1"] },
      { id: "g2", questionIds: ["q2"] },
    ]);
    expect(starts).toEqual({ g1: 45, g2: 203 });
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

  it("extracts inline SPEAKER: prefixes without matching times, prose labels, or non-speakers", () => {
    expect(extractInlineSpeakerPrefix("AGENT: Hello, how can I help?")).toEqual({
      speaker: "AGENT",
      text: "Hello, how can I help?",
    });
    expect(extractInlineSpeakerPrefix("**Dr. Smith:** Welcome everyone.")).toEqual({
      speaker: "Dr. Smith",
      text: "Welcome everyone.",
    });
    expect(extractInlineSpeakerPrefix("STUDENT 1: I agree with that.")).toEqual({
      speaker: "STUDENT 1",
      text: "I agree with that.",
    });
    expect(extractInlineSpeakerPrefix("10:30 is when it opens.")).toBeNull();
    expect(extractInlineSpeakerPrefix("Note: bring your ID card.")).toBeNull();
    expect(extractInlineSpeakerPrefix("Part 1: Introduction to the course.")).toBeNull();
    expect(extractInlineSpeakerPrefix("The reason is simple: prices rose.")).toBeNull();
  });

  it("splits inline-labeled dialogues into turn-grouped blocks while keeping monologues inline", () => {
    const dialogueWithGenericSpeaker = [
      { id: "c0", speaker: "SPEAKER", text: "You will hear a conversation between an agent and a client.", startTime: 0, endTime: 4 },
      { id: "c1", speaker: "SPEAKER", text: "AGENT: Hello, thank you for calling Iris Rentals.", startTime: 5, endTime: 8 },
      { id: "c2", speaker: "SPEAKER", text: "How can I help you?", startTime: 8, endTime: 10 },
      { id: "c3", speaker: "SPEAKER", text: "CLIENT: Yes, hello there.", startTime: 10.5, endTime: 12 },
      { id: "c4", speaker: "SPEAKER", text: "CLIENT: I am ringing about a listing.", startTime: 12, endTime: 15 },
      { id: "c5", speaker: "SPEAKER", text: "AGENT: Oh yes.", startTime: 15.5, endTime: 17 },
    ];
    const blocks = groupListeningReviewCues(dialogueWithGenericSpeaker);
    expect(blocks.map((b) => [b.inline, b.isInstruction, b.speaker, b.items.map((i) => i.text)])).toEqual([
      [false, true, "", ["You will hear a conversation between an agent and a client."]],
      [false, false, "AGENT", ["Hello, thank you for calling Iris Rentals.", "How can I help you?"]],
      [false, false, "CLIENT", ["Yes, hello there.", "I am ringing about a listing."]],
      [false, false, "AGENT", ["Oh yes."]],
    ]);

    const monologueWithColon = [
      { id: "m1", speaker: "LECTURER", text: "Today we will study bridges.", startTime: 0, endTime: 4 },
      { id: "m2", speaker: "LECTURER", text: "Note: suspension bridges flex in wind.", startTime: 4, endTime: 8 },
      { id: "m3", speaker: "LECTURER", text: "Example: the Golden Gate Bridge.", startTime: 8, endTime: 12 },
    ];
    const monoBlocks = groupListeningReviewCues(monologueWithColon);
    expect(monoBlocks).toHaveLength(1);
    expect(monoBlocks[0].inline).toBe(true);
    expect(monoBlocks[0].items.map((i) => i.text)).toEqual([
      "Today we will study bridges.",
      "Note: suspension bridges flex in wind.",
      "Example: the Golden Gate Bridge.",
    ]);

    const turns = parseListeningScriptTurns("AGENT: Hello there. CLIENT: Hi, I need help. AGENT: Sure thing.");
    expect(turns).toEqual([
      { speaker: "AGENT", text: "Hello there.", isInstruction: false },
      { speaker: "CLIENT", text: "Hi, I need help.", isInstruction: false },
      { speaker: "AGENT", text: "Sure thing.", isInstruction: false },
    ]);
  });

  it("renders closing exam instructions as instruction blocks and strips leading inline labels in monologues", () => {
    const dialogueWithClosing = [
      { id: "d1", speaker: "JOHN", text: "Great, see you then.", startTime: 300, endTime: 303 },
      { id: "d2", speaker: "KATH", text: "Thanks, bye.", startTime: 303, endTime: 305 },
      { id: "d3", speaker: "SPEAKER", text: "That is the end of Section 3. You now have half a minute to check your answers.", startTime: 308, endTime: 315 },
    ];
    const dBlocks = groupListeningReviewCues(dialogueWithClosing);
    expect(dBlocks.at(-1)?.isInstruction).toBe(true);
    expect(dBlocks.at(-1)?.speaker).toBe("");

    const monologueWithLeadingPrefix = [
      { id: "m1", speaker: "SPEAKER", text: "Lecturer: Good morning, everyone.", startTime: 30, endTime: 34 },
      { id: "m2", speaker: "SPEAKER", text: "Today we are discussing coastal erosion.", startTime: 34, endTime: 39 },
    ];
    const mBlocks = groupListeningReviewCues(monologueWithLeadingPrefix);
    expect(mBlocks).toHaveLength(1);
    expect(mBlocks[0].inline).toBe(true);
    expect(mBlocks[0].items.map((i) => i.text)).toEqual([
      "Good morning, everyone.",
      "Today we are discussing coastal erosion.",
    ]);
  });
});
