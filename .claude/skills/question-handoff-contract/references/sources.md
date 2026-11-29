# Question sources checked (2026-11-29)

Rule: a source is used only if its terms allow reuse in a private study app AND allow the way we would
collect it AND every question comes with an official answer and explanation. Cengiz approves each one.

| source | terms | verdict |
|---|---|---|
| College Board Educator Question Bank (exports) | Legal terms s.8 forbid scraping/data mining; personal, non-commercial use | **Approved** as `cb-eqb-export`, only via PDFs a person exports with the bank's Export button. 3,500+ questions, about 115 loaded so far, so this is where the volume is. |
| College Board Bluebook practice test PDFs | Same College Board terms; downloaded by a person from College Board's own download link | Not added. Same footing as exports if Cengiz drops the PDFs in the inbox, but they are better saved for full-length mock tests. Needs Cengiz's call. |
| OpenStax (Intermediate Algebra 2e, College Algebra 2e) | CC BY-NC-SA 4.0; site terms have no anti-scraping clause; no LLM training | Allowed to reuse, but not SAT questions: textbook exercises, no SAT difficulty tier, answers only for odd exercises. Kept out unless Cengiz wants non-SAT algebra warm-ups. |
| CK-12 (incl. 2014 "SAT Prep FlexBook") | Now CK-12 Curriculum Materials License; Terms s.10(h) forbid automated access/scraping; s.2.d(4)(iii) forbids automated derivative content | Excluded (no scraping allowed; also old pre-2016 SAT format). |
| Khan Academy Official SAT Practice | College Board content licensed to Khan; Khan terms forbid scraping | Excluded. |
| UWorld, Magoosh, Princeton Review, Manhattan Review, PrepScholar | Commercial, copyrighted, terms forbid copying | Excluded. |
| Mirrors of College Board questions (Scribd, OnePrep-style sites) | Redistribute College Board content without licence | Excluded. |

To add a source: Cengiz approves it in the project thread, then add it to `SOURCES` in
`src/engine/handoff.ts` (and to `Question.source` in schema.ts plus the attribution line in the app),
with its licence and attribution, in a reviewed pull request.
