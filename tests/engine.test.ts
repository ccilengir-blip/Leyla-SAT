import { describe, expect, it } from 'vitest';
import { nextTier, startingTier, pickNextDomain, pickFollowUp, pickQuestion } from '../src/engine/rules';
import {
  SESSION_MS, GRACE_CAP_MS, NO_NEW_QUESTION_MS, tick, startExplanation, dismissExplanation, setAudioPlaying,
  canStartQuestion, ClockState, formatRemaining,
} from '../src/engine/clock';
import { summarize, fallbackNote } from '../src/engine/scoring';
import { isCorrect, parseNumber, Question } from '../src/engine/schema';

// TEST FIXTURES ONLY. These are placeholders to exercise the rules; they are not SAT questions
// and are never loaded into the app.
const fixture = (id: string, over: Partial<Question> = {}): Question => ({
  id, source: 'college-board-eqb', sourceId: `fixture-${id}`, section: 'MATH', domain: 'algebra',
  skill: 'Linear functions', difficulty: 'Easy', passage: null, stem: 'fixture', figureUrl: null,
  choices: [{ id: 'A', text: 'a' }, { id: 'B', text: 'b' }], answer: ['A'], rationale: 'fixture',
  explanations: {}, explanationAudio: {}, diagram: null, status: 'live', ...over,
});

describe('tiers', () => {
  it('moves up after a correct answer, caps at Hard', () => {
    expect(nextTier('Easy', [true])).toBe('Medium');
    expect(nextTier('Medium', [true])).toBe('Hard');
    expect(nextTier('Hard', [true])).toBe('Hard');
  });
  it('stays after one miss, drops after two in a row, floors at Easy', () => {
    expect(nextTier('Medium', [true, false])).toBe('Medium');
    expect(nextTier('Medium', [false, false])).toBe('Easy');
    expect(nextTier('Easy', [false, false])).toBe('Easy');
  });
  it('starts at Medium only after strong Easy results', () => {
    expect(startingTier(4, 4)).toBe('Easy');
    expect(startingTier(10, 9)).toBe('Medium');
    expect(startingTier(10, 8)).toBe('Easy');
  });
});

describe('rotation', () => {
  const all = ['information-and-ideas', 'craft-and-structure', 'expression-of-ideas', 'standard-english-conventions',
    'algebra', 'advanced-math', 'problem-solving-and-data-analysis', 'geometry-and-trigonometry'] as const;

  it('always switches section from the last session', () => {
    for (let r = 0; r < 1; r += 0.05) {
      const d = pickNextDomain({ lastSection: 'MATH', lastDomainBySection: {}, available: [...all], stats: [], rand: r });
      expect(['information-and-ideas', 'craft-and-structure', 'expression-of-ideas', 'standard-english-conventions']).toContain(d);
    }
  });
  it('never repeats the last domain of that section when another exists', () => {
    for (let r = 0; r < 1; r += 0.05) {
      const d = pickNextDomain({ lastSection: 'RW', lastDomainBySection: { MATH: 'algebra' }, available: [...all], stats: [], rand: r });
      expect(d).not.toBe('algebra');
    }
  });
  it('favours weak domains', () => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < 1000; i++) {
      const d = pickNextDomain({ lastSection: 'RW', lastDomainBySection: {}, available: [...all], stats: [], rand: i / 1000 });
      counts[d] = (counts[d] ?? 0) + 1;
    }
    expect(counts['algebra']).toBeGreaterThan(counts['geometry-and-trigonometry']);
  });
  it('with one domain per section (launch week) it alternates the two', () => {
    const avail = ['algebra', 'expression-of-ideas'] as ('algebra' | 'expression-of-ideas')[];
    expect(pickNextDomain({ lastSection: 'MATH', lastDomainBySection: { MATH: 'algebra' }, available: avail, stats: [], rand: 0.5 })).toBe('expression-of-ideas');
    expect(pickNextDomain({ lastSection: 'RW', lastDomainBySection: { RW: 'expression-of-ideas' }, available: avail, stats: [], rand: 0.5 })).toBe('algebra');
  });
});

describe('question choice', () => {
  const pool = [
    fixture('e1'), fixture('e2', { skill: 'Linear inequalities in one or two variables' }),
    fixture('m1', { difficulty: 'Medium' }), fixture('d1', { status: 'review' }),
  ];
  it('never serves a question that is not live', () => {
    for (let r = 0; r < 1; r += 0.1) {
      const q = pickQuestion(pool, { domain: 'algebra', tier: 'Easy', excludeIds: new Set(), seen: [], now: 0, rand: r });
      expect(q?.status).toBe('live');
    }
  });
  it('follow-up uses the same skill, never the missed question, and can drop one tier', () => {
    const missed = fixture('m2', { difficulty: 'Medium' });
    const p = [...pool, missed];
    const f = pickFollowUp(p, missed, { excludeIds: new Set(), seen: [], now: 0, rand: 0 });
    expect(f?.id).toBe('m1');
    const f2 = pickFollowUp(p, missed, { excludeIds: new Set(['m1']), seen: [], now: 0, rand: 0 });
    expect(f2?.id).toBe('e1');
  });
});

