# Model matrix

Single source of truth for **which provider/model fills each role**. The
protocol names roles; model ids are **configuration**.

The plugin (`opencode-eval-ops`, server part) injects a *Configured model
matrix* section into this skill and into the orchestrator agent at load time,
from the installation's matrix file (default
`~/.config/opencode/orchestrator-matrix.json`, or the plugin's `options.matrix` /
`options.matrixFile`). The matrix file is the only place ids live; nothing in
`SKILL.md`, `state-and-gates.md` or `review-prompts.md` names a model.

## Roles

| Role | Key in `models` | Who fills it | Rules |
| --- | --- | --- | --- |
| Build (code + tests) | `build` | builder by stack (`references/specialist-matrix.md`) | Fixed for the whole plan; no substitution. Poor output goes through the review loop, not a fallback. |
| Build gate evidence (`build-verifier`) | `gate` | `build-verifier` | Clean-tree re-run on the exact SHA; independence comes from the re-run (separate agent), not the model family. Run serially with builds on a single-slot provider. |
| Per-deliverable review | `review` | `code-reviewer` (+ domain reviewer when the diff touches auth/credentials/infra) | Must have **independent weights from the build** — a different provider or a different model family. |
| Final multi-agent review (four perspectives) | `final` (array) | `reality-checker` | One model per perspective from the configured panel; `allowedProviders.final` may restrict providers. Record the perspective→model assignment per round. |
| Coordinator (you) | `coordinator` | orchestrator | Planning, aggregation and reporting only. |

Optional `auxiliary` map (`role-name: provider/model`) lists extra
installation-local roles (offline review fallback, security review, big-context
auditor, fast tool-calling, second opinion, vision, ...). They are
auditors/reviewers/fallbacks, never a build-provider swap.

## Matrix file

```json
{
  "models": {
    "build": "provider/model",
    "gate": "provider/model",
    "review": "provider/model",
    "final": ["provider-a/model-1", "provider-b/model-2"],
    "coordinator": "provider/model"
  },
  "singleSlot": ["local-provider"],
  "allowedProviders": { "final": ["provider-a", "provider-b"] },
  "fallback": { "review": "local-provider/fallback-review-model" },
  "auxiliary": { "review-fallback": "local-provider/model-x" },
  "notes": { "build": "why this model", "review": "why this one" }
}
```

A ready-to-copy template lives in the repository root as `matrix.example.json`.

- `models` (**required**): the roles above; `final` is a non-empty list. The
  plugin reports an invalid matrix instead of guessing.
- `singleSlot` (optional): provider ids that serve one resident model / one
  request slot. Never dispatch two subagents on a single-slot provider in
  parallel with different model ids — the second swaps the resident out
  (load/unload thrash, invalidates prompt cache). Same-model calls queue on the
  slot. Parallel lanes are valid only on providers **not** listed here.
- `allowedProviders.final` (optional): restrict which providers the final panel
  may use (e.g. cost policy). If the provider is exhausted, stop and ask the
  operator — never substitute another provider or a paid model.
- `fallback` (optional): explicit per-role fallback for **provider outage only** —
  `review` and/or `gate` (provider/model strings) and `final` (array). There is
  no fallback for `build` (never) or `coordinator`. Use it only when the role's
  configured provider/model is unavailable, and record `fallback_used: <role> →
  <model>` in `state.md`. If no fallback is configured, stop and ask the
  operator — never substitute silently.
- `auxiliary` (optional): extra installation roles.
- `notes` (optional): short rationale per role, rendered in the injected table.

If no matrix is configured, the injected section says so explicitly — ask the
operator to configure `orchestrator-matrix.json` before running a plan; never
guess an id.

## Resolution and invariants

- **Resolve at intake**: read the configured matrix for every role; verify the
  id is available in its provider's model list (local/OpenAI-compatible
  providers: `GET /v1/models`; remote: the provider's model list).
- **Matrix drift**: a configured id missing from the provider is drift — look
  up the measurement report (`references/measurement-feedback.md`) and the live
  provider list, or ask the operator; update the matrix before running the plan.
  Never invent a replacement id and never silently substitute a provider.
- **Independence**: the review role must not share weights with the builder.
- **Single-slot serialization**: for every provider listed in `singleSlot`,
  local review/auditor roles run serially with builds — never two different
  model ids in parallel.
- **No silent substitution**: a missing/unavailable model stops the lane and asks
  the operator unless the matrix defines an explicit `fallback` for that role —
  then the fallback is used **on outage only** and recorded as `fallback_used`
  in `state.md` (never for `build`, never as a preference).
- **Evidence gate unchanged**: clean-tree verification on the exact SHA stays
  mandatory regardless of which model fills the gate role.
- **Changing the matrix**: driven by evidence (eval pass@1, KPI) — see
  `references/measurement-feedback.md`. Promoting or swapping a model is a
  matrix edit, never a skill edit.
