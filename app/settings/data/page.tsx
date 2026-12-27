"use client"

import { useSnackbar } from "@/components/common/snackbar"
import { SubpageHeader } from "@/components/layout/subpage-header"
import { tabBack } from "@/lib/navigation/origin"
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Loader2 } from "lucide-react"
import { BottomNav } from "@/components/layout/bottom-nav"
import { Button } from "@/components/ui/button"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { ResponsiveConfirmDialog } from "@/components/ui/responsive-confirm-dialog"
import { ApiError } from "@/lib/api/client"
import type { Card, Category, CsvImportMapping, CsvImportTagStrategyEntry, DataRunItem, Tag } from "@/lib/domain/financial/app-types"
import type { CsvImportPlan } from "@/lib/domain/financial/csv"
import { getLocalDateKey } from "@/lib/date-filters"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { useAuth } from "@/components/auth/auth-provider"
import { csvOperationConfirmed, prepareEncryptedCsvImport, prepareEncryptedCsvRollback } from "@/lib/privacy/encrypted-authority/import-operations"
import { CheckStep, ColumnsStep, ImportStepper, QuestionsStep, RecoveryNotice } from "./_components/import-flow"
import { ExportRow, ExportSheet, ImportCard, RunsList, UndoDetails } from "./_components/data-page"
import { useDataRuns } from "./_hooks/use-data-runs"
import { useAssistantSnapshot } from "./_hooks/use-assistant-snapshot"
import { AssistantRow, AssistantSnapshotSheet } from "./_components/assistant-snapshot-sheet"
import { clearDataOperation, forgetPreparedDataOperation, preparedDataOperation, readDataRecovery, rememberDataOperation, type DataRecoveryMarker } from "./_lib/data-recovery"
import {
  checkSummary,
  csvRows,
  defaultCategoryMap,
  defaultTagValueMap,
  exportFileName,
  exportFilters,
  hasDuplicateColumn,
  importRunIdFromDataRun,
  isGroupColumn,
  missingRequired,
  CsvFormatError,
  parseCsvText,
  pluralize,
  previousImportStep,
  suggestMapping,
  undoState,
  yearlessDates,
  type CategorySetupMode,
  type ColumnField,
  type ExportRange,
  type ImportStep,
  type ParsedCsv,
} from "./_lib/import-export"

function importPlanSignature(plan: CsvImportPlan): string {
  return JSON.stringify({ accepted: plan.accepted.map((item) => item.importFingerprint).sort(), errors: plan.errors, duplicates: plan.duplicates.map((item) => item.row), skipped: plan.skippedBlankAmountRows })
}

const noun = (marker: DataRecoveryMarker) => (marker.kind === "import" ? "import" : "undo")
const MESSAGES = {
  inProgress: "Your last import or undo is still being saved.",
  checking: "Checking whether your last import or undo was saved…",
  confirmed: (marker: DataRecoveryMarker) => `Your last ${noun(marker)} was saved.`,
  unresolved: "Your last import or undo may not have been saved. Check again, or try it again: it sends exactly the same change, so nothing is saved twice.",
  uncertain: "We couldn’t confirm it was saved. Try again sends exactly the same change, so nothing is saved twice.",
  storage: "We couldn’t check your last import or undo. Import and Undo stay paused until it can be checked.",
}

