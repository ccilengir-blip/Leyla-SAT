import { DOMAINS, Domain, DomainId, Section, Tier, TIERS, otherSection } from './taxonomy';
import type { Question } from './schema';

// ---------- Difficulty tiers ----------

/** Correct: up one tier. Miss: same tier. Two misses in a row: down one. */
export function nextTier(current: Tier, recentResults: boolean[]): Tier {
  const i = TIERS.indexOf(current);
  const last = recentResults.at(-1);
  if (last === undefined) return current;
  if (last) return TIERS[Math.min(i + 1, TIERS.length - 1)];
  const prev = recentResults.at(-2);
  if (prev === false) return TIERS[Math.max(i - 1, 0)];
  return current;
}

/** First question: Easy, or Medium once Easy accuracy in this domain is over 80% (min 5 tries). */
export function startingTier(easyAttempts: number, easyCorrect: number): Tier {
  return easyAttempts >= 5 && easyCorrect / easyAttempts > 0.8 ? 'Medium' : 'Easy';
}

// ---------- Session rotation ----------

export interface DomainStats {
  domain: DomainId;
  /** Accuracy on Medium and Hard over recent attempts, 0..1, or null if too few. */
  accuracy: number | null;
}

/**
 * Weight for each domain: prior weight (from PSAT) blended with recent results.
 * Low accuracy raises the weight, so weak domains come back more often.
 */
export function domainWeight(d: Domain, stats: DomainStats | undefined): number {
  if (!stats || stats.accuracy === null) return d.priorWeight;
  const need = 1.5 - stats.accuracy; // 0.5 (mastered) .. 1.5 (struggling)
  return 0.5 * d.priorWeight + 0.5 * need;
}

export interface RotationInput {
  lastSection: Section | null;
  /** Domain of the most recent session in each section. */
  lastDomainBySection: Partial<Record<Section, DomainId>>;
  /** Domains that have enough live questions to run a session. */
  available: DomainId[];
  stats: DomainStats[];
  /** Random number in [0,1); injected so tests are deterministic. */
  rand: number;
}

/**
 * Next session: always the other section from last time; within it, a weighted
 * draw that skips the domain used last time in that section (when another exists).
 */
export function pickNextDomain(input: RotationInput): DomainId {
  const preferred: Section = input.lastSection ? otherSection(input.lastSection) : 'MATH';
  for (const section of [preferred, otherSection(preferred)]) {
    let pool = DOMAINS.filter((d) => d.section === section && input.available.includes(d.id));
    if (pool.length === 0) continue;
    const lastHere = input.lastDomainBySection[section];
    if (pool.length > 1 && lastHere) pool = pool.filter((d) => d.id !== lastHere);
    const weights = pool.map((d) => domainWeight(d, input.stats.find((s) => s.domain === d.id)));
    const total = weights.reduce((a, b) => a + b, 0);
    let r = input.rand * total;
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r < 0) return pool[i].id;
    }
    return pool[pool.length - 1].id;
  }
  throw new Error('No domain has live questions yet');
}

// ---------- Question choice ----------

export interface Seen {
  questionId: string;
  at: number; // ms
}

const THIRTY_DAYS = 30 * 24 * 3600 * 1000;

/**
 * Pick a live question in the domain at the tier, favouring the skill seen least,
 * never one seen in the last 30 days (falls back to the oldest-seen if exhausted).
 */
export function pickQuestion(
  pool: Question[],
  opts: { domain: DomainId; tier: Tier; skill?: string; excludeIds: Set<string>; seen: Seen[]; now: number; rand: number },
): Question | null {
  const lastSeen = new Map<string, number>();
  for (const s of opts.seen) lastSeen.set(s.questionId, Math.max(lastSeen.get(s.questionId) ?? 0, s.at));
  const base = pool.filter(
    (q) => q.status === 'live' && q.domain === opts.domain && q.difficulty === opts.tier &&
      (!opts.skill || q.skill === opts.skill) && !opts.excludeIds.has(q.id),
  );
  if (base.length === 0) return null;
  const fresh = base.filter((q) => opts.now - (lastSeen.get(q.id) ?? 0) > THIRTY_DAYS);
  if (fresh.length === 0) {
    return [...base].sort((a, b) => (lastSeen.get(a.id) ?? 0) - (lastSeen.get(b.id) ?? 0))[0];
  }
  // Skill seen least in history goes first.
  const skillCount = new Map<string, number>();
  for (const s of opts.seen) {
    const q = pool.find((p) => p.id === s.questionId);
    if (q) skillCount.set(q.skill, (skillCount.get(q.skill) ?? 0) + 1);
  }
  const minCount = Math.min(...fresh.map((q) => skillCount.get(q.skill) ?? 0));
  const candidates = fresh.filter((q) => (skillCount.get(q.skill) ?? 0) === minCount);
  return candidates[Math.floor(opts.rand * candidates.length)] ?? candidates[0];
}

/** Follow-up after a miss: same skill, same tier, else one lower. Never the missed question. */
export function pickFollowUp(
  pool: Question[],
  missed: Question,
  opts: { excludeIds: Set<string>; seen: Seen[]; now: number; rand: number },
): Question | null {
  const exclude = new Set(opts.excludeIds).add(missed.id);
  const tiers: Tier[] = [missed.difficulty];
  const lower = TIERS[TIERS.indexOf(missed.difficulty) - 1];
  if (lower) tiers.push(lower);
  for (const tier of tiers) {
    const q = pickQuestion(pool, { ...opts, domain: missed.domain as DomainId, tier, skill: missed.skill, excludeIds: exclude });
    if (q) return q;
  }
  return null;
}

// ---------- What Home shows ----------

/**
 * The most likely sessions after `today`, for the "Up next" list on Home.
 * The real pick is a weighted draw, so this follows the same rules but takes the
 * heaviest domain each time instead of drawing.
 */
export function likelyUpcoming(input: Omit<RotationInput, 'rand'>, today: DomainId, count: number): DomainId[] {
  const out: DomainId[] = [];
  const byId = (id: DomainId) => DOMAINS.find((d) => d.id === id)!;
  let lastSection: Section = byId(today).section;
  const lastDomainBySection = { ...input.lastDomainBySection, [lastSection]: today };
  for (let i = 0; i < count; i++) {
    let next: DomainId | null = null;
    for (const section of [otherSection(lastSection), lastSection]) {
      let pool = DOMAINS.filter((d) => d.section === section && input.available.includes(d.id));
      if (pool.length === 0) continue;
      const lastHere = lastDomainBySection[section];
      if (pool.length > 1 && lastHere) pool = pool.filter((d) => d.id !== lastHere);
      const weight = (d: Domain) => domainWeight(d, input.stats.find((s) => s.domain === d.id));
      next = [...pool].sort((a, b) => weight(b) - weight(a))[0].id;
      break;
    }
    if (!next) break;
    out.push(next);
    lastSection = byId(next).section;
    lastDomainBySection[lastSection] = next;
  }
  return out;
}

/** A focus area is a domain the rotation favours because it is weak (PSAT or recent results). */
export const FOCUS_WEIGHT = 1.2;
export function isFocusArea(id: DomainId, stats: DomainStats[]): boolean {
  const d = DOMAINS.find((x) => x.id === id)!;
  return domainWeight(d, stats.find((s) => s.domain === id)) >= FOCUS_WEIGHT;
}
