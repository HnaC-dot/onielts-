import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({
  ...await original<typeof import("next/server")>(),
  after: (task: () => Promise<void>) => void task(),
}));
vi.mock("@/lib/supabase/server", () => ({
  isSupabaseConfigured: () => false,
  isServiceRoleConfigured: () => false,
  createSupabaseAdminClient: () => null,
}));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
  getRequestIp: () => "local",
  getRequestClientKey: () => "local",
}));
vi.mock("@/lib/email", () => ({ sendContactSupportAlertEmail: vi.fn() }));
vi.mock("@/lib/admin-auth", async (original) => ({
  ...await original<typeof import("@/lib/admin-auth")>(),
  requireStaff: vi.fn(),
  recordAuditLog: vi.fn(),
}));

import { POST } from "@/app/api/contact/route";
import { GET } from "@/app/api/admin/inbox/image/route";
import { requireStaff } from "@/lib/admin-auth";
import { sendContactSupportAlertEmail } from "@/lib/email";
import { listInboxBundle, updateContactMessageCms, deleteContactMessageCms } from "@/lib/cms-system";
import { readStore } from "@/lib/store";
import { NextResponse } from "next/server";

const actor = { id: "staff", role: "admin", email: "admin@example.com" } as const;
const feedback = { source: "onie", message: "Nội dung góp ý", category: "test" };
const submit = (body: object) => POST(new Request("https://example.com/api/contact", {
  method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" },
}));

describe("Onie feedback", () => {
  it("keeps anonymous reports private, serves an image only to staff and deletes it with the report", async () => {
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "white" } }).png().toBuffer();
    const response = await submit({ ...feedback, image: "data:image/png;base64," + png.toString("base64"), question: "Test 1, Q5" });
    expect(response.status).toBe(201);
    const { id } = await response.json();
    const contact = (await listInboxBundle()).contacts.find(c => c.id === id);
    expect(contact).toMatchObject({
      name: "Ẩn danh", email: "", onie_category: "test", status: "new",
      has_image: true, message: "Test 1, Q5\n\nNội dung góp ý",
    });
    expect(contact).not.toHaveProperty("onie_image");
    expect(sendContactSupportAlertEmail).toHaveBeenCalledWith(expect.objectContaining({ fromOnie: true, ticketId: id }));
    const request = new Request("https://example.com/api/admin/inbox/image?id=" + id);
    vi.mocked(requireStaff).mockResolvedValueOnce({ ok: false, response: NextResponse.json({}, { status: 403 }) });
    expect((await GET(request)).status).toBe(403);
    vi.mocked(requireStaff).mockResolvedValue({
      ok: true, user: { ...readStore().profiles[0], ...actor, isPremium: true, authMode: "demo" },
    });
    const image = await GET(request);
    expect(image.headers.get("cache-control")).toContain("no-store");
    expect((await sharp(await image.arrayBuffer()).metadata()).format).toBe("webp");
    for (const status of ["processing", "replied"]) {
      expect((await updateContactMessageCms({ id, status }, actor)).ok).toBe(true);
      expect(readStore().contact_messages.find(c => c.id === id)?.status).toBe(status);
    }
    await deleteContactMessageCms(id, actor);
    expect((await GET(request)).status).toBe(404);
  });

  it("stores an idea with a reply address without publishing it for voting", async () => {
    const before = readStore().feature_requests.length;
    const res = await submit({ ...feedback, category: "idea", email: "student@example.org" });
    expect(res.status).toBe(201);
    expect(readStore().feature_requests).toHaveLength(before);
    expect(readStore().contact_messages[0]).toMatchObject({ email: "student@example.org", onie_category: "idea" });
  });

  it("rejects invalid input and preserves the existing contact requirements", async () => {
    const before = readStore().contact_messages.length;
    for (const bad of [{ category: "fake" }, { email: "bad" }, { honeypot: "spam" }, { message: "  " },
      { image: "data:image/png;base64,AAAA" }, { image: "data:image/svg+xml;base64,AAAA" }]) {
      expect((await submit({ ...feedback, ...bad })).status).toBe(400);
    }
    expect((await submit({ ...feedback, image: "a".repeat(1_460_000) })).status).toBe(413);
    const message = { subject: "Support", name: "Minh", message: "A normal contact message" };
    expect((await submit(message)).status).toBe(400);
    expect(readStore().contact_messages).toHaveLength(before);
    expect((await submit({ ...message, email: "minh@example.org" })).status).toBe(201);
  });
});
