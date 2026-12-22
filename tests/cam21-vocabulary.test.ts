import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { catalog, totalEntries } from "@/app/vocabulary/catalog";
import {
  decks,
  extraTrials,
  get,
  lessons,
  words,
} from "@/app/vocabulary/lessons";

describe("Cambridge 21 vocabulary", () => {
  it("preserves Test 1 links and saved IDs while keeping all new decks distinct", () => {
    expect(catalog.slice(0, 3).map((l) => l.id)).toEqual(["p1", "p2", "p3"]);
    expect(get(101)?.word).toBe("amass");
    expect(new Set(decks.map((d) => d.id)).size).toBe(decks.length);
    expect(catalog).toHaveLength(12);
    expect(new Set(catalog.map((l) => l.slug)).size).toBe(12);
    expect(totalEntries).toBe(600);
    expect(words).toHaveLength(totalEntries);
    expect(new Set(words.map((w) => w.id)).size).toBe(totalEntries);
  });

  it.each(catalog)(
    "links the article, words, quiz and PDF for $slug",
    (entry) => {
      const { testNumber, p, ordinal, id, pdf } = entry;
      const lesson = lessons[ordinal - 1];
      expect(lesson.id).toBe(id);
      expect(lesson.items).toHaveLength(50);
      expect(lesson.items.map((w: { number: number }) => w.number)).toEqual(
        Array.from({ length: 50 }, (_, i) => i + 1),
      );
      const ids = new Set<number>();
      for (const word of lesson.items) {
        expect([word.testNumber, word.passage]).toEqual([testNumber, p]);
        expect(word.synonyms).toHaveLength(3);
        expect(
          new Set(word.synonyms.map((s: { en: string }) => s.en)).size,
        ).toBe(3);
        ids.add(word.id);
      }
      expect(lesson.stops).toHaveLength(3);
      for (const [wordId, , , excerpt] of lesson.stops) {
        expect(ids.has(wordId)).toBe(true);
        for (const match of excerpt.matchAll(/\[(\d+)\|/g)) {
          expect(ids.has(Number(match[1]))).toBe(true);
        }
      }
      expect(new Set(lesson.test).size).toBe(5);
      for (const wordId of lesson.test) {
        expect(ids.has(wordId)).toBe(true);
        if (testNumber > 1) {
          const trial = extraTrials[wordId];
          expect(trial).toHaveLength(5);
          expect(new Set(trial.slice(0, 4)).size).toBe(4);
        }
      }
      expect(existsSync("public/vocabulary-files/" + pdf)).toBe(true);
    },
  );
});
