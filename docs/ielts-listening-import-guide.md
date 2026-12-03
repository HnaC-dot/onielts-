# Import IELTS Listening

## Setup

1. Install dependencies with `npm ci`.
2. Set the existing Supabase environment variables documented in `.env.example`, including the server-only service-role key. Apply [migration 0013](../supabase/migrations/0013_listening_import.sql) to the target Supabase database before deploying the app. For local development without Supabase, the existing development store can be used.
3. Sign in with an Admin or Editor account. Use **Admin → Kho đề thi IELTS → Quản lý và nhập IELTS Listening** at `/admin/tests/listening`.
4. Use only audio and images you have permission to publish. Supply each Part as a separate audio asset. Public URLs must be accessible in the learner’s browser and support playback seeking for Practice. Keep fallback recordings on the same timeline. Use HTTPS on the production site.

## Import

1. Generate JSON using the [schema reference](ielts-listening-schema.md) and [schema](../schemas/ielts-listening.schema.json). The [full sample](../examples/ielts-listening-example.json) and [question-type sample](../examples/ielts-listening-question-types.json) can both be imported. Relative audio paths are playable when the assets under `public/audio/listening-example` are deployed.
2. Choose one or more JSON/ZIP files, drag them into the upload area, or paste one document. Each JSON document contains one test. A batch supports up to 50 JSON documents, 4 MB uploaded and 20 MB expanded. Split larger batches.
3. Select **Skip** to keep an existing slug or **Update** to update it. Updates preserve the database test ID. Keep the source ID, question IDs and Part IDs stable. An identical update preserves publication status. A changed update returns the test to Draft for review.
4. Click **Kiểm tra trước**. Each issue includes the filename and a zero-based JSON field path such as `sections.1.groups.0.questions.2.correctAnswers`. Missing evidence is a warning. Invalid JSON, cross-Part evidence, invalid answer IDs, duplicate IDs and missing positions are errors.
5. Click **Xác nhận nhập**. The server validates the files again. Each valid test is written atomically, with its own status. An invalid or failed test has no partial row. Other valid documents in the same batch can succeed.
6. Open **Sửa JSON** to manage audio URLs, transcript, questions, keys and bilingual explanations. Use **Kiểm tra audio trong JSON** for browser playback checks and **Xem trước** to try the draft. After reviewing, click **Xuất bản**. New imports are Draft by default.

## Fix playback timing for an existing test

1. Click **Sửa JSON** next to the test. In the affected Part's `transcript`, find the cue by `id` or `text` and edit `startTime` and `endTime` in seconds. **Kiểm tra audio trong JSON** opens the Part player so you can check the time against the recording.
2. Keep the cue inside the Part's audio duration and keep it from overlapping adjacent cues. Question evidence can reference the cue with only `transcriptId`. If it also contains `startTime` or `endTime`, update those values to match the cue.
3. Keep **Update** selected. Click **Kiểm tra trước**, then **Xác nhận nhập**. Review the changed draft, then click **Xuất bản** to make it public again. Dictation and answer review use the saved transcript times.

## Use and review

Open `/tests?skill=listening` to find published tests. Choose Cambridge and then a book to filter the imported catalog. Full Test plays the Parts in sequence and hides transcript, seeking and speed controls before submission. Question Type Practice enables replay, seeking and speed. The timestamped transcript is available after submitting the selected group. The result shows estimated band on 40-position submissions and provides **Listen to Evidence** where the data includes an evidence cue.

The interface uses the existing draft and attempt systems. Local drafts retain playback position in Full Test. Browser autoplay restrictions can require Play again after a Part changes. Exam speed and seeking restrictions are browser controls. Users can separately elect to open Practice, so these controls are suitable for training and do not provide proctored exam security.

## Routes

- Admin page `/admin/tests/listening`, with `?edit=<database-id>` to edit one imported test.
- `GET /api/admin/listening` lists tests. Add `?id=<database-id>` for one source document.
- `POST /api/admin/listening` accepts multipart `files`, `mode=preview|import` and `duplicate=skip|update`.
- `PATCH /api/admin/listening` accepts `{ "id": "...", "published": true }`.
- `DELETE /api/admin/tests/<database-id>` uses the existing admin deletion rules.
- `POST /api/tests/submit` grades attempts. Listening group practice sends `listeningSectionId` and `listeningGroupId`.
