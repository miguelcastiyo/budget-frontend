/**
 * The recovery kit: one page with the recovery key, who it belongs to and how
 * to use it. Built here as a plain PDF (text in the standard Helvetica and
 * Courier fonts, which every PDF reader has), so it needs no library and
 * nothing leaves the device.
 */

export const RECOVERY_KIT_FILENAME = "Budget recovery kit.pdf"

export interface RecoveryKitDetails {
  /** The recovery key as shown: groups of 4 joined by "-". */
  recoveryKey: string
  email: string
  /** Already formatted, for example "Dec 23, 2026". */
  date: string
}

/** The kit's words, shared by the PDF and the printed page. */
export const RECOVERY_KIT_TEXT = {
  title: "Budget recovery kit",
  keyLabel: "Recovery key",
  use: "You only need this to open your budget on a new device, or if you can't unlock it the usual way.",
  how: "To use it, choose Use Vault passphrase on the lock screen, then Forgot passphrase? Use your recovery code.",
  keep: "Keep this private. You can make a new kit anytime in Settings > Privacy & Vault; the old one then stops working.",
} as const

/** The key's groups in rows of 4, as the kit shows them. */
export function recoveryKeyRows(recoveryKey: string): string[][] {
  const groups = recoveryKey.split("-").filter(Boolean)
  const rows: string[][] = []
  for (let index = 0; index < groups.length; index += 4) rows.push(groups.slice(index, index + 4))
  return rows
}

/** PDF string literal: printable ASCII only, with the three special characters escaped. */
function pdfText(text: string): string {
  const ascii = text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[·•]/g, "-").replace(/[^\x20-\x7e]/g, "?")
  return `(${ascii.replace(/[\\()]/g, (character) => `\\${character}`)})`
}

/** Breaks text into lines of at most `width` characters, at spaces. */
function wrap(text: string, width: number): string[] {
  const lines: string[] = []
  let line = ""
  for (const word of text.split(" ")) {
    if (line && line.length + 1 + word.length > width) { lines.push(line); line = word }
    else line = line ? `${line} ${word}` : word
  }
  if (line) lines.push(line)
  return lines
}

export function buildRecoveryKitPdf(details: RecoveryKitDetails): Uint8Array {
  const left = 72
  const ops: string[] = []
  const text = (font: string, size: number, x: number, y: number, value: string) => ops.push(`BT /${font} ${size} Tf ${x} ${y} Td ${pdfText(value)} Tj ET`)

  // A green band across the top, as on the screen.
  ops.push("0.408 0.478 0.365 rg 0 774 612 18 re f 0 0 0 rg")
  text("F2", 24, left, 712, RECOVERY_KIT_TEXT.title)
  ops.push("0.43 0.43 0.40 rg")
  text("F1", 11, left, 692, `${details.email} - ${details.date}`)
  text("F2", 11, left, 648, RECOVERY_KIT_TEXT.keyLabel)
  ops.push("0 0 0 rg")
  let y = 618
  for (const row of recoveryKeyRows(details.recoveryKey)) {
    text("F3", 22, left, y, row.join("  "))
    y -= 34
  }
  y -= 16
  for (const paragraph of [RECOVERY_KIT_TEXT.use, RECOVERY_KIT_TEXT.how, RECOVERY_KIT_TEXT.keep]) {
    for (const line of wrap(paragraph, 88)) { text("F1", 11, left, y, line); y -= 16 }
    y -= 8
  }
  const content = ops.join("\n")

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Title ${pdfText(RECOVERY_KIT_TEXT.title)} /Producer (Budget) >>`,
  ]
  // Everything above is ASCII, so string lengths are byte offsets.
  let pdf = "%PDF-1.4\n"
  const offsets: number[] = []
  objects.forEach((body, index) => {
    offsets.push(pdf.length)
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new TextEncoder().encode(pdf)
}
