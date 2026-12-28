# LAB certification

Runs only after the final review round 4 is `APPROVED`. Three stages: merge,
reconcile LAB, validate. A failure returns to the build → review loop; it never
downgrades a check.

## 1. Merge

Discover the repository's flow first (`AGENTS.md`, `CONTRIBUTING`, `docs/`,
branch protection, recent history). If undocumented, default to:

1. Rebase or merge the feature branch onto the integration branch, resolve
   conflicts with the repository's conventions.
2. Run the full verification suite on the merged result — not on the branch tip.
3. Merge with the documented strategy (merge commit vs squash); never
   force-push a shared branch, never bypass required checks.
4. Tag or annotate only if the plan or repository asks for it.
5. Record the merge commit SHA in `state.md` — certification evidence refers to
   that SHA, not to a branch name.

## 2. Reconcile LAB

Use the mechanism the repository already uses; do not invent a new one.

| Mechanism | What to do |
| --- | --- |
| GitOps (ArgoCD / Flux) | Update the LAB overlay or env branch to the merged image/tag, commit, let the reconciler converge, then read sync/health status and the reconciled revision. |
| Pipeline (CI deploy stage) | Trigger the documented pipeline for the LAB target and follow it to success. |
| Helm / manifests applied directly | Render the LAB values, `diff` against the cluster, apply, and wait for rollout. |

Record: target cluster/context, namespace, image tag or digest, reconcile
revision, and the timestamp of the convergence.

Rules: pin image tags or digests (no floating `latest`), apply the same overlay
the environment expects, and keep secrets out of the diff — reference the
existing secret or the documented secret store.

## 3. Validate health

Collect **evidence** for each row; a row without quoted output is not green.

| Check | Evidence to capture |
| --- | --- |
| Workloads rolled out | `kubectl -n <ns> rollout status deploy/<name>` per workload |
| Pods ready | `kubectl get pods` — all Running/Ready, expected replicas, age reset |
| Restarts and crashes | restart counts, `CrashLoopBackOff`/`OOMKilled` absent |
| Probes | readiness/liveness configured and passing, not disabled to "fix" a failure |
| Logs | last N lines per workload, no fatal/panic/error storm at steady state |
| Config | configmaps/secret refs resolve, expected env vars present, no missing key errors |
| Migrations / jobs | migration job completed, schema version/backfill verified |
| Functional checks | the plan's own checks: HTTP probes, CLI smoke script, queue/job run, UI path |
| Observability | metrics endpoint or dashboard shows the new workload; alerts wired |

## Report template

`.orchestration/<plan-slug>/LAB-CERTIFICATION.md`:

```markdown
# LAB certification — <plan title>

- **Verdict:** CERTIFIED | NOT CERTIFIED
- **Plan:** <ref>
- **Merge commit:** `<sha>` on `<branch>`
- **Deployed image:** `<tag@digest>`
- **Cluster / namespace:** `<context>` / `<ns>`
- **Reconcile revision:** `<sha / sync id>` at `<timestamp>`

## Final review
| round | coherence | security | reliability | deploy |
| --- | --- | --- | --- | --- |
| 4 | APPROVED | APPROVED | APPROVED | APPROVED |

## Health checks
| check | result | evidence |
| --- | --- | --- |
| rollout | pass | `<command output>` |
| pods | pass | `3/3 Running` |

## Deviations and residual risk
- <what is knowingly different from the plan, and why it is acceptable>

## Rollback
- <exact steps and the revision to return to>
```

`CERTIFIED` requires: every health row green with evidence, the deployed digest
matching the merge commit's build, and no open `C`/`M` finding. Anything else is
`NOT CERTIFIED` with the blocking items listed.
