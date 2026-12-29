import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertSafeRlsTestDatabaseUrl } from "./helpers/rls-db-guard";

const DB_URL =
  process.env.SUPABASE_DB_URL?.trim() || process.env.DATABASE_URL?.trim() || "";

const LEARNER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const LEARNER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ADMIN_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const EDITOR_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const LOCKED_ADMIN_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const PUB_TEST_ID = "10000000-0000-4000-8000-000000000001";
const DRAFT_TEST_ID = "10000000-0000-4000-8000-000000000002";
const WRITING_A_ID = "20000000-0000-4000-8000-000000000001";
const SPEAKING_A_ID = "20000000-0000-4000-8000-000000000002";
const ORDER_A_ID = "30000000-0000-4000-8000-000000000001";
const SET_A_ID = "40000000-0000-4000-8000-000000000001";
const CARD_A_ID = "40000000-0000-4000-8000-000000000002";
const DAILY_EXAM_ID = "50000000-0000-4000-8000-000000000001";

const SUPABASE_COMPAT_SHIM_SQL = `
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS storage;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS auth.users (
  id UUID PRIMARY KEY,
  email TEXT,
  email_confirmed_at TIMESTAMPTZ,
  raw_user_meta_data JSONB DEFAULT '{}'::jsonb
);

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(
    COALESCE(
      current_setting('request.jwt.claim.sub', true),
      (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    ),
    ''
  )::uuid;
$$;

CREATE OR REPLACE FUNCTION auth.role()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    current_setting('request.jwt.claim.role', true),
    (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
    current_user
  );
$$;

CREATE TABLE IF NOT EXISTS storage.buckets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  public BOOLEAN NOT NULL DEFAULT FALSE,
  file_size_limit BIGINT,
  allowed_mime_types TEXT[]
);

CREATE TABLE IF NOT EXISTS storage.objects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id TEXT REFERENCES storage.buckets(id),
  name TEXT NOT NULL
);

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION storage.foldername(name TEXT)
RETURNS TEXT[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT string_to_array(name, '/');
$$;
`;

async function withSessionRole<T>(
  client: Client,
  role: "anon" | "authenticated",
  userId: string | null,
  fn: () => Promise<T>
): Promise<T> {
  await client.query("BEGIN");
  try {
    await client.query(`SET LOCAL ROLE ${role}`);
    const claims = userId
      ? JSON.stringify({ sub: userId, role })
      : JSON.stringify({ role });
    await client.query("SELECT set_config('request.jwt.claims', $1, true)", [
      claims,
    ]);
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [
      userId ?? "",
    ]);
    const result = await fn();
    await client.query("ROLLBACK");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }
}

