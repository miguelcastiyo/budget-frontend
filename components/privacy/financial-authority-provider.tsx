"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { useAuth } from "@/components/auth/auth-provider"
import { ApiError, apiClient } from "@/lib/api/client"
import { EncryptedFinancialAuthority } from "@/lib/privacy/encrypted-authority"
import { VaultManager } from "@/lib/privacy/vault-manager"
import { createPassphraseWrapper, createRecoveryWrapper, type CreatedVault, type VaultInitializationPayload } from "@/lib/privacy/vault-crypto"
import type { TransactionFilters, TransactionMark, Card, Context, CreateTransactionRequest, CreateFundEntryRequest, CreateFundRequest, DataRunItem, FundDetail, FundEntriesPage, FundEntry, FundListItem, FundsListResponse, Tag, Transaction, TransactionSuggestion, TransactionSuggestionsResponse, Category, UpdateFundEntryRequest, UpdateFundRequest, UpdateTransactionRequest, MonthCloseoutResponse, CloseMonthRequest, UpdateMonthCloseoutRequest, ReplaceSavingsPlanRequest, InsightsMetricsResponse, InsightsTagDetailResponse, CommitmentsResponse, BudgetSettingsResolvedResponse, BudgetSettingsVersionsResponse, MonthOverviewResponse, RecurringExpensesResponse, SavingsPlanResponse } from "@/lib/domain/financial/app-types"
import { encryptedCommitments, encryptedInsights, encryptedInsightsTag, encryptedMonthOverview, encryptedRecurring } from "@/lib/privacy/encrypted-authority/derived"
import { requireEncryptedAuthority, type EncryptedOperationDependencies } from "@/lib/privacy/encrypted-authority/authority-adapters"
import { pendingDevelopmentEnabled } from "@/lib/privacy/encrypted-authority/pending-development"
import { pendingMonthSummary, pendingCloseoutConflicts, type PendingMonthSummary, type PendingCloseoutConflict } from "@/lib/privacy/encrypted-authority/pending-summary"
import type { PendingTransaction, PendingTransactionInput } from "@/lib/domain/financial/pending-transactions"
import { getPendingTransactions, preparePendingTransaction, preparePendingTransactionUpdate } from "@/lib/privacy/encrypted-authority/pending-transaction-operations"
import { createEncryptedTransaction, deleteEncryptedTransaction, getEncryptedTransactionSuggestions, finishEncryptedOldSplits, markEncryptedSplitPaidBack, markEncryptedSplitsPaidBack, updateEncryptedRecurringTransactionScope, updateEncryptedTransaction, type OldSplitChoice, type SplitPaidBackInput } from "@/lib/privacy/encrypted-authority/transaction-operations"
import { createEncryptedCard, createEncryptedContext, createEncryptedTag, deleteEncryptedCard, deleteEncryptedContext, deleteEncryptedTag, getEncryptedCards, getEncryptedContexts, getEncryptedTags, updateEncryptedCard, updateEncryptedContext, updateEncryptedTag, getEncryptedTaxonomyUsage, mergeEncryptedTaxonomy } from "@/lib/privacy/encrypted-authority/taxonomy-operations"
import type { TaxonomyKind } from "@/lib/domain/financial/taxonomy-merge"
import type { FundDelete } from "@/lib/domain/financial/fund-paid"
import type { TaxonomyUsageMap } from "@/lib/domain/financial/taxonomy-usage"
import { setEncryptedFundPayments, moveEncryptedFundMoney, dismissEncryptedFundDone, type FundPaymentsRequest } from "@/lib/privacy/encrypted-authority/fund-operations"
import { createEncryptedFund, createEncryptedFundEntry, deleteEncryptedFundEntry, getEncryptedFund, getEncryptedFundEntries, getEncryptedFunds, setEncryptedFundStatus, transactionFundLink, updateEncryptedFund, updateEncryptedFundEntry } from "@/lib/privacy/encrypted-authority/fund-operations"
import { createRecurringOperations } from "@/lib/privacy/encrypted-authority/recurring-operations"
import { closeEncryptedMonth, getEncryptedMonthCloseout, keepEncryptedMonthCloseout, reopenEncryptedMonth, updateEncryptedMonthCloseout } from "@/lib/privacy/encrypted-authority/closeout-operations"
import { getEncryptedBudgetResolution, getEncryptedBudgetVersions, saveEncryptedBudget } from "@/lib/privacy/encrypted-authority/budget-operations"
import { getEncryptedSavingsPlan, replaceEncryptedSavingsPlan } from "@/lib/privacy/encrypted-authority/savings-plan-operations"
import { assistantSnapshotContexts, renderedAssistantSnapshot, type AssistantSnapshotContext, type AssistantSnapshotOptions, type RenderedAssistantSnapshot } from "@/lib/privacy/encrypted-authority/assistant-snapshot"
import { commitEncryptedCsvImport, exportEncryptedTransactionsCsv, countEncryptedExportTransactions, getEncryptedDataRuns, getEncryptedImportTags, planEncryptedCsvImport, repairEncryptedCsvImportLineage, rollbackEncryptedCsvImport, type EncryptedCsvImportOptions } from "@/lib/privacy/encrypted-authority/import-operations"
import type { CsvImportPlan, CsvRow } from "@/lib/domain/financial/csv"
import { materializeEncryptedRecurring, type RecurringMaterializationResult } from "@/lib/privacy/encrypted-authority/recurring-mutation"
import { oldSplitsFromState, owedSplitsFromState, recentSetupsFromState, tagCategoriesFromState, tagsByUseFromState, taxonomyFromState, transactionsPageFromState, type OwedSplits } from "@/lib/domain/financial/view-models"
import { getLocalDateKey } from "@/lib/date-filters"
import { enrollQuickUnlock as enrollQuickUnlockClient, quickUnlockCapability, resolveQuickUnlockCapability, unlockWithQuickUnlockKeys } from "@/lib/privacy/quick-unlock"
import { turnOffQuickUnlock } from "@/lib/privacy/quick-unlock-turn-off"
import { UNLOCK_GRACE_ACTIVITY_INTERVAL_MS, clearStoredUnlockGrace, establishUnlockGrace, redeemStoredUnlockGrace } from "@/lib/privacy/unlock-grace"


