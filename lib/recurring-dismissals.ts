// "Not recurring": suggestions hidden on this device. A bill's name never goes into storage in
// plain text: each dismissed suggestion is kept as a SHA-256 of a random per-device salt and its
// key, so the list can answer "was this one dismissed?" but not "which bills were dismissed?".

const STORAGE_KEY = "budget.recurring.not-recurring.v1"

interface Stored { salt: string; hashes: string[] }

type StorageLike = Pick<Storage, "getItem" | "setItem">

function storage(): StorageLike | null {
  try { return typeof window === "undefined" ? null : window.localStorage } catch { return null }
}

function read(store: StorageLike): Stored {
  try {
    const parsed = JSON.parse(store.getItem(STORAGE_KEY) ?? "null")
    if (parsed && typeof parsed.salt === "string" && Array.isArray(parsed.hashes)) return { salt: parsed.salt, hashes: parsed.hashes.filter((item: unknown) => typeof item === "string") }
  } catch {}
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return { salt: Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(""), hashes: [] }
}

async function hash(salt: string, key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${key}`))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")
}

/** The keys among `keys` that were dismissed on this device. */
export async function dismissedKeys(keys: string[], store: StorageLike | null = storage()): Promise<Set<string>> {
  if (!store || keys.length === 0) return new Set()
  const stored = read(store)
  if (stored.hashes.length === 0) return new Set()
  const known = new Set(stored.hashes)
  const result = new Set<string>()
  for (const key of keys) if (known.has(await hash(stored.salt, key))) result.add(key)
  return result
}

/** Hides a suggestion on this device. */
export async function dismissKey(key: string, store: StorageLike | null = storage()): Promise<void> {
  if (!store) return
  const stored = read(store)
  const value = await hash(stored.salt, key)
  if (!stored.hashes.includes(value)) stored.hashes.push(value)
  try { store.setItem(STORAGE_KEY, JSON.stringify(stored)) } catch {}
}
