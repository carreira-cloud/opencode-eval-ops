# Specialist matrix — repo signal → builder agent

Single source of truth for **which agent persona builds a deliverable**. Chosen
per deliverable at intake from deterministic repo signals, recorded in the
backlog (`stack`, `builder` columns) so a resumed session does not re-guess.

This file maps **stacks to agents only**. Models are not here — see
`model-matrix.md`; the build row applies to every builder below.

| first match in the repo | stack | builder |
| --- | --- | --- |
| `go.mod` | Go | `backend-architect` |
| `pom.xml` / `build.gradle(.kts)` + spring dep | Java / Spring | `backend-architect` |
| `package.json` with `next` | Next.js | `frontend-developer` |
| `package.json` with react / vue / svelte | SPA | `frontend-developer` |
| `package.json`, no UI dependency | Node lib / CLI | `backend-architect` |
| `pyproject.toml` / `requirements.txt` + fastapi, flask, django | Python service | `backend-architect` |
| same + airflow / dbt / spark | data pipeline | `data-engineer` |
| `*.sql` / `migrations/` / `schema.prisma` | database | `database-optimizer` |
| `Chart.yaml` / `kustomization.yaml` / `*.tf` / `.github/workflows` / argocd | infra / GitOps | `devops-automator` |
| `pubspec.yaml` / `*.xcodeproj` / `AndroidManifest.xml` | mobile | `mobile-app-builder` |
| MCP SDK dependency / `server.json` | MCP server | `mcp-builder` |
| documentation only | docs | `technical-writing` |
| tests only, existing repo | tests | the repo's stack specialist + `tdd` skill |
| no match | — | `general` + `specialist: general (no match: <evidence>)` |

`test-results-analyzer` is **not** a builder: it analyses results, it does not
write code.

## Rules

1. **One builder per deliverable.** If a deliverable spans two stacks with real
   coupling, split it into `Dn.1` / `Dn.2` in the backlog, each with its own
   builder, artifacts and acceptance criteria. Do not pick "the closest".
2. **The specialist is a prompt persona, not a model change.** The model stays on
   the build row of `model-matrix.md` (or the sticky fallback). Choosing a
   specialist must never bypass the model matrix.
3. **`senior-developer` is not the default.** It is the explicit choice for
   Laravel / Livewire / FluxUI / Three.js work.
4. **The reviewer is never the builder.** `code-reviewer` always; add
   `security-engineer` (auth, secrets, ACLs, trust boundaries) or
   `devops-automator` (infra/GitOps) per the risk table in `skill-selection.md`.
5. **Record the detection evidence** in the backlog, e.g.
   `stack: go (go.mod), helm (Chart.yaml)`.
6. **Greenfield repository** → `general`, and the deliverable's first task is
   scaffolding the stack the plan declares.
7. **Multiple signals**: prefer the signal from the file paths the deliverable
   actually touches, not the repo root. A Go repo with a Next admin UI has two
   builders depending on where the change lands.

## Backlog columns

```
| id | goal | artefacts | stack | builder | acceptance criteria | verification | deps | skills | status |
```
