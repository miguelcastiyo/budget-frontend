"use client"

import { useEffect } from "react"
import { usePathname, useRouter } from "next/navigation"
import { Spinner } from "@/components/ui/spinner"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/components/auth/auth-provider"
import { isPublicPath, safeReturnTo, signInPathFor } from "@/lib/auth-routes"

export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { isAuthenticated, isLoading, loadFailed, retryLoad } = useAuth()

  const publicPath = isPublicPath(pathname)

  useEffect(() => {
    if (isLoading) {
      return
    }

    // A failed load is not a sign-out: stay here and offer a retry instead.
    if (!publicPath && !isAuthenticated && !loadFailed) {
      router.replace(signInPathFor(`${window.location.pathname}${window.location.search}`))
      return
    }

    if (pathname === "/sign-in" && isAuthenticated) {
      // A full page load: the sign-in page has loaded Google's script, which would otherwise stay in memory.
      window.location.replace(safeReturnTo(new URLSearchParams(window.location.search).get("returnTo")) ?? "/")
    }
  }, [isAuthenticated, isLoading, loadFailed, pathname, publicPath, router])

  if (isLoading && !publicPath) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Spinner className="size-6" />
      </div>
    )
  }

  if (!isLoading && !publicPath && !isAuthenticated && loadFailed) {
    return (
      <main className="min-h-screen flex items-center justify-center px-6" data-testid="auth-load-failed">
        <div className="max-w-sm space-y-4 text-center">
          <h1 className="text-lg font-semibold">Can’t reach Budget right now</h1>
          <p className="text-sm text-muted-foreground">Check your connection and try again. You’re still signed in.</p>
          <Button className="min-h-11 w-full" onClick={retryLoad}>Try again</Button>
        </div>
      </main>
    )
  }

  if (!isLoading && !publicPath && !isAuthenticated) {
    return null
  }

  if (!isLoading && pathname === "/sign-in" && isAuthenticated) {
    return null
  }

  return <>{children}</>
}
