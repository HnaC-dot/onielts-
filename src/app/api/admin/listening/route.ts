import { Buffer } from "node:buffer";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaff, verifySameOrigin } from "@/lib/admin-auth";
import { listListeningImports, publishListeningImport, readListeningSource, saveListeningImport } from "@/lib/listening/admin";
import { MAX_LISTENING_UPLOAD, readListeningFiles, validateListeningFiles } from "@/lib/listening/import-files";
import { listeningSchema } from "@/lib/listening/schema";

const noStore = { "Cache-Control": "private, no-store" };
export async function GET(req: Request) {
  const guard = await requireStaff("editor");
  if (!guard.ok) return guard.response;
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json(await listListeningImports(), { headers: noStore });
  const source = await readListeningSource(id);
  return NextResponse.json(source, { status: source ? 200 : 404, headers: noStore });
}

export async function PATCH(req: Request) {
  if (!verifySameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const guard = await requireStaff("editor");
  if (!guard.ok) return guard.response;
  const payload = z.object({ id: z.string().max(100), published: z.boolean() }).safeParse(await req.json().catch(() => null));
  if (!payload.success) return NextResponse.json({ error: "Invalid status request" }, { status: 400 });
  const { id, published } = payload.data;
  const source = listeningSchema.safeParse(await readListeningSource(id));
  if (!source.success) return NextResponse.json({ error: "Invalid source or test not found" }, { status: 400 });
  const saved = await publishListeningImport(id, published, source.data, guard.user);
  return NextResponse.json(saved ? { ok: true } : { error: "Test changed, reload and try again" }, { status: saved ? 200 : 409 });
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const guard = await requireStaff("editor");
  if (!guard.ok) return guard.response;
  if (Number(req.headers.get("content-length") ?? 0) > MAX_LISTENING_UPLOAD + 100_000)
    return NextResponse.json({ error: "Upload exceeds 4 MB" }, { status: 413 });
  try {
    const reader = req.body?.getReader();
    if (!reader) return NextResponse.json({ error: "Missing upload" }, { status: 400 });
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      length += next.value.byteLength;
      if (length > MAX_LISTENING_UPLOAD + 100_000) {
        await reader.cancel();
        return NextResponse.json({ error: "Upload exceeds 4 MB" }, { status: 413 });
      }
      chunks.push(next.value);
    }
    const form = await new Response(Buffer.concat(chunks), { headers: { "Content-Type": req.headers.get("content-type") ?? "" } }).formData();
    const mode = form.get("mode");
    const duplicate = form.get("duplicate");
    const files = form.getAll("files").filter((f): f is File => typeof f !== "string");
    if (!files.length || !["preview", "import"].includes(String(mode)) || !["skip", "update"].includes(String(duplicate))) {
      return NextResponse.json({ error: "Select one or more JSON/ZIP files and a duplicate policy" }, { status: 400 });
    }
    const opened = await readListeningFiles(files);
    const { candidates, errors } = validateListeningFiles(opened.files);
    errors.unshift(...opened.errors);
    const existing = await listListeningImports();
    const previews = candidates.map(({ data, file }) => ({
      file, slug: data.slug, title: data.title, parts: data.sections.length,
      groups: data.sections.reduce((n, p) => n + p.groups.length, 0), questions: data.totalQuestions,
      duplicate: existing.some(t => t.slug === data.slug),
      sections: data.sections.map(part => ({
        part: part.partNumber, title: part.title,
        groups: part.groups.map(g => ({ type: g.type, start: g.questionRange.start, end: g.questionRange.end })),
      })),
    }));
    const results = [];
    if (mode === "import") {
      for (const { data, file } of candidates) {
        try {
          const id = await saveListeningImport(data, duplicate === "update", guard.user);
          results.push({ file, slug: data.slug, status: id ? "saved" : "skipped", id });
        } catch (error) {
          results.push({ file, slug: data.slug, status: "failed", error: error instanceof Error ? error.message : "Save failed" });
        }
      }
    }
    return NextResponse.json({ errors, previews, results, warnings: candidates.flatMap(c => c.warnings) }, { headers: noStore });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to process batch" }, { status: 400 });
  }
}