describe('15-minute hard stop', () => {
  const start = 1_000_000;
  const base: ClockState = { startedAt: start, phase: { kind: 'question', questionId: 'q' } };

  it('runs through explanations: the clock never pauses', () => {
    let s = startExplanation(base, 'q', start + 60_000, 10_000);
    s = dismissExplanation(s, start + 75_000);
    expect(s.phase.kind).toBe('explanation');
    expect(tick(s, start + SESSION_MS - 1).phase.kind).not.toBe('frozen');
  });
  it('freezes at once if a question is open at 0:00', () => {
    expect(tick(base, start + SESSION_MS).phase.kind).toBe('frozen');
  });
  it('lets a playing explanation finish, then freezes', () => {
    const s = startExplanation(base, 'q', start + SESSION_MS - 5_000, 20_000); // reveal ends 15 s after 0:00
    expect(tick(s, start + SESSION_MS + 10_000).phase.kind).toBe('explanation');
    expect(tick(s, start + SESSION_MS + 15_000).phase.kind).toBe('frozen');
  });
  it('lets the voice-over finish after 0:00, then freezes', () => {
    let s = startExplanation(base, 'q', start + SESSION_MS - 5_000, 3_000); // reveal done before 0:00
    s = setAudioPlaying(s, true, start + SESSION_MS - 5_000);
    expect(tick(s, start + SESSION_MS + 8_000).phase.kind).toBe('explanation');
    expect(setAudioPlaying(s, false, start + SESSION_MS + 9_000).phase.kind).toBe('frozen');
  });
  it('voice-over ending before 0:00 does not freeze', () => {
    let s = startExplanation(base, 'q', start + 60_000, 3_000);
    s = setAudioPlaying(s, true, start + 60_000);
    expect(setAudioPlaying(s, false, start + 80_000).phase.kind).toBe('explanation');
  });
  it('safety cap freezes even while the voice-over plays', () => {
    let s = startExplanation(base, 'q', start + SESSION_MS - 5_000, 3_000);
    s = setAudioPlaying(s, true, start + SESSION_MS - 5_000);
    expect(tick(s, start + SESSION_MS + GRACE_CAP_MS).phase.kind).toBe('frozen');
  });
  it('freezes when she taps Got it after 0:00', () => {
    const s = startExplanation(base, 'q', start + SESSION_MS - 5_000, 20_000);
    expect(dismissExplanation(s, start + SESSION_MS + 2_000).phase.kind).toBe('frozen');
  });
  it('safety cap freezes 60 s after 0:00 at the latest', () => {
    const s = { ...base, phase: { kind: 'explanation' as const, questionId: 'q', revealEndsAt: Infinity, dismissed: false } };
    expect(tick(s, start + SESSION_MS + GRACE_CAP_MS).phase.kind).toBe('frozen');
  });
  it('starts no new question in the last 20 s', () => {
    expect(canStartQuestion(base, start + SESSION_MS - NO_NEW_QUESTION_MS - 1)).toBe(true);
    expect(canStartQuestion(base, start + SESSION_MS - NO_NEW_QUESTION_MS)).toBe(false);
  });
  it('formats the countdown', () => {
    expect(formatRemaining(SESSION_MS)).toBe('15:00');
    expect(formatRemaining(61_000)).toBe('1:01');
  });
});

describe('scoring', () => {
  it('counts only answered questions and Medium/Hard wins', () => {
    const s = summarize([
      { questionId: 'a', skill: 's', tier: 'Easy', correct: true, seconds: 30, isFollowUp: false },
      { questionId: 'b', skill: 's', tier: 'Medium', correct: false, seconds: 50, isFollowUp: false },
      { questionId: 'c', skill: 's', tier: 'Medium', correct: true, seconds: 40, isFollowUp: true },
    ]);
    expect(s).toMatchObject({ answered: 3, correct: 2, percent: 67, mediumHardCorrect: 1, followUpsCorrect: 1 });
    expect(fallbackNote(s, 'Algebra')).toContain('2 of 3 right in Algebra');
  });
});

describe('answer checking', () => {
  it('handles choices and grid-in values', () => {
    expect(isCorrect({ answer: ['B'], choices: [{ id: 'A', text: '' }, { id: 'B', text: '' }] }, 'B')).toBe(true);
    expect(isCorrect({ answer: ['1/2', '.5'], choices: [] }, '0.5')).toBe(true);
    expect(isCorrect({ answer: ['3'], choices: [] }, '4')).toBe(false);
    expect(parseNumber('1/0')).toBeNull();
  });
});
