import { Plugin, Skill } from "@opencode/plugin"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { loadMatrix, renderMatrixSection } from "./matrix.ts"
import { fileURLToPath } from "node:url"

/** Package root: src/ -> ../ */
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const SKILL_ID = "opencode-subagent-orchestrator"
const AGENT_ID = "Plan Orchestrator"

/** Orchestrator agent permissions (mirror of the orchestrator agent frontmatter + defaults). */
const ORCHESTRATOR_PERMISSIONS = [
  { action: "*", resource: "*", effect: "allow" },
  { action: "read", resource: "*.env", effect: "ask" },
  { action: "read", resource: "*.env.*", effect: "ask" },
  { action: "read", resource: "*.env.example", effect: "allow" },
  { action: "edit", resource: "*", effect: "deny" },
  { action: "edit", resource: ".orchestration/**", effect: "allow" },
  { action: "edit", resource: "**/.orchestration/**", effect: "allow" },
  { action: "subagent", resource: "*", effect: "allow" },
  { action: "skill", resource: "*", effect: "allow" },
  { action: "browser", resource: "*", effect: "deny" },
  { action: "skill", resource: "browser", effect: "deny" },
] as const

interface ParsedMarkdown {
  meta: Record<string, string>
  body: string
}

/** Split a markdown file's YAML frontmatter (flat key: value pairs) from its body. */
function parseMarkdown(raw: string): ParsedMarkdown {
  const meta: Record<string, string> = {}
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (!match) return { meta, body: raw }
  for (const line of match[1]!.split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
    if (!m) continue
    let value = m[2]!.trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    meta[m[1]!] = value
  }
  return { meta, body: raw.slice(match[0].length) }
}

function readSkill() {
  const path = join(ROOT, "skills", SKILL_ID, "SKILL.md")
  const parsed = parseMarkdown(readFileSync(path, "utf8"))
  return {
    path,
    name: parsed.meta.name ?? "OpenCode Subagent Orchestrator",
    description: parsed.meta.description ?? "",
    content: parsed.body,
  }
}

function readAgent() {
  const path = join(ROOT, "agents", "orchestrator.md")
  const parsed = parseMarkdown(readFileSync(path, "utf8"))
  return {
    description: parsed.meta.description ?? "",
    mode: "primary" as const,
    color: parsed.meta.color ?? "#8E44AD",
    system: parsed.body,
  }
}

const skillId = (id: string) => (Skill && (Skill as any).ID?.make ? (Skill as any).ID.make(id) : id)
const skillName = (name: string) => (Skill && (Skill as any).Name?.make ? (Skill as any).Name.make(name) : name)
const skillPath = (path: string) =>
  Skill && (Skill as any).Info?.fields?.path?.make ? (Skill as any).Info.fields.path.make(path) : path

/** Server entrypoint: registers the orchestrator skill/agent and injects the installation matrix. */
export default Plugin.define({
  id: "eval-ops.panel.server",
  async setup(ctx) {
    const loaded = loadMatrix(ctx.options as Record<string, unknown> | undefined)
    const matrixSection = renderMatrixSection(loaded)

    try {
      const skill = readSkill()
      const content = `${skill.content.trimEnd()}\n\n${matrixSection}\n`
      await ctx.skill.transform((editor) => {
        const existing = editor.get(skillId(SKILL_ID))
        if (existing) {
          editor.update(skillId(SKILL_ID), (s) => {
            s.name = skillName(skill.name)
            s.description = skill.description
            s.path = skillPath(skill.path)
            s.content = content
          })
        } else {
          editor.add({
            id: skillId(SKILL_ID),
            name: skillName(skill.name),
            description: skill.description,
            path: skillPath(skill.path),
            content,
          })
        }
      })
    } catch (err) {
      console.warn(`[opencode-eval-ops] skill registration failed: ${err instanceof Error ? err.message : err}`)
    }

    try {
      const agent = readAgent()
      const system = `${agent.system.trimEnd()}\n\n${matrixSection}\n`
      await ctx.agent.transform((editor) => {
        editor.update(AGENT_ID, (a) => {
          a.description = agent.description
          a.mode = agent.mode
          a.color = agent.color
          a.system = system
          a.permissions = ORCHESTRATOR_PERMISSIONS as any
        })
      })
    } catch (err) {
      console.warn(`[opencode-eval-ops] agent registration failed: ${err instanceof Error ? err.message : err}`)
    }
  },
})
