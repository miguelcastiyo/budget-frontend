"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { useTheme } from "next-themes"
import { ApiError, apiClient, GLOBAL_AUTH_ERROR_EVENT } from "@/lib/api/client"
import { clearTransactionViewStates } from "@/lib/transaction-view-state"
import { clearStoredUnlockGrace } from "@/lib/privacy/unlock-grace"
import { applyAccent, clearAccent, DEFAULT_ACCENT, isAccent } from "@/lib/theme/accents"
import type { AuthMethod, AuthUser, Profile, SetupStatus, ThemePreference } from "@/lib/api/types"

interface AuthContextValue {
  profile: Profile | null
  authMethods: AuthMethod[]
  setupStatus: SetupStatus | null
  isAuthenticated: boolean
  isLoading: boolean
  /** The account could not be loaded (no network, server error): not the same as signed out. */
  loadFailed: boolean
  retryLoad: () => void
  refreshProfile: () => Promise<void>
  refreshSetupStatus: () => Promise<void>
  setProfile: (profile: Profile | null) => void
  setSetupStatus: (setupStatus: SetupStatus | null) => void
  setAuthenticatedUser: (user: AuthUser) => void
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

function applyThemePreference(theme: ThemePreference) {
  if (typeof document === "undefined") {
    return
  }

  const root = document.documentElement
  if (theme === "dark") {
    root.classList.add("dark")
    root.style.colorScheme = "dark"
    return
  }

  if (theme === "light") {
    root.classList.remove("dark")
    root.style.colorScheme = "light"
    return
  }

  root.classList.remove("dark")
  root.style.removeProperty("color-scheme")
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setTheme } = useTheme()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [authMethods, setAuthMethods] = useState<AuthMethod[]>([])
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)

  const setAuthenticatedUser = useCallback((user: AuthUser) => {
    setLoadFailed(false)
    setProfile((current) => ({
      id: user.id,
      email: user.email,
      display_name: user.display_name,
      avatar_url: user.avatar_url,
      role: user.role,
      onboarding_complete: user.onboarding_complete,
      user_preferences: user.user_preferences,
      email_verified: current?.email_verified ?? true,
      created_at: current?.created_at ?? "",
    }))
  }, [])

  const refreshProfile = useCallback(async () => {
    try {
      const [me, nextSetupStatus, authMethodInventory] = await Promise.all([
        apiClient.getProfile(),
        apiClient.getSetupStatus(),
        apiClient.getAuthMethods(),
      ])
      if (!apiClient.hasCsrfToken()) {
        await apiClient.refreshCsrfToken()
      }
      setProfile(me)
      setSetupStatus(nextSetupStatus)
      setAuthMethods(authMethodInventory.methods)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearTransactionViewStates()
        setProfile(null)
        setSetupStatus(null)
        setAuthMethods([])
        return
      }

      throw error
    }
  }, [])

  const refreshSetupStatus = useCallback(async () => {
    try {
      const nextSetupStatus = await apiClient.getSetupStatus()
      setSetupStatus(nextSetupStatus)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearTransactionViewStates()
        setProfile(null)
        setSetupStatus(null)
        return
      }

      throw error
    }
  }, [])

  useEffect(() => {
    let active = true

    const bootstrap = async () => {
      try {
        await refreshProfile()
        if (active) setLoadFailed(false)
      } catch {
        // Only a 401 means signed out (refreshProfile handles it). Anything else is a
        // failed load: keep the session and its unlock grace, and offer a retry.
        if (active) {
          setProfile(null)
          setSetupStatus(null)
          setLoadFailed(true)
        }
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    void bootstrap()

    return () => {
      active = false
    }
  }, [refreshProfile, loadAttempt])

  const retryLoad = useCallback(() => {
    setIsLoading(true)
    setLoadAttempt((attempt) => attempt + 1)
  }, [])

  useEffect(() => {
    const theme = profile?.user_preferences?.appearance?.theme
    if (theme) {
      applyThemePreference(theme)
      setTheme(theme)
    }
  }, [profile?.user_preferences?.appearance?.theme, setTheme])

  const accent = profile?.user_preferences?.appearance?.accent
  useEffect(() => {
    // Only a loaded profile decides; before that the cached accent from accent-boot.js stays.
    if (profile) applyAccent(isAccent(accent) ? accent : DEFAULT_ACCENT)
  }, [profile, accent])

  useEffect(() => {
    const handleGlobalAuthError = () => {
      // The session is gone, so its unlock grace is too; drop the device half.
      void clearStoredUnlockGrace()
      clearTransactionViewStates()
      clearAccent()
      setProfile(null)
      setSetupStatus(null)
      setAuthMethods([])
      setLoadFailed(false)
    }

    window.addEventListener(GLOBAL_AUTH_ERROR_EVENT, handleGlobalAuthError)
    return () => window.removeEventListener(GLOBAL_AUTH_ERROR_EVENT, handleGlobalAuthError)
  }, [])

  const signOut = useCallback(async () => {
    try {
      await apiClient.signOut()
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) {
        throw error
      }
    } finally {
      void clearStoredUnlockGrace()
      clearTransactionViewStates()
      clearAccent()
      setProfile(null)
      setSetupStatus(null)
      setAuthMethods([])
    }
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    profile,
    authMethods,
    setupStatus,
    isAuthenticated: !!profile,
    isLoading,
    loadFailed,
    retryLoad,
    refreshProfile,
    refreshSetupStatus,
    setProfile,
    setSetupStatus,
    setAuthenticatedUser,
    signOut,
  }), [profile, authMethods, setupStatus, isLoading, loadFailed, retryLoad, refreshProfile, refreshSetupStatus, setAuthenticatedUser, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider")
  }

  return context
}
