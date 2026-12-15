"use client"

import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react"
import { DialogClose, DialogTitle } from "@/components/ui/dialog"
import { rememberLastFund, TransactionFundField, useTransactionFund } from "./transaction-fund-field"
import { ResponsiveDialogFrame, ResponsiveDialogHandle } from "@/components/ui/responsive-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { Card as CardType, Category, Tag, TransactionSuggestion, CreateTransactionRequest, UpdateTransactionRequest } from "@/lib/domain/financial/app-types"
import { AmountInput } from "@/components/budget/amount-input"
import { InlineCreateCardControl } from "@/components/budget/inline-create-controls"
import { ContextPickerSheet } from "@/components/budget/context-picker-sheet"
import { FundChangeQuestion, type FundChangeQuestionState } from "@/components/budget/fund-change-question"
import { SplitField } from "@/components/budget/split-field"
import { TransactionNotesField } from "@/components/budget/transaction-notes-field"
import { amountChangeQuestion, type FundChange } from "@/lib/domain/financial/fund-paid"
import { formatMoneyCents, parseMoneyCents } from "@/lib/domain/financial/money"
import { halfShareCents } from "@/lib/domain/financial/split"
import { CalendarIcon, Clock, CreditCard, Inbox, MapPin, PenLine, Plus, Repeat, Star, Users, X } from "lucide-react"
import { format } from "date-fns"
import { cn } from "@/lib/utils"
import { ApiError } from "@/lib/api/client"
import { sortCards } from "@/lib/cards"
import { getLocalDateKey, parseDateValue } from "@/lib/date-filters"
import {
  normalizeTransactionNotesForSubmit,
  validateTransactionNotes,
} from "@/lib/transaction-notes"
import { getContextIcon, getTagIcon } from "@/lib/tag-icons"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { initialRecurringSchedule, recurringSchedulePayload, shouldInitializeRecurringOnEnable } from "@/lib/domain/financial/recurring-form"
import { CATEGORY_CONFIG, categoryForTag, dateRowLabel, hasRecurringSchedule, missingField, normalizeAmount, submitLabel } from "./transaction-editor-types"
import { useTransactionEditor } from "./use-transaction-editor"
import { TransactionTagField } from "./transaction-tag-field"
import { TransactionRecurringControls } from "./transaction-recurring-controls"
import { DetailRow, DetailRows, DetailSwitchRow, NativeDateChip, RowChip } from "./transaction-detail-rows"
import { canonicalIsoDate, canonicalMoney, canonicalNullableId, canonicalText, equalCanonicalSnapshots } from "@/lib/form-state/canonical-snapshot"
import { useQuickCapture } from "@/components/review/use-quick-capture"
import { useAuth } from "@/components/auth/auth-provider"
import { clearRememberedCapture, getRememberedCapture } from "@/components/review/capture-recovery"
import { Amount } from "@/components/privacy/amount"

import type { AddTransactionSheetProps } from "./transaction-editor-types"
export type { TransactionCreatedEvent } from "./transaction-editor-types"

/** How many matches show under Description while typing. */
const SHOWN_SUGGESTIONS = 3
type OpenRow = "date" | "card" | "note"

