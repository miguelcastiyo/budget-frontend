import type { Metadata, Viewport } from 'next'
import { AuthGate } from '@/components/auth/auth-gate'
import { AuthProvider } from '@/components/auth/auth-provider'
import { GlobalErrorProvider } from '@/components/common/global-error-provider'
import { GoogleOauthProvider } from '@/components/auth/google-oauth-provider'
import { ThemeProvider } from '@/components/theme-provider'
import { FinancialAuthorityProvider } from '@/components/privacy/financial-authority-provider'
import { EncryptedVaultBoundary } from '@/components/privacy/encrypted-vault-boundary'
import { HideAmountsProvider } from '@/components/privacy/hide-amounts-provider'
import { TransactionSheetProvider } from '@/components/budget/transaction-sheet-provider'
import { SnackbarProvider } from '@/components/common/snackbar'
import { ClientUpdateNotice } from '@/components/common/client-update-notice'
import './globals.css'

export const metadata: Metadata = {
  title: 'Budget',
  description: 'Track your spending with a clean, minimal budgeting app',
  applicationName: 'Budget',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      {
        url: '/brand-icon.png',
        type: 'image/png',
        sizes: '350x350',
      },
    ],
    shortcut: ['/brand-icon.png'],
    apple: [
      {
        url: '/brand-icon.png',
        type: 'image/png',
        sizes: '350x350',
      },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Budget',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  // No themeColor here: public/accent-boot.js owns the one theme-color tag, so it can follow the color
  // theme and the app's light or dark setting. A tag rendered by React would be a second, competing one.
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Applies the cached accent before first paint and keeps theme-color on the page colour (lib/theme/accents.ts). */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/accent-boot.js" />
      </head>
      <body className="font-sans antialiased">
        <ClientUpdateNotice />
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <GoogleOauthProvider>
            <AuthProvider>
              <GlobalErrorProvider>
                <HideAmountsProvider><AuthGate><FinancialAuthorityProvider><EncryptedVaultBoundary><SnackbarProvider><TransactionSheetProvider>{children}</TransactionSheetProvider></SnackbarProvider></EncryptedVaultBoundary></FinancialAuthorityProvider></AuthGate></HideAmountsProvider>
              </GlobalErrorProvider>
            </AuthProvider>
          </GoogleOauthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
