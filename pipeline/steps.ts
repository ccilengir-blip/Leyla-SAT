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
 * Daily cloud run (see .claude/commands/daily-run.md and src/engine/handoff.ts):
 *   dedupe <batch>          drop records whose sourceId is in existing-ids.json (already in the database)
 *   handoff <batch>         knowledge layer: build and validate handoff.json from the verified batch
 *   check-handoff <batch>   production layer: re-validate handoff.json; exit 2 if it breaks the contract
 *   handoff-sql <batch>     production layer: upsert SQL for the handoff items, plus the ledger row
 *   voice-plan <batch> <maxCredits>   production layer: Julian scripts for notes without current audio
 *   voice-apply <batch>     production layer: SQL that stores voice-results.json in explanation_audio
 *   report <batch>          production layer: validate report.json and emit the ledger update SQL
 *
 * Files live in pipeline/out/<batch>/ (git-ignored: College Board content is not committed).
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { Question, DiagramSpec, isCorrect } from '../src/engine/schema';
import { DOMAINS } from '../src/engine/taxonomy';
import { Handoff, HandoffItem, Provenance, ProductionReport, HANDOFF_CONTRACT } from '../src/engine/handoff';
import { toSpokenScript, VOICE_VERSION, VOICE } from '../src/engine/voice';

const [cmd, batch, arg] = process.argv.slice(2);
if (!cmd || !batch) {
  console.error('usage: tsx pipeline/steps.ts <step> <batch> (steps listed at the top of this file)');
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

const lit = (v: unknown) => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const json = (v: unknown) => `${lit(JSON.stringify(v))}::jsonb`;

/** Upsert SQL in chunks of 25 rows; figures are inlined as data URIs so no storage bucket is needed. */
function upsertSql(qs: (Question & { reviewNote?: string | null })[], prefix: string): number {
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
    writeFileSync(join(dir, 'sql', `${prefix}-${String(n++).padStart(3, '0')}.sql`), head + rows.slice(i, i + 25).join(',\n') + tail);
  }
  return n;
}

function sql() {
  const qs = read<(Question & { reviewNote?: string })[]>('questions.json');
  const n = upsertSql(qs, 'upsert');
  const kept = qs.filter((q) => q.status === 'live' || q.status === 'review');
  console.log(`${kept.length} rows in ${n} SQL files (${kept.filter((q) => q.status === 'live').length} live)`);
}

// ---------- Daily cloud run ----------

/** Drop records already in the database (existing-ids.json: array of source_id strings). */
function dedupe() {
  const existing = new Set(read<string[]>('existing-ids.json'));
  const raw = read<{ sourceId: string }[]>('questions.json');
  const fresh = raw.filter((q) => !existing.has(q.sourceId));
  write('questions.json', fresh);
  write('dedupe.json', { extracted: raw.length, alreadyInDb: raw.length - fresh.length });
  console.log(`${raw.length} extracted, ${raw.length - fresh.length} already in the database, ${fresh.length} new`);
}

/** Knowledge layer: assemble handoff.json from the finalized batch and the recorded checks. */
function handoff() {
  const qs = read<(Question & { reviewNote?: string })[]>('questions.json');
  const inputs = z.array(Provenance).min(1).parse(read('inputs.json'));
  const d = existsSync(join(dir, 'dedupe.json')) ? read<{ extracted: number; alreadyInDb: number }>('dedupe.json') : { extracted: qs.length, alreadyInDb: 0 };
  const solver = existsSync(join(dir, 'solver.json')) ? new Map(z.array(SolverAnswer).parse(read('solver.json')).map((a) => [a.id, a])) : new Map();
  const reviews = existsSync(join(dir, 'reviews.json')) ? new Map(z.array(Review).parse(read('reviews.json')).map((r) => [r.id, r])) : new Map();
  const items = qs.map((q) => {
    const s = solver.get(q.id), r = reviews.get(q.id);
    const keyMatch = !!s && isCorrect(q, s.answer);
    return {
      ...q,
      status: q.status === 'live' ? 'live' : 'review',
      reviewNote: q.reviewNote ?? null,
      provenance: inputs[0],
      checks: {
        solverAnswer: s?.answer ?? null, solverConfident: !!s?.confident, keyMatch,
        reviewPass: !!r?.pass, reviewIssues: r?.issues ?? [],
      },
    };
  });
  const live = items.filter((q) => q.status === 'live').length;
  const h = {
    contract: HANDOFF_CONTRACT, batch, createdAt: new Date().toISOString(), producer: 'knowledge-layer',
    inputs, counts: { extracted: d.extracted, alreadyInDb: d.alreadyInDb, live, review: items.length - live }, items,
  };
  const res = Handoff.safeParse(h);
  if (!res.success) {
    console.error(res.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('\n'));
    process.exit(2);
  }
  write('handoff.json', res.data);
  console.log(`handoff.json: ${live} live, ${items.length - live} to review`);
}

function loadHandoff(): Handoff {
  const res = Handoff.safeParse(read('handoff.json'));
  if (!res.success) {
    console.error('handoff.json breaks the contract:\n' + res.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('\n'));
    process.exit(2);
  }
  return res.data;
}

/** Production layer gate: the handoff is re-checked by code before anything is written. */
function checkHandoff() {
  const h = loadHandoff();
  console.log(`handoff ${h.batch} OK: ${h.counts.live} live, ${h.counts.review} to review, from ${h.inputs.map((i) => i.file ?? i.url).join(', ')}`);
}

