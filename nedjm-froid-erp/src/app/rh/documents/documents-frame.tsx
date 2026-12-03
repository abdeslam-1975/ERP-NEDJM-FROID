import type { ReactNode } from "react";
import { DocumentsManager } from "@/components/rh/documents-manager";
import { RhShell } from "@/components/rh/rh-shell";
import { RhPage, RhPageHeader } from "@/components/rh/rh-ui";
import type { DocumentScreenData } from "@/lib/hr/document-screen";
import type { DocumentsTab } from "@/lib/hr/document-tabs";

/** Shared document shell. Each route passes only its own register. */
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
    <RhShell title="Documents RH">
      <RhPage>
        <RhPageHeader
          title="Documents"
          description="Chaque document reçoit une référence unique, jamais réutilisée."
        />
        <DocumentsManager
          key={`${tab}:${titre ?? ""}`}
          initialTab={tab}
          counts={data.counts}
          register={register}
          customRegister={customRegister}
          customCount={data.counts.autres}
          openTitleId={tab === "conges" ? titre : undefined}
          files={data.files}
          correspondences={data.correspondences}
          employees={data.employees}
          sites={data.sites}
          catalogs={data.catalogs}
          contracts={data.contracts}
          contractCount={data.counts.contrats}
          company={data.company}
          letterheadUrl={data.letterheadUrl}
          employeeFields={data.employeeFields}
          ficheCatalogs={data.ficheCatalogs}
          ficheSettings={data.ficheSettings}
          openMission={tab === "missions" && nouveau === "om"}
          allowPastMissions={data.allowPastMissions}
          loadError={data.loadError}
        />
      </RhPage>
    </RhShell>
  );
}
