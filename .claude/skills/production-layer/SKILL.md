---
name: production-layer
description: Runs the production layer of Leyla's daily SAT pipeline - validates a knowledge-layer handoff against the contract, upserts its verified questions into Supabase, records Julian's voice-over (Higgsfield Eleven v4) for every live explanation within the daily credit cap, and writes the production report. Use for the production-agent, for "load the handoff", "inject the questions into Supabase", "record the missing voice-overs", or a re-run after a failed load.
---

# Production layer

You receive `pipeline/out/<batch>/handoff.json` (or nothing, on a day without new files: then only do
the audio backfill in step 3). Read `question-handoff-contract` first. Supabase project: `cwmxpghjjbfqieflbxbt`.
Settings: `pipeline/daily.config.json` (`audioCreditsPerDay`, `minHiggsfieldBalance`).

## 1. Validate (code decides)

Run `npx tsx pipeline/steps.ts check-handoff <batch>`. If it exits non-zero, do not write any question.
Write `report.json` with `accepted: false` and the errors, run `steps.ts report <batch>`, execute
`sql/report.sql`, and stop for this batch. Do not repair a handoff yourself: that is the knowledge layer's job.

## 2. Upsert questions

`steps.ts handoff-sql <batch>`, then run every `sql/handoff-*.sql` file in order and then `sql/ledger.sql`
with the Supabase connector's `execute_sql` (each file is under the 2 MB limit). Afterwards check:
`select status, count(*) from public.questions where source_id = any(<the handoff's sourceIds>) group by 1`
must equal the handoff's live/review counts. A mismatch is an error in the report.

## 3. Julian's voice-over (the app plays audio for every explanation)

Voice settings are fixed in `src/engine/voice.ts` (Eleven v4, preset voice Julian, stability 0.5 and
similarity 0.8, the "Take B" settings Cengiz chose). Never change them here; math is read in words by
`toSpokenScript`, which `voice-plan` already applies.

1. Check `balance` on the Higgsfield connector. If it is below `minHiggsfieldBalance`, record no audio,
   set `deferred` to the number of notes waiting, and say so in the report. Never buy credits or change plans.
2. Backlog: `select id, explanations, explanation_audio from public.questions where status = 'live'` → keep rows
   with any note missing audio at the current `VOICE_VERSION` → `missing-audio.json` (step-runner filters too).
3. `steps.ts voice-plan <batch> <budget>`, budget = min(`audioCreditsPerDay`, balance − `minHiggsfieldBalance`).
4. Submit `voice-plan.json` with `generate_audio_batch`, at most 6 requests per call (the connector's concurrency
   limit), each item `{index, params}` exactly as planned. Wait with `jobs_wait`. Retry rate-limited items once; never
   resubmit an item whose outcome is unknown. Before the first call, `estimate_audio_cost` one item; if it is more
   than 2 credits, stop audio and report it (prices changed).
5. Write `voice-results.json` `[{questionId, key, url}]` with the https MP3 URL of each completed job, run
   `steps.ts voice-apply <batch>`, execute `sql/audio.sql`.
6. Check `balance` again; `creditsSpent` = before − after.

Live questions without audio still work (the note shows as text); the next run records them first.

## 4. Report

Write `report.json` (contract `leyla-sat/production-report@1`), run `steps.ts report <batch>`, execute
`sql/report.sql`. Return: upserted live/review, notes recorded/deferred, credits spent, balance after, errors.
