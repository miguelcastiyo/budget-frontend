"use client"

import { FormEvent, useState } from "react"
import { Mail } from "lucide-react"
import { ApiError, apiClient } from "@/lib/api/client"
import { Button } from "@/components/ui/button"
import { PasswordResetField, PasswordResetShell } from "./_components/password-reset-shell"

export default function PasswordResetRequestPage() {
  const [email, setEmail] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setIsSubmitting(true)
    setMessage(null)
    setError(null)

    try {
      const response = await apiClient.requestPasswordReset({ email })
      setMessage(response.message)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.error.message)
      } else {
        setError("Unable to request a password reset")
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <PasswordResetShell
      icon={Mail}
      heading="Reset Password"
      description="Enter your account email and we will send a reset link if password sign-in is enabled for it."
      onSubmit={(event) => void handleSubmit(event)}
      message={message}
      error={error}
    >
      <PasswordResetField id="email" label="Email" type="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required />
      <Button type="submit" className="h-11 w-full rounded-xl" disabled={isSubmitting || !email.trim()}>
        {isSubmitting ? "Sending..." : "Send Reset Link"}
      </Button>
    </PasswordResetShell>
  )
}
