// Every Playwright spec must belong to exactly one `test:e2e:<area>` script, or be listed below as
// needing a real backend. This keeps a new spec from being left out of the area runs.
const fs = require("node:fs")
const path = require("node:path")

const root = path.join(__dirname, "..")
const specDir = "tests/e2e"
const scripts = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).scripts

// Skipped by default; each must gate itself on an environment variable.
const backendOnly = ["encrypted-by-default.spec.ts", "real-backend-acceptance.spec.ts", "quick-capture-review.spec.ts", "session-hardening.spec.ts"]

const specs = fs.readdirSync(path.join(root, specDir)).filter((name) => name.endsWith(".spec.ts")).sort()
const areaScripts = Object.entries(scripts).filter(([name]) => name.startsWith("test:e2e:") && name !== "test:e2e:quick")

const failures = []
const owners = new Map(specs.map((spec) => [spec, []]))

for (const [name, command] of areaScripts) {
  if (!command.includes("--project=chromium")) failures.push(`${name} should run Chromium only`)
  for (const file of command.match(/tests\/e2e\/\S+/g) ?? []) {
    const spec = path.basename(file)
    if (!owners.has(spec)) failures.push(`${name} lists ${file}, which does not exist`)
    else owners.get(spec).push(name)
  }
}

for (const spec of backendOnly) {
  if (!owners.has(spec)) {
    failures.push(`backend-only list names ${spec}, which does not exist`)
    continue
  }
  if (owners.get(spec).length > 0) failures.push(`${spec} is backend-only but also in ${owners.get(spec).join(", ")}`)
  const source = fs.readFileSync(path.join(root, specDir, spec), "utf8")
  if (!source.includes("test.skip(") || !/process\.env\.[A-Z_]*E2E\b/.test(source)) failures.push(`${spec} is backend-only but has no test.skip gate on an *_E2E environment variable`)
}

for (const [spec, names] of owners) {
  if (backendOnly.includes(spec)) continue
  if (names.length === 0) failures.push(`${spec} is not in any test:e2e:<area> script (or the backend-only list)`)
  if (names.length > 1) failures.push(`${spec} is in more than one area: ${names.join(", ")}`)
}

if (failures.length > 0) {
  console.error("Browser test areas check failed:\n" + failures.map((failure) => `- ${failure}`).join("\n"))
  process.exit(1)
}
console.log(`Browser test areas check passed (${specs.length} specs, ${areaScripts.length} areas)`)
