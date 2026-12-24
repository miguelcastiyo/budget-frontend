// API Types matching openapi.yaml contract
import type { AccentPreference } from "@/lib/theme/accents"

export type AuthMethodType = "password" | "google"

export type UserRole = "owner" | "admin" | "member"

export type ThemePreference = "light" | "dark" | "system"

export type { AccentPreference } from "@/lib/theme/accents"

export interface UserPreferences {
  appearance: {
    theme: ThemePreference
    /**
     * Read it with `isAccent`: missing from a backend that predates accents, and the backend still
     * accepts retired ids such as `teal`. Anything that isn't a current theme shows as Sage.
     */
    accent?: string
  }
  onboarding: {
    dismissed: boolean
  }
}

export interface VaultMetadata {
  vault_id: string
  crypto_profile_version: 1
  passphrase: {
    kdf: "PBKDF2"
    kdf_hash: "SHA-256"
    iterations: number
    salt: string
    wrap_algorithm: "AES-KW"
    wrapped_vault_key: string
  }
  recovery: {
    wrap_algorithm: "AES-KW"
    wrapped_vault_key: string
  }
}

// Profile
export interface Profile {
  id: string
  email: string
  display_name: string
  avatar_url: string | null
  role: UserRole
  email_verified: boolean
  created_at: string
  onboarding_complete: boolean
  user_preferences: UserPreferences
}

export interface AuthMethod {
  type: AuthMethodType
  provider_email: string | null
  connected_at: string | null
  last_used_at: string | null
  can_remove: boolean
}

export interface AuthMethodsResponse {
  methods: AuthMethod[]
}

export interface GoogleAuthMethodRequest { google_id_token: string }
export interface PasswordAuthMethodRequest { password: string }

export interface UpdateProfileRequest {
  display_name: string
}

// Auth
export interface AuthUser {
  id: string
  email: string
  display_name: string
  avatar_url: string | null
  role: UserRole
  onboarding_complete: boolean
  user_preferences: UserPreferences
}

export interface UpdateUserPreferencesRequest {
  appearance?: {
    theme?: ThemePreference
    accent?: AccentPreference
  }
  onboarding?: {
    dismissed?: boolean
  }
}

export interface SetupTask {
  key: "add_first_transaction" | "add_recurring_expenses" | "import_transactions"
  label: string
  status: "available" | "completed"
  completed: boolean
}

export interface SetupStatus {
  budget_profile_complete: boolean
  has_transactions: boolean
  has_recurring_expenses: boolean
  has_imported_data: boolean
  first_transaction_added: boolean
  first_recurring_expense_added: boolean
  first_import_completed: boolean
  onboarding_dismissed: boolean
  recommended_next_action:
    | "complete_budget_profile"
    | "add_first_transaction"
    | "add_recurring_expenses"
    | "import_transactions"
    | "none"
  setup_tasks: SetupTask[]
}

export interface UpdateOnboardingStateRequest {
  onboarding_dismissed: boolean
}

export interface UpdateOnboardingStateResponse {
  onboarding_dismissed: boolean
}

export interface SessionInfo {
  session_id: string
  expires_at: string
  csrf_token: string
  session_token?: string
  recent_auth_token?: string
}

export interface AuthSessionResponse {
  user: AuthUser
  session: SessionInfo
}

export interface PasswordSignInRequest {
  email: string
  password: string
  client_type: "web" | "native"
}

export interface GoogleSessionChallenge {
  challenge_id: string
  nonce: string
  expires_at: string
}

export interface PasskeyReauthOptions extends PublicKeyCredentialRequestOptionsJSON {
  challenge_id: string
}

export interface GoogleSignInRequest {
  challenge_id?: string
  google_id_token: string
  invite_token?: string
  client_type: "web" | "native"
}

export type ReauthenticationRequest =
  | { method: "password"; password: string }
  | { method: "google"; google_id_token: string; challenge_id?: string }
  | { method: "passkey"; challenge_id: string; credential: Record<string, unknown> }

export interface PasswordResetRequest {
  email: string
}

export interface PasswordResetRequestedResponse {
  status: "accepted"
  message: string
}

export interface PasswordResetConfirmRequest {
  reset_token: string
  password: string
}

export interface PasswordResetConfirmedResponse {
  status: "completed"
  message: string
}

// Errors
export interface ErrorDetail {
  field: string
  message: string
}

export interface ApiError {
  code: "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "VALIDATION_ERROR" | "RATE_LIMITED" | "INTERNAL_ERROR"
  message: string
  details?: ErrorDetail[]
}

export interface ErrorEnvelope {
  error: ApiError
}

// Invitations
export interface CreateInviteRequest {
  invitee_name: string
  email: string
  role: Exclude<UserRole, "owner">
  expires_at: string
  email_subject: string
  email_body: string
}

export interface InviteResponse {
  invite_id: string
  invitee_name: string
  email: string
  role: Exclude<UserRole, "owner">
  status: "pending" | "accepted" | "expired" | "revoked"
  expires_at: string
  created_at: string
  accepted_at: string | null
  accepted_user_id: string | null
  accepted_user_name: string | null
  accepted_user_role: UserRole | null
  accepted_user_active: boolean | null
}

export interface InvitesResponse {
  items: InviteResponse[]
}

export interface InvitePreviewResponse {
  invite_id: string
  invitee_name: string
  email: string
  preferred_auth_provider: "google" | "password"
}

export interface AcceptInvitePasswordRequest {
  invite_token: string
  display_name: string
  password: string
  client_type: "web" | "native"
}

export interface AcceptInviteGoogleRequest {
  challenge_id?: string
  invite_token: string
  google_id_token: string
  display_name: string
  client_type: "web" | "native"
}

// Email Change
export interface RequestEmailChangeRequest {
  new_email: string
}

export interface EmailChangeRequestedResponse {
  email_change_id: string
  status: "verification_pending"
}

export interface VerifyEmailChangeRequest {
  email_change_id: string
  verification_code: string
}

export interface EmailChangeVerifiedResponse {
  email: string
  email_verified: boolean
}
