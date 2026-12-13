"use client"

// The page Tags, Contexts and Cards share: a list where each row says what the item is used for, one sheet to
// rename it, change its icon, see its usage and remove it, and a remove step that moves what used it.
import { useCallback, useEffect, useMemo, useState, type ComponentProps, type ComponentType, type ReactNode } from "react"
import Link from "next/link"
import { ChevronLeft, ChevronRight, Plus } from "lucide-react"
import { BottomNav } from "@/components/layout/bottom-nav"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { TagIconPicker } from "@/components/settings/tag-icon-picker"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { ApiError } from "@/lib/api/client"
import { getLocalDateKey } from "@/lib/date-filters"
import { cn } from "@/lib/utils"
import type { TaxonomyKind } from "@/lib/domain/financial/taxonomy-merge"
import {
  activityHref,
  attachedLine,
  detailRows,
  isUsed,
  moveTargets,
  noneLabel,
  orderItems,
  removeButtonLabel,
  rowLine,
  usageFor,
  countLabel,
  type TaxonomyUsageMap,
} from "@/lib/domain/financial/taxonomy-usage"

export interface TaxonomyItem {
  id: string
  name: string
  icon_key?: string | null
  is_favorite?: boolean
}

type IconComponent = ComponentType<{ className?: string }>

export interface TaxonomyPageConfig {
  kind: TaxonomyKind
  /** "Tags". */
  title: string
  /** The line under the title. */
  intro: string
  /** "tag". */
  noun: string
  placeholder: string
  /** The line under the list, or nothing. */
  caption?: (count: number) => string | null
  /** The tile's icon for an item. */
  icon: (name: string, iconKey: string | null) => IconComponent
  /** Icon choices; cards have none. */
  picker?: {
    options: ComponentProps<typeof TagIconPicker>["iconOptions"]
    resolver: ComponentProps<typeof TagIconPicker>["iconResolver"]
    entityLabel?: string
    columns: ComponentProps<typeof TagIconPicker>["desktopGridColumns"]
    /** Keys the picker no longer offers read as Auto. */
    sanitize?: (key: string | null | undefined) => string
  }
  load: () => Promise<TaxonomyItem[]>
  create: (input: { name: string; icon_key: string | null }) => Promise<TaxonomyItem>
  update: (id: string, input: { name: string; icon_key: string | null }) => Promise<TaxonomyItem>
  /** Cards: make this the default, or stop it being one; returns the whole list again. */
  setDefault?: (id: string, isDefault: boolean) => Promise<TaxonomyItem[]>
  /** Cards keep their own order (default first). */
  order?: (items: TaxonomyItem[]) => TaxonomyItem[]
}

type Sheet = { mode: "new" } | { mode: "edit"; id: string } | { mode: "remove"; id: string }

function message(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.error.message
  return fallback
}

function Tile({ Icon, size = "md" }: { Icon: IconComponent; size?: "md" | "lg" | "sm" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center bg-secondary/70 text-foreground",
        size === "lg" ? "size-12 rounded-[14px] [&_svg]:size-[22px]" : size === "sm" ? "size-8 rounded-[9px] [&_svg]:size-4" : "size-9 rounded-[10px] [&_svg]:size-[18px]",
      )}
    >
      <Icon />
    </span>
  )
}

