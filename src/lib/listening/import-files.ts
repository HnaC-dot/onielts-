import { fromBuffer, type ZipFile } from "yauzl";
import { listeningSchema, type ListeningImport } from "./schema";

export const MAX_LISTENING_UPLOAD = 4_000_000;
const MAX_EXPANDED = 20_000_000;
const MAX_TESTS = 50;
export interface ImportFile { name: string; content: string }
export interface ImportIssue { file: string; field: string; message: string }
export interface Candidate { file: string; data: ListeningImport; warnings: ImportIssue[] }

async function zipFiles(buffer: Buffer, name: string): Promise<ImportFile[]> {
  return new Promise((resolve, reject) => {
    fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true }, (err, zip?: ZipFile) => {
      if (err || !zip) { reject(err ?? new Error("Invalid ZIP")); return; }
      let size = 0;
      const files: ImportFile[] = [];
      const fail = (error: Error) => { zip.close(); reject(error); };
      zip.on("error", fail);
      zip.on("end", () => resolve(files));
      zip.on("entry", entry => {
        if (!entry.fileName.toLowerCase().endsWith(".json") || entry.fileName.startsWith("__MACOSX/")) { zip.readEntry(); return; }
        size += entry.uncompressedSize;
        if (files.length >= MAX_TESTS || size > MAX_EXPANDED) { fail(new Error("ZIP exceeds expanded size or file limit")); return; }
        zip.openReadStream(entry, (error, stream) => {
          if (error || !stream) { fail(error ?? new Error("Cannot read ZIP entry")); return; }
          const chunks: Buffer[] = [];
          stream.on("data", chunk => chunks.push(chunk));
          stream.on("error", fail);
          stream.on("end", () => {
            files.push({ name: `${name}/${entry.fileName}`, content: Buffer.concat(chunks).toString("utf8") });
            zip.readEntry();
          });
        });
      });
      zip.readEntry();
    });
  });
}

export async function readListeningFiles(uploads: File[]): Promise<{ files: ImportFile[]; errors: ImportIssue[] }> {
  if (uploads.reduce((total, file) => total + file.size, 0) > MAX_LISTENING_UPLOAD || uploads.length > MAX_TESTS) {
    throw new Error("Upload at most 50 files and 4 MB per batch");
  }
  const files: ImportFile[] = [];
  const errors: ImportIssue[] = [];
  for (const file of uploads) {
    try {
      if (/\.zip$/i.test(file.name)) {
        const entries = await zipFiles(Buffer.from(await file.arrayBuffer()), file.name);
        if (!entries.length) throw new Error("ZIP does not contain JSON files");
        files.push(...entries);
      } else if (/\.json$/i.test(file.name)) files.push({ name: file.name, content: await file.text() });
      else throw new Error("Use JSON or ZIP");
      if (files.length > MAX_TESTS || files.reduce((sum, item) => sum + Buffer.byteLength(item.content), 0) > MAX_EXPANDED) {
        return { files: [], errors: [{ file: file.name, field: "", message: "Batch exceeds 50 JSON files or 20 MB expanded" }] };
      }
    } catch (error) {
      errors.push({ file: file.name, field: "", message: error instanceof Error ? error.message : "Cannot open file" });
    }
  }
  return { files, errors };
}

export function validateListeningFiles(files: ImportFile[]) {
  const candidates: Candidate[] = [];
  const errors: ImportIssue[] = [];
  const slugs = new Set<string>();
  const ids = new Set<string>();
  for (const file of files) {
    let parsed: unknown;
    try { parsed = JSON.parse(file.content.replace(/^\uFEFF/, "")); }
    catch { errors.push({ file: file.name, field: "", message: "Invalid JSON syntax" }); continue; }
    const result = listeningSchema.safeParse(parsed);
    if (!result.success) {
      errors.push(...result.error.issues.map(issue => ({ file: file.name, field: issue.path.join("."), message: issue.message })));
      continue;
    }
    const data = result.data;
    if (slugs.has(data.slug) || ids.has(data.id)) {
      errors.push({ file: file.name, field: "slug/id", message: "Duplicate slug or test ID in batch" });
      continue;
    }
    slugs.add(data.slug);
    ids.add(data.id);
    const warnings: ImportIssue[] = [];
    data.sections.forEach((part, si) => part.groups.forEach((group, gi) => group.questions.forEach((question, qi) => {
      if (!question.evidence?.length) warnings.push({
        file: file.name, field: `sections.${si}.groups.${gi}.questions.${qi}.evidence`, message: "No transcript evidence",
      });
    })));
    candidates.push({ file: file.name, data, warnings });
  }
  return { candidates, errors };
}
