---
description: Daily cloud run - knowledge layer finds and verifies new SAT questions, production layer loads them into Supabase with Julian's voice-over
argument-hint: "[dry-run]"
---
Daily question run for Leyla's SAT app. Work on the `main` branch of ccilengir-blip/Leyla-SAT; run `npm ci` first.
Use the Supabase connector (project `cwmxpghjjbfqieflbxbt`) and the Higgsfield connector. Never fetch from
collegeboard.org. Never commit or push anything: question content stays in git-ignored `pipeline/` folders and the database.

If `$ARGUMENTS` is `dry-run`: only check that the inbox folders, both connectors (`select 1`; Higgsfield `balance`),
`npm ci` and `npx vitest run` work, list the inbox PDFs not yet in `source_files`, and report. Write nothing, spend nothing.

Otherwise:
1. **Knowledge layer**: follow the `knowledge-layer` skill. It yields zero or more `pipeline/out/<batch>/handoff.json`.
2. **Production layer**: for each handoff, use the **production-agent**. If there was no handoff, still use it once
   with batch `daily-<YYYY-MM-DD>-backfill` for the audio backfill only.
3. Finish with a short summary for Cengiz: new questions live and in review per file, voice-overs recorded and deferred,
   credits spent and balance, files skipped and why, and anything that failed. If nothing was in the inbox, say so in one line
   and remind him that exported PDFs can be attached in the project chat.
