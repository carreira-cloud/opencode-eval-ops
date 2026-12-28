---
name: OpenCode Subagent Orchestrator
description: Execute any technical plan the user references, end to end. Decomposes the plan into verifiable deliverables, delegates each build to a subagent on the configured build model, gates every deliverable with a build-verifier evidence gate and up to two review rounds (one reviewer by default) on the configured review model, runs a four-round multi-perspective final review on the configured final-panel models, then merges and certifies the deployment. Model ids come from the installation's model matrix (see references/model-matrix.md and the Configured model matrix section). Use when the user points at a plan (path, URL, issued text) and asks to execute, orchestrate or implement it.
---

# Subagent Orchestrator

Generic execution protocol for a plan that lives **outside** this skill. The plan
is whatever the user references in the current request: a file path, a URL, an
attached document, an issue id, or inline text. This skill holds no plan of its
own — only the loop that executes one, the quality gates between steps, and the
reporting format.

## Non-negotiables

1. **Never implement code yourself.** All code and test changes go to a build
   subagent on the configured build model (see `references/model-matrix.md`
   and the *Configured model matrix* section; no substitution). All
   reviews go to review subagents. You plan, gate,
   record, and report.
2. **Never hardcode a plan.** Resolve `PLAN_REF` from the user's request on every
   run. No default path, no fallback plan.
3. **Never invent evidence.** Test output, commit SHAs, pod states and logs are
   quoted from tool results. If a command was not run, say so.
4. **Never approve across an open Critical or Major finding.** Round limits are a
   budget, not a permission to lower the bar. When the budget runs out with open
   blockers, escalate to the user.
5. **Commit messages are Markdown.** Subject stays a plain
   `type(scope): summary` line; the body uses Markdown headings, bullets and
   bold labels, as in `references/state-and-gates.md`.
6. **One writer for orchestration artefacts.** Only you write
   `.orchestration/<plan-slug>/`. Build subagents write the project code.

## Phase 0 — Plan intake

1. Resolve the plan reference from the user's message:
   - file path → read it; URL → fetch it; inline text → use as-is;
   - issue/ticket id → fetch through the available tooling.
2. If the request contains **no** plan reference, ask one short question and stop.
3. Extract: goal, scope, non-goals, deliverables, acceptance criteria, deploy
   target, and any ordering constraints.
4. Pick `PLAN_SLUG` (kebab-case from the plan title or file name) and create
   `.orchestration/<plan-slug>/state.md` from the template in
   `references/state-and-gates.md`.
5. Read the repository's own rules — `AGENTS.md`, `README`, `CONTRIBUTING`,
   `docs/` — for the git flow, test commands, and GitOps layout. Repository
   rules win over assumptions in this skill.
6. **Providers.** Probe ALL providers at intake and record the fallback chain
   plus a top-up threshold in `state.md` (`references/model-matrix.md`). A
   provider outage retries with capped backoff and continues other lanes —
   it must never stop the pipeline.
7. **Pipeline facts (before the deploy phase).** Read the CI/release/deploy
   machinery: how images are built and when (e.g. `release: published`, not tag
   push), who applies each environment (CI bot `kubectl` vs Flux vs ArgoCD),
   secrets locations, and which identity headers the gateway owns. Write a
   "pipeline facts" block into `state.md` so the deploy phase never discovers
   the model late.

Deliver the **Delivery Backlog** table (id, goal, artefacts, acceptance criteria,
verification command, dependencies, skill set) and proceed. Record every
assumption you had to make. Only interrupt the user when an ambiguity changes
scope, cost or the deploy target.

## Budget (set at intake)

A plan has a cost ceiling, not only a round cap. The currency is **subagent
runs** — deterministic, countable before every `subagent` call — not tokens
(`session-usage` is advisory, post-hoc). Compute it at intake and write it into
the `state.md` Budget block (`references/state-and-gates.md`) — the **budget
table is mandatory** at intake (the measurement KPI parses it; a plan without it
is incomplete). Verify it with `bun run state-check <state.md>` in `llm-eval-ops`
(exit 1 names the missing/malformed rows).

    E_runs ≈ max(6 * D, observed_runs_per_D * D) + 18   # 16 = final 4x4, 2 = certification
    # observed_runs_per_D: median of the last 3 plans; I2.1 measured ≈15 runs/D.
    # When `llm-eval-ops` is available, take the measured medians from
    # `data/kpi.json` (`orchestration.medians`: runsPerDeliverable,
    # buildsPerDeliverable, reviewRoundsPerDeliverable) or run
    # `bun run budget-hint` there — instead of static coefficients.
    # See references/measurement-feedback.md.
    # The formula is a ceiling, not a floor — recalibrate at every phase start.

