"use client"

import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { recoveryKeyEndsWith, recoveryKeyFromSecret } from "@/lib/privacy/recovery-key"

export function RecoveryCodeCeremony({ code, onConfirmed, onCancel }: { code: string; onConfirmed: () => void; onCancel?: () => void }) {
  const [saved, setSaved] = useState(false)
  const [lastFour, setLastFour] = useState("")
  const [copied, setCopied] = useState(false)
  // What people see, copy and type back is the recovery key; the secret behind it never changes form.
  const displayCode = useMemo(() => recoveryKeyFromSecret(code), [code])
  const copy = async () => { await navigator.clipboard.writeText(displayCode); setCopied(true); window.setTimeout(() => setCopied(false), 1800) }
  const lastFourMatches = lastFour.replace(/[\s-]/g, "").length === 4 && recoveryKeyEndsWith(displayCode, lastFour)
  return <div className="space-y-4 rounded-lg border border-border/70 bg-secondary/20 p-4" data-testid="recovery-code-ceremony">
    <div><h3 className="font-semibold">Save your recovery code</h3><p className="mt-1 text-sm text-muted-foreground">This is a backup way to unlock your Vault if you forget your Vault passphrase. Keep it somewhere safe outside this device.</p></div>
    <p className="select-all break-words rounded-md bg-background px-3 py-3 text-center font-mono text-sm tracking-wide" aria-label="Recovery code">{displayCode}</p>
    <Button type="button" variant="outline" className="w-full" onClick={() => void copy()}>{copied ? "Copied" : "Copy recovery code"}</Button>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={saved} onChange={(event) => setSaved(event.target.checked)} /><span>I&apos;ve saved my recovery code somewhere safe.</span></label>
    <div className="space-y-1"><label htmlFor="recovery-last-four" className="text-sm font-medium">Enter the last 4 characters of your recovery code.</label><Input id="recovery-last-four" value={lastFour} onChange={(event) => setLastFour(event.target.value)} autoComplete="off" maxLength={4} /></div>
    <div className="flex gap-2"><Button type="button" className="flex-1" disabled={!saved || !lastFourMatches} onClick={onConfirmed}>Continue</Button>{onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>}</div>
  </div>
}
