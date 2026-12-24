"use client"

import { FormEvent, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { LockKeyhole } from "lucide-react"
import { ApiError, apiClient } from "@/lib/api/client"
import { Button } from "@/components/ui/button"
import { PasswordResetField, PasswordResetShell } from "../_components/password-reset-shell"

export default function PasswordResetConfirmPage() {
  const router = useRouter()
  const params = useParams<{ token: string }>()
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setMessage(null)
    setError(null)

    if (password !== confirmPassword) {
      setError("Passwords do not match")
      return
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters")
      return
    }

    setIsSubmitting(true)
    try {
      const response = await apiClient.confirmPasswordReset({
        reset_token: params.token,
        password,
      })
      setMessage(response.message)
      setTimeout(() => router.push("/sign-in"), 1200)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.error.message)
      } else {
        setError("Unable to reset password")
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <PasswordResetShell icon={LockKeyhole} heading="Choose New Password" onSubmit={(event) => void handleSubmit(event)} message={message} error={error}>
      <PasswordResetField id="password" label="New password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required />
      <PasswordResetField id="confirmPassword" label="Confirm password" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={8} required />
      <Button type="submit" className="h-11 w-full rounded-xl" disabled={isSubmitting || !password || !confirmPassword}>
        {isSubmitting ? "Resetting..." : "Reset Password"}
      </Button>
    </PasswordResetShell>
  )
}
