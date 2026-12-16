import { createElement } from "react"
import { getTagIcon } from "@/lib/tag-icons"

/** A tag's icon: its chosen icon, else one matched from its name (see `getTagIcon`). */
export function TagIcon({ name, iconKey, className }: { name: string; iconKey?: string | null; className?: string }) {
  return createElement(getTagIcon(name, iconKey), { className })
}
