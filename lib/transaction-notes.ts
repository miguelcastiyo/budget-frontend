"use client"

export const TRANSACTION_NOTES_MAX_LENGTH = 255
export const TRANSACTION_NOTES_COUNTER_THRESHOLD = 200

export function normalizeTransactionNotesForSubmit(value: string): string | null {
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function validateTransactionNotes(value: string): string | null {
  if (value.length > TRANSACTION_NOTES_MAX_LENGTH) {
    return "Note must be 255 characters or fewer."
  }

  return null
}
