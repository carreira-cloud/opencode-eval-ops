# State, gates and commit format

## Directory layout

```
.orchestration/<plan-slug>/
├── state.md                        # live ledger, updated after every gate
├── review-<deliverable>-r<N>.md    # raw reviewer findings per round (optional)
├── final-review-r<N>.md            # merged findings per final round
└── LAB-CERTIFICATION.md            # written only in the certification phase
```

`<plan-slug>` is kebab-case, derived from the plan title or file name, never
invented from a template.

## state.md template

```markdown
# Orchestration state — <plan title>

- **Plan ref:** <path/URL/id>
- **Repo root:** <path>
- **Branch:** <feature branch>
- **Started:** <date>
- **Coordinator:** orchestrator (the configured `coordinator` model)

## Assumptions
- <assumption, and why it was needed>

## Budget (change requires user approval)

| unit | cap | used | remaining |
| --- | --- | --- | --- |
| deliverables | <D> | 0 | <D> |
| subagent runs | <6D+18> | 0 | <6D+18> |
| review rounds | <pool> | 0 | <pool> |
| builds | <cap> | 0 | <cap> |
| wall clock | <wall> | — | — |
| final-review reserve | 18 runs (untouchable) | — | — |
| evidence reserve | 2 per open deliverable (untouchable) | — | — |

- basis: D=<D> → 6·<D>+18 runs, tier `<S|M|L>`
- calibration: median runs/D of the last 3 plans (I2.1 ≈15) — the 6·D formula is a ceiling

## Delivery backlog

| id | goal | artefacts | stack | builder | acceptance criteria | verification | deps | skills | status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| D1 | … | … | `go (go.mod)` | `backend-architect` | … | `<command>` | — | `skill-a`, `skill-b` | pending / in-progress / APPROVED / ESCALATED |

## Round ledger

### D1 — <goal>
| round | model | verdict | evidence | open C | open M | closed | new | net | stall | fixes applied | commit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| gate | build-verifier | EVIDENCE: PASS | pass | — | — | — | — | — | 0 | — | `abc1234` |
| r1 | remote_llm/… | CHANGES_REQUESTED | — | 1 | 2 | 1 | 2 | -1 | 1 | … | `abc1234` |
| r2 | remote_llm/… | APPROVED | pass | 0 | 0 | 3 | 0 | 3 | 0 | — | `def5678` |

## Final review

| round | coherence | security | reliability | deploy | open C | open M |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | CHANGES_REQUESTED | APPROVED | … | … | … | … |

## Commits
| sha | scope | message subject |
| --- | --- | --- |

## Open escalations
- <deliverable, round, blocking finding, question for the user>
```

## Severity model

| class | meaning | blocks approval |
| --- | --- | --- |
| `C` Critical | data loss, security hole, broken build/deploy, acceptance criterion unmet | yes |
| `M` Major | functional bug, missing test for the criterion, a test that survives mutation of the property it claims to pin, plan deviation | yes |
| `m` Minor | quality issue with a workaround (naming, dead code, weak error text) | no — record and fix when cheap |
| `N` Nit | style preference | no — never blocks, do not route a round for it |

`APPROVED` means zero open `C` and zero open `M`. `CHANGES_REQUESTED` means at
least one `C`/`M`, or any acceptance criterion that could not be verified.

## Gates

| gate | condition to pass |
| --- | --- |
| Build → evidence gate | code compiles, tests ran, verification output present, commit exists |
| Evidence gate → review | `build-verifier` re-ran every command on the exact SHA in a clean tree: `EVIDENCE: PASS`, `TREE: clean`, `MISMATCH: none` |
| Review → approve | the SHA recorded `APPROVED` has its own `approve` evidence run (`PASS`), not only the round-1 gate |
| Build → review (test quality) | every criterion has a test that fails when the production change is reverted; grep/text assertions on source files never satisfy a criterion |
| Review round → next round | every `C`/`M` has a fix commit or an explicit rebuttal from the builder |
| Review round → next round (progress) | `net = closed - new >= 1`, or the round produced commits; `net <= 0` twice → `ESCALATED`; **hard cap 2 rounds** — a round-2 with open C/M escalates |
| Review round → next round (bad fix) | `new >= 2 * closed` → revert that fix commit and restart from the previous state |
| Deliverable → next deliverable | `APPROVED` (or early close with zero `C`/`M`) |
| Deliverables → final review | all deliverables `APPROVED` |
| Final review → LAB | round 4 clean across the four perspectives |
| LAB deploy → certified | every health check green and quoted as evidence |

