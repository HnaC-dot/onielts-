import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import {
  importFlashcardItemsBatch,
  removeFlashcardTermsFromSet,
} from "@/lib/db";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-json";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { catalog, totalEntries } from "@/app/vocabulary/catalog";
import { decks, words } from "@/app/vocabulary/lessons";

interface VocabEntry {
  id: number;
  testNumber: number;
  passage: number;
  word: string;
  ipa?: string;
  pos?: string;
  meaning: string;
  phrase?: string;
  source?: string;
  synonyms?: Array<{ en: string; vi: string }>;
}

const importVocabularySchema = z
  .object({
    deckId: z.string().trim().min(1).max(40).optional(),
    wordIds: z.array(z.number().int().positive()).min(1).max(totalEntries).optional(),
    setTitle: z.string().trim().min(1).max(120).optional(),
  })
  .refine((data) => Boolean(data.deckId || (data.wordIds && data.wordIds.length > 0)), {
    message: "Vui lòng chọn bộ từ hoặc danh sách từ cần nạp.",
  });

const removeVocabularySchema = z.object({
  wordIds: z.array(z.number().int().positive()).min(1).max(100),
  setTitle: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .optional()
    .default("Săn từ cùng Onie · Sổ tay"),
});

function mapVocabWordToCard(w: VocabEntry) {
  const passageInfo = catalog.find(
    (l) => l.testNumber === w.testNumber && l.p === w.passage
  );
  const synEn = (w.synonyms ?? [])
    .map((s) => s.en)
    .filter(Boolean)
    .slice(0, 3)
    .join(" · ");
  const ipa = w.ipa ? `/${w.ipa.replace(/^\/|\/$/g, "")}/` : "";
  return {
    term: w.word.trim(),
    phonetic: ipa,
    part_of_speech: (w.pos ?? "").trim(),
    definition_vi: w.meaning.trim(),
    definition_en: synEn,
    example_sentence: (w.source || w.phrase || "").trim().slice(0, 500),
    source_ref: passageInfo
      ? `Cam 21 T${w.testNumber} P${w.passage} · ${passageInfo.title}`
      : `Cambridge 21 Test ${w.testNumber} · Passage ${w.passage}`,
  };
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403 }
    );
  }

  try {
    const user = await getCurrentUser();
    if (isSupabaseConfigured() && !user) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để nạp từ vựng vào VocabLoop." },
        { status: 401 }
      );
    }

    const rate = await checkRateLimit(
      `fc-vocab-import:${getRequestClientKey(req, user?.id)}`,
      30,
      60_000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
        },
        { status: 429 }
      );
    }

    const jsonResult = await readJsonBody(req);
    if (!jsonResult.ok) return jsonResult.response;

    const parsed = importVocabularySchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu nạp từ vựng không hợp lệ." },
        { status: 400 }
      );
    }

    const allWords = words as VocabEntry[];
    const allDecks = decks as Array<{
      id: string;
      p: number;
      testNumber?: number;
      title: string;
      items: VocabEntry[];
    }>;

    let selectedWords: VocabEntry[] = [];
    let defaultTitle = "Săn từ cùng Onie · Cambridge 21";
    let defaultDescription = "Từ vựng IELTS Reading đồng bộ từ Săn từ cùng Onie";

    if (parsed.data.deckId) {
      if (parsed.data.deckId === "all") {
        // Preserve the original Test 1 shortcut for existing clients.
        selectedWords = allWords.filter((w) => w.testNumber === 1);
        defaultTitle = "Cambridge 21 · Test 1 (150 từ)";
        defaultDescription = "Trọn bộ 150 từ vựng Cambridge 21 Test 1 (3 Passages)";
      } else {
        const deck = allDecks.find((d) => d.id === parsed.data.deckId);
        if (!deck) {
          return NextResponse.json(
            { error: "Không tìm thấy bộ từ vựng tương ứng." },
            { status: 404 }
          );
        }
        selectedWords = deck.items;
        defaultTitle = deck.id.startsWith("p")
          ? `Cam 21 T${deck.testNumber} P${deck.p} · ${deck.title}`
          : `Cam 21 · ${deck.title}`;
        const test = deck.testNumber ? ` Test ${deck.testNumber}` : "";
        defaultDescription = `Bộ ${deck.items.length} từ vựng từ Săn từ cùng Onie (Cambridge 21${test})`;
      }
    } else if (parsed.data.wordIds) {
      const idSet = new Set(parsed.data.wordIds);
      selectedWords = allWords.filter((w) => idSet.has(w.id));
    }

    if (selectedWords.length === 0) {
      return NextResponse.json(
        { error: "Không có từ vựng hợp lệ để nạp." },
        { status: 400 }
      );
    }

    const result = await importFlashcardItemsBatch(user?.id ?? null, {
      setTitle: parsed.data.setTitle || defaultTitle,
      setDescription: defaultDescription,
      items: selectedWords.map(mapVocabWordToCard),
    });

    if (!result) {
      return NextResponse.json(
        { error: "Không thể nạp từ vựng vào VocabLoop lúc này." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        set: result.set,
        cards: result.cards,
        importedCount: result.importedCount,
        skippedCount: result.skippedCount,
        totalSelected: selectedWords.length,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Không thể nạp từ vựng vào VocabLoop lúc này." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403 }
    );
  }

  try {
    const user = await getCurrentUser();
    if (isSupabaseConfigured() && !user) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để xóa thẻ trong VocabLoop." },
        { status: 401 }
      );
    }

    const rate = await checkRateLimit(
      `fc-vocab-remove:${getRequestClientKey(req, user?.id)}`,
      30,
      60_000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
        },
        { status: 429 }
      );
    }

    const jsonResult = await readJsonBody(req);
    if (!jsonResult.ok) return jsonResult.response;

    const parsed = removeVocabularySchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Danh sách từ cần gỡ không hợp lệ." },
        { status: 400 }
      );
    }

    const idSet = new Set(parsed.data.wordIds);
    const terms = (words as VocabEntry[])
      .filter((w) => idSet.has(w.id))
      .map((w) => w.word);

    if (terms.length === 0) {
      return NextResponse.json({ ok: true, removedCount: 0 }, { status: 200 });
    }

    const result = await removeFlashcardTermsFromSet(user?.id ?? null, {
      setTitle: parsed.data.setTitle,
      terms,
    });

    if (!result) {
      return NextResponse.json(
        { error: "Không thể gỡ thẻ khỏi VocabLoop lúc này." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { ok: true, removedCount: result.removedCount },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { error: "Không thể gỡ thẻ khỏi VocabLoop lúc này." },
      { status: 500 }
    );
  }
}