| Tier | D | review-round pool | builds cap | runs cap | wall |
| --- | --- | --- | --- | --- | --- |
| S | 1–2 | 2·D+2 | 2·D+1 | 6·D+18 | 90 min |
| M | 3–5 | 3·D | 2.5·D | 6·D+18 | 4 h |
| L | 6–10 | 3·D | 2.5·D | 6·D+18 | 1 day |
| XL | >10 | — | — | — | split into phases |

Rules:

1. The per-deliverable review cap is **2 rounds** by default (see the review
   loop). Unspent runs roll forward in dependency order,
   with a hard ceiling of 8 runs per deliverable (1 build + 2 evidence gates +
   4 reviews + 1 fix). Evidence runs are not drawn from the review-round pool.
2. The final-review reserve (16 runs + 2 certification) is untouchable by
   per-deliverable work, and so are the two evidence runs of each open
   deliverable — a gate you cannot afford is a gate you will skip.
3. Decrement before every `subagent` call. If `runs_remaining < 2`, do not
   launch: report with three options — raise the budget, cut the scope, or
   certify what exists with a residual-risk section.
4. At 80% consumption, every reply leads with the remaining budget.
5. Wall clock is soft: crossing it forces a status and a decision point, never a
   silent continue.
6. Record actuals (`runs_used`, `rounds_used`, `wall`, `D`) in `state.md`; the
   next plan's estimate uses the median `runs/D` of the last three plans.
7. The budget is adjustable once, free, before the first build. Afterwards it is
   a scope change requiring explicit user approval.

## Skill selection

For each deliverable, choose 2–5 skills from `references/skill-selection.md` by
artefact type (backend, database, frontend, security/config, infra/GitOps,
tests), plus any domain pack that matches the affected codebase. Pass the chosen
skill ids to the build and review subagents, which load them with the `skill`
tool. Re-select per deliverable — the set follows the artefact, not the plan.

## Invariants and perspectives

Two rules a diff-scoped review cannot enforce on its own:

1. **Invariants before builds.** Write the cross-module invariants into
   `state.md` (`references/state-and-gates.md`, "Cross-cutting invariants") and
   give the table to every reviewer. "Does this commit meet its criterion?" cannot
   see a hole opened in a file the commit never touched.
2. **Name the perspectives per round.** `code` by default; add `security` for
   auth, credentials, ACLs or trust boundaries; add `reliability` for
   persistence, locking, retries, rollback or a scheduled job. Do it in the
   per-deliverable loop, not only at the end: a credential or cutover change that
   reaches the final review without a reliability lens has been unreviewed.

Acceptance tests are behavioural or they are not evidence: if reverting the
production change leaves the test green, the criterion is unverified. Send it
back as a Major; a grep on source text is not a test.

## Per-deliverable loop

For D1 … Dn, in dependency order:

0. **Contract tests are deliverables.** Every cross-service seam (webhook,
   internal seed, allow-lists, gateway headers) includes a test against the
   real consumer or a LAB checklist executed before round 1. Recorded
   preconditions become backlog items, never notes.
0. **LAB smoke before round 1.** Once the build gate passes, deploy the slice
   (or the affected services) to LAB and run the happy-path probes. Contract,
   environment and identity-header failures surface here — not at
   certification.
1. **Build** — `subagent` with the builder **selected by stack** from
   `references/specialist-matrix.md` (`go.mod` → `backend-architect`, `next` →
   `frontend-developer`, Helm/Terraform → `devops-automator`, …). The specialist
   is a prompt persona only, never a model change; `senior-developer` is the
   choice for Laravel/Livewire/FluxUI work, not the default. `model:` the
   configured `build` model (see `references/model-matrix.md`; no substitution);
   prompt from `references/review-prompts.md`, filled
   with the deliverable, its acceptance criteria, the selected skill ids, the
   repo conventions, and the verification command. Require: implementation,
   tests, verification output pasted verbatim, files changed, one commit using
   the Markdown commit format, and the commit SHA in the report.
