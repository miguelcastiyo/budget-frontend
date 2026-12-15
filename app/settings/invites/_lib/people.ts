// The pure rules behind Settings > People: who has access, which invites are still waiting,
// the words each row shows, and how an invite request and its errors are put together.
import type { CreateInviteRequest, InviteResponse } from "@/lib/api/types"

export type InviteRole = CreateInviteRequest["role"]

const DAY_MS = 24 * 60 * 60 * 1000
/** Expired invites stay listed this long, so you can send them again. */
export const EXPIRED_SHOWN_DAYS = 30

export const DEFAULT_SUBJECT = "You're invited to Budget"
export const DEFAULT_BODY = "I'd like you to try Budget. You'll get your own account and your own private budget: I won't see your numbers, and you won't see mine. Use the link below to set it up before it expires."

export const LINK_PRESETS = [
  { days: 1, label: "1 day" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
] as const
export type LinkDays = (typeof LINK_PRESETS)[number]["days"]

export const ROLE_OPTIONS: Array<{ value: InviteRole; label: string; meaning: string }> = [
  { value: "member", label: "Member", meaning: "Uses Budget with their own private budget." },
  { value: "admin", label: "Admin", meaning: "The same, and can also see the account activity log." },
]

export function roleLabel(role: string | null | undefined): string {
  if (role === "owner") return "Owner"
  if (role === "admin") return "Admin"
  return "Member"
}

/** A pending invite whose date has passed is expired, whatever the server last wrote. */
export function effectiveStatus(invite: InviteResponse, now: Date): InviteResponse["status"] {
  if (invite.status === "pending" && Date.parse(invite.expires_at) <= now.getTime()) return "expired"
  return invite.status
}

export interface PeopleGroups {
  /** Accepted invites whose account is still on, oldest first. */
  people: InviteResponse[]
  /** Pending invites (soonest to expire first), then recently expired ones (newest first). */
  invited: InviteResponse[]
}

/**
 * Splits the invite list into the two groups the page shows. Cancelled invites and people whose access was removed
 * are left out. An expired invite is left out too once it is more than 30 days old, or once a later invite to the
 * same email was sent or accepted.
 */
export function groupPeople(invites: InviteResponse[], now: Date): PeopleGroups {
  const seenUsers = new Set<string>()
  const people = invites
    .filter((invite) => invite.status === "accepted" && invite.accepted_user_active !== false && invite.accepted_user_role !== "owner")
    .sort((a, b) => Date.parse(a.accepted_at ?? a.created_at) - Date.parse(b.accepted_at ?? b.created_at))
    .filter((invite) => {
      const key = invite.accepted_user_id ?? invite.invite_id
      if (seenUsers.has(key)) return false
      seenUsers.add(key)
      return true
    })

  const pending = invites
    .filter((invite) => effectiveStatus(invite, now) === "pending")
    .sort((a, b) => Date.parse(a.expires_at) - Date.parse(b.expires_at))

  const supersededBy = (invite: InviteResponse) => invites.some((other) => (
    other.invite_id !== invite.invite_id &&
    other.email.toLowerCase() === invite.email.toLowerCase() &&
    Date.parse(other.created_at) > Date.parse(invite.created_at) &&
    ["pending", "accepted"].includes(effectiveStatus(other, now))
  ))
  const expired = invites
    .filter((invite) => effectiveStatus(invite, now) === "expired")
    .filter((invite) => now.getTime() - Date.parse(invite.expires_at) <= EXPIRED_SHOWN_DAYS * DAY_MS)
    .filter((invite) => !supersededBy(invite))
    .sort((a, b) => Date.parse(b.expires_at) - Date.parse(a.expires_at))

  return { people, invited: [...pending, ...expired] }
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/** "Oct 2", or "Oct 2, 2025" outside this year. */
export function shortDate(iso: string, now: Date): string {
  const date = new Date(iso)
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  })
}

