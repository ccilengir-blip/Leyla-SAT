import { describe, expect, it } from 'vitest';
import { estimateSat, PSAT_TOTAL, EstimateAttempt } from '../src/engine/estimate';
import { likelyUpcoming, isFocusArea } from '../src/engine/rules';

const now = Date.parse('2026-11-29T12:00:00Z');
const many = (n: number, over: Partial<EstimateAttempt>): EstimateAttempt[] =>
  Array.from({ length: n }, () => ({ section: 'MATH', tier: 'Medium', correct: true, at: now, ...over }));

describe('SAT-equivalent estimate', () => {
  it('gives back the PSAT score with no attempts', () => {
    const e = estimateSat([], now);
    expect(e.total).toBe(PSAT_TOTAL);
    expect(e.sincePsAT).toBe(0);
    expect(e.low).toBeLessThan(e.total);
    expect(e.high).toBeGreaterThan(e.total);
  });
  it('rises with strong Medium and Hard results and falls with misses', () => {
    const up = estimateSat([...many(30, { tier: 'Medium' }), ...many(30, { tier: 'Hard' })], now);
    const down = estimateSat([...many(30, { tier: 'Easy', correct: false }), ...many(30, { tier: 'Medium', correct: false })], now);
    expect(up.math.score).toBeGreaterThan(480);
    expect(down.math.score).toBeLessThan(480);
    expect(up.rw.score).toBe(520);
  });
  it('ignores attempts older than 4 weeks and narrows the range with more data', () => {
    const old = estimateSat(many(50, { tier: 'Hard', at: now - 40 * 24 * 3600 * 1000 }), now);
    expect(old.total).toBe(PSAT_TOTAL);
    const lots = estimateSat(many(90, {}), now);
    expect(lots.math.high - lots.math.low).toBeLessThan(old.math.high - old.math.low);
  });
  it('stays on the 200 to 800 scale', () => {
    const e = estimateSat([...many(200, { tier: 'Hard' }), ...many(200, { tier: 'Easy' }), ...many(200, {})], now);
    expect(e.math.score).toBeLessThanOrEqual(800);
    expect(e.math.high).toBeLessThanOrEqual(800);
  });
});

describe('home helpers', () => {
  const all = ['information-and-ideas', 'craft-and-structure', 'expression-of-ideas', 'standard-english-conventions',
    'algebra', 'advanced-math', 'problem-solving-and-data-analysis', 'geometry-and-trigonometry'] as const;
  it('lists upcoming sessions alternating sections and never repeating back to back', () => {
    const next = likelyUpcoming({ lastSection: 'RW', lastDomainBySection: { RW: 'craft-and-structure' }, available: [...all], stats: [] }, 'algebra', 2);
    expect(next).toEqual(['expression-of-ideas', 'advanced-math']);
  });
  it('marks the weak PSAT domains as focus areas', () => {
    expect(isFocusArea('algebra', [])).toBe(true);
    expect(isFocusArea('geometry-and-trigonometry', [])).toBe(false);
  });
});