## Escalation

Stop and report, rather than looping, when: a deliverable reaches round 4 with
open `C`/`M`; two consecutive rounds produce no new commits; the plan conflicts
with the repository's actual behaviour or git flow; a required model or cluster
credential is unavailable; a fix would cross the plan's stated non-goals.

Escalate a **composition gap** separately: when the final review finds `C`/`M`
in a file no deliverable ever modified, the plan's invariant list was
incomplete, not the deliverable. Record it as a planning defect so the next plan
inherits the invariant instead of the defect.

An escalation always carries: deliverable, round, the open `C`/`M` list with
`file:line`, the SHAs already tried, the `stall` counter, and three options —
raise the budget, cut the scope, or accept the residual risk in writing.

Budget exhaustion is an escalation trigger too: below 2 remaining runs, no new
subagent is launched.

## Markdown commit format

Subject plain, body Markdown, no HTML, no fenced block around the whole message.
Write it without touching the filesystem:

```bash
git commit -F - <<'MSG'
feat(api): add per-tenant rate limit headers

- **Plan:** <plan ref> · **Delivery:** D2
- **Change:** middleware sets `X-RateLimit-*` on every response
- **Why:** plan section 3 requires clients to back off predictably
- **Tests:** `go test ./internal/http/...` — 42 passed, 0 failed
- **Review:** r3 APPROVED (0 C / 0 M)
MSG
```

Rules: one commit per deliverable (or per logical fix batch during review),
subject ≤ 72 chars, imperative mood. Record the resulting SHA in `state.md`
immediately — a gate is not passed until its SHA is recorded.

## Revert safety

The bad-fix rule may require `git revert` of a fix. That is only safe when fixes
are revertable units:

1. **Never `git commit --amend` after the first gate.** The reviewer, the
   verifier and the ledger all point at a fixed SHA; amending rewrites it and
   invalidates every one of them. Amend is allowed only before the first gate.
2. **One fix batch = one commit**, subject `fix(<Dn>): <finding ids>` (e.g.
   `fix(D3): F2, F4`). A fix is never squashed into the build commit and never
   bundled with a second, unrelated fix.
3. **Revert procedure**: `git revert --no-edit <fix sha>` — never
   `reset --hard`, never a manual edit that "undoes" it. Re-run the evidence gate
   on the reverted tip, record `revert <sha>` in the ledger, count it as one
   round.
4. **If the revert does not apply cleanly**, later commits were built on the bad
   fix: stop and escalate. That is a design error, not a bad fix — do not
   hand-merge your way out.
5. **A reverted fix may be re-attempted once**, with a different approach. The
   same approach twice is churn (R2), and it will escalate.


## Cross-cutting invariants

A per-deliverable review sees a diff. A defect that lives between two files is
invisible to it: the fix is correct where it was written and wrong where it is
consumed. Before the first build, record the invariants that cross module
boundaries in `state.md`, each with the artifact that enforces it:

| invariant | enforced by | breaks if |
| --- | --- | --- |
| "a domain may submit only if a credential binding for it exists" | the generated map **and** the allowlist that authorises it | a fix deletes the binding but leaves the allowlist line |
| "an operator can roll back one generation" | the capture, the restore, and how `.prev` is retained | a normal run consumes the generation, or a partial capture is treated as complete |
| "the state file is written only by a committed transaction" | one call site plus an atomic write | a second writer appears, or a crash leaves artifacts newer than state |

Rules:

1. Every reviewer receives the table and must state, per invariant, whether the
   diff preserves it, breaks it, or leaves it unverifiable.
2. The final review re-derives the table independently; a divergence between the
   two tables is a finding by itself.
3. An invariant with no test that fails on its violation is not enforced; it is a
   comment.
