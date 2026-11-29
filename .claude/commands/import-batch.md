---
description: Import a batch of exported College Board PDFs through all verification gates
argument-hint: <batch-name>
---
Import batch `$ARGUMENTS`. PDFs are in `pipeline/input/$ARGUMENTS/`. Never fetch anything from College Board websites.

1. Use the **importer** agent to write `pipeline/out/$ARGUMENTS/questions.json`. Then run `npx tsx pipeline/steps.ts validate $ARGUMENTS`.
2. Run `npx tsx pipeline/steps.ts blind $ARGUMENTS`, then use the **solver** agent on `blind.json`.
3. Run `npx tsx pipeline/steps.ts verify $ARGUMENTS`.
4. Use the **explainer** agent, then the **reviewer** agent.
5. Run `npx tsx pipeline/steps.ts finalize $ARGUMENTS`.
6. Show the counts (live, to review) and ask before running `npx tsx pipeline/steps.ts upload $ARGUMENTS`.
