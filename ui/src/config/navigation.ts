import { type LinkProps, useMatchRoute } from "@tanstack/react-router";
import { FileCheck, Layers, type LucideIcon, MessagesSquare } from "lucide-react";

import { QuoteSheet } from "@/components/icons/quote-sheet";

export type SectionId = "products" | "quotes" | "negotiations" | "orders";

export interface NavSection {
  id: SectionId;
  label: string;
  to: Extract<LinkProps["to"], `/$brandSlug/${string}`>;
  icon: LucideIcon;
  ai?: boolean;
}

export const navSections: readonly NavSection[] = [
  {
    id: "products",
    label: "Products",
    to: "/$brandSlug/products",
    icon: Layers,
  },
  {
    id: "quotes",
    label: "Quotes",
    to: "/$brandSlug/quotes",
    icon: QuoteSheet,
  },
  {
    id: "negotiations",
    label: "Negotiations",
    to: "/$brandSlug/negotiations",
    icon: MessagesSquare,
    ai: true,
  },
  {
    id: "orders",
    label: "Orders",
    to: "/$brandSlug/orders",
    icon: FileCheck,
  },
];

export function getNavSection(id: SectionId): NavSection {
  const section = navSections.find((candidate) => candidate.id === id);
  if (!section) {
    throw new Error(`Unknown navigation section: ${id}`);
  }
  return section;
}

export function useActiveSection(): NavSection | undefined {
  const matchRoute = useMatchRoute();
  return navSections.find((section) => matchRoute({ to: section.to, fuzzy: true }));
}
