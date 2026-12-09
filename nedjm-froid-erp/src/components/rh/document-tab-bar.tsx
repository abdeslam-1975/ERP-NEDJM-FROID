"use client";

import { useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CalendarCheck, ClipboardList, FilePenLine, FileStack, Plane, Receipt, Table2, type LucideIcon } from "lucide-react";
import { useUiLayout } from "@/components/layout/ui-layout-context";
import { DocumentLotWindow } from "@/components/rh/document-lot-window";
import { DocumentTypeCards } from "@/components/rh/document-type-cards";
import { documentPath, type DocumentsTab } from "@/lib/hr/document-tabs";
import type { DocumentCounts } from "@/lib/hr/document-screen";
import { itemKey } from "@/lib/ui/registry";
import { isKeyHidden } from "@/lib/ui/resolve";

const CARDS: Array<{
  tab: DocumentsTab;
  title: string;
  icon: LucideIcon;
  color: string;
  singular?: string;
  plural?: string;
  summary?: string;
}> = [
  { tab: "fiches", title: "Fiche de renseignements", icon: ClipboardList, color: "#6366f1", singular: "fiche", plural: "fiches" },
  { tab: "contrats", title: "Contrat de travail", icon: FilePenLine, color: "#14b8a6", singular: "contrat", plural: "contrats" },
  { tab: "missions", title: "Ordre de mission", icon: Plane, color: "#0ea5e9", singular: "ordre", plural: "ordres" },
  { tab: "conges", title: "Titre de congé", icon: CalendarCheck, color: "#22a06b", singular: "titre", plural: "titres" },
  { tab: "bulletins", title: "Bulletin de paie", icon: Receipt, color: "#f59e0b", summary: "Par période de paie" },
  { tab: "autres", title: "Autres documents", icon: FileStack, color: "#8b5cf6", singular: "document", plural: "documents" },
];

function countLabel(count: number | null, singular: string, plural: string) {
  if (count === null) return "—";
  if (count === 0) return `Aucun ${singular}`;
  return `${count.toLocaleString("fr-FR")} ${count > 1 ? plural : singular}`;
}

function cardHref(tab: DocumentsTab) {
  return tab === "missions" ? documentPath("missions", { nouveau: "om" }) : documentPath(tab);
}

/** Document cards stay in the layout. The pressed card is selected before the register arrives. */
export function DocumentTabBar({ counts }: { counts: DocumentCounts }) {
  const pathname = usePathname();
  const router = useRouter();
  const warmed = useRef(new Set<string>());
  const layout = useUiLayout();
  const [pressed, setPressed] = useState<DocumentsTab | null>(null);
  const [lotOpen, setLotOpen] = useState(false);
  const routeTab =
    CARDS.find((card) => pathname === `/rh/documents/${card.tab}` || pathname.startsWith(`/rh/documents/${card.tab}/`))?.tab ??
    (pathname === "/rh/documents" ? "missions" : null);
  const selected = pressed && pressed !== routeTab ? pressed : routeTab;

  const cards = CARDS.filter((card) => !isKeyHidden(layout, itemKey("hr_documents", card.tab))).map((card) => {
    const count = card.summary ? null : counts[card.tab];
    const singular = card.singular ?? "document";
    const plural = card.plural ?? "documents";
    return {
    key: card.tab,
    title: card.title,
    icon: card.icon,
    color: card.color,
    summary: card.summary ?? countLabel(count, singular, plural),
    count,
    unit: count === 1 ? singular : plural,
    href: cardHref(card.tab),
    prefetch: false,
    selected: selected === card.tab,
    onPointerDown: () => setPressed(card.tab),
    onPointerEnter: () => {
      const href = cardHref(card.tab);
      if (warmed.current.has(href)) return;
      warmed.current.add(href);
      router.prefetch(href, { kind: "full" as never });
    },
  };
  });
  return (
    <>
      <DocumentTypeCards
        cards={[
          ...cards,
          {
            key: "lot",
            title: "Préparation groupée",
            icon: Table2,
            color: "#e11d48",
            summary: "Plusieurs documents",
            selected: lotOpen,
            onSelect: () => setLotOpen(true),
          },
        ]}
      />
      <DocumentLotWindow open={lotOpen} onClose={() => setLotOpen(false)} />
    </>
  );
}
