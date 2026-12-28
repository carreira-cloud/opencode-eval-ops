# Measurement feedback (eval-ops)

Model ids are **configuration**; **roles are the protocol**. This file describes
how the orchestrator uses the local measurement layer (`llm-eval-ops`,
`~/Projects/llm-eval-ops`) to assign models to roles and calibrate budgets
without hardcoding any id — adding, removing or swapping a model changes the
matrix, never this skill.

## What the reports answer

| report | what it answers |
| --- | --- |
| `results/report.md` | pass matrix task × model, pass@1, avg duration/tokens/tool-calls, pass rate by tag — built from the latest eval runs of whatever model ids were run |
| `results/history.jsonl` | one row per (model, task, run): `pass`, `durationMs`, `tokensIn/Out`, `toolCalls`, `diffFiles`, `sessionId`, `runId`, `ts` |
| `results/runs/<runId>.jsonl` | per-run detail: `checkOutput`, `changedPaths`, `eventTypes`, final text |
| `data/kpi.md` | sessions by model×role: tokens, cost, tool error rate, failed idle; reviewer acceptance (APPROVED vs CHANGES_REQUESTED); budget tables from `.orchestration/*/state.md` (builds/deliverable, review rounds/deliverable, subagent runs/deliverable) |
| `data/dataset.jsonl` (+ `sft-candidates` / `rejected` / `pref-pairs`) | raw session dataset for analysis |

## Commands (run from `~/Projects/llm-eval-ops`)

- `bun run eval --model <provider/model>[,<provider/model>...] [--task <substr>] [--tag <tag>] [--limit N] [--runs N] [--timeout S]` —
  run repo-specific tasks against the given ids (ids are **arguments**, never stored in this file).
- `bun run eval:verify` — task-quality gate (base must fail, fix must pass); run after editing `tasks/`.
- `bun run eval:report` — pass matrix + pass@1 from `results/history.jsonl`.
- `bun run dataset && bun run kpi && bun run export` — refresh dataset/KPIs (read-only on the OpenCode session store).
- `bun run budget-hint` — prints the measured medians (runs/deliverable, builds/deliverable, review rounds/deliverable) and the suggested `E_runs` ceiling from `data/kpi.json` for the intake budget block.
- `bun run state-check <state.md>` — validates the mandatory Budget table (deliverables, builds, review rounds, subagent runs; numeric cap/used); exit 1 with the missing/malformed rows.
- Scheduled OpenCode automations (see the installation's deployment docs): daily dataset+KPI; weekly verify + smoke; monthly verify + full task set.

## Role → model resolution (at intake)

1. Read `references/model-matrix.md` for the role's provider/model pair — do
   not assume an id from memory.
2. Verify the id is available: an OpenAI-compatible or local router provider
   → the provider's model list (`GET /v1/models`, authenticated if it needs a
   key); remote → the provider's model list.
3. If a configured id is missing (model removed, renamed, provider changed),
   that is **matrix drift**: look up `results/report.md` (it lists the ids that
   actually ran) and the live provider list, pick the matrix-consistent row or
   ask the operator; update the matrix (and the orchestrator agent table) before
   running the plan. Never invent a replacement id and never silently substitute
   a provider.
4. Record the resolved provider/model pairs in `state.md` as usual.

## Evidence rules

- **Promote or swap only on evidence**: before changing a role's model, run the
  same eval slice (`--task` / `--tag`) for the current id and the candidate
  id(s), run `eval:report`, then edit the matrix row. Revert if pass@1 drops.
- **Regression gate**: after any change that alters model output — prompt /
  `AGENTS.md` / skills, RAG config, router config (e.g. `llama-swap.yaml`), a new
  quantised model pack, an engine upgrade, or a model swap — re-run
  the same slice before/after; record the `runId`s in `state.md`.
- **Budget calibration from KPI**: at intake, when `data/kpi.json` exists with
  enough rows (`orchestration.medians`), prefer its measured medians (builds/deliverable,
  review rounds/deliverable, subagent runs/deliverable across recent plans) over the
  static coefficients of `E_runs ≈ max(6·D, observed_runs_per_D·D) + 18`; the
  `state.md` budget table is mandatory (the KPI parser reads it); keep
  the formula and caps role-based, not model-based.
- **Review verdicts**: reviews end with the structured header
  `VERDICT: APPROVED | CHANGES_REQUESTED` + `FINDINGS: …`; the KPI parser prefers
  that line over free-text heuristics — keep the header intact.
- **Reviewer calibration**: the acceptance table in `data/kpi.md` is per
  reviewer model (APPROVED vs CHANGES_REQUESTED); small n (e.g. 4/0) is not
  proof. An anomalous rate is a candidate for re-assignment via eval, not an
  automatic change.
- **Failure taxonomy from eval**: `results/runs/*.jsonl` (`checkOutput`, tool
  calls, tokens) says whether a failure is retrieval (RAG), prompt/instruction,
  or the model — route or fix accordingly instead of swapping models blindly.
- **Never run evals during active single-slot work**: when the build provider is
  single-slot (one resident model, one request slot), evals compete with builds.
  The scheduled automations cover the baseline; ad-hoc evals run between plans,
  or against providers that are not single-slot.
- **No model names in the protocol text**: if an id would be written into
  `SKILL.md`, `state-and-gates.md` or `review-prompts.md`, put it in
  `references/model-matrix.md` instead (only the matrix and the orchestrator
  agent table carry ids).
