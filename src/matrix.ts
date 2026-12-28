/**
 * Installation model matrix: role → provider/model policy.
 *
 * Pure module (no OpenCode runtime imports) so it can be unit-tested with
 * `bun test` and reused from the plugin server entrypoint. The ids live only
 * in the matrix file; the skill and agent name roles (see
 * `skills/opencode-subagent-orchestrator/references/model-matrix.md`).
 */
import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

export const DEFAULT_MATRIX_FILE = join(homedir(), ".config", "opencode", "orchestrator-matrix.json")

/** Installation model matrix (role → provider/model). */
export interface ModelMatrix {
  models: {
    build: string
    gate?: string
    review: string
    final?: string[]
    coordinator?: string
  }
  /** Providers that serve one resident model / one request slot — serialize different model ids. */
  singleSlot?: string[]
  /** Optional provider restriction per role (e.g. cost policy): `{ final: ["provider"] }`. */
  allowedProviders?: { final?: string[] }
  /**
   * Explicit fallback for a role when its configured provider/model is
   * unavailable (never for `build`). Used only on outage and recorded as
   * `fallback_used` in state.md — not a preference.
   */
  fallback?: { review?: string; gate?: string; final?: string[] }
  /** Extra installation-local roles (offline review fallback, auditors, ...). */
  auxiliary?: Record<string, string>
  /** Short rationale per role, rendered in the injected table. */
  notes?: Record<string, string>
}

export interface LoadedMatrix {
  matrix: ModelMatrix | null
  source: string | null
  error?: string
}

/**
 * Load the installation matrix from plugin options (`matrix` | `matrixFile`),
 * the `OPENCODE_EVAL_OPS_MATRIX` env var, or the default file.
 */
export function loadMatrix(options?: Record<string, unknown>): LoadedMatrix {
  try {
    let raw: any
    let source: string | null = null
    const optMatrix = options?.matrix
    if (optMatrix && typeof optMatrix === "object") {
      raw = optMatrix
      source = "plugin options.matrix"
    } else {
      const configured = typeof options?.matrixFile === "string" ? options.matrixFile : undefined
      const file = configured ?? process.env.OPENCODE_EVAL_OPS_MATRIX ?? DEFAULT_MATRIX_FILE
      if (file && existsSync(file)) {
        raw = JSON.parse(readFileSync(file, "utf8"))
        source = file
      }
    }
    if (!raw) return { matrix: null, source: null }
    const models = raw.models
    if (!models || typeof models.build !== "string" || typeof models.review !== "string") {
      return {
        matrix: null,
        source,
        error: "`models` must define at least string `build` and `review` (plus optional `gate`, `coordinator`, `final[]`)",
      }
    }
    if (models.final !== undefined && (!Array.isArray(models.final) || models.final.length === 0)) {
      return { matrix: null, source, error: "`models.final` must be a non-empty array of provider/model strings" }
    }
    const fallback = raw.fallback
    if (fallback !== undefined) {
      if (typeof fallback !== "object" || fallback === null || Array.isArray(fallback)) {
        return { matrix: null, source, error: "`fallback` must be an object ({ review?, gate?, final? })" }
      }
      if ("build" in fallback || "coordinator" in fallback) {
        return { matrix: null, source, error: "`fallback` is not allowed for `build`/`coordinator` roles" }
      }
      for (const key of ["review", "gate"] as const) {
        if (fallback[key] !== undefined && typeof fallback[key] !== "string") {
          return { matrix: null, source, error: `\`fallback.${key}\` must be a provider/model string` }
        }
      }
      if (
        fallback.final !== undefined &&
        (!Array.isArray(fallback.final) || fallback.final.length === 0 || !fallback.final.every((v: unknown) => typeof v === "string"))
      ) {
        return { matrix: null, source, error: "`fallback.final` must be a non-empty array of provider/model strings" }
      }
    }
    return { matrix: raw as ModelMatrix, source }
  } catch (err) {
    return { matrix: null, source: null, error: err instanceof Error ? err.message : String(err) }
  }
}

function cell(text: string): string {
  return text.replace(/\|/g, "\\|")
}

/** Render the "Configured model matrix (this installation)" markdown section. */
export function renderMatrixSection(loaded: LoadedMatrix): string {
  const lines: string[] = ["## Configured model matrix (this installation)", ""]
  if (!loaded.matrix) {
    if (loaded.error) {
      lines.push(
        `**Invalid model matrix**${loaded.source ? ` (${loaded.source})` : ""}: ${loaded.error}. Ask the operator to fix it before running a plan; do not guess a model id.`,
      )
    } else {
      lines.push(
        "**No model matrix configured.** Ask the operator to configure `~/.config/opencode/orchestrator-matrix.json` (or the plugin's `options.matrix`) — see `references/model-matrix.md`. Do not guess a model id.",
      )
    }
    return lines.join("\n")
  }
  const m = loaded.matrix
  const notes = m.notes ?? {}
  lines.push(`Source: ${loaded.source ?? "plugin options"}`)
  lines.push("")
  lines.push("| Role | Provider/model | Notes |")
  lines.push("| --- | --- | --- |")
  const row = (role: string, value: string, noteKey: string) =>
    lines.push(`| ${role} | \`${value}\` | ${cell(notes[noteKey] ?? "")} |`)
  row("Build", m.models.build, "build")
  if (m.models.gate) row("Gate (build-verifier)", m.models.gate, "gate")
  row("Per-deliverable review", m.models.review, "review")
  if (m.models.final?.length) row("Final review panel", m.models.final.join(", "), "final")
  if (m.models.coordinator) row("Coordinator", m.models.coordinator, "coordinator")
  if (m.singleSlot?.length) {
    lines.push("")
    lines.push(
      `Single-slot providers (serialize; never two different model ids in parallel): ${m.singleSlot.map((s) => `\`${s}\``).join(", ")}.`,
    )
  }
  if (m.allowedProviders?.final?.length) {
    lines.push("")
    lines.push(`Final panel provider restriction: ${m.allowedProviders.final.map((s) => `\`${s}\``).join(", ")}.`)
  }
  if (m.fallback && Object.keys(m.fallback).length > 0) {
    lines.push("")
    lines.push("Fallback (only when the role's configured provider/model is unavailable; record `fallback_used` in state.md; builds never fall back):")
    if (m.fallback.review) lines.push(`- review → \`${m.fallback.review}\``)
    if (m.fallback.gate) lines.push(`- gate → \`${m.fallback.gate}\``)
    if (m.fallback.final?.length) lines.push(`- final → ${m.fallback.final.map((s) => `\`${s}\``).join(", ")}`)
  }
  if (m.auxiliary && Object.keys(m.auxiliary).length > 0) {
    lines.push("")
    lines.push("| Auxiliary role | Provider/model |")
    lines.push("| --- | --- |")
    for (const [role, model] of Object.entries(m.auxiliary)) lines.push(`| ${role} | \`${model}\` |`)
  }
  return lines.join("\n")
}
