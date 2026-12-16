import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");

function loadMigrations() {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  return files.map((file) => ({
    file,
    prefix: Number.parseInt(file.slice(0, 4), 10),
    sql: fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf-8"),
  }));
}

describe("Supabase SQL Migration Security & Grant Invariants", () => {
  const migrations = loadMigrations();
  const fullSql = migrations.map((m) => m.sql).join("\n\n");

  it("enforces strictly monotonic unique numeric prefixes on all SQL migrations", () => {
    expect(migrations.length).toBeGreaterThanOrEqual(28);
    const seen = new Set<number>();
    let prev = 0;

    for (const m of migrations) {
      expect(m.file).toMatch(/^\d{4}_[a-z0-9_]+\.sql$/);
      expect(seen.has(m.prefix)).toBe(false);
      expect(m.prefix).toBeGreaterThan(prev);
      seen.add(m.prefix);
      prev = m.prefix;
    }
  });

  it("enables Row Level Security on every public table created in migrations", () => {
    const tableMatches = [
      ...fullSql.matchAll(
        /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?public\.([a-z0-9_]+)/gi
      ),
    ];
    const tables = [...new Set(tableMatches.map((m) => m[1].toLowerCase()))];
    expect(tables.length).toBeGreaterThan(30);

    const missingRls: string[] = [];
    for (const table of tables) {
      const rlsRegex = new RegExp(
        `ALTER\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?public\\.${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`,
        "i"
      );
      if (!rlsRegex.test(fullSql)) {
        missingRls.push(table);
      }
    }

    expect(missingRls).toEqual([]);
  });

  it("requires explicit REVOKE/GRANT privileges on every learner-owned table introduced from migration 0010 onward", () => {
    const recentMigrations = migrations.filter((m) => m.prefix >= 10);
    const missingGrants: string[] = [];

    for (const m of recentMigrations) {
      const blocks = [
        ...m.sql.matchAll(
          /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?public\.([a-z0-9_]+)\s*\(([\s\S]*?)\);/gi
        ),
      ];
      for (const [, rawName, body] of blocks) {
        const table = rawName.toLowerCase();
        // Only enforce authenticated table grants on learner-owned tables (tables with user_id column
        // that learners access via authenticated role; server-only ops/analytics tables intentionally deny authenticated).
        if (!/\buser_id\b/i.test(body)) continue;
        // Exclude strictly service-role server tables that explicitly revoke authenticated
        const revokesAuthenticated = new RegExp(
          `REVOKE\\s+ALL\\s+ON\\s+(?:TABLE\\s+)?public\\.${table}\\s+FROM\\s+[^;]*authenticated`,
          "i"
        ).test(fullSql);
        if (revokesAuthenticated) continue;

        const hasAuthenticatedGrant = new RegExp(
          `GRANT\\s+[^;]+\\s+ON\\s+(?:TABLE\\s+)?public\\.${table}\\s+TO\\s+[^;]*authenticated`,
          "i"
        ).test(fullSql);
        const hasAnonRevoke = new RegExp(
          `REVOKE\\s+ALL\\s+ON\\s+(?:TABLE\\s+)?public\\.${table}\\s+FROM\\s+[^;]*anon`,
          "i"
        ).test(fullSql);

        if (!hasAuthenticatedGrant || !hasAnonRevoke) {
          missingGrants.push(`${m.file}:public.${table}`);
        }
      }
    }

    expect(missingGrants).toEqual([]);
  });
});
