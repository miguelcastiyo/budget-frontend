"use client"

import { useState } from "react"
import { AlertCircle, Check, ChevronDown, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { Card, Category, CsvImportMapping, CsvImportTagStrategyEntry, Tag } from "@/lib/domain/financial/app-types"
import type { CsvImportPlan, CsvRow } from "@/lib/domain/financial/csv"
import { cn } from "@/lib/utils"
import {
  CATEGORY_OPTIONS,
  IMPORT_STEPS,
  MAIN_FIELDS,
  MORE_FIELDS,
  categoryMapLine,
  checkLine,
  columnValues,
  importStepIndex,
  pluralize,
  problemLine,
  tagMatchLine,
  type CategorySetupMode,
  type CheckSummary,
  type ColumnField,
  type ImportStep,
  type ParsedCsv,
  firstRowPreview,
} from "../_lib/import-export"

const NONE = "__none"
const usd = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100)

export function ImportStepper({ step }: { step: ImportStep }) {
  const current = importStepIndex(step)
  return (
    <ol aria-label={`Step ${current + 1} of ${IMPORT_STEPS.length}`} className="flex gap-1.5">
      {IMPORT_STEPS.map((item, index) => (
        <li key={item.key} aria-current={index === current ? "step" : undefined} className="flex flex-1 flex-col gap-1.5">
          <span aria-hidden="true" className={cn("h-1 rounded-full", index <= current ? "bg-primary" : "bg-border")} />
          <span className={cn("text-[11px]", index === current ? "font-semibold text-foreground" : "font-medium text-muted-foreground")}>{item.label}</span>
        </li>
      ))}
    </ol>
  )
}

function StepHeading({ title, intro }: { title: string; intro?: string }) {
  return (
    <div className="space-y-1 px-1">
      <h3 className="text-2xl font-bold leading-tight tracking-tight">{title}</h3>
      {intro && <p className="text-sm text-muted-foreground">{intro}</p>}
    </div>
  )
}

/** Plain-words state of an import or undo whose outcome isn't known yet. */
export function RecoveryNotice({ message, blocked, busy, canRetry, onCheck, onRetry }: { message: string; blocked: boolean; busy: boolean; canRetry: boolean; onCheck: () => void; onRetry: () => void }) {
  return (
    <div role="status" className="rounded-2xl border border-border/70 bg-card p-4 text-sm">
      <p>{message}</p>
      {blocked && (
        <div className="mt-3 flex flex-wrap gap-2">
          {canRetry && <Button type="button" className="h-10 rounded-full" disabled={busy} onClick={onRetry}>Try again</Button>}
          <Button type="button" variant="outline" className="h-10 rounded-full bg-card" disabled={busy} onClick={onCheck}>Check again</Button>
        </div>
      )}
    </div>
  )
}

// ---------- Columns ----------

