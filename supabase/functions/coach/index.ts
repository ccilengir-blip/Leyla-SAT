// End-of-session note. Small, fast model; the app falls back to a fixed note if this fails or takes over 4 s.
// Secrets: ANTHROPIC_API_KEY. Deploy: supabase functions deploy coach
const VOICE = `You write the end-of-session note for Leyla, a 16-year-old preparing for the SAT.
Two sentences, at most 40 words. Use only the numbers given. Name one specific real win; if there is none,
recognise her effort in working through the session. Never frame a score as failure. No exclamation marks, no emoji.`;

Deno.serve(async (req) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { summary, domainName } = await req.json();
    const facts = `Area: ${domainName}. Answered: ${summary.answered}. Correct: ${summary.correct}. ` +
      `Correct at Medium or Hard: ${summary.mediumHardCorrect}. Correct at Hard: ${summary.hardCorrect}. ` +
      `Follow-up questions after a miss: ${summary.followUps}, of which correct: ${summary.followUpsCorrect}.`;
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': Deno.env.get('ANTHROPIC_API_KEY')!, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: Deno.env.get('COACH_MODEL') ?? 'claude-haiku-5-5', max_tokens: 120, system: VOICE, messages: [{ role: 'user', content: facts }] }),
    });
    if (!r.ok) throw new Error(await r.text());
    const data = await r.json();
    const note = data.content?.find((c: { type: string }) => c.type === 'text')?.text?.trim();
    return new Response(JSON.stringify({ note }), { headers: { ...cors, 'content-type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: { ...cors, 'content-type': 'application/json' } });
  }
});
