/**
 * Agent contracts for the daily pipeline (knowledge layer -> production layer).
 *
 *   Knowledge layer  writes pipeline/out/<batch>/handoff.json   (contract HANDOFF_CONTRACT)
 *   Production layer writes pipeline/out/<batch>/report.json    (contract REPORT_CONTRACT)
 *
 * Code checks both (`steps.ts handoff` and `steps.ts check-handoff`); agents never decide on
 * their own that a question is live. Bump the contract version on any breaking change and
 * update .claude/skills/question-handoff-contract/SKILL.md in the same commit.
 */
import { z } from 'zod';
import { Question } from './schema';

export const HANDOFF_CONTRACT = 'leyla-sat/handoff@1';
export const REPORT_CONTRACT = 'leyla-sat/production-report@1';

/**
 * Where questions may come from. Only `approved` sources are read by the knowledge layer.
 * Cengiz approves a source; an agent never flips `approved` on its own.
 */
export const SOURCES = {
  // College Board Educator Question Bank PDFs exported with the bank's own Export button by a
  // person, then dropped into the project files. Never fetched from College Board sites.
  'cb-eqb-export': {
    approved: true,
    questionSource: 'college-board-eqb',
    access: 'inbox',
    license: 'College Board terms: personal, non-commercial use; no scraping (legal terms s.8)',
    attribution: 'Question © College Board, SAT Suite Question Bank',
  },
} as const satisfies Record<string, {
  approved: boolean;
  questionSource: Question['source'];
  access: 'inbox' | 'web';
  license: string;
  attribution: string;
}>;
export type SourceKey = keyof typeof SOURCES;
const sourceKeys = Object.keys(SOURCES) as [SourceKey, ...SourceKey[]];

/** Where one item came from: the exact file or page, so anyone can trace it back. */
export const Provenance = z.object({
  sourceKey: z.enum(sourceKeys),
  // For inbox files: the file name and its sha256. For web pages: the page URL.
  file: z.string().nullable(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  url: z.string().url().nullable(),
  retrievedAt: z.string().datetime(),
});
export type Provenance = z.infer<typeof Provenance>;

/** The two independent checks every item went through, as recorded by code. */
export const Checks = z.object({
  // 1. Solved blind (no key, no rationale) by the solver agent; code compared with the key.
  solverAnswer: z.string().nullable(),
  solverConfident: z.boolean(),
  keyMatch: z.boolean(),
  // 2. Explanation notes and diagram reviewed against the official rationale by the reviewer agent.
  reviewPass: z.boolean(),
  reviewIssues: z.array(z.string()),
});

export const HandoffItem = Question.extend({
  status: z.enum(['live', 'review']),
  reviewNote: z.string().nullable(),
  provenance: Provenance,
  checks: Checks,
}).superRefine((q, ctx) => {
  if (q.status !== 'live') return;
  const why: string[] = [];
  if (!q.checks.keyMatch || !q.checks.solverConfident) why.push('blind solve did not match the key');
  if (!q.checks.reviewPass) why.push('review did not pass');
  if (Object.keys(q.explanations).length === 0) why.push('no explanation notes');
  if (why.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['status'], message: `live but ${why.join(', ')}` });
});
export type HandoffItem = z.infer<typeof HandoffItem>;

export const Handoff = z.object({
  contract: z.literal(HANDOFF_CONTRACT),
  batch: z.string().regex(/^[a-z0-9-]+$/),
  createdAt: z.string().datetime(),
  producer: z.literal('knowledge-layer'),
  // Source files or pages read in this run, including ones that yielded nothing new.
  inputs: z.array(Provenance),
  counts: z.object({
    extracted: z.number().int().nonnegative(),
    alreadyInDb: z.number().int().nonnegative(),
    live: z.number().int().nonnegative(),
    review: z.number().int().nonnegative(),
  }),
  items: z.array(HandoffItem),
}).superRefine((h, ctx) => {
  const seen = new Set<string>();
  h.items.forEach((q, i) => {
    if (seen.has(q.sourceId)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['items', i, 'sourceId'], message: 'duplicate sourceId' });
    seen.add(q.sourceId);
    const src = SOURCES[q.provenance.sourceKey];
    if (!src.approved) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['items', i], message: `source ${q.provenance.sourceKey} is not approved` });
    if (src.questionSource !== q.source) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['items', i, 'source'], message: 'source does not match provenance' });
  });
  const live = h.items.filter((q) => q.status === 'live').length;
  if (h.counts.live !== live || h.counts.review !== h.items.length - live) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['counts'], message: 'counts do not match items' });
  }
});
export type Handoff = z.infer<typeof Handoff>;

/** What the production layer did with a handoff. Stored in public.question_handoffs.report. */
export const ProductionReport = z.object({
  contract: z.literal(REPORT_CONTRACT),
  batch: z.string(),
  finishedAt: z.string().datetime(),
  accepted: z.boolean(), // false when the handoff failed check-handoff; nothing was written
  upserted: z.object({ live: z.number().int(), review: z.number().int() }),
  audio: z.object({
    recorded: z.number().int(), // notes that got Julian's voice-over this run
    deferred: z.number().int(), // notes left for a later run (daily credit cap reached)
    creditsSpent: z.number(),
    balanceAfter: z.number().nullable(),
  }),
  errors: z.array(z.string()),
});
export type ProductionReport = z.infer<typeof ProductionReport>;
