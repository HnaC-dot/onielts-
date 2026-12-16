import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const VALID_UID = "11111111-1111-4111-8111-111111111111";

let nextSelectError: { code?: string; message?: string } | null = null;
let nextUpsertError: { code?: string; message?: string } | null = null;

const mockSb = {
  from: vi.fn(() => ({
    select: () => ({
      eq: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: nextSelectError }),
        }),
      }),
    }),
    upsert: async () => ({ error: nextUpsertError }),
  })),
};

vi.mock("@/lib/supabase/server", () => ({
  isSupabaseConfigured: () => true,
  createSupabaseServerClient: async () => mockSb,
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => ({
    id: VALID_UID,
    email: "qa@onielts.vn",
    role: "learner",
  }),
}));

vi.mock("@/lib/admin-auth", () => ({
  verifySameOrigin: () => true,
}));

import { GET, PUT } from "@/app/api/dictation/progress/route";

describe("BUG-02: /api/dictation/progress error handling", () => {
  beforeEach(() => {
    nextSelectError = null;
    nextUpsertError = null;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("degrades gracefully with 200 tablePending when table GRANT is missing (42501 permission denied for table)", async () => {
    nextSelectError = {
      code: "42501",
      message: "permission denied for table youtube_dictation_progress",
    };
    const getRes = await GET(
      new Request("https://onielts.vn/api/dictation/progress?videoId=dQw4w9WgXcQ")
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody).toMatchObject({ ok: true, authenticated: true, progress: null, tablePending: true });

    nextUpsertError = {
      code: "42501",
      message: "permission denied for table youtube_dictation_progress",
    };
    const putRes = await PUT(
      new Request("https://onielts.vn/api/dictation/progress", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoId: "dQw4w9WgXcQ",
          videoTitle: "Demo",
          channelName: "CNBC",
          currentIndex: 1,
          completedIndices: [0],
          notes: {},
        }),
      })
    );
    expect(putRes.status).toBe(200);
    const putBody = await putRes.json();
    expect(putBody).toMatchObject({ ok: true, tablePending: true });
  });

  it("returns 403 (never degrades/bypasses) when RLS blocks a locked account", async () => {
    nextUpsertError = {
      code: "42501",
      message: 'new row violates row-level security policy for table "youtube_dictation_progress"',
    };
    const putRes = await PUT(
      new Request("https://onielts.vn/api/dictation/progress", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoId: "dQw4w9WgXcQ",
          videoTitle: "Demo",
          channelName: "CNBC",
          currentIndex: 1,
          completedIndices: [0],
          notes: {},
        }),
      })
    );
    expect(putRes.status).toBe(403);
  });
});
