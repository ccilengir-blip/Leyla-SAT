import { describe, expect, it } from 'vitest';
import { Handoff, HANDOFF_CONTRACT, ProductionReport, REPORT_CONTRACT } from '../src/engine/handoff';

// TEST FIXTURES ONLY: placeholders to exercise the contract, not SAT questions.
const prov = { sourceKey: 'cb-eqb-export', file: 'fixture.pdf', sha256: 'a'.repeat(64), url: null, retrievedAt: '2026-11-30T19:00:00.000Z' };
const item = (id: string, over: Record<string, unknown> = {}) => ({
  id: `cb-${id}`, source: 'college-board-eqb', sourceId: id, section: 'MATH', domain: 'algebra', skill: 'Linear functions',
  difficulty: 'Easy', passage: null, stem: 'fixture', figureUrl: null, choices: [{ id: 'A', text: 'a' }, { id: 'B', text: 'b' }],
  answer: ['A'], rationale: 'fixture', explanations: { B: 'fixture note.' }, explanationAudio: {}, diagram: null,
  status: 'live', reviewNote: null, provenance: prov,
  checks: { solverAnswer: 'A', solverConfident: true, keyMatch: true, reviewPass: true, reviewIssues: [] },
  ...over,
});
const handoff = (items: unknown[], live: number, review: number) => ({
  contract: HANDOFF_CONTRACT, batch: 'daily-2026-11-30-1', createdAt: '2026-11-30T19:30:00.000Z', producer: 'knowledge-layer',
  inputs: [prov], counts: { extracted: items.length, alreadyInDb: 0, live, review }, items,
});

describe('handoff contract', () => {
  it('accepts verified live items and review items', () => {
    const r = Handoff.safeParse(handoff([item('f1'), item('f2', { status: 'review', reviewNote: 'unsure' })], 1, 1));
    expect(r.success).toBe(true);
  });
  it('rejects a live item whose blind solve did not match the key', () => {
    const bad = item('f1', { checks: { solverAnswer: 'B', solverConfident: true, keyMatch: false, reviewPass: true, reviewIssues: [] } });
    expect(Handoff.safeParse(handoff([bad], 1, 0)).success).toBe(false);
  });
  it('rejects a live item that failed review or has no notes', () => {
    const failed = item('f1', { checks: { solverAnswer: 'A', solverConfident: true, keyMatch: true, reviewPass: false, reviewIssues: ['x'] } });
    expect(Handoff.safeParse(handoff([failed], 1, 0)).success).toBe(false);
    expect(Handoff.safeParse(handoff([item('f2', { explanations: {} })], 1, 0)).success).toBe(false);
  });
  it('rejects duplicates, unknown sources and wrong counts', () => {
    expect(Handoff.safeParse(handoff([item('f1'), item('f1')], 2, 0)).success).toBe(false);
    expect(Handoff.safeParse(handoff([item('f1', { provenance: { ...prov, sourceKey: 'some-site' } })], 1, 0)).success).toBe(false);
    expect(Handoff.safeParse(handoff([item('f1')], 0, 1)).success).toBe(false);
  });
  it('rejects a different contract version', () => {
    expect(Handoff.safeParse({ ...handoff([item('f1')], 1, 0), contract: 'leyla-sat/handoff@0' }).success).toBe(false);
  });
});

describe('production report', () => {
  it('parses a normal report', () => {
    expect(ProductionReport.safeParse({
      contract: REPORT_CONTRACT, batch: 'daily-2026-11-30-1', finishedAt: '2026-11-30T20:00:00.000Z', accepted: true,
      upserted: { live: 1, review: 1 }, audio: { recorded: 1, deferred: 0, creditsSpent: 0.9, balanceAfter: 900 }, errors: [],
    }).success).toBe(true);
  });
});
