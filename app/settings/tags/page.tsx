"use client"

import { useMemo } from "react"
import { TaxonomyPage, type TaxonomyPageConfig } from "@/app/settings/_components/taxonomy-page"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { TAG_ICON_OPTIONS, getTagIcon } from "@/lib/tag-icons"

export default function TagsSettingsPage() {
  const authority = useFinancialAuthority()
  const config = useMemo<TaxonomyPageConfig>(() => ({
    kind: "tag",
    title: "Tags",
    intro: "What you spent on. Every transaction has one.",
    noun: "tag",
    placeholder: "Tag name",
    caption: (count) => `${count} ${count === 1 ? "tag" : "tags"} · A to Z. You can also make one while adding a transaction.`,
    icon: (name, iconKey) => getTagIcon(name, iconKey),
    picker: { options: TAG_ICON_OPTIONS, resolver: getTagIcon, columns: 7 },
    load: () => authority.getTags(),
    create: (input) => authority.createTag(input),
    update: (id, input) => authority.updateTag(id, input),
  }), [authority])
  return <TaxonomyPage config={config} />
}
