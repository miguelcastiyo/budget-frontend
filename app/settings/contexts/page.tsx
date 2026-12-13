"use client"

import { useMemo } from "react"
import { TaxonomyPage, type TaxonomyPageConfig } from "@/app/settings/_components/taxonomy-page"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { CONTEXT_ICON_OPTIONS, getContextIcon, getContextIconByKey } from "@/lib/tag-icons"

export default function ContextsSettingsPage() {
  const authority = useFinancialAuthority()
  const config = useMemo<TaxonomyPageConfig>(() => ({
    kind: "context",
    title: "Contexts",
    intro: "Trips, events and projects that cut across tags.",
    noun: "context",
    placeholder: "Context name",
    caption: () => "Most recent first. A context is optional on a transaction.",
    icon: (name, iconKey) => getContextIcon(name, iconKey),
    picker: {
      options: CONTEXT_ICON_OPTIONS,
      resolver: getContextIcon,
      entityLabel: "Context",
      columns: 6,
      // Older contexts may hold keys from the previous palette; those read as Auto so a rename can always be saved.
      sanitize: (key) => (key && getContextIconByKey(key) ? key : ""),
    },
    load: async () => (await authority.getContexts()).items,
    create: (input) => authority.createContext(input),
    update: (id, input) => authority.updateContext(id, input),
  }), [authority])
  return <TaxonomyPage config={config} />
}
