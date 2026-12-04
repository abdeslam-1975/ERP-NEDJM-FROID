import { CustomDocsRegister } from "@/components/rh/custom-docs-register";
import { loadDocumentScreen } from "@/lib/hr/document-screen";

export const dynamic = "force-dynamic";

export default async function AutresPage() {
  const data = await loadDocumentScreen("autres");
  return (
    <CustomDocsRegister
      defs={data.customDefs}
      issued={data.issued}
      employees={data.employees}
      catalogs={data.catalogs}
      error={data.customError || data.loadError}
    />
  );
}