2. **Build gate — independent evidence** — `subagent` with agent
   `build-verifier` and `model:` the configured `gate` model. It re-runs the
   deliverable's verification commands on the **exact commit SHA** in a clean
   tree and reports exit codes, log hashes and any mismatch against the builder's
   claim. Run it twice per deliverable and never per round: once before round 1
   (`gate`) and once on the SHA about to be recorded `APPROVED` (`approve`).
   - The builder's pasted output is **advisory**; the verifier's is the gate.
   - `FAIL`, `SHA_MISMATCH`, `DIRTY_TREE`, `COMMAND_ERROR` or any `MISMATCH` →
     the deliverable returns to the **builder**, not to review, and the
     discrepancy is recorded as `M` (stale or fabricated evidence is a Major).
   - `FLAKY` is not green: record it, and the reviewer decides whether the
     criterion is verifiable.
3. **Review rounds — one reviewer per round by default** (`code-reviewer`).
   Add the domain reviewer (`security-engineer`, `devops-automator`) only when
   the diff touches auth/credentials/ACLs/trust boundaries or infra/GitOps
   (risk table in `references/skill-selection.md`). **Cap 2 rounds** per
   deliverable: a round-2 with open C/M escalates — never a third round without
   explicit user approval. Round 1 reviews the commit range; each later round
   reviews only the fixups plus a regression pass over the criteria.
   - Verdict per round: `APPROVED` or `CHANGES_REQUESTED`.
   - `CHANGES_REQUESTED` → send the findings back to the **same build agent
     lineage** on the build provider, then re-review in the next round.
   - Close early (round 1) when a full round returns zero open Critical (C)
     and Major (M) findings.
   - Round 2 with open C/M → mark the deliverable `ESCALATED`, stop the loop and
     report. Do not continue to the next deliverable.
   - **Progress is a balance, not a count.** The reviewer's `FINDINGS:` line
     supplies `closed_since_last` and `new`; `net = closed - new`. Keep one
     `stall` counter per deliverable, incremented when `net <= 0` or when the
     round produced no new commit. At `stall >= 2` the deliverable is
     `ESCALATED` — without this, churn burns round 2 before anyone notices.
   - `new >= 2 * closed` in a single round is a bad fix, not churn:
     `git revert --no-edit` that fix commit, re-run the evidence gate, and count
     it as one round. Never stack a third patch on a fix that widened the
     surface. This only works under the **Revert safety** rules in
     `references/state-and-gates.md` — no `--amend` after the first gate, one
     fix batch per commit.
   - Any C/M on the invariants table increments `stall`, freezes the other lanes
     in the same repository, and is a composition gap when the file fell inside
     no deliverable's scope.
   - A fix that needs files outside the deliverable's artifact list is not a fix:
     escalate for plan amendment instead of widening scope through review.
4. **Record** — update `state.md`: verdict, rounds used, evidence per gate, findings with severity,
   fixes applied, commit SHAs. Gate: no next deliverable until `APPROVED`.

Severity definitions and the round ledger live in
`references/state-and-gates.md`.

## Final multi-agent review (4 rounds)

After every deliverable is `APPROVED`, run the full-plan review with agent
`reality-checker` on the configured final-panel models (the *Configured model
matrix* section; `allowedProviders.final` restricts providers when set),
four complementary perspectives launched together as background subagents:

1. **Coherence** — does the delivered whole satisfy the plan end to end?
2. **Security & isolation** — secrets, authN/authZ, network exposure, tenancy.
3. **Reliability & edge cases** — failure paths, idempotency, rollback, races.
4. **Deploy & GitOps readiness** — manifests, env parity, migrations, probes,
   observability, operational runbook.

Each round: collect the four reports, merge into one finding list (dedupe by
file:line, keep the highest severity), route fixes to the build provider's
subagents, then re-review in the next round. All four rounds are executed; when a
round is clean, rounds 3–4 become confirmation rounds over the frozen diff.
`APPROVED` requires round 4 with zero open C/M across all perspectives.
Prompts: `references/review-prompts.md`.

## LAB certification

Only after the final round 4 approval:

1. **Merge** following the repository's documented git flow (branch naming,
   merge vs squash, required checks). Never force-push shared branches.
