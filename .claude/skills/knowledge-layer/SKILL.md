---
name: knowledge-layer
description: Runs the knowledge layer of Leyla's daily SAT pipeline - finds new question files from approved sources, imports them, verifies every question (blind solve against the key, then a review of the notes against the official rationale) and writes a contract-valid handoff for the production layer. Use for the daily run, for "find/pull new SAT questions", "process the exports in the inbox", or any re-run of the knowledge side, even when only one file is involved.
---

# Knowledge layer

Goal: as many new, verified questions per day as the approved sources allow, and never one that is
invented, guessed or taken from a source whose terms forbid it. Read `question-handoff-contract` first.

Settings are in `pipeline/daily.config.json` (`inboxDirs`, `maxFilesPerRun`).

## 1. Find new input files

Approved sources only (`SOURCES` in `src/engine/handoff.ts`). Today that is `cb-eqb-export`:
PDFs Cengiz exported with the Question Bank's Export button and dropped into the project files
(either `exports-inbox/` or a file he attached in the project chat, which lands in `uploads/hearth/`
with no extension).

- List every file in each `inboxDirs` entry that exists. Keep files whose first bytes are `%PDF`.
- Compute `sha256sum`. Ask the database which are done:
  `select sha256 from public.source_files where status in ('loaded','skipped','rejected')` (Supabase connector,
  project `cwmxpghjjbfqieflbxbt`). Drop those.
- Check the text of page 1 (`pdftotext -l 1`): a Question Bank export says "Question ID" and "SAT".
  Anything else (a practice test, a photo, a different site's file) is not an approved source: record it with
  `insert into public.source_files (sha256, source_key, file_name, status) values (..., 'cb-eqb-export', ..., 'skipped')`
  and mention it in the summary so Cengiz knows.
- Take at most `maxFilesPerRun`, oldest first. The rest wait for tomorrow.

Never fetch anything from collegeboard.org or any other site to get questions. College Board's terms
(section 8) forbid scraping, and no other source is approved yet. If a web source is approved later, its
`SOURCES` entry will say `access: 'web'` and this skill will get a section for it.

If no inbox directory exists in this session, say so in the summary and stop the knowledge layer
(the production layer still runs its audio backfill).

## 2. Import and verify each file (one batch per file)

Batch name: `daily-<YYYY-MM-DD>-<n>` (Eastern date, n from 1). Copy the PDF to `pipeline/input/<batch>/`.
Write `pipeline/out/<batch>/inputs.json`:
`[{"sourceKey":"cb-eqb-export","file":"<original name>","sha256":"<hex>","url":null,"retrievedAt":"<now ISO>"}]`.

Then follow the existing gates, in order (same as `/import-batch`):
1. **importer** agent writes `questions.json`; for more than ~30 questions have it write `parts/import-NNN.json` and run `steps.ts merge`. Run `steps.ts validate`.
2. `select source_id from public.questions` → `existing-ids.json` (JSON array of strings), then `steps.ts dedupe`. If nothing is new, skip to step 3 with an empty batch.
3. `steps.ts blind`, then the **solver** agent on `blind.json` (it never sees the key), then `steps.ts verify`.
4. **explainer** agent, then the **reviewer** agent (independent; when unsure it fails the item).
5. `steps.ts finalize` (code, not an agent, sets `live`), then `steps.ts handoff` → `handoff.json`.

If `steps.ts handoff` exits non-zero, fix the cause (usually a missing solver or review entry) and rerun
it. Never edit `status`, `checks` or `answer` by hand to make it pass; a doubtful item goes to `review`.

## 3. Hand off

For each batch, hand `pipeline/out/<batch>/handoff.json` to the **production-agent** (it validates it again).
Report per batch: file, extracted, already in the database, live, review, and the top review reasons.
