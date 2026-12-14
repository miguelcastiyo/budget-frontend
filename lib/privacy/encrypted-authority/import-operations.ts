import type { DataRunItem, Tag } from "@/lib/domain/financial/app-types"
import { exportTransactions, planCsvImport, type CsvImportPlan, type CsvRow } from "@/lib/domain/financial/csv"
import { analyzeImportLineage, applyImportLineageRepair } from "@/lib/domain/financial/import-lineage-repair"
import type { SourceMutationDiff } from "@/lib/domain/financial/transaction-fund-diff"
import { createEncryptedRecordId } from "../encrypted-records/crypto"
import type { EncryptedFinancialAuthority, PreparedSourceBatch } from "./authority"

export interface EncryptedCsvImportOptions {
  year: number
  tagValueMap: Record<string, { mode?: "existing" | "new"; tag_id?: string; name?: string }>
}

export function getEncryptedImportTags(authority: EncryptedFinancialAuthority): Tag[] {
  return authority.getState().tags.filter((item) => !item.isDeleted).map((item) => ({ id: item.id, name: item.name, icon_key: item.iconKey }))
}

export function planEncryptedCsvImport(authority: EncryptedFinancialAuthority, rows: CsvRow[], options: EncryptedCsvImportOptions): CsvImportPlan {
  const state = authority.getState()
  return planCsvImport(rows, state.transactions, {
    year: options.year,
    userId: "authority-user",
    batchId: createEncryptedRecordId(),
    createRecordId: createEncryptedRecordId,
    tags: state.tags.filter((item) => !item.isDeleted).map((item) => ({ id: item.id, name: item.name })),
    cards: state.cards.filter((item) => !item.isDeleted).map((item) => ({ id: item.id, name: item.name })),
    contexts: state.contexts.filter((item) => !item.isDeleted).map((item) => ({ id: item.id, name: item.name })),
    tagValueMap: options.tagValueMap,
  })
}

export async function prepareEncryptedCsvImport(authority: EncryptedFinancialAuthority, plan: CsvImportPlan, sourceFilename: string): Promise<PreparedSourceBatch> {
  const batchId = plan.batchId
  const taxonomyCreates: SourceMutationDiff["creates"] = plan.taxonomyCreates.map((item) => ({
    id: item.id,
    family: item.family,
    data: {
      id: item.id,
      name: item.name,
      ...(item.family === "taxonomy_tag" ? { icon_key: null } : item.family === "taxonomy_card" ? { is_favorite: false } : { icon_key: null }),
      is_deleted: false,
    },
  }))
  const creates: SourceMutationDiff["creates"] = [
    ...taxonomyCreates,
    ...plan.accepted.map((record) => ({
      id: record.id,
      family: "transaction",
      data: {
        ...record,
        amount_cents: record.amountCents,
        is_split: record.isSplit,
        split_total_cents: record.splitTotalCents ?? null,
        split_settle: record.splitTotalCents == null ? null : record.splitSettle ?? "settled",
        split_paid_back_cents: record.splitTotalCents == null ? null : record.splitPaidBackCents ?? null,
        split_paid_back_on: record.splitTotalCents == null ? null : record.splitPaidBackOn ?? null,
        tag_id: record.tagId,
        context_id: record.contextId,
        card_id: record.cardId,
        recurring_expense_id: null,
        import_fingerprint: record.importFingerprint,
        import_run_id: batchId,
        is_deleted: false,
      },
    })),
    {
      id: batchId,
      family: "import_run",
      data: {
        id: batchId,
        source_filename: sourceFilename,
        status: plan.errors.length ? "partial" : "completed",
        total_rows: plan.accepted.length + plan.errors.length + plan.duplicates.length,
        valid_rows: plan.accepted.length,
        imported_rows: plan.accepted.length,
        duplicate_rows: plan.duplicates.length,
        invalid_rows: plan.errors.length,
        skipped_rows: plan.skippedBlankAmountRows,
        error_summary: plan.errors.length ? "CSV validation errors" : null,
        created_at: new Date().toISOString(),
      },
    },
  ]
  return authority.prepareSourceDiff({ creates, updates: [], tombstones: [] }, batchId)
}

export async function commitEncryptedCsvImport(authority: EncryptedFinancialAuthority, plan: CsvImportPlan, sourceFilename: string): Promise<{ batchId: string }> {
  await authority.submitPreparedSourceDiff(await prepareEncryptedCsvImport(authority, plan, sourceFilename))
  return { batchId: plan.batchId }
}

export async function prepareEncryptedCsvRollback(authority: EncryptedFinancialAuthority, importRunId: string): Promise<PreparedSourceBatch> {
  const records = authority.store.values()
  const imported = records.filter((record) => record.family === "transaction" && (
    String(record.data.import_run_id ?? record.data.csv_import_run_id ?? "") === importRunId ||
    record.sourceId === importRunId ||
    record.sourceId.startsWith(`${importRunId}:`)
  ))
  const run = records.find((record) => record.family === "import_run" && (
    String(record.data.id ?? "") === importRunId || record.sourceId === importRunId || record.envelope.record_id === importRunId
  ))
  // Fund entries linked to the imported transactions go with them: the import never happened, so money a
  // fund paid for (or received from) them is back as it was. Left active they would point at nothing and
  // could not be removed from the fund page.
  const importedIds = new Set(imported.flatMap((record) => [record.envelope.record_id, record.sourceId, String(record.data.id ?? "")]).filter(Boolean))
  const linked = records.filter((record) => record.family === "fund_ledger_entry" && record.data.is_voided !== true && record.data.is_deleted !== true && record.data.source_transaction_id != null && importedIds.has(String(record.data.source_transaction_id)))
  return authority.prepareSourceDiff({
    creates: [],
    updates: [
      ...(run ? [{ id: run.envelope.record_id, family: "import_run", data: { ...run.data, status: "rolled_back", rolled_back_at: new Date().toISOString(), rolled_back_rows: imported.length } }] : []),
      ...linked.map((record) => ({ id: record.envelope.record_id, family: "fund_ledger_entry", data: { ...record.data, is_voided: true, void_reason: "import_rolled_back" } })),
    ],
    tombstones: imported.map((record) => ({ id: record.envelope.record_id, family: "transaction", data: record.data })),
  })
}

