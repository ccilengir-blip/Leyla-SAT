import type { Tier } from './taxonomy';

export interface Attempt {
  questionId: string;
  skill: string;
  tier: Tier;
  correct: boolean;
  seconds: number;
  isFollowUp: boolean;
}

export interface SessionSummary {
  answered: number;
  correct: number;
  percent: number; // 0..100, of answered questions only
  mediumHardCorrect: number;
  hardCorrect: number;
  followUpsCorrect: number;
  followUps: number;
}

/** Unanswered questions at 0:00 are never in `attempts`, so they don't count against her. */
export function summarize(attempts: Attempt[]): SessionSummary {
  const answered = attempts.length;
  const correct = attempts.filter((a) => a.correct).length;
  return {
    answered,
    correct,
    percent: answered === 0 ? 0 : Math.round((100 * correct) / answered),
    mediumHardCorrect: attempts.filter((a) => a.correct && a.tier !== 'Easy').length,
    hardCorrect: attempts.filter((a) => a.correct && a.tier === 'Hard').length,
    followUps: attempts.filter((a) => a.isFollowUp).length,
    followUpsCorrect: attempts.filter((a) => a.isFollowUp && a.correct).length,
  };
}

/** Used if the coach call fails or she is offline: built only from real numbers. */
export function fallbackNote(s: SessionSummary, domainName: string): string {
  if (s.answered === 0) return `You showed up for ${domainName} today. That counts. See you next session.`;
  const parts = [`${s.correct} of ${s.answered} right in ${domainName}.`];
  if (s.hardCorrect > 0) parts.push(`${s.hardCorrect} at Hard level. That's real progress.`);
  else if (s.mediumHardCorrect > 0) parts.push(`${s.mediumHardCorrect} at Medium or Hard. Keep climbing.`);
  else if (s.followUpsCorrect > 0) parts.push(`You fixed ${s.followUpsCorrect} mistake${s.followUpsCorrect > 1 ? 's' : ''} on the follow-up. That's how it sticks.`);
  else parts.push('Every question you work through builds the skill. Well done for putting in the time.');
  return parts.join(' ');
}
