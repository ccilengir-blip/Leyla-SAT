import { createClient } from '@supabase/supabase-js';
import { Question } from '../engine/schema';
import type { DomainId, Section, Tier } from '../engine/taxonomy';
import type { EstimateAttempt } from '../engine/estimate';
import type { DomainStats, Seen } from '../engine/rules';
import type { SessionSummary } from '../engine/scoring';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
// No sign-in: the app always talks to the database as the public anon role (see migration 0003).
export const supabase = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });

/** Minimum live questions in a domain before sessions use it. */
export const MIN_LIVE_PER_DOMAIN = 15;

const fromRow = (r: Record<string, unknown>): Question =>
  Question.parse({
    id: r.id, source: r.source, sourceId: r.source_id, section: r.section, domain: r.domain, skill: r.skill,
    difficulty: r.difficulty, passage: r.passage, stem: r.stem, figureUrl: r.figure_url, choices: r.choices,
    answer: r.answer, rationale: r.rationale, explanations: r.explanations, diagram: r.diagram, explanationAudio: r.explanation_audio ?? {}, status: r.status,
  });

export async function loadPool(domain: DomainId): Promise<Question[]> {
  const { data, error } = await supabase.from('questions').select('*').eq('domain', domain).eq('status', 'live');
  if (error) throw error;
  return (data ?? []).map(fromRow);
}

export async function availableDomains(): Promise<DomainId[]> {
  const { data, error } = await supabase.from('questions').select('domain').eq('status', 'live');
  if (error) throw error;
  const counts = new Map<string, number>();
  for (const r of data ?? []) counts.set(r.domain, (counts.get(r.domain) ?? 0) + 1);
  return [...counts].filter(([, n]) => n >= MIN_LIVE_PER_DOMAIN).map(([d]) => d as DomainId);
}

export interface History {
  lastSection: Section | null;
  lastDomainBySection: Partial<Record<Section, DomainId>>;
  seen: Seen[];
  stats: DomainStats[];
  easyByDomain: Record<string, { attempts: number; correct: number }>;
}

export async function loadHistory(): Promise<History> {
  const [{ data: sessions }, { data: attempts }, { data: stats }] = await Promise.all([
    supabase.from('sessions').select('section, domain, started_at').order('started_at', { ascending: false }).limit(20),
    supabase.from('attempts').select('question_id, created_at, tier, correct, questions(domain)').order('created_at', { ascending: false }).limit(2000),
    supabase.from('domain_stats').select('domain, accuracy'),
  ]);
  const lastDomainBySection: Partial<Record<Section, DomainId>> = {};
  for (const s of sessions ?? []) {
    if (!lastDomainBySection[s.section as Section]) lastDomainBySection[s.section as Section] = s.domain as DomainId;
  }
  const easyByDomain: History['easyByDomain'] = {};
  for (const a of (attempts ?? []) as unknown as { tier: Tier; correct: boolean; questions: { domain: string } | null }[]) {
    if (a.tier !== 'Easy' || !a.questions) continue;
    const e = (easyByDomain[a.questions.domain] ??= { attempts: 0, correct: 0 });
    e.attempts++;
    if (a.correct) e.correct++;
  }
  return {
    lastSection: (sessions?.[0]?.section as Section) ?? null,
    lastDomainBySection,
    seen: (attempts ?? []).map((a) => ({ questionId: a.question_id, at: Date.parse(a.created_at) })),
    stats: (stats ?? []).map((s) => ({ domain: s.domain as DomainId, accuracy: s.accuracy === null ? null : Number(s.accuracy) })),
    easyByDomain,
  };
}

/** Starts the session on the server; returns its id, server start time, and the device-to-server clock offset. */
export async function startSession(section: Section, domain: DomainId) {
  const t0 = Date.now();
  const { data, error } = await supabase.rpc('start_session', { p_section: section, p_domain: domain });
  const t1 = Date.now();
  if (error) throw error;
  const serverStart = Date.parse(data.started_at);
  // Assume the server stamped the row halfway through the round trip.
  const offset = serverStart - (t0 + t1) / 2;
  return { id: data.id as string, startedAt: serverStart, offset };
}

export async function recordAttempt(a: {
  sessionId: string; questionId: string; response: string; correct: boolean; tier: Tier; seconds: number;
  isFollowUp: boolean; followUpOf: string | null;
}) {
  const { error } = await supabase.from('attempts').insert({
    session_id: a.sessionId, question_id: a.questionId, response: a.response, correct: a.correct, tier: a.tier,
    seconds: a.seconds, is_follow_up: a.isFollowUp, follow_up_of: a.followUpOf,
  });
  if (error) console.error('attempt not saved', error);
}

export async function finishSession(id: string, s: SessionSummary, note: string) {
  await supabase.from('sessions').update({
    ended_at: new Date().toISOString(), answered: s.answered, correct: s.correct, percent: s.percent,
    medium_hard_correct: s.mediumHardCorrect, end_note: note,
  }).eq('id', id);
}

/** End-screen note from the coach agent; null if it takes over 4 s or fails (caller uses the fallback). */
export async function coachNote(summary: SessionSummary, domainName: string): Promise<string | null> {
  try {
    const call = supabase.functions.invoke('coach', { body: { summary, domainName } });
    const timeout = new Promise<null>((r) => setTimeout(() => r(null), 4000));
    const res = await Promise.race([call, timeout]);
    if (!res || res.error || typeof res.data?.note !== 'string') return null;
    return res.data.note;
  } catch {
    return null;
  }
}

/** Parent review of a flagged question: keep it (live) or retire it. Only works on questions in review. */
export async function reviewQuestion(id: string, keep: boolean) {
  const { error } = await supabase.rpc('review_question', { p_id: id, p_keep: keep });
  if (error) console.error('review not saved', error);
}

/** Days (YYYY-MM-DD, local time) with at least one session since `since`, for the streak dots. */
export async function sessionDaysSince(since: Date): Promise<Set<string>> {
  const { data } = await supabase.from('sessions').select('started_at').gte('started_at', since.toISOString());
  return new Set((data ?? []).map((r) => localDay(new Date(r.started_at))));
}

export const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface ParentSession {
  started_at: string; ended_at: string | null; domain: string; answered: number | null; correct: number | null;
}
export interface ReviewRow { id: string; source_id: string; domain: string; skill: string; stem: string; review_note: string | null }

/** Everything the parent view needs, in one round of queries. */
export async function loadParent() {
  const since = new Date(Date.now() - 10 * 7 * 24 * 3600 * 1000).toISOString();
  const [s, a, r, n] = await Promise.all([
    supabase.from('sessions').select('started_at, ended_at, domain, answered, correct').gte('started_at', since).order('started_at', { ascending: false }),
    supabase.from('attempts').select('created_at, tier, correct, questions(section)').gte('created_at', since).limit(5000),
    supabase.from('questions').select('id, source_id, domain, skill, stem, review_note').eq('status', 'review').limit(50),
    supabase.from('weekly_notes').select('note').order('week_start', { ascending: false }).limit(1),
  ]);
  const attempts: EstimateAttempt[] = [];
  for (const x of (a.data ?? []) as unknown as { created_at: string; tier: Tier; correct: boolean; questions: { section: Section } | null }[]) {
    if (x.questions) attempts.push({ section: x.questions.section, tier: x.tier, correct: x.correct, at: Date.parse(x.created_at) });
  }
  return {
    sessions: (s.data ?? []) as ParentSession[],
    attempts,
    review: (r.data ?? []) as ReviewRow[],
    note: (n.data?.[0]?.note as string | undefined) ?? null,
  };
}
