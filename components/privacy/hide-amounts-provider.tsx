"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import {
  DEFAULT_HIDE_AMOUNTS,
  HIDE_AMOUNTS_STORAGE_KEY,
  maskAmountsInLabel,
  parseHideAmountsSettings,
  settingsOnOpen,
  type HideAmountsSettings,
} from "@/lib/privacy/hide-amounts"

interface HideAmountsContextValue {
  hidden: boolean
  settings: HideAmountsSettings
  setHidden: (hidden: boolean) => void
  updateSettings: (patch: Partial<HideAmountsSettings>) => void
  /** A label (aria-label, title) with amounts masked while they are hidden. */
  label: (text: string) => string
}

const HideAmountsContext = createContext<HideAmountsContextValue>({
  hidden: false,
  settings: DEFAULT_HIDE_AMOUNTS,
  setHidden: () => {},
  updateSettings: () => {},
  label: (text) => text,
})

function readStored(): HideAmountsSettings {
  try { return parseHideAmountsSettings(window.localStorage.getItem(HIDE_AMOUNTS_STORAGE_KEY)) } catch { return { ...DEFAULT_HIDE_AMOUNTS } }
}

function store(settings: HideAmountsSettings) {
  try { window.localStorage.setItem(HIDE_AMOUNTS_STORAGE_KEY, JSON.stringify(settings)) } catch { /* Private browsing: the setting lasts for this visit. */ }
}

/**
 * Hide amounts, per device. Saved settings are read on mount, before the Vault unlocks, so amounts
 * (which exist only once it is unlocked) never show before the setting applies.
 */
export function HideAmountsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<HideAmountsSettings>(DEFAULT_HIDE_AMOUNTS)

  useEffect(() => {
    const opened = settingsOnOpen(readStored())
    store(opened)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from this device's storage after mount
    setSettings(opened)
    const onStorage = (event: StorageEvent) => { if (event.key === HIDE_AMOUNTS_STORAGE_KEY) setSettings(readStored()) }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [])

  const updateSettings = useCallback((patch: Partial<HideAmountsSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch }
      store(next)
      return next
    })
  }, [])

  // Leaving Budget hides amounts, so coming back (or the app switcher) doesn't show them.
  useEffect(() => {
    if (!settings.hideOnLeave) return
    const onHide = () => { if (document.visibilityState === "hidden") updateSettings({ hide: true }) }
    document.addEventListener("visibilitychange", onHide)
    window.addEventListener("pagehide", onHide)
    return () => {
      document.removeEventListener("visibilitychange", onHide)
      window.removeEventListener("pagehide", onHide)
    }
  }, [settings.hideOnLeave, updateSettings])

  const value = useMemo<HideAmountsContextValue>(() => ({
    hidden: settings.hide,
    settings,
    setHidden: (hide) => updateSettings({ hide }),
    updateSettings,
    label: (text) => (settings.hide ? maskAmountsInLabel(text) : text),
  }), [settings, updateSettings])

  return <HideAmountsContext.Provider value={value}>{children}</HideAmountsContext.Provider>
}

export function useHideAmounts(): HideAmountsContextValue {
  return useContext(HideAmountsContext)
}
