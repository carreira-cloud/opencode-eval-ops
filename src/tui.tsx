import { Plugin, usePlugin } from "@opencode/plugin/tui"
import { For, Show, createEffect, createSignal, onCleanup } from "solid-js"
import { readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { execFile } from "node:child_process"
import { promisify } from "node:util"

const runExec = promisify(execFile)

interface Automation {
  id: string
  name: string
  status: string
  trigger?: { cron?: string; tz?: string }
  nextDueAt?: number
  runCount?: number
  lastOutcome?: string
}

/** Call the OpenCode API CLI (`opencode api <METHOD> <path>`) and parse its JSON. */
async function apiCall(method: string, path: string): Promise<any> {
  const { stdout } = await runExec("opencode", ["api", method, path], { maxBuffer: 4 * 1024 * 1024 })
  return JSON.parse(stdout)
}

/** The eval-ops automations registered in this OpenCode installation. */
async function listAutomations(): Promise<Automation[]> {
  const res = await apiCall("GET", "/api/experimental/automation")
  return ((res?.data ?? []) as Automation[]).filter((a) => a.name.toLowerCase().startsWith("eval-ops"))
}

/** Trigger an automation immediately (`POST /api/experimental/automation/<id>/run`). */
async function runAutomation(id: string): Promise<void> {
  await apiCall("POST", `/api/experimental/automation/${id}/run`)
}

function nextRunLabel(a: Automation): string {
  if (!a.nextDueAt) return a.status
  const d = new Date(a.nextDueAt)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${a.status} · next ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Command handler: pick (or match by argument) an eval-ops automation and run it now. */
async function runAutomationCommand(
  context: ReturnType<typeof usePlugin>,
  input?: string,
): Promise<void> {
  let automations: Automation[]
  try {
    automations = await listAutomations()
  } catch (err) {
    context.ui.toast.show({
      message: `eval-ops: cannot list automations (${err instanceof Error ? err.message : String(err)})`,
      variant: "error",
    })
    return
  }
  if (automations.length === 0) {
    context.ui.toast.show({
      message: "eval-ops: no automations named 'eval-ops: …' found — create them first (see llm-eval-ops docs)",
      variant: "error",
    })
    return
  }
  const query = (input ?? "").trim().toLowerCase()
  let target = query
    ? automations.find((a) => a.name.toLowerCase().includes(query)) ?? automations.find((a) => a.id === query)
    : undefined
  if (!target) {
    const picked = await context.ui.dialog.select({
      title: "Run eval-ops automation now",
      current: automations[0]?.id,
      options: automations.map((a) => ({
        title: a.name,
        value: a.id,
        description: nextRunLabel(a),
      })),
    })
    if (!picked) return
    target = automations.find((a) => a.id === picked)
  }
  if (!target) return
  try {
    await runAutomation(target.id)
    context.ui.toast.show({
      message: `eval-ops: started "${target.name}" — refresh the panel (r) when it finishes`,
      variant: "success",
    })
  } catch (err) {
    context.ui.toast.show({
      message: `eval-ops: failed to start "${target.name}" (${err instanceof Error ? err.message : String(err)})`,
      variant: "error",
    })
  }
}

const EVAL_OPS_DIR = process.env.EVAL_OPS_DIR ?? join(homedir(), "Projects", "llm-eval-ops")
const PANEL_NAME = "eval-ops.panel"
const REFRESH_MS = 30_000

interface KpiModel {
  model: string
  role: string
  sessions: number
  tokensIn: number
  tokensOut: number
  costUsd: number
  toolCalls: number
  toolErrorRate: number
  failedIdle: number
}
interface KpiReview {
  model: string
  approved: number
  changesRequested: number
  approvalRate: number
}
interface Kpi {
  generatedAt: string
  sessions: number
  models: KpiModel[]
  reviews: KpiReview[]
  orchestration: {
    totals: {
      deliverables: number
      builds: number
      reviewRounds: number
      subagentRuns: number
      buildsPerDeliverable: number | null
      reviewRoundsPerDeliverable: number | null
    }
  }
}
interface EvalSummary {
  model: string
  tasks: number
  passed: number
  passRate: number
  avgDurationMs: number
  avgTokensIn: number
  avgTokensOut: number
  avgToolCalls: number
}
interface Report {
  generatedAt: string
  mode: string
  models: EvalSummary[]
  matrix: Record<string, Record<string, boolean | null>>
}

function loadJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T
  } catch {
    return null
  }
}

function fmtTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0"
  if (n < 1000) return String(Math.round(n))
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)}k`
  return `${(n / 1_000_000).toFixed(2)}m`
}

function fmtMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0s"
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  return `${(ms / 60_000).toFixed(1)}m`
}

function pct(n: number): string {
  return `${(n * 100).toFixed(0)}%`
}

function shortModel(id: string): string {
  const name = id.includes("/") ? id.split("/").slice(1).join("/") : id
  return name.length > 24 ? `${name.slice(0, 22)}…` : name
}

function useEvalData() {
  const [kpi, setKpi] = createSignal<Kpi | null>(loadJson<Kpi>(join(EVAL_OPS_DIR, "data", "kpi.json")))
  const [report, setReport] = createSignal<Report | null>(loadJson<Report>(join(EVAL_OPS_DIR, "results", "report.json")))
  const [automations, setAutomations] = createSignal<Automation[]>([])
  const [updatedAt, setUpdatedAt] = createSignal(Date.now())
  const refreshAutomations = () => {
    void listAutomations()
      .then((list) => setAutomations(list))
      .catch(() => setAutomations([]))
  }
  const refresh = () => {
    setKpi(loadJson<Kpi>(join(EVAL_OPS_DIR, "data", "kpi.json")))
    setReport(loadJson<Report>(join(EVAL_OPS_DIR, "results", "report.json")))
    refreshAutomations()
    setUpdatedAt(Date.now())
  }
  createEffect(() => {
    refreshAutomations()
    const timer = setInterval(refresh, REFRESH_MS)
    onCleanup(() => clearInterval(timer))
  })
  return { kpi, report, automations, refresh, updatedAt }
}

function fmtNext(ts: number | undefined): string {
  if (!ts) return "-"
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function EvalOpsPanel() {
  const context = usePlugin()
  const { kpi, report, automations, refresh } = useEvalData()
  context.keymap.layer(() => ({
    commands: [
      { id: "eval-ops.close", title: "Close eval-ops panel", bind: "escape", run: () => context.ui.panel.close() },
      { id: "eval-ops.close.q", title: "Close eval-ops panel", bind: "q", run: () => context.ui.panel.close() },
      { id: "eval-ops.reload", title: "Reload eval-ops data", bind: "r", run: () => refresh() },
    ],
  }))
  const base = () => context.theme?.text?.base ?? "#cdd6f4"
  const muted = () => context.theme?.text?.muted ?? "#6c7086"
  const accent = () => context.theme?.text?.accent ?? base()
  const topModels = () => (kpi()?.models ?? []).slice(0, 8)
  const reviews = () => (kpi()?.reviews ?? []).slice(0, 8)
  const orchestration = () => kpi()?.orchestration?.totals
  const tasks = () => Object.keys(report()?.matrix ?? {})

  return (
    <box flexDirection="column" padding={1} gap={1}>
      <text fg={accent()}>eval-ops · KPIs and eval report</text>
      <Show
        when={kpi() || report()}
        fallback={
          <box flexDirection="column">
            <text fg={muted()}>No reports yet.</text>
            <text fg={muted()}>Run in {EVAL_OPS_DIR}:</text>
            <text fg={muted()}>  bun run dataset && bun run kpi</text>
            <text fg={muted()}>  bun run eval --model ... && bun run eval:report</text>
          </box>
        }
      >
        <Show when={kpi()}>
          <box flexDirection="column">
            <text fg={accent()}>Dataset</text>
            <text fg={muted()}>
              {kpi()!.sessions} sessions · generated {kpi()!.generatedAt.slice(0, 16).replace("T", " ")}
            </text>
          </box>
          <box flexDirection="column">
            <text fg={accent()}>Tokens and cost by model × role</text>
            <For each={topModels()}>
              {(m) => (
                <text fg={base()} wrapMode="none" truncate={true}>
                  {shortModel(m.model)} · {m.role} · {fmtTokens(m.tokensIn)}↓ {fmtTokens(m.tokensOut)}↑ · ${m.costUsd.toFixed(2)} · err {pct(m.toolErrorRate)} · {m.sessions} sess
                </text>
              )}
            </For>
          </box>
          <Show when={reviews().length > 0}>
            <box flexDirection="column">
              <text fg={accent()}>Reviewer acceptance (APPROVED vs CHANGES_REQUESTED)</text>
              <For each={reviews()}>
                {(r) => (
                  <text fg={base()} wrapMode="none" truncate={true}>
                    {shortModel(r.model)} · {r.approved}✓ {r.changesRequested}✗ · {pct(r.approvalRate)} (n={r.approved + r.changesRequested})
                  </text>
                )}
              </For>
            </box>
          </Show>
          <Show when={orchestration() && (orchestration()!.deliverables ?? 0) > 0}>
            <box flexDirection="column">
              <text fg={accent()}>Orchestration cost per deliverable</text>
              <text fg={base()}>
                {orchestration()!.deliverables} deliverables · {orchestration()!.builds} builds ({orchestration()!.buildsPerDeliverable?.toFixed(2) ?? "-"}/deliv) · {orchestration()!.reviewRounds} rounds ({orchestration()!.reviewRoundsPerDeliverable?.toFixed(2) ?? "-"}/deliv)
              </text>
            </box>
          </Show>
        </Show>

        <Show when={report()}>
          <box flexDirection="column">
            <text fg={accent()}>Eval report · pass@1 ({report()!.mode})</text>
            <For each={report()!.models}>
              {(m) => (
                <text fg={base()} wrapMode="none" truncate={true}>
                  {shortModel(m.model)} · {pct(m.passRate)} ({m.passed}/{m.tasks}) · {fmtMs(m.avgDurationMs)} · {fmtTokens(m.avgTokensIn)}↓ · {m.avgToolCalls} tools
                </text>
              )}
            </For>
          </box>
          <Show when={tasks().length > 0}>
            <box flexDirection="column">
              <text fg={accent()}>Pass matrix (P pass, . fail, — not run)</text>
              <For each={tasks()}>
                {(task) => (
                  <text fg={muted()} wrapMode="none" truncate={true}>
                    {task}:{" "}
                    {report()!.models
                      .map((m) => {
                        const v = report()!.matrix[task]?.[m.model]
                        return `${shortModel(m.model)}=${v === null || v === undefined ? "—" : v ? "P" : "."}`
                      })
                      .join("  ")}
                  </text>
                )}
              </For>
            </box>
          </Show>
          <text fg={muted()}>
            report generated {report()!.generatedAt.slice(0, 16).replace("T", " ")}
          </text>
        </Show>

        <Show when={automations().length > 0}>
          <box flexDirection="column">
            <text fg={accent()}>Automations (cron)</text>
            <For each={automations()}>
              {(a) => (
                <text fg={a.lastOutcome === "failed" ? (context.theme?.text?.error ?? "#f38ba8") : base()} wrapMode="none" truncate={true}>
                  {a.name} · {a.status} · runs {a.runCount ?? 0}
                  {a.lastOutcome ? ` · last ${a.lastOutcome}` : ""} · next {fmtNext(a.nextDueAt)} · {a.id}
                </text>
              )}
            </For>
          </box>
        </Show>

        <text fg={muted()}>esc/q close · r reload · auto-refresh 30 s · /eval-ops opens · /eval-ops-run [dataset|smoke|full] triggers an automation</text>
      </Show>
    </box>
  )
}

/** TUI entrypoint: registers the eval-ops panel contribution and its command. */
export default Plugin.define({
  id: "eval-ops.panel.tui",
  setup(context) {
    context.ui.slot({
      append: "session.panel",
      render: (panel) => (
        <Show when={panel.name === PANEL_NAME}>
          <EvalOpsPanel />
        </Show>
      ),
    })
    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "eval-ops.open",
          title: "Open eval-ops KPIs",
          group: "Eval-ops",
          palette: true,
          slash: { name: "eval-ops", aliases: ["evalops", "kpi"] },
          run: () => {
            context.ui.panel.open(PANEL_NAME)
          },
        },
        {
          id: "eval-ops.run",
          title: "Run an eval-ops automation now",
          group: "Eval-ops",
          palette: true,
          slash: { name: "eval-ops-run", aliases: ["evalrun"], arguments: true },
          run: async (input) => {
            await runAutomationCommand(context, typeof input === "string" ? input : undefined)
          },
        },
      ],
    }))
  },
})
