"use client"

import { useEffect, useState } from "react"
import { ApiError, apiClient } from "@/lib/api/client"
import type { GoogleSessionChallenge } from "@/lib/api/types"

export function useGoogleSessionChallenge(enabled: boolean, reauthenticate = false) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{
    attempt: number
    challenge?: GoogleSessionChallenge
    error?: string
  } | null>(null)

  useEffect(() => {
    if (!enabled) return
    let active = true
    void apiClient.googleSessionOptions(reauthenticate).then(
      (challenge) => {
        if (active) setResult({ attempt, challenge })
      },
      (error: unknown) => {
        if (!active) return
        // The frontend can be deployed before the new backend routes.
        setResult({ attempt, error: error instanceof ApiError && error.status === 404
          ? undefined : "Couldn't prepare Google confirmation. Try again." })
      },
    )
    return () => { active = false }
  }, [enabled, reauthenticate, attempt])

  return {
    challenge: enabled && result?.attempt === attempt ? result.challenge : undefined,
    error: enabled && result?.attempt === attempt ? result.error : undefined,
    loading: enabled && result?.attempt !== attempt,
    refresh: () => setAttempt((value) => value + 1),
  }
}
