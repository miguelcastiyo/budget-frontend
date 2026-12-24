import type { ErrorEnvelope } from "./types"

const API_BASE = "/api/v1"
const CSRF_STORAGE_KEY = "budget.csrf_token"

export class ApiError extends Error {
  constructor(
    public status: number,
    public error: {
      code: string
      message: string
      details?: { field: string; message: string }[]
    },
    public requestId?: string
  ) {
    super(error.message)
    this.name = "ApiError"
  }
}

export const GLOBAL_API_ERROR_EVENT = "budget:global-api-error"
export const GLOBAL_AUTH_ERROR_EVENT = "budget:global-auth-error"

function notifyGlobalApiError(error: ApiError) {
  if (typeof window === "undefined" || error.status < 500) {
    return
  }

  window.dispatchEvent(
    new CustomEvent<ApiError>(GLOBAL_API_ERROR_EVENT, {
      detail: error,
    })
  )
}

export class ApiClientCore {
  private csrfToken: string | null = null
  private csrfRefresh: Promise<string> | null = null

  constructor() {
    if (typeof window !== "undefined") {
      window.addEventListener("storage", (event) => {
        if (event.key === CSRF_STORAGE_KEY) {
          this.csrfToken = event.newValue
        }
      })
    }
  }

  private async apiErrorFromResponse(response: Response, notifyServerError = true): Promise<ApiError> {
    const requestId = response.headers.get("X-Request-ID") ?? undefined

    let message = `Request failed with status ${response.status}`
    let details: { field: string; message: string }[] | undefined
    let code: ErrorEnvelope["error"]["code"] = "INTERNAL_ERROR"

    try {
      const error: ErrorEnvelope = await response.json()
      message = error.error.message
      details = error.error.details
      code = error.error.code
    } catch {
      // Keep fallback message for non-JSON errors.
    }

    const apiError = new ApiError(
      response.status,
      {
        code,
        message,
        details,
      },
      requestId
    )
    if (apiError.status === 401 && apiError.error.code !== "REAUTH_VERIFICATION_FAILED" && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent<ApiError>(GLOBAL_AUTH_ERROR_EVENT, { detail: apiError }))
    }
    if (notifyServerError) notifyGlobalApiError(apiError)
    return apiError
  }

  private readCsrfToken(): string | null {
    if (typeof window === "undefined") {
      return null
    }
    return window.localStorage.getItem(CSRF_STORAGE_KEY)
  }

  private writeCsrfToken(token: string | null) {
    if (typeof window === "undefined") {
      return
    }

    if (token) {
      window.localStorage.setItem(CSRF_STORAGE_KEY, token)
      return
    }

    window.localStorage.removeItem(CSRF_STORAGE_KEY)
  }

  private ensureCsrfTokenLoaded() {
    if (this.csrfToken !== null) {
      return
    }

    this.csrfToken = this.readCsrfToken()
  }

  private authorizedHeaders(method = "GET", headers: HeadersInit = {}): HeadersInit {
    const nextHeaders: HeadersInit = { ...headers }

    if (this.csrfToken && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
      ;(nextHeaders as Record<string, string>)["X-CSRF-Token"] = this.csrfToken
    }

    return nextHeaders
  }

  setCsrfToken(token: string | null) {
    this.csrfToken = token
    this.writeCsrfToken(token)
  }

  hasCsrfToken(): boolean {
    this.ensureCsrfTokenLoaded()
    return this.csrfToken !== null && this.csrfToken !== ""
  }

  async refreshCsrfToken(force = false): Promise<string> {
    this.ensureCsrfTokenLoaded()
    if (!force && this.hasCsrfToken()) {
      return this.csrfToken as string
    }

    if (this.csrfRefresh === null) {
      this.csrfRefresh = this.fetchCsrfToken().finally(() => { this.csrfRefresh = null })
    }
    return this.csrfRefresh
  }

  private async fetchCsrfToken(): Promise<string> {
    const response = await fetch(`${API_BASE}/auth/sessions/current`, {
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    })
    if (!response.ok) {
      throw await this.apiErrorFromResponse(response)
    }

    const result = await response.json() as { csrf_token?: string }
    if (!result.csrf_token) {
      throw new Error("CSRF_TOKEN_REFRESH_FAILED")
    }
    this.setCsrfToken(result.csrf_token)
    return result.csrf_token
  }

  private isCsrfFailure(error: ApiError, method: string): boolean {
    if (error.status !== 403 || !["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
      return false
    }

    const text = `${error.error.code} ${error.error.message}`.toLowerCase()
    return text.includes("csrf")
  }

  /**
   * `suppressGlobalError` keeps a server failure out of the global error dialog.
   * Use it only for background calls whose failure the caller handles silently.
   * A 401 still signals the global auth handler.
   */
  async request<T>(endpoint: string, requestOptions: RequestInit & { suppressGlobalError?: boolean } = {}, allowCsrfRetry = true): Promise<T> {
    this.ensureCsrfTokenLoaded()

    const { suppressGlobalError = false, ...options } = requestOptions
    const method = options.method || "GET"
    const headers: HeadersInit = {
      "Content-Type": "application/json",
      ...this.authorizedHeaders(method, options.headers),
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
      credentials: "include",
    })

    if (!response.ok) {
      const error = await this.apiErrorFromResponse(response, !suppressGlobalError)
      if (error.status === 401 && error.error.code !== "REAUTH_VERIFICATION_FAILED") {
        this.setCsrfToken(null)
      }
      if (allowCsrfRetry && this.isCsrfFailure(error, method)) {
        try {
          await this.refreshCsrfToken(true)
          return this.request<T>(endpoint, requestOptions, false)
        } catch {
          // Preserve the original write failure if token recovery also fails.
        }
      }
      throw error
    }

    if (response.status === 204) {
      return undefined as T
    }

    return response.json()
  }
}