export async function rollbackEncryptedCsvImport(authority: EncryptedFinancialAuthority, importRunId: string): Promise<void> {
  await authority.submitPreparedSourceDiff(await prepareEncryptedCsvRollback(authority, importRunId))
}

export function csvOperationConfirmed(authority: EncryptedFinancialAuthority, kind: "import" | "rollback", runId: string): boolean {
  const records = authority.store.values()
  const run = records.find((item) => item.family === "import_run" && (item.sourceId === runId || item.envelope.record_id === runId || String(item.data.id ?? "") === runId))
  if (!run) return false
  const status = String(run.data.status ?? "")
  if (kind === "import") return status === "completed" || status === "partial" || status === "rolled_back"
  if (status !== "rolled_back") return false
  const lineage = analyzeImportLineage(authority, runId)
  return lineage.exactCandidateCount === 0 && lineage.ambiguousCount === 0
}

export async function repairEncryptedCsvImportLineage(authority: EncryptedFinancialAuthority, importRunId: string): Promise<void> {
  const preview = analyzeImportLineage(authority, importRunId)
  if (preview.status !== "repairable_automatically") throw new Error("IMPORT_LINEAGE_REPAIR_NOT_SAFE")
  await applyImportLineageRepair(authority, preview)
}

export function getEncryptedDataRuns(authority: EncryptedFinancialAuthority, limit: number): DataRunItem[] {
  // Newest first: by when the import was saved, and in the order they were saved for runs from before that was kept.
  const runs = authority.getState().importRuns.map((item, index) => ({ item, index }))
    .sort((a, b) => String(b.item.created_at ?? "").localeCompare(String(a.item.created_at ?? "")) || b.index - a.index)
    .map(({ item }) => item)
  return runs.slice(0, limit).map((item) => {
    const id = String(item.id ?? "")
    const analysis = analyzeImportLineage(authority, id)
    const rolledBack = csvOperationConfirmed(authority, "rollback", id)
    const inconsistentRollback = String(item.status ?? "") === "rolled_back" && !rolledBack
    return {
      id,
      type: "import",
      status: String(item.status ?? "completed"),
      source_filename: String(item.source_filename ?? ""),
      created_at: String(item.created_at ?? ""),
      total_rows: Number(item.total_rows ?? 0),
      valid_rows: Number(item.valid_rows ?? 0),
      imported_rows: Number(item.imported_rows ?? 0),
      duplicate_rows: Number(item.duplicate_rows ?? 0),
      invalid_rows: Number(item.invalid_rows ?? 0),
      skipped_rows: Number(item.skipped_rows ?? 0),
      error_summary: inconsistentRollback ? "Rollback status conflicts with remaining linked transactions. Synchronize and review the import before proceeding." : item.error_summary == null ? null : String(item.error_summary),
      rollback_available: String(item.status ?? "") !== "rolled_back" && !rolledBack && (analysis.status === "not_needed" || analysis.status === "repaired"),
      is_rolled_back: rolledBack,
      rolled_back_at: rolledBack ? String(item.rolled_back_at ?? item.updated_at ?? "") || null : null,
      rolled_back_rows: Number(item.rolled_back_rows ?? 0),
      rollback_unavailable_reason: !rolledBack && (analysis.status === "source_file_required" || analysis.status === "ambiguous") ? "pre_rollback_feature" : null,
      lineage_repair_status: rolledBack ? undefined : analysis.status,
      lineage_repair_evidence: analysis.evidenceMethod,
    } as DataRunItem
  })
}

const inExportRange = (filters: { date_from?: string; date_to?: string }) => (record: { date: string }) => (!filters.date_from || record.date >= filters.date_from) && (!filters.date_to || record.date <= filters.date_to)

/** How many transactions an export with these dates would hold. */
export function countEncryptedExportTransactions(authority: EncryptedFinancialAuthority, filters: { date_from?: string; date_to?: string }): number {
  return authority.getState().transactions.filter((record) => !record.isDeleted).filter(inExportRange(filters)).length
}

export function exportEncryptedTransactionsCsv(authority: EncryptedFinancialAuthority, filters: { date_from?: string; date_to?: string }): string {
  const state = authority.getState()
  const records = state.transactions.filter(inExportRange(filters))
  return exportTransactions(records, {
    createdAt: "",
    updatedAt: "",
    tagName: (id) => state.tags.find((tag) => tag.id === id)?.name ?? null,
    cardName: (id) => state.cards.find((card) => card.id === id)?.name ?? null,
    contextName: (id) => state.contexts.find((context) => context.id === id)?.name ?? null,
  })
}
