"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { CrashScreen, crashWayOut } from "@/components/common/crash-screen"
import { Button } from "@/components/ui/button"
import { isPublicPath } from "@/lib/auth-routes"

/** A page crashed. The layout around it still works, so the link out keeps the Vault open. */
export default function PageError() {
  const pathname = usePathname()
  const wayOut = crashWayOut(pathname)
  return (
    <CrashScreen title="This page stopped working">
      {!isPublicPath(pathname) && (
        <Button asChild variant="ghost" className="min-h-11 w-full rounded-full"><Link href={wayOut.href}>{wayOut.label}</Link></Button>
      )}
    </CrashScreen>
  )
}