export default function DataSettingsPage() {
  const { profile } = useAuth()
  const account = profile?.id == null ? "" : String(profile.id)
  const router = useRouter()
  const searchParams = useSearchParams()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const chooseRef = useRef<HTMLDivElement>(null)
  const { dataRuns, isLoadingRuns, runsError, loadDataRuns } = useDataRuns(50)
  const authority = useFinancialAuthority()

  // Undo
  const [undoTarget, setUndoTarget] = useState<DataRunItem | null>(null)
  const [undoError, setUndoError] = useState<string | null>(null)
  const [undoingId, setUndoingId] = useState<string | null>(null)

  // Import
  const [flowOpen, setFlowOpen] = useState(false)
  const [step, setStep] = useState<ImportStep>("columns")
  const [fileName, setFileName] = useState("")
  const [parsed, setParsed] = useState<ParsedCsv | null>(null)
  const [mapping, setMapping] = useState<CsvImportMapping>({})
  const [categoryMode, setCategoryMode] = useState<CategorySetupMode>("default")
  const [categoryValueMap, setCategoryValueMap] = useState<Record<string, Category>>({})
  const [defaultCategory, setDefaultCategory] = useState<Category>("wants")
  const [tagValueMap, setTagValueMap] = useState<Record<string, CsvImportTagStrategyEntry>>({})
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [cardForAll, setCardForAll] = useState("")
  const [tags, setTags] = useState<Tag[]>([])
  const [cards, setCards] = useState<Card[]>([])
  const [plan, setPlan] = useState<CsvImportPlan | null>(null)
  const [isReading, setIsReading] = useState(false)
  const [isChecking, setIsChecking] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  // Why a chosen file can't be read. What went well goes to the snackbar.
  const [fileError, setFileError] = useState<string | null>(null)
  const snackbar = useSnackbar()

  // Recovery of an import or undo whose outcome isn't known
  const [recoveryBlocked, setRecoveryBlocked] = useState(true)
  const [recoveryBusy, setRecoveryBusy] = useState(false)
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null)
  const recoveryInFlight = useRef(false)

  // Export
  const [exportOpen, setExportOpen] = useState(false)
  const [exportRange, setExportRange] = useState<ExportRange>("all")
  const [exportFrom, setExportFrom] = useState("")
  const [exportTo, setExportTo] = useState("")
  const [exportCount, setExportCount] = useState<number | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [isExporting, setIsExporting] = useState(false)

  // Copy for AI
  const assistantSnapshot = useAssistantSnapshot()

  useEffect(() => {
    if (searchParams.get("start_import") !== "1") return
    // A file picker needs a tap, so point at the button instead.
    chooseRef.current?.querySelector("button")?.focus()
    router.replace("/settings/data")
  }, [router, searchParams])

  async function checkDataRecovery() {
    if (!account || !authority.authority || recoveryInFlight.current) return
    recoveryInFlight.current = true
    setRecoveryBusy(true)
    setRecoveryBlocked(true)
    try {
      const marker = readDataRecovery(account)
      if (!marker) { setRecoveryBlocked(false); setRecoveryMessage(null); return }
      const operation = preparedDataOperation(account)
      if (operation?.inFlight) { setRecoveryMessage(MESSAGES.inProgress); return }
      setRecoveryMessage(MESSAGES.checking)
      await authority.authority.bootstrap()
      if (csvOperationConfirmed(authority.authority, marker.kind, marker.runId)) {
        clearDataOperation(account, marker)
        setRecoveryBlocked(false)
        setRecoveryMessage(MESSAGES.confirmed(marker))
        if (marker.kind === "import") resetImport()
        setFlowOpen(false)
        setUndoTarget(null)
        await loadDataRuns()
      } else {
        setRecoveryMessage(MESSAGES.unresolved)
      }
    } catch {
      setRecoveryMessage(MESSAGES.storage)
    } finally { recoveryInFlight.current = false; setRecoveryBusy(false) }
  }

  async function submitDataOperation(marker: DataRecoveryMarker): Promise<boolean> {
    const operation = preparedDataOperation(account)
    if (!operation || operation.authority.deref() !== authority.authority || operation.inFlight) return false
    recoveryInFlight.current = true
    operation.inFlight = true
    setRecoveryBusy(true)
    try {
      const activeAuthority = operation.authority.deref()
      if (!activeAuthority) throw new Error("ENCRYPTED_AUTHORITY_LOCKED")
      await activeAuthority.submitPreparedSourceDiff(operation.batch)
      clearDataOperation(account, marker)
      setRecoveryBlocked(false)
      setRecoveryMessage(null)
      return true
    } catch (error) {
      if (!operation.uncertain && error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) {
        clearDataOperation(account, marker)
        setRecoveryBlocked(false)
        setRecoveryMessage(null)
        if (marker.kind === "import") setImportError(error.error.message)
        else setUndoError(error.error.message)
      } else {
        operation.uncertain = true
        setRecoveryBlocked(true)
        setRecoveryMessage(MESSAGES.uncertain)
      }
      return false
    } finally {
      operation.inFlight = false
      recoveryInFlight.current = false
      setRecoveryBusy(false)
    }
  }

  async function retryDataRecovery() {
    try {
      const marker = readDataRecovery(account)
      if (!marker) { await checkDataRecovery(); return }
      if (await submitDataOperation(marker)) {
        setRecoveryMessage(MESSAGES.confirmed(marker))
        if (marker.kind === "import") resetImport()
        setFlowOpen(false)
        setUndoTarget(null)
        await loadDataRuns()
      }
    } catch { setRecoveryBlocked(true); setRecoveryMessage(MESSAGES.storage) }
  }

  // Effects re-check when the account or authority instance changes, using the latest check.
  const recheckDataRecovery = useEffectEvent(() => void checkDataRecovery())

  useEffect(() => {
    if (!account || !authority.authority) { if (account) forgetPreparedDataOperation(account); setRecoveryBlocked(true); return }
    recheckDataRecovery()
  }, [account, authority.authority])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === `budget.data-operation-recovery.${encodeURIComponent(account)}`) recheckDataRecovery()
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [account, authority.authority])

  // ---------- Import ----------

  function resetImport() {
    setStep("columns")
    setFileName("")
    setParsed(null)
    setMapping({})
    setCategoryMode("default")
    setCategoryValueMap({})
    setDefaultCategory("wants")
    setTagValueMap({})
    setYear(String(new Date().getFullYear()))
    setCardForAll("")
    setPlan(null)
    setImportError(null)
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  const rows = useMemo(() => (parsed ? csvRows(parsed, { mapping, categoryMode, categoryValueMap, defaultCategory, cardForAll }) : []), [parsed, mapping, categoryMode, categoryValueMap, defaultCategory, cardForAll])
  const yearless = useMemo(() => yearlessDates(parsed?.rows ?? [], mapping.date), [parsed, mapping.date])
  const missing = missingRequired(mapping)
  const duplicate = hasDuplicateColumn(mapping)
  const summary = useMemo(() => (plan ? checkSummary(plan) : null), [plan])
  const categoryErrors = plan?.errors.some((error) => error.field === "category") ?? false

  const handleFile = async (file: File | null) => {
    resetImport()
    setFileError(null)
    if (!file) return
    if (file.type !== "text/csv" && !file.name.toLowerCase().endsWith(".csv")) {
      setFileError("That isn’t a CSV file. Export a CSV from your bank or spreadsheet and choose it here.")
      return
    }
    if (!authority.isUnlocked) { setFileError("Unlock your Vault to import."); return }
    setIsReading(true)
    try {
      const next = parseCsvText(await file.text())
      if (next.headers.length === 0 || next.rows.length === 0) {
        setFileError(next.headers.length === 0 ? "This file needs a first row with column names." : "This file has column names but no rows.")
        if (fileInputRef.current) fileInputRef.current.value = ""
        return
      }
      const [existingTags, existingCards] = await Promise.all([authority.getImportTags(), authority.getCards()])
      const suggested = suggestMapping(next)
      setTags(existingTags)
      setCards(existingCards)
      setParsed(next)
      setFileName(file.name)
      setMapping(suggested.mapping)
      setCategoryMode(suggested.categoryMode)
      setCategoryValueMap(suggested.categoryMode === "value_map" && suggested.mapping.category ? defaultCategoryMap(next.rows, suggested.mapping.category) : {})
      setTagValueMap(defaultTagValueMap(next.rows, suggested.mapping.tag, existingTags))
      setStep("columns")
      setFlowOpen(true)
    } catch (error) {
      setFileError(error instanceof ApiError ? error.error.message : error instanceof CsvFormatError ? error.message : "We couldn’t read that file.")
      // Cleared so choosing the same file again, once fixed, is noticed.
      if (fileInputRef.current) fileInputRef.current.value = ""
    } finally {
      setIsReading(false)
    }
  }

  const handleMappingChange = (field: ColumnField, header: string | null) => {
    if (!parsed) return
    const next = { ...mapping }
    if (header) next[field] = header
    else delete next[field]
    setMapping(next)
    if (field === "tag") setTagValueMap(defaultTagValueMap(parsed.rows, header ?? undefined, tags))
    if (field === "category") {
      const mode: CategorySetupMode = !header ? "default" : isGroupColumn(parsed.rows, header) ? "exact_column" : "value_map"
      setCategoryMode(mode)
      setCategoryValueMap(mode === "value_map" && header ? defaultCategoryMap(parsed.rows, header) : {})
    }
    setPlan(null)
    setImportError(null)
  }

  const answersChanged = () => { setPlan(null); setImportError(null) }

  const buildPlan = () => authority.planCsvImport(rows, { year: Number(year) || new Date().getFullYear(), tagValueMap })

  const runCheck = async () => {
    setStep("check")
    setIsChecking(true)
    setImportError(null)
    try {
      setPlan(await buildPlan())
    } catch (error) {
      setImportError(error instanceof ApiError ? error.error.message : "We couldn’t check the file. Try again.")
    } finally {
      setIsChecking(false)
    }
  }

  const handleImport = async () => {
    if (!plan || plan.accepted.length === 0 || categoryErrors) return
    if (recoveryBlocked || recoveryInFlight.current || !authority.authority) return
    setIsImporting(true)
    setImportError(null)
    try {
      const fresh = await buildPlan()
      if (importPlanSignature(fresh) !== importPlanSignature(plan)) {
        setPlan(fresh)
        setImportError("Something changed since the check, so it ran again. Look it over and import.")
        return
      }
      const current = authority.authority
      const batch = await prepareEncryptedCsvImport(current, fresh, fileName)
      const marker: DataRecoveryMarker = { kind: "import", runId: fresh.batchId }
      rememberDataOperation(account, marker, { authority: new WeakRef(current), batch, uncertain: false, inFlight: false })
      setRecoveryBlocked(true)
      if (await submitDataOperation(marker)) {
        snackbar.show({ text: `Imported ${pluralize(fresh.accepted.length, "transaction")} from ${fileName}` })
        setFlowOpen(false)
        resetImport()
        await loadDataRuns()
      }
    } catch (error) {
      setImportError(error instanceof ApiError ? error.error.message : "We couldn’t prepare the import, so nothing was saved. Try again.")
    } finally {
      setIsImporting(false)
    }
  }

  const busy = isReading || isChecking || isImporting
  const closeFlow = () => { if (!busy && !recoveryBlocked) setFlowOpen(false) }
  const back = () => { const previous = previousImportStep(step); if (previous) { setImportError(null); setStep(previous) } }

  // ---------- Undo ----------

  const handleUndo = async () => {
    if (!undoTarget || recoveryBlocked || recoveryInFlight.current || !authority.authority) return
    const importRunId = importRunIdFromDataRun(undoTarget)
    if (!importRunId) { setUndoError("We couldn’t find this import."); return }
    setUndoingId(undoTarget.id)
    setUndoError(null)
    try {
      // An older import gets its transactions linked to it first; that writes nothing else.
      if (undoState(undoTarget) === "repair_first") await authority.repairCsvImportLineage(undoTarget.id)
      const current = authority.authority
      const batch = await prepareEncryptedCsvRollback(current, importRunId)
      const marker: DataRecoveryMarker = { kind: "rollback", runId: importRunId }
      rememberDataOperation(account, marker, { authority: new WeakRef(current), batch, uncertain: false, inFlight: false })
      setRecoveryBlocked(true)
      if (await submitDataOperation(marker)) {
        snackbar.show({ text: `Undid ${undoTarget.source_filename || "the import"}` })
        setUndoTarget(null)
        await loadDataRuns()
      }
    } catch (error) {
      setUndoError(error instanceof ApiError ? error.error.message : "We couldn’t prepare the undo, so nothing changed. Try again.")
    } finally {
      setUndoingId(null)
    }
  }

  // ---------- Export ----------

  const exportRequest = exportFilters(exportRange, exportFrom, exportTo, getLocalDateKey())
  const exportKey = JSON.stringify(exportRequest)
  const { isUnlocked, countExportTransactions } = authority
  useEffect(() => {
    if (!exportOpen) return
    const request = JSON.parse(exportKey) as ReturnType<typeof exportFilters>
    if ("error" in request || !isUnlocked) { setExportCount(null); return }
    let live = true
    void countExportTransactions(request.filters).then((value) => { if (live) setExportCount(value) }, () => { if (live) setExportCount(null) })
    return () => { live = false }
  }, [exportOpen, exportKey, isUnlocked, countExportTransactions])

  const handleExport = async () => {
    if ("error" in exportRequest) { setExportError(exportRequest.error); return }
    setExportError(null)
    setIsExporting(true)
    try {
      const csv = await authority.exportTransactionsCsv(exportRequest.filters)
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }))
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = exportFileName(exportRequest.filters)
      anchor.click()
      URL.revokeObjectURL(url)
      setExportOpen(false)
    } catch (error) {
      setExportError(error instanceof ApiError ? error.error.message : "We couldn’t make the file. Try again.")
    } finally {
      setIsExporting(false)
    }
  }

  const canRetry = preparedDataOperation(account)?.authority.deref() === authority.authority
  const recovery = recoveryMessage && <RecoveryNotice message={recoveryMessage} blocked={recoveryBlocked} busy={recoveryBusy} canRetry={canRetry} onCheck={() => void checkDataRecovery()} onRetry={() => void retryDataRecovery()} />

  const footer = step === "columns" ? (
    <Button type="button" className="h-12 w-full rounded-full text-base font-semibold" disabled={missing.length > 0 || duplicate} onClick={() => { setImportError(null); setStep("questions") }}>Continue</Button>
  ) : step === "questions" ? (
    <div className="flex gap-2">
      <Button type="button" variant="ghost" className="h-12 rounded-full px-5" onClick={back}>Back</Button>
      <Button type="button" className="h-12 flex-1 rounded-full text-base font-semibold" onClick={() => void runCheck()}>Check the file</Button>
    </div>
  ) : (
    <div className="flex gap-2">
      <Button type="button" variant="ghost" className="h-12 rounded-full px-5" disabled={busy || recoveryBlocked} onClick={back}>Back</Button>
      <Button type="button" className="h-12 flex-1 rounded-full text-base font-semibold" disabled={!summary || summary.count === 0 || categoryErrors || busy || recoveryBlocked} onClick={() => void handleImport()}>
        {isImporting ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" />Importing</> : summary && summary.count > 0 ? `Import ${pluralize(summary.count, "transaction")}` : "Import"}
      </Button>
    </div>
  )

  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <main className="mx-auto max-w-lg space-y-5 px-4 pb-6 pt-standalone-safe-top sm:px-5 lg:pt-8">
        <SubpageHeader back={tabBack("settings")} title="Import & export" />

        {recovery}
        {fileError && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2.5 text-sm" data-testid="data-file-error">{fileError}</p>}

        <div ref={chooseRef}>
          <ImportCard disabled={recoveryBlocked || !authority.isUnlocked} busy={isReading} onChoose={() => fileInputRef.current?.click()} />
        </div>
        <input ref={fileInputRef} type="file" accept=".csv,text/csv" aria-label="CSV file" className="sr-only" tabIndex={-1} onChange={(event) => void handleFile(event.target.files?.[0] ?? null)} />

        <ExportRow disabled={!authority.isUnlocked} onOpen={() => { setExportError(null); setExportOpen(true) }} />
        <AssistantRow disabled={!authority.isUnlocked} onOpen={assistantSnapshot.openSheet} />

        <RunsList runs={dataRuns} loading={isLoadingRuns} error={runsError} undoingId={undoingId} disabled={recoveryBlocked} onUndo={(item) => { setUndoError(null); setUndoTarget(item) }} />

        <p className="px-1 text-xs leading-[17px] text-muted-foreground">Files are read and written on this device. Only what you export or copy leaves it, as plain text.</p>
      </main>

      <ResponsiveDialog
        open={flowOpen}
        onOpenChange={(open) => { if (!open) closeFlow() }}
        title="Import"
        headerAccessory={<ImportStepper step={step} />}
        preventInitialFocus
        showCloseButton={!busy && !recoveryBlocked}
        closeDisabled={busy || recoveryBlocked}
        desktopClassName="sm:!max-w-xl"
        bodyClassName="px-4 py-4 sm:px-6"
        footer={footer}
      >
        <div className="space-y-4">
        {recovery}
        {importError && <p role="alert" className="rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">{importError}</p>}
        {parsed && step === "columns" && (
          <ColumnsStep parsed={parsed} fileName={fileName} mapping={mapping} onMappingChange={handleMappingChange} cards={cards} cardForAll={cardForAll} onCardForAll={(name) => { setCardForAll(name); answersChanged() }} firstRow={rows[0]} year={Number(year)} missing={missing} duplicate={duplicate} />
        )}
        {parsed && step === "questions" && (
          <QuestionsStep
            parsed={parsed}
            mapping={mapping}
            yearless={yearless}
            year={year}
            onYear={(value) => { setYear(value); answersChanged() }}
            categoryMode={categoryMode}
            categoryValueMap={categoryValueMap}
            onCategoryValue={(label, category) => { setCategoryValueMap((previous) => ({ ...previous, [label]: category })); answersChanged() }}
            defaultCategory={defaultCategory}
            onDefaultCategory={(category) => { setDefaultCategory(category); answersChanged() }}
            tagValueMap={tagValueMap}
            onTagValue={(label, entry) => { setTagValueMap((previous) => ({ ...previous, [label]: entry })); answersChanged() }}
            tags={tags}
          />
        )}
        {parsed && step === "check" && <CheckStep checking={isChecking} summary={summary} plan={plan} rows={rows} />}
        </div>
      </ResponsiveDialog>

      <ResponsiveConfirmDialog
        open={!!undoTarget}
        onOpenChange={(open) => { if (!open && !undoingId) { setUndoTarget(null); setUndoError(null) } }}
        title="Undo this import?"
        confirmLabel={undoingId ? "Undoing…" : `Remove ${pluralize(undoTarget?.imported_rows ?? 0, "transaction")}`}
        confirmVariant="destructive"
        confirmDisabled={!!undoingId || recoveryBlocked}
        closeDisabled={!!undoingId || recoveryBlocked}
        onConfirm={() => void handleUndo()}
      >
        <div className="space-y-3">
          {undoTarget && <UndoDetails item={undoTarget} />}
          {undoError && <p role="alert" className="px-1 text-sm text-destructive">{undoError}</p>}
          {recovery}
        </div>
      </ResponsiveConfirmDialog>

      <ExportSheet
        open={exportOpen}
        onOpenChange={setExportOpen}
        range={exportRange}
        onRange={(value) => { setExportRange(value); setExportError(null) }}
        from={exportFrom}
        to={exportTo}
        onFrom={(value) => { setExportFrom(value); setExportError(null) }}
        onTo={(value) => { setExportTo(value); setExportError(null) }}
        count={exportCount}
        error={exportError ?? ("error" in exportRequest && exportRange === "custom" && exportFrom && exportTo ? exportRequest.error : null)}
        busy={isExporting}
        onDownload={() => void handleExport()}
      />

      <AssistantSnapshotSheet state={assistantSnapshot} />

      <BottomNav />
    </div>
  )
}