export interface TransactionReferences { tags: Tag[]; quickPickTags: Tag[]; tagsByUse: Tag[]; tagCategories: Record<string, Category>; recentSetups: TransactionSuggestion[]; cards: Card[]; contexts: Context[] }
interface FinancialAuthorityContextValue {
  isVaultSetupRequired: boolean
  isLoading: boolean
  isUnlocked: boolean
  refresh: () => Promise<void>
  authority: EncryptedFinancialAuthority | null
  unlock: (passphrase: string) => Promise<void>
  /** Opens a Vault this browser just created and the server just stored, without asking for the passphrase again. */
  adoptCreatedVault: (created: CreatedVault, vaultId: string) => Promise<void>
  unlockWithRecovery: (recoverySecret: string, newPassphrase: string) => Promise<void>
  /** Whether this device holds the copyable Vault key that passphrase, recovery and Quick Unlock changes need. A reopen from unlock grace doesn't. */
  canChangeVaultKeys: () => boolean
  /** With the Vault open but no copyable key, gets it back from the recovery key. */
  confirmWithRecoveryKey: (recoveryInput: string) => Promise<void>
  /** The same with the Vault passphrase. A wrong one throws `VAULT_UNLOCK_FAILED` and leaves the Vault open. */
  confirmWithPassphrase: (passphrase: string) => Promise<void>
  /** With `confirmWithQuickUnlock`, asks for Quick Unlock first instead of relying on an earlier passphrase unlock. */
  changePassphrase: (newPassphrase: string, options?: { confirmWithQuickUnlock?: boolean }) => Promise<void>
  /** Makes `recoverySecret` the Vault's recovery key; the old one stops working. */
  replaceRecoverySecret: (recoverySecret: string) => Promise<void>
  /** Locks now. Ends unlock grace on this device and, unless `endServerGrace` is false, on the server. */
  lock: (options?: { endServerGrace?: boolean }) => void
  quickUnlockCapability: "supported" | "unsupported"
  /** While unlock grace is on, the minutes the server keeps it while idle; otherwise null. */
  unlockGraceMinutes: number | null
  quickUnlockStatus: "unknown" | "not_enrolled" | "enrolled"
  unlockWithQuickUnlock: () => Promise<void>
  /** Needs the copyable Vault key; without it throws `QUICK_UNLOCK_REQUIRES_PASSPHRASE_UNLOCK` (confirm with the passphrase or recovery key, then retry). */
  enrollQuickUnlock: () => Promise<void>
  /** Asks Quick Unlock one last time when there is no copyable key, and keeps it, so turning it on again needs no passphrase. */
  revokeQuickUnlock: () => Promise<void>
  pendingCaptureEnabled: boolean
  pendingRecoveryEnabled: boolean
  pendingGlobalCount: number
  pendingCloseoutConflicts: PendingCloseoutConflict[]
  getPendingMonthSummary: (month: string) => PendingMonthSummary
  syncFinancialState: () => Promise<void>
  getPendingTransactions: () => Promise<PendingTransaction[]>
  preparePendingTransaction: (input: PendingTransactionInput) => PendingTransaction
  preparePendingTransactionUpdate: (current: PendingTransaction, input: PendingTransactionInput) => PendingTransaction
  createTransaction: (input: CreateTransactionRequest) => Promise<Transaction>
  updateTransaction: (current: Transaction, input: UpdateTransactionRequest) => Promise<Transaction>
  updateRecurringTransaction: (current: Transaction, input: UpdateTransactionRequest) => Promise<Transaction>
  /** For spending a fund paid: "returned" (default) gives the money back to the fund, "gone" keeps the withdrawal. */
  deleteTransaction: (current: Transaction, fundDelete?: FundDelete) => Promise<void>
  /** A payback on a split purchase; for one a fund paid, `fund_change` says whether it went back into the fund. */
  markSplitPaidBack: (current: Transaction, input: SplitPaidBackInput) => Promise<Transaction>
  /** Several splits paid back in full on one date (fund-paid ones back into their fund). */
  markSplitsPaidBack: (items: Transaction[], date: string) => Promise<void>
  getOwedSplits: () => Promise<OwedSplits>
  /** Old splits (Split before shares) that still need a share, oldest first. */
  getOldSplits: () => Promise<Transaction[]>
  finishOldSplits: (choices: OldSplitChoice[]) => Promise<number>
  getTransactionSuggestions: (query: string, limit?: number) => Promise<TransactionSuggestionsResponse>
  getContexts: () => Promise<{ items: Context[] }>
  getTags: () => Promise<Tag[]>
  getCards: () => Promise<Card[]>
  /**
   * Tags, cards and contexts for the transaction sheet. `tagsByUse` is every tag, most used first, and `quickPickTags` its first five;
   * `tagCategories` is each used tag's usual category; `recentSetups` is Log again (see `recentSetupsFromState`).
   */
  getTransactionReferences: () => Promise<TransactionReferences>
  getOldestTransactionDate: () => Promise<string | null>
  getTransactionsPage: (filters: TransactionFilters, page?: number) => Promise<ReturnType<typeof transactionsPageFromState>>
  createTag: (input: { name: string; icon_key?: string | null }) => Promise<Tag>
  createCard: (input: { name: string }) => Promise<Card>
  createContext: (input: { name: string; icon_key?: string | null }) => Promise<Context>
  updateTag: (id: string, input: { name: string; icon_key: string | null }) => Promise<Tag>
  deleteTag: (id: string) => Promise<void>
  updateCard: (id: string, input: { name?: string; is_favorite?: boolean }) => Promise<Card>
  deleteCard: (id: string) => Promise<void>
  updateContext: (id: string, input: { name: string; icon_key: string | null }) => Promise<Context>
  deleteContext: (id: string) => Promise<void>
  getTaxonomyUsage: (month: string) => Promise<TaxonomyUsageMap>
  /** Points everything that used `fromId` at `toId` (or at nothing) and removes `fromId`, in one write. */
  mergeTaxonomy: (kind: TaxonomyKind, fromId: string, toId: string | null) => Promise<{ moved: number }>
  createFundEntry: (fundId: string, input: CreateFundEntryRequest) => Promise<FundEntry>
  getFunds: (filters?: { status?: "active" | "archived" | "all" }) => Promise<FundsListResponse>
  updateFundEntry: (fundId: string, entry: FundEntry, input: UpdateFundEntryRequest) => Promise<FundEntry>
  deleteFundEntry: (fundId: string, entry: FundEntry) => Promise<void>
  getFund: (fundId: string) => Promise<FundDetail>
  getFundEntries: (fundId: string) => Promise<FundEntriesPage>
  /** Pay purchases from a fund in one write; candidates not in payments stop being paid by it. */
  setFundPayments: (fundId: string, input: FundPaymentsRequest) => Promise<{ paid: number; totalCents: number }>
  /** The fund a transaction is tied to, if any. */
  getTransactionFundLink: (transactionId: string) => Promise<{ fundId: string; direction: "in" | "out" } | null>
  getImportTags: () => Promise<Tag[]>
  planCsvImport: (rows: CsvRow[], options: EncryptedCsvImportOptions) => Promise<CsvImportPlan>
  commitCsvImport: (plan: CsvImportPlan, sourceFilename: string) => Promise<{ batchId: string }>
  rollbackCsvImport: (importRunId: string) => Promise<void>
  repairCsvImportLineage: (importRunId: string) => Promise<void>
  getDataRuns: (limit: number) => Promise<DataRunItem[]>
  exportTransactionsCsv: (filters: { date_from?: string; date_to?: string }) => Promise<string>
  countExportTransactions: (filters: { date_from?: string; date_to?: string }) => Promise<number>
  /** Copy for AI: the snapshot as Markdown, built from the decrypted state on this device. */
  getAssistantSnapshot: (options: AssistantSnapshotOptions) => Promise<RenderedAssistantSnapshot>
  getAssistantSnapshotContexts: () => Promise<AssistantSnapshotContext[]>
  createFund: (input: CreateFundRequest) => Promise<FundListItem>
  updateFund: (fundId: string, input: UpdateFundRequest) => Promise<FundListItem>
  setFundStatus: (fundId: string, status: "active" | "archived") => Promise<void>
  moveFundMoney: (fromId: string, toId: string, amount: string) => Promise<{ transferId: string }>
  dismissFundDone: (fundId: string, key: string) => Promise<void>
  getBudgetResolution: (month: string) => Promise<BudgetSettingsResolvedResponse>
  getBudgetVersions: () => Promise<BudgetSettingsVersionsResponse>
  saveBudget: (month: string, payload: Record<string, unknown>) => Promise<void>
  getMonthOverview: (month: string) => Promise<MonthOverviewResponse>
  getInsightsMetrics: (from: string, to: string) => Promise<InsightsMetricsResponse>
  getInsightsTag: (tagId: string, from: string, to: string) => Promise<InsightsTagDetailResponse>
  getCommitments: () => Promise<CommitmentsResponse>
  getRecurringExpenses: (month: string) => Promise<RecurringExpensesResponse>
  materializeRecurring: (month: string) => Promise<RecurringMaterializationResult>
  getSavingsPlan: (month: string) => Promise<SavingsPlanResponse>
  createRecurringExpense: (input: Record<string, unknown>) => Promise<void>
  updateRecurringExpense: (id: string, input: Record<string, unknown>) => Promise<void>
  deleteRecurringExpense: (id: string) => Promise<void>
  scheduleRecurringExpenseChange: (id: string, input: Record<string, unknown>) => Promise<void>
  cancelRecurringExpenseChange: (currentId: string, scheduledId: string) => Promise<void>
  endRecurringExpense: (id: string) => Promise<void>
  pauseRecurringExpense: (id: string) => Promise<void>
  resumeRecurringExpense: (id: string) => Promise<void>
  replaceSavingsPlan: (month: string, request: ReplaceSavingsPlanRequest) => Promise<SavingsPlanResponse>
  getMonthCloseout: (month: string) => Promise<MonthCloseoutResponse>
  closeMonth: (month: string, payload: CloseMonthRequest) => Promise<MonthCloseoutResponse>
  updateMonthCloseout: (month: string, payload: UpdateMonthCloseoutRequest) => Promise<MonthCloseoutResponse>
  reopenMonth: (month: string) => Promise<MonthCloseoutResponse>
  /** Keeps a closed month's closeout after it changed, clearing "Changed since closing". */
  keepMonthCloseout: (month: string) => Promise<MonthCloseoutResponse>
}

