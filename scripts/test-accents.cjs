// Accent presets (lib/theme/accents.ts): every preset has light and dark blocks in globals.css that set
// the whole primary family with readable contrast, the pre-paint boot script knows the same ids, and no
// hard-coded Sage text colour is left behind to ignore the chosen accent.
require("./ts-loader.cjs")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")
const root = path.join(__dirname, "..")
const { ACCENTS, ACCENT_IDS, DEFAULT_ACCENT, ACCENT_STORAGE_KEY, isAccent } = require("../lib/theme/accents.ts")

const css = fs.readFileSync(path.join(root, "app/globals.css"), "utf8")
const boot = fs.readFileSync(path.join(root, "public/accent-boot.js"), "utf8")
const layout = fs.readFileSync(path.join(root, "app/layout.tsx"), "utf8")

const TOKENS = ["--primary", "--primary-foreground", "--primary-strong", "--primary-on-inverse", "--ring", "--sidebar-primary", "--sidebar-primary-foreground", "--sidebar-ring"]
const SEMANTIC = ["--background", "--card", "--destructive", "--success", "--warning", "--needs", "--wants", "--savings", "--chart-"]

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const block = (selector) => {
  const match = css.match(new RegExp(`(?:^|\\n)${escape(selector)}\\s*\\{([^}]*)\\}`))
  return match ? match[1] : null
}
const value = (body, token) => {
  const match = body && body.match(new RegExp(`\\n\\s*${escape(token)}:\\s*(#[0-9A-Fa-f]{6})\\s*;`))
  return match ? match[1] : null
}
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const lightRoot = block(":root")
const darkRoot = block(".dark")
const checks = []
const check = (label, passed) => checks.push([label, Boolean(passed)])

check("the ids, the options and the default agree", ACCENTS.map((a) => a.id).join() === ACCENT_IDS.join() && isAccent(DEFAULT_ACCENT) && !isAccent("neon") && !isAccent(undefined))
check("Sage is the plain :root and .dark values, with every token set", TOKENS.every((t) => value(lightRoot, t) && value(darkRoot, t)))

for (const accent of ACCENTS) {
  const light = accent.id === DEFAULT_ACCENT ? lightRoot : block(`:root[data-accent="${accent.id}"]`)
  const dark = accent.id === DEFAULT_ACCENT ? darkRoot : block(`:root.dark[data-accent="${accent.id}"]`)
  check(`${accent.id}: light and dark blocks set every primary token`, TOKENS.every((t) => value(light, t) && value(dark, t)))
  if (accent.id !== DEFAULT_ACCENT) {
    check(`${accent.id}: never changes a semantic colour`, !SEMANTIC.some((t) => light.includes(`${t}`) || dark.includes(`${t}`)))
  }
  if (!light || !dark) continue
  check(`${accent.id}: the swatch matches --primary`, value(light, "--primary") === accent.swatch.light && value(dark, "--primary") === accent.swatch.dark)
  check(`${accent.id}: light button text reads at 4.5:1`, contrast(value(light, "--primary"), value(light, "--primary-foreground")) >= 4.5)
  check(`${accent.id}: dark button text reads at 4.5:1`, contrast(value(dark, "--primary"), value(dark, "--primary-foreground")) >= 4.5)
  check(`${accent.id}: light primary stands out from the page at 3:1`, contrast(value(light, "--primary"), value(lightRoot, "--background")) >= 3)
  check(`${accent.id}: dark primary stands out from the card at 3:1`, contrast(value(dark, "--primary"), value(darkRoot, "--card")) >= 3)
  check(`${accent.id}: strong accent text reads at 4.5:1 on the page`, contrast(value(light, "--primary-strong"), value(lightRoot, "--background")) >= 4.5)
  check(`${accent.id}: accent text on the dark snackbar reads at 4.5:1`, contrast(value(light, "--primary-on-inverse"), value(lightRoot, "--foreground")) >= 4.5)
}

// The boot script applies a cached preset and ignores anything else.
const runBoot = (stored) => {
  const attributes = {}
  vm.runInNewContext(boot, {
    localStorage: { getItem: (key) => (key === ACCENT_STORAGE_KEY ? stored : null) },
    document: { documentElement: { setAttribute: (name, v) => { attributes[name] = v } } },
  })
  return attributes["data-accent"]
}
check("the boot script knows every preset but Sage", ACCENT_IDS.every((id) => runBoot(id) === (id === DEFAULT_ACCENT ? undefined : id)))
check("the boot script ignores unknown or missing values", runBoot("neon") === undefined && runBoot(null) === undefined)
check("the layout loads the boot script from <head>", /<head>[\s\S]*<script src="\/accent-boot\.js" \/>[\s\S]*<\/head>/.test(layout))

const sources = (dir) => fs.readdirSync(path.join(root, dir), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => fs.readFileSync(path.join(root, dir, f), "utf8"))
check("no hard-coded Sage text colours remain", ![...sources("app"), ...sources("components")].some((text) => /#4F5E46|#C9D8BE/i.test(text)))

const failed = checks.filter(([, passed]) => !passed)
for (const [label] of failed) console.error(`Accent check failed: ${label}`)
if (failed.length) process.exit(1)
console.log(`Accent checks passed: ${checks.length}/${checks.length}`)
