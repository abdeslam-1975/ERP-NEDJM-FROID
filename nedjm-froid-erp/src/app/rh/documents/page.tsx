import { redirect } from "next/navigation";
import { documentPath, isDocumentsTab } from "@/lib/hr/document-tabs";

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ onglet?: string; nouveau?: string; titre?: string; year?: string; month?: string }>;
}) {
  const sp = await searchParams;
  const tab = isDocumentsTab(sp.onglet) ? sp.onglet : "missions";
  redirect(documentPath(tab, { nouveau: sp.nouveau, titre: sp.titre, year: sp.year, month: sp.month }));
}
