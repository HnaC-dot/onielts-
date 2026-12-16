import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildListeningDictation,
  isDictationAnswerCorrect,
  normalizeDictationPhrase,
  phraseMatch,
  quotedClues,
  resolveDictationCuePlayback,
} from "@/lib/listening/dictation";
import { listeningDictationTarget } from "@/lib/listening/dictation-targets";
import { FULL_LISTENING_TESTS } from "@/lib/tests-data/listening-tests";
import { canonicalizeNumberWords } from "@/lib/test-grader";
import type { IeltsTest, TestSection } from "@/lib/types";
import { ListeningPlayer } from "@/components/exam/listening-player";
import { ListeningDictationClient } from "@/components/exam/listening-dictation-client";

const mockVerifySameOrigin = vi.fn(() => true);
const mockGetCurrentUser = vi.fn();
const mockCheckRateLimit = vi.fn();
const mockGetIeltsTestBySlug = vi.fn();

vi.mock("@/lib/admin-auth", () => ({
  verifySameOrigin: (...args: unknown[]) => mockVerifySameOrigin(...(args as [])),
}));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: () => mockGetCurrentUser(),
}));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
  getRequestClientKey: (_req: Request, userId?: string) => (userId ? `u:${userId}` : "ip:local"),
}));
vi.mock("@/lib/db", () => ({
  getIeltsTestBySlug: (...args: unknown[]) => mockGetIeltsTestBySlug(...args),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

function makeListeningTest(overrides?: Partial<IeltsTest>): IeltsTest {
  return {
    id: "test-dict-1",
    slug: "test-dictation-unit",
    skill: "listening",
    module: "academic",
    title_vi: "Đề nghe thử nghiệm",
    title_en: "Sample Listening Test",
    description_vi: "",
    description_en: "",
    duration_minutes: 30,
    difficulty: "band_6_7",
    questionCount: 4,
    is_published: true,
    created_at: "2026-12-16T00:00:00.000Z",
    sections: [
      {
        id: "part1",
        title: "Part 1: Booking",
        audioUrl: "https://media.example.test/part1.mp3",
        audioDuration: 180,
        audioContentStart: 12.5,
        transcript: [
          {
            id: "p1-cue1",
            speaker: "Clerk",
            text: "The course starts on 13th of January and the fee is £67.50.",
            startTime: 12.5,
            endTime: 18.0,
          },
          {
            id: "p1-cue2",
            speaker: "Clerk",
            text: "You get a 20% discount if you don't cancel before 9:30 a.m.",
            startTime: 19.0,
            endTime: 25.0,
          },
          {
            id: "p1-cue3",
            speaker: "Guide",
            text: "We've got an excellent team of artists – some of them have been with us from the start.",
            startTime: 26.0,
            endTime: 33.0,
          },
          {
            id: "p1-cue4",
            speaker: "Guide",
            text: "The centre focuses on animal behaviour and local beaches.",
            startTime: 34.0,
            endTime: 40.0,
          },
        ],
        groups: [
          {
            id: "g1",
            questionRange: { start: 1, end: 2 },
            type: "note_completion",
            questionIds: ["q1", "q2"],
          },
          {
            id: "g2",
            questionRange: { start: 3, end: 3 },
            type: "mcq",
            questionIds: ["q3"],
          },
          {
            id: "g3",
            questionRange: { start: 4, end: 4 },
            type: "note_completion",
            questionIds: ["q4"],
          },
        ],
        questions: [
          {
            id: "q1",
            number: 1,
            type: "note_completion",
            prompt: "Start date: {{1}}",
            correctAnswers: ["13 January", "13th January", "January 13"],
            explanation_vi: "",
            explanation_en: "",
            evidence: [{ transcriptId: "p1-cue1", text: "", startTime: 12.5, endTime: 18.0 }],
          },
          {
            id: "q2",
            number: 2,
            type: "note_completion",
            prompt: "Discount: {{2}}",
            correctAnswers: ["20%"],
            explanation_vi: "",
            explanation_en: "",
            evidence: [{ transcriptId: "p1-cue2", text: "", startTime: 19.0, endTime: 25.0 }],
          },
          {
            id: "q3",
            number: 3,
            type: "mcq",
            prompt: "What does the guide emphasize?",
            options: ["A. Experienced instructors", "B. Low prices"],
            correctAnswers: ["A"],
            explanation_vi:
              '**3. Giải thích -> Đáp án: `A`**\n\n• **Bước 3: Trích dẫn băng nghe**\n  - **Trích dẫn câu thoại:** *"We\'ve got an excellent team of artists – some of them have been with us from the start."*',
            explanation_en: "",
            evidence: [{ transcriptId: "p1-cue3", text: "", startTime: 26.0, endTime: 33.0 }],
          },
          {
            id: "q4",
            number: 4,
            type: "note_completion",
            prompt: "Main research area: {{4}}",
            correctAnswers: ["beaches", "beach"],
            explanation_vi: "",
            explanation_en: "",
            evidence: [{ transcriptId: "p1-cue4", text: "", startTime: 34.0, endTime: 40.0 }],
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe("normalizeDictationPhrase & canonicalizeNumberWords edge cases", () => {
  it("normalizes UK and US spelling variants identically", () => {
    const pairs: [string, string][] = [
      ["colour", "color"],
      ["centre", "center"],
      ["behaviour", "behavior"],
      ["organisation", "organization"],
      ["licence", "license"],
      ["favourably", "favorably"],
      ["theatre", "theater"],
      ["programme", "program"],
      ["jewellery", "jewelry"],
      ["travelling", "traveling"],
      ["realise", "realize"],
      ["archaeology", "archeology"],
      ["plough", "plow"],
      ["fulfil", "fulfill"],
    ];
    for (const [uk, us] of pairs) {
      expect(normalizeDictationPhrase(uk), `${uk} <-> ${us}`).toBe(normalizeDictationPhrase(us));
    }
  });

  it("normalizes dates across British/American/spoken formats without mangling modal prose", () => {
    expect(normalizeDictationPhrase("15 May")).toBe(normalizeDictationPhrase("15th May"));
    expect(normalizeDictationPhrase("15 May")).toBe(normalizeDictationPhrase("May 15"));
    expect(normalizeDictationPhrase("15 May")).toBe(normalizeDictationPhrase("15th of May"));
    expect(normalizeDictationPhrase("15 May")).toBe(normalizeDictationPhrase("May the 15th"));
    expect(normalizeDictationPhrase("13th of January")).toBe(normalizeDictationPhrase("13 January"));
    expect(normalizeDictationPhrase("13th of January")).toBe(normalizeDictationPhrase("January 13th"));
    expect(normalizeDictationPhrase("September the tenth")).toBe(normalizeDictationPhrase("10 September"));
    expect(normalizeDictationPhrase("1st of June")).toBe("1 june");
    // Must NOT turn modal verb "may" + adverb "first" into a date
    expect(normalizeDictationPhrase("they may first check the website")).toBe("they may 1st check the website");
  });

  it("normalizes clock times, spoken times, currencies, percentages, decimals and hyphens", () => {
    expect(normalizeDictationPhrase("8:30")).toBe("8 30");
    expect(normalizeDictationPhrase("9:30")).toBe(normalizeDictationPhrase("9.30"));
    expect(normalizeDictationPhrase("9:30")).toBe(normalizeDictationPhrase("09:30"));
    expect(normalizeDictationPhrase("9:30")).toBe(normalizeDictationPhrase("half past nine"));
    expect(normalizeDictationPhrase("9:15")).toBe(normalizeDictationPhrase("quarter past nine"));
    expect(normalizeDictationPhrase("9:45")).toBe(normalizeDictationPhrase("quarter to ten"));
    expect(normalizeDictationPhrase("10.00 p.m.")).toBe(normalizeDictationPhrase("10:00 pm"));
    expect(normalizeDictationPhrase("10 pm")).toBe(normalizeDictationPhrase("10pm"));
    expect(normalizeDictationPhrase("9am")).toBe(normalizeDictationPhrase("9 a.m."));
    expect(normalizeDictationPhrase("9 o'clock")).toBe(normalizeDictationPhrase("9:00"));

    expect(normalizeDictationPhrase("$50")).toBe(normalizeDictationPhrase("50 dollars"));
    expect(normalizeDictationPhrase("£15")).toBe(normalizeDictationPhrase("15 pounds"));
    expect(normalizeDictationPhrase("€20")).toBe(normalizeDictationPhrase("20 euros"));
    expect(normalizeDictationPhrase("£2.00")).toBe(normalizeDictationPhrase("£2"));
    expect(normalizeDictationPhrase("£7.20")).toBe(normalizeDictationPhrase("7.2 pounds"));

    expect(normalizeDictationPhrase("20%")).toBe(normalizeDictationPhrase("20 percent"));
    expect(normalizeDictationPhrase("20%")).toBe(normalizeDictationPhrase("20 per cent"));
    expect(normalizeDictationPhrase("0.2%")).toBe(normalizeDictationPhrase("0.2 percent"));

    expect(normalizeDictationPhrase("67.50")).toBe(normalizeDictationPhrase("67.5"));
    expect(normalizeDictationPhrase("well-known")).toBe(normalizeDictationPhrase("well known"));
    expect(normalizeDictationPhrase("Wi-Fi")).toBe(normalizeDictationPhrase("wifi"));
    expect(normalizeDictationPhrase("south-west")).toBe(normalizeDictationPhrase("southwest"));
    expect(normalizeDictationPhrase("photo-card")).toBe(normalizeDictationPhrase("photocard"));
  });

  it("expands English contractions and apostrophe-less equivalents accurately", () => {
    expect(normalizeDictationPhrase("don't")).toBe(normalizeDictationPhrase("do not"));
    expect(normalizeDictationPhrase("dont")).toBe(normalizeDictationPhrase("do not"));
    expect(normalizeDictationPhrase("can't")).toBe(normalizeDictationPhrase("cannot"));
    expect(normalizeDictationPhrase("can't")).toBe(normalizeDictationPhrase("can not"));
    expect(normalizeDictationPhrase("won't")).toBe(normalizeDictationPhrase("will not"));
    expect(normalizeDictationPhrase("it's")).toBe(normalizeDictationPhrase("it is"));
    expect(normalizeDictationPhrase("it's been used")).toBe(normalizeDictationPhrase("it has been used"));
    expect(normalizeDictationPhrase("I'm")).toBe(normalizeDictationPhrase("I am"));
    expect(normalizeDictationPhrase("we've")).toBe(normalizeDictationPhrase("we have"));
    expect(normalizeDictationPhrase("you'd like")).toBe(normalizeDictationPhrase("you would like"));
    expect(normalizeDictationPhrase("they'd been")).toBe(normalizeDictationPhrase("they had been"));
  });

  it("handles ordinals >= 13th, million, a hundred, and preserves non-numeric 'and' / separate numbers", () => {
    expect(canonicalizeNumberWords("seventeenth")).toBe("17th");
    expect(canonicalizeNumberWords("twentieth")).toBe("20th");
    expect(canonicalizeNumberWords("twenty first")).toBe("21st");
    expect(canonicalizeNumberWords("thirty first")).toBe("31st");
    expect(canonicalizeNumberWords("one million")).toBe("1000000");
    expect(canonicalizeNumberWords("40 million")).toBe("40000000");
    expect(canonicalizeNumberWords("a hundred")).toBe("100");
    expect(canonicalizeNumberWords("a hundred and twenty")).toBe("120");
    expect(canonicalizeNumberWords("two hundred and forty")).toBe("240");
    // Must NEVER swallow non-numeric "and" or sum separate numbers
    expect(canonicalizeNumberWords("i gave that four and the same")).toBe("i gave that 4 and the same");
    expect(canonicalizeNumberWords("between two and four")).toBe("between 2 and 4");
    expect(canonicalizeNumberWords("two and a half")).toBe("2 and a half");
    expect(canonicalizeNumberWords("sixty seven fifty")).toBe("67 50");
  });

  it("collapses phone numbers and postcodes without collapsing addresses, dates, times, or ranges", () => {
    expect(normalizeDictationPhrase("07788 136711")).toBe("07788136711");
    expect(normalizeDictationPhrase("G-T-8, 2-L-C")).toBe("gt82lc");
    expect(normalizeDictationPhrase("PE9 7QT")).toBe("pe97qt");
    expect(normalizeDictationPhrase("E 738 2991 TP")).toBe("e7382991tp");
    expect(normalizeDictationPhrase("0-5 4-4-3 C-H-I 7-7-1")).toBe("05443chi771");
    // Must NOT collapse ordinary prose
    expect(normalizeDictationPhrase("42 West Lane")).toBe("42 west lane");
    expect(normalizeDictationPhrase("84 Park Road")).toBe("84 park road");
    expect(normalizeDictationPhrase("PO Box 676")).toBe("po box 676");
    expect(normalizeDictationPhrase("30 to 39")).toBe("30 to 39");
    expect(normalizeDictationPhrase("75 cm")).toBe("75 cm");
    expect(normalizeDictationPhrase("over 65s")).toBe("over 65s");
    expect(normalizeDictationPhrase("at 5 pm")).toBe("at 5 pm");
  });
});

describe("phraseMatch, quotedClues, buildListeningDictation & resolveDictationCuePlayback", () => {
  it("matches percent and currency forms without false-matching bare numbers", () => {
    expect(phraseMatch("You get 20 percent off today.", "20%")).toEqual({ index: 8, length: 10 });
    expect(phraseMatch("You get 20% off today.", "20 percent")).toEqual({ index: 8, length: 3 });
    expect(phraseMatch("Wait 20 minutes please.", "20%")).toBeUndefined();
    expect(phraseMatch("It costs $50 per night.", "50 dollars")).toEqual({ index: 9, length: 3 });
    // Bare numeric answer keeps the currency sign outside the blank
    expect(phraseMatch("It costs $50 per night.", "50")).toEqual({ index: 10, length: 2 });
  });

  it("extracts clauses from both legacy single-line and new multiline Markdown explanation_vi", () => {
    const test = makeListeningTest();
    const section = test.sections[0];
    const q3 = section.questions[2];
    const clauses = quotedClues(q3, section);
    expect(clauses).toEqual([
      "We've got an excellent team of artists",
      "some of them have been with us from the start",
    ]);

    // Legacy format still supported
    const legacyQ = {
      ...q3,
      explanation_vi: 'Đáp án đúng: A. Trích dẫn: "We made plans to go by train"',
    };
    expect(quotedClues(legacyQ, section)).toEqual(["We made plans to go by train"]);

    // mcq_multi excluded from quotedClues
    const multiSection: TestSection = {
      ...section,
      groups: [{ id: "gm", questionRange: { start: 3, end: 4 }, type: "mcq_multi", questionIds: ["q3", "q4"] }],
    };
    expect(quotedClues(q3, multiSection)).toEqual([]);
  });

  it("builds blanks across all tiers, populates server-only accepted variants, and prevents overlaps", () => {
    const test = makeListeningTest();
    const built = buildListeningDictation(test)!;
    expect(built.key[1]).toBe("13th of January");
    expect(built.key[2]).toBe("20%");
    expect(built.key[3]).toBe("We've got an excellent team of artists");
    expect(built.key[4]).toBe("beaches");

    // Non-choice short blanks accept all official correctAnswers variants
    expect(isDictationAnswerCorrect("13 January", built.key[1], built.accepted[1])).toBe(true);
    expect(isDictationAnswerCorrect("20 per cent", built.key[2], built.accepted[2])).toBe(true);
    expect(isDictationAnswerCorrect("beach", built.key[4], built.accepted[4])).toBe(true);
    // Choice blanks only accept the spoken transcript phrase (not the letter "A")
    expect(isDictationAnswerCorrect("A", built.key[3], built.accepted[3])).toBe(false);
    expect(
      isDictationAnswerCorrect("We have got an excellent team of artists", built.key[3], built.accepted[3]),
    ).toBe(true);

    // Seed Listening tests without synchronized transcript yield 0 blanks
    for (const seedTest of FULL_LISTENING_TESTS) {
      const seedDictation = buildListeningDictation(seedTest);
      expect(Object.keys(seedDictation?.key ?? {})).toHaveLength(0);
    }

    // Legacy fallback targets remain intact for the 3 active tests
    expect(listeningDictationTarget("ielts-vol-1-academic-listening-test-2", 21)).toEqual([
      "p3-cue5",
      "types of sports",
    ]);
  });

  it("resolves multi-blank cue playback using the union of cue bounds and blankPlayback overrides", () => {
    // Single blank uses exact blankPlayback override (handles short 0.05s cues)
    expect(
      resolveDictationCuePlayback(
        { startTime: 135.95, endTime: 136.0, segments: [{ blank: 1 }] },
        { 1: { startTime: 136.6, endTime: 142.93 } },
      ),
    ).toEqual({ startTime: 136.6, endTime: 142.93 });

    // Multi-blank cue expands bounds when blankPlayback starts earlier or ends later
    expect(
      resolveDictationCuePlayback(
        { startTime: 520.78, endTime: 537.64, segments: [{ blank: 9 }, { text: " and " }, { blank: 10 }] },
        {
          9: { startTime: 524.35, endTime: 532.39 },
          10: { startTime: 535.26, endTime: 539.87 },
        },
      ),
    ).toEqual({ startTime: 520.78, endTime: 539.87 });

    // Multi-blank cue without blankPlayback falls back to cue bounds
    expect(
      resolveDictationCuePlayback({
        startTime: 10,
        endTime: 22,
        segments: [{ blank: 1 }, { text: " / " }, { blank: 2 }],
      }),
    ).toEqual({ startTime: 10, endTime: 22 });
  });
});

describe("POST /api/tests/listening-dictation security & grading", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifySameOrigin.mockReturnValue(true);
    mockGetCurrentUser.mockResolvedValue({ id: "user-1", email: "u@example.com", role: "learner" });
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 19, retryAfterSec: 0, backend: "memory" });
    mockGetIeltsTestBySlug.mockResolvedValue(makeListeningTest());
  });

  async function postJson(body: unknown, rawText?: string) {
    const { POST } = await import("@/app/api/tests/listening-dictation/route");
    const req = new Request("https://onielts.vn/api/tests/listening-dictation", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://onielts.vn" },
      body: rawText ?? JSON.stringify(body),
    });
    return POST(req);
  }

  it("enforces same-origin (403), authentication (401), rate limit with Retry-After (429), and body size limit (413)", async () => {
    mockVerifySameOrigin.mockReturnValueOnce(false);
    const res403 = await postJson({ slug: "test-dictation-unit", answers: { "1": "13 January" } });
    expect(res403.status).toBe(403);
    expect(res403.headers.get("Cache-Control")).toBe("private, no-store");

    mockGetCurrentUser.mockResolvedValueOnce(null);
    const res401 = await postJson({ slug: "test-dictation-unit", answers: { "1": "13 January" } });
    expect(res401.status).toBe(401);
    expect(res401.headers.get("Cache-Control")).toBe("private, no-store");

    mockCheckRateLimit.mockResolvedValueOnce({ allowed: false, remaining: 0, retryAfterSec: 42, backend: "memory" });
    const res429 = await postJson({ slug: "test-dictation-unit", answers: { "1": "13 January" } });
    expect(res429.status).toBe(429);
    expect(res429.headers.get("Retry-After")).toBe("42");
    expect(res429.headers.get("Cache-Control")).toBe("private, no-store");

    const hugePayload = JSON.stringify({ slug: "test-dictation-unit", answers: { "1": "a".repeat(40_000) } });
    const res413 = await postJson(null, hugePayload);
    expect(res413.status).toBe(413);
  });

  it("rejects empty submissions (400) and tests without dictation blanks (404)", async () => {
    const res400 = await postJson({ slug: "test-dictation-unit", answers: { "1": "   " } });
    expect(res400.status).toBe(400);

    mockGetIeltsTestBySlug.mockResolvedValueOnce(FULL_LISTENING_TESTS[0]);
    const res404 = await postJson({ slug: FULL_LISTENING_TESTS[0].slug, answers: { "1": "seven" } });
    expect(res404.status).toBe(404);
  });

  it("grades multi-variant and normalized answers while NEVER revealing expected phrases for unattempted blanks", async () => {
    const res = await postJson({
      slug: "test-dictation-unit",
      answers: {
        "1": "January 13",
        "2": "20 per cent",
        "3": "wrong guess",
        // Blank 4 intentionally left empty to verify no answer leakage
        "4": "",
      },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const data = (await res.json()) as Record<string, { expected: string; correct: boolean }>;

    expect(data["1"]).toEqual({ expected: "13th of January", correct: true });
    expect(data["2"]).toEqual({ expected: "20%", correct: true });
    expect(data["3"]).toEqual({ expected: "We've got an excellent team of artists", correct: false });
    expect(data["4"]).toBeUndefined();
  });
});

describe("ListeningPlayer & ListeningDictationClient SSR/UX invariants", () => {
  it("localizes ListeningPlayer controls in English and Vietnamese", () => {
    const section: TestSection = {
      id: "part1",
      title: "Part 1",
      audioUrl: "https://media.example.test/part1.mp3",
      audioDuration: 180,
      audioContentStart: 25,
      questions: [],
    };
    const enHtml = renderToStaticMarkup(
      createElement(ListeningPlayer, {
        section,
        exam: false,
        autoplay: false,
        initialTime: 0,
        hideTranscript: true,
        isEn: true,
        onEnded: () => {},
        onProgress: () => {},
      }),
    );
    expect(enHtml).toContain("Skip intro");
    expect(enHtml).toContain('aria-label="Play audio"');
    expect(enHtml).toContain('aria-label="Back 5 seconds"');
    expect(enHtml).not.toContain("Qua intro");
    expect(enHtml).not.toContain("<details");

    const viHtml = renderToStaticMarkup(
      createElement(ListeningPlayer, {
        section,
        exam: false,
        autoplay: false,
        initialTime: 0,
        hideTranscript: true,
        isEn: false,
        onEnded: () => {},
        onProgress: () => {},
      }),
    );
    expect(viHtml).toContain("Qua intro");
    expect(viHtml).toContain('aria-label="Phát audio"');
  });

  it("renders helpful fallback with navigation CTAs when a test has 0 dictation blanks", () => {
    const html = renderToStaticMarkup(
      createElement(ListeningDictationClient, {
        title: "Listening 01",
        slug: "listening-01-community-heritage-centre",
        parts: [],
        initialPart: 0,
        questionCount: 40,
        isEn: false,
      }),
    );
    expect(html).toContain("Đề thi này chưa hỗ trợ chế độ Nghe chép");
    expect(html).toContain('href="/tests/listening-01-community-heritage-centre"');
    expect(html).toContain('href="/tests/listening-01-community-heritage-centre?mode=group&amp;part=1"');
  });

  it("keeps speaker buttons out of Tab flow and prevents iOS zoom on dictation inputs", () => {
    const built = buildListeningDictation(makeListeningTest())!;
    const html = renderToStaticMarkup(
      createElement(ListeningDictationClient, {
        title: "Sample Listening Test",
        slug: "test-dictation-unit",
        parts: built.parts,
        initialPart: 0,
        questionCount: 4,
        draftOwnerId: "user-1",
        isEn: true,
      }),
    );
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain("text-base");
    expect(html).toContain("sm:text-sm");
    expect(html).toContain("width:14ch");
  });
});
