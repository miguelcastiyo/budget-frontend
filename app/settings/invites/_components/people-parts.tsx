"use client"

import { useState } from "react"
import { ChevronDown, ChevronRight, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { Textarea } from "@/components/ui/textarea"
import type { InviteResponse } from "@/lib/api/types"
import { cn } from "@/lib/utils"
import {
  LINK_PRESETS,
  ROLE_OPTIONS,
  draftProblem,
  effectiveStatus,
  expiryLine,
  firstName,
  initials,
  joinedLine,
  lowerFirst,
  roleLabel,
  shortDate,
  type InviteDraft,
} from "../_lib/people"

const rowClass = "flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left"
const pressableClass = "transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"

export function Avatar({ name, size = "sm" }: { name: string; size?: "sm" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-secondary font-semibold text-muted-foreground",
        size === "lg" ? "size-16 text-xl" : "size-9 text-[13px]",
      )}
    >
      {initials(name)}
    </span>
  )
}

function RowText({ title, line }: { title: string; line: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[15px] font-medium leading-tight">{title}</span>
      <span className="mt-0.5 block truncate text-xs text-muted-foreground">{line}</span>
    </span>
  )
}

export function SelfRow({ name }: { name: string }) {
  return (
    <div className={rowClass} data-testid="people-row">
      <Avatar name={name} />
      <RowText title={`${name} (you)`} line="Owner" />
    </div>
  )
}

export function PersonRow({ invite, now, onOpen }: { invite: InviteResponse; now: Date; onOpen: () => void }) {
  const name = invite.accepted_user_name || invite.invitee_name
  return (
    <button type="button" className={cn(rowClass, pressableClass)} onClick={onOpen} data-testid="people-row">
      <Avatar name={name} />
      <RowText title={name} line={`${roleLabel(invite.accepted_user_role ?? invite.role)} · ${lowerFirst(joinedLine(invite, now))}`} />
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  )
}

export function InvitedRow({ invite, now, onOpen, onInviteAgain }: { invite: InviteResponse; now: Date; onOpen: () => void; onInviteAgain: () => void }) {
  const expired = effectiveStatus(invite, now) === "expired"
  const line = `${expiryLine(invite, now)} · ${invite.email}`
  if (expired) {
    return (
      <div className={rowClass} data-testid="invited-row">
        <Avatar name={invite.invitee_name} />
        <RowText title={invite.invitee_name} line={line} />
        <Button type="button" variant="outline" size="sm" className="h-8 shrink-0 rounded-full px-3 text-[13px]" onClick={onInviteAgain} aria-label={`Invite ${invite.invitee_name} again`}>
          Invite again
        </Button>
      </div>
    )
  }
  return (
    <button type="button" className={cn(rowClass, pressableClass)} onClick={onOpen} data-testid="invited-row">
      <Avatar name={invite.invitee_name} />
      <RowText title={invite.invitee_name} line={line} />
      <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-warning/20 px-2.5 text-xs font-semibold">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-warning" />Waiting
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  )
}