/** Production layer: question upsert SQL plus the ledger row (no question text in the ledger). */
function handoffSql() {
  const h = loadHandoff();
  const n = upsertSql(h.items, 'handoff');
  const manifest = { inputs: h.inputs, counts: h.counts, sourceIds: h.items.map((q: HandoffItem) => q.sourceId) };
  const ledger = [
    `insert into public.question_handoffs (batch, contract, manifest, status) values (${lit(h.batch)}, ${lit(h.contract)}, ${json(manifest)}, 'received')`,
    `on conflict (batch) do update set manifest = excluded.manifest, status = 'received', updated_at = now();`,
    ...h.inputs.filter((i) => i.sha256).map((i) =>
      `insert into public.source_files (sha256, source_key, file_name, batch, status) values (${lit(i.sha256)}, ${lit(i.sourceKey)}, ${lit(i.file)}, ${lit(h.batch)}, 'received') on conflict (sha256) do update set batch = excluded.batch, status = 'received';`),
  ].join('\n');
  writeFileSync(join(dir, 'sql', 'ledger.sql'), ledger + '\n');
  console.log(`${h.items.length} rows in ${n} SQL files (sql/handoff-*.sql) and sql/ledger.sql`);
}

/** Rough Higgsfield cost of one Eleven v4 note, from the first 300 notes (about 260 credits). */
const CREDITS_PER_NOTE = 0.9;

/**
 * Production layer: Julian scripts for every live note without audio at the current VOICE_VERSION.
 * Reads the handoff's live items and missing-audio.json (live rows from the database that still
 * lack audio: [{id, explanations, explanation_audio}]), newest batch first, up to maxCredits.
 */
function voicePlan() {
  const max = Number(arg ?? '0');
  if (!Number.isFinite(max) || max < 0) throw new Error('usage: voice-plan <batch> <maxCredits>');
  type Row = { id: string; explanations: Record<string, string>; explanation_audio: Record<string, { url: string; v: number }> };
  const fromHandoff: Row[] = existsSync(join(dir, 'handoff.json'))
    ? loadHandoff().items.filter((q) => q.status === 'live').map((q) => ({ id: q.id, explanations: q.explanations, explanation_audio: q.explanationAudio }))
    : [];
  const backlog: Row[] = existsSync(join(dir, 'missing-audio.json')) ? read<Row[]>('missing-audio.json') : [];
  const seen = new Set<string>();
  const notes: { questionId: string; key: string; script: string }[] = [];
  for (const r of [...fromHandoff, ...backlog]) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    for (const [key, note] of Object.entries(r.explanations)) {
      if (r.explanation_audio?.[key]?.v === VOICE_VERSION) continue;
      notes.push({ questionId: r.id, key, script: toSpokenScript(note) });
    }
  }
  const take = Math.min(notes.length, Math.floor(max / CREDITS_PER_NOTE));
  const plan = notes.slice(0, take).map((n, index) => ({
    index, ...n,
    params: {
      model: VOICE.model, prompt: n.script,
      dialogue: [{ text: n.script, voice_type: VOICE.voiceType, voice_id: VOICE.voiceId }],
      stability: VOICE.stability, similarity_boost: VOICE.similarityBoost,
    },
  }));
  write('voice-plan.json', plan);
  write('voice-deferred.json', notes.slice(take).map(({ questionId, key }) => ({ questionId, key })));
  console.log(`${notes.length} notes need audio; planned ${plan.length} (~${(plan.length * CREDITS_PER_NOTE).toFixed(1)} credits), deferred ${notes.length - take}`);
}

/** Production layer: store recorded audio (voice-results.json: [{questionId, key, url}]). */
function voiceApply() {
  const Result = z.object({ questionId: z.string(), key: z.string(), url: z.string().url().startsWith('https://') });
  const results = z.array(Result).parse(read('voice-results.json'));
  const lines = results.map((r) =>
    `update public.questions set explanation_audio = explanation_audio || ${json({ [r.key]: { url: r.url, v: VOICE_VERSION } })} where id = ${lit(r.questionId)};`);
  mkdirSync(join(dir, 'sql'), { recursive: true });
  writeFileSync(join(dir, 'sql', 'audio.sql'), lines.join('\n') + '\n');
  console.log(`sql/audio.sql: ${lines.length} notes`);
}

/** Production layer: validate report.json and write the ledger update. */
function report() {
  const r = ProductionReport.parse(read('report.json'));
  const status = !r.accepted ? 'rejected' : r.errors.length ? 'failed' : 'loaded';
  const sha = existsSync(join(dir, 'handoff.json')) ? loadHandoff().inputs.map((i) => i.sha256).filter(Boolean) : [];
  const sqlText = [
    `update public.question_handoffs set report = ${json(r)}, status = ${lit(status)}, updated_at = now() where batch = ${lit(r.batch)};`,
    ...sha.map((s) => `update public.source_files set status = ${lit(status)} where sha256 = ${lit(s)};`),
  ].join('\n');
  mkdirSync(join(dir, 'sql'), { recursive: true });
  writeFileSync(join(dir, 'sql', 'report.sql'), sqlText + '\n');
  console.log(`report OK (${status}); sql/report.sql written`);
}

const steps: Record<string, () => unknown> = {
  merge, validate, blind, verify, finalize, upload, sql,
  dedupe, handoff, 'check-handoff': checkHandoff, 'handoff-sql': handoffSql, 'voice-plan': voicePlan, 'voice-apply': voiceApply, report,
};
if (!steps[cmd]) { console.error(`unknown step ${cmd}`); process.exit(1); }
await steps[cmd]();
