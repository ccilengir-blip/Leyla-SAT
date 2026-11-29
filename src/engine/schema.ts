import { z } from 'zod';
import { DOMAINS } from './taxonomy';

const domainIds = DOMAINS.map((d) => d.id) as [string, ...string[]];

/** Diagram specs: the only visuals the app draws. Every number comes from the question itself. */
export const DiagramSpec = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('graph'),
    // y = m x + b lines and y = a(x-h)^2 + k parabolas, drawn on one grid.
    curves: z.array(
      z.union([
        z.object({ type: z.literal('line'), m: z.number(), b: z.number(), label: z.string().optional() }),
        z.object({ type: z.literal('parabola'), a: z.number(), h: z.number(), k: z.number(), label: z.string().optional() }),
      ]),
    ).min(1).max(3),
    points: z.array(z.object({ x: z.number(), y: z.number(), label: z.string().optional() })).max(4).default([]),
    xRange: z.tuple([z.number(), z.number()]),
    yRange: z.tuple([z.number(), z.number()]),
  }),
  z.object({
    kind: z.literal('number-line'),
    min: z.number(),
    max: z.number(),
    // A ray or segment: open/closed endpoints, as in an inequality solution.
    from: z.number().nullable(),
    to: z.number().nullable(),
    fromClosed: z.boolean(),
    toClosed: z.boolean(),
    label: z.string().optional(),
  }),
  z.object({
    kind: z.literal('passage-highlight'),
    // Sentences of the passage; the highlighted ones carry the evidence.
    sentences: z.array(z.string()).min(1),
    highlight: z.array(z.number().int().nonnegative()),
    callout: z.string().max(140),
  }),
  z.object({
    kind: z.literal('steps'),
    // Worked steps, revealed one at a time (KaTeX allowed between $...$).
    steps: z.array(z.string().max(160)).min(1).max(5),
  }),
]);
export type DiagramSpec = z.infer<typeof DiagramSpec>;

export const Choice = z.object({ id: z.string(), text: z.string() });

export const Question = z.object({
  id: z.string(), // our id
  source: z.literal('college-board-eqb'),
  sourceId: z.string().min(1), // College Board question ID, shown with attribution
  section: z.enum(['RW', 'MATH']),
  domain: z.enum(domainIds),
  skill: z.string().min(1),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']),
  passage: z.string().nullable().default(null),
  stem: z.string().min(1),
  figureUrl: z.string().nullable().default(null),
  // Multiple choice has choices; student-produced response (grid-in) has none.
  choices: z.array(Choice).default([]),
  // For multiple choice: the choice id. For grid-in: accepted values as strings.
  answer: z.array(z.string()).min(1),
  rationale: z.string().min(1), // official College Board rationale, verbatim
  explanations: z.record(z.string(), z.string().max(400)).default({}), // per wrong choice id, or "default"
  diagram: DiagramSpec.nullable().default(null),
  // Julian's voice-over per explanation key, made from toSpokenScript(note). `v` is VOICE_VERSION.
  explanationAudio: z.record(z.string(), z.object({ url: z.string().url(), v: z.number().int() })).default({}),
  status: z.enum(['draft', 'verified', 'live', 'retired', 'review']),
});
export type Question = z.infer<typeof Question>;

/** True if a submitted response matches the official key. */
export function isCorrect(q: Pick<Question, 'answer' | 'choices'>, response: string): boolean {
  const r = response.trim();
  if (q.choices.length > 0) return q.answer.includes(r);
  // Grid-in: compare numerically when possible (e.g. "0.5" == "1/2").
  const num = parseNumber(r);
  return q.answer.some((a) => {
    const an = parseNumber(a);
    return an !== null && num !== null ? Math.abs(an - num) < 1e-9 : a.trim() === r;
  });
}

export function parseNumber(s: string): number | null {
  const t = s.trim();
  const frac = /^(-?\d+)\/(\d+)$/.exec(t);
  if (frac) return Number(frac[2]) === 0 ? null : Number(frac[1]) / Number(frac[2]);
  if (/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return Number(t);
  return null;
}
