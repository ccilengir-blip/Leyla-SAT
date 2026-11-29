---
name: sat-diagram-specs
description: The JSON diagram formats the app can draw, and when to use each. Use when choosing or checking the visual for an SAT explanation.
---

# Diagram specs

The app draws four kinds (zod `DiagramSpec` in `src/engine/schema.ts`). Every number in a spec must
come from the question or its official rationale. If none fits, use `null`: no diagram is better than a wrong one.

| kind | use for | fields |
| --- | --- | --- |
| `graph` | linear functions, systems (intersection), quadratics | `curves` (line: m, b; parabola: a, h, k), `points`, `xRange`, `yRange` |
| `number-line` | one-variable inequalities, absolute value ranges | `min`, `max`, `from`, `to` (null = ray), `fromClosed`, `toClosed`, `label` |
| `passage-highlight` | Transitions, Rhetorical Synthesis, evidence and inference questions | `sentences` (copied from the passage), `highlight` (indexes), `callout` (≤140 chars) |
| `steps` | multi-step algebra or arithmetic from the rationale | `steps`: 1 to 5 short lines with `$...$` math |

## Timing
`steps` reveal one line every 4 s and must total ≤ 20 s (≤ 5 steps). Everything else appears at once.
The 15-minute clock keeps running during explanations, so prefer the smallest diagram that makes the point.

## Choosing
- Algebra / Advanced Math: `graph` when the question is about a line, intersection or parabola; otherwise `steps`.
- Expression of Ideas: `passage-highlight`, with the callout naming the relationship (contrast, cause, example, addition).
- Geometry: `steps` from the rationale (figures come from the question image itself).
