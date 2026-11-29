/**
 * Deterministic pipeline steps between the agents. Agents never set a question live;
 * only `finalize` does, and only when the code checks pass.
 *
 *   tsx pipeline/steps.ts validate <batch>   check questions.json against the schema
 *   tsx pipeline/steps.ts blind <batch>      write blind.json (answers and rationales removed) for the solver
 *   tsx pipeline/steps.ts verify <batch>     compare solver.json with the official key
 *   tsx pipeline/steps.ts finalize <batch>   apply reviews.json; verified + review pass -> live
 *   tsx pipeline/steps.ts upload <batch>     upsert into Supabase (needs SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
 *
 * Files live in pipeline/out/<batch>/ (git-ignored: College Board content is not committed).
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { Question, DiagramSpec, isCorrect } from '../src/engine/schema';
import { DOMAINS } from '../src/engine/taxonomy';

const [cmd, batch] = process.argv.slice(2);
if (!cmd || !batch) {
  console.error('usage: tsx pipeline/steps.ts <validate|blind|verify|finalize|upload> <batch>');
  process.exit(1);
}
const dir = join('pipeline', 'out', batch);
const read = <T>(f: string): T => JSON.parse(readFileSync(join(dir, f), 'utf8')) as T;
const write = (f: string, v: unknown) => writeFileSync(join(dir, f), JSON.stringify(v, null, 2));

const SolverAnswer = z.object({ id: z.string(), answer: z.string(), confident: z.boolean(), reasoning: z.string() });
const Review = z.object({
  id: z.string(),
  pass: z.boolean(),
  issues: z.array(z.string()).default([]),
});
const Explained = z.object({ id: z.string(), explanations: z.record(z.string(), z.string().max(400)), diagram: DiagramSpec.nullable() });

function loadQuestions(): Question[] {
  return z.array(Question).parse(read('questions.json'));
}

function validate() {
  const raw = read<unknown[]>('questions.json');
  let bad = 0;
  raw.forEach((r, i) => {
    const res = Question.safeParse(r);
    if (!res.success) {
      bad++;
      console.error(`#${i}`, res.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '));
      return;
    }
    const q = res.data;
    const d = DOMAINS.find((x) => x.id === q.domain);
    if (!d?.skills.includes(q.skill)) { bad++; console.error(`${q.id}: skill "${q.skill}" not in ${q.domain}`); }
    if (d && d.section !== q.section) { bad++; console.error(`${q.id}: section mismatch`); }
    if (q.choices.length > 0 && !q.answer.every((a) => q.choices.some((c) => c.id === a))) { bad++; console.error(`${q.id}: key not among choices`); }
  });
  console.log(`${raw.length - bad} valid, ${bad} with problems`);
  if (bad) process.exit(2);
}

function blind() {
  write('blind.json', loadQuestions().map(({ answer: _a, rationale: _r, explanations: _e, diagram: _d, ...rest }) => rest));
  console.log('blind.json written');
}

function verify() {
  const qs = loadQuestions();
  const answers = new Map(z.array(SolverAnswer).parse(read('solver.json')).map((a) => [a.id, a]));
  let ok = 0, review = 0;
  for (const q of qs) {
    const s = answers.get(q.id);
    if (s && s.confident && isCorrect(q, s.answer)) { q.status = 'verified'; ok++; }
    else {
      q.status = 'review'; review++;
      (q as Question & { reviewNote?: string }).reviewNote = s
        ? `Solver answered ${s.answer}${s.confident ? '' : ' (unsure)'}; official key ${q.answer.join(', ')}. ${s.reasoning}`
        : 'Solver gave no answer.';
    }
  }
  write('questions.json', qs);
  console.log(`${ok} verified, ${review} to review`);
}

function finalize() {
  const qs = loadQuestions();
  const explained = existsSync(join(dir, 'explained.json')) ? z.array(Explained).parse(read('explained.json')) : [];
  const reviews = new Map(z.array(Review).parse(read('reviews.json')).map((r) => [r.id, r]));
  let live = 0, back = 0;
  for (const q of qs) {
    const e = explained.find((x) => x.id === q.id);
    if (e) { q.explanations = e.explanations; q.diagram = e.diagram; }
    if (q.status !== 'verified') continue;
    const r = reviews.get(q.id);
    const tooLong = Object.values(q.explanations).some((t) => t.split(/(?<=[.!?])\s+/).filter(Boolean).length > 3);
    if (r?.pass && !tooLong && Object.keys(q.explanations).length > 0) { q.status = 'live'; live++; }
    else {
      q.status = 'review'; back++;
      (q as Question & { reviewNote?: string }).reviewNote = tooLong ? 'Explanation over 3 sentences.' : (r?.issues.join(' ') || 'Not reviewed.');
    }
  }
  write('questions.json', qs);
  console.log(`${live} live, ${back} to review`);
}

async function upload() {
  const { createClient } = await import('@supabase/supabase-js');
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  const db = createClient(url, key);
  const qs = read<(Question & { reviewNote?: string })[]>('questions.json');
  const rows = qs.filter((q) => q.status === 'live' || q.status === 'review').map((q) => ({
    id: q.id, source: q.source, source_id: q.sourceId, section: q.section, domain: q.domain, skill: q.skill,
    difficulty: q.difficulty, passage: q.passage, stem: q.stem, figure_url: q.figureUrl, choices: q.choices,
    answer: q.answer, rationale: q.rationale, explanations: q.explanations, diagram: q.diagram, status: q.status,
    review_note: q.reviewNote ?? null,
  }));
  const { error } = await db.from('questions').upsert(rows, { onConflict: 'source_id' });
  if (error) throw error;
  console.log(`uploaded ${rows.length} (${rows.filter((r) => r.status === 'live').length} live)`);
}

/** Merge parts/import-*.json into questions.json (sorted by part), dropping duplicates by sourceId. */
function merge() {
  const partsDir = join(dir, 'parts');
  const files = readdirSync(partsDir).filter((f) => /^import-\d+\.json$/.test(f)).sort();
  const seen = new Set<string>();
  const all: unknown[] = [];
  for (const f of files) {
    for (const r of JSON.parse(readFileSync(join(partsDir, f), 'utf8')) as { sourceId: string }[]) {
      if (seen.has(r.sourceId)) continue;
      seen.add(r.sourceId);
      all.push(r);
    }
  }
  write('questions.json', all);
  console.log(`merged ${all.length} records from ${files.length} parts`);
}

