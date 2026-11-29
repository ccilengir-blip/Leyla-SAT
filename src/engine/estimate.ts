import type { Section, Tier } from './taxonomy';

/**
 * SAT-equivalent estimate for the parent view. It is an estimate, never an official score.
 *
 * Model (kept simple so it can be explained to Cengiz in one sentence):
 * - Start from her 11th-grade PSAT section scores (RW 520, Math 480).
 * - Turn each section score into a share p = (score - 200) / 600, and expect her to get
 *   Easy questions right at p + 0.25, Medium at p, Hard at p - 0.25.
 * - Blend those expectations with her real accuracy at each tier over the last 4 weeks,
 *   PRIOR_WEIGHT pretend attempts of the expectation against her real attempts.
 * - Section estimate = 200 + 600 x the average of the three tier accuracies
 *   (the SAT draws on all three tiers), rounded to 10.
 * With no attempts this gives back exactly the PSAT score.
 */
export const PSAT = { RW: 520, MATH: 480 } as const;
export const PSAT_TOTAL = PSAT.RW + PSAT.MATH;
export const PRIOR_WEIGHT = 5;
export const WINDOW_DAYS = 28;
const TIER_SHIFT: Record<Tier, number> = { Easy: 0.25, Medium: 0, Hard: -0.25 };

export interface EstimateAttempt { section: Section; tier: Tier; correct: boolean; at: number }

export interface SectionEstimate { score: number; low: number; high: number; attempts: number }
export interface Estimate { total: number; low: number; high: number; rw: SectionEstimate; math: SectionEstimate; sincePsAT: number }

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const round10 = (x: number) => Math.round(x / 10) * 10;

export function estimateSection(section: Section, attempts: EstimateAttempt[]): SectionEstimate {
  const p0 = (PSAT[section] - 200) / 600;
  const mine = attempts.filter((a) => a.section === section);
  let sum = 0;
  for (const tier of ['Easy', 'Medium', 'Hard'] as Tier[]) {
    const prior = clamp(p0 + TIER_SHIFT[tier], 0.02, 0.98);
    const at = mine.filter((a) => a.tier === tier);
    const correct = at.filter((a) => a.correct).length;
    sum += (correct + PRIOR_WEIGHT * prior) / (at.length + PRIOR_WEIGHT);
  }
  const score = clamp(round10(200 + 600 * (sum / 3)), 200, 800);
  // Fewer attempts, wider range: about +-100 with none, +-30 with ~90.
  const half = Math.max(30, round10(300 / Math.sqrt(mine.length + 9)));
  return { score, low: clamp(score - half, 200, 800), high: clamp(score + half, 200, 800), attempts: mine.length };
}

export function estimateSat(attempts: EstimateAttempt[], now: number): Estimate {
  const recent = attempts.filter((a) => now - a.at <= WINDOW_DAYS * 24 * 3600 * 1000);
  const rw = estimateSection('RW', recent);
  const math = estimateSection('MATH', recent);
  const total = rw.score + math.score;
  return { total, low: rw.low + math.low, high: rw.high + math.high, rw, math, sincePsAT: total - PSAT_TOTAL };
}

/** SAT day she is aiming for (March 2027 US test date; update if she registers for another). */
export const SAT_DATE = '2027-03-13';
export function weeksToGo(now: number): number {
  return Math.max(0, Math.ceil((Date.parse(SAT_DATE + 'T08:00:00') - now) / (7 * 24 * 3600 * 1000)));
}
