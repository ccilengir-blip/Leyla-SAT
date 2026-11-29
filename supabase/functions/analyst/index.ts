// Weekly analyst: recomputes domain accuracy (code) and writes Cengiz's weekly note (model).
// Runs Sundays via a scheduled job (see supabase/migrations/0002_schedule.sql).
// Secrets: ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const VOICE = `You write a weekly note to Cengiz about his daughter Leyla's SAT practice. Five short lines:
sessions and streak; biggest improvement with numbers; what's stuck (lowest Medium/Hard accuracy with at least 5 attempts);
what the rotation will favour next week; one suggestion. Facts from the data only. If data is thin, say so.`;

Deno.serve(async () => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const since = new Date(Date.now() - 28 * 864e5).toISOString();
  const { data: attempts } = await db.from('attempts').select('correct, tier, created_at, questions(domain, skill)').gte('created_at', since);
  const { data: sessions } = await db.from('sessions').select('started_at, domain, percent').gte('started_at', since);

  // Accuracy at Medium/Hard per domain over 4 weeks: the rotation weight input.
  const byDomain = new Map<string, { n: number; c: number }>();
  for (const a of (attempts ?? []) as { correct: boolean; tier: string; questions: { domain: string } | null }[]) {
    if (!a.questions || a.tier === 'Easy') continue;
    const d = byDomain.get(a.questions.domain) ?? { n: 0, c: 0 };
    d.n++; if (a.correct) d.c++;
    byDomain.set(a.questions.domain, d);
  }
  const rows = [...byDomain].map(([domain, { n, c }]) => ({ domain, accuracy: n >= 5 ? c / n : null, updated_at: new Date().toISOString() }));
  if (rows.length) await db.from('domain_stats').upsert(rows);

  const facts = JSON.stringify({ sessions, domainAccuracyMediumHard: Object.fromEntries([...byDomain].map(([d, v]) => [d, v])) });
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': Deno.env.get('ANTHROPIC_API_KEY')!, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: Deno.env.get('ANALYST_MODEL') ?? 'claude-sonnet-5-5', max_tokens: 400, system: VOICE, messages: [{ role: 'user', content: facts }] }),
  });
  const data = await r.json();
  const note = data.content?.find((c: { type: string }) => c.type === 'text')?.text ?? 'Weekly note unavailable.';
  const monday = new Date(); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  await db.from('weekly_notes').upsert({ week_start: monday.toISOString().slice(0, 10), note });
  return new Response(JSON.stringify({ ok: true, domains: rows.length }), { headers: { 'content-type': 'application/json' } });
});
