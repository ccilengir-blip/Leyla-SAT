/**
 * The 15-minute hard stop.
 *
 * Rules (approved Nov 29, 2026):
 * - One clock from the first question; nothing pauses it.
 * - 0:00 during an open question: freeze at once; that question is not counted.
 * - 0:00 during an explanation: let it finish (its reveal ends and Julian's voice-over
 *   has stopped, or she taps Got it), then freeze. Safety cap: freeze 60 s after 0:00 regardless.
 * - No new question starts in the last 20 s.
 */
export const SESSION_MS = 15 * 60 * 1000;
export const NO_NEW_QUESTION_MS = 20 * 1000;
export const GRACE_CAP_MS = 60 * 1000;
export const MAX_REVEAL_MS = 20 * 1000;

export type Phase =
  | { kind: 'question'; questionId: string }
  | { kind: 'explanation'; questionId: string; revealEndsAt: number; dismissed: boolean; audioPlaying?: boolean }
  | { kind: 'waiting' } // between steps, or in the last 20 s
  | { kind: 'frozen'; at: number };

export interface ClockState {
  startedAt: number; // server time, ms
  phase: Phase;
}

export const deadlineOf = (s: ClockState) => s.startedAt + SESSION_MS;

export function remainingMs(s: ClockState, now: number): number {
  return Math.max(0, deadlineOf(s) - now);
}

/** May a new question (including a follow-up) start now? */
export function canStartQuestion(s: ClockState, now: number): boolean {
  return s.phase.kind !== 'frozen' && remainingMs(s, now) > NO_NEW_QUESTION_MS;
}

/** Evaluate the clock at `now`; returns the state, frozen if the stop has been reached. */
export function tick(s: ClockState, now: number): ClockState {
  if (s.phase.kind === 'frozen') return s;
  const deadline = deadlineOf(s);
  if (now < deadline) return s;
  const p = s.phase;
  if (p.kind === 'explanation') {
    const finished = p.dismissed || (now >= p.revealEndsAt && !p.audioPlaying);
    const capped = now >= deadline + GRACE_CAP_MS;
    if (!finished && !capped) return s; // let it finish
    return { ...s, phase: { kind: 'frozen', at: now } };
  }
  return { ...s, phase: { kind: 'frozen', at: now } };
}

/** Explanation starts: its step reveal is capped at 20 s. */
export function startExplanation(s: ClockState, questionId: string, now: number, revealMs: number): ClockState {
  return { ...s, phase: { kind: 'explanation', questionId, revealEndsAt: now + Math.min(revealMs, MAX_REVEAL_MS), dismissed: false } };
}

/** Records that the voice-over started or stopped (ended, failed, or was paused); does not tick. */
export function withAudio(s: ClockState, playing: boolean): ClockState {
  if (s.phase.kind !== 'explanation') return s;
  return { ...s, phase: { ...s.phase, audioPlaying: playing } };
}

/** The voice-over started or stopped, evaluated at `now`. */
export function setAudioPlaying(s: ClockState, playing: boolean, now: number): ClockState {
  return tick(withAudio(s, playing), now);
}

export function dismissExplanation(s: ClockState, now: number): ClockState {
  if (s.phase.kind !== 'explanation') return s;
  return tick({ ...s, phase: { ...s.phase, dismissed: true } }, now);
}

export function formatRemaining(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
}
