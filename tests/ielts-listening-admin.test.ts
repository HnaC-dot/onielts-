import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const mocks = vi.hoisted(() => ({
  requireStaff: vi.fn(),
  verifySameOrigin: vi.fn(),
  listListeningImports: vi.fn(),
  readListeningSource: vi.fn(),
  publishListeningImport: vi.fn(),
  saveListeningImport: vi.fn(),
}));
vi.mock("../src/lib/admin-auth", () => mocks);
vi.mock("../src/lib/listening/admin", () => mocks);
import { GET, PATCH, POST } from "../src/app/api/admin/listening/route";

const body = readFileSync("examples/ielts-listening-example.json", "utf8");
const url = "https://test.invalid/api/admin/listening";
const user = { id: "editor", email: "editor@test.invalid", role: "editor" };
function request(mode = "import", duplicate = "skip") {
  const form = new FormData();
  form.set("mode", mode);
  form.set("duplicate", duplicate);
  form.append("files", new File([body], "valid.json"));
  form.append("files", new File(["invalid"], "broken.json"));
  return new Request(url, { method: "POST", body: form });
}

describe("Listening import authorization and persistence boundary", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireStaff.mockResolvedValue({ ok: true, user });
    mocks.verifySameOrigin.mockReturnValue(true);
    mocks.listListeningImports.mockResolvedValue([]);
  });

  it("returns role guard responses and rejects cross-origin writes", async () => {
    mocks.requireStaff.mockImplementation(async () => ({ ok: false, response: new Response(null, { status: 403 }) }));
    expect((await GET(new Request(url))).status).toBe(403);
    expect((await POST(request())).status).toBe(403);
    expect((await PATCH(new Request(url, { method: "PATCH" }))).status).toBe(403);
    mocks.verifySameOrigin.mockReturnValue(false);
    expect((await POST(request())).status).toBe(403);
    expect(mocks.requireStaff).toHaveBeenCalledWith("editor");
    expect(mocks.saveListeningImport).not.toHaveBeenCalled();
  });

  it("previews without writing and passes duplicate policies to the atomic writer", async () => {
    const preview = await (await POST(request("preview"))).json();
    expect(preview.previews[0]).toMatchObject({ parts: 4, questions: 40 });
    expect(mocks.saveListeningImport).not.toHaveBeenCalled();
    mocks.saveListeningImport.mockResolvedValueOnce(null).mockResolvedValueOnce("saved-id");
    expect((await (await POST(request())).json()).results[0].status).toBe("skipped");
    expect((await (await POST(request("import", "update"))).json()).results[0].status).toBe("saved");
    expect(mocks.saveListeningImport).toHaveBeenNthCalledWith(2, expect.objectContaining({ totalQuestions: 40 }), true, user);
  });

  it("reports atomic write failure and never writes malformed files", async () => {
    mocks.saveListeningImport.mockRejectedValue(new Error("Transaction failed"));
    const report = await (await POST(request())).json();
    expect(mocks.saveListeningImport).toHaveBeenCalledTimes(1);
    expect(report.results).toEqual([expect.objectContaining({ status: "failed", file: "valid.json" })]);
    expect(report.errors).toEqual([expect.objectContaining({ file: "broken.json" })]);
  });
});
