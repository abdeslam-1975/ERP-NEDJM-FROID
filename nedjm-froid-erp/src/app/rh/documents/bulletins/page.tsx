import { DocumentsFrame } from "@/app/rh/documents/documents-frame";
import { BulletinsRegister } from "@/components/rh/bulletins-register";
import { loadDocumentScreen } from "@/lib/hr/document-screen";

export const dynamic = "force-dynamic";

export default async function BulletinsPage() {
  const data = await loadDocumentScreen("bulletins");
  return <DocumentsFrame data={data} register={<BulletinsRegister />} />;
}
