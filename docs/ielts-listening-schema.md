# IELTS Listening import format v1

Each UTF-8 JSON file represents one test. Use [the JSON Schema](../schemas/ielts-listening.schema.json) for structural validation and the admin preview for cross-field validation. The JSON Schema is generated from the same Zod shape used by the importer. Admin preview additionally checks question order, references, scoring rules and duplicates. See the [complete example](../examples/ielts-listening-example.json) and [all 13 question types](../examples/ielts-listening-question-types.json). Both examples contain original scenarios and use the original synthetic recordings checked into this repository.

## Test fields

| Field | Type | Requirement |
| --- | --- | --- |
| schemaVersion | integer | Required. Exactly `1`. |
| id | string | Required. Stable external ID, unique across Listening imports. The database keeps a separate UUID. |
| slug | string | Required. Lowercase URL identifier, unique across all exam skills. |
| title | string | Required. Used as the Vietnamese and English display title unless edited in a future schema revision. |
| source | string | Required. Use `Cambridge` for Cambridge material and a distinct series name for other material. |
| bookNumber, testNumber | positive integer | Required for sources beginning with Cambridge. Optional elsewhere. |
| module | enum | Required. `academic` or `general`, for catalog grouping. |
| difficulty | enum | Optional. `band_5_6`, `band_6_7` (default), or `band_7_plus`. |
| totalQuestions | integer | Required. 1–40, equal to the number of scored positions. |
| duration | integer | Required. Exam timer in minutes, 1–120. |
| sections | array | Required. 1–4 Parts in sequence. Cambridge requires 4 Parts with exactly 10 consecutive positions per Part and 40 overall. |

## Part fields

| Field | Type | Requirement |
| --- | --- | --- |
| id | string | Required. Stable within this test. |
| partNumber | integer | Required. Starts at 1 and follows array order. |
| title | string | Required. Display title. |
| audioUrl | URL string | Required. HTTP(S) or same-origin absolute path. Cambridge uses a different audio URL for each Part. |
| fallbackAudioUrls | URL array | Optional. Up to five alternate encodings or locations for the same Part and timeline, in priority order. |
| audioDuration | number | Required. Positive length in seconds including silence, up to 7,200. |
| audioContentStart | number | Optional. Seconds from `0` to `7,200` marking where spoken exam content begins after intro instructions (enables Skip Intro in the Listening player). |
| transcript | cue array | Required. Nonempty, ordered, non-overlapping. |
| groups | group array | Required. Nonempty and ordered by question position. |

A cue has required string fields `id`, `speaker`, `text` and numeric `startTime`, `endTime`. Times are decimal **seconds relative to this Part’s audio**, with `0 ≤ startTime < endTime ≤ audioDuration`. Gaps between cues are allowed. Use plain text. Use a stable ID if evidence already refers to the cue.

## Group fields

| Field | Type | Requirement |
| --- | --- | --- |
| id, instruction | string | Required. Use the actual instruction, including any word and number limits. |
| type | enum | Required. One of the 13 names below. |
| title | string | Optional. Display heading. |
| questionRange | object | Required. `start` and `end` are inclusive integer positions. |
| wordLimit | integer | Optional. Maximum word count, 0–10. Zero requires `numberAllowed: true`. |
| numberAllowed | boolean | Optional. Allows numeric tokens under the shared grader’s word-and-number limit. |
| selectionLimit | integer | Required for multiple-answer questions. Match the number of positions and distinct correct option IDs. |
| answerBank | option array | Optional. Required for matching. Option IDs are distinct uppercase letters and each option has `id` and `text`. |
| allowReuse | boolean | Optional. Mirrors the source instruction where the group uses a reusable bank. |
| imageUrl | URL | Optional. Image displayed with this group, such as an original form or diagram. |
| diagram | object | Required for label groups unless `imageUrl` is given. Supports `imageUrl`, `svgType`, `alt`, `label`, `caption`, and optional `hotspots`. |
| sharedContent | object | Optional. Defines the layout shown around blanks. |
| questions | array | Required. Questions ordered by position. |

