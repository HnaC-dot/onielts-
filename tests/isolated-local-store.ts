import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

// Each suite starts with its own development store, even when Vitest runs in parallel.
const directory = mkdtempSync(path.join(tmpdir(), "onielts-vitest-"));
process.env.ONIELTS_LOCAL_STORE_DIR = directory;
afterAll(() => {
  rmSync(directory, { recursive: true, force: true });
  delete process.env.ONIELTS_LOCAL_STORE_DIR;
});
