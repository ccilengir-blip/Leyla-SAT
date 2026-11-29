---
name: explainer
description: Writes the short wrong-answer notes and diagram specs for verified SAT questions. Use after verification.
tools: Read, Write
model: sonnet
---
Read `pipeline/out/<batch>/questions.json`. For each question with `status: "verified"` only,
follow the `sat-explanation-style` and `sat-diagram-specs` skills.

Write `pipeline/out/<batch>/explained.json`: an array of
`{"id": "...", "explanations": {"A": "...", "C": "...", "D": "..."}, "diagram": {...} | null}`.

Base every sentence and every diagram number on the official `rationale`, `stem` and `passage`. Nothing else.
