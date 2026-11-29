#!/usr/bin/env bash
# Packages the repo's agents, skills and commands as one Claude plugin zip (leyla-sat-pipeline).
# The repo's .claude/ folder stays the single source; the zip is for uploading elsewhere.
# The skills call pipeline/steps.ts, so the plugin is meant to run inside a checkout of this repo.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
OUT=${1:-dist-plugin}
STAGE=$(mktemp -d)/leyla-sat-pipeline
mkdir -p "$STAGE/.claude-plugin" "$OUT"
cat > "$STAGE/.claude-plugin/plugin.json" <<JSON
{
  "name": "leyla-sat-pipeline",
  "version": "$VERSION",
  "description": "Leyla's SAT question pipeline: knowledge layer (find, import, verify) and production layer (Supabase upsert, Julian voice-over), with the handoff contract between them.",
  "author": { "name": "Leyla SAT" }
}
JSON
cp -R .claude/agents .claude/skills .claude/commands "$STAGE/"
find "$STAGE" -name '*-workspace' -prune -exec rm -rf {} +
cp src/engine/handoff.ts "$STAGE/skills/question-handoff-contract/references/handoff.ts"
cat > "$STAGE/README.md" <<'MD'
# leyla-sat-pipeline

Agents: importer, solver, explainer, reviewer, production-agent.
Skills: question-handoff-contract, knowledge-layer, production-layer, sat-question-schema, sat-explanation-style,
sat-diagram-specs, sat-content-review, leyla-coach-voice. Commands: /daily-run, /import-batch.

Runs inside a checkout of github.com/ccilengir-blip/Leyla-SAT (the skills call `pipeline/steps.ts`), with the
Supabase and Higgsfield connectors. The contract source is `skills/question-handoff-contract/references/handoff.ts`
(a copy of `src/engine/handoff.ts`). Contains no question content.
MD
rm -f "$OUT/leyla-sat-pipeline.zip"
(cd "$(dirname "$STAGE")" && zip -qr - leyla-sat-pipeline) > "$OUT/leyla-sat-pipeline.zip"
echo "$OUT/leyla-sat-pipeline.zip"
