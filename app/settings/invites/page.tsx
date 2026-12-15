"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ChevronLeft, Loader2, UserPlus } from "lucide-react"
import { BottomNav } from "@/components/layout/bottom-nav"
import { Button } from "@/components/ui/button"
import { ResponsiveConfirmDialog } from "@/components/ui/responsive-confirm-dialog"
import { useAuth } from "@/components/auth/auth-provider"
import { apiClient } from "@/lib/api/client"
import type { InviteResponse } from "@/lib/api/types"
import { SettingsGroup } from "../_components/settings-row"
import { InviteSheet, InvitedRow, PersonRow, PersonSheet, SelfRow } from "./_components/people-parts"
import { draftFromInvite, emptyDraft, firstName, groupPeople, inviteRequest, peopleErrorMessage, peopleLoadErrorMessage, type InviteDraft } from "./_lib/people"

export default function PeopleSettingsPage() {
  const { profile, isLoading: isAuthLoading } = useAuth()
  const isOwner = profile?.role === "owner"
  const [now, setNow] = useState(() => new Date())
  const [invites, setInvites] = useState<InviteResponse[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Invite sheet
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteKey, setInviteKey] = useState(0)
  const [draft, setDraft] = useState<InviteDraft>(emptyDraft)
  const [sending, setSending] = useState(false)
  const [inviteError, setInviteError] = useState<string | null>(null)

  // Person sheet
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [busy, setBusy] = useState(false)
  const [personError, setPersonError] = useState<string | null>(null)

  const loadInvites = useCallback(async () => {
    try {
      const response = await apiClient.getInvites()
      setInvites(response.items)
      setNow(new Date())
      setLoadError(null)
    } catch (error) {
      setLoadError(peopleLoadErrorMessage(error, "We couldn't load the people you invited."))
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (isAuthLoading) return
    if (!isOwner) { setIsLoading(false); return }
    void loadInvites()
  }, [isAuthLoading, isOwner, loadInvites])

  const groups = useMemo(() => groupPeople(invites, now), [invites, now])
  const selected = selectedId ? invites.find((invite) => invite.invite_id === selectedId) ?? null : null

  const openInvite = (next: InviteDraft) => {
    setDraft(next)
    setInviteError(null)
    setInviteKey((key) => key + 1)
    setInviteOpen(true)
  }

  const handleSend = async () => {
    setSending(true)
    setInviteError(null)
    try {
      const created = await apiClient.createInvite(inviteRequest(draft, new Date()))
      setInvites((previous) => [created, ...previous])
      setNow(new Date())
      setInviteOpen(false)
      setNotice(`Invite sent to ${created.email}.`)
    } catch (error) {
      setInviteError(peopleErrorMessage(error, "We couldn't send the invite. Try again."))
    } finally {
      setSending(false)
    }
  }

  const closePerson = () => {
    setSelectedId(null)
    setPersonError(null)
  }

  const afterGone = async (error: unknown, fallback: string) => {
    setPersonError(peopleErrorMessage(error, fallback))
    if (typeof error === "object" && error !== null && "status" in error && error.status === 404) await loadInvites()
  }

  const handleCancelInvite = async () => {
    if (!selected) return
    setBusy(true)
    setPersonError(null)
    try {
      await apiClient.revokeInvite(selected.invite_id)
      setInvites((previous) => previous.map((invite) => invite.invite_id === selected.invite_id ? { ...invite, status: "revoked" } : invite))
      setNotice(`Cancelled the invite for ${selected.invitee_name}.`)
      closePerson()
    } catch (error) {
      await afterGone(error, "We couldn't cancel the invite. Try again.")
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = async () => {
    if (!selected) return
    const name = selected.accepted_user_name || selected.invitee_name
    setBusy(true)
    setPersonError(null)
    try {
      await apiClient.deleteInvitedAccount(selected.invite_id)
      setInvites((previous) => previous.map((invite) => invite.invite_id === selected.invite_id ? { ...invite, accepted_user_active: false } : invite))
      setNotice(`Removed ${name}'s access.`)
      setConfirmRemove(false)
      closePerson()
    } catch (error) {
      setConfirmRemove(false)
      await afterGone(error, "We couldn't remove their access. Try again.")
    } finally {
      setBusy(false)
    }
  }

  const removeName = selected ? selected.accepted_user_name || selected.invitee_name : ""
  const nobodyYet = groups.people.length === 0 && groups.invited.length === 0

  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <main className="mx-auto max-w-lg space-y-5 px-4 pb-6 pt-standalone-safe-top sm:px-5 lg:pt-8">
        <div className="space-y-1">
          <Link href="/settings" className="-ml-2 inline-flex" tabIndex={-1}>
            <Button variant="ghost" aria-label="Back to settings" className="h-11 gap-0.5 rounded-full px-2 pr-3 text-[15px] font-normal text-muted-foreground hover:text-foreground">
              <ChevronLeft className="size-5" aria-hidden="true" />Settings
            </Button>
          </Link>
          <h1 className="px-1 text-[28px] font-bold leading-tight tracking-tight">People</h1>
          <p className="px-1 text-sm text-muted-foreground">
            Each person you invite gets their own account and their own private budget. Nobody sees anyone else&apos;s numbers.
          </p>
        </div>

        {notice && <p role="status" data-testid="people-notice" className="rounded-xl bg-success/10 px-3 py-2.5 text-sm">{notice}</p>}

        {isAuthLoading || (isOwner && isLoading) ? (
          <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading" /></div>
        ) : !isOwner ? (
          <div className="rounded-2xl border border-border/70 bg-card p-5 text-sm" data-testid="people-not-owner">
            <p className="font-semibold">Only the owner can invite people</p>
            <p className="mt-1 text-muted-foreground">Your budget is private to you. The person who invited you can&apos;t see it, and you can&apos;t see theirs.</p>
          </div>
        ) : (
          <>
            <Button type="button" className="h-12 w-full gap-2 rounded-xl text-base font-semibold" onClick={() => openInvite(emptyDraft())}>
              <UserPlus className="size-5" aria-hidden="true" />Invite someone
            </Button>

            {loadError && (
              <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-destructive/10 px-3 py-2.5 text-sm">
                <span>{loadError}</span>
                <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => { setIsLoading(true); void loadInvites() }}>Try again</Button>
              </div>
            )}

            <SettingsGroup title="Have access">
              <SelfRow name={profile?.display_name || "You"} />
              {groups.people.map((invite) => (
                <PersonRow key={invite.invite_id} invite={invite} now={now} onOpen={() => setSelectedId(invite.invite_id)} />
              ))}
            </SettingsGroup>

            {groups.invited.length > 0 && (
              <SettingsGroup title="Invited">
                {groups.invited.map((invite) => (
                  <InvitedRow key={invite.invite_id} invite={invite} now={now} onOpen={() => setSelectedId(invite.invite_id)} onInviteAgain={() => openInvite(draftFromInvite(invite))} />
                ))}
              </SettingsGroup>
            )}

            <p className="px-1 text-xs text-muted-foreground">
              {nobodyYet && !loadError ? "It's just you for now. " : ""}Cancelled invites and people you removed aren&apos;t listed.
            </p>
          </>
        )}
      </main>

      <InviteSheet
        key={inviteKey}
        open={inviteOpen}
        onOpenChange={(open) => { if (!sending) setInviteOpen(open) }}
        draft={draft}
        onDraft={setDraft}
        onSend={() => void handleSend()}
        sending={sending}
        error={inviteError}
      />

      <PersonSheet
        invite={confirmRemove ? null : selected}
        now={now}
        onOpenChange={(open) => { if (!open && !busy) closePerson() }}
        onRemove={() => setConfirmRemove(true)}
        onCancelInvite={() => void handleCancelInvite()}
        busy={busy}
        error={personError}
      />

      <ResponsiveConfirmDialog
        open={confirmRemove && selected !== null}
        onOpenChange={(open) => { if (!open && !busy) setConfirmRemove(false) }}
        title={`Remove ${firstName(removeName)}'s access?`}
        description={`Signs ${firstName(removeName)} out on every device and turns off the account. Their encrypted records are kept. You can't turn the account back on from here.`}
        confirmLabel={busy ? "Removing…" : "Remove access"}
        confirmVariant="destructive"
        confirmDisabled={busy}
        closeDisabled={busy}
        onConfirm={() => void handleRemove()}
      />

      <BottomNav />
    </div>
  )
}
