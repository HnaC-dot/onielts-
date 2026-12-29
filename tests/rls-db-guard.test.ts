import { describe, expect, it } from "vitest";
import { assertSafeRlsTestDatabaseUrl } from "./helpers/rls-db-guard";

describe("POST-026 · RLS integration database safety guard", () => {
  it("accepts loopback Postgres URLs used by CI and local Docker", () => {
    expect(
      assertSafeRlsTestDatabaseUrl("postgres://postgres:pw@127.0.0.1:5432/onielts_rls_ci").hostname
    ).toBe("127.0.0.1");
    expect(
      assertSafeRlsTestDatabaseUrl("postgresql://postgres:pw@localhost:55432/postgres").hostname
    ).toBe("localhost");
    expect(
      assertSafeRlsTestDatabaseUrl("postgresql://postgres:pw@[::1]:5432/postgres").hostname
    ).toBe("[::1]");
  });

  it("refuses Supabase cloud, pooler, remote IP, and malformed URLs before connecting", () => {
    const forbidden = [
      "",
      "not-a-url",
      "https://127.0.0.1:5432/postgres",
      "postgresql://postgres:secret@db.abcdefghijkl.supabase.co:5432/postgres",
      "postgresql://postgres.ref:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres",
      "postgresql://postgres:secret@10.0.0.15:5432/postgres",
      "postgresql://postgres:secret@prod.onielts.vn:5432/postgres",
    ];
    for (const url of forbidden) {
      expect(() => assertSafeRlsTestDatabaseUrl(url), url).toThrow(/Refusing to run RLS/i);
    }
  });
});
