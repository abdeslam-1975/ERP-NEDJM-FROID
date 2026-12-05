"use server";

import { listMissionContractHints } from "@/lib/actions/hr-contracts";
import type { CatalogItem } from "@/lib/actions/hr-catalogs";
import { listHrEmployeeFields, listHrEmployeeRows, type HrEmployeeField, type HrEmployeeRow } from "@/lib/actions/hr-employees";
import { getHrFicheSettings } from "@/lib/actions/hr-fiche";
import { loadHrLookups } from "@/lib/actions/hr-lookups";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import { mergeAffectationCatalog } from "@/lib/hr/affectation-options";
import { DEFAULT_FICHE_SETTINGS, type HrFicheSettings } from "@/lib/hr/fiche-settings";
import type { MissionContractHint } from "@/lib/hr/mission-order";

export type DocumentExtras = {
  employees: HrEmployeeRow[];
  sites: { id: string; name_fr: string }[];
  catalogs: CatalogItem[];
  contracts: MissionContractHint[];
  letterheadUrl: string | null;
  employeeFields: HrEmployeeField[];
  ficheCatalogs: CatalogItem[];
  ficheSettings: HrFicheSettings;
  allowPastMissions: boolean;
};

/** People, sites and completion used by a dialog. The register itself does not wait for this. */
export async function loadDocumentExtras(tab: "fiches" | "missions" | "conges"): Promise<DocumentExtras> {
  const [employees, lookups, hints, fiche, fields, workspace] = await Promise.all([
    listHrEmployeeRows(
      tab === "fiches" ? { withCompletion: true, completedOnly: true } : { picker: true },
    ),
    loadHrLookups(),
    tab === "fiches" ? Promise.resolve({ ok: true as const, data: [] as MissionContractHint[] }) : listMissionContractHints(),
    getHrFicheSettings(),
    listHrEmployeeFields(),
    tab === "missions" ? getWorkspaceProfile() : Promise.resolve(null),
  ]);
  const catalogs = lookups.catalogs ?? [];
  const sites = lookups.sites ?? [];
  return {
    employees: employees.ok ? employees.data : [],
    sites,
    catalogs,
    contracts: hints.ok ? hints.data : [],
    letterheadUrl: fiche.ok ? fiche.data.letterhead_url : null,
    employeeFields: fields.ok ? fields.data : [],
    ficheCatalogs: mergeAffectationCatalog(catalogs, sites),
    ficheSettings: fiche.ok ? fiche.data : DEFAULT_FICHE_SETTINGS,
    allowPastMissions: workspace?.isSuperAdmin === true,
  };
}
