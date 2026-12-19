import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { formatFlashcardExample, sameFlashcardContext } from "@/lib/flashcard-selection";

const { currentUser, getCards, createCard, deleteCard } = vi.hoisted(() => ({
  currentUser: vi.fn(),
  getCards: vi.fn(),
  createCard: vi.fn(),
  deleteCard: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getCurrentUser: currentUser }));
vi.mock("@/lib/admin-auth", () => ({ verifySameOrigin: () => true }));
vi.mock("@/lib/supabase/server", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/db", () => ({
  getFlashcardsForUser: getCards,
  createFlashcardItem: createCard,
  deleteFlashcardItem: deleteCard,
  reviewFlashcardItem: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: async () => ({ allowed: true }),
  getRequestClientKey: () => "flashcard-selection-test",
}));

import { POST } from "@/app/api/flashcards/route";
import { DELETE } from "@/app/api/flashcards/review/route";

const item = {
  term: "Coastal erosion",
  from_selection: true,
  definition_vi: "",
  example_sentence: formatFlashcardExample("Coastal erosion shapes the bay.", "Reading · Passage 2"),
};
const request = (method: string, body: unknown) => new Request("http://localhost/api/flashcards", {
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

beforeEach(() => {
  vi.clearAllMocks();
  currentUser.mockResolvedValue({ id: "owner", role: "learner" });
  getCards.mockResolvedValue({ cards: [], sets: [] });
  createCard.mockResolvedValue({ card: { id: "new-card" }, setId: "owned-set" });
  deleteCard.mockResolvedValue(true);
});

describe("Flashcards from selected text", () => {
  it("keeps sentence and source within the existing field limit", () => {
    const source = "Cambridge · Passage 2";
    const example = formatFlashcardExample("A".repeat(550), source);
    expect(example.length).toBeLessThanOrEqual(500);
    expect(example.endsWith(source)).toBe(true);
    expect(sameFlashcardContext({ term: "WORD", example_sentence: "Example.\n\n— Source A" },
      " word ", "Example.\n\n— Source B")).toBe(true);
  });

  it("saves a contextual card without an AI-generated definition and undoes the new card", async () => {
    const response = await POST(request("POST", item));
    expect(response.status).toBe(201);
    expect(createCard).toHaveBeenCalledWith("owner", expect.objectContaining({
      definition_vi: "", example_sentence: item.example_sentence,
    }));
    const saved = await response.json();
    const undone = await DELETE(request("DELETE", { cardId: saved.card.id }));
    expect(await undone.json()).toEqual({ ok: true });
    expect(deleteCard).toHaveBeenCalledWith("owner", false, "new-card");
  });

  it("leaves existing cards untouched when the same selection has already been saved", async () => {
    getCards.mockResolvedValue({ cards: [{
      user_id: "owner", term: "COASTAL  EROSION", example_sentence: "Coastal erosion shapes the bay.",
    }] });
    const response = await POST(request("POST", item));
    expect(await response.json()).toEqual({ ok: true, duplicate: true });
    expect(createCard).not.toHaveBeenCalled();
    expect(deleteCard).not.toHaveBeenCalled();
  });

  it("returns 401 without creating a card for a signed-out visitor", async () => {
    currentUser.mockResolvedValue(null);
    expect((await POST(request("POST", item))).status).toBe(401);
    expect(createCard).not.toHaveBeenCalled();
  });
});
