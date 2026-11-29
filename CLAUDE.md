# Leyla SAT practice app

A private PWA for one student (Leyla) and one parent (Cengiz). SAT is March 2027.
Architecture: https://claude.ai/artifact/W2HP9CW61s43uJJXtuBRSX

## Non-negotiable rules
- **Never invent questions, answers or explanations.** Every question comes from the College Board
  SAT Suite Educator Question Bank via its own Export feature. Explanations restate the official rationale only.
- **Never scrape College Board sites.** Their legal terms (section 8) forbid scraping and data-mining.
  Use only exported PDFs that Cengiz (or Claude, in the built-in browser, at human pace) exported with the bank's Export button.
- **Never commit College Board content.** Exports and pipeline output live in `pipeline/input/` and `pipeline/out/` (git-ignored); questions live only in the private Supabase database.
- **Only code sets a question live** (`pipeline/steps.ts finalize`), never an agent.
- **15:00 hard stop** from the first question, explanations included. An explanation playing at 0:00
  finishes, then the screen freezes (60 s safety cap). An open question at 0:00 is dropped, not marked wrong.
  Rules live in `src/engine/clock.ts` with tests in `tests/engine.test.ts`; change both together.

## Layout
- `src/engine/` pure rules: taxonomy, schema, clock, rotation, tiers, scoring (unit-tested)
- `src/components/`, `src/diagrams/` React UI; `src/data/api.ts` Supabase calls
- `supabase/migrations/` schema + row-level security; `supabase/functions/` coach and analyst agents
- `pipeline/steps.ts` deterministic import steps; `.claude/agents/` content agents; `.claude/skills/` their rules
- Import a batch: `/import-batch <name>` (see `.claude/commands/import-batch.md`)
- Daily cloud run (scheduled, 2 PM Eastern): `/daily-run` = knowledge layer → handoff (`src/engine/handoff.ts`, skill `question-handoff-contract`) → `production-agent`. Inbox: PDFs in the project files. Plugin zip: `scripts/build-plugin.sh`

## Commands
- `npm test` engine tests · `npx tsc --noEmit -p .` types · `npm run build` production build