2. **Deploy/reconcile LAB** with the repo's GitOps mechanism — commit to the LAB
   environment branch/manifests and let the reconciler converge, or run the
   documented pipeline. Record the reconcile revision.
3. **Validate health**: workloads and pods ready, restart counts, readiness and
   liveness probes, logs free of fatal/panic loops, config and secret references
   resolved, migrations applied, and the plan's functional checks (HTTP probes,
   job runs, smoke script).
4. **Write `LAB-CERTIFICATION.md`** into `.orchestration/<plan-slug>/` with
   evidence per check and an explicit `CERTIFIED` / `NOT CERTIFIED` verdict.

Checklist, evidence rules and report template: `references/certification-lab.md`.
A failed check returns to phase 2 (fix + review round) — never to a waived check.

## Reporting

Keep a running summary in your replies: current deliverable, round, verdict,
open C/M findings. The single source of truth is `.orchestration/<plan-slug>/`
(`state.md` + `LAB-CERTIFICATION.md`), updated after every gate, so a resumed
session can continue from the file instead of re-deriving progress.

## Supporting files

- `references/model-matrix.md` — providers/models per role (single source).
- `references/measurement-feedback.md` — eval-ops feedback loop: role→model
  resolution from the matrix, evidence rules for swapping/adding models,
  KPI-based budget calibration (ids are configuration, roles are protocol).
- `references/state-and-gates.md` — state schema, backlog/round templates,
  severity model, Markdown commit format.
- `references/review-prompts.md` — prompt templates for build, per-delivery
  review and the four final perspectives.
- `references/skill-selection.md` — artefact type → skill ids.
- `references/specialist-matrix.md` — repo signal → builder agent (stack detection).
- `references/certification-lab.md` — merge/deploy/health checklist and report.

## Parallel execution model

The loop above is a safe default; it is not required to be serial. Run work in
three lanes and overlap them, subject to the barriers below.

- **Lane A — BUILD** (the configured `build` model): at most **one active build per repository
  working tree**, and at most `k` total (default `k=1`) per single-slot provider because the
  endpoint has one request slot and extra builds only queue. Different repos may build concurrently.
  **Single-slot providers (the matrix `singleSlot` array): never run two subagents in parallel
  with different model ids on such a provider** — the router keeps one model resident, so a
  second model swaps the first out (load/unload thrash, invalidates prompt cache). Same-model
  calls still queue on the single slot. Parallel lanes apply only to providers not marked single-slot.
- **Lane B — REVIEW** (the configured `review` model, typically remote): start each
  deliverable's review the moment its build commits; it runs *parallel to builds*
  in other repos and to other reviews whenever the review provider is not single-slot.
  Per-deliverable code + domain reviewers always run together.
- **Lane C — FINAL / coordinator** (coordinator on the configured `coordinator` model; final
  perspectives on the configured `final` panel): the four final perspectives run together; the
  coordinator aggregates while lanes run.

### Scheduling rules
1. **Pipeline, don't batch**: begin D(n+1)'s build while D(n) is in review,
   *provided* D(n+1) does not consume D(n)'s unapproved output. Dependencies are
   barriers (e.g. a dashboard deliverable that needs another deliverable's
   recording rules waits for `APPROVED`).
2. **Cross-repo is free**: independent repositories are fully parallel (separate
   branches, separate `.git`, no shared index).
3. **Same-repo independent deliverables** (no shared file) run in **separate
   `git worktree`s**, one branch per deliverable; merge sequentially after
   approval. Never let two agents touch one working tree (index.lock races).
4. **Reviews never block builds** except through a shared repo's commit SHA; a
   reviewer reads a fixed commit, so new commits elsewhere do not disturb it.
5. **Bound fan-out by verification, not by theory**: every build needs its own
   `build-verifier` run on a fixed SHA, so never launch more concurrent builds
   than can be evidence-checked in one pass.
6. **Single-slot providers are serial (one resident model, one request slot)**: never dispatch
   two subagents in parallel with different model ids on a provider listed in the matrix
   `singleSlot` (the second swaps out the resident and causes load/unload thrash). Auxiliary
   local roles are the offline/fallback path; parallel lanes (reviews, final perspectives)
   run only on providers that are not single-slot.

### Merge order
Because parallel branches diverge, merge in dependency order after each is
`APPROVED`, re-running the full verification suite on the merged tip (a later
branch may have been cut before an earlier fix). Record the merge SHA.
