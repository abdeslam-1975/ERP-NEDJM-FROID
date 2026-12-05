import { DocumentsFrame } from "@/app/(erp)/rh/documents/documents-frame";
import { loadDocumentScreen } from "@/lib/hr/document-screen";

export const dynamic = "force-dynamic";

export default async function CongesPage({
  searchParams,
}: {
  searchParams: Promise<{ titre?: string }>;
}) {
  const sp = await searchParams;
  const data = await loadDocumentScreen("conges");
  return <DocumentsFrame data={data} titre={sp.titre} />;
}
