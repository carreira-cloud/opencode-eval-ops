# opencode-eval-ops

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![OpenCode V2](https://img.shields.io/badge/OpenCode-V2-black.svg)](https://opencode.ai)

**Start here** — the protocol piece of the [Agent Harness](https://carreira.cloud/harness/)
kit. One OpenCode plugin that carries the **measurement + orchestration kit** — it
loads the `Plan Orchestrator` agent, the `opencode-subagent-orchestrator` skill and
the model-matrix example (`matrix.example.json`) with the installation:

- **Server part** (`src/index.ts`) — registers the `opencode-subagent-orchestrator`
  skill (bundled `skills/opencode-subagent-orchestrator/`, including its
  references) and the `Plan Orchestrator` primary agent (bundled
  `agents/orchestrator.md`) via `ctx.skill.transform` / `ctx.agent.transform`.
  The skill and agent travel with the plugin instead of loose config files.
- **TUI part** (`src/tui.tsx`) — the `eval-ops.panel` session panel showing the
  [llm-eval-ops](https://github.com/carreira-cloud/llm-eval-ops) KPIs
  (`data/kpi.json`) and eval report (`results/report.json`). Open it with
  `/eval-ops` (aliases `/evalops`, `/kpi`) or the palette command
  **Eval-ops: Open eval-ops KPIs**. `esc`/`q` closes, `r` reloads, 30 s
  auto-refresh. Data dir defaults to `~/Projects/llm-eval-ops` (override with
  `EVAL_OPS_DIR`).

## Part of the Agent Harness

This repository is one piece of the **Agent Harness** consulting kit:

- **[opencode-eval-ops](https://github.com/carreira-cloud/opencode-eval-ops)** — the protocol: the `Plan Orchestrator` agent, the `opencode-subagent-orchestrator` skill and the model-matrix example, shipped as one OpenCode plugin.
- **[plan-orchestrator-panel](https://github.com/carreira-cloud/opencode-plan-orchestrator-panel)** — observability and gates: the TUI plan panel and the Prometheus metrics endpoint.
- **[llm-eval-ops](https://github.com/carreira-cloud/llm-eval-ops)** — the measurement: session harvest, KPIs and eval runs.
- **Landing page** — [carreira.cloud/harness](https://carreira.cloud/harness/): the kit overview and entry point.

## Commands

| command | what it does |
| --- | --- |
| `/eval-ops` (aliases `/evalops`, `/kpi`) or palette **Eval-ops: Open eval-ops KPIs** | opens the `eval-ops.panel` panel |
| `/eval-ops-run [dataset\|smoke\|full\|…]` (alias `/evalrun`) or palette **Eval-ops: Run an eval-ops automation now** | triggers one of the installation's `eval-ops:` OpenCode automations **immediately** via the automation run-now API (`POST /api/experimental/automation/<id>/run`). The argument matches the automation name; without an argument a picker lists the automations with their next run. The automations must exist — `llm-eval-ops` ships `automations.example.json`; their cron schedules keep running as usual. |

Inside the panel: `esc`/`q` closes, `r` reloads. The TUI part loads on
`/reload` (or a restart) after installing or changing the plugin.

## Install

Requires OpenCode V2 (`@opencode/plugin` >= 2.0).

**Recommended — clone to a stable directory and reference that path:**

```sh
git clone https://github.com/carreira-cloud/opencode-eval-ops.git ~/.config/opencode/opencode-eval-ops
```

Then add the absolute path to `plugins` in `~/.config/opencode/opencode.json`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "opencode-rag-plugin@latest",
    "context-mode",
    "/home/<you>/.config/opencode/opencode-eval-ops"
  ]
}
```

OpenCode resolves `@opencode/plugin` / `@opentui/*` / `solid-js` from its own
runtime, so the package needs no `node_modules`. **Keep `tsconfig.json`
(`jsxImportSource: @opentui/solid`) beside the entrypoints** — without it the
Bun TSX transpiler assumes React and the TUI part fails to load.

Check it loaded: `opencode api GET /api/plugin` shows `eval-ops.panel.server`
as `active`; the TUI part loads on the TUI with `/reload` (or a restart).

**Ad-hoc install from GitHub (also verified):**

```sh
opencode plugin add git+https://github.com/carreira-cloud/opencode-eval-ops.git
```

This installs the package into OpenCode's npm cache
(`~/.cache/opencode/npm/git-opencode-eval-ops-*/…/node_modules/opencode-eval-ops`,
the `files` field ships `tsconfig.json`, `skills/` and `agents/`) and adds the
git spec to `plugins` in `~/.config/opencode/opencode.json`. Keep only ONE
entry: a local path entry plus the git spec makes the second instance fail
with `Duplicate plugin ID`. `opencode plugin check` / `opencode plugin update`
refresh the cache; `opencode plugin remove <entry>` uninstalls.

## Model matrix (provider-agnostic)

The skill, its references and the agent name **roles** only (build, gate,
review, final panel, coordinator) — no provider or model id is hardcoded. The
ids come from the installation's model matrix, which the plugin reads at load
and injects as a *Configured model matrix (this installation)* section into
the skill and the agent:

- `~/.config/opencode/orchestrator-matrix.json` (default), or
- the plugin's `options` in `opencode.json` — `matrix: { ... }` or
  `matrixFile: "/path/to/matrix.json"`, or
- the `OPENCODE_EVAL_OPS_MATRIX` environment variable.

Copy `matrix.example.json` to `~/.config/opencode/orchestrator-matrix.json` and
fill in your provider/model ids (see `references/model-matrix.md` for the
schema and the rules: reviewer independent weights from the builder,
`singleSlot` providers serialize, `allowedProviders.final` optional cost
policy, `fallback` explicit per-role outage fallback, `auxiliary` extra roles).
The plugin's pure matrix logic (`src/matrix.ts`) has unit tests
(`bun test`) and a transpile check (`bun scripts/check.ts`), both run in CI. Missing or invalid matrix → the injected
section says so explicitly and the orchestrator asks the operator; it never
guesses a model id. After editing the matrix run `/reload` in OpenCode (or
reload the config) so the plugin re-registers the skill/agent.

## What is bundled

```
package.json        exports "." (server) + "./tui" (panel)
tsconfig.json       jsxImportSource @opentui/solid
src/index.ts        server part: registers the skill and agent + injects the model matrix
src/tui.tsx         TUI part: eval-ops.panel
matrix.example.json template for the installation model matrix
skills/opencode-subagent-orchestrator/
    SKILL.md + references/ (model-matrix, measurement-feedback, review-prompts,
    state-and-gates, skill-selection, specialist-matrix, certification-lab)
agents/orchestrator.md
```

After install, `GET /api/skill` returns `opencode-subagent-orchestrator` with
its `path` inside the plugin bundle, and `GET /api/agent` returns
`Plan Orchestrator` (primary, with its permissions). Remove any old loose
`~/.config/opencode/skills/opencode-subagent-orchestrator/` and
`~/.config/opencode/agents/orchestrator.md` so the plugin is the single source.

## Companion repo

The measurement CLI and its data outputs live in
[carreira-cloud/llm-eval-ops](https://github.com/carreira-cloud/llm-eval-ops)
(harvest the OpenCode session store, KPIs, eval tasks/runner/report). The panel
reads that repo's `data/kpi.json` and `results/report.json`.

## License

MIT
