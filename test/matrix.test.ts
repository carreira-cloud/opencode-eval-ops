import { describe, expect, test } from "bun:test"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { loadMatrix, renderMatrixSection } from "../src/matrix.ts"

const valid = {
  models: {
    build: "prov/build",
    gate: "prov/build",
    review: "remote/review",
    final: ["remote/a", "remote/b"],
    coordinator: "prov/build",
  },
  singleSlot: ["prov"],
  allowedProviders: { final: ["remote"] },
  fallback: { review: "prov/fallback-review" },
  auxiliary: { "review-fallback": "prov/aux" },
  notes: { build: "only build model" },
}

describe("loadMatrix", () => {
  test("accepts a valid matrix from plugin options", () => {
    const r = loadMatrix({ matrix: valid })
    expect(r.error).toBeUndefined()
    expect(r.source).toBe("plugin options.matrix")
    expect(r.matrix?.models.build).toBe("prov/build")
  })

  test("reads a matrix file via matrixFile", () => {
    const dir = mkdtempSync(join(tmpdir(), "matrix-test-"))
    const file = join(dir, "matrix.json")
    writeFileSync(file, JSON.stringify(valid))
    const r = loadMatrix({ matrixFile: file })
    expect(r.error).toBeUndefined()
    expect(r.source).toBe(file)
    expect(r.matrix?.models.final).toEqual(["remote/a", "remote/b"])
  })

  test("returns null matrix when nothing is configured", () => {
    const r = loadMatrix({ matrixFile: "/nonexistent/matrix-xyz.json" })
    expect(r.matrix).toBeNull()
    expect(r.error).toBeUndefined()
  })

  test("rejects missing build/review", () => {
    expect(loadMatrix({ matrix: { models: { build: "p/m" } } }).error).toContain("build")
    expect(loadMatrix({ matrix: { models: { review: "p/m" } } }).error).toContain("build")
  })

  test("rejects empty final array", () => {
    const r = loadMatrix({ matrix: { models: { build: "p/m", review: "r/m", final: [] } } })
    expect(r.error).toContain("final")
  })

  test("rejects fallback on build/coordinator and malformed fallback", () => {
    const b = loadMatrix({ matrix: { models: valid.models, fallback: { build: "p/m" } } })
    expect(b.error).toContain("fallback")
    const f = loadMatrix({ matrix: { models: valid.models, fallback: { final: "p/m" } } })
    expect(f.error).toContain("fallback.final")
    const r = loadMatrix({ matrix: { models: valid.models, fallback: "p/m" } })
    expect(r.error).toContain("fallback")
  })
})

describe("renderMatrixSection", () => {
  test("renders rows, single-slot, restriction, fallback and auxiliary", () => {
    const md = renderMatrixSection({ matrix: valid as any, source: "/tmp/matrix.json" })
    expect(md).toContain("## Configured model matrix (this installation)")
    expect(md).toContain("Source: /tmp/matrix.json")
    expect(md).toContain("| Build | `prov/build` | only build model |")
    expect(md).toContain("Final review panel")
    expect(md).toContain("remote/a, remote/b")
    expect(md).toContain("Single-slot providers")
    expect(md).toContain("`prov`")
    expect(md).toContain("Final panel provider restriction")
    expect(md).toContain("fallback")
    expect(md).toContain("`prov/fallback-review`")
    expect(md).toContain("`prov/aux`")
  })

  test("renders an explicit missing-matrix notice", () => {
    const md = renderMatrixSection({ matrix: null, source: null })
    expect(md).toContain("No model matrix configured")
    expect(md).toContain("Do not guess a model id")
  })

  test("renders an explicit invalid-matrix notice", () => {
    const md = renderMatrixSection({ matrix: null, source: "/tmp/m.json", error: "bad" })
    expect(md).toContain("Invalid model matrix")
    expect(md).toContain("/tmp/m.json")
    expect(md).toContain("bad")
  })
})
