---
name: sat-question-schema
description: The question record format, SAT domains and skills, and validation rules for Leyla's app. Use whenever reading, writing, importing or checking SAT question records.
---

# SAT question records

The source of truth for the shape is `src/engine/schema.ts` (zod `Question`) and the taxonomy is
`src/engine/taxonomy.ts`. Read both before writing records.

## Record fields
- `id`: `cb-<sourceId>` · `source`: always `college-board-eqb` · `sourceId`: the College Board Question ID printed in the export
- `section`: `RW` or `MATH` · `domain`: a domain id from taxonomy.ts · `skill`: exactly one of that domain's skill names
- `difficulty`: `Easy`, `Medium` or `Hard`, exactly as the export labels it
- `passage`: the passage text or `null` · `stem`: the question text · `figureUrl`: path of a cropped figure image or `null`
- `choices`: `[{id:"A",text:"..."}, ...]`; empty for student-produced response (grid-in) questions
- `answer`: the official key: `["B"]`, or all accepted grid-in values (`["1/2", ".5"]`)
- `rationale`: the official rationale, **verbatim**
- `explanations`: `{}` at import (the explainer fills it) · `diagram`: `null` at import · `status`: `draft` at import

## Rules
- Copy text exactly. Use `$...$` around math so KaTeX renders it (e.g. `$3x + 5 = 20$`). Do not simplify or reword.
- If any field is unreadable, set `status: "review"` and say what's missing; never fill a gap by guessing.
- Domain ids: information-and-ideas, craft-and-structure, expression-of-ideas, standard-english-conventions,
  algebra, advanced-math, problem-solving-and-data-analysis, geometry-and-trigonometry.
- After writing, run `npx tsx pipeline/steps.ts validate <batch>` and fix every reported problem.
