"use client"

import { useMemo } from "react"
import { CreditCard } from "lucide-react"
import { TaxonomyPage, type TaxonomyPageConfig } from "@/app/settings/_components/taxonomy-page"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { sortCards } from "@/lib/cards"
import type { Card } from "@/lib/domain/financial/app-types"

export default function CardsSettingsPage() {
  const authority = useFinancialAuthority()
  const config = useMemo<TaxonomyPageConfig>(() => ({
    kind: "card",
    title: "Cards",
    intro: "Which card paid. The default comes first when you pick one.",
    noun: "card",
    placeholder: "Card name (e.g., Chase Sapphire)",
    icon: () => CreditCard,
    load: () => authority.getCards(),
    create: ({ name }) => authority.createCard({ name }),
    update: (id, { name }) => authority.updateCard(id, { name }),
    setDefault: async (id, isDefault) => {
      await authority.updateCard(id, { is_favorite: isDefault })
      return authority.getCards()
    },
    order: (items) => sortCards(items.map((item) => ({ ...item, is_favorite: item.is_favorite === true })) as Card[]),
  }), [authority])
  return <TaxonomyPage config={config} />
}