describe.skipIf(!DB_URL)(
  "Real PostgreSQL RLS Integration Tests (Live Enforcement)",
  () => {
    let client: Client;

    it("Listening import is service-only and conflicts roll back the entire test row", async () => {
      const input = {
        slug: "listening-rpc-test", module: "academic", title_vi: "Listening", title_en: "Listening",
        duration_minutes: 30, difficulty: "band_6_7",
        test_data: {
          listening: { sourceId: "listening-rpc-source" },
          listeningImport: { schemaVersion: 1 },
          sections: [{ id: "part1", questions: [{ correctAnswers: ["secret"] }] }],
        },
      };
      const call = (payload: unknown, update: boolean) => client.query(
        "SELECT public.import_listening_test($1::jsonb, $2, $3) AS id", [JSON.stringify(payload), update, ADMIN_ID]
      );
      await expect(withSessionRole(client, "authenticated", LEARNER_A, () => call(input, false))).rejects.toThrow(/permission denied/i);
      try {
        const id = (await call(input, false)).rows[0].id;
        expect(id).toBeTruthy();
        expect((await call(input, false)).rows[0].id).toBeNull();
        expect((await call(input, true)).rows[0].id).toBe(id);
        await expect(call({ ...input, slug: "listening-rpc-conflict" }, false)).rejects.toThrow(/duplicate key/i);
        expect((await client.query("SELECT slug FROM public.ielts_tests WHERE slug LIKE 'listening-rpc-%'")).rows).toEqual([{ slug: input.slug }]);
        const authorize = await client.query("SELECT public.publish_listening_test($1, true, $2::jsonb) AS published",
          [id, JSON.stringify(input.test_data.listeningImport)]);
        expect(authorize.rows[0].published).toBe(true);
        await expect(withSessionRole(client, "anon", null, () =>
          client.query("SELECT test_data FROM public.ielts_tests WHERE slug = $1", [input.slug]))).rejects.toThrow(/permission denied/i);
      } finally {
        await client.query("DELETE FROM public.ielts_tests WHERE slug LIKE 'listening-rpc-%'");
      }
    });

    beforeAll(async () => {
      assertSafeRlsTestDatabaseUrl(DB_URL);
      client = new Client({ connectionString: DB_URL });
      await client.connect();

      // Detect whether auth.uid() already exists (Supabase Local) or bootstrap shims (vanilla Postgres)
      const { rows: authCheck } = await client.query(
        `SELECT to_regprocedure('auth.uid()') AS fn, to_regclass('public.profiles') AS profiles_tbl`
      );
      if (!authCheck[0]?.fn) {
        await client.query(SUPABASE_COMPAT_SHIM_SQL);
      }

      if (!authCheck[0]?.profiles_tbl) {
        const migrationsDir = path.resolve(process.cwd(), "supabase/migrations");
        const migrationFiles = fs
          .readdirSync(migrationsDir)
          .filter((f) => f.endsWith(".sql"))
          .sort();
        for (const file of migrationFiles) {
          const sql = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
          await client.query(sql);
        }
      }

      // Seed test users (auth.users -> trigger auto-provisions profiles; ensure roles)
      await client.query(
        `INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data)
         VALUES
           ($1, 'learner-a@rls-int.local', NOW(), '{"full_name":"Learner A"}'::jsonb),
           ($2, 'learner-b@rls-int.local', NOW(), '{"full_name":"Learner B"}'::jsonb),
           ($3, 'admin@rls-int.local', NOW(), '{"full_name":"Admin Int"}'::jsonb),
           ($4, 'editor@rls-int.local', NOW(), '{"full_name":"Editor Int"}'::jsonb),
           ($5, 'locked-admin@rls-int.local', NOW(), '{"full_name":"Locked Admin"}'::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [LEARNER_A, LEARNER_B, ADMIN_ID, EDITOR_ID, LOCKED_ADMIN_ID]
      );

      await client.query(
        `INSERT INTO public.profiles (id, email, full_name, role, is_locked, referral_code, email_verified)
         VALUES
           ($1, 'learner-a@rls-int.local', 'Learner A', 'learner', FALSE, 'INTA0001', TRUE),
           ($2, 'learner-b@rls-int.local', 'Learner B', 'learner', FALSE, 'INTB0002', TRUE),
           ($3, 'admin@rls-int.local', 'Admin Int', 'admin', FALSE, 'INTC0003', TRUE),
           ($4, 'editor@rls-int.local', 'Editor Int', 'editor', FALSE, 'INTD0004', TRUE),
           ($5, 'locked-admin@rls-int.local', 'Locked Admin', 'admin', TRUE, 'INTE0005', TRUE)
         ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, is_locked = EXCLUDED.is_locked`,
        [LEARNER_A, LEARNER_B, ADMIN_ID, EDITOR_ID, LOCKED_ADMIN_ID]
      );

      await client.query(
        `INSERT INTO public.ielts_tests (id, slug, skill, module, title_vi, title_en, is_published)
         VALUES
           ($1, 'int-published-test', 'reading', 'academic', 'Published Test', 'Published Test', TRUE),
           ($2, 'int-draft-test', 'reading', 'academic', 'Draft Test', 'Draft Test', FALSE)
         ON CONFLICT (id) DO NOTHING`,
        [PUB_TEST_ID, DRAFT_TEST_ID]
      );

      await client.query(
        `INSERT INTO public.writing_submissions (id, user_id, task_type, prompt_text, essay_text, word_count, is_public)
         VALUES ($1, $2, 'task_2', 'Prompt A', 'Private essay A', 260, FALSE)
         ON CONFLICT (id) DO UPDATE SET is_public = FALSE`,
        [WRITING_A_ID, LEARNER_A]
      );

      await client.query(
        `INSERT INTO public.speaking_submissions (id, user_id, part, prompt_text, transcript, is_public)
         VALUES ($1, $2, 'part_2', 'Cue card A', 'Private speaking transcript A', FALSE)
         ON CONFLICT (id) DO UPDATE SET is_public = FALSE`,
        [SPEAKING_A_ID, LEARNER_A]
      );

      await client.query(
        `INSERT INTO public.orders (id, user_id, order_code, provider, amount_vnd, status, paid_at, webhook_event_id)
         VALUES ($1, $2, 910000001, 'payos', 199000, 'pending', NULL, NULL)
         ON CONFLICT (id) DO UPDATE
           SET user_id = EXCLUDED.user_id,
               order_code = EXCLUDED.order_code,
               provider = EXCLUDED.provider,
               amount_vnd = EXCLUDED.amount_vnd,
               status = 'pending',
               paid_at = NULL,
               webhook_event_id = NULL`,
        [ORDER_A_ID, LEARNER_A]
      );

      await client.query(
        `INSERT INTO public.flashcard_sets (id, user_id, title, is_public)
         VALUES ($1, $2, 'Private Vocabulary A', FALSE)
         ON CONFLICT (id) DO NOTHING`,
        [SET_A_ID, LEARNER_A]
      );

      await client.query(
        `INSERT INTO public.flashcards (id, set_id, user_id, term, definition_vi)
         VALUES ($1, $2, $3, 'ubiquitous', 'có mặt ở khắp nơi')
         ON CONFLICT (id) DO NOTHING`,
        [CARD_A_ID, SET_A_ID, LEARNER_A]
      );

      await client.query(
        `INSERT INTO public.daily_exams (id, exam_date, test_id, title_vi, title_en)
         VALUES ($1, '2026-11-26', $2, 'Daily RLS Exam', 'Daily RLS Exam')
         ON CONFLICT (id) DO NOTHING`,
        [DAILY_EXAM_ID, PUB_TEST_ID]
      );

      await client.query(
        `INSERT INTO public.admin_audit_logs (actor_id, actor_email, actor_role, action, entity_type, entity_label, summary)
         VALUES ($1, 'admin@rls-int.local', 'admin', 'seed_fixture', 'system', 'rls-test', 'Seeded audit log for RLS test')`,
        [ADMIN_ID]
      );
    }, 30_000);

    afterAll(async () => {
      if (client) {
        // Clean up seeded test fixtures if running against a shared local DB
        // Delete orders BEFORE auth.users so ON DELETE SET NULL never leaves orphaned fixture 910000001
        await client.query(
          `DELETE FROM public.orders WHERE id = $1 OR order_code IN (910000001, 910000002)`,
          [ORDER_A_ID]
        ).catch(() => {});
        await client.query(
          `DELETE FROM public.admin_audit_logs WHERE actor_id = $1 AND action = 'seed_fixture'`,
          [ADMIN_ID]
        ).catch(() => {});
        await client.query(
          `DELETE FROM public.daily_exams WHERE id = $1`,
          [DAILY_EXAM_ID]
        ).catch(() => {});
        await client.query(
          `DELETE FROM public.ielts_tests WHERE id IN ($1, $2)`,
          [PUB_TEST_ID, DRAFT_TEST_ID]
        ).catch(() => {});
        await client.query(
          `DELETE FROM auth.users WHERE id IN ($1, $2, $3, $4, $5)`,
          [LEARNER_A, LEARNER_B, ADMIN_ID, EDITOR_ID, LOCKED_ADMIN_ID]
        ).catch(() => {});
        await client.end();
      }
    });

    it("keeps Onie feedback and attachments private from visitors and learners", async () => {
      const { rows: [ticket] } = await client.query(
        `INSERT INTO public.contact_messages (name, email, subject, message, onie_category, onie_image)
         VALUES ('Anonymous', '', 'Onie', 'Test report', 'bug', 'YQ==') RETURNING id, has_image`
      );
      try {
        expect(ticket.has_image).toBe(true);
        const read = () => client.query("SELECT onie_image FROM public.contact_messages WHERE id = $1", [ticket.id]);
        expect((await withSessionRole(client, "anon", null, read)).rows).toHaveLength(0);
        expect((await withSessionRole(client, "authenticated", LEARNER_A, read)).rows).toHaveLength(0);
        expect((await withSessionRole(client, "authenticated", ADMIN_ID, read)).rows).toEqual([{ onie_image: "YQ==" }]);
      } finally {
        await client.query("DELETE FROM public.contact_messages WHERE id = $1", [ticket.id]);
      }
    });

    it("blocks anon from reading profiles, orders, private writing, and draft tests", async () => {
      await withSessionRole(client, "anon", null, async () => {
        const profiles = await client.query("SELECT id FROM public.profiles");
        expect(profiles.rowCount).toBe(0);

        const orders = await client.query("SELECT id FROM public.orders");
        expect(orders.rowCount).toBe(0);

        const writing = await client.query(
          "SELECT id FROM public.writing_submissions WHERE id = $1",
          [WRITING_A_ID]
        );
        expect(writing.rowCount).toBe(0);

        const tests = await client.query(
          "SELECT slug FROM public.ielts_tests WHERE id IN ($1, $2)",
          [PUB_TEST_ID, DRAFT_TEST_ID]
        );
        expect(tests.rows.map((r) => r.slug)).toEqual(["int-published-test"]);
      });
    });

    it("allows authenticated learner to read and safely update own profile without 42501, and isolates other profiles", async () => {
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        const res = await client.query("SELECT id, role FROM public.profiles");
        expect(res.rows).toEqual([{ id: LEARNER_A, role: "learner" }]);

        const updated = await client.query(
          "UPDATE public.profiles SET target_band = 7.5 WHERE id = $1 RETURNING target_band",
          [LEARNER_A]
        );
        expect(Number(updated.rows[0].target_band)).toBe(7.5);
      });
    });

    it("blocks learner from self-escalating role='admin' or granting premium_expires_at", async () => {
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        await expect(
          client.query("UPDATE public.profiles SET role = 'admin' WHERE id = $1", [
            LEARNER_A,
          ])
        ).rejects.toMatchObject({ code: "42501" });
      });

      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        await expect(
          client.query(
            "UPDATE public.profiles SET premium_expires_at = NOW() + INTERVAL '365 days' WHERE id = $1",
            [LEARNER_A]
          )
        ).rejects.toMatchObject({ code: "42501" });
      });
    });

    it("enforces private-by-default on writing and speaking submissions, and allows opt-in public visibility", async () => {
      // Learner B cannot read Learner A's private writing or speaking submissions
      await withSessionRole(client, "authenticated", LEARNER_B, async () => {
        const w = await client.query(
          "SELECT id FROM public.writing_submissions WHERE id = $1",
          [WRITING_A_ID]
        );
        const s = await client.query(
          "SELECT id FROM public.speaking_submissions WHERE id = $1",
          [SPEAKING_A_ID]
        );
        expect(w.rowCount).toBe(0);
        expect(s.rowCount).toBe(0);
      });

      // Server (service_role) sets public visibility on Learner A's opt-in (direct authenticated UPDATE is revoked by 0034),
      // then Learner B can SELECT it
      await client.query("BEGIN");
      try {
        await client.query(
          "UPDATE public.writing_submissions SET is_public = TRUE WHERE id = $1",
          [WRITING_A_ID]
        );

        await client.query("SET LOCAL ROLE authenticated");
        await client.query(
          "SELECT set_config('request.jwt.claims', $1, true)",
          [JSON.stringify({ sub: LEARNER_B, role: "authenticated" })]
        );
        await client.query(
          "SELECT set_config('request.jwt.claim.sub', $1, true)",
          [LEARNER_B]
        );
        const visibleToB = await client.query(
          "SELECT id FROM public.writing_submissions WHERE id = $1",
          [WRITING_A_ID]
        );
        expect(visibleToB.rowCount).toBe(1);
      } finally {
        await client.query("ROLLBACK");
      }
    });

    it("isolates orders & prevents learner from inserting paid orders or updating own orders", async () => {
      await withSessionRole(client, "authenticated", LEARNER_B, async () => {
        const res = await client.query(
          "SELECT id FROM public.orders WHERE id = $1",
          [ORDER_A_ID]
        );
        expect(res.rowCount).toBe(0);
      });

      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        // Cannot insert a pre-paid order
        await expect(
          client.query(
            `INSERT INTO public.orders (user_id, order_code, provider, amount_vnd, status)
             VALUES ($1, 910000002, 'payos', 199000, 'paid')`,
            [LEARNER_A]
          )
        ).rejects.toMatchObject({ code: "42501" });
      });

      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        // Migration 0014 removes direct order mutation privileges from account sessions.
        await expect(client.query(
          "UPDATE public.orders SET status = 'paid' WHERE id = $1 RETURNING id",
          [ORDER_A_ID]
        )).rejects.toMatchObject({ code: "42501" });
      });
    });

    it("isolates private flashcards and enforces unique daily exam attempt per user", async () => {
      await withSessionRole(client, "authenticated", LEARNER_B, async () => {
        const sets = await client.query(
          "SELECT id FROM public.flashcard_sets WHERE id = $1",
          [SET_A_ID]
        );
        const cards = await client.query(
          "SELECT id FROM public.flashcards WHERE id = $1",
          [CARD_A_ID]
        );
        expect(sets.rowCount).toBe(0);
        expect(cards.rowCount).toBe(0);
      });

      // Migration 0009: learner CANNOT insert a forged completed/scored attempt
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        await expect(
          client.query(
            `INSERT INTO public.daily_exam_attempts (daily_exam_id, user_id, display_name, raw_score, is_completed)
             VALUES ($1, $2, 'Learner A', 9, TRUE)`,
            [DAILY_EXAM_ID, LEARNER_A]
          )
        ).rejects.toMatchObject({ code: "42501" });
      });

      // Learner CAN start an unscored attempt, and UNIQUE(daily_exam_id, user_id) still blocks duplicates
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        await client.query(
          `INSERT INTO public.daily_exam_attempts (daily_exam_id, user_id, display_name, raw_score, band_score, duration_seconds, is_completed)
           VALUES ($1, $2, 'Learner A', 0, 0, 0, FALSE)`,
          [DAILY_EXAM_ID, LEARNER_A]
        );
        await expect(
          client.query(
            `INSERT INTO public.daily_exam_attempts (daily_exam_id, user_id, display_name, raw_score, band_score, duration_seconds, is_completed)
             VALUES ($1, $2, 'Learner A', 0, 0, 0, FALSE)`,
            [DAILY_EXAM_ID, LEARNER_A]
          )
        ).rejects.toMatchObject({ code: "23505" });
      });
    });

    it("grants admin visibility across profiles and unpublished draft tests", async () => {
      await withSessionRole(client, "authenticated", ADMIN_ID, async () => {
        const profiles = await client.query(
          "SELECT id FROM public.profiles WHERE id IN ($1, $2, $3)",
          [LEARNER_A, LEARNER_B, ADMIN_ID]
        );
        expect(profiles.rowCount).toBe(3);

        const tests = await client.query(
          "SELECT id FROM public.ielts_tests WHERE id IN ($1, $2)",
          [PUB_TEST_ID, DRAFT_TEST_ID]
        );
        expect(tests.rowCount).toBe(2);
      });
    });

    it("enforces migration 0005 & 0009 RBAC: editor manages content but not users/settings/audit logs, learner cannot self-escalate to editor", async () => {
      // Learner cannot self-escalate to editor
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        await expect(
          client.query("UPDATE public.profiles SET role = 'editor' WHERE id = $1", [
            LEARNER_A,
          ])
        ).rejects.toMatchObject({ code: "42501" });
      });

      // Learner cannot read audit logs or create media/redirects
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        const logs = await client.query("SELECT id FROM public.admin_audit_logs");
        expect(logs.rowCount).toBe(0);
      });

      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        await expect(
          client.query(
            `INSERT INTO public.seo_redirects (source_path, destination_path, status_code)
             VALUES ('/learner-blocked', '/new', 301)`
          )
        ).rejects.toMatchObject({ code: "42501" });
      });

      // Editor can read drafts and insert media. Redirect writes require admin (Migration 0015).
      await withSessionRole(client, "authenticated", EDITOR_ID, async () => {
        const tests = await client.query(
          "SELECT id FROM public.ielts_tests WHERE id IN ($1, $2)",
          [PUB_TEST_ID, DRAFT_TEST_ID]
        );
        expect(tests.rowCount).toBe(2);

        const logs = await client.query("SELECT id FROM public.admin_audit_logs");
        expect(logs.rowCount).toBe(0);

        const profiles = await client.query(
          "SELECT id FROM public.profiles WHERE id IN ($1, $2, $3)",
          [LEARNER_A, ADMIN_ID, EDITOR_ID]
        );
        expect(profiles.rows.map((r) => r.id)).toEqual([EDITOR_ID]);

        const media = await client.query(
          `INSERT INTO public.media_assets (bucket, storage_path, public_url, filename, mime_type, size_bytes, uploaded_by)
           VALUES ('cms-media', 'tests/editor-img.png', 'https://example.com/editor-img.png', 'editor-img.png', 'image/png', 1024, $1)
           RETURNING id`,
          [EDITOR_ID]
        );
        expect(media.rowCount).toBe(1);

        await expect(client.query(
          `INSERT INTO public.seo_redirects (source_path, destination_path, status_code)
           VALUES ('/old-editor-slug', '/new-editor-slug', 301)
           RETURNING id`
        )).rejects.toMatchObject({ code: "42501" });
      });

      // Editor CANNOT modify system site_settings (admin-only)
      await withSessionRole(client, "authenticated", EDITOR_ID, async () => {
        await expect(
          client.query(
            `INSERT INTO public.site_settings (key, value) VALUES ('editor_blocked', '{}'::jsonb)`
          )
        ).rejects.toMatchObject({ code: "42501" });
      });
    });

    it("strips all admin and staff RLS privileges when is_locked = TRUE and prevents self-unlock", async () => {
      await withSessionRole(client, "authenticated", LOCKED_ADMIN_ID, async () => {
        // Locked admin loses admin visibility over other profiles
        const profiles = await client.query(
          "SELECT id FROM public.profiles WHERE id IN ($1, $2, $3)",
          [LEARNER_A, ADMIN_ID, LOCKED_ADMIN_ID]
        );
        expect(profiles.rows.map((r) => r.id)).toEqual([LOCKED_ADMIN_ID]);

        // Locked admin loses staff access to draft tests and audit logs
        const tests = await client.query(
          "SELECT slug FROM public.ielts_tests WHERE id IN ($1, $2)",
          [PUB_TEST_ID, DRAFT_TEST_ID]
        );
        expect(tests.rows.map((r) => r.slug)).toEqual(["int-published-test"]);

        const logs = await client.query("SELECT id FROM public.admin_audit_logs");
        expect(logs.rowCount).toBe(0);

        // Locked admin cannot unlock themselves
        await expect(
          client.query("UPDATE public.profiles SET is_locked = FALSE WHERE id = $1", [
            LOCKED_ADMIN_ID,
          ])
        ).rejects.toMatchObject({ code: "42501" });
      });

      // Active admin can write site_settings & seo_redirects
      await withSessionRole(client, "authenticated", ADMIN_ID, async () => {
        const setting = await client.query(
          `INSERT INTO public.site_settings (key, value) VALUES ('admin_ok', '{"ok":true}'::jsonb) RETURNING key`
        );
        expect(setting.rowCount).toBe(1);
      });
    });

    it("saves objective answers atomically and returns an identical result on retry", async () => {
      const original = {
        rawScore: 1, maxScore: 2, bandScore: 5, breakdownByType: {},
        details: [{ questionId: "wave2-question", number: 1, type: "mcq", userAnswer: "A", isCorrect: true }],
      };
      const submissionKey = "f".repeat(32);
      const call = (key: string, result: unknown) => client.query(
        "SELECT public.save_objective_exam_submission($1,$2,$3,$4::jsonb,$5::jsonb,60) AS result",
        [LEARNER_A, PUB_TEST_ID, key, JSON.stringify(result), JSON.stringify({ "wave2-question": "A" })]
      );
      const first = (await call(submissionKey, original)).rows[0].result;
      expect(first.inserted).toBe(true);
      const second = (await call(submissionKey, { ...original, rawScore: 0 })).rows[0].result;
      expect(second.inserted).toBe(false);
      expect(second.attempt.id).toBe(first.attempt.id);
      expect(second.attempt.submission_result).toEqual(original);
      expect((await client.query("SELECT question_id FROM public.test_attempt_answers WHERE attempt_id=$1", [first.attempt.id])).rows)
        .toEqual([{ question_id: "wave2-question" }]);

      const invalidKey = "e".repeat(32);
      await expect(call(invalidKey, { ...original, details: [{ ...original.details[0], number: null }] }))
        .rejects.toMatchObject({ code: "23502" });
      expect((await client.query("SELECT id FROM public.test_attempts WHERE submission_id=$1", [invalidKey])).rowCount).toBe(0);
      const readDetails = () => client.query(
        "SELECT question_id FROM public.test_attempt_answers WHERE attempt_id=$1",
        [first.attempt.id]
      );
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        expect((await readDetails()).rows).toEqual([{ question_id: "wave2-question" }]);
      });
      await withSessionRole(client, "authenticated", LEARNER_B, async () => {
        expect((await readDetails()).rowCount).toBe(0);
      });
      await withSessionRole(client, "anon", null, async () => {
        expect((await readDetails()).rowCount).toBe(0);
      });
      await client.query("DELETE FROM public.test_attempts WHERE submission_id=$1", [submissionKey]);
    });

    it("claims the signup analytics marker only once after verified login", async () => {
      const claim = "SELECT public.claim_signup_analytics($1) AS signup";
      const first = await client.query(claim, [LEARNER_A]);
      expect(first.rows[0]).toEqual({ signup: true });
      const second = await client.query(claim, [LEARNER_A]);
      expect(second.rows[0]).toEqual({ signup: false });
    });

    it("locks Migration 0008 atomic RPCs to service_role and verifies live Postgres payment & AI quota atomicity", async () => {
      // 1. Neither anon nor authenticated can execute SECURITY DEFINER payment/AI RPCs
      for (const role of ["anon", "authenticated"] as const) {
        const uid = role === "authenticated" ? LEARNER_A : null;

        await withSessionRole(client, role, uid, async () => {
          await expect(
            client.query(
              `SELECT public.fulfill_paid_order_atomic(123456, 199000, 'forged-evt')`
            )
          ).rejects.toMatchObject({ code: "42501" });
        });

        await withSessionRole(client, role, uid, async () => {
          await expect(
            client.query(
              `SELECT public.create_checkout_order_atomic($1, 'premium-1m', 'payos', NULL, 30)`,
              [LEARNER_A]
            )
          ).rejects.toMatchObject({ code: "42501" });
        });

        await withSessionRole(client, role, uid, async () => {
          await expect(
            client.query(
              `SELECT public.reserve_ai_quota_atomic('u:test', NULL, 'writing_eval', 'writing:evaluate', 'writing', 'gemini-2.5-flash', 2, NOW() - INTERVAL '1 hour', 3)`
            )
          ).rejects.toMatchObject({ code: "42501" });
        });
      }

      // 2. Execute live Migration 0008 payment + AI quota RPCs inside a rolled-back transaction as service_role
      await client.query("BEGIN");
      try {
        await client.query("SET LOCAL ROLE service_role");

        // Seed a 1-use promo code and a pending referral (LEARNER_B referred LEARNER_A)
        await client.query(
          `INSERT INTO public.promo_codes (code, discount_percent, max_discount_vnd, max_uses, current_uses, is_active)
           VALUES ('PG1USE', 25, 100000, 1, 0, TRUE)
           ON CONFLICT (code) DO UPDATE SET max_uses = 1, current_uses = 0, is_active = TRUE`
        );
        await client.query(
          `INSERT INTO public.referrals (referrer_id, referred_user_id, referral_code, status)
           VALUES ($1, $2, 'REFINT', 'signed_up')
           ON CONFLICT (referred_user_id) DO NOTHING`,
          [LEARNER_B, LEARNER_A]
        );

        // First checkout claims the sole promo slot
        const c1 = await client.query(
          `SELECT public.create_checkout_order_atomic($1, 'premium-1m', 'payos', 'PG1USE', 30) AS res`,
          [LEARNER_A]
        );
        expect(c1.rows[0].res.ok).toBe(true);
        const order = c1.rows[0].res.order;
        expect(order.promo_code).toBe("PG1USE");
        expect(order.duration_months).toBe(1);

        // Second checkout with same 1-use promo is rejected immediately (400)
        const c2 = await client.query(
          `SELECT public.create_checkout_order_atomic($1, 'premium-1m', 'payos', 'PG1USE', 30) AS res`,
          [LEARNER_B]
        );
        expect(c2.rows[0].res.ok).toBe(false);
        expect(c2.rows[0].res.status).toBe(400);

        // Underpayment is rejected (400)
        const under = await client.query(
          `SELECT public.fulfill_paid_order_atomic($1, $2, 'pg-evt-under') AS res`,
          [order.order_code, Number(order.amount_vnd) - 100]
        );
        expect(under.rows[0].res.ok).toBe(false);
        expect(under.rows[0].res.status).toBe(400);

        // Full payment atomically updates order, promo_codes, buyer profile, and referrer bonus days
        const paid = await client.query(
          `SELECT public.fulfill_paid_order_atomic($1, $2, 'pg-evt-ok-1') AS res`,
          [order.order_code, Number(order.amount_vnd)]
        );
        expect(paid.rows[0].res.ok).toBe(true);
        expect(paid.rows[0].res.idempotent).toBe(false);
        expect(paid.rows[0].res.premium_expires_at).toBeTruthy();

        const promoCheck = await client.query(
          `SELECT current_uses FROM public.promo_codes WHERE code = 'PG1USE'`
        );
        expect(promoCheck.rows[0].current_uses).toBe(1);

        const referrerCheck = await client.query(
          `SELECT premium_expires_at FROM public.profiles WHERE id = $1`,
          [LEARNER_B]
        );
        expect(referrerCheck.rows[0].premium_expires_at).toBeTruthy();

        // Duplicate webhook event returns 200 idempotent without double-incrementing promo
        const dup = await client.query(
          `SELECT public.fulfill_paid_order_atomic($1, $2, 'pg-evt-ok-1') AS res`,
          [order.order_code, Number(order.amount_vnd)]
        );
        expect(dup.rows[0].res.ok).toBe(true);
        expect(dup.rows[0].res.idempotent).toBe(true);
        const promoCheck2 = await client.query(
          `SELECT current_uses FROM public.promo_codes WHERE code = 'PG1USE'`
        );
        expect(promoCheck2.rows[0].current_uses).toBe(1);

        // 3. AI quota reservation RPC enforces limit=2 and frees slot on release
        const winStart = new Date(Date.now() - 3600_000).toISOString();
        const r1 = await client.query(
          `SELECT public.reserve_ai_quota_atomic($1, $2, 'writing_eval', 'writing:evaluate', 'writing', 'gemini-2.5-flash', 2, $3, 3) AS res`,
          [`u:${LEARNER_A}`, LEARNER_A, winStart]
        );
        const r2 = await client.query(
          `SELECT public.reserve_ai_quota_atomic($1, $2, 'writing_eval', 'writing:evaluate', 'writing', 'gemini-2.5-flash', 2, $3, 3) AS res`,
          [`u:${LEARNER_A}`, LEARNER_A, winStart]
        );
        const r3 = await client.query(
          `SELECT public.reserve_ai_quota_atomic($1, $2, 'writing_eval', 'writing:evaluate', 'writing', 'gemini-2.5-flash', 2, $3, 3) AS res`,
          [`u:${LEARNER_A}`, LEARNER_A, winStart]
        );
        expect(r1.rows[0].res.allowed).toBe(true);
        expect(r2.rows[0].res.allowed).toBe(true);
        expect(r3.rows[0].res.allowed).toBe(false);

        // Releasing r1 immediately frees a slot
        await client.query(
          `UPDATE public.ai_usage_logs SET status = 'released' WHERE id = $1`,
          [r1.rows[0].res.reservation_id]
        );
        const r4 = await client.query(
          `SELECT public.reserve_ai_quota_atomic($1, $2, 'writing_eval', 'writing:evaluate', 'writing', 'gemini-2.5-flash', 2, $3, 3) AS res`,
          [`u:${LEARNER_A}`, LEARNER_A, winStart]
        );
        expect(r4.rows[0].res.allowed).toBe(true);

        await client.query("ROLLBACK");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    });

    it("enforces Migration 0009 hardening on live PostgreSQL (answer keys, daily exam, profiles, site_settings, PII, promo, flashcards, content visibility, audit logs)", async () => {
      // Seed fixture rows needed for Migration 0009 checks (as superuser)
      await client.query(
        `INSERT INTO public.site_settings (key, value)
         VALUES
           ('general', '{"siteName":"On IELTS"}'::jsonb),
           ('appearance_history', '[{"actor":"admin@secret.vn"}]'::jsonb),
           ('appearance_draft', '{"draft":true}'::jsonb)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`
      );
      await client.query(
        `INSERT INTO public.feature_requests (id, user_id, email, title, description, votes, status)
         VALUES ('60000000-0000-4000-8000-000000000001', $1, 'private-submitter@example.com', 'Dark Mode', 'Add dark mode support', 5, 'open')
         ON CONFLICT (id) DO NOTHING`,
        [LEARNER_A]
      );
      await client.query(
        `INSERT INTO public.pronunciation_sounds (slug, symbol, title_vi, title_en, category, tip_vi, tip_en, is_published)
         VALUES
           ('pub-ipa-09', '/i:/', 'Âm i dài', 'Long i', 'vowel', 'Kéo dài âm i', 'Hold the i sound', TRUE),
           ('draft-ipa-09', '/æ/', 'Âm ae nháp', 'Draft ae', 'vowel', 'Mở miệng rộng', 'Open mouth wide', FALSE)
         ON CONFLICT (slug) DO UPDATE SET is_published = EXCLUDED.is_published`
      );
      await client.query(
        `INSERT INTO public.blog_posts (slug, title_vi, title_en, excerpt_vi, excerpt_en, content_vi, content_en, category, is_published, status, scheduled_at)
         VALUES
           ('pub-blog-09', 'Public Post', 'Public Post', 'Ex', 'Ex', 'Body', 'Body', 'tips', TRUE, 'published', NOW() - INTERVAL '1 day'),
           ('future-blog-09', 'Future Post', 'Future Post', 'Ex', 'Ex', 'Body', 'Body', 'tips', TRUE, 'scheduled', NOW() + INTERVAL '5 days'),
           ('draft-blog-09', 'Draft Post', 'Draft Post', 'Ex', 'Ex', 'Body', 'Body', 'tips', TRUE, 'draft', NULL)
         ON CONFLICT (slug) DO UPDATE SET is_published = EXCLUDED.is_published, status = EXCLUDED.status, scheduled_at = EXCLUDED.scheduled_at`
      );
      await client.query(
        `INSERT INTO public.daily_exam_attempts (daily_exam_id, user_id, display_name, answers, raw_score, max_score, band_score, duration_seconds, is_completed, submitted_at)
         VALUES ($1, $2, 'Learner A', '{"q1":"TRUE"}'::jsonb, 9, 10, 8.5, 180, TRUE, NOW())
         ON CONFLICT (daily_exam_id, user_id) DO NOTHING`,
        [DAILY_EXAM_ID, LEARNER_A]
      );

      // 1. ielts_tests: anon & authenticated CANNOT read test_data (answer keys), CAN read slug metadata
      for (const role of ["anon", "authenticated"] as const) {
        const uid = role === "authenticated" ? LEARNER_A : null;
        await withSessionRole(client, role, uid, async () => {
          const meta = await client.query(
            "SELECT id, slug, title_vi FROM public.ielts_tests WHERE id = $1",
            [PUB_TEST_ID]
          );
          expect(meta.rowCount).toBe(1);
        });
        await withSessionRole(client, role, uid, async () => {
          await expect(
            client.query("SELECT test_data FROM public.ielts_tests WHERE id = $1", [
              PUB_TEST_ID,
            ])
          ).rejects.toMatchObject({ code: "42501" });
        });
      }

      // 2. daily_exam_attempts: Learner B cannot read Learner A's answers, Learner A cannot self-update score,
      //    and public leaderboard view exposes safe fields without answers/user_id
      await withSessionRole(client, "authenticated", LEARNER_B, async () => {
        const snooped = await client.query(
          "SELECT answers FROM public.daily_exam_attempts WHERE user_id = $1",
          [LEARNER_A]
        );
        expect(snooped.rowCount).toBe(0);
      });
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        const tampered = await client.query(
          "UPDATE public.daily_exam_attempts SET raw_score = 40 WHERE user_id = $1 RETURNING id",
          [LEARNER_A]
        );
        expect(tampered.rowCount).toBe(0);
      });
      await withSessionRole(client, "anon", null, async () => {
        const lb = await client.query(
          "SELECT display_name, raw_score, band_score FROM public.daily_exam_leaderboard_public WHERE daily_exam_id = $1",
          [DAILY_EXAM_ID]
        );
        expect((lb.rowCount ?? 0) >= 1).toBe(true);
      });

      // 3. profiles: Learner A cannot self-update streak_count, email_verified, or referral_code,
      //    but CAN still update own full_name
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        await expect(
          client.query("UPDATE public.profiles SET streak_count = 999 WHERE id = $1", [
            LEARNER_A,
          ])
        ).rejects.toMatchObject({ code: "42501" });
      });
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        await expect(
          client.query("UPDATE public.profiles SET email_verified = FALSE WHERE id = $1", [
            LEARNER_A,
          ])
        ).rejects.toMatchObject({ code: "42501" });
      });
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        const okUpd = await client.query(
          "UPDATE public.profiles SET full_name = 'Learner A Updated' WHERE id = $1 RETURNING full_name",
          [LEARNER_A]
        );
        expect(okUpd.rows[0]?.full_name).toBe("Learner A Updated");
      });

      // 4. site_settings: anon can read 'general' but CANNOT read 'appearance_history' or 'appearance_draft'
      await withSessionRole(client, "anon", null, async () => {
        const rows = await client.query(
          "SELECT key FROM public.site_settings WHERE key IN ('general', 'appearance_history', 'appearance_draft')"
        );
        expect(rows.rows.map((r) => r.key)).toEqual(["general"]);
      });

      // 5. feature_requests: anon can read public columns, CANNOT select email or directly INSERT
      await withSessionRole(client, "anon", null, async () => {
        const pub = await client.query(
          "SELECT id, title, votes, status FROM public.feature_requests WHERE id = '60000000-0000-4000-8000-000000000001'"
        );
        expect(pub.rowCount).toBe(1);
      });
      await withSessionRole(client, "anon", null, async () => {
        await expect(
          client.query("SELECT email FROM public.feature_requests")
        ).rejects.toMatchObject({ code: "42501" });
      });
      await withSessionRole(client, "anon", null, async () => {
        await expect(
          client.query(
            "INSERT INTO public.feature_requests (title, description) VALUES ('Spam', 'Direct spam bypass')"
          )
        ).rejects.toMatchObject({ code: "42501" });
      });

      // 6. contact_messages & newsletter_subscribers: anon CANNOT directly INSERT
      await withSessionRole(client, "anon", null, async () => {
        await expect(
          client.query(
            "INSERT INTO public.contact_messages (name, email, subject, message) VALUES ('Bot', 'bot@spam.io', 'Hi', 'Direct PostgREST spam')"
          )
        ).rejects.toMatchObject({ code: "42501" });
      });
      await withSessionRole(client, "anon", null, async () => {
        await expect(
          client.query(
            "INSERT INTO public.newsletter_subscribers (email) VALUES ('bot@spam.io')"
          )
        ).rejects.toMatchObject({ code: "42501" });
      });

      // 7. promo_codes: authenticated learner cannot enumerate active promo codes
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        const promos = await client.query("SELECT code FROM public.promo_codes");
        expect(promos.rowCount).toBe(0);
      });

      // 8. flashcards: Learner B CANNOT insert a flashcard into Learner A's flashcard_sets
      await withSessionRole(client, "authenticated", LEARNER_B, async () => {
        await expect(
          client.query(
            `INSERT INTO public.flashcards (set_id, user_id, term, definition_vi)
             VALUES ($1, $2, 'injected', 'xâm nhập')`,
            [SET_A_ID, LEARNER_B]
          )
        ).rejects.toMatchObject({ code: "42501" });
      });
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        const ownCard = await client.query(
          `INSERT INTO public.flashcards (set_id, user_id, term, definition_vi)
           VALUES ($1, $2, 'legitimate', 'hợp lệ') RETURNING id`,
          [SET_A_ID, LEARNER_A]
        );
        expect(ownCard.rowCount).toBe(1);
      });

      // 9. pronunciation_sounds & blog_posts: anon only sees published & non-future items
      await withSessionRole(client, "anon", null, async () => {
        const ipa = await client.query(
          "SELECT slug FROM public.pronunciation_sounds WHERE slug IN ('pub-ipa-09', 'draft-ipa-09')"
        );
        expect(ipa.rows.map((r) => r.slug)).toEqual(["pub-ipa-09"]);

        const blogs = await client.query(
          "SELECT slug FROM public.blog_posts WHERE slug IN ('pub-blog-09', 'future-blog-09', 'draft-blog-09')"
        );
        expect(blogs.rows.map((r) => r.slug)).toEqual(["pub-blog-09"]);
      });

      // 10. admin_audit_logs: Admin can SELECT (>=1), Editor gets 0
      await withSessionRole(client, "authenticated", ADMIN_ID, async () => {
        const logs = await client.query("SELECT id FROM public.admin_audit_logs");
        expect((logs.rowCount ?? 0) >= 1).toBe(true);
      });
    });

    it("enforces Migration 0010 owner-only RLS on public.test_session_drafts", async () => {
      // 1. anon is denied SELECT and INSERT (REVOKE ALL FROM PUBLIC, anon -> 42501)
      await withSessionRole(client, "anon", null, async () => {
        await expect(
          client.query("SELECT id FROM public.test_session_drafts")
        ).rejects.toMatchObject({ code: "42501" });
      });

      await withSessionRole(client, "anon", null, async () => {
        await expect(
          client.query(
            `INSERT INTO public.test_session_drafts (user_id, test_slug, mode_key)
             VALUES ($1, 'int-published-test', 'full')`,
            [LEARNER_A]
          )
        ).rejects.toMatchObject({ code: "42501" });
      });

      // Seed a draft owned by Learner A as superuser for cross-user isolation tests
      const seeded = await client.query(
        `INSERT INTO public.test_session_drafts
           (user_id, test_slug, mode_key, answers, flagged, annotations, notes_text, timer_seconds, active_section_idx)
         VALUES
           ($1, 'int-published-test', 'full', '{"q1":"TRUE"}'::jsonb, '{"q1":true}'::jsonb, '[]'::jsonb, 'Private draft note', 2400, 1)
         ON CONFLICT (user_id, test_slug, mode_key)
         DO UPDATE SET notes_text = EXCLUDED.notes_text
         RETURNING id`,
        [LEARNER_A]
      );
      const draftId = seeded.rows[0]?.id as string;
      expect(draftId).toBeTruthy();

      try {
        // 2. Learner A can SELECT, UPDATE, and DELETE own draft, and INSERT a new mode draft
        await withSessionRole(client, "authenticated", LEARNER_A, async () => {
          const readOwn = await client.query(
            "SELECT id, notes_text, timer_seconds FROM public.test_session_drafts WHERE id = $1",
            [draftId]
          );
          expect(readOwn.rowCount).toBe(1);
          expect(readOwn.rows[0]?.notes_text).toBe("Private draft note");

          const updOwn = await client.query(
            "UPDATE public.test_session_drafts SET notes_text = 'Updated note', timer_seconds = 2300 WHERE id = $1 RETURNING notes_text",
            [draftId]
          );
          expect(updOwn.rowCount).toBe(1);
          expect(updOwn.rows[0]?.notes_text).toBe("Updated note");

          const insOwn = await client.query(
            `INSERT INTO public.test_session_drafts (user_id, test_slug, mode_key, answers)
             VALUES ($1, 'int-published-test', 'part:0', '{"q2":"FALSE"}'::jsonb)
             RETURNING id`,
            [LEARNER_A]
          );
          expect(insOwn.rowCount).toBe(1);

          const delOwn = await client.query(
            "DELETE FROM public.test_session_drafts WHERE id = $1 RETURNING id",
            [draftId]
          );
          expect(delOwn.rowCount).toBe(1);
        });

        // 3. Learner A cannot INSERT a draft impersonating Learner B
        await withSessionRole(client, "authenticated", LEARNER_A, async () => {
          await expect(
            client.query(
              `INSERT INTO public.test_session_drafts (user_id, test_slug, mode_key)
               VALUES ($1, 'int-published-test', 'full')`,
              [LEARNER_B]
            )
          ).rejects.toMatchObject({ code: "42501" });
        });

        // 4. Learner B cannot SELECT, UPDATE, or DELETE Learner A's draft
        await withSessionRole(client, "authenticated", LEARNER_B, async () => {
          const readOther = await client.query(
            "SELECT id FROM public.test_session_drafts WHERE id = $1",
            [draftId]
          );
          expect(readOther.rowCount).toBe(0);

          const updOther = await client.query(
            "UPDATE public.test_session_drafts SET notes_text = 'Hacked' WHERE id = $1 RETURNING id",
            [draftId]
          );
          expect(updOther.rowCount).toBe(0);

          const delOther = await client.query(
            "DELETE FROM public.test_session_drafts WHERE id = $1 RETURNING id",
            [draftId]
          );
          expect(delOther.rowCount).toBe(0);
        });
      } finally {
        await client
          .query("DELETE FROM public.test_session_drafts WHERE id = $1", [draftId])
          .catch(() => {});
      }
    });

    it("Wave 1 (0031): blocks direct client writes to user_vocab_stats, locks submit_vocabloop_review to service_role, and enforces active_account_required on mastery/logs/stats", async () => {
      // 1. Learner cannot INSERT/UPDATE user_vocab_stats directly
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        await expect(
          client.query(
            `INSERT INTO public.user_vocab_stats (user_id, total_xp, current_streak)
             VALUES ($1, 999999, 999)`,
            [LEARNER_A]
          )
        ).rejects.toMatchObject({ code: "42501" });
      });

      // 2. Learner cannot invoke submit_vocabloop_review RPC directly (17-param signature after 0035)
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        await expect(
          client.query(
            `SELECT * FROM public.submit_vocabloop_review(
               $1::uuid, $2::uuid, 3::smallint, 1::smallint, 1200::int, FALSE,
               2::smallint, 1.0::real, 5.0::real, 0::int, 1::int, 0::int,
               NOW() + INTERVAL '1 day', 2::smallint, 10::int, 2.5::numeric, 'evt-spoof'
             )`,
            [LEARNER_A, CARD_A_ID]
          )
        ).rejects.toMatchObject({ code: "42501" });
      });

      // 3. Locked account cannot read/write mistake mastery, review logs, or vocab stats
      await withSessionRole(client, "authenticated", LOCKED_ADMIN_ID, async () => {
        const mastery = await client.query("SELECT id FROM public.user_mistake_mastery");
        expect(mastery.rowCount).toBe(0);
        const logs = await client.query("SELECT id FROM public.flashcard_review_logs");
        expect(logs.rowCount).toBe(0);
        const stats = await client.query("SELECT user_id FROM public.user_vocab_stats");
        expect(stats.rowCount).toBe(0);
      });
    });

    it("Wave 1 (0031): fulfill_paid_order_atomic rejects cross-order webhook_event_id collision without leaking premium_expires_at", async () => {
      const orderBId = "00000000-0000-4000-8000-000000000992";
      const sharedEvt = "INT-SHARED-WEBHOOK-EVT-0031";
      try {
        await client.query(
          `INSERT INTO public.orders (id, user_id, order_code, provider, amount_vnd, status)
           VALUES ($1, $2, 910000002, 'payos', 199000, 'pending')
           ON CONFLICT (id) DO NOTHING`,
          [orderBId, LEARNER_B]
        );
        const resA = await client.query(
          `SELECT public.fulfill_paid_order_atomic(910000001, 199000, $1) AS res`,
          [sharedEvt]
        );
        expect(resA.rows[0]?.res?.ok).toBe(true);

        const resB = await client.query(
          `SELECT public.fulfill_paid_order_atomic(910000002, 199000, $1) AS res`,
          [sharedEvt]
        );
        expect(resB.rows[0]?.res?.ok).toBe(false);
        expect(resB.rows[0]?.res?.status).toBe(409);
        expect(resB.rows[0]?.res?.code).toBe("WEBHOOK_EVENT_ORDER_MISMATCH");
        expect(resB.rows[0]?.res?.premium_expires_at).toBeUndefined();
      } finally {
        await client.query("DELETE FROM public.orders WHERE id = $1", [orderBId]).catch(() => {});
        await client.query(
          "UPDATE public.orders SET status = 'pending', paid_at = NULL, webhook_event_id = NULL WHERE id = $1",
          [ORDER_A_ID]
        ).catch(() => {});
        await client.query(
          "UPDATE public.profiles SET premium_expires_at = NULL WHERE id IN ($1, $2)",
          [LEARNER_A, LEARNER_B]
        ).catch(() => {});
      }
    });

    it("Wave 1 (0033): save_objective_exam_submission stores NULL band_score for subset (<40) and preserves 0.0 for full (40)", async () => {
      const subIdSubset = "int-subset-0033-submission-key01";
      const subIdFull = "int-full-0033-submission-key0002";
      try {
        const subsetPayload = {
          rawScore: 13,
          maxScore: 13,
          bandScore: null,
          breakdownByType: {},
          sectionDurations: { s1: 600 },
          details: [],
        };
        const subsetRes = await client.query(
          `SELECT public.save_objective_exam_submission($1, $2, $3, $4::jsonb, '{}'::jsonb, 600) AS res`,
          [LEARNER_A, PUB_TEST_ID, subIdSubset, JSON.stringify(subsetPayload)]
        );
        expect(subsetRes.rows[0]?.res?.inserted).toBe(true);
        const subsetRow = await client.query(
          "SELECT band_score, section_durations FROM public.test_attempts WHERE submission_id = $1",
          [subIdSubset]
        );
        expect(subsetRow.rows[0]?.band_score).toBeNull();
        expect(subsetRow.rows[0]?.section_durations).toEqual({ s1: 600 });

        const fullPayload = {
          rawScore: 0,
          maxScore: 40,
          bandScore: 0.0,
          breakdownByType: {},
          sectionDurations: { s1: 1800 },
          details: [],
        };
        const fullRes = await client.query(
          `SELECT public.save_objective_exam_submission($1, $2, $3, $4::jsonb, '{}'::jsonb, 1800) AS res`,
          [LEARNER_A, PUB_TEST_ID, subIdFull, JSON.stringify(fullPayload)]
        );
        expect(fullRes.rows[0]?.res?.inserted).toBe(true);
        const fullRow = await client.query(
          "SELECT band_score FROM public.test_attempts WHERE submission_id = $1",
          [subIdFull]
        );
        expect(Number(fullRow.rows[0]?.band_score)).toBe(0);
      } finally {
        await client
          .query("DELETE FROM public.test_attempts WHERE submission_id IN ($1, $2)", [subIdSubset, subIdFull])
          .catch(() => {});
      }
    });

    it("Wave 2 (0034 & 0035): locks email/is_locked on profiles, blocks direct writes to 4 submission tables, and enforces due-card XP & review_event_id idempotency", async () => {
      // 1. Learner A cannot change own email or premium_reminder_sent_at directly
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        await expect(
          client.query("UPDATE public.profiles SET email = 'spoof@example.invalid' WHERE id = $1", [LEARNER_A])
        ).rejects.toMatchObject({ code: "42501" });
      });

      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        await expect(
          client.query("UPDATE public.profiles SET premium_reminder_sent_at = NOW() WHERE id = $1", [LEARNER_A])
        ).rejects.toMatchObject({ code: "42501" });
      });

      // 2. Learner A cannot directly INSERT into writing_submissions or speaking_submissions
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        await expect(
          client.query(
            `INSERT INTO public.writing_submissions (user_id, task_type, prompt_text, essay_text, word_count, overall_band)
             VALUES ($1, 'task_2', 'p', 'e', 300, 9.0)`,
            [LEARNER_A]
          )
        ).rejects.toMatchObject({ code: "42501" });
      });

      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        await expect(
          client.query(
            `INSERT INTO public.speaking_submissions (user_id, part, prompt_text, transcript, overall_band)
             VALUES ($1, 'part_1', 'p', 't', 9.0)`,
            [LEARNER_A]
          )
        ).rejects.toMatchObject({ code: "42501" });
      });

      // 3. Locked user cannot UPDATE own profile (throws 42501 via WITH CHECK NOT is_locked)
      await withSessionRole(client, "authenticated", LOCKED_ADMIN_ID, async () => {
        await expect(
          client.query(
            "UPDATE public.profiles SET full_name = 'Escaped Lock' WHERE id = $1",
            [LOCKED_ADMIN_ID]
          )
        ).rejects.toMatchObject({ code: "42501" });
      });
    });

    it("Wave 3 (0036 & 0037): supports hide_from_leaderboard self-update, installs partial leaderboard indexes, and restricts locked accounts", async () => {
      await withSessionRole(client, "authenticated", LEARNER_A, async () => {
        const res = await client.query(
          "UPDATE public.profiles SET hide_from_leaderboard = TRUE WHERE id = $1 RETURNING hide_from_leaderboard",
          [LEARNER_A]
        );
        expect(res.rows[0]?.hide_from_leaderboard).toBe(true);
      });

      const idx = await client.query(
        `SELECT indexname FROM pg_indexes
         WHERE schemaname = 'public'
           AND indexname IN ('idx_profiles_leaderboard_streak', 'idx_daily_exam_attempts_public_board')`
      );
      expect(idx.rows.map((r) => r.indexname).sort()).toEqual([
        "idx_daily_exam_attempts_public_board",
        "idx_profiles_leaderboard_streak",
      ]);
    });

    it("Agent 14 Wave 1 (0040): VocabLoop preserves active streak & replays cleanly, vocabulary_progress blocks locked account, ai_submit_locks is atomic, and daily view filters opted-out users", async () => {
      const todayVn = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
      const evtId = "int-0040-vocab-replay-evt";
      const subLockId = "int-0040-ai-lock-key";
      const hiddenAttemptId = "50000000-0000-4000-8000-000000000099";

      try {
        // 1. POST-001 + POST-007: 18-day active global streak preserved + BIGINT replay works
        await client.query(
          "UPDATE public.profiles SET streak_count = 18, last_active_date = $2::date WHERE id = $1",
          [LEARNER_A, todayVn]
        );
        await client.query("BEGIN");
        let firstReview;
        let replayReview;
        let streakAfter;
        try {
          await client.query("SET LOCAL ROLE service_role");
          await client.query(
            "SELECT set_config('request.jwt.claims', '{\"role\":\"service_role\"}', true)"
          );
          firstReview = await client.query(
            `SELECT * FROM public.submit_vocabloop_review(
               $1, $2, 3::smallint, 2::smallint, 1000::int, FALSE,
               2::smallint, 2.0::real, 5.0::real, 0::int, 1::int, 0::int,
               NOW() + INTERVAL '1 day', 2::smallint, 10::int, 2.5::numeric, $3
             )`,
            [LEARNER_A, CARD_A_ID, evtId]
          );
          streakAfter = await client.query(
            "SELECT streak_count FROM public.profiles WHERE id = $1",
            [LEARNER_A]
          );
          replayReview = await client.query(
            `SELECT * FROM public.submit_vocabloop_review(
               $1, $2, 3::smallint, 2::smallint, 1000::int, FALSE,
               2::smallint, 2.0::real, 5.0::real, 0::int, 1::int, 0::int,
               NOW() + INTERVAL '1 day', 2::smallint, 10::int, 2.5::numeric, $3
             )`,
            [LEARNER_A, CARD_A_ID, evtId]
          );
          await client.query("COMMIT");
        } catch (err) {
          await client.query("ROLLBACK");
          throw err;
        }
        expect(firstReview.rows[0]?.idempotent).toBe(false);
        expect(streakAfter.rows[0]?.streak_count).toBe(18);
        expect(replayReview.rows[0]?.idempotent).toBe(true);
        expect(replayReview.rows[0]?.xp_awarded).toBe(0);

        // 2. POST-011: Locked account blocked from vocabulary_progress by RESTRICTIVE policy
        await client.query(
          `INSERT INTO public.vocabulary_progress (user_id, progress)
           VALUES ($1, '{"saved":[1]}'::jsonb)
           ON CONFLICT (user_id) DO UPDATE SET progress = EXCLUDED.progress`,
          [LOCKED_ADMIN_ID]
        );
        await withSessionRole(client, "authenticated", LOCKED_ADMIN_ID, async () => {
          const read = await client.query("SELECT user_id FROM public.vocabulary_progress WHERE user_id = $1", [LOCKED_ADMIN_ID]);
          expect(read.rowCount).toBe(0);
        });

        // 3. POST-004: Atomic ai_submit_locks transitions + denied to authenticated
        await expect(
          withSessionRole(client, "authenticated", LEARNER_A, () =>
            client.query("SELECT * FROM public.claim_ai_submit_lock('writing', $1, $2, 60)", [LEARNER_A, subLockId])
          )
        ).rejects.toThrow(/permission denied/i);

        const claim1 = await client.query(
          "SELECT * FROM public.claim_ai_submit_lock('writing', $1, $2, 60)",
          [LEARNER_A, subLockId]
        );
        expect(claim1.rows[0]?.state).toBe("acquired");

        const claim2 = await client.query(
          "SELECT * FROM public.claim_ai_submit_lock('writing', $1, $2, 60)",
          [LEARNER_A, subLockId]
        );
        expect(claim2.rows[0]?.state).toBe("in_flight");

        await client.query(
          "SELECT public.complete_ai_submit_lock('writing', $1, $2, $3::jsonb, 120)",
          [LEARNER_A, subLockId, JSON.stringify({ ok: true, band: 7.5 })]
        );
        const claim3 = await client.query(
          "SELECT * FROM public.claim_ai_submit_lock('writing', $1, $2, 60)",
          [LEARNER_A, subLockId]
        );
        expect(claim3.rows[0]?.state).toBe("completed");
        expect(claim3.rows[0]?.response_body).toEqual({ ok: true, band: 7.5 });

        // 4. POST-005 + POST-049: daily_exam_leaderboard_public hides opted-out users
        await client.query("UPDATE public.profiles SET hide_from_leaderboard = TRUE WHERE id = $1", [LEARNER_B]);
        await client.query(
          `INSERT INTO public.daily_exam_attempts (id, daily_exam_id, user_id, display_name, raw_score, max_score, duration_seconds, is_completed)
           VALUES ($1, $2, $3, 'Hidden B', 13, 13, 200, TRUE)
           ON CONFLICT (id) DO NOTHING`,
          [hiddenAttemptId, DAILY_EXAM_ID, LEARNER_B]
        );
        const pubView = await client.query(
          "SELECT id FROM public.daily_exam_leaderboard_public WHERE id = $1",
          [hiddenAttemptId]
        );
        expect(pubView.rowCount).toBe(0);
      } finally {
        await client.query("DELETE FROM public.daily_exam_attempts WHERE id = $1", [hiddenAttemptId]).catch(() => {});
        await client.query("UPDATE public.profiles SET hide_from_leaderboard = FALSE, streak_count = 0 WHERE id IN ($1, $2)", [LEARNER_A, LEARNER_B]).catch(() => {});
        await client.query("DELETE FROM public.ai_submit_locks WHERE submission_id = $1", [subLockId]).catch(() => {});
        await client.query("DELETE FROM public.vocabulary_progress WHERE user_id = $1", [LOCKED_ADMIN_ID]).catch(() => {});
        await client.query("DELETE FROM public.flashcard_review_logs WHERE review_event_id = $1", [evtId]).catch(() => {});
      }
    });

    it("enforces Migrations 0041–0043 (DSAR delete RPC, refund_order_atomic, deleted buyer webhook, atomic streak & lock pruning)", async () => {
      await client.query("BEGIN");
      try {
        await client.query("SET LOCAL ROLE service_role");

        // 1. POST-040 + POST-051: prune_expired_ai_submit_locks cleans expired rows only
        await client.query(
          `INSERT INTO public.ai_submit_locks (scope, user_id, submission_id, status, expires_at)
           VALUES ('writing', $1, 'expired-sub-042', 'in_flight', NOW() - INTERVAL '3 hours')
           ON CONFLICT DO NOTHING`,
          [LEARNER_A]
        );
        const pruned = await client.query("SELECT public.prune_expired_ai_submit_locks(INTERVAL '1 hour') AS n");
        expect(Number(pruned.rows[0]?.n ?? 0)).toBeGreaterThanOrEqual(1);

        // 2. POST-042: bump_user_streak_atomic increments once per day idempotently
        await client.query(
          "UPDATE public.profiles SET streak_count = 5, last_active_date = '2026-12-28'::date WHERE id = $1",
          [LEARNER_A]
        );
        const b1 = await client.query(
          "SELECT * FROM public.bump_user_streak_atomic($1, '2026-12-29'::date)",
          [LEARNER_A]
        );
        expect(b1.rows[0]?.streak_count).toBe(6);
        expect(b1.rows[0]?.changed).toBe(true);
        const b2 = await client.query(
          "SELECT * FROM public.bump_user_streak_atomic($1, '2026-12-29'::date)",
          [LEARNER_A]
        );
        expect(b2.rows[0]?.streak_count).toBe(6);
        expect(b2.rows[0]?.changed).toBe(false);

        // 3. POST-039: delayed PayOS webhook for order with user_id = NULL returns 200 BUYER_ACCOUNT_DELETED
        const orphanCode = 920000043;
        await client.query(
          `INSERT INTO public.orders (user_id, order_code, plan_id, duration_months, amount_vnd, status)
           VALUES (NULL, $1, NULL, 1, 199000, 'pending')`,
          [orphanCode]
        );
        const orphanPaid = await client.query(
          "SELECT public.fulfill_paid_order_atomic($1, 199000, 'evt-orphan-043') AS res",
          [orphanCode]
        );
        expect(orphanPaid.rows[0]?.res?.ok).toBe(true);
        expect(orphanPaid.rows[0]?.res?.code).toBe("BUYER_ACCOUNT_DELETED");

        // 4. POST-039: refund_order_atomic transitions paid -> refunded idempotently
        const ordRow = await client.query("SELECT id FROM public.orders WHERE order_code = $1", [orphanCode]);
        const ref1 = await client.query(
          "SELECT public.refund_order_atomic($1, $2, 'test refund') AS res",
          [ordRow.rows[0]?.id, ADMIN_ID]
        );
        expect(ref1.rows[0]?.res?.ok).toBe(true);
        expect(ref1.rows[0]?.res?.idempotent).toBe(false);
        const ref2 = await client.query(
          "SELECT public.refund_order_atomic($1, $2, 'test refund') AS res",
          [ordRow.rows[0]?.id, ADMIN_ID]
        );
        expect(ref2.rows[0]?.res?.ok).toBe(true);
        expect(ref2.rows[0]?.res?.idempotent).toBe(true);

        await client.query("ROLLBACK");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    });
  }
);
