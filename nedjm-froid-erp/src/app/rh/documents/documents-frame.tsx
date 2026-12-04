import { DocumentsManager } from "@/components/rh/documents-manager";
import type { DocumentScreenData } from "@/lib/hr/document-screen";
import type { DocumentsTab } from "@/lib/hr/document-tabs";
import type { ReactNode } from "react";

/** The register of one document. The shell and the cards live in the layouts above. */
export function DocumentsFrame({
  data,
  nouveau,
  titre,
  register = null,
  customRegister = null,
}: {
  data: DocumentScreenData;
  nouveau?: string;
  titre?: string;
  register?: ReactNode;
  customRegister?: ReactNode;
}) {
  const tab: DocumentsTab = data.tab;
  return (
    <DocumentsManager
      key={`${tab}:${titre ?? ""}:${nouveau ?? ""}`}
      initialTab={tab}
      register={register}
      customRegister={customRegister}
      openTitleId={tab === "conges" ? titre : undefined}
      files={data.files}
      correspondences={data.correspondences}
      employees={data.employees}
      sites={data.sites}
      catalogs={data.catalogs}
      contracts={data.contracts}
      company={data.company}
      letterheadUrl={data.letterheadUrl}
      employeeFields={data.employeeFields}
      ficheCatalogs={data.ficheCatalogs}
      ficheSettings={data.ficheSettings}
      openMission={tab === "missions" && nouveau === "om"}
      allowPastMissions={data.allowPastMissions}
      loadError={data.loadError}
    />
  );
}