export function TransactionEditorForm({
  open,
  onOpenChange,
  onTransactionCreated,
  onTransactionUpdated,
  mode = "create",
  transaction = null,
}: AddTransactionSheetProps) {
  const financialAuthority = useFinancialAuthority()
  const { profile } = useAuth()
  const isEditMode = mode === "edit" && transaction !== null
  const isCreate = !isEditMode
  const transactionAlreadyRecurring = transaction?.recurring_expense_id != null
  const editor = useTransactionEditor({ mode, transaction })
  const {
    date, setDate, expense, setExpense, amount, setAmount, category, setCategory, isSplit, setIsSplit,
    splitShareMode, setSplitShareMode, splitOtherShare, setSplitOtherShare, splitSettle, setSplitSettle,
    tagId, setTagId, cardId, setCardId, notes, setNotes, makeRecurring, setMakeRecurring,
    recurringEditScope, setRecurringEditScope, recurringBillingType, setRecurringBillingType,
    recurringBillingDay, setRecurringBillingDay, tags, setTags, setQuickPickTags,
    cards, setCards, contexts, setContexts, showNewTag, setShowNewTag, newTagName, setNewTagName,
    newTagIconKey, setNewTagIconKey, showNewCard, setShowNewCard, newCardName, setNewCardName,
    contextId, setContextId, contextPickerOpen, setContextPickerOpen,
    isLoadingTaxonomy, setIsLoadingTaxonomy, isLoadingContexts, setIsLoadingContexts,
    contextLoadError, setContextLoadError, isSubmitting, setIsSubmitting, suggestions, setSuggestions,
    isCreatingTag, setIsCreatingTag, isCreatingCard, setIsCreatingCard, isCreatingContext, setIsCreatingContext,
    error, setError, notesError, setNotesError, amountInputRef, expenseInputRef, scrollContainerRef,
    suggestionRequestRef, appliedSuggestionExpenseRef, didAutoFocusOnOpenRef, recurringScheduleTouchedRef,
    canCreateRecurringRule,
  } = editor
  // Every tag most used first, each tag's usual category, and Log again: all worked out from your own history, in this browser.
  const [tagsByUse, setTagsByUse] = useState<Tag[]>([])
  const [tagCategories, setTagCategories] = useState<Record<string, Category>>({})
  const [recentSetups, setRecentSetups] = useState<TransactionSuggestion[]>([])
  // A category picked by hand with Change stays when the tag changes.
  const [categoryPicked, setCategoryPicked] = useState(false)
  const [tagPickerOpen, setTagPickerOpen] = useState(false)
  const [openRows, setOpenRows] = useState<ReadonlySet<OpenRow>>(new Set())
  const toggleRow = (row: OpenRow) => setOpenRows((current) => {
    const next = new Set(current)
    if (next.has(row)) next.delete(row)
    else next.add(row)
    return next
  })
  const fundChoice = useTransactionFund({ open, transactionId: isEditMode && transaction ? transaction.id : null })
  // Spending paid from a fund keeps its fund; a recurring "future" edit doesn't move money between funds.
  const fundEditable = !fundChoice.paidFrom
  const [captureError, setCaptureError] = useState("")
  const [captureNotice, setCaptureNotice] = useState("")
  const [wasOpen, setWasOpen] = useState(open)
  const [captureBusy, setCaptureBusy] = useState(false)
  const [visibleViewport, setVisibleViewport] = useState<{ height: number; bottomInset: number; mobile: boolean } | null>(null)
  const tagSectionRef = useRef<HTMLDivElement>(null)
  const [focusedField, setFocusedField] = useState<"amount" | "description" | null>(null)
  const [highlightTag, setHighlightTag] = useState(false)
  const initializedEditorKey = useRef<string | null>(null)
  const getTransactionReferences = financialAuthority.getTransactionReferences
  // Save for later: with capturing on, a new transaction with no tag yet can go to Review as it is.
  const captureEnabled = isCreate && financialAuthority.pendingCaptureEnabled
  const quick = useQuickCapture({
    authority: isCreate ? financialAuthority.authority : null,
    busy: captureBusy,
    setBusy: setCaptureBusy,
    onError: setCaptureError,
    onNotice: setCaptureNotice,
    draft: isCreate ? { amount, setAmount, description: expense, setDescription: setExpense, date: format(date, "yyyy-MM-dd"), setDate: (value) => { const next = parseDateValue(value); if (next) setDate(next) } } : undefined,
    onSaved: () => { resetForm(); setCaptureNotice(""); onTransactionCreated?.({ kind: "review" }); onOpenChange(false) },
    accountId: isCreate ? profile?.id : undefined,
  })
  // Messages belong to the last visit: a fresh open never shows an old error.
  // An uncertain save keeps its message, since it must be retried or synced first.
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open && !quick.captureBatch) { setCaptureNotice(""); setCaptureError("") }
  }
  const transitionBlocked = isSubmitting || isCreatingTag || isCreatingCard || isCreatingContext || captureBusy || Boolean(quick.captureBatch)
  const synchronizeCapture = async () => {
    const account = profile?.id ?? ""
    const id = getRememberedCapture(account)
    if (!id || !financialAuthority.authority) return
    setCaptureBusy(true)
    try {
      await financialAuthority.syncFinancialState()
      if (financialAuthority.authority.getState().pendingTransactions.some(item => item.id === id)) {
        clearRememberedCapture(account, id)
        quick.resolveConfirmed()
        setAmount("")
        setExpense("")
        setDate(new Date())
        setCaptureNotice("The capture was found in Review.")
        setCaptureError("")
        onTransactionCreated?.()
      } else setCaptureError("The save outcome is still uncertain. Retry or sync again.")
    } catch { setCaptureError("Unable to sync Review. The save outcome remains uncertain.") }
    finally { setCaptureBusy(false) }
  }

  useEffect(() => {
    if (!open) {
      setVisibleViewport(null)
      return
    }
    const viewport = window.visualViewport
    const updateHeight = () => setVisibleViewport({
      height: Math.round(viewport?.height ?? window.innerHeight),
      bottomInset: Math.max(0, Math.round(window.innerHeight - (viewport?.offsetTop ?? 0) - (viewport?.height ?? window.innerHeight))),
      mobile: window.innerWidth < 640,
    })
    updateHeight()
    viewport?.addEventListener("resize", updateHeight)
    viewport?.addEventListener("scroll", updateHeight)
    window.addEventListener("resize", updateHeight)
    return () => {
      viewport?.removeEventListener("resize", updateHeight)
      viewport?.removeEventListener("scroll", updateHeight)
      window.removeEventListener("resize", updateHeight)
    }
  }, [open])
  const requestOpenChange = (next: boolean) => {
    if (next) { onOpenChange(next); return }
    if (transitionBlocked) return
    onOpenChange(false)
  }

  const parseTransactionDate = (dateStr: string): Date => {
    return parseDateValue(dateStr) ?? new Date()
  }

  const applyRecurringDefaultsFromDate = (selectedDate: Date) => {
    const schedule = initialRecurringSchedule(selectedDate)
    setRecurringBillingDay(schedule.billingDay)
    setRecurringBillingType(schedule.billingType)
  }

  const focusAmountInput = () => {
    window.requestAnimationFrame(() => amountInputRef.current?.focus())
  }

  const focusExpenseInput = () => {
    window.requestAnimationFrame(() => expenseInputRef.current?.focus())
  }

  const loadTaxonomy = useCallback(async () => {
    setIsLoadingTaxonomy(true)
    setError(null)

    try {
      const references = await getTransactionReferences()
      setTags(references.tags)
      setQuickPickTags(references.quickPickTags)
      setTagsByUse(references.tagsByUse)
      setTagCategories(references.tagCategories)
      setRecentSetups(references.recentSetups)
      setCards(sortCards(references.cards))
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.error.message)
      } else {
        setError("Unable to load tags and cards")
      }
    } finally {
      setIsLoadingTaxonomy(false)
    }
  }, [getTransactionReferences])

  const loadContexts = useCallback(async () => {
    setIsLoadingContexts(true)
    setContextLoadError(null)
    try {
      const response = await financialAuthority.getContexts()
      setContexts(response.items)
    } catch (err) {
      setContextLoadError(err instanceof ApiError ? err.error.message : "Unable to load contexts")
    } finally {
      setIsLoadingContexts(false)
    }
  }, [financialAuthority])

  useEffect(() => {
    if (contextPickerOpen) {
      void loadContexts()
    }
  }, [contextPickerOpen, loadContexts])

  useEffect(() => {
    if (!open) {
      setContextPickerOpen(false)
      setTagPickerOpen(false)
    }
  }, [open])

  useEffect(() => {
    if (!open) {
      // A typed create draft survives dismissal (an accidental swipe or Escape must
      // not discard input); an empty one, or an edit, re-initializes on next open.
      const keepCreateDraft = initializedEditorKey.current === "create" && Boolean(amount || expense.trim())
      if (!keepCreateDraft) initializedEditorKey.current = null
      return
    }

    void loadTaxonomy()

    const editorKey = isEditMode && transaction ? `edit:${transaction.id}` : "create"
    if (initializedEditorKey.current === editorKey) return
    initializedEditorKey.current = editorKey

    if (isEditMode && transaction) {
      setDate(parseTransactionDate(transaction.date))
      setExpense(transaction.expense)
      // A split edits what you paid in the amount, and your share beside it.
      const split = transaction.split && transaction.split.status !== "legacy" ? transaction.split : null
      setAmount(split ? split.total : transaction.amount)
      setCategory(transaction.category)
      setCategoryPicked(false)
      setIsSplit(transaction.is_split)
      setSplitShareMode(!transaction.is_split ? "half" : !split ? "unset" : parseMoneyCents(transaction.amount) === halfShareCents(parseMoneyCents(split.total)) ? "half" : "other")
      setSplitOtherShare(split ? transaction.amount : "")
      setSplitSettle(split?.settle ?? "owed")
      setTagId(transaction.tag.id)
      setCardId(transaction.card?.id ?? "")
      setContextId(transaction.context?.id ?? "")
      setNotes(transaction.notes ?? "")
      setShowNewTag(false)
      setNewTagName("")
      setNewTagIconKey("")
      setShowNewCard(false)
      setNewCardName("")
      setOpenRows(new Set())
      setMakeRecurring(false)
      setRecurringEditScope("transaction")
      setRecurringBillingType("day_of_month")
      setRecurringBillingDay(String(parseTransactionDate(transaction.date).getDate()))
      recurringScheduleTouchedRef.current = false
      setSuggestions([])
      setError(null)
      setNotesError(null)
      return
    }

    resetForm()
  }, [isEditMode, loadTaxonomy, open, transaction])

  useEffect(() => {
    if (!open) {
      didAutoFocusOnOpenRef.current = false
      return
    }

    if (didAutoFocusOnOpenRef.current || isEditMode || showNewTag || showNewCard) {
      return
    }

    didAutoFocusOnOpenRef.current = true
    const timeoutId = window.setTimeout(() => {
      if (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement) return
      amountInputRef.current?.focus()
    }, 200)

    return () => window.clearTimeout(timeoutId)
  }, [isEditMode, open, showNewCard, showNewTag])

  useEffect(() => {
    if (!open || isEditMode) {
      suggestionRequestRef.current += 1
      setSuggestions([])
      return
    }

    const query = expense.trim()
    if (query.length < 2) {
      suggestionRequestRef.current += 1
      setSuggestions([])
      return
    }

    const normalizedQuery = query.toLocaleLowerCase()
    if (appliedSuggestionExpenseRef.current && appliedSuggestionExpenseRef.current !== normalizedQuery) {
      appliedSuggestionExpenseRef.current = null
    }

    if (appliedSuggestionExpenseRef.current === normalizedQuery) {
      suggestionRequestRef.current += 1
      setSuggestions([])
      return
    }

    const requestId = suggestionRequestRef.current + 1
    suggestionRequestRef.current = requestId
    const timeoutId = window.setTimeout(() => {
      financialAuthority.getTransactionSuggestions(query, 5)
        .then((response) => {
          if (suggestionRequestRef.current === requestId) {
            setSuggestions(response.items)
          }
        })
        .catch(() => {
          if (suggestionRequestRef.current === requestId) {
            setSuggestions([])
          }
        })
    }, 300)

    return () => window.clearTimeout(timeoutId)
  }, [expense, financialAuthority, isEditMode, open])

  const resetForm = () => {
    const now = new Date()
    setExpense("")
    setAmount("")
    setCategory("needs")
    setCategoryPicked(false)
    setIsSplit(false)
    setSplitShareMode("half")
    setSplitOtherShare("")
    setSplitSettle("owed")
    setTagId("")
    setCardId("")
    setContextId("")
    setNotes("")
    setDate(now)
    setShowNewTag(false)
    setNewTagName("")
    setNewTagIconKey("")
    setShowNewCard(false)
    setNewCardName("")
    setOpenRows(new Set())
    setMakeRecurring(false)
    setRecurringEditScope("transaction")
    setSuggestions([])
    appliedSuggestionExpenseRef.current = null
    recurringScheduleTouchedRef.current = false
    applyRecurringDefaultsFromDate(now)
    setError(null)
    setNotesError(null)
  }

  /** Picks a tag; the category follows it (its usual one) unless one was picked by hand. */
  const pickTag = (nextTagId: string) => {
    setTagId(nextTagId)
    setCategory((current) => categoryForTag(nextTagId, tagCategories, current, categoryPicked))
  }

  const applySuggestion = (suggestion: TransactionSuggestion) => {
    const shouldFocusAmount = amount.trim().length === 0
    appliedSuggestionExpenseRef.current = suggestion.expense.trim().toLocaleLowerCase()
    setExpense(suggestion.expense)
    setTagId(suggestion.tag.id)
    setCategory(suggestion.category)
    setCategoryPicked(false)
    setCardId(suggestion.card?.id ?? "")
    setIsSplit(suggestion.is_split)
    setSplitShareMode("half")
    setSplitSettle("owed")
    setSuggestions([])
    if (shouldFocusAmount) {
      focusAmountInput()
    }
  }

  /** Closes the keyboard and brings the tag row into view, briefly highlighted. */
  const showTagSection = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    window.requestAnimationFrame(() => {
      tagSectionRef.current?.scrollIntoView({ block: "center", behavior: "smooth" })
      setHighlightTag(true)
      window.setTimeout(() => setHighlightTag(false), 1400)
    })
  }

  /** Takes the person to the first required field that is still empty. */
  const goToMissingField = (missing: "amount" | "description" | "tag") => {
    if (missing === "amount") focusAmountInput()
    else if (missing === "description") focusExpenseInput()
    else showTagSection()
  }

  const handleCreateTag = async () => {
    const name = newTagName.trim()
    if (!name) return

    setIsCreatingTag(true)
    setError(null)

    try {
      const created = await financialAuthority.createTag({
        name,
        icon_key: newTagIconKey || null,
      })
      setTags((prev) => [...prev.filter((tag) => tag.id !== created.id), created])
      setTagsByUse((prev) => [created, ...prev.filter((tag) => tag.id !== created.id)])
      setQuickPickTags((prev) => [created, ...prev.filter((tag) => tag.id !== created.id)].slice(0, 5))
      setTagId(created.id)
      setNewTagName("")
      setNewTagIconKey("")
      setShowNewTag(false)
      setTagPickerOpen(false)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.error.message)
      } else {
        setError("Unable to create tag")
      }
    } finally {
      setIsCreatingTag(false)
    }
  }

  const handleCreateCard = async () => {
    const name = newCardName.trim()
    if (!name) return

    setIsCreatingCard(true)
    setError(null)

    try {
      const created = await financialAuthority.createCard({ name })
      setCards((prev) => sortCards([...prev.filter((card) => card.id !== created.id), created]))
      setCardId(created.id)
      setNewCardName("")
      setShowNewCard(false)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.error.message)
      } else {
        setError("Unable to create card")
      }
    } finally {
      setIsCreatingCard(false)
    }
  }

  const handleCreateContext = async (name: string, iconKey: string) => {
    const trimmedName = name.trim()
    if (!trimmedName) return
    setIsCreatingContext(true)
    setContextLoadError(null)
    try {
      const created = await financialAuthority.createContext({ name: trimmedName, icon_key: iconKey || null })
      setContexts((previous) => [...previous.filter((context) => context.id !== created.id), created].sort((a, b) => a.name.localeCompare(b.name)))
      setContextId(created.id)
    } catch (err) {
      throw new Error(err instanceof ApiError ? err.error.message : "Unable to create context")
    } finally {
      setIsCreatingContext(false)
    }
  }

  const normalizedDate = format(date, "yyyy-MM-dd")
  const normalizedExpense = expense.trim()
  const normalizedAmount = normalizeAmount(amount)
  // Split: the amount field holds what you paid; the record's amount is your share.
  const splitActive = isSplit && splitShareMode !== "unset"
  const totalCents = normalizedAmount ? parseMoneyCents(normalizedAmount) : 0
  const normalizedOtherShare = normalizeAmount(splitOtherShare)
  const shareCents = !splitActive ? null : splitShareMode === "half" ? (totalCents > 0 ? halfShareCents(totalCents) : null) : normalizedOtherShare ? parseMoneyCents(normalizedOtherShare) : null
  const shareError = splitActive && splitShareMode === "other" && totalCents > 0 && shareCents != null && shareCents > totalCents ? "Your share can’t be more than what you paid." : null
  const splitIncomplete = splitActive && (shareCents == null || shareCents <= 0)
  const savedAmount = splitActive && shareCents != null ? formatMoneyCents(shareCents) : normalizedAmount
  const savedSplit = splitActive && normalizedAmount ? { total: normalizedAmount, settle: splitSettle } : null
  const baselineSplit = transaction?.split && transaction.split.status !== "legacy" ? { total: canonicalMoney(transaction.split.total), settle: transaction.split.settle } : null
  const normalizedTransactionSnapshot = {
    date: canonicalIsoDate(normalizedDate),
    expense: canonicalText(normalizedExpense),
    amount: canonicalMoney(savedAmount),
    category,
    is_split: isSplit,
    split_total: splitActive ? canonicalMoney(normalizedAmount) : baselineSplit && isSplit ? baselineSplit.total : null,
    split_settle: splitActive ? splitSettle : baselineSplit && isSplit ? baselineSplit.settle : null,
    notes: normalizeTransactionNotesForSubmit(notes),
    tag_id: canonicalNullableId(tagId),
    card_id: canonicalNullableId(cardId),
    context_id: canonicalNullableId(contextId),
  }
  const baselineTransactionSnapshot = isEditMode && transaction
    ? {
      date: canonicalIsoDate(transaction.date),
      expense: canonicalText(transaction.expense),
      amount: canonicalMoney(transaction.amount),
      category: transaction.category,
      is_split: transaction.is_split,
      split_total: baselineSplit?.total ?? null,
      split_settle: baselineSplit?.settle ?? null,
      notes: normalizeTransactionNotesForSubmit(transaction.notes ?? ""),
      tag_id: canonicalNullableId(transaction.tag.id),
      card_id: canonicalNullableId(transaction.card?.id),
      context_id: canonicalNullableId(transaction.context?.id),
    }
    : null
  const hasEditChanges = !isEditMode || !baselineTransactionSnapshot
    ? true
    : !equalCanonicalSnapshots(normalizedTransactionSnapshot, baselineTransactionSnapshot) || (makeRecurring && !transactionAlreadyRecurring) || (fundEditable && (category === "savings" ? fundChoice.changed : Boolean(fundChoice.initialFundId)))
  const hasRecurringTemplateChanges = !isEditMode || !transaction
    ? false
    : !equalCanonicalSnapshots(
      { expense: canonicalText(expense), amount: canonicalMoney(amount), category, tag_id: canonicalNullableId(tagId), card_id: canonicalNullableId(cardId) },
      { expense: canonicalText(transaction.expense), amount: canonicalMoney(transaction.amount), category: transaction.category, tag_id: canonicalNullableId(transaction.tag.id), card_id: canonicalNullableId(transaction.card?.id) }
    )

  // Changing the amount of a purchase a fund paid asks where the difference went before saving.
  const hasValidRecurringConfig = hasRecurringSchedule(makeRecurring, recurringBillingType, recurringBillingDay)
  /** What the save button allows; Enter and every other way of saving follow the same rule. */
  const canSave = !isSubmitting && !isLoadingTaxonomy && hasValidRecurringConfig && !shareError && (!isEditMode || hasEditChanges)
  const [fundQuestion, setFundQuestion] = useState<FundChangeQuestionState | null>(null)
  const fundChangeRef = useRef<FundChange | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const savingRef = useRef(false)
  /** The question to ask, or null: saving goes straight on (no wait) when there is none. */
  const fundChangeNeeded = () => {
    // Asked for every scope: "this and future" changes this purchase too.
    const fundPaid = isEditMode ? transaction?.fund_paid : null
    if (!fundPaid || !transaction || !normalizedAmount || fundChangeRef.current) return null
    // A split compares what you paid: the part owed to you hasn't come back yet.
    const oldCents = parseMoneyCents(baselineSplit?.total ?? transaction.amount)
    const newCents = parseMoneyCents(normalizedAmount)
    const paidCents = parseMoneyCents(fundPaid.amount)
    const kind = amountChangeQuestion(paidCents, oldCents, newCents)
    return kind ? { kind, fundPaid, paidCents, oldCents, newCents } : null
  }
  const askFundChange = async (need: NonNullable<ReturnType<typeof fundChangeNeeded>>) => {
    const funds = await financialAuthority.getFunds({ status: "all" }).catch(() => null)
    const balance = funds?.items.find((item) => item.id === need.fundPaid.fund_id)?.current_balance ?? "0.00"
    setFundQuestion({ kind: need.kind, fundName: need.fundPaid.fund_name, fundPaidCents: need.paidCents, oldCents: need.oldCents, newCents: need.newCents, balanceCents: parseMoneyCents(balance) })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    // Every way of saving (the button, Enter on Description, the fund question) goes through
    // here, so the button's rules apply to all of them, and only one save runs at a time.
    if (savingRef.current || !canSave) return
    const nextNotesError = validateTransactionNotes(notes)
    const normalizedNotes = normalizeTransactionNotesForSubmit(notes)

    if (nextNotesError) {
      setNotesError(nextNotesError)
      setOpenRows((current) => new Set(current).add("note"))
      return
    }

    if (!tagId) {
      setError("Please select a tag")
      return
    }

    if (isEditMode && transactionAlreadyRecurring && recurringEditScope === "future" && !hasRecurringTemplateChanges) {
      setError("Change the amount, description, category, tag, or card before applying to future transactions.")
      return
    }

    if (!normalizedAmount) {
      setError("Please enter a valid amount")
      return
    }

    if (splitIncomplete) {
      setError("Enter your share of what you paid")
      return
    }
    const amountToSave = splitActive && shareCents != null ? formatMoneyCents(shareCents) : normalizedAmount

    const fundNeed = fundChangeNeeded()
    if (fundNeed) {
      await askFundChange(fundNeed)
      return
    }
    const fundChange = fundChangeRef.current
    fundChangeRef.current = null

    savingRef.current = true
    setIsSubmitting(true)
    setError(null)
    setNotesError(null)

    try {
      if (isEditMode && transaction) {
        const payload: UpdateTransactionRequest = {
          date: normalizedDate,
          expense: expense.trim(),
          amount: amountToSave,
          category,
          is_split: isSplit,
          ...(savedSplit ? { split: savedSplit } : {}),
          notes: normalizedNotes,
          tag_id: tagId,
          card_id: cardId || undefined,
          context_id: contextId || null,
        }
        if (fundChange) payload.fund_change = fundChange
        if (fundEditable && recurringEditScope !== "future" && (fundChoice.initialFundId || fundChoice.fundId)) {
          payload.fund_id = category === "savings" ? fundChoice.fundId || null : null
        }
        const updated = recurringEditScope === "future"
          ? await financialAuthority.updateRecurringTransaction(transaction, payload)
          : await financialAuthority.updateTransaction(transaction, payload)

        if (makeRecurring && !transactionAlreadyRecurring) {
          const startsMonth = format(date, "yyyy-MM")

          await financialAuthority.createRecurringExpense({
            expense: expense.trim(),
            amount: amountToSave,
            ...(savedSplit ? { split: { total: savedSplit.total, settle: savedSplit.settle, paid_back_each_month: false } } : {}),
            category,
            tag_id: tagId,
            card_id: cardId || null,
            ...recurringSchedulePayload(recurringBillingType, recurringBillingDay),
            starts_month: startsMonth,
            is_active: true,
            seed_transaction_id: updated.id,
          })
        }

        onTransactionUpdated?.(updated)
      } else {
        const payload: CreateTransactionRequest = {
          date: normalizedDate,
          expense: expense.trim(),
          amount: amountToSave,
          category,
          is_split: isSplit,
          ...(savedSplit ? { split: savedSplit } : {}),
          tag_id: tagId,
        }

        if (cardId) {
          payload.card_id = cardId
        }
        if (contextId) {
          payload.context_id = contextId
        }
        if (normalizedNotes !== null) {
          payload.notes = normalizedNotes
        }
        if (category === "savings" && fundChoice.funds.length > 0) {
          if (fundChoice.fundId) payload.fund_id = fundChoice.fundId
          rememberLastFund(fundChoice.fundId)
        }

        const created = await financialAuthority.createTransaction(payload)

        if (makeRecurring) {
          const startsMonth = format(date, "yyyy-MM")

          try {
            await financialAuthority.createRecurringExpense({
              expense: expense.trim(),
              amount: amountToSave,
              ...(savedSplit ? { split: { total: savedSplit.total, settle: savedSplit.settle, paid_back_each_month: false } } : {}),
              category,
              tag_id: tagId,
              card_id: cardId || null,
              ...recurringSchedulePayload(recurringBillingType, recurringBillingDay),
              starts_month: startsMonth,
              is_active: true,
              seed_transaction_id: created.id,
            })
          } catch (recurringError) {
            try {
              await financialAuthority.deleteTransaction(created)
            } catch {
              // Best-effort rollback; primary error below.
            }
            throw recurringError
          }
        }

        // Undo removes the purchase; one that also started a recurring rule is undone from Recurring instead.
        onTransactionCreated?.({ kind: "added", transaction: created, undoable: !makeRecurring })
        resetForm()
      }

      onOpenChange(false)
    } catch (err) {
      if (err instanceof ApiError) {
        const fieldError = err.error.details?.find((detail) => detail.field === "notes")
        if (fieldError) {
          setNotesError(
            fieldError.message.includes("255")
              ? "Notes must be 255 characters or fewer."
              : fieldError.message
          )
          setOpenRows((current) => new Set(current).add("note"))
        }
        setError(fieldError && err.error.details?.length === 1 ? null : err.error.message)
      } else {
        const code = err && typeof err === "object" && "code" in err ? String((err as { code?: unknown }).code) : ""
        const recurringMessages: Record<string, string> = {
          RECURRING_SOURCE_NOT_FOUND: "This transaction is no longer linked to a recurring commitment. Refresh and try again.",
          RECURRING_PROPAGATION_CONFLICT: "The recurring timeline has changed. Edit the future version from Settings → Recurring first.",
          RECURRING_FUTURE_VERSION_ALREADY_MATERIALIZED: "That future version has already posted. It can no longer be changed as a future version.",
          RECURRING_NO_TEMPLATE_CHANGES: "Change the amount, description, category, tag, or card before applying to future transactions.",
        }
        setError(recurringMessages[code] ?? (isEditMode ? "Unable to update transaction" : "Unable to create transaction"))
      }
    } finally {
      savingRef.current = false
      setIsSubmitting(false)
    }
  }

  const categoryConfig = CATEGORY_CONFIG
  const primarySuggestion = !isEditMode ? suggestions[0] : undefined
  const shownSuggestions = !isEditMode ? suggestions.slice(0, SHOWN_SUGGESTIONS) : []
  const primarySuggestionIsPrefixMatch =
    primarySuggestion &&
    expense.length > 0 &&
    primarySuggestion.expense.toLocaleLowerCase().startsWith(expense.toLocaleLowerCase())
  // Only while Description has focus: shown after you move on, it would read as text the field doesn't hold.
  const expenseAutocompleteCompletion =
    focusedField === "description" &&
    primarySuggestionIsPrefixMatch &&
    primarySuggestion.expense.length > expense.length
      ? primarySuggestion.expense.slice(expense.length)
      : ""
  /** "Rides · Wants · Amex Gold · 23 times": what using it fills in, and how often you used it. */
  const setupLine = (suggestion: TransactionSuggestion) => [
    suggestion.tag.name,
    categoryConfig[suggestion.category].label,
    suggestion.card?.name,
    suggestion.is_split ? "Split" : null,
    suggestion.usage_count > 1 ? `${suggestion.usage_count} times` : null,
  ].filter(Boolean).join(" · ")
  const cardChipLabel = (card: CardType) => card.name.trim().replace(/\s+/g, " ")
  const selectedCard = cards.find((card) => card.id === cardId) ?? (transaction?.card?.id === cardId ? transaction.card : null)
  const selectedContext = contextId ? contexts.find((context) => context.id === contextId) ?? (transaction?.context?.id === contextId ? transaction.context : null) : null
  const SelectedContextIcon = selectedContext ? getContextIcon(selectedContext.name, selectedContext.icon_key) : null
  const today = getLocalDateKey()
  const yesterdayDate = new Date()
  yesterdayDate.setDate(yesterdayDate.getDate() - 1)
  const yesterday = format(yesterdayDate, "yyyy-MM-dd")
  const submitButtonLabel = submitLabel({ isEditMode, isSubmitting, recurringEditScope, normalizedAmount, expense, tagId, savedAmount, split: splitActive })
  const missing = missingField({ normalizedAmount, expense, tagId })
  // Save for later: offered while no tag is picked and something is typed, or to retry an uncertain save.
  const showSaveForLater = captureEnabled && (Boolean(quick.captureBatch) || (!tagId && Boolean(amount || normalizedExpense)))
  const saveForLater = () => { void quick.capture({ preventDefault: () => undefined } as FormEvent) }
  // The keyboard is up when the visible viewport is clearly shorter than the window.
  const keyboardOpen = Boolean(visibleViewport?.mobile && typeof window !== "undefined" && window.innerHeight - visibleViewport.height > 120)
  const amountCompact = keyboardOpen && focusedField !== "amount"
  // Log again shows while Description is empty. It goes at the first letter typed (while the
  // fingers are on the keyboard), never on a tap elsewhere, so nothing moves under a tap.
  const showLogAgain = isCreate && recentSetups.length > 0 && normalizedExpense === ""
  const showSuggestions = focusedField === "description" && shownSuggestions.length > 0
  const splitProps = {
    isSplit,
    onSplitChange: (value: boolean) => {
      setIsSplit(value)
      if (value && splitShareMode === "unset" && !(transaction?.is_split)) setSplitShareMode("half")
    },
    totalCents,
    shareMode: splitShareMode,
    onShareModeChange: setSplitShareMode,
    otherShare: splitOtherShare,
    onOtherShareChange: setSplitOtherShare,
    shareCents,
    settle: splitSettle,
    onSettleChange: (value: string) => setSplitSettle(value === "settled" ? "settled" : "owed"),
    shareError,
    monthName: format(date, "MMMM"),
  }
  const recurringProps = {
    canCreateRecurringRule,
    makeRecurring,
    onMakeRecurringChange: setMakeRecurring,
    recurringBillingType,
    onBillingTypeChange: setRecurringBillingType,
    recurringBillingDay,
    onBillingDayChange: setRecurringBillingDay,
    isEditMode,
    transactionAlreadyRecurring,
    recurringEditScope,
    onEditScopeChange: setRecurringEditScope,
    onScheduleTouched: () => { recurringScheduleTouchedRef.current = true },
    shouldInitializeSchedule: (nextValue: boolean) => shouldInitializeRecurringOnEnable(nextValue, makeRecurring, recurringScheduleTouchedRef.current),
    onInitializeSchedule: () => applyRecurringDefaultsFromDate(date),
  }
  return (
    <>
      <ResponsiveDialogFrame
        open={open}
        onOpenChange={requestOpenChange}
        scrollRef={scrollContainerRef}
        style={visibleViewport?.mobile ? ({
          height: `min(calc(${visibleViewport.height}px - env(safe-area-inset-top) - .75rem),44rem)`,
          bottom: `${visibleViewport.bottomInset}px`,
        } as CSSProperties) : undefined}
        className="h-[min(calc(100dvh-env(safe-area-inset-top)-0.75rem),44rem)] sm:h-auto sm:max-h-[min(90dvh,44rem)] sm:w-[min(calc(100dvw-2rem),36rem)] sm:max-w-[36rem]"
      >
        <form ref={formRef} onSubmit={handleSubmit} className="flex min-h-0 min-w-0 w-full flex-1 flex-col" autoComplete="off" data-form-type="other">
          <div className="shrink-0 px-4 pt-2 sm:px-6 sm:pt-4">
            <ResponsiveDialogHandle className="mb-1" />
            <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center">
              <DialogClose disabled={transitionBlocked} className="-ml-2.5 inline-flex size-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
                <X className="size-5" aria-hidden="true" />
                <span className="sr-only">Close</span>
              </DialogClose>
              <DialogTitle className="truncate text-center text-[17px] font-semibold">
                {isEditMode ? "Edit Transaction" : "New Transaction"}
              </DialogTitle>
              <span aria-hidden="true" />
            </div>
          </div>

          <div ref={scrollContainerRef} className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pb-4 pt-1 sm:px-6 sm:pb-5">
            <div className="grid min-w-0 max-w-full gap-4">
              <AmountInput
                ref={amountInputRef}
                id="transaction-amount"
                name="transaction_amount"
                value={amount}
                onValueChange={setAmount}
                label={splitActive ? "Amount you paid" : "Amount"}
                onEnter={focusExpenseInput}
                onFocus={() => setFocusedField("amount")}
                onBlur={() => setFocusedField((current) => current === "amount" ? null : current)}
                compact={amountCompact}
                className={amountCompact ? "border-0 bg-muted/60" : "border-0 bg-transparent py-2"}
                required
              />

              <div className="relative flex min-w-0 flex-col gap-1.5">
                <Label htmlFor="expense" className="mx-1 text-sm font-medium text-muted-foreground">
                  Description
                </Label>
                <div className="relative">
                  <Input
                    ref={expenseInputRef}
                    id="expense"
                    placeholder="What was it?"
                    value={expense}
                    onChange={(e) => setExpense(e.target.value)}
                    onFocus={() => setFocusedField("description")}
                    onBlur={() => setFocusedField((current) => current === "description" ? null : current)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" || event.nativeEvent.isComposing) return
                      event.preventDefault()
                      // Done: everything is filled in, so Enter saves.
                      if (normalizedAmount && expense.trim() && tagId) {
                        if (canSave) event.currentTarget.form?.requestSubmit()
                        return
                      }
                      // Next: take the first match (the grey completion) with its setup, then go on.
                      const suggestion = expenseAutocompleteCompletion || (primarySuggestion && primarySuggestion.expense.trim().toLocaleLowerCase() === expense.trim().toLocaleLowerCase()) ? primarySuggestion : undefined
                      if (suggestion) applySuggestion(suggestion)
                      const nextMissing = missingField({ normalizedAmount, expense: suggestion ? suggestion.expense : expense, tagId: suggestion ? suggestion.tag.id : tagId })
                      if (nextMissing === "amount") return
                      if (nextMissing === "description") return
                      if (nextMissing === "tag") showTagSection()
                      else event.currentTarget.blur()
                    }}
                    enterKeyHint={normalizedAmount && expense.trim() && tagId ? "done" : "next"}
                    aria-autocomplete="list"
                    aria-controls={showSuggestions ? "transaction-suggestions" : undefined}
                    className="relative z-10 h-[3.25rem] rounded-xl border-border bg-card text-base focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary dark:bg-card md:text-base"
                    required
                  />
                  {expenseAutocompleteCompletion && (
                    <div
                      data-testid="description-completion"
                      className="pointer-events-none absolute inset-0 z-20 flex h-[3.25rem] items-center overflow-hidden rounded-xl px-3 text-base"
                      aria-hidden="true"
                    >
                      <span className="invisible whitespace-pre">{expense}</span>
                      <span className="whitespace-pre text-muted-foreground/55">{expenseAutocompleteCompletion}</span>
                    </div>
                  )}
                </div>
                {/* Matches float over what's below, so nothing moves while you type. */}
                {showSuggestions && (
                  <div id="transaction-suggestions" role="list" aria-label="Matches from before" className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-2xl bg-card shadow-lg ring-1 ring-border/60">
                    {shownSuggestions.map((suggestion, index) => {
                      const Icon = getTagIcon(suggestion.tag.name, suggestion.tag.icon_key)
                      const typed = expense.trim()
                      const boldLength = suggestion.expense.toLocaleLowerCase().startsWith(typed.toLocaleLowerCase()) ? typed.length : 0
                      return (
                        <div role="listitem" key={`${suggestion.expense}-${index}`} className={cn(index > 0 && "border-t border-border/60")}>
                          <button
                            type="button"
                            onPointerDown={(event) => event.preventDefault()}
                            onClick={() => applySuggestion(suggestion)}
                            aria-label={`Use ${suggestion.expense}: ${setupLine(suggestion)}`}
                            className={cn("flex min-h-14 w-full cursor-pointer items-center gap-3 px-3.5 py-2 text-left hover:bg-muted/50", index === 0 && "bg-muted/30")}
                          >
                            <span className="flex size-[2.125rem] shrink-0 items-center justify-center rounded-[10px] bg-muted"><Icon className="size-[17px] text-muted-foreground" aria-hidden="true" /></span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[15px]"><b className="font-semibold">{suggestion.expense.slice(0, boldLength)}</b>{suggestion.expense.slice(boldLength)}</span>
                              <span className="block truncate text-[13px] text-muted-foreground">{setupLine(suggestion)}</span>
                            </span>
                            {index === 0 && <span className="hidden shrink-0 text-xs font-semibold text-primary sm:inline">Enter ↵</span>}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {showLogAgain && (
                <div className="min-w-0 space-y-2" data-testid="log-again">
                  <div className="mx-1 flex items-center justify-between gap-2">
                    <p className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground" id="log-again-label"><Clock className="size-3.5" aria-hidden="true" />Log again</p>
                    <p className="truncate text-xs text-muted-foreground">fills tag, card, category</p>
                  </div>
                  {/* One row that scrolls sideways; the fade and the matching right padding hint that more chips sit past the edge. */}
                  <div
                    role="list"
                    aria-labelledby="log-again-label"
                    className="-mx-1 flex gap-2 overflow-x-auto px-1 pr-8 [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  >
                    {recentSetups.map((setup) => {
                      const Icon = getTagIcon(setup.tag.name, setup.tag.icon_key)
                      return (
                        <div role="listitem" key={setup.expense} className="shrink-0">
                          <button
                            type="button"
                            onPointerDown={(event) => event.preventDefault()}
                            onClick={() => applySuggestion(setup)}
                            aria-label={`Log ${setup.expense} again: ${setupLine(setup)}`}
                            className="inline-flex h-10 max-w-[14rem] cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-3.5 text-sm font-medium hover:bg-muted/50"
                          >
                            <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            <span className="truncate">{setup.expense}</span>
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              <TransactionTagField
                tags={tagsByUse.length > 0 || tags.length === 0 ? tagsByUse : tags}
                value={tagId}
                onChange={pickTag}
                category={category}
                onCategoryPick={(next) => { setCategory(next); setCategoryPicked(true) }}
                showCategory={Boolean(tagId) || isEditMode}
                tagCategories={tagCategories}
                pickerOpen={tagPickerOpen}
                onPickerOpenChange={setTagPickerOpen}
                create={{
                  open: showNewTag,
                  name: newTagName,
                  iconKey: newTagIconKey,
                  submitting: isCreatingTag,
                  onOpenChange: (next) => { setShowNewTag(next); if (!next) { setNewTagName(""); setNewTagIconKey("") } },
                  onNameChange: setNewTagName,
                  onIconKeyChange: setNewTagIconKey,
                  onSubmit: () => void handleCreateTag(),
                }}
                loading={isLoadingTaxonomy}
                highlight={highlightTag}
                sectionRef={tagSectionRef}
              />

              {category === "savings" && fundEditable && (
                <TransactionFundField funds={fundChoice.funds} fundId={fundChoice.fundId} onChange={fundChoice.setFundId} amount={normalizedAmount ?? ""} showEffect={!isEditMode || fundChoice.changed} />
              )}
              {fundChoice.paidFrom && <p className="mx-1 text-xs text-muted-foreground">Paid from {fundChoice.paidFrom}. The fund changes with this transaction.</p>}

              <DetailRows>
                <DetailRow icon={CalendarIcon} label="Date" value={dateRowLabel(normalizedDate, today)} expanded={openRows.has("date")} onToggle={() => toggleRow("date")} testId="date-row">
                  <div role="radiogroup" aria-label="Date" className="flex flex-wrap gap-2">
                    <RowChip selected={normalizedDate === today} onClick={() => setDate(new Date())}>Today</RowChip>
                    <RowChip selected={normalizedDate === yesterday} onClick={() => setDate(yesterdayDate)}>Yesterday</RowChip>
                    <NativeDateChip value={normalizedDate} selected={normalizedDate !== today && normalizedDate !== yesterday} onChange={(value) => { const next = parseDateValue(value); if (next) setDate(next) }} />
                  </div>
                </DetailRow>
                <DetailRow
                  icon={CreditCard}
                  label="Card"
                  value={selectedCard ? <span className="inline-flex items-center gap-1">{cardChipLabel(selectedCard)}{selectedCard.is_favorite && <Star className="size-3 fill-amber-400 text-amber-500" aria-hidden="true" />}</span> : "None"}
                  valueMuted={!selectedCard}
                  expanded={openRows.has("card")}
                  onToggle={() => toggleRow("card")}
                  testId="card-row"
                >
                  {showNewCard ? (
                    <InlineCreateCardControl
                      name={newCardName}
                      onNameChange={setNewCardName}
                      onCancel={() => { setShowNewCard(false); setNewCardName("") }}
                      onSubmit={() => void handleCreateCard()}
                      isSubmitting={isCreatingCard}
                      subtitle="It will be selected for this transaction."
                      surfaceClassName="bg-background"
                    />
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <div role="radiogroup" aria-label="Choose a card" className="contents">
                        {cards.map((card) => (
                          <RowChip key={card.id} selected={card.id === cardId} onClick={() => setCardId(card.id)} ariaLabel={card.name} icon={card.is_favorite ? <Star className={cn("size-3.5", card.id === cardId ? "fill-current" : "fill-amber-400 text-amber-500")} aria-hidden="true" /> : undefined}>
                            <span className="truncate">{cardChipLabel(card)}</span>
                          </RowChip>
                        ))}
                        <RowChip selected={!cardId} onClick={() => setCardId("")}>No card</RowChip>
                      </div>
                      {isLoadingTaxonomy && cards.length === 0 && <span className="inline-flex h-10 items-center px-2 text-sm text-muted-foreground">Loading cards…</span>}
                      <button type="button" onClick={() => setShowNewCard(true)} className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-border px-3.5 text-sm font-medium text-muted-foreground hover:text-foreground">
                        <Plus className="size-4" aria-hidden="true" />New card
                      </button>
                    </div>
                  )}
                </DetailRow>
                <DetailSwitchRow icon={Users} label="Split" ariaLabel="Split it" checked={isSplit} onCheckedChange={splitProps.onSplitChange} testId="split-row">
                  <SplitField {...splitProps} embedded />
                </DetailSwitchRow>
                {canCreateRecurringRule && (
                  <DetailSwitchRow
                    icon={Repeat}
                    label="Repeat monthly"
                    checked={makeRecurring}
                    onCheckedChange={(checked) => {
                      setMakeRecurring(checked)
                      if (recurringProps.shouldInitializeSchedule(checked)) recurringProps.onInitializeSchedule()
                    }}
                    testId="repeat-row"
                  >
                    <TransactionRecurringControls {...recurringProps} embedded />
                  </DetailSwitchRow>
                )}
                <DetailRow
                  icon={MapPin}
                  label="Context"
                  value={selectedContext ? <span className="inline-flex items-center gap-1.5">{SelectedContextIcon && <SelectedContextIcon className="size-4 text-muted-foreground" aria-hidden="true" />}{selectedContext.name}</span> : "None"}
                  valueMuted={!selectedContext}
                  onPress={() => setContextPickerOpen(true)}
                  trailing={selectedContext ? (
                    <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0 rounded-full" aria-label="Remove context" onClick={() => setContextId("")}>
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  ) : undefined}
                  testId="context-row"
                />
                <DetailRow
                  icon={PenLine}
                  label="Note"
                  value={notes.trim() ? notes.trim() : "Add"}
                  valueMuted
                  expanded={openRows.has("note") || Boolean(notesError)}
                  onToggle={() => toggleRow("note")}
                  testId="note-row"
                >
                  <TransactionNotesField
                    value={notes}
                    onChange={(value) => {
                      setNotes(value)
                      if (notesError) setNotesError(validateTransactionNotes(value))
                    }}
                    error={notesError}
                    hideLabel
                  />
                </DetailRow>
              </DetailRows>

              {isEditMode && transactionAlreadyRecurring && <TransactionRecurringControls {...recurringProps} />}

              {error && (
                <p className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{error}</p>
              )}
              {quick.captureBatch && <p className="text-sm text-muted-foreground">The save outcome is uncertain. Retry the same save before leaving.</p>}
              {captureError && <p role="alert" className="text-sm text-destructive">{captureError}</p>}
              {captureNotice && <p role="status" className="text-sm text-foreground">{captureNotice}</p>}
              {quick.captureBatch && <Button type="button" variant="outline" disabled={captureBusy || !financialAuthority.authority} onClick={() => void synchronizeCapture()}>Sync Review</Button>}
            </div>
          </div>

          <div className="shrink-0 border-t border-border/50 bg-background px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-5">
            <Button
              type={missing ? "button" : "submit"}
              className={cn("h-12 w-full rounded-full text-base font-semibold", missing && "bg-primary/45 hover:bg-primary/55")}
              // With a required field empty, the button takes you there instead of doing nothing.
              onClick={missing ? () => goToMissingField(missing) : undefined}
              disabled={missing ? isSubmitting || isLoadingTaxonomy || !hasValidRecurringConfig || captureBusy : !canSave || captureBusy}
            >
              <Amount>{submitButtonLabel}</Amount>
            </Button>
            {showSaveForLater && (
              <Button
                type="button"
                variant="ghost"
                className="mt-1.5 h-10 w-full gap-2 text-[15px] font-semibold text-primary hover:text-primary"
                disabled={captureBusy || isSubmitting || !financialAuthority.authority}
                onClick={saveForLater}
              >
                <Inbox className="size-4" aria-hidden="true" />{quick.captureBatch ? "Retry saving to Review" : "Save to Review for later"}
              </Button>
            )}
          </div>
        </form>
      </ResponsiveDialogFrame>
      <ContextPickerSheet
        open={contextPickerOpen}
        onOpenChange={setContextPickerOpen}
        contexts={contexts}
        selectedContextId={contextId}
        isLoading={isLoadingContexts}
        error={contextLoadError}
        onRetry={() => void loadContexts()}
        onSelect={setContextId}
        onCreate={handleCreateContext}
      />
      {fundQuestion && <FundChangeQuestion
        question={fundQuestion}
        onCancel={() => setFundQuestion(null)}
        onAnswer={(change) => {
          fundChangeRef.current = change
          setFundQuestion(null)
          formRef.current?.requestSubmit()
        }}
      />}
    </>
  )
}
