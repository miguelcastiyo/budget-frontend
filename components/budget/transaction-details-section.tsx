import { SplitField } from "@/components/budget/split-field"
import { TransactionNotesField } from "@/components/budget/transaction-notes-field"
import type { RecurringBillingType } from "@/lib/domain/financial/app-types"
import type { RecurringEditScope } from "./transaction-editor-types"
import { TransactionRecurringControls } from "./transaction-recurring-controls"

interface TransactionDetailsSectionProps {
  split: React.ComponentProps<typeof SplitField>
  notes: string
  notesError: string | null
  onNotesChange: (value: string) => void
  canCreateRecurringRule: boolean
  makeRecurring: boolean
  onMakeRecurringChange: (value: boolean) => void
  recurringBillingType: RecurringBillingType
  onBillingTypeChange: (value: RecurringBillingType) => void
  recurringBillingDay: string
  onBillingDayChange: (value: string) => void
  isEditMode: boolean
  transactionAlreadyRecurring: boolean
  recurringEditScope: RecurringEditScope
  onEditScopeChange: (value: RecurringEditScope) => void
  onScheduleTouched: () => void
  shouldInitializeSchedule: (nextValue: boolean) => boolean
  onInitializeSchedule: () => void
}

export function TransactionDetailsSection({
  split, notes, notesError, onNotesChange,
  ...recurringProps
}: TransactionDetailsSectionProps) {
  return (
    <>
      <SplitField {...split} />
      <TransactionRecurringControls {...recurringProps} />
      <div className="space-y-2">
        <TransactionNotesField value={notes} onChange={onNotesChange} error={notesError} />
      </div>
    </>
  )
}
