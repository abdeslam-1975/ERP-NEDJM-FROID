import { DocumentsFrame } from "@/app/rh/documents/documents-frame";
import { ContractsRegister } from "@/components/rh/contracts-register";
import { loadDocumentScreen } from "@/lib/hr/document-screen";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

export default async function ContratsPage() {
  const data = await loadDocumentScreen("contrats");
  return <DocumentsFrame data={data} register={<ContractsRegister />} />;
}
