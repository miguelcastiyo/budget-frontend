import { base64UrlToBytes } from "./encoding"

/**
 * The recovery key: how the 32-byte recovery secret is shown to people and read back.
 *
 * Shown as Crockford base32 in groups of four (13 groups), so it can be written down and typed: no
 * lowercase, no look-alike letters, and case, spaces and dashes don't matter when it is entered.
 * The secret itself, and every wrapper built from it, are unchanged.
 *
 * Earlier versions showed the raw base64url secret with its own `-` characters removed and dashes
 * added between groups of four. A code copied by hand from that display lost those characters, so
 * `recoverySecretCandidates` also tries putting them back.
 */

export const RECOVERY_SECRET_BYTES = 32
const GROUP = 4
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
const KEY_CHARS = Math.ceil((RECOVERY_SECRET_BYTES * 8) / 5)
const RAW_CHARS = Math.ceil((RECOVERY_SECRET_BYTES * 8) / 6)
/** Old hand-copied codes are rescued when they lost at most this many `-` characters (about 99.6% of them). */
export const LEGACY_MAX_MISSING_DASHES = 3
const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
/** A 32-byte base64url string ends in a character whose low two bits are zero (they are padding). */
const RAW_LAST_CHARS = new Set([...BASE64URL].filter((_, value) => value % 4 === 0))

function encodeBase32(bytes: Uint8Array): string {
  let out = ""
  let buffer = 0
  let bits = 0
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(buffer >> (bits - 5)) & 31]
      bits -= 5
    }
    buffer &= (1 << bits) - 1
  }
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31]
  return out
}

function decodeBase32(chars: string): Uint8Array | null {
  const bytes: number[] = []
  let buffer = 0
  let bits = 0
  for (const char of chars) {
    const value = ALPHABET.indexOf(char)
    if (value < 0) return null
    buffer = (buffer << 5) | value
    bits += 5
    if (bits >= 8) {
      bytes.push((buffer >> (bits - 8)) & 255)
      bits -= 8
    }
    buffer &= (1 << bits) - 1
  }
  return Uint8Array.from(bytes)
}

/** The recovery key for a secret: `XXXX-XXXX-…`, 13 groups. */
export function recoveryKeyFromSecret(secret: string): string {
  const bytes = base64UrlToBytes(secret)
  if (bytes.length !== RECOVERY_SECRET_BYTES) throw new Error("invalid recovery secret")
  return encodeBase32(bytes).match(new RegExp(`.{1,${GROUP}}`, "g"))!.join("-")
}

/** What someone typed, read as recovery key characters: no spaces or dashes, upper case, O as 0, I and L as 1. */
function asKeyCharacters(input: string): string {
  return input.replace(/[\s-]+/g, "").toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1")
}

/** Whether `typed` is the last characters of `key`, read the same forgiving way as a whole key. */
export function recoveryKeyEndsWith(key: string, typed: string): boolean {
  const end = asKeyCharacters(typed)
  return end.length > 0 && asKeyCharacters(key).endsWith(end)
}

/** Every way to put `count` `-` characters back into `text`, fewest moves first. */
function* withDashesInserted(text: string, count: number, from = 0): Generator<string> {
  if (count === 0) { yield text; return }
  for (let index = from; index <= text.length; index++) {
    yield* withDashesInserted(`${text.slice(0, index)}-${text.slice(index)}`, count - 1, index + 1)
  }
}

/**
 * The recovery secrets that `input` could mean, most likely first, each 32 bytes. The caller tries each
 * against the Vault's recovery wrapper, which rejects a wrong key.
 *
 * 1. A recovery key (base32), in any case, with or without spaces and dashes.
 * 2. The raw secret, as an older version copied it to the clipboard.
 * 3. A code copied by hand from an older version's display, with its missing `-` characters put back.
 */
export function* recoverySecretCandidates(input: string): Generator<Uint8Array> {
  const compact = input.replace(/\s+/g, "")
  const key = asKeyCharacters(compact)
  if (key.length === KEY_CHARS) {
    const bytes = decodeBase32(key)
    if (bytes?.length === RECOVERY_SECRET_BYTES) yield bytes
  }
  const seen = new Set<string>()
  if (compact.length === RAW_CHARS && /^[A-Za-z0-9_-]+$/.test(compact)) {
    seen.add(compact)
    yield base64UrlToBytes(compact)
  }
  const bare = compact.replace(/-/g, "")
  const missing = RAW_CHARS - bare.length
  if (!/^[A-Za-z0-9_]+$/.test(bare) || missing < 0 || missing > LEGACY_MAX_MISSING_DASHES) return
  for (const raw of withDashesInserted(bare, missing)) {
    if (seen.has(raw) || !RAW_LAST_CHARS.has(raw[raw.length - 1])) continue
    seen.add(raw)
    yield base64UrlToBytes(raw)
  }
}
