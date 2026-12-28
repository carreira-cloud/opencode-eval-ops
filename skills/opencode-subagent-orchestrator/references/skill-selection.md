# Skill selection by artefact type

Pick 2–5 ids per deliverable. Load them in the subagent with the `skill` tool and
name them in the prompt; a skill that is only "available" is not selected.
Domain packs come last and only when the plan touches that codebase.

| Artefact type | Core skills | Add when relevant |
| --- | --- | --- |
| Backend service / API | `architecture-patterns`, `api-design-principles`, `error-handling-patterns` | `microservices-patterns` (multi-service), `go-concurrency-patterns` (Go), `typescript-advanced-types` (TS), `monorepo-management` (shared packages) |
| Database / schema / migrations | `postgresql-table-design`, `sql-optimization-patterns` | `data-engineer` subagent for backfills and pipelines |
| Frontend / UI | `next-best-practices` (Next), `react-modernization`, `typescript-advanced-types` | `e2e-testing-patterns`, `javascript-testing-patterns` |
| Security / config / secrets | `secrets-management`, `k8s-security-policies` | `code-review` for a focused pass, `security-engineer` subagent |
| Infra / GitOps / deploy | `gitops-workflow`, `deployment-pipeline-design`, `monitoring-observability` | `k8s-security-policies`, `shellcheck-configuration` (scripts), `secrets-management` |
| Tests / quality | `tdd`, `e2e-testing-patterns` | `python-testing-patterns`, `javascript-testing-patterns`, `debugging-strategies` on red builds |
| Documentation | `technical-writing` | `api-design-principles` for API reference pages |
| Repo hygiene / git flow | `git-advanced-workflows`, `resolving-merge-conflicts` | `monorepo-management` |
| Codebase restructuring | `codebase-design`, `architecture-patterns` | `dependency-upgrade` for major bumps |

Review rounds reuse the deliverable's skill set plus `code-review`; the final
review adds `multi-agent-review` and `monitoring-observability` for the deploy
perspective.

## Perspective add-ons

The skill set follows the artefact; two add-ons follow the **risk** in the diff:

| risk present in the diff | add |
| --- | --- |
| deletes or weakens a binding, ACL, map, key or default | a consumer audit in the review prompt: every other file that relied on it |
| runs on a live host, migrates data, or holds credentials | `reliability` and `deploy` perspectives in the *same* round, not deferred to the final review |

## Domain packs available in this environment

| Pack | Use when the plan touches |
| --- | --- |
| `api-gw-carreira` | the API gateway routes, auth middleware, token translation, CORS |
| `niposom-intranet` | the Niposom PC seller intranet (React + Spring WebFlux) |
| `pcc-platform` | the Platform Control Center monorepo (services, MFEs, GitOps) |
| `voice-platform-services` | the Talkdesk voice platform services |
| `tech-advisor` | high-concurrency / legacy migration work on the voice platform |

If the affected codebase has no pack, skip this table — do not stretch a pack
that does not match.
