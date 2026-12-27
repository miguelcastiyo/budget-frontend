// Every tray (bottom sheet on mobile, centered modal on desktop) is built on ResponsiveDialogFrame in
// components/ui/responsive-dialog.tsx, so swipe-to-dismiss, the drag handle and iOS sizing live in one place.
const fs = require("node:fs")
const path = require("node:path")

const root = path.join(__dirname, "..")
const read = (file) => fs.readFileSync(path.join(root, file), "utf8")

function sourceFiles(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const relative = path.join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(relative)
    return /\.(ts|tsx)$/.test(entry.name) ? [relative] : []
  })
}

const frameFile = "components/ui/responsive-dialog.tsx"
const files = [...sourceFiles("app"), ...sourceFiles("components"), ...sourceFiles("hooks"), ...sourceFiles("lib")]
const sources = Object.fromEntries(files.map((file) => [file, read(file)]))
const filesMatching = (pattern, { exclude = [] } = {}) => files.filter((file) => !exclude.includes(file) && pattern.test(sources[file]))
const outsideUi = (file) => !file.startsWith(path.join("components", "ui") + path.sep)
const frame = sources[frameFile]
const detailSheet = sources["components/budget/transaction-detail-sheet.tsx"]

// The global error dialog is a centered alert on every screen size, not a tray.
const directDialogAllowlist = ["components/common/error-dialog.tsx"]

const checks = [
  ["only the shared frame wires swipe-to-dismiss", filesMatching(/useSwipeDismiss\(/, { exclude: ["hooks/use-swipe-dismiss.ts"] }).join() === frameFile],
  ["only the shared frame uses the mobile drawer classes", filesMatching(/mobileDrawer(Dialog|Handle)ClassName/, { exclude: ["lib/mobile-drawer.ts"] }).join() === frameFile],
  ["drag handles come from ResponsiveDialogHandle, so every handle can be dragged", filesMatching(/data-swipe-handle=/, { exclude: ["hooks/use-swipe-dismiss.ts"] }).join() === frameFile],
  ["screens build trays on the frame, not on DialogContent, SheetContent or AlertDialogContent", filesMatching(/<(DialogContent|SheetContent|AlertDialogContent)\b/).filter(outsideUi).filter((file) => !directDialogAllowlist.includes(file)).length === 0],
  ["the frame keeps the drag transform when a tray passes its own style", frame.includes("{ ...style, ...swipeStyle }")],
  ["the frame gives focus back to the button that opened the tray", /<DialogContent[\s\S]*?ref=\{contentRef\}[\s\S]*?onCloseAutoFocus=\{onCloseAutoFocus\}/.test(frame) && filesMatching(/useReturnFocus\(/, { exclude: ["hooks/use-return-focus.ts"] }).join() === frameFile],
  ["the frame blocks swipe dismissal while dismissal is disabled", frame.includes("open: open && !dismissDisabled")],
  ["ResponsiveDialog and ResponsiveConfirmDialog block swipe while closing is disabled", (frame.match(/dismissDisabled=\{closeDisabled\}/g) || []).length === 1 && read("components/ui/responsive-confirm-dialog.tsx").includes("dismissDisabled={closeDisabled}")],
  ["tray heights use dvh, never vh, so they fit the iOS visible viewport", filesMatching(/\[[^\]\s]*\b\d+vh\b[^\]\s]*\]/).length === 0],
  ["every tray's × is the shared TrayCloseButton", filesMatching(/<DialogClose\b/).join() === frameFile],
  ["ResponsiveDialog, ResponsiveConfirmDialog, the transaction editor and the context picker share TrayHeader", ["components/ui/responsive-confirm-dialog.tsx", "components/budget/transaction-editor-form.tsx", "components/budget/context-picker-sheet.tsx"].every((file) => sources[file].includes("<TrayHeader")) && /export function ResponsiveDialog\([\s\S]*<TrayHeader/.test(frame)],
  ["the detail tray keeps × on the right like every other tray", detailSheet.includes('<TrayCloseButton disabled={isDeleting} className="absolute -right-2.5')],
  ["tray titles are in sentence case (names like Vault, Quick Unlock and the categories aside)", sources["components/budget/transaction-editor-form.tsx"].includes('isEditMode ? "Edit transaction" : "New transaction"') && files.flatMap((file) => [...sources[file].matchAll(/\btitle=\{?"([^"]+)"/g)].map((match) => match[1])).every((title) => title.split(" ").slice(1).every((word) => !/^[A-Z][a-z]/.test(word) || ["Vault", "Quick", "Unlock", "Needs", "Wants", "Savings"].includes(word.replace(/\W+$/, ""))))],
  ["deleting a transaction confirms inside the detail sheet", detailSheet.includes("setConfirmingDeleteId(transaction.id)") && detailSheet.includes("Delete transaction") && !detailSheet.includes("AlertDialog")],
]

const failed = checks.filter(([, passed]) => !passed)
for (const [label] of failed) console.error(`Responsive tray contract failed: ${label}`)
if (failed.length) process.exit(1)
console.log(`Responsive tray contract passed: ${checks.length}/${checks.length} checks`)
