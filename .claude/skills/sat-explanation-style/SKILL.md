---
name: sat-explanation-style
description: How to write the short note Leyla sees after a wrong answer. Use when writing or editing explanations for SAT question records.
---

# Explanation style

Leyla is 16. She sees this note right after a miss, with the 15-minute clock still running.

## Rules
1. **At most 3 sentences, about 20 seconds to read.** Code rejects anything longer.
2. Sentence 1: what the option she chose gets wrong, specifically ("B adds 5 to both sides instead of subtracting it").
3. Sentence 2 (and 3 if needed): the key step to the right answer.
4. **Restate the official rationale only.** No new facts, methods, numbers or claims that the rationale doesn't support.
   Simpler words are fine; different logic is not.
5. Plain, warm, direct. No "Unfortunately", no "Great try!", no exclamation marks. Use `$...$` for math.
6. Write one note per wrong choice id (`"A"`, `"C"`, `"D"`). For grid-in questions write a single `"default"` note.

## Example (illustrative format only, not a real question)
Question key is C; she chose A.
`"A": "A uses the slope as the y-intercept. The y-intercept is the value of $y$ when $x = 0$, so substitute 0 and solve: that gives C."`