export function TaxonomyPage({ config }: { config: TaxonomyPageConfig }) {
  const authority = useFinancialAuthority()
  const { kind, noun } = config
  const today = getLocalDateKey()
  const month = today.slice(0, 7)

  const [items, setItems] = useState<TaxonomyItem[]>([])
  const [usage, setUsage] = useState<TaxonomyUsageMap | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [name, setName] = useState("")
  const [iconKey, setIconKey] = useState("")
  /** undefined: nothing picked; null: leave them without one. */
  const [target, setTarget] = useState<string | null | undefined>(undefined)
  const [isMutating, setIsMutating] = useState(false)
  const [sheetError, setSheetError] = useState<string | null>(null)

  const refreshUsage = useCallback(() => {
    authority.getTaxonomyUsage(month).then(setUsage).catch(() => setUsage(null))
  }, [authority, month])

  useEffect(() => {
    let cancelled = false
    config.load()
      .then((loaded) => { if (!cancelled) setItems(loaded) })
      .catch((err) => { if (!cancelled) setLoadError(message(err, `Unable to load ${noun}s`)) })
      .finally(() => { if (!cancelled) setIsLoading(false) })
    refreshUsage()
    return () => { cancelled = true }
  }, [config, noun, refreshUsage])

  const ordered = useMemo(() => (config.order ? config.order(items) : orderItems(kind, items, usage)), [config, items, kind, usage])
  const current = sheet && sheet.mode !== "new" ? items.find((item) => item.id === sheet.id) ?? null : null
  const currentUsage = current ? usageFor(usage, kind, current.id) : null
  const sanitize = config.picker?.sanitize ?? ((key: string | null | undefined) => key ?? "")

  const openNew = () => {
    setName("")
    setIconKey("")
    setSheetError(null)
    setSheet({ mode: "new" })
  }

  const openItem = (item: TaxonomyItem) => {
    setName(item.name)
    setIconKey(sanitize(item.icon_key))
    setSheetError(null)
    setSheet({ mode: "edit", id: item.id })
  }

  const close = () => {
    if (isMutating) return
    setSheet(null)
    setTarget(undefined)
  }

  const changed = current ? name.trim() !== current.name.trim() || iconKey !== sanitize(current.icon_key) : name.trim() !== ""

  const run = async (work: () => Promise<void>, fallback: string) => {
    setIsMutating(true)
    setSheetError(null)
    try {
      await work()
    } catch (err) {
      setSheetError(message(err, fallback))
    } finally {
      setIsMutating(false)
    }
  }

  const save = () => {
    const trimmed = name.trim()
    if (!trimmed || !changed || isMutating) return
    const input = { name: trimmed, icon_key: config.picker ? iconKey || null : null }
    if (sheet?.mode === "new") {
      void run(async () => {
        const created = await config.create(input)
        setItems((previous) => [...previous.filter((item) => item.id !== created.id), created])
        setSheet(null)
      }, `Unable to create ${noun}`)
    } else if (current) {
      void run(async () => {
        const updated = await config.update(current.id, input)
        setItems((previous) => previous.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)))
        setSheet(null)
      }, `Unable to save ${noun}`)
    }
  }

  const toggleDefault = () => {
    if (!current || !config.setDefault) return
    const setDefault = config.setDefault
    void run(async () => {
      setItems(await setDefault(current.id, !current.is_favorite))
    }, `Unable to change the default ${noun}`)
  }

  const startRemove = () => {
    if (!current) return
    setTarget(undefined)
    setSheetError(null)
    setSheet({ mode: "remove", id: current.id })
  }

  const remove = () => {
    if (!current || !currentUsage) return
    const used = isUsed(currentUsage)
    if (used && target === undefined) return
    const to = used ? target ?? null : null
    void run(async () => {
      await authority.mergeTaxonomy(kind, current.id, to)
      setItems((previous) => previous.filter((item) => item.id !== current.id))
      setSheet(null)
      setTarget(undefined)
      refreshUsage()
    }, `Unable to remove ${noun}`)
  }

  const SheetIcon = config.icon(name || current?.name || config.title, iconKey || null)
  const caption = config.caption?.(items.length) ?? null
  const targets = current && sheet?.mode === "remove" ? moveTargets(kind, items, current.id, usage) : []
  const targetItem = typeof target === "string" ? items.find((item) => item.id === target) ?? null : target

  const nameField = (
    <div className="flex items-end gap-3">
      <Tile Icon={SheetIcon} size="lg" />
      <label className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="px-1 text-[13px] font-semibold text-muted-foreground">Name</span>
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={config.placeholder}
          aria-label={`${config.title.slice(0, -1)} name`}
          className="h-12 rounded-xl text-base"
          autoFocus={sheet?.mode === "new"}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault()
              save()
            }
          }}
        />
      </label>
    </div>
  )

  const picker = config.picker && (
    <TagIconPicker
      tagName={name}
      value={iconKey}
      onChange={setIconKey}
      entityLabel={config.picker.entityLabel}
      iconOptions={config.picker.options}
      iconResolver={config.picker.resolver}
      desktopGridColumns={config.picker.columns}
      label={<p className="px-1 text-[13px] font-semibold text-muted-foreground">{sheet?.mode === "new" && !iconKey ? "Icon · picked from the name" : "Icon"}</p>}
    />
  )

  let title = `New ${noun}`
  let body: ReactNode = null
  let footer: ReactNode = null

  if (sheet?.mode === "new") {
    body = <div className="grid min-w-0 gap-5">{nameField}{picker}</div>
    footer = (
      <Button type="button" className="h-12 w-full rounded-full text-base font-semibold" disabled={!name.trim() || isMutating} onClick={save}>
        {isMutating ? "Adding..." : `Add ${noun}`}
      </Button>
    )
  } else if (sheet?.mode === "edit" && current && currentUsage) {
    title = current.name
    const rows = detailRows(kind, currentUsage)
    body = (
      <div className="grid min-w-0 gap-5">
        {nameField}
        {picker}
        {config.setDefault && (
          <div className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card px-4 py-2">
            <span className="text-sm text-muted-foreground">
              {current.is_favorite ? `Default. It comes first when you pick a ${noun}.` : `The default ${noun} comes first when you pick one.`}
            </span>
            <Button type="button" variant="outline" className="h-9 shrink-0 rounded-full" disabled={isMutating} onClick={toggleDefault}>
              {current.is_favorite ? "Stop using as default" : "Use as default"}
            </Button>
          </div>
        )}
        <dl aria-label="Usage" className="divide-y divide-border/70 rounded-2xl border border-border/70 bg-card px-4">
          {rows.length === 0 && (
            <div className="flex min-h-12 items-center justify-between gap-3 py-1">
              <dt className="text-sm text-muted-foreground">Used</dt>
              <dd className="text-[15px] font-medium">Not yet</dd>
            </div>
          )}
          {rows.map((row) => (
            <div key={row.label} className="flex min-h-12 items-center justify-between gap-3 py-1">
              <dt className="text-sm text-muted-foreground">{row.label}</dt>
              <dd className="text-right text-[15px] font-medium tabular-nums">{row.value}</dd>
            </div>
          ))}
          {currentUsage.count > 0 && (
            <div>
              <Link href={activityHref(kind, current.id)} className="flex min-h-12 items-center justify-between gap-3 py-1 text-[15px] font-medium">
                See in Activity
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </Link>
            </div>
          )}
        </dl>
      </div>
    )
    footer = (
      <div className="flex gap-2.5">
        <Button type="button" variant="outline" className="h-12 flex-1 rounded-full text-base font-semibold text-destructive hover:text-destructive" disabled={isMutating} onClick={startRemove}>
          Remove
        </Button>
        <Button type="button" className="h-12 flex-[2] rounded-full text-base font-semibold" disabled={!name.trim() || !changed || isMutating} onClick={save}>
          {isMutating ? "Saving..." : "Save"}
        </Button>
      </div>
    )
  } else if (sheet?.mode === "remove" && current && currentUsage) {
    title = `Remove ${current.name}`
    const used = isUsed(currentUsage)
    const ConfirmIcon = config.icon(current.name, current.icon_key ?? null)
    body = used ? (
      <div className="grid min-w-0 gap-4">
        <p className="px-1 text-[15px] leading-relaxed">{attachedLine(kind, current.name, currentUsage)}</p>
        <fieldset className="min-w-0">
          <legend className="sr-only">Move them to</legend>
          <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
            {kind !== "tag" && (
              <Choice name={noneLabel(kind)} meta="Leave them without one" checked={target === null} onSelect={() => setTarget(null)} />
            )}
            {targets.map((item) => (
              <Choice
                key={item.id}
                Icon={config.icon(item.name, item.icon_key ?? null)}
                name={item.name}
                meta={countLabel(usageFor(usage, kind, item.id).count, "transaction")}
                checked={target === item.id}
                onSelect={() => setTarget(item.id)}
              />
            ))}
          </div>
        </fieldset>
        {targets.length === 0 && kind === "tag" && (
          <p className="px-1 text-sm text-muted-foreground">Add another tag first, then move these to it.</p>
        )}
        <p className="px-1 text-[13px] text-muted-foreground">
          Most used first.{currentUsage.recurringCount > 0 ? ` Recurring bills on ${current.name} move too.` : ""}
        </p>
      </div>
    ) : (
      <div className="flex items-center gap-3">
        <Tile Icon={ConfirmIcon} />
        <p className="text-[15px] leading-relaxed">Nothing uses {current.name}. It is removed from your {noun}s.</p>
      </div>
    )
    footer = (
      <div className="grid gap-1.5">
        <Button
          type="button"
          variant="destructive"
          className="h-12 w-full rounded-full text-base font-semibold"
          disabled={isMutating || (used && target === undefined)}
          onClick={remove}
        >
          {isMutating ? "Removing..." : removeButtonLabel(kind, currentUsage, targetItem === null ? null : targetItem ?? undefined)}
        </Button>
        <Button type="button" variant="ghost" className="h-11 w-full rounded-full text-[15px] font-semibold" disabled={isMutating} onClick={() => setSheet({ mode: "edit", id: current.id })}>
          Cancel
        </Button>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <main className="mx-auto max-w-lg space-y-5 px-4 pb-6 pt-standalone-safe-top sm:px-5 lg:pt-8">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-3">
            <Link href="/settings" className="-ml-2 inline-flex" tabIndex={-1}>
              <Button variant="ghost" aria-label="Back to settings" className="h-11 gap-0.5 rounded-full px-2 pr-3 text-[15px] font-normal text-muted-foreground hover:text-foreground">
                <ChevronLeft className="size-5" aria-hidden="true" />Settings
              </Button>
            </Link>
            <Button type="button" variant="secondary" aria-label={`New ${noun}`} className="h-9 gap-1.5 rounded-full pl-3 pr-3.5 text-sm font-semibold" onClick={openNew}>
              <Plus className="size-4" aria-hidden="true" />New
            </Button>
          </div>
          <h1 className="px-1 text-[28px] font-bold leading-tight tracking-tight">{config.title}</h1>
          <p className="px-1 text-sm text-muted-foreground">{config.intro}</p>
        </div>

        {loadError && <p role="alert" className="px-1 text-sm text-destructive">{loadError}</p>}

        {isLoading ? (
          <div aria-busy="true" aria-label={`Loading ${noun}s`} className="h-64 animate-pulse rounded-2xl border border-border/70 bg-card" />
        ) : items.length === 0 ? (
          !loadError && (
            <div className="rounded-2xl border border-border/70 bg-card p-5">
              <p className="font-medium">No {noun}s yet</p>
              <p className="mt-1 text-sm text-muted-foreground">Add one with New, or while adding a transaction.</p>
            </div>
          )
        ) : (
          <section aria-label={config.title} className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
            {ordered.map((item) => {
              const itemUsage = usageFor(usage, kind, item.id)
              const line = usage ? rowLine(kind, itemUsage, today, { isDefault: item.is_favorite }) : ""
              const quiet = usage !== null && !isUsed(itemUsage)
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openItem(item)}
                  className="flex min-h-[62px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
                >
                  <Tile Icon={config.icon(item.name, item.icon_key ?? null)} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[15px] font-medium leading-tight", quiet && "text-muted-foreground")}>{item.name}</span>
                    <span className="mt-0.5 block min-h-4 truncate text-xs tabular-nums text-muted-foreground" data-testid="taxonomy-row-line">{line}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              )
            })}
          </section>
        )}

        {!isLoading && items.length > 0 && caption && <p className="px-1 text-xs text-muted-foreground">{caption}</p>}
      </main>

      <ResponsiveDialog
        open={sheet !== null}
        onOpenChange={(open) => { if (!open) close() }}
        title={title}
        mobileSize="compact"
        closeDisabled={isMutating}
        desktopClassName="sm:w-[min(calc(100dvw-2rem),35rem)] sm:max-w-[35rem]"
        headerClassName="px-4 pb-3 pt-2 sm:px-5 sm:py-4"
        bodyClassName="px-4 py-4 sm:px-5"
        footerClassName="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-5 sm:pt-4"
        footer={
          <div className="grid gap-2">
            {sheetError && <p role="alert" className="text-sm text-destructive">{sheetError}</p>}
            {footer}
          </div>
        }
      >
        {body}
      </ResponsiveDialog>

      <BottomNav />
    </div>
  )
}

function Choice({ Icon, name, meta, checked, onSelect }: { Icon?: IconComponent; name: string; meta: string; checked: boolean; onSelect: () => void }) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2">
      {Icon ? <Tile Icon={Icon} size="sm" /> : <span aria-hidden="true" className="size-8 shrink-0" />}
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[15px]", checked ? "font-semibold" : "font-medium")}>{name}</span>
        <span className="block text-xs text-muted-foreground">{meta}</span>
      </span>
      <input type="radio" name="taxonomy-move-target" checked={checked} onChange={onSelect} className="size-5 shrink-0 accent-primary" />
    </label>
  )
}