Each hotspot has `questionNumber`, optional `questionId` and `markerLabel`, and required coordinates `xPercent`, `yPercent` from 0 to 100. `diagram.imageUrl` or `imageUrl` can point to an external asset or current storage. Built-in SVG keys are `campus_map`, `water_cycle`, and `museum_floor`. Use descriptive `alt` for images.

### Shared layouts

- `{ "kind": "plain", "text": "Heading\n\nA paragraph." }` for text. Bold labels use `**heading**`.
- `{ "kind": "summary", "text": "First sentence with {{9}}. Next sentence with {{10}}." }` for an inline summary.
- `{ "kind": "notes", "notes": { "title": "Form", "sections": [{ "heading": "Contact", "bullets": ["Surname: {{1}}"] }] } }` for notes, forms, and headed lists.
- `{ "kind": "table", "table": { "headers": ["Item", "Price"], "rows": [["Ticket", "{{5}}"]] } }` for tables. Rows must match the header width.
- `{ "kind": "flowchart", "flowchart": { "steps": ["Collect {{4}}", "Check {{5}}"] } }` for ordered steps.
- `kind: "list"` supports text and `listTitle`. Use notes or an actual table for structured lists with interactive blanks. Use group `imageUrl` for a figure in the shared layout.

`{{n}}` refers to question position **n** in the same group. Structured notes, tables, summaries and flowcharts must contain a blank for every scored position in the rendered layout. Use React-rendered text and media URLs. HTML and JavaScript in text fields are never executed.

### Mapping to the shared exam engine

| Import type | Stored type |
| --- | --- |
| multiple_choice | mcq |
| multiple_choice_multiple | mcq_multi |
| matching | matching_features |
| map_labelling, plan_labelling, diagram_labelling | map_labelling |
| form_completion, note_completion | note_completion |
| table_completion | table_completion |
| flow_chart_completion | flowchart_completion |
| summary_completion | summary_completion |
| sentence_completion | sentence_completion |
| short_answer | short_answer |

The importer retains the original type in `listeningType` for result breakdowns and preserves the source JSON for staff editing. Labelling supports a text answer or a letter from `answerBank` or question options.

## Question fields

| Field | Type | Requirement |
| --- | --- | --- |
| id | string | Required. Stable and unique within the test. Preserve it on updates to maintain saved answer mappings. |
| questionNumber | integer | Required. First scored position. |
| questionNumbers | integer array | Only for multiple-answer questions. Consecutive positions beginning at `questionNumber`. |
| prompt | string | Required. Include `{{n}}` where a blank belongs. |
| options | option array | Required for single/multiple choice unless a group answer bank is supplied. Optional for labelling. |
| correctAnswers | string array | Required. Provide option IDs for choice questions or explicitly accepted text variants. |
| explanation_vi, explanation_en | string | Required. Both languages. |
| evidence | object array | Optional, with a preview warning when omitted. Each item requires `transcriptId` from the same Part. Optional `text`, `startTime`, `endTime` must match the cue exactly. |
| distractors | object array | Optional. Each item contains `value`, `explanation_vi`, `explanation_en`. For choice questions, use an incorrect option ID. |
| dictation | object array | Optional (1–10 items). Per-question dictation clips referencing a `transcriptId` and target `phrase`, with optional `questionNumber` and `playback: { startTime, endTime }`. |
| points | integer | Optional. Defaults to one point per position. Only `1` is supported. |

For Choose TWO, use one group with one question containing two positions and two distinct correct IDs. The importer creates one internal question per position. The first keeps the supplied ID. Later IDs use `question.id--position`. Duplicate selections score at most once, in any order. Text answers are compared case-insensitively after whitespace normalization. List exact acceptable variants separately. The test rejects answers exceeding the word limit. A forty-position submission uses the existing configurable Listening estimated band table.

## Persistence

Supabase stores each test in the existing `ielts_tests` row. Versioned Listening metadata, normalized Parts, original import JSON and solutions are in protected `test_data`. Migration `0013_listening_import.sql` adds source ID uniqueness and service-role-only import and publish functions. Existing attempt records continue to refer to the test UUID. Answer, explanation, evidence and transcript data are stripped from the initial Exam response. Question Type Practice submissions return the selected group’s solutions and the transcript of its Part.
