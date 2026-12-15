// Every screen that steps through months uses the one stepper in components/budget/month-selector.tsx:
// bare ‹ label › arrows with 44px targets. Overview and Insights put it centred at the top with the eye on
// the right; Activity and Settings > Budget put the short form beside the page title.
const fs = require("node:fs")
const path = require("node:path")
const root = path.join(__dirname, "..")
const read = (file) => fs.readFileSync(path.join(root, file), "utf8")

const stepper = read("components/budget/month-selector.tsx")
const overview = read("app/page.tsx")
const insights = read("app/insights/_components/insights-period-picker.tsx")
const activity = read("app/transactions/page.tsx")
const toolbar = read("app/transactions/_components/activity-toolbar.tsx")
const budget = read("app/settings/budget/page.tsx")

const checks = [
  ["the stepper's arrows are 44px and named for screen readers", stepper.includes("size-11") && stepper.includes("aria-label={`Previous ${unit}`}") && stepper.includes("aria-label={`Next ${unit}`}")],
  ["Overview uses the page stepper with the eye on the right", overview.includes("<MonthSelector currentMonth={currentMonth} onChange={setCurrentMonth} />") && overview.includes("<HideAmountsButton")],
  ["Insights uses the same stepper and eye as Overview", insights.includes("<PeriodStepper") && insights.includes("<HideAmountsButton") && !insights.includes("ChevronLeft")],
  ["Activity uses the short stepper beside its title; the old pill is gone", activity.includes('<MonthSelector currentMonth={month} onChange={changeMonth} size="inline"') && !/MonthPill/.test(activity + toolbar)],
  ["Settings > Budget uses the short stepper beside its title", budget.includes('maxMonth={lastMonth} size="inline"')],
]

const failed = checks.filter(([, passed]) => !passed)
for (const [label] of failed) console.error(`Month stepper contract failed: ${label}`)
if (failed.length) process.exit(1)
console.log(`Month stepper contract passed: ${checks.length}/${checks.length} checks`)
