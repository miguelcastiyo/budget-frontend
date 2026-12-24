"use client"

import { useEffect } from "react"
import { usePathname, useRouter } from "next/navigation"
import { Spinner } from "@/components/ui/spinner"
import { useFinancialAuthority } from "./financial-authority-provider"
import { VaultLockedView } from "./vault-locked-view"

function isVaultManagementPath(pathname: string) {
  return pathname === "/settings" || pathname === "/settings/vault" || pathname.startsWith("/settings/vault/")
}

/** A new account without a Vault goes to the setup flow from anywhere it would see the lock screen. */
function SetupRedirect() {
  const router = useRouter()
  useEffect(() => { router.replace("/onboarding") }, [router])
  return <main className="flex min-h-[100svh] items-center justify-center" aria-busy="true"><Spinner className="size-6" /></main>
}

export function EncryptedVaultBoundary({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const authority = useFinancialAuthority()
  if (authority.isLoading || authority.authority || pathname === "/onboarding" || isVaultManagementPath(pathname)) {
    return <>{children}</>
  }
  if (authority.isVaultSetupRequired) return <SetupRedirect />

  return <VaultLockedView />
}