function Pills<T extends string | number>({ options, value, onChange, label }: { options: ReadonlyArray<{ value: T; label: string }>; value: T; onChange: (value: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button key={String(option.value)} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)} className={cn("h-9 rounded-full border px-3.5 text-[13px] font-semibold transition-colors", value === option.value ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:bg-accent/50")}>
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function InviteSheet({ open, onOpenChange, draft, onDraft, onSend, sending, error }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  draft: InviteDraft
  onDraft: (draft: InviteDraft) => void
  onSend: () => void
  sending: boolean
  error: string | null
}) {
  const problem = draftProblem(draft)
  const set = (patch: Partial<InviteDraft>) => onDraft({ ...draft, ...patch })
  const [messageOpen, setMessageOpen] = useState(false)
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Invite someone"
      closeDisabled={sending}
      footer={
        <Button type="button" className="h-12 w-full rounded-xl text-base font-semibold" disabled={problem !== null || sending} onClick={onSend}>
          {sending ? "Sending…" : "Send invite"}
        </Button>
      }
    >
      <div className="space-y-5">
        <p className="text-sm text-muted-foreground">They get an email with a link to make their own account. Their budget is theirs alone.</p>
        <div className="space-y-2">
          <Label htmlFor="invite-name">Name</Label>
          <Input id="invite-name" value={draft.name} maxLength={120} onChange={(event) => set({ name: event.target.value })} placeholder="Alex Morgan" className="h-12 rounded-xl" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="invite-email">Email</Label>
          <Input id="invite-email" type="email" value={draft.email} onChange={(event) => set({ email: event.target.value })} placeholder="alex@example.com" className="h-12 rounded-xl" />
        </div>
        <div className="space-y-2">
          <p id="invite-role" className="text-sm font-medium">Role</p>
          <div role="radiogroup" aria-labelledby="invite-role" className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/70">
            {ROLE_OPTIONS.map((option) => {
              const checked = draft.role === option.value
              return (
                <button key={option.value} type="button" role="radio" aria-checked={checked} onClick={() => set({ role: option.value })} className={cn("flex w-full items-start gap-3 px-4 py-3 text-left", pressableClass)}>
                  <span aria-hidden="true" className={cn("mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full border-2", checked ? "border-foreground" : "border-muted-foreground/50")}>
                    {checked && <span className="size-2 rounded-full bg-foreground" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-medium leading-tight">{option.label}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{option.meaning}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">Link works for</p>
          <Pills label="Link works for" options={LINK_PRESETS.map((preset) => ({ value: preset.days, label: preset.label }))} value={draft.days} onChange={(days) => set({ days })} />
        </div>
        <div className="overflow-hidden rounded-xl border border-border/70">
          <button type="button" aria-expanded={messageOpen} onClick={() => setMessageOpen(!messageOpen)} className={cn("flex w-full items-center gap-3 px-4 py-3 text-left", pressableClass)}>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium leading-tight">Email message</span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">{draft.subject || "No subject"}</span>
            </span>
            <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", messageOpen && "rotate-180")} aria-hidden="true" />
          </button>
          {messageOpen && (
            <div className="space-y-3 border-t border-border/70 px-4 py-3">
              <div className="space-y-2">
                <Label htmlFor="invite-subject">Subject</Label>
                <Input id="invite-subject" value={draft.subject} maxLength={160} onChange={(event) => set({ subject: event.target.value })} className="h-11 rounded-xl" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="invite-body">Message</Label>
                <Textarea id="invite-body" value={draft.body} maxLength={5000} onChange={(event) => set({ body: event.target.value })} className="min-h-32 rounded-xl" />
              </div>
              <p className="text-xs text-muted-foreground">The link to accept goes under your message.</p>
            </div>
          )}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    </ResponsiveDialog>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 text-[15px]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  )
}

export function PersonSheet({ invite, now, onOpenChange, onRemove, onCancelInvite, busy, error }: {
  invite: InviteResponse | null
  now: Date
  onOpenChange: (open: boolean) => void
  onRemove: () => void
  onCancelInvite: () => void
  busy: boolean
  error: string | null
}) {
  const accepted = invite?.status === "accepted"
  const name = invite ? (accepted ? invite.accepted_user_name || invite.invitee_name : invite.invitee_name) : ""
  return (
    <ResponsiveDialog
      open={invite !== null}
      onOpenChange={onOpenChange}
      title={accepted ? name : "Invite"}
      mobileSize="compact"
      closeDisabled={busy}
      footer={invite && (
        <Button type="button" variant="outline" className="h-12 w-full rounded-xl border-destructive/40 text-base font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={busy} onClick={accepted ? onRemove : onCancelInvite}>
          {accepted ? "Remove access" : busy ? "Cancelling…" : "Cancel invite"}
        </Button>
      )}
    >
      {invite && (
        <div className="space-y-4">
          <div className="flex flex-col items-center gap-2 text-center">
            <Avatar name={name} size="lg" />
            <div>
              <p className="text-lg font-semibold">{name}</p>
              <p className="text-sm text-muted-foreground">{invite.email}</p>
            </div>
          </div>
          <dl className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/70">
            <Fact label="Role" value={roleLabel(accepted ? invite.accepted_user_role ?? invite.role : invite.role)} />
            {accepted
              ? <Fact label="Joined" value={invite.accepted_at ? shortDate(invite.accepted_at, now) : "—"} />
              : <>
                  <Fact label="Invited" value={shortDate(invite.created_at, now)} />
                  <Fact label="Link" value={expiryLine(invite, now)} />
                </>}
            <Fact label="Invited by" value="You" />
          </dl>
          <p className="flex gap-2 rounded-xl bg-secondary/60 px-3 py-2.5 text-[13px] text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {accepted
              ? `${firstName(name)}'s budget is encrypted on their own devices. You can't see it, and they can't see yours.`
              : `${firstName(name)} hasn't made an account yet. Cancelling stops the link from working.`}
          </p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
      )}
    </ResponsiveDialog>
  )
}
