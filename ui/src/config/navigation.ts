import { type LinkProps, useMatchRoute } from "@tanstack/react-router";
import { FileCheck, Layers, type LucideIcon, MessagesSquare } from "lucide-react";

import { QuoteSheet } from "@/components/icons/quote-sheet";

export type SectionId = "products" | "quotes" | "negotiations" | "orders";

export interface ComingSoonCopy {
  description: string;
  heading: string;
  body: string;
  milestone: string;
}

export interface NavSection {
  id: SectionId;
  label: string;
  to: Extract<LinkProps["to"], `/$brandSlug/${string}`>;
  icon: LucideIcon;
  ai?: boolean;
  comingSoon?: ComingSoonCopy;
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
    comingSoon: {
      description: "Supplier quotes uploaded by your team",
      heading: "Quotes aren’t available yet",
      body: "Upload a supplier’s XLSX quote, review the extracted line items and match them to your catalog before negotiating.",
      milestone: "Planned for V2 · Quotation Upload & Extraction",
    },
  },
  {
    id: "negotiations",
    label: "Negotiations",
    to: "/$brandSlug/negotiations",
    icon: MessagesSquare,
    ai: true,
    comingSoon: {
      description: "Brand agent negotiations with your suppliers",
      heading: "Negotiations aren’t available yet",
      body: "The brand agent will use a confirmed quote as its baseline, negotiate with each supplier agent and explain which offer it recommends.",
      milestone: "Planned for V4 · AI Negotiation Engine",
    },
  },
  {
    id: "orders",
    label: "Orders",
    to: "/$brandSlug/orders",
    icon: FileCheck,
    comingSoon: {
      description: "Purchase orders your brand has issued",
      heading: "Orders aren’t available yet",
      body: "Convert a winning negotiation into a purchase order and track every order your brand has issued, with its status and source negotiation.",
      milestone: "Planned for V6 · Purchase Order Management",
    },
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
