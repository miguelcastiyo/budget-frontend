"use client"

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react"
import { DialogClose, DialogTitle } from "@/components/ui/dialog"
import { readAddSheetMode, rememberAddSheetMode } from "@/lib/add-sheet-mode"
import { rememberLastFund, TransactionFundField, useTransactionFund } from "./transaction-fund-field"
import { ResponsiveDialogFrame, ResponsiveDialogHandle } from "@/components/ui/responsive-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { Card as CardType, TransactionSuggestion, CreateTransactionRequest, UpdateTransactionRequest } from "@/lib/domain/financial/app-types"
import { Calendar } from "@/components/ui/calendar"
import { AmountInput } from "@/components/budget/amount-input"
import { FormChipRail, type FormChipRailItem } from "@/components/budget/form-chip-rail"
import { InlineCreateCardControl, InlineCreateTagControl } from "@/components/budget/inline-create-controls"
import { ContextPickerSheet } from "@/components/budget/context-picker-sheet"
import { FundChangeQuestion, type FundChangeQuestionState } from "@/components/budget/fund-change-question"
import { amountChangeQuestion, type FundChange } from "@/lib/domain/financial/fund-paid"
import { formatMoneyCents, parseMoneyCents } from "@/lib/domain/financial/money"
import { halfShareCents } from "@/lib/domain/financial/split"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { CalendarIcon, ChevronDown, CreditCard, Plus, Star, X } from "lucide-react"
import { format } from "date-fns"
import { cn } from "@/lib/utils"
import { ApiError } from "@/lib/api/client"
import { sortCards } from "@/lib/cards"
import { parseDateValue } from "@/lib/date-filters"
import {
  normalizeTransactionNotesForSubmit,
  validateTransactionNotes,
} from "@/lib/transaction-notes"
import { getContextIcon, getTagIcon } from "@/lib/tag-icons"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { initialRecurringSchedule, recurringSchedulePayload, shouldInitializeRecurringOnEnable } from "@/lib/domain/financial/recurring-form"
import { CATEGORY_CONFIG, hasRecurringSchedule, missingField, normalizeAmount, submitLabel } from "./transaction-editor-types"
import { useTransactionEditor } from "./use-transaction-editor"
import { TransactionDetailsSection } from "./transaction-details-section"
import { TransactionCategoryPicker } from "./transaction-category-picker"
import { canonicalIsoDate, canonicalMoney, canonicalNullableId, canonicalText, equalCanonicalSnapshots } from "@/lib/form-state/canonical-snapshot"
import { useQuickCapture } from "@/components/review/use-quick-capture"
import { getLocalDateKey } from "@/lib/date-filters"
import { useAuth } from "@/components/auth/auth-provider"
import { clearRememberedCapture, getRememberedCapture } from "@/components/review/capture-recovery"

import type { AddTransactionSheetProps } from "./transaction-editor-types"

