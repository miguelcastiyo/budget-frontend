import type { ReplaceSavingsPlanRequest } from "@/lib/domain/financial/app-types"
import { createEncryptedRecordId } from "../encrypted-records/crypto"
import { parseMoneyCents } from "@/lib/domain/financial/money"
import { FinancialDomainError } from "@/lib/domain/financial/errors"
import { encryptedSavingsPlan, monthBudgetCents } from "./derived"
import { requireEncryptedAuthority, type EncryptedOperationDependencies } from "./authority-adapters"

export function getEncryptedSavingsPlan(deps: EncryptedOperationDependencies, month: string) {
  const authority = requireEncryptedAuthority(deps)
  return encryptedSavingsPlan(authority.getState(), month)
}

export async function replaceEncryptedSavingsPlan(deps: EncryptedOperationDependencies, month: string, request: ReplaceSavingsPlanRequest) {
  const authority = requireEncryptedAuthority(deps)
  const monthBudget = monthBudgetCents(authority.getState(), month)
  if (!monthBudget) throw new FinancialDomainError("REFERENCE_NOT_FOUND")
  const savingsBudgetCents = monthBudget.planned.savings
  const prior = authority.store.values().filter((record) => (record.family === "savings_plan" || record.family === "savings_plan_allocation") && String(record.data.month ?? "").slice(0, 7) === month)
  const planId = createEncryptedRecordId()
  const creates = [
    { id: planId, family: "savings_plan", data: { id: planId, month, status: "active", savings_budget_cents: savingsBudgetCents } },
    ...request.allocations.map((allocation) => {
      const id = createEncryptedRecordId()
      return { id, family: "savings_plan_allocation", data: { id, plan_id: planId, month, fund_id: allocation.fund_id, planned_amount_cents: parseMoneyCents(allocation.amount) } }
    }),
  ]
  await authority.commitSourceDiff({ creates, updates: [], tombstones: prior.map((record) => ({ id: record.envelope.record_id, family: record.family, data: record.data })) })
  return encryptedSavingsPlan(authority.getState(), month)
}
