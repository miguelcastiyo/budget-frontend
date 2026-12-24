// Color themes (lib/theme/accents.ts): every theme has light and dark blocks in globals.css that set its
// surfaces and text, the whole primary family with readable contrast, and a Needs, Wants and Savings trio
// that stays readable on its own card, apart from each other (also for deuteranopia) and apart from the
// overspent red. The pre-paint boot script knows the same ids and keeps the browser toolbar colour on the
// page colour, and no hard-coded Sage text colour is left
// to ignore the chosen theme.
require("./ts-loader.cjs")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")
const root = path.join(__dirname, "..")
const { ACCENTS, ACCENT_IDS, DEFAULT_ACCENT, ACCENT_STORAGE_KEY, isAccent } = require("../lib/theme/accents.ts")

const css = fs.readFileSync(path.join(root, "app/globals.css"), "utf8")
const boot = fs.readFileSync(path.join(root, "public/accent-boot.js"), "utf8")
const layout = fs.readFileSync(path.join(root, "app/layout.tsx"), "utf8")

const TOKENS = ["--primary", "--primary-foreground", "--primary-strong", "--primary-on-inverse", "--needs", "--wants", "--savings"]
const SURFACES = ["--background", "--foreground", "--card", "--popover", "--muted", "--muted-foreground", "--accent", "--border"]
const FIXED = ["--destructive", "--success", "--warning"]
// Tokens that always equal another, declared once in `:root, .auth-light` so every theme and mode follows.
const ALIASES = { "--card-foreground": "--foreground", "--popover-foreground": "--foreground", "--secondary": "--muted", "--secondary-foreground": "--foreground", "--accent-foreground": "--foreground", "--input": "--border", "--ring": "--primary" }
const CATEGORIES = ["needs", "wants", "savings"]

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
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
// CIE Lab distance (ΔE76) between two colours: about 2.3 is just noticeable; Sage's closest pair is 27.
const lab = (linear) => {
  const [r, g, b] = linear
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const [x, y, z] = [(r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, r * 0.2126 + g * 0.7152 + b * 0.0722, (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883].map(f)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
const distance = (a, b, see = (c) => c) => {
  const [p, q] = [lab(see(channels(a))), lab(see(channels(b)))]
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}
// How the colours look with deuteranopia, the most common colour blindness (Machado et al. 2009, severity 1).
const deuteranopia = (c) => [[0.367, 0.861, -0.228], [0.28, 0.673, 0.047], [-0.012, 0.043, 0.969]].map((row) => Math.min(1, Math.max(0, row[0] * c[0] + row[1] * c[1] + row[2] * c[2])))

const lightRoot = block(":root")
const darkRoot = block(".dark")
const checks = []
const check = (label, passed) => checks.push([label, Boolean(passed)])

const aliasBlock = block(":root, .auth-light")
const declares = (body, token) => new RegExp(`\\n\\s*${escape(token)}:`).test(body)
check("the aliases are declared once for <html> and .auth-light", Object.entries(ALIASES).every(([token, source]) => new RegExp(`\\n\\s*${escape(token)}:\\s*var\\(${escape(source)}\\)\\s*;`).test(aliasBlock)))
check(".auth-light sets every base token itself, and no alias", [...TOKENS.filter((t) => t.startsWith("--primary")), ...SURFACES].every((t) => value(block(".auth-light"), t)) && !Object.keys(ALIASES).some((t) => declares(block(".auth-light"), t)))
check("the ids, the options and the default agree", ACCENTS.map((a) => a.id).join() === ACCENT_IDS.join() && isAccent(DEFAULT_ACCENT) && !isAccent("neon") && !isAccent(undefined))
check("Sage is the plain :root and .dark values, with every token set", TOKENS.every((t) => value(lightRoot, t) && value(darkRoot, t)))

check("Sage is the plain :root and .dark values, with every surface set", SURFACES.every((t) => value(lightRoot, t) && value(darkRoot, t)))

for (const accent of ACCENTS) {
  const light = accent.id === DEFAULT_ACCENT ? lightRoot : block(`:root[data-accent="${accent.id}"]`)
  const dark = accent.id === DEFAULT_ACCENT ? darkRoot : block(`:root.dark[data-accent="${accent.id}"]`)
  check(`${accent.id}: light and dark blocks set every primary and surface token`, [...TOKENS, ...SURFACES].every((t) => value(light, t) && value(dark, t)))
  check(`${accent.id}: light and dark blocks leave the aliases alone`, !Object.keys(ALIASES).some((t) => declares(light, t) || declares(dark, t)))
  if (accent.id !== DEFAULT_ACCENT) {
    check(`${accent.id}: never changes success, warning or destructive`, !FIXED.some((t) => light.includes(t) || dark.includes(t)))
  }
  if (!light || !dark) continue
  for (const [mode, body, base] of [["light", light, lightRoot], ["dark", dark, darkRoot]]) {
    const colors = accent[mode]
    const [page, card, text, muted, red] = [value(body, "--background"), value(body, "--card"), value(body, "--foreground"), value(body, "--muted-foreground"), value(base, "--destructive")]
    check(`${accent.id} ${mode}: the picker swatches match the CSS`, ["background", "card", "border", "primary", ...CATEGORIES].every((key) => value(body, `--${key}`) === colors[key]))
    check(`${accent.id} ${mode}: text reads at 7:1 on the page and the card`, contrast(text, page) >= 7 && contrast(text, card) >= 7)
    check(`${accent.id} ${mode}: secondary text reads at 4.5:1 on the page and the card`, contrast(muted, page) >= 4.5 && contrast(muted, card) >= 4.5)
    check(`${accent.id} ${mode}: error text reads at 4:1 on the page and the card, as on Sage`, contrast(red, page) >= 4 && contrast(red, card) >= 4)
    check(`${accent.id} ${mode}: borders show on the card`, distance(value(body, "--border"), card) >= 8)
    check(`${accent.id} ${mode}: Needs, Wants and Savings stand out from the card at 3:1`, CATEGORIES.every((key) => contrast(colors[key], card) >= 3))
    check(`${accent.id} ${mode}: Savings label text reads at least as well as Sage's (3.5:1 on the page)`, contrast(colors.savings, page) >= 3.5)
    for (const [a, b] of [["needs", "wants"], ["wants", "savings"], ["needs", "savings"]]) {
      check(`${accent.id} ${mode}: ${a} and ${b} are far apart`, distance(colors[a], colors[b]) >= 24)
      check(`${accent.id} ${mode}: ${a} and ${b} are far apart with deuteranopia`, distance(colors[a], colors[b], deuteranopia) >= 20)
    }
    check(`${accent.id} ${mode}: Needs doesn't look like the primary`, distance(colors.needs, colors.primary) >= 25)
    check(`${accent.id} ${mode}: no category looks like the overspent red`, CATEGORIES.every((key) => distance(colors[key], red) >= 30))
    check(`${accent.id} ${mode}: accent text and the check circle on the snackbar read at 4.5:1`, contrast(value(body, "--primary-on-inverse"), text) >= 4.5)
    check(`${accent.id} ${mode}: button text reads at 4.5:1`, contrast(value(body, "--primary"), value(body, "--primary-foreground")) >= 4.5)
    check(`${accent.id} ${mode}: primary stands out from the page and the card at 3:1`, contrast(value(body, "--primary"), page) >= 3 && contrast(value(body, "--primary"), card) >= 3)
  }
  check(`${accent.id}: strong accent text reads at 4.5:1 on the page`, contrast(value(light, "--primary-strong"), value(light, "--background")) >= 4.5)
}

// Each theme looks different: no two share a Wants colour or a page colour.
for (const mode of ["light", "dark"]) {
  check(`every theme has its own ${mode} Wants colour`, new Set(ACCENTS.map((a) => a[mode].wants)).size === ACCENTS.length)
  check(`every theme has its own ${mode} page colour`, new Set(ACCENTS.map((a) => a[mode].background)).size === ACCENTS.length)
}

// The boot script applies a cached preset, ignores anything else, and keeps the page's only theme-color
// tag on the page colour of the current theme and mode. `html` is the <html> class next-themes sets.
const runBoot = (stored, { html = "", systemDark = false } = {}) => {
  const attributes = { class: html }
  const head = { children: [], appendChild(node) { this.children.push(node) } }
  let observed = null
  vm.runInNewContext(boot, {
    localStorage: { getItem: (key) => (key === ACCENT_STORAGE_KEY ? stored : null) },
    document: {
      documentElement: { setAttribute: (name, v) => { attributes[name] = v }, getAttribute: (name) => attributes[name] ?? null },
      head,
      createElement: () => ({ name: "", content: "" }),
    },
    window: { matchMedia: () => ({ matches: systemDark }) },
    MutationObserver: class { constructor(callback) { this.callback = callback } observe(_target, options) { observed = { callback: this.callback, options } } },
  })
  const meta = head.children[0]
  return {
    accent: attributes["data-accent"],
    added: head.children.length === 1 && meta.name === "theme-color",
    color: () => meta.content,
    // Changes <html> the way next-themes or applyAccent would, then tells the observer.
    set: (name, v) => { if (v === undefined) delete attributes[name]; else attributes[name] = v; observed.callback([]) },
    observes: observed && observed.options.attributes && ["class", "data-accent"].every((name) => observed.options.attributeFilter.includes(name)),
  }
}
check("the boot script knows every preset but Sage", ACCENT_IDS.every((id) => runBoot(id).accent === (id === DEFAULT_ACCENT ? undefined : id)))
check("the boot script ignores unknown or missing values", runBoot("neon").accent === undefined && runBoot(null).accent === undefined && runBoot("constructor").accent === undefined)
check("the boot script adds one theme-color tag and watches <html>", runBoot("ocean").added && runBoot("ocean").observes)
// React adopts a <meta> already in <head> whose content matches one it renders, so a second theme-color
// from `viewport` would take over the boot script's tag after a navigation.
check("the layout renders no theme-color of its own", !/themeColor/.test(layout.replace(/\/\/.*$/gm, "")))
for (const accent of ACCENTS) {
  check(`${accent.id}: the toolbar colour is the light page colour`, runBoot(accent.id, { html: "light" }).color() === accent.light.background)
  check(`${accent.id}: the toolbar colour is the dark page colour`, runBoot(accent.id, { html: "dark" }).color() === accent.dark.background)
}
check("before next-themes sets a class, the toolbar follows the device", runBoot("plum", { systemDark: true }).color() === ACCENTS.find((a) => a.id === "plum").dark.background && runBoot("plum").color() === ACCENTS.find((a) => a.id === "plum").light.background)
check("an app setting of light or dark beats the device", runBoot("ink", { html: "light", systemDark: true }).color() === ACCENTS.find((a) => a.id === "ink").light.background)
{
  const sage = ACCENTS.find((a) => a.id === DEFAULT_ACCENT)
  const ocean = ACCENTS.find((a) => a.id === "ocean")
  const page = runBoot(null, { html: "light" })
  page.set("data-accent", "ocean")
  const afterAccent = page.color()
  page.set("class", "dark")
  const afterDark = page.color()
  page.set("data-accent", undefined)
  check("the toolbar follows a theme change, a light or dark change and a sign-out", afterAccent === ocean.light.background && afterDark === ocean.dark.background && page.color() === sage.dark.background)
  page.set("data-accent", "teal")
  check("a retired theme on <html> shows Sage's toolbar colour", page.color() === sage.dark.background)
}
check("the layout loads the boot script from <head>", /<head>[\s\S]*<script src="\/accent-boot\.js" \/>[\s\S]*<\/head>/.test(layout))

const sources = (dir) => fs.readdirSync(path.join(root, dir), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => fs.readFileSync(path.join(root, dir, f), "utf8"))
check("no hard-coded Sage text colours remain", ![...sources("app"), ...sources("components")].some((text) => /#4F5E46|#C9D8BE/i.test(text)))

const failed = checks.filter(([, passed]) => !passed)
for (const [label] of failed) console.error(`Accent check failed: ${label}`)
if (failed.length) process.exit(1)
console.log(`Accent checks passed: ${checks.length}/${checks.length}`)
