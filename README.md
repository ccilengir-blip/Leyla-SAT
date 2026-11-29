# Leyla SAT practice

Private 15-minute SAT practice app for Leyla. See `CLAUDE.md` for the rules and
[Approved Architecture v2](https://claude.ai/artifact/W2HP9CW61s43uJJXtuBRSX).

## Set up (once)
1. **Supabase**: create a project, run `supabase/migrations/0001_init.sql`, enable email sign-in.
   After Leyla and Cengiz sign in once, add them to `members`
   (`insert into members (user_id, role, display_name) values ('<uuid>', 'student', 'Leyla')`, and `'parent'` for Cengiz).
2. **Secrets** (Supabase → Edge Functions): `ANTHROPIC_API_KEY`. Deploy `coach` and `analyst`.
   For the Sunday schedule, run `supabase/migrations/0002_schedule.sql` (needs pg_cron, pg_net, Vault secrets).
3. **Vercel**: import this repository; set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Build command `npm run build`, output `dist`.

## Add questions
Export PDFs from the College Board Educator Question Bank with its Export button (never scrape),
put them in `pipeline/input/<batch>/`, then run `/import-batch <batch>` in Claude Code.
Only questions that pass every check go live; the rest appear in the review queue on the progress page.

## Develop
`npm install` · `npm run dev` · `npm test` · `npx tsc --noEmit -p .`