function ColumnRow({ field, headers, mapping, onChange, hint }: { field: { key: ColumnField; label: string; required: boolean; hint?: string }; headers: string[]; mapping: CsvImportMapping; onChange: (field: ColumnField, header: string | null) => void; hint?: string }) {
  const value = mapping[field.key]
  const used = new Set(Object.entries(mapping).filter(([key]) => key !== field.key).map(([, header]) => header))
  const id = `import-column-${field.key}`
  return (
    <div className="flex min-h-[52px] items-center gap-2.5 px-4 py-2">
      <span className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-sm font-medium">{field.label}{field.required && !value && <span className="text-destructive"> · needed</span>}</label>
        {(hint ?? field.hint) && <span className="mt-0.5 block text-xs text-muted-foreground">{hint ?? field.hint}</span>}
      </span>
      {value && <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
      <Select value={value ?? NONE} onValueChange={(next) => onChange(field.key, next === NONE ? null : next)}>
        <SelectTrigger id={id} aria-label={`Column for ${field.label}`} className={cn("h-9 w-[46%] max-w-[12rem] rounded-[10px] bg-card text-[13px]", !value && "border-dashed text-muted-foreground")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>Not in file</SelectItem>
          {headers.map((header) => <SelectItem key={header} value={header} disabled={used.has(header)}>{header}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  )
}

export function ColumnsStep({ parsed, fileName, mapping, onMappingChange, cards, cardForAll, onCardForAll, firstRow, year, missing, duplicate }: {
  parsed: ParsedCsv
  fileName: string
  mapping: CsvImportMapping
  onMappingChange: (field: ColumnField, header: string | null) => void
  cards: Card[]
  cardForAll: string
  onCardForAll: (name: string) => void
  firstRow: CsvRow | undefined
  year: number
  missing: string[]
  duplicate: boolean
}) {
  const moreMapped = MORE_FIELDS.some((field) => mapping[field.key])
  const [showMore, setShowMore] = useState(moreMapped)
  const matched = [...MAIN_FIELDS, ...MORE_FIELDS].filter((field) => mapping[field.key]).length
  const preview = firstRowPreview(firstRow, year)
  return (
    <div className="space-y-4">
      <p className="px-1 text-[13px] text-muted-foreground">{fileName} · {pluralize(parsed.rows.length, "row")}</p>
      <StepHeading title="Match the columns" intro={matched > 0 ? `We matched ${matched} from the column names. Change any that are wrong.` : "Pick which column holds each field."} />

      {preview && (
        <section aria-label="First row preview" className="space-y-1.5">
          <p className="px-1 text-[13px] font-semibold text-muted-foreground">The first row will look like this</p>
          <div className="flex items-start justify-between gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3" data-testid="import-first-row">
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-medium">{preview.expense}</span>
              <span className="block truncate text-[13px] text-muted-foreground">{preview.meta || "No date yet"}</span>
              {preview.problem && <span className="mt-1 block text-xs text-destructive">{preview.problem}</span>}
            </span>
            {preview.amount && <span className="shrink-0 text-[15px] font-semibold tabular-nums">{preview.amount}</span>}
          </div>
        </section>
      )}

      <section aria-label="Columns" className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
        {MAIN_FIELDS.map((field) => (
          <div key={field.key}>
            <ColumnRow field={field} headers={parsed.headers} mapping={mapping} onChange={onMappingChange} hint={field.key === "card" && !mapping.card ? "Optional · or pick one card for all" : undefined} />
            {field.key === "card" && !mapping.card && cards.length > 0 && (
              <div className="flex items-center gap-2.5 px-4 pb-3">
                <span className="flex-1 text-xs text-muted-foreground">Card for every row</span>
                <Select value={cardForAll || NONE} onValueChange={(next) => onCardForAll(next === NONE ? "" : next)}>
                  <SelectTrigger aria-label="Card for every row" className="h-9 w-[46%] max-w-[12rem] rounded-[10px] bg-card text-[13px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>No card</SelectItem>
                    {cards.map((card) => <SelectItem key={card.id} value={card.name}>{card.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        ))}
        {showMore && MORE_FIELDS.map((field) => <ColumnRow key={field.key} field={field} headers={parsed.headers} mapping={mapping} onChange={onMappingChange} />)}
      </section>
      {!showMore && (
        <button type="button" className="px-1 text-sm font-semibold text-primary" onClick={() => setShowMore(true)}>More fields: Budget group, Context, Split</button>
      )}
      {missing.length > 0 && <p className="px-1 text-xs text-destructive">Pick a column for {missing.join(", ")}.</p>}
      {duplicate && <p className="px-1 text-xs text-destructive">Each column can fill only one field.</p>}
    </div>
  )
}

// ---------- Questions ----------

function QuestionCard({ title, summary, open, onOpen, children, label }: { title: string; summary: string; open: boolean; onOpen: () => void; children: React.ReactNode; label: string }) {
  if (!open) {
    return (
      <section aria-label={label} className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3.5">
        <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-success/15 text-success"><Check className="size-3.5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">{title}</span>
          <span className="block text-[13px] text-muted-foreground">{summary}</span>
        </span>
        <button type="button" className="text-sm font-semibold text-primary" aria-label={`Change ${label.toLowerCase()}`} onClick={onOpen}>Change</button>
      </section>
    )
  }
  return (
    <section aria-label={label} className="space-y-3 rounded-2xl border border-border/70 bg-card px-4 py-3.5">
      <div>
        <h4 className="text-[15px] font-semibold">{title}</h4>
        <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">{summary}</p>
      </div>
      {children}
    </section>
  )
}

function Pills<T extends string>({ options, value, onChange, label }: { options: Array<{ value: T; label: string }>; value: T; onChange: (value: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)} className={cn("h-9 rounded-full border px-3.5 text-[13px] font-semibold transition-colors", value === option.value ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:bg-accent/50")}>
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function QuestionsStep({ parsed, mapping, yearless, year, onYear, categoryMode, categoryValueMap, onCategoryValue, defaultCategory, onDefaultCategory, tagValueMap, onTagValue, tags }: {
  parsed: ParsedCsv
  mapping: CsvImportMapping
  yearless: { count: number; example: string | null }
  year: string
  onYear: (year: string) => void
  categoryMode: CategorySetupMode
  categoryValueMap: Record<string, Category>
  onCategoryValue: (label: string, category: Category) => void
  defaultCategory: Category
  onDefaultCategory: (category: Category) => void
  tagValueMap: Record<string, CsvImportTagStrategyEntry>
  onTagValue: (label: string, entry: CsvImportTagStrategyEntry) => void
  tags: Tag[]
}) {
  const tagLabels = columnValues(parsed.rows, mapping.tag)
  const groupLabels = columnValues(parsed.rows, mapping.category)
  const allTagsMatch = tagLabels.every((item) => tagValueMap[item.value]?.mode === "existing")
  // A question the file answers itself starts folded; the others start open.
  const [open, setOpen] = useState(() => ({ dates: true, groups: categoryMode !== "exact_column", tags: !allTagsMatch }))
  const thisYear = new Date().getFullYear()
  const asked = (yearless.count > 0 ? 1 : 0) + 2
  return (
    <div className="space-y-4">
      <StepHeading title="A few questions" intro={`Only what this file leaves open. ${asked === 1 ? "1 question" : `${asked} questions`}, each with an answer filled in.`} />

      {yearless.count > 0 && (
        <QuestionCard label="Dates without a year" title="Dates without a year" summary={`${pluralize(yearless.count, "date")} like “${yearless.example}” have no year. Which year are they from?`} open={open.dates} onOpen={() => setOpen((value) => ({ ...value, dates: true }))}>
          <Pills label="Year" value={year} onChange={onYear} options={[thisYear, thisYear - 1, thisYear - 2].map((value) => ({ value: String(value), label: String(value) }))} />
        </QuestionCard>
      )}

      {categoryMode === "exact_column" ? (
        <QuestionCard label="Needs, Wants or Savings" title="Needs, Wants or Savings" summary={`Taken from the ${mapping.category} column`} open={false} onOpen={() => undefined}>{null}</QuestionCard>
      ) : categoryMode === "value_map" ? (
        <QuestionCard label="Needs, Wants or Savings" title="Needs, Wants or Savings" summary={open.groups ? `Sort the labels in the ${mapping.category} column. We guessed from their names.` : categoryMapLine(categoryValueMap)} open={open.groups} onOpen={() => setOpen((value) => ({ ...value, groups: true }))}>
          <div className="divide-y divide-border/70">
            {groupLabels.map((item) => (
              <div key={item.value} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-sm">{item.value} <span className="tabular-nums text-muted-foreground">· {item.count}</span></span>
                <Pills label={item.value} value={categoryValueMap[item.value] ?? "needs"} onChange={(category) => onCategoryValue(item.value, category)} options={CATEGORY_OPTIONS} />
              </div>
            ))}
          </div>
        </QuestionCard>
      ) : (
        <QuestionCard label="Needs, Wants or Savings" title="Needs, Wants or Savings" summary="Your file doesn’t say, so every row goes into one group. You can change any of them later." open onOpen={() => undefined}>
          <Pills label="Group for every row" value={defaultCategory} onChange={onDefaultCategory} options={CATEGORY_OPTIONS} />
        </QuestionCard>
      )}

      <QuestionCard label="Tags in your file" title="Tags in your file" summary={`${pluralize(tagLabels.length, "label")} in the ${mapping.tag} column. ${tagMatchLine(tagValueMap)}`} open={open.tags} onOpen={() => setOpen((value) => ({ ...value, tags: true }))}>
        <div className="divide-y divide-border/70">
          {tagLabels.map((item) => {
            const entry = tagValueMap[item.value]
            const value = entry?.mode === "existing" ? entry.tag_id : NONE
            return (
              <div key={item.value} className="flex items-center gap-2.5 py-2">
                <span className="min-w-0 flex-1 truncate text-sm">{item.value} <span className="tabular-nums text-muted-foreground">· {item.count}</span></span>
                <span aria-hidden="true" className="text-muted-foreground">→</span>
                <Select value={value} onValueChange={(next) => onTagValue(item.value, next === NONE ? { mode: "new", name: item.value } : { mode: "existing", tag_id: next })}>
                  <SelectTrigger aria-label={`Tag for ${item.value}`} className={cn("h-9 w-[46%] max-w-[11rem] rounded-[10px] text-[13px]", value === NONE ? "border-transparent bg-success/15 font-semibold text-success" : "bg-card")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}><span className="inline-flex items-center gap-1"><Plus className="size-3" aria-hidden="true" />New tag</span></SelectItem>
                    {tags.map((tag) => <SelectItem key={tag.id} value={tag.id}>{tag.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )
          })}
        </div>
      </QuestionCard>
    </div>
  )
}

// ---------- Check ----------

function LeftOutRow({ label, count, items }: { label: string; count: number; items: string[] }) {
  if (count === 0) return null
  return (
    <details className="group px-4">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm [&::-webkit-details-marker]:hidden">
        <span>{label}</span>
        <span className="inline-flex items-center gap-1 tabular-nums text-muted-foreground">{count.toLocaleString()} skipped<ChevronDown className="size-3.5 transition-transform group-open:rotate-180" aria-hidden="true" /></span>
      </summary>
      <ul className="space-y-1 pb-3 text-[13px] text-muted-foreground">
        {items.slice(0, 20).map((item, index) => <li key={index}>{item}</li>)}
        {items.length > 20 && <li>and {(items.length - 20).toLocaleString()} more</li>}
      </ul>
    </details>
  )
}

export function CheckStep({ checking, summary, plan, rows }: { checking: boolean; summary: CheckSummary | null; plan: CsvImportPlan | null; rows: CsvRow[] }) {
  if (checking || !summary || !plan) {
    return (
      <div className="space-y-4">
        <StepHeading title="Checking the file" intro="Reading every row. Nothing is saved yet." />
      </div>
    )
  }
  const byRow = new Map(rows.map((row) => [row.row, row]))
  const rowText = (row: CsvRow) => [row.date, row.expense.trim(), row.amount].filter(Boolean).join(" · ")
  const blankRows = rows.filter((row) => !row.amount.trim())
  const extras = [
    summary.newTags.length ? `${pluralize(summary.newTags.length, "new tag")}: ${summary.newTags.join(", ")}` : null,
    summary.newCards.length ? `${pluralize(summary.newCards.length, "new card")}: ${summary.newCards.join(", ")}` : null,
  ].filter(Boolean)
  const leftOut = summary.duplicates + summary.blankAmounts + summary.problems
  return (
    <div className="space-y-4">
      <StepHeading title={summary.count > 0 ? "Ready to import" : "Nothing to import"} />
      <section aria-label="What will be added" className="space-y-3 rounded-2xl border border-border/70 bg-card p-4" data-testid="import-check">
        <div>
          <p className="text-[34px] font-bold leading-10 tracking-tight tabular-nums">{summary.count.toLocaleString()}</p>
          <p className="text-sm text-muted-foreground tabular-nums">{checkLine(summary)}</p>
        </div>
        {summary.count > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {summary.groups.map((group) => (
              <div key={group.category} aria-label={`${group.label}: ${pluralize(group.count, "transaction")}, ${usd(group.cents)}`} className="rounded-xl bg-secondary/70 p-2.5">
                <p className="text-xs text-muted-foreground">{group.label}</p>
                <p className="text-[15px] font-semibold tabular-nums">{usd(group.cents)}</p>
                <p className="text-xs tabular-nums text-muted-foreground">{group.count.toLocaleString()}</p>
              </div>
            ))}
          </div>
        )}
        {extras.length > 0 && <p className="text-[13px] text-muted-foreground">Also adds {extras.join(" · ")}</p>}
      </section>

      {leftOut > 0 && (
        <section aria-labelledby="import-left-out" className="space-y-1.5">
          <h4 id="import-left-out" className="px-1 text-[13px] font-semibold text-muted-foreground">Left out</h4>
          <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
            <LeftOutRow label="Already here" count={summary.duplicates} items={plan.duplicates.map(rowText)} />
            <LeftOutRow label="Blank amount" count={summary.blankAmounts} items={blankRows.map(rowText)} />
            {summary.problems > 0 && (
              <div className="flex gap-2.5 px-4 py-3">
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{summary.problems === 1 ? "1 row can’t come in" : `${summary.problems.toLocaleString()} rows can’t come in`}</p>
                  <ul className="mt-1 space-y-1 text-[13px] leading-[18px] text-muted-foreground">
                    {plan.errors.slice(0, 20).map((error, index) => <li key={index}>{problemLine(error, byRow.get(error.row))}</li>)}
                    {plan.errors.length > 20 && <li>and {(plan.errors.length - 20).toLocaleString()} more</li>}
                  </ul>
                  <p className="mt-2 text-[13px] text-muted-foreground">Fix {summary.problems === 1 ? "it" : "them"} in the file and import it again, or go ahead without {summary.problems === 1 ? "it" : "them"}.</p>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
      <p className="px-1 text-xs text-muted-foreground">Nothing is saved until you tap Import. You can undo the whole import later from Import &amp; export.</p>
    </div>
  )
}
