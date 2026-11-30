import { describe, expect, it } from "vitest";
import {
  cleanCompletionText,
  cleanMatchingPrompt,
  cleanReadingBankText,
  instructionWithoutReuseNote,
  readingPassageTitle,
} from "../src/lib/reading-display";

describe("Reading text display", () => {
  it("removes question ranges and source instructions from passage titles", () => {
    expect(readingPassageTitle("Passage 1: 1 on the Following Page. (Questions 1–13)", 1)).toBe("Passage 1");
    expect(readingPassageTitle("Passage 2: READING PASSAGE-2 Questions (Questions 14–26)", 2)).toBe("Passage 2");
    expect(readingPassageTitle("Passage 3: The Rainmaker (Questions 27–40)", 3)).toBe("Passage 3: The Rainmaker");
  });

  it("discards column labels while keeping choice content", () => {
    expect(cleanReadingBankText("Early research i ii iii iv v vi vii viii")).toBe("Early research");
    expect(cleanReadingBankText("Ancient tools A B C D")).toBe("Ancient tools");
    expect(cleanReadingBankText("Grade A or Type B")).toBe("Grade A or Type B");
  });

  it("avoids repeating group instructions and usage notes", () => {
    expect(cleanMatchingPrompt("Choose the correct heading (i–viii) for Section C.", "matching_headings")).toBe("Section C.");
    expect(cleanMatchingPrompt("Which section (A–H) contains the following information? The origin of the term.", "matching_info")).toBe("The origin of the term.");
    expect(cleanMatchingPrompt("Match the statement with the correct option (A–G): Robert Boyle", "matching_features")).toBe("Robert Boyle");
    expect(instructionWithoutReuseNote("Match each claim. NB You may use any letter more than once.")).toBe("Match each claim.");
  });

  it("joins soft line breaks while keeping real paragraph breaks and answer blanks", () => {
    expect(cleanCompletionText("## The trial showed\npositive results {{15}}.\n\nNext paragraph")).toBe("The trial showed positive results {{15}}.\n\nNext paragraph");
  });
});
