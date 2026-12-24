"use client"

import type { ComponentProps, FormEvent, ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft, type LucideIcon } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

/**
 * The frame both password-reset screens share: the card with the way back to sign in, an icon and a heading
 * over the form, and what happened under it. The screen supplies its fields and its button.
 */
export function PasswordResetShell({ icon: Icon, heading, description, onSubmit, message, error, children }: {
  icon: LucideIcon
  heading: string
  description?: string
  onSubmit: (event: FormEvent) => void
  message: string | null
  error: string | null
  children: ReactNode
}) {
  return (
    <div className="auth-light min-h-[100svh] bg-background text-foreground">
      <main className="mx-auto flex min-h-[100svh] max-w-6xl flex-col items-center justify-start px-4 pt-auth-safe-top pb-6 sm:px-5 sm:pb-10 lg:px-8 lg:pb-16">
        <div className="w-full max-w-md">
          <Card className="gap-0 rounded-[1.5rem] border-border/70 bg-card/95 py-0 shadow-lg sm:rounded-[1.75rem]">
            <form onSubmit={onSubmit} className="space-y-5 px-4 py-5 sm:px-6 sm:py-6">
              <Link href="/sign-in" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
                <ArrowLeft className="size-4" />
                Sign in
              </Link>

              <div className="flex justify-center py-2">
                <div className="flex size-16 items-center justify-center rounded-3xl bg-secondary">
                  <Icon className="size-7 text-muted-foreground" />
                </div>
              </div>

              <div className="space-y-2 text-center">
                <h1 className="text-2xl font-bold">{heading}</h1>
                {description && <p className="text-sm leading-6 text-muted-foreground">{description}</p>}
              </div>

              {children}

              {message && (
                <p role="status" className="rounded-2xl border border-success/25 bg-success/10 px-4 py-3 text-sm text-success">
                  {message}
                </p>
              )}

              {error && (
                <p role="alert" className="rounded-2xl border border-destructive/20 bg-destructive/8 px-4 py-3 text-sm text-destructive">
                  {error}
                </p>
              )}
            </form>
          </Card>
        </div>
      </main>
    </div>
  )
}

/** A labelled field in the password-reset card. */
export function PasswordResetField({ id, label, ...input }: { id: string; label: string } & Omit<ComponentProps<typeof Input>, "id" | "className">) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} className="h-11 rounded-xl border-border/70 bg-background" {...input} />
    </div>
  )
}
