import { DocumentsFrame } from "@/app/(erp)/rh/documents/documents-frame";
import { loadDocumentScreen } from "@/lib/hr/document-screen";

export const dynamic = "force-dynamic";
/** Saving a fiche also prints its PDF. The default limit cuts the request off. */
export const maxDuration = 180;

export default async function MissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ nouveau?: string }>;
}) {
  const sp = await searchParams;
  const data = await loadDocumentScreen("missions");
  return <DocumentsFrame data={data} nouveau={sp.nouveau} />;
}
