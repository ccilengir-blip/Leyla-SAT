---
name: question-handoff-contract
description: The contract between the knowledge layer and the production layer of Leyla's SAT pipeline - the handoff.json and report.json formats, the approved-source list, and the ledger tables. Use whenever writing, reading, validating or debugging a handoff, adding a question source, or changing either agent of the daily run, even if the word "contract" is not used.
---

# Question handoff contract

Two layers run every day in the cloud (`.claude/commands/daily-run.md`):

```
inbox PDFs / approved sources
        │
  KNOWLEDGE LAYER  (main session + importer, solver, explainer, reviewer agents)
        │  pipeline/out/<batch>/handoff.json      contract leyla-sat/handoff@1
        ▼
  PRODUCTION LAYER (production-agent)
        │  public.questions (upsert on source_id) + Julian audio
        │  pipeline/out/<batch>/report.json       contract leyla-sat/production-report@1
        ▼
  ledger: public.question_handoffs, public.source_files
```

The source of truth for both formats is `src/engine/handoff.ts` (zod). Code validates them:
`steps.ts handoff` when the knowledge layer writes, and `steps.ts check-handoff` before the
production layer writes anything. If you change a field, change the zod schema, this file and
`tests/handoff.test.ts` together, and bump the contract version.

## handoff.json (leyla-sat/handoff@1)

| field | meaning |
|---|---|
| `contract` | always `leyla-sat/handoff@1` |
| `batch` | `daily-YYYY-MM-DD-<n>`, one per input file, lowercase |
| `createdAt` | ISO time |
| `producer` | always `knowledge-layer` |
| `inputs[]` | provenance of each file or page read: `sourceKey`, `file`, `sha256`, `url`, `retrievedAt` |
| `counts` | `extracted`, `alreadyInDb`, `live`, `review` (must match `items`) |
| `items[]` | a full question record (`sat-question-schema`) plus `status` (`live` or `review`), `reviewNote`, `provenance`, `checks` |

`checks` records the two independent gates:
`solverAnswer`, `solverConfident`, `keyMatch` (blind solve matched the official key, compared by code)
and `reviewPass`, `reviewIssues` (reviewer agent checked the notes against the official rationale).

Rules code enforces (a handoff that breaks one is rejected whole, nothing is written):
- An item may be `live` only if `keyMatch`, `solverConfident` and `reviewPass` are true and it has explanation notes.
  Everything doubtful is `review`, which the app keeps out of sessions and shows to Cengiz.
- `provenance.sourceKey` must be an **approved** source in `SOURCES` (handoff.ts), and must match `source`.
- No duplicate `sourceId` within a handoff.

## report.json (leyla-sat/production-report@1)

`batch`, `finishedAt`, `accepted` (false if check-handoff failed), `upserted.{live,review}`,
`audio.{recorded,deferred,creditsSpent,balanceAfter}`, `errors[]`. `steps.ts report` validates it and
writes the ledger update: status `loaded`, `failed` (errors) or `rejected` (not accepted).

## Ledger tables (migration 0004)

- `question_handoffs(batch, contract, manifest, status, report)`: manifest has inputs, counts and source ids only, no question text.
- `source_files(sha256, source_key, file_name, batch, status)`: an inbox file whose sha256 is `loaded` or `skipped` is never processed again.
RLS is on with no policies; only the pipeline (Supabase connector / service role) sees them.

## Sources

Only sources in `SOURCES` with `approved: true` may feed the pipeline. Today that is only
`cb-eqb-export`: College Board Question Bank PDFs that a person exported with the bank's own Export
button. Scraping College Board sites is forbidden by their legal terms (section 8), so the agents never
fetch from collegeboard.org. Adding a source needs Cengiz's approval: see `references/sources.md` for the
sources checked so far and why each was kept out.

Never commit question content (handoffs, exports, SQL) to git: `pipeline/input/` and `pipeline/out/` are git-ignored.