/** Inline figures as data URIs so no storage bucket is needed, then emit upsert SQL in chunks. */
function sql() {
  const qs = read<(Question & { reviewNote?: string })[]>('questions.json');
  const lit = (v: unknown) => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
  const json = (v: unknown) => `${lit(JSON.stringify(v))}::jsonb`;
  const rows = qs.filter((q) => q.status === 'live' || q.status === 'review').map((q) => {
    let fig = q.figureUrl;
    if (fig && !fig.startsWith('data:')) {
      const p = join(dir, fig);
      fig = existsSync(p) ? `data:image/png;base64,${readFileSync(p).toString('base64')}` : null;
    }
    return `(${[lit(q.id), lit(q.source), lit(q.sourceId), lit(q.section), lit(q.domain), lit(q.skill), lit(q.difficulty),
      lit(q.passage), lit(q.stem), lit(fig), json(q.choices), json(q.answer), lit(q.rationale), json(q.explanations),
      q.diagram ? json(q.diagram) : 'null', lit(q.status), lit(q.reviewNote ?? null)].join(', ')})`;
  });
  const head = 'insert into public.questions (id, source, source_id, section, domain, skill, difficulty, passage, stem, figure_url, choices, answer, rationale, explanations, diagram, status, review_note) values\n';
  const tail = '\non conflict (source_id) do update set skill = excluded.skill, difficulty = excluded.difficulty, passage = excluded.passage, stem = excluded.stem, figure_url = excluded.figure_url, choices = excluded.choices, answer = excluded.answer, rationale = excluded.rationale, explanations = excluded.explanations, diagram = excluded.diagram, status = excluded.status, review_note = excluded.review_note;\n';
  mkdirSync(join(dir, 'sql'), { recursive: true });
  let n = 0;
  for (let i = 0; i < rows.length; i += 25) {
    writeFileSync(join(dir, 'sql', `upsert-${String(n++).padStart(3, '0')}.sql`), head + rows.slice(i, i + 25).join(',\n') + tail);
  }
  console.log(`${rows.length} rows in ${n} SQL files (${rows.filter((r) => r.includes("'live'")).length} live)`);
}

const steps: Record<string, () => unknown> = { merge, validate, blind, verify, finalize, upload, sql };
if (!steps[cmd]) { console.error(`unknown step ${cmd}`); process.exit(1); }
await steps[cmd]();