const FinancialAuthorityContext = createContext<FinancialAuthorityContextValue | undefined>(undefined)

const emptySubscribe = () => () => {}
const zeroVersion = () => 0

function unavailableFinancialOperation(): never { throw new Error("ENCRYPTED_AUTHORITY_LOCKED") }

export function FinancialAuthorityProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading: isAuthLoading, loadFailed: authLoadFailed, profile } = useAuth()
  const [localPendingEnabled, setLocalPendingEnabled] = useState(false)
  const [rollout, setRollout] = useState<{ account: string; capture: boolean; recovery: boolean } | null>(null)
  const [isVaultSetupRequired, setIsVaultSetupRequired] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [authority, setAuthority] = useState<EncryptedFinancialAuthority | null>(null)
  const [quickUnlockStatus, setQuickUnlockStatus] = useState<"unknown" | "not_enrolled" | "enrolled">("unknown")
  const [quickUnlockSupported, setQuickUnlockSupported] = useState(() => quickUnlockCapability().supported)
  const vaultManager = useMemo(() => new VaultManager(), [])
  const [graceId, setGraceId] = useState<string | null>(null)
  const [graceIdleSeconds, setGraceIdleSeconds] = useState<number | null>(null)
  // Grace creation is async; these let a lock or a newer unlock invalidate a
  // create that is still in flight.
  const graceCreateSeq = useRef(0)
  const graceEndSeq = useRef(0)
  const accountId = profile?.id == null ? "" : String(profile.id)
  const validRollout = isAuthenticated && rollout?.account === accountId ? rollout : null
  const captureEnabled = localPendingEnabled || Boolean(validRollout?.capture && validRollout.recovery)
  const recoveryEnabled = localPendingEnabled || Boolean(validRollout?.recovery)
  // Re-render on each publish of the authority, so the context value below picks up the new state.
  useSyncExternalStore(authority?.subscribe ?? emptySubscribe, authority?.getVersion ?? zeroVersion, zeroVersion)

  useEffect(() => { setLocalPendingEnabled(pendingDevelopmentEnabled()) }, [])
  useEffect(() => {
    if (!isAuthenticated || !accountId) { setRollout(null); return }
    let active = true
    let requestSequence = 0
    async function load() {
      const request = ++requestSequence
      try {
        const response = await fetch("/api/pending-capabilities", { cache: "no-store", credentials: "same-origin" })
        if (!response.ok) throw new Error("CAPABILITIES_UNAVAILABLE")
        const data: unknown = await response.json()
        if (!data || typeof data !== "object" || typeof (data as { capture?: unknown }).capture !== "boolean" || typeof (data as { recovery?: unknown }).recovery !== "boolean") throw new Error("CAPABILITIES_INVALID")
        if (active && request === requestSequence) setRollout({ account: accountId, capture: (data as { capture: boolean }).capture, recovery: (data as { recovery: boolean }).recovery })
      } catch { if (active && request === requestSequence) setRollout({ account: accountId, capture: false, recovery: false }) }
    }
    const onVisible = () => { if (document.visibilityState === "visible") void load() }
    void load(); document.addEventListener("visibilitychange", onVisible)
    return () => { active = false; document.removeEventListener("visibilitychange", onVisible) }
  }, [isAuthenticated, accountId])
  useEffect(() => { authority?.setPendingCapabilities({ capture: captureEnabled, recovery: recoveryEnabled }) }, [authority, captureEnabled, recoveryEnabled])

  useEffect(() => {
    let active = true
    void resolveQuickUnlockCapability().then((supported) => {
      if (active) setQuickUnlockSupported(supported)
    }).catch(() => {
      if (active) setQuickUnlockSupported(false)
    })
    return () => { active = false }
  }, [])

  const endLocalGrace = useCallback((graceIdToEnd?: string) => {
    graceEndSeq.current += 1
    setGraceId((current) => (graceIdToEnd === undefined || current === graceIdToEnd ? null : current))
    void clearStoredUnlockGrace(graceIdToEnd)
  }, [])

  const bootstrapAuthority = useCallback(async (runtimeKey: CryptoKey, vaultId?: string) => {
    const metadata = vaultId ? null : await apiClient.getVault()
    const nextAuthority = new EncryptedFinancialAuthority(apiClient, runtimeKey, vaultId ?? metadata!.vault_id)
    try { await nextAuthority.bootstrap() } catch (error) { vaultManager.lock(); throw error }
    setAuthority(nextAuthority)
  }, [vaultManager])

  /**
   * After a real unlock, best effort: wrap the Vault key for unlock grace and
   * store only the wrapped copy. The extractable key is dropped once wrapped.
   */
  const startUnlockGrace = useCallback((extractableVaultKey: CryptoKey | null, vaultId: string) => {
    if (!extractableVaultKey || !accountId) return
    const createSeq = ++graceCreateSeq.current
    const endSeq = graceEndSeq.current
    void establishUnlockGrace(apiClient, { accountId, vaultId }, extractableVaultKey).then(({ graceId: createdGraceId, idleTimeoutSeconds }) => {
      if (createSeq !== graceCreateSeq.current) return void clearStoredUnlockGrace(createdGraceId)
      if (endSeq !== graceEndSeq.current) {
        // Locked or signed out while this grace was being created.
        void clearStoredUnlockGrace(createdGraceId)
        void apiClient.deleteUnlockGrace().catch(() => {})
        return
      }
      setGraceIdleSeconds(idleTimeoutSeconds)
      setGraceId(createdGraceId)
    }).catch(() => { /* Disabled on this server or unavailable: reloads use the normal lock screen. */ })
  }, [accountId])

  const reopenFromUnlockGrace = useCallback(async () => {
    if (!accountId) return
    const redeemed = await redeemStoredUnlockGrace(apiClient, accountId, async () => (await apiClient.getVault()).vault_id)
    if (!redeemed) return
    try {
      await vaultManager.installRuntimeKey(redeemed.runtimeKey)
      await bootstrapAuthority(redeemed.runtimeKey, redeemed.vaultId)
      setGraceIdleSeconds(redeemed.idleTimeoutSeconds)
      setGraceId(redeemed.graceId)
    } catch {
      vaultManager.lock()
      endLocalGrace(redeemed.graceId)
    }
  }, [accountId, bootstrapAuthority, endLocalGrace, vaultManager])

  const refresh = useCallback(async () => {
    if (!isAuthenticated) {
      setIsVaultSetupRequired(false)
      setAuthority(null)
      setQuickUnlockStatus("unknown")
      vaultManager.lock()
      // Signed out (not merely still loading, or failing to load): the device half must go.
      if (!isAuthLoading && !authLoadFailed) endLocalGrace()
      return
    }
    setIsLoading(true)
    try {
      const status = await apiClient.getPrivacyStatus()
      const setupRequired = status.financial_privacy_state !== "encrypted"
      setIsVaultSetupRequired(setupRequired)
      if (setupRequired) {
        setAuthority(null)
        setQuickUnlockStatus("unknown")
        vaultManager.lock()
        endLocalGrace()
      } else {
        try { setQuickUnlockStatus((await apiClient.getQuickUnlockStatus()).status) } catch { setQuickUnlockStatus("unknown") }
        // A reloaded page reopens from unlock grace before the lock screen shows.
        if (!vaultManager.getRuntimeKey()) await reopenFromUnlockGrace()
      }
    } finally {
      setIsLoading(false)
    }
  }, [isAuthenticated, isAuthLoading, authLoadFailed, vaultManager, endLocalGrace, reopenFromUnlockGrace])

  const unlock = useCallback(async (passphrase: string) => {
    const status = await apiClient.getPrivacyStatus()
    if (status.financial_privacy_state !== "encrypted") throw new Error("ENCRYPTED_AUTHORITY_NOT_REQUIRED")
    const metadata = await apiClient.getVault()
    const payload: VaultInitializationPayload = { crypto_profile_version: metadata.crypto_profile_version, passphrase_wrap: metadata.passphrase, recovery_wrap: metadata.recovery }
    const runtimeKey = await vaultManager.unlockWithPassphrase(passphrase, payload)
    await bootstrapAuthority(runtimeKey, metadata.vault_id)
    startUnlockGrace(vaultManager.getQuickUnlockWrapKey(), metadata.vault_id)
  }, [bootstrapAuthority, startUnlockGrace, vaultManager])

  const adoptCreatedVault = useCallback(async (created: CreatedVault, vaultId: string) => {
    const runtimeKey = vaultManager.installCreatedKeys(created.runtimeKey, created.quickUnlockWrapKey)
    await bootstrapAuthority(runtimeKey, vaultId)
    startUnlockGrace(created.quickUnlockWrapKey, vaultId)
  }, [bootstrapAuthority, startUnlockGrace, vaultManager])

  const lock = useCallback((options?: { endServerGrace?: boolean }) => {
    endLocalGrace()
    if (options?.endServerGrace !== false) void apiClient.deleteUnlockGrace().catch(() => {})
    vaultManager.lock()
    setAuthority(null)
  }, [endLocalGrace, vaultManager])

  const unlockWithQuickUnlock = useCallback(async () => {
    if (isVaultSetupRequired || !quickUnlockSupported) throw new Error("QUICK_UNLOCK_UNSUPPORTED")
    const { runtimeKey, extractableKey } = await unlockWithQuickUnlockKeys(apiClient)
    const metadata = await apiClient.getVault()
    await vaultManager.installRuntimeKey(runtimeKey)
    await bootstrapAuthority(runtimeKey, metadata.vault_id)
    startUnlockGrace(extractableKey, metadata.vault_id)
  }, [bootstrapAuthority, isVaultSetupRequired, quickUnlockSupported, startUnlockGrace, vaultManager])

  const enrollQuickUnlock = useCallback(async () => {
    const runtimeKey = vaultManager.getRuntimeKey()
    if (!authority || !runtimeKey) throw new Error("VAULT_LOCKED")
    if (!quickUnlockSupported) throw new Error("QUICK_UNLOCK_UNSUPPORTED")
    const wrappingKey = vaultManager.getQuickUnlockWrapKey()
    if (!wrappingKey) throw new Error("QUICK_UNLOCK_REQUIRES_PASSPHRASE_UNLOCK")
    await enrollQuickUnlockClient(apiClient, wrappingKey)
    setQuickUnlockStatus("enrolled")
  }, [authority, quickUnlockSupported, vaultManager])

  const revokeQuickUnlock = useCallback(async () => {
    await turnOffQuickUnlock({
      needsCopy: Boolean(authority && vaultManager.getRuntimeKey()) && !vaultManager.getQuickUnlockWrapKey()
        && quickUnlockSupported && quickUnlockStatus === "enrolled",
      getCopy: async () => (await unlockWithQuickUnlockKeys(apiClient)).extractableKey,
      keepCopy: (extractableKey) => vaultManager.keepWrapKey(extractableKey),
      disable: () => apiClient.disableQuickUnlock(),
    })
    setQuickUnlockStatus("not_enrolled")
  }, [authority, quickUnlockStatus, quickUnlockSupported, vaultManager])

  /**
   * The copyable Vault key that a wrapper change needs. A passphrase unlock keeps one in memory;
   * after Quick Unlock there is none, so ask for Face ID (or the platform's equivalent) again
   * and use the copy for this change only.
   */
  const wrappingKeyForChange = useCallback(async (askQuickUnlock = false) => {
    if (!authority || !vaultManager.getRuntimeKey()) throw new Error("ENCRYPTED_AUTHORITY_LOCKED")
    const inMemory = vaultManager.getQuickUnlockWrapKey()
    if (inMemory && !askQuickUnlock) return inMemory
    if (quickUnlockSupported && quickUnlockStatus === "enrolled") return (await unlockWithQuickUnlockKeys(apiClient)).extractableKey
    throw new Error("VAULT_PASSPHRASE_UNLOCK_REQUIRED")
  }, [authority, quickUnlockStatus, quickUnlockSupported, vaultManager])

  const changePassphrase = useCallback(async (newPassphrase: string, options?: { confirmWithQuickUnlock?: boolean }) => {
    const wrappingKey = await wrappingKeyForChange(options?.confirmWithQuickUnlock)
    const metadata = await apiClient.replacePassphraseWrapper(await createPassphraseWrapper(wrappingKey, newPassphrase))
    // The server ends the grace when the passphrase wrapper changes.
    endLocalGrace()
    // Saving the passphrase counts as an unlock here: a reload right after it reopens the Vault.
    startUnlockGrace(wrappingKey, metadata.vault_id)
  }, [endLocalGrace, startUnlockGrace, wrappingKeyForChange])

  const unlockWithRecovery = useCallback(async (recoverySecret: string, newPassphrase: string) => {
    const status = await apiClient.getPrivacyStatus()
    if (status.financial_privacy_state !== "encrypted") throw new Error("ENCRYPTED_AUTHORITY_NOT_REQUIRED")
    const metadata = await apiClient.getVault()
    const payload: VaultInitializationPayload = { crypto_profile_version: metadata.crypto_profile_version, passphrase_wrap: metadata.passphrase, recovery_wrap: metadata.recovery }
    const runtimeKey = await vaultManager.unlockWithRecoverySecret(recoverySecret.trim(), payload)
    const wrappingKey = vaultManager.getQuickUnlockWrapKey()
    if (!wrappingKey) throw new Error("VAULT_PASSPHRASE_UNLOCK_REQUIRED")
    await apiClient.replacePassphraseWrapper(await createPassphraseWrapper(wrappingKey, newPassphrase))
    await bootstrapAuthority(runtimeKey, metadata.vault_id)
    startUnlockGrace(wrappingKey, metadata.vault_id)
  }, [bootstrapAuthority, startUnlockGrace, vaultManager])

  const canChangeVaultKeys = useCallback(() => vaultManager.getQuickUnlockWrapKey() !== null, [vaultManager])

  const confirmWithRecoveryKey = useCallback(async (recoveryInput: string) => {
    const metadata = await apiClient.getVault()
    await vaultManager.restoreWrapKeyWithRecovery(recoveryInput.trim(), { crypto_profile_version: metadata.crypto_profile_version, passphrase_wrap: metadata.passphrase, recovery_wrap: metadata.recovery })
  }, [vaultManager])

  const confirmWithPassphrase = useCallback(async (passphrase: string) => {
    const metadata = await apiClient.getVault()
    await vaultManager.restoreWrapKeyWithPassphrase(passphrase, { crypto_profile_version: metadata.crypto_profile_version, passphrase_wrap: metadata.passphrase, recovery_wrap: metadata.recovery })
  }, [vaultManager])

  const replaceRecoverySecret = useCallback(async (recoverySecret: string) => {
    const wrappingKey = await wrappingKeyForChange()
    await apiClient.replaceRecoveryWrapper(await createRecoveryWrapper(wrappingKey, recoverySecret))
    // The server ends the grace when the recovery wrapper changes.
    endLocalGrace()
  }, [endLocalGrace, wrappingKeyForChange])

  const operationDeps = useMemo<EncryptedOperationDependencies | null>(() => authority ? { authority, isAuthenticated } : null, [authority, isAuthenticated])
  const runEncrypted = useCallback(<T,>(operation: (deps: EncryptedOperationDependencies) => T): T => operationDeps ? operation(operationDeps) : unavailableFinancialOperation(), [operationDeps])
  const recurring = useMemo(() => operationDeps ? createRecurringOperations(operationDeps) : null, [operationDeps])

  const transactionOperations = useMemo(() => ({
    getPendingTransactions: async () => runEncrypted((deps) => getPendingTransactions(deps)),
    preparePendingTransaction: (input: PendingTransactionInput) => runEncrypted((deps) => preparePendingTransaction(deps, input)),
    preparePendingTransactionUpdate: (current: PendingTransaction, input: PendingTransactionInput) => runEncrypted((deps) => preparePendingTransactionUpdate(deps, current, input)),
    createTransaction: (input: CreateTransactionRequest) => runEncrypted((deps) => createEncryptedTransaction(deps, input)),
    updateTransaction: (current: Transaction, input: UpdateTransactionRequest) => runEncrypted((deps) => updateEncryptedTransaction(deps, current, input)),
    updateRecurringTransaction: (current: Transaction, input: UpdateTransactionRequest) => runEncrypted((deps) => updateEncryptedRecurringTransactionScope(deps, current, input)),
    deleteTransaction: (current: Transaction, fundDelete?: FundDelete) => runEncrypted((deps) => deleteEncryptedTransaction(deps, current, fundDelete)),
    markSplitPaidBack: (current: Transaction, input: SplitPaidBackInput) => runEncrypted((deps) => markEncryptedSplitPaidBack(deps, current, input)),
    markSplitsPaidBack: (items: Transaction[], date: string) => runEncrypted((deps) => markEncryptedSplitsPaidBack(deps, items, date)),
    getOwedSplits: async () => runEncrypted((deps) => owedSplitsFromState(deps.authority.getState(), getLocalDateKey())),
    getOldSplits: async () => runEncrypted((deps) => oldSplitsFromState(deps.authority.getState())),
    finishOldSplits: (choices: OldSplitChoice[]) => runEncrypted((deps) => finishEncryptedOldSplits(deps, choices)),
    getTransactionSuggestions: async (query: string, limit = 5) => runEncrypted((deps) => getEncryptedTransactionSuggestions(deps, query, limit)),
  }), [runEncrypted])

  const taxonomyOperations = useMemo(() => ({
    getContexts: async () => runEncrypted((deps) => getEncryptedContexts(deps)),
    getTags: async () => runEncrypted((deps) => getEncryptedTags(deps)),
    getCards: async () => runEncrypted((deps) => getEncryptedCards(deps)),
    getTransactionReferences: async () => runEncrypted((deps) => { const state = deps.authority.getState(); const references = taxonomyFromState(state); const tagsByUse = tagsByUseFromState(state); return { tags: references.tags, quickPickTags: tagsByUse.slice(0, 5), tagsByUse, tagCategories: tagCategoriesFromState(state), recentSetups: recentSetupsFromState(state, getLocalDateKey(), 5), cards: references.cards, contexts: references.contexts } }),
    getOldestTransactionDate: async () => runEncrypted((deps) => {
      const transactions = deps.authority.getState().transactions
      return transactions.reduce<string | null>((oldest, transaction) => oldest === null || transaction.date < oldest ? transaction.date : oldest, null)
    }),
    getTransactionsPage: async (filters: TransactionFilters, page = 1) => runEncrypted((deps) => transactionsPageFromState(deps.authority.getState(), {
      from: filters.date_from,
      to: filters.date_to,
      search: filters.q,
      categories: filters.categories?.split(",") as ("needs" | "wants" | "savings")[] | undefined,
      tagIds: filters.tag_ids?.split(","),
      contextIds: filters.context_ids?.split(","),
      cardIds: filters.card_ids?.split(","),
      isSplit: filters.is_split === "split" ? true : filters.is_split === "not_split" ? false : undefined,
      marks: filters.marks?.split(",") as TransactionMark[] | undefined,
      page,
      pageSize: filters.page_size ?? 50,
      sort: filters.sort === "date_asc" ? "date_asc" : "date_desc",
    }, getLocalDateKey(), filters.projected === "only" ? "only" : filters.projected !== "exclude")),
    createTag: (input: { name: string; icon_key?: string | null }) => runEncrypted((deps) => createEncryptedTag(deps, input)),
    createCard: (input: { name: string }) => runEncrypted((deps) => createEncryptedCard(deps, input)),
    createContext: (input: { name: string; icon_key?: string | null }) => runEncrypted((deps) => createEncryptedContext(deps, input)),
    updateTag: (id: string, input: { name: string; icon_key: string | null }) => runEncrypted((deps) => updateEncryptedTag(deps.authority, id, input)),
    deleteTag: (id: string) => runEncrypted((deps) => deleteEncryptedTag(deps.authority, id)),
    updateCard: (id: string, input: { name?: string; is_favorite?: boolean }) => runEncrypted((deps) => updateEncryptedCard(deps.authority, id, input)),
    deleteCard: (id: string) => runEncrypted((deps) => deleteEncryptedCard(deps.authority, id)),
    updateContext: (id: string, input: { name: string; icon_key: string | null }) => runEncrypted((deps) => updateEncryptedContext(deps.authority, id, input)),
    deleteContext: (id: string) => runEncrypted((deps) => deleteEncryptedContext(deps.authority, id)),
    getTaxonomyUsage: async (month: string) => runEncrypted((deps) => getEncryptedTaxonomyUsage(deps, month)),
    mergeTaxonomy: (kind: TaxonomyKind, fromId: string, toId: string | null) => runEncrypted((deps) => mergeEncryptedTaxonomy(deps.authority, kind, fromId, toId)),
  }), [runEncrypted])

  const fundOperations = useMemo(() => ({
    createFund: (input: CreateFundRequest) => runEncrypted((deps) => createEncryptedFund(deps, input)),
    updateFund: (fundId: string, input: UpdateFundRequest) => runEncrypted((deps) => updateEncryptedFund(deps, fundId, input)),
    setFundStatus: (fundId: string, status: "active" | "archived") => runEncrypted((deps) => setEncryptedFundStatus(deps, fundId, status)),
    moveFundMoney: (fromId: string, toId: string, amount: string) => runEncrypted((deps) => moveEncryptedFundMoney(deps, fromId, toId, amount)),
    dismissFundDone: (fundId: string, key: string) => runEncrypted((deps) => dismissEncryptedFundDone(deps, fundId, key)),
    createFundEntry: (fundId: string, input: CreateFundEntryRequest) => runEncrypted((deps) => createEncryptedFundEntry(deps, fundId, input)),
    getFunds: (filters?: { status?: "active" | "archived" | "all" }) => runEncrypted((deps) => getEncryptedFunds(deps, filters)),
    updateFundEntry: (fundId: string, entry: FundEntry, input: UpdateFundEntryRequest) => runEncrypted((deps) => updateEncryptedFundEntry(deps, fundId, entry, input)),
    deleteFundEntry: (fundId: string, entry: FundEntry) => runEncrypted((deps) => deleteEncryptedFundEntry(deps, fundId, entry)),
    getFund: (fundId: string) => runEncrypted((deps) => getEncryptedFund(deps, fundId)),
    getFundEntries: (fundId: string) => runEncrypted((deps) => getEncryptedFundEntries(deps, fundId)),
    setFundPayments: (fundId: string, input: FundPaymentsRequest) => runEncrypted((deps) => setEncryptedFundPayments(deps, fundId, input)),
    getTransactionFundLink: async (transactionId: string) => runEncrypted((deps) => transactionFundLink(deps, transactionId)),
  }), [runEncrypted])

  const importOperations = useMemo(() => ({
    getImportTags: async () => runEncrypted((deps) => getEncryptedImportTags(deps.authority)),
    planCsvImport: async (rows: CsvRow[], options: EncryptedCsvImportOptions) => runEncrypted((deps) => planEncryptedCsvImport(deps.authority, rows, options)),
    commitCsvImport: (plan: CsvImportPlan, sourceFilename: string) => runEncrypted((deps) => commitEncryptedCsvImport(deps.authority, plan, sourceFilename)),
    rollbackCsvImport: (importRunId: string) => runEncrypted((deps) => rollbackEncryptedCsvImport(deps.authority, importRunId)),
    repairCsvImportLineage: (importRunId: string) => runEncrypted((deps) => repairEncryptedCsvImportLineage(deps.authority, importRunId)),
    getDataRuns: async (limit: number) => runEncrypted((deps) => getEncryptedDataRuns(deps.authority, limit)),
    exportTransactionsCsv: async (filters: { date_from?: string; date_to?: string }) => runEncrypted((deps) => exportEncryptedTransactionsCsv(deps.authority, filters)),
    countExportTransactions: async (filters: { date_from?: string; date_to?: string }) => runEncrypted((deps) => countEncryptedExportTransactions(deps.authority, filters)),
    getAssistantSnapshot: async (options: AssistantSnapshotOptions) => runEncrypted((deps) => renderedAssistantSnapshot(deps, options, getLocalDateKey())),
    getAssistantSnapshotContexts: async () => runEncrypted((deps) => assistantSnapshotContexts(requireEncryptedAuthority(deps).getState())),
  }), [runEncrypted])

  const budgetOperations = useMemo(() => ({
    getBudgetResolution: async (month: string) => runEncrypted((deps) => getEncryptedBudgetResolution(deps.authority, month)),
    getBudgetVersions: async () => runEncrypted((deps) => getEncryptedBudgetVersions(deps.authority)),
    saveBudget: (month: string, payload: Record<string, unknown>) => runEncrypted((deps) => saveEncryptedBudget(deps.authority, month, payload)),
  }), [runEncrypted])

  const derivedOperations = useMemo(() => ({
    getMonthOverview: async (month: string) => runEncrypted((deps) => encryptedMonthOverview(requireEncryptedAuthority(deps).getState(), month)),
    getInsightsMetrics: async (from: string, to: string) => runEncrypted((deps) => encryptedInsights(requireEncryptedAuthority(deps).getState(), from, to)),
    getInsightsTag: async (tagId: string, from: string, to: string) => runEncrypted((deps) => encryptedInsightsTag(requireEncryptedAuthority(deps).getState(), tagId, from, to)),
    getCommitments: async () => runEncrypted((deps) => encryptedCommitments(requireEncryptedAuthority(deps).getState())),
    getRecurringExpenses: async (month: string) => runEncrypted((deps) => encryptedRecurring(requireEncryptedAuthority(deps).getState(), month)),
    materializeRecurring: (month: string) => runEncrypted((deps) => materializeEncryptedRecurring(requireEncryptedAuthority(deps), month)),
    getSavingsPlan: async (month: string) => runEncrypted((deps) => getEncryptedSavingsPlan(deps, month)),
  }), [runEncrypted])

  const closeoutOperations = useMemo(() => ({
    getMonthCloseout: async (month: string) => runEncrypted((deps) => getEncryptedMonthCloseout(deps, month)),
    closeMonth: (month: string, payload: CloseMonthRequest) => runEncrypted((deps) => closeEncryptedMonth(deps, month, payload)),
    updateMonthCloseout: (month: string, payload: UpdateMonthCloseoutRequest) => runEncrypted((deps) => updateEncryptedMonthCloseout(deps, month, { ...payload })),
    reopenMonth: (month: string) => runEncrypted((deps) => reopenEncryptedMonth(deps, month)),
    keepMonthCloseout: (month: string) => runEncrypted((deps) => keepEncryptedMonthCloseout(deps, month)),
  }), [runEncrypted])

  // A new object each time the authority publishes.
  const financialState = authority?.getState()
  const value = useMemo<FinancialAuthorityContextValue>(() => ({
    isVaultSetupRequired,
    isLoading,
    pendingCaptureEnabled: captureEnabled,
    pendingRecoveryEnabled: recoveryEnabled,
    pendingGlobalCount: financialState ? financialState.pendingTransactions.length : 0,
    pendingCloseoutConflicts: financialState ? pendingCloseoutConflicts(financialState) : [],
    getPendingMonthSummary: (month) => runEncrypted((deps) => pendingMonthSummary(deps.authority.getState().pendingTransactions, month)),
    syncFinancialState: async () => { await runEncrypted((deps) => deps.authority.bootstrap()) },
    isUnlocked: Boolean(authority),
    refresh,
    authority,
    unlock,
    adoptCreatedVault,
    unlockWithRecovery,
    changePassphrase,
    replaceRecoverySecret,
    canChangeVaultKeys,
    confirmWithRecoveryKey,
    confirmWithPassphrase,
    lock,
    quickUnlockCapability: quickUnlockSupported ? "supported" : "unsupported",
    unlockGraceMinutes: graceId && authority && graceIdleSeconds ? Math.max(1, Math.round(graceIdleSeconds / 60)) : null,
    quickUnlockStatus,
    unlockWithQuickUnlock,
    enrollQuickUnlock,
    revokeQuickUnlock,
    ...transactionOperations,
    ...taxonomyOperations,
    ...fundOperations,
    ...importOperations,
    ...budgetOperations,
    ...derivedOperations,
    createRecurringExpense: (input) => recurring ? recurring.create(input) : unavailableFinancialOperation(),
    updateRecurringExpense: (id, input) => recurring ? recurring.update(id, input) : unavailableFinancialOperation(),
    deleteRecurringExpense: (id) => recurring ? recurring.delete(id) : unavailableFinancialOperation(),
    scheduleRecurringExpenseChange: (id, input) => recurring ? recurring.schedule(id, input) : unavailableFinancialOperation(),
    cancelRecurringExpenseChange: (currentId, scheduledId) => recurring ? recurring.cancel(currentId, scheduledId) : unavailableFinancialOperation(),
    endRecurringExpense: (id) => recurring ? recurring.end(id) : unavailableFinancialOperation(),
    pauseRecurringExpense: (id) => recurring ? recurring.pause(id) : unavailableFinancialOperation(),
    resumeRecurringExpense: (id) => recurring ? recurring.resume(id) : unavailableFinancialOperation(),
    replaceSavingsPlan: (month, request) => runEncrypted((deps) => replaceEncryptedSavingsPlan(deps, month, request)),
    ...closeoutOperations,
  }), [adoptCreatedVault, authority, financialState, captureEnabled, recoveryEnabled, runEncrypted, budgetOperations, changePassphrase, closeoutOperations, derivedOperations, enrollQuickUnlock, fundOperations, graceId, graceIdleSeconds, importOperations, isLoading, isVaultSetupRequired, lock, quickUnlockStatus, quickUnlockSupported, refresh, recurring, replaceRecoverySecret, canChangeVaultKeys, confirmWithRecoveryKey, confirmWithPassphrase, taxonomyOperations, transactionOperations, unlock, unlockWithQuickUnlock, unlockWithRecovery, revokeQuickUnlock])

  // Keep the grace alive only while the page is visible. iOS suspends timers in
  // the background, which is what makes the server idle timeout measure time away.
  useEffect(() => {
    if (!graceId || !authority) return
    let active = true
    const sendActivity = () => {
      if (document.visibilityState !== "visible") return
      void apiClient.sendUnlockGraceActivity(graceId).catch((error) => {
        // The Vault stays unlocked in memory; only the device half goes.
        if (active && error instanceof ApiError && error.status === 404) endLocalGrace(graceId)
      })
    }
    const onVisibilityChange = () => { if (document.visibilityState === "visible") sendActivity() }
    const interval = window.setInterval(sendActivity, UNLOCK_GRACE_ACTIVITY_INTERVAL_MS)
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => { active = false; window.clearInterval(interval); document.removeEventListener("visibilitychange", onVisibilityChange) }
  }, [authority, endLocalGrace, graceId])

  useEffect(() => { void refresh(); return () => { vaultManager.lock() } }, [refresh, vaultManager])

  return <FinancialAuthorityContext.Provider value={value}>{children}</FinancialAuthorityContext.Provider>
}

export function useFinancialAuthority() {
  const value = useContext(FinancialAuthorityContext)
  if (!value) throw new Error("useFinancialAuthority must be used inside FinancialAuthorityProvider")
  return value
}
