/**
 * Transpile check for the plugin entrypoints (what OpenCode's Bun loader will
 * do). Runs in CI and locally: `bun scripts/check.ts`.
 */
import { readFileSync } from "node:fs"

const files = ["src/matrix.ts", "src/index.ts", "src/tui.tsx"]
const transpiler = new Bun.Transpiler({
  loader: "tsx",
  tsconfig: JSON.stringify({ compilerOptions: { jsx: "preserve", jsxImportSource: "@opentui/solid" } }),
})
let failed = false
for (const file of files) {
  try {
    const out = transpiler.transformSync(readFileSync(file, "utf8"))
    console.log(`ok ${file} (${out.length} bytes)`)
  } catch (err) {
    failed = true
    console.error(`FAIL ${file}: ${err instanceof Error ? err.message : err}`)
  }
}
if (failed) process.exit(1)
