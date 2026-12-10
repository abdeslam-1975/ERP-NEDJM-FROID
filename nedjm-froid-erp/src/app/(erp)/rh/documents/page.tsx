import { DocumentsFrame } from "@/app/(erp)/rh/documents/documents-frame";
import { loadDocumentScreen } from "@/lib/hr/document-screen";
import { documentPath, isDocumentsTab } from "@/lib/hr/document-tabs";
import { redirect } from "next/navigation";

/** Saving a fiche also prints its PDF. The default limit cuts the request off. */
export const maxDuration = 180;

/** The register opens here. A redirect would leave the page blank for a second round trip. */
export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ onglet?: string; nouveau?: string; titre?: string; year?: string; month?: string }>;
}) {
  const sp = await searchParams;
  if (sp.onglet && isDocumentsTab(sp.onglet) && sp.onglet !== "missions") {
    redirect(documentPath(sp.onglet, { nouveau: sp.nouveau, titre: sp.titre, year: sp.year, month: sp.month }));
  }
  const data = await loadDocumentScreen("missions");
  return <DocumentsFrame data={data} nouveau={sp.nouveau} titre={sp.titre} />;
}