/** "Expires today", "Expires tomorrow", "Expires in 5 days", or "Expired Nov 30". */
export function expiryLine(invite: InviteResponse, now: Date): string {
  if (effectiveStatus(invite, now) === "expired") return `Expired ${shortDate(invite.expires_at, now)}`
  const days = Math.round((startOfDay(new Date(invite.expires_at)) - startOfDay(now)) / DAY_MS)
  if (days <= 0) return "Expires today"
  if (days === 1) return "Expires tomorrow"
  return `Expires in ${days} days`
}

export function joinedLine(invite: InviteResponse, now: Date): string {
  return invite.accepted_at ? `Joined ${shortDate(invite.accepted_at, now)}` : "Joined"
}

/**
 * The expiry to send for a preset. The server takes at most 30 days from its own clock, so the 30-day choice
 * stops ten minutes short to leave room for a clock that runs a little ahead.
 */
export function expiryFromPreset(days: LinkDays, now: Date): string {
  const ms = Math.min(days * DAY_MS, 30 * DAY_MS - 10 * 60 * 1000)
  return new Date(now.getTime() + ms).toISOString()
}

export interface InviteDraft {
  name: string
  email: string
  role: InviteRole
  days: LinkDays
  subject: string
  body: string
}

export function emptyDraft(): InviteDraft {
  return { name: "", email: "", role: "member", days: 7, subject: DEFAULT_SUBJECT, body: DEFAULT_BODY }
}

/** Invite again starts from the expired invite's name, email and role. */
export function draftFromInvite(invite: InviteResponse): InviteDraft {
  return { ...emptyDraft(), name: invite.invitee_name, email: invite.email, role: invite.role }
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function draftProblem(draft: InviteDraft): string | null {
  if (draft.name.trim() === "") return "Add their name."
  if (!EMAIL_PATTERN.test(draft.email.trim())) return "Add an email address that works."
  if (draft.subject.trim() === "" || draft.body.trim() === "") return "The email needs a subject and a message."
  return null
}

export function inviteRequest(draft: InviteDraft, now: Date): CreateInviteRequest {
  return {
    invitee_name: draft.name.trim(),
    email: draft.email.trim(),
    role: draft.role,
    expires_at: expiryFromPreset(draft.days, now),
    email_subject: draft.subject.trim(),
    email_body: draft.body.trim(),
  }
}

const FIELD_LABELS: Record<string, string> = {
  invitee_name: "Name",
  email: "Email",
  role: "Role",
  expires_at: "The link's expiry",
  email_subject: "The subject",
  email_body: "The message",
}

interface ApiErrorLike {
  status: number
  error: { code?: string; message: string; details?: Array<{ field: string; message: string }> }
}

function isApiErrorLike(value: unknown): value is ApiErrorLike {
  return typeof value === "object" && value !== null && "status" in value && "error" in value
}

/** Plain words for a failed request. `fallback` covers errors that carry no message of their own. */
export function peopleErrorMessage(error: unknown, fallback: string): string {
  if (!isApiErrorLike(error)) return fallback
  if (error.status === 429) {
    const message = error.error.message
    return message.startsWith("Too many attempts")
      ? message.replace("Too many attempts.", "Too many invites in a short time.")
      : "Too many invites in a short time. Try again in a few minutes."
  }
  if (error.status === 422 && error.error.details?.length) {
    return error.error.details
      .filter((detail) => detail.field in FIELD_LABELS)
      .map((detail) => `${FIELD_LABELS[detail.field]} ${detail.message}.`)
      .join(" ") || fallback
  }
  if (error.status === 404) return "That invite or account is gone already. The list has been refreshed."
  if (error.status === 403) return "Only the owner can do that."
  return error.error.message || fallback
}

/**
 * Plain words for a list that failed to load. A 404 here is the list itself missing, not one invite
 * that is gone, so it gets the fallback rather than "gone already".
 */
export function peopleLoadErrorMessage(error: unknown, fallback: string): string {
  if (isApiErrorLike(error) && error.status === 404) return fallback
  return peopleErrorMessage(error, fallback)
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase()
}

/** "Joined Oct 2" → "joined Oct 2", for the second half of a line. */
export function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name
}