export function TransactionEditorForm({
  open,
  onOpenChange,
  onTransactionCreated,
  onTransactionUpdated,
  mode = "create",
  transaction = null,
  initialCapture = false,
}: AddTransactionSheetProps) {
  const financialAuthority = useFinancialAuthority()
  const { profile } = useAuth()
  const isEditMode = mode === "edit" && transaction !== null
  const classicQuickAdd = !isEditMode
  const transactionAlreadyRecurring = transaction?.recurring_expense_id != null
  const editor = useTransactionEditor({ mode, transaction })
  const {
    date, setDate, expense, setExpense, amount, setAmount, category, setCategory, isSplit, setIsSplit,
    splitShareMode, setSplitShareMode, splitOtherShare, setSplitOtherShare, splitSettle, setSplitSettle,
    tagId, setTagId, cardId, setCardId, notes, setNotes, makeRecurring, setMakeRecurring,
    recurringEditScope, setRecurringEditScope, recurringBillingType, setRecurringBillingType,
    recurringBillingDay, setRecurringBillingDay, tags, setTags, quickPickTags, setQuickPickTags,
    cards, setCards, contexts, setContexts, showNewTag, setShowNewTag, newTagName, setNewTagName,
    newTagIconKey, setNewTagIconKey, showNewCard, setShowNewCard, newCardName, setNewCardName,
    contextId, setContextId, contextPickerOpen, setContextPickerOpen, showMoreDetails, setShowMoreDetails,
    isLoadingTaxonomy, setIsLoadingTaxonomy, isLoadingContexts, setIsLoadingContexts,
    contextLoadError, setContextLoadError, isSubmitting, setIsSubmitting, suggestions, setSuggestions,
    isCreatingTag, setIsCreatingTag, isCreatingCard, setIsCreatingCard, isCreatingContext, setIsCreatingContext,
    error, setError, notesError, setNotesError, amountInputRef, expenseInputRef, scrollContainerRef,
    suggestionRequestRef, appliedSuggestionExpenseRef, didAutoFocusOnOpenRef, recurringScheduleTouchedRef,
    canCreateRecurringRule,
  } = editor
  const [captureMode, setCaptureMode] = useState(initialCapture)
  const fundChoice = useTransactionFund({ open, transactionId: isEditMode && transaction ? transaction.id : null })
  // Spending paid from a fund keeps its fund; a recurring "future" edit doesn't move money between funds.
  const fundEditable = !fundChoice.paidFrom
  const [captureError, setCaptureError] = useState("")
  const [captureNotice, setCaptureNotice] = useState("")
  const [wasOpen, setWasOpen] = useState(open)
  const chooseCaptureMode = (quick: boolean) => {
    setCaptureMode(quick)
    rememberAddSheetMode(quick ? "quick" : "full")
  }
  const [datePickerOpen, setDatePickerOpen] = useState(false)
  const [captureBusy, setCaptureBusy] = useState(false)
  const [visibleViewport, setVisibleViewport] = useState<{ height: number; bottomInset: number; mobile: boolean } | null>(null)
  const captureDescriptionRef = useRef<HTMLInputElement>(null)
  const tagSectionRef = useRef<HTMLDivElement>(null)
  const [focusedField, setFocusedField] = useState<"amount" | "description" | null>(null)
  const [highlightTag, setHighlightTag] = useState(false)
  const initializedEditorKey = useRef<string | null>(null)
  const getTransactionReferences = financialAuthority.getTransactionReferences
  const quick = useQuickCapture({
    authority: classicQuickAdd ? financialAuthority.authority : null,
    busy: captureBusy,
    setBusy: setCaptureBusy,
    onError: setCaptureError,
    onNotice: setCaptureNotice,
    draft: classicQuickAdd ? { amount, setAmount, description: expense, setDescription: setExpense, date: format(date, "yyyy-MM-dd"), setDate: (value) => { const next = parseDateValue(value); if (next) setDate(next) } } : undefined,
    onSaved: () => { resetForm(); onTransactionCreated?.(); onOpenChange(false) },
    accountId: classicQuickAdd ? profile?.id : undefined,
  })
  // Each open starts on the mode the person last picked (Quick Add only while capturing is on).
  // The mode is set while rendering the opening frame, so the sheet never shows the other form
  // while it slides in or out.
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open && classicQuickAdd) setCaptureMode(initialCapture || (financialAuthority.pendingCaptureEnabled && readAddSheetMode() === "quick"))
    // Messages belong to the last visit: a fresh open never shows an old "Saved to Review." or error.
    // An uncertain save keeps its message, since it must be retried or synced first.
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
    window.requestAnimationFrame(() => {
      if (classicQuickAdd && captureMode) quick.amountRef.current?.focus()
      else amountInputRef.current?.focus()
    })
  }

  const focusExpenseInput = () => {
    window.requestAnimationFrame(() => {
      if (classicQuickAdd && captureMode) captureDescriptionRef.current?.focus()
      else expenseInputRef.current?.focus()
    })
  }

  useEffect(() => {
    if (!open || !classicQuickAdd || !captureMode) return
    const frame = window.requestAnimationFrame(() => quick.amountRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [open, classicQuickAdd, captureMode])

  const loadTaxonomy = useCallback(async () => {
    setIsLoadingTaxonomy(true)
    setError(null)

    try {
      const references = await getTransactionReferences()
      setTags(references.tags)
      setQuickPickTags(references.quickPickTags)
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
      setDatePickerOpen(false)
    }
  }, [open, classicQuickAdd])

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
      setShowMoreDetails(Boolean(transaction.card || transaction.context || transaction.is_split || transaction.recurring_expense_id != null))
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
    setShowMoreDetails(false)
    setMakeRecurring(false)
    setRecurringEditScope("transaction")
    setSuggestions([])
    appliedSuggestionExpenseRef.current = null
    recurringScheduleTouchedRef.current = false
    applyRecurringDefaultsFromDate(now)
    setError(null)
    setNotesError(null)
  }

  const updateTransactionDate = (nextDate: Date) => {
    setDate(nextDate)
  }

  const applySuggestion = (suggestion: TransactionSuggestion) => {
    const shouldFocusAmount = amount.trim().length === 0
    appliedSuggestionExpenseRef.current = suggestion.expense.trim().toLocaleLowerCase()
    setExpense(suggestion.expense)
    setTagId(suggestion.tag.id)
    setCategory(suggestion.category)
    setCardId(suggestion.card?.id ?? "")
    setIsSplit(suggestion.is_split)
    setSplitShareMode("half")
    setSplitSettle("owed")
    setShowMoreDetails(false)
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
      setQuickPickTags((prev) => [created, ...prev.filter((tag) => tag.id !== created.id)].slice(0, 5))
      setTagId(created.id)
      setNewTagName("")
      setNewTagIconKey("")
      setShowNewTag(false)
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

        onTransactionCreated?.()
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
  const primarySuggestionParts = primarySuggestion
    ? [
      primarySuggestion.tag.name,
      categoryConfig[primarySuggestion.category].label,
      primarySuggestion.card?.name,
      primarySuggestion.is_split ? "Split" : null,
    ].filter(Boolean)
    : []
  const primarySuggestionSetup = primarySuggestionParts.join(" · ")
  const primarySuggestionIsPrefixMatch =
    primarySuggestion &&
    expense.length > 0 &&
    primarySuggestion.expense.toLocaleLowerCase().startsWith(expense.toLocaleLowerCase())
  const primarySuggestionCompletesDescription =
    primarySuggestion &&
    expense.trim().length > 0 &&
    primarySuggestion.expense.trim().toLocaleLowerCase() !== expense.trim().toLocaleLowerCase()
  const primarySuggestionShowsCompletion =
    primarySuggestionCompletesDescription && !primarySuggestionIsPrefixMatch
  const primarySuggestionLabel = primarySuggestionShowsCompletion ? "Suggested match" : "Use previous setup"
  const primarySuggestionTitle = primarySuggestionShowsCompletion
    ? primarySuggestion?.expense
    : primarySuggestionSetup
  const primarySuggestionDescription = primarySuggestionShowsCompletion
    ? `Will use ${primarySuggestionSetup}`
    : null
  const expenseAutocompleteCompletion =
    primarySuggestionIsPrefixMatch &&
    primarySuggestion.expense.length > expense.length
      ? primarySuggestion.expense.slice(expense.length)
      : ""
  const quickPickTagIds = new Set(quickPickTags.map((tag) => tag.id))
  const displayedQuickPickTags = [
    ...quickPickTags,
    ...tags.filter((tag) => !quickPickTagIds.has(tag.id)),
  ]
  const cardChipLabel = (card: CardType) => (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <span>{card.name.trim().replace(/\s+/g, " ")}</span>
      {card.is_favorite && <Star className="h-3 w-3 fill-amber-400 text-amber-500" />}
    </span>
  )
  const submitButtonLabel = submitLabel({ isEditMode, isSubmitting, recurringEditScope, normalizedAmount, expense, tagId })
  const missing = missingField({ normalizedAmount, expense, tagId })
  // The keyboard is up when the visible viewport is clearly shorter than the window.
  const keyboardOpen = Boolean(visibleViewport?.mobile && typeof window !== "undefined" && window.innerHeight - visibleViewport.height > 120)
  const detailControls = <TransactionDetailsSection
    split={{
      isSplit,
      onSplitChange: (value) => {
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
      onSettleChange: (value) => setSplitSettle(value === "settled" ? "settled" : "owed"),
      shareError,
      monthName: format(date, "MMMM"),
    }}
    notes={notes}
    notesError={notesError}
    onNotesChange={(value) => {
      setNotes(value)
      if (notesError) setNotesError(validateTransactionNotes(value))
    }}
    canCreateRecurringRule={canCreateRecurringRule}
    makeRecurring={makeRecurring}
    onMakeRecurringChange={setMakeRecurring}
    recurringBillingType={recurringBillingType}
    onBillingTypeChange={setRecurringBillingType}
    recurringBillingDay={recurringBillingDay}
    onBillingDayChange={setRecurringBillingDay}
    isEditMode={isEditMode}
    transactionAlreadyRecurring={transactionAlreadyRecurring}
    recurringEditScope={recurringEditScope}
    onEditScopeChange={setRecurringEditScope}
    onScheduleTouched={() => { recurringScheduleTouchedRef.current = true }}
    shouldInitializeSchedule={(nextValue) => shouldInitializeRecurringOnEnable(nextValue, makeRecurring, recurringScheduleTouchedRef.current)}
    onInitializeSchedule={() => applyRecurringDefaultsFromDate(date)}
  />
  return (
    <>
      <ResponsiveDialogFrame
        open={open}
        onOpenChange={requestOpenChange}
        scrollRef={scrollContainerRef}
        style={visibleViewport ? ({
          ...(visibleViewport.mobile ? {
            height: `min(calc(${visibleViewport.height}px - env(safe-area-inset-top) - .75rem),${classicQuickAdd && captureMode ? "30rem" : "44rem"})`,
            bottom: `${visibleViewport.bottomInset}px`,
          } : {}),
        } as CSSProperties) : undefined}
        className={cn(
          "h-[min(calc(100dvh-env(safe-area-inset-top)-0.75rem),44rem)] sm:h-auto sm:max-h-[min(90dvh,44rem)] sm:w-[min(calc(100dvw-2rem),36rem)] sm:max-w-[36rem]",
          classicQuickAdd && captureMode && "h-[min(calc(100dvh-env(safe-area-inset-top)-0.75rem),30rem)] sm:max-w-md"
        )}
      >
        {classicQuickAdd && captureMode && <form onSubmit={quick.capture} className="flex min-h-0 min-w-0 w-full flex-1 flex-col" aria-label="Quick Add">
          <div className="flex shrink-0 items-center justify-between border-b border-border/50 px-4 py-3">
            <DialogTitle className="text-lg font-semibold">Quick Add</DialogTitle>
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" disabled={transitionBlocked} onClick={() => chooseCaptureMode(false)} className="min-h-10 rounded-lg px-2.5 text-xs font-medium text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Full Entry</button>
              <DialogClose aria-label="Close" disabled={transitionBlocked} className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-accent"><X className="size-4" /></DialogClose>
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-5">
            <AmountInput ref={quick.amountRef} id="classic-quick-add-amount" name="capture_amount" value={amount} onValueChange={setAmount} onEnter={focusExpenseInput} maxDigits={8} readOnly={transitionBlocked} />
            <label className="block space-y-2 text-sm font-medium">Description<input ref={captureDescriptionRef} className="flex h-11 w-full rounded-md border border-input bg-transparent px-3 text-base font-normal" value={expense} disabled={transitionBlocked} onChange={(event) => setExpense(event.target.value)} placeholder="Optional" enterKeyHint="done" /></label>
            <label className="block space-y-2 text-sm font-medium">Date<input className="flex h-11 w-full rounded-md border border-input bg-transparent px-3 text-base font-normal" aria-label="Date" type="date" max={getLocalDateKey()} value={format(date, "yyyy-MM-dd")} disabled={transitionBlocked} onChange={(event) => { const next = parseDateValue(event.target.value); if (next) setDate(next) }} /></label>
            {quick.captureBatch && <p className="text-sm text-muted-foreground">The save outcome is uncertain. Retry the same save before leaving.</p>}
            {captureError && <p role="alert" className="text-sm text-destructive">{captureError}</p>}
            {captureNotice && <p role="status" className="text-sm text-foreground">{captureNotice}</p>}
            {quick.captureBatch && <Button type="button" variant="outline" disabled={captureBusy || !financialAuthority.authority} onClick={() => void synchronizeCapture()}>Sync Review</Button>}
          </div>
          <div className="shrink-0 border-t border-border/50 bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"><Button type="submit" className="h-11 w-full" disabled={captureBusy || !financialAuthority.pendingCaptureEnabled || !financialAuthority.authority}>Save to Review</Button></div>
        </form>}
        <form ref={formRef} onSubmit={handleSubmit} className={cn("flex min-h-0 min-w-0 w-full flex-1 flex-col", classicQuickAdd && captureMode && "hidden")} autoComplete="off" data-form-type="other">
          <div className="shrink-0 border-b border-border/50 bg-background/95 px-4 pb-3 pt-2 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-6 sm:py-4">
            <ResponsiveDialogHandle className="mb-3" />
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <DialogTitle className="truncate text-lg font-semibold sm:text-xl">
                  {isEditMode ? "Edit Transaction" : "New Transaction"}
                </DialogTitle>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {classicQuickAdd && financialAuthority.pendingCaptureEnabled && <button type="button" disabled={transitionBlocked} onClick={() => chooseCaptureMode(true)} className="min-h-10 rounded-lg px-2.5 text-xs font-medium text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Quick Add</button>}
                <DialogClose className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
                  <X className="h-4 w-4" />
                  <span className="sr-only">Close</span>
                </DialogClose>
              </div>
            </div>
          </div>

          <div ref={scrollContainerRef} className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
            <div className="grid min-w-0 max-w-full gap-4 overflow-x-hidden">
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
                compact={keyboardOpen && focusedField !== "amount"}
                required
              />

              <div className="min-w-0 max-w-full space-y-4 overflow-x-hidden">
                <div className="grid min-w-0 max-w-full gap-4 overflow-x-hidden sm:grid-cols-2">
                  <div className="min-w-0 space-y-2 sm:col-span-2">
                    <Label htmlFor="expense" className="text-sm font-medium">
                      Description
                    </Label>
                    <div className="relative">
                      <Input
                        ref={expenseInputRef}
                        id="expense"
                        placeholder="What did you spend on?"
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
                          // Next: accept the grey completion with its previous setup, then go on.
                          const suggestion = expenseAutocompleteCompletion || (primarySuggestion && primarySuggestion.expense.trim().toLocaleLowerCase() === expense.trim().toLocaleLowerCase()) ? primarySuggestion : undefined
                          if (suggestion) applySuggestion(suggestion)
                          const missing = missingField({ normalizedAmount, expense: suggestion ? suggestion.expense : expense, tagId: suggestion ? suggestion.tag.id : tagId })
                          if (missing === "amount") return
                          if (missing === "description") return
                          if (missing === "tag") showTagSection()
                          else event.currentTarget.blur()
                        }}
                        enterKeyHint={normalizedAmount && expense.trim() && tagId ? "done" : "next"}
                        className="relative z-10 h-12 rounded-xl border-border/60 bg-transparent focus-visible:border-ring focus-visible:ring-0 dark:bg-transparent"
                        required
                      />
                      {expenseAutocompleteCompletion && (
                        <div
                          className="pointer-events-none absolute inset-0 z-20 flex h-12 items-center overflow-hidden rounded-xl px-3 text-base md:text-sm"
                          aria-hidden="true"
                        >
                          <span className="invisible whitespace-pre">{expense}</span>
                          <span className="whitespace-pre text-muted-foreground/55">{expenseAutocompleteCompletion}</span>
                        </div>
                      )}
                    </div>
                    {/* A fixed slot while there is a description (or it has focus), so the form doesn't jump
                        when a suggestion appears or goes, or when Description loses focus mid-tap. */}
                    {(primarySuggestion || focusedField === "description" || expense.trim() !== "") && (
                    <div className="h-[4.5rem]" data-testid="suggestion-slot">
                    {primarySuggestion && (
                      <button
                        type="button"
                        onClick={() => applySuggestion(primarySuggestion)}
                        aria-label={primarySuggestionShowsCompletion ? `Use ${primarySuggestion.expense}` : "Use previous transaction setup"}
                        onPointerDown={(event) => event.preventDefault()}
                        className="flex h-full w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/30 px-3 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {primarySuggestionLabel}
                          </p>
                          <p className="truncate text-sm font-semibold leading-5">
                            {primarySuggestionTitle}
                          </p>
                          {primarySuggestionDescription && (
                            <p className="mt-0.5 truncate text-xs text-muted-foreground">{primarySuggestionDescription}</p>
                          )}
                        </div>
                        <span className="inline-flex h-9 shrink-0 items-center rounded-lg bg-secondary px-3 text-sm font-medium text-secondary-foreground">
                          Apply
                        </span>
                      </button>
                    )}
                    </div>
                    )}
                  </div>

                  <div className="min-w-0 space-y-2 sm:col-span-2">
                    <div className="min-w-0 max-w-full space-y-2 sm:col-span-2">
                    <Label className="text-sm font-medium">Category</Label>
                    <TransactionCategoryPicker value={category} onChange={setCategory} />
                  </div>

                  {category === "savings" && fundEditable && (
                    <TransactionFundField funds={fundChoice.funds} fundId={fundChoice.fundId} onChange={fundChoice.setFundId} amount={normalizedAmount ?? ""} showEffect={!isEditMode || fundChoice.changed} />
                  )}
                  {fundChoice.paidFrom && <p className="text-xs text-muted-foreground sm:col-span-2">Paid from {fundChoice.paidFrom}. The fund changes with this transaction.</p>}

                  <div
                    ref={tagSectionRef}
                    data-highlight={highlightTag || undefined}
                    className="-mx-2 scroll-mt-4 space-y-2 rounded-xl px-2 py-1 transition-colors duration-500 data-[highlight]:bg-primary/10 data-[highlight]:ring-1 data-[highlight]:ring-primary/40"
                  >
                  <div className="flex items-center justify-between">
                      <Label className="text-sm font-medium">Tag</Label>
                      {!showNewTag && (
                        <button
                          type="button"
                          onClick={() => {
                            setNewTagIconKey("")
                            setShowNewTag(true)
                          }}
                          className="flex cursor-pointer items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          New tag
                        </button>
                      )}
                    </div>

                    {showNewTag ? (
                      <InlineCreateTagControl
                        name={newTagName}
                        iconKey={newTagIconKey}
                        onNameChange={setNewTagName}
                        onIconKeyChange={setNewTagIconKey}
                        onCancel={() => {
                          setShowNewTag(false)
                          setNewTagName("")
                          setNewTagIconKey("")
                        }}
                        onSubmit={() => void handleCreateTag()}
                        isSubmitting={isCreatingTag}
                        subtitle="It will be selected for this transaction."
                      />
                    ) : (
                      <div className="min-w-0 max-w-full overflow-hidden">
                        {displayedQuickPickTags.length > 0 ? (
                          <FormChipRail
                            items={displayedQuickPickTags.map((tag) => {
                              const QuickPickIcon = getTagIcon(tag.name, tag.icon_key)
                              return {
                                value: tag.id,
                                label: tag.name.trim().replace(/\s+/g, " "),
                                icon: <QuickPickIcon className="h-4 w-4 shrink-0" />,
                                ariaLabel: tag.name,
                                title: tag.name,
                              } satisfies FormChipRailItem
                            })}
                            value={tagId}
                            onValueChange={setTagId}
                            ariaLabel="Choose a tag"
                          />
                        ) : (
                          <div className="rounded-xl border border-dashed border-border/60 px-3 py-2 text-sm text-muted-foreground">Create a tag to use it for this transaction.</div>
                        )}
                      </div>
                    )}
                  </div>
                  </div>

                  <div className="min-w-0 max-w-full space-y-2 sm:col-span-2">
                    <Label className="text-sm font-medium">Date</Label>
                    <div className="grid min-w-0 max-w-full grid-cols-[auto_auto_minmax(0,1fr)] gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        className="h-11 rounded-xl px-3 text-sm"
                        onClick={() => updateTransactionDate(new Date())}
                      >
                        Today
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="h-11 rounded-xl px-3 text-sm"
                        onClick={() => {
                          const yesterday = new Date()
                          yesterday.setDate(yesterday.getDate() - 1)
                          updateTransactionDate(yesterday)
                        }}
                      >
                        Yesterday
                      </Button>
                      <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            className={cn(
                              "h-11 min-w-0 rounded-xl border-border/60 px-3 font-normal hover:border-foreground/20",
                              !date && "text-muted-foreground"
                            )}
                          >
                            <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                            <span className="truncate">
                              {date ? format(date, "MMM d, yyyy") : "Pick date"}
                            </span>
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="end">
                          <Calendar
                            mode="single"
                            selected={date}
                            onSelect={(d) => {
                              if (d) updateTransactionDate(d)
                              setDatePickerOpen(false)
                            }}
                            initialFocus
                          />
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>
                </div>

                <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-border/60 bg-card">
                  <button
                    type="button"
                    onClick={() => setShowMoreDetails((current) => !current)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left"
                    aria-expanded={showMoreDetails}
                  >
                    <span className="text-sm font-medium">More details</span>
                    <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", showMoreDetails && "rotate-180")} />
                  </button>

                  {showMoreDetails && (
                    <div className="min-w-0 max-w-full space-y-4 overflow-x-hidden border-t border-border/50 p-4">
                      <div className="min-w-0 max-w-full space-y-2">
                        <div className="flex items-center justify-between">
                          <Label className="text-sm font-medium">Context</Label>
                        </div>
                        {contextId ? (() => {
                          const selectedContext = contexts.find((context) => context.id === contextId) ?? transaction?.context
                          const SelectedContextIcon = selectedContext ? getContextIcon(selectedContext.name, selectedContext.icon_key) : null
                          return selectedContext ? (
                            <div className="flex min-w-0 items-center gap-2">
                              <button type="button" onClick={() => setContextPickerOpen(true)} className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-border/60 bg-background px-3 py-2.5 text-left hover:border-foreground/20">
                                {SelectedContextIcon && <SelectedContextIcon className="h-4 w-4 shrink-0 text-muted-foreground" />}
                                <span className="min-w-0 flex-1 truncate text-sm font-medium">{selectedContext.name}</span>
                              </button>
                              <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-full" aria-label="Remove context" onClick={() => setContextId("")}>
                                <X className="h-4 w-4" />
                              </Button>
                            </div>
                          ) : null
                        })() : (
                          <button
                            type="button"
                            onClick={() => setContextPickerOpen(true)}
                            className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-dashed border-border/60 px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                            aria-label="Choose a context for this transaction"
                          >
                            <span>Choose a context for this transaction</span>
                            <Plus className="h-4 w-4 shrink-0" />
                          </button>
                        )}
                      </div>

                      <div className="min-w-0 max-w-full space-y-2">
                        <div className="flex items-center justify-between">
                            <Label className="text-sm font-medium">Card</Label>
                          {!showNewCard && (
                            <button
                              type="button"
                              onClick={() => setShowNewCard(true)}
                              className="flex cursor-pointer items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              New card
                            </button>
                          )}
                        </div>

                        {showNewCard ? (
                          <InlineCreateCardControl
                            name={newCardName}
                            onNameChange={setNewCardName}
                            onCancel={() => {
                              setShowNewCard(false)
                              setNewCardName("")
                            }}
                            onSubmit={() => void handleCreateCard()}
                            isSubmitting={isCreatingCard}
                            subtitle="It will be selected for this transaction."
                            surfaceClassName="bg-background"
                          />
                        ) : <FormChipRail
                            items={[
                              {
                                value: "",
                                label: "No card",
                                icon: <CreditCard className="h-4 w-4 shrink-0" />,
                                selectedTone: "neutral",
                              },
                              ...cards.map((card) => ({
                                value: card.id,
                                label: cardChipLabel(card),
                                icon: <CreditCard className="h-4 w-4 shrink-0" />,
                                ariaLabel: card.name,
                                title: card.name,
                              })),
                              ...(isLoadingTaxonomy && cards.length === 0
                                ? [{
                                  value: "__loading",
                                  label: "Loading cards...",
                                  selectedTone: "neutral" as const,
                                  disabled: true,
                                }]
                                : []),
                            ]}
                            value={cardId}
                            onValueChange={(value) => {
                              if (value !== "__loading") {
                                setCardId(value)
                              }
                            }}
                            ariaLabel="Choose a card"
                            fadeClassName="from-card via-card/80 to-transparent"
                          />}
                      </div>

                      {detailControls}
                    </div>
                  )}
                </div>

                {error && (
                  <p className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{error}</p>
                )}
              </div>
            </div>
          </div>

          <div className="shrink-0 border-t border-border/50 bg-background/95 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:p-6 sm:pt-4">
            <Button
              type={missing ? "button" : "submit"}
              className={cn("w-full h-12 rounded-xl text-base font-semibold", missing && "bg-primary/45 hover:bg-primary/55")}
              // With a required field empty, the button takes you there instead of doing nothing.
              onClick={missing ? () => goToMissingField(missing) : undefined}
              disabled={missing ? isSubmitting || isLoadingTaxonomy || !hasValidRecurringConfig : !canSave}
            >
              {submitButtonLabel}
            </Button>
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
