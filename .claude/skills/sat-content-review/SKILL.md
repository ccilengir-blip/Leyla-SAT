---
name: sat-content-review
description: Checklist for reviewing explanations and diagrams before an SAT question goes live. Use when acting as the reviewer agent.
---

# Content review checklist

For each question, compare the explanations and diagram with the official `rationale`, `answer` and `stem`.
Fail the question (`pass: false`) and list issues if **any** item fails:

1. Every explanation's logic matches the official rationale; nothing is added that the rationale doesn't support.
2. Each note correctly describes the specific wrong choice it is attached to.
3. The correct answer named or implied matches the official key.
4. At most 3 sentences per note; plain words a 16-year-old reads quickly.
5. Diagram numbers (slopes, intercepts, endpoints, open/closed circles, highlighted sentences) match the question exactly.
6. Highlighted sentences are copied exactly from the passage.
7. Nothing discouraging or sarcastic.

Output one JSON object per question: `{"id": "...", "pass": true|false, "issues": ["..."]}`.
When unsure, fail it. Cengiz reviews failures; a false pass reaches Leyla.
