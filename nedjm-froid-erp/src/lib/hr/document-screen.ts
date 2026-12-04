import { cache } from "react";
import { getHrCompanyProfile } from "@/lib/actions/hr-company";
import { listMissionContractHints } from "@/lib/actions/hr-contracts";
import { listCustomDocDefs, listIssuedCustomDocs } from "@/lib/actions/hr-custom-docs";
import { listHrCorrespondences, listHrFiles } from "@/lib/actions/hr-documents";
import { listHrEmployeeFields, listHrEmployeeRows } from "@/lib/actions/hr-employees";
import { getHrFicheSettings } from "@/lib/actions/hr-fiche";
import { loadHrLookups } from "@/lib/actions/hr-lookups";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import type { CatalogItem } from "@/lib/actions/hr-catalogs";
import type { HrCorrespondenceRow, HrFileRow } from "@/lib/actions/hr-documents";
import type { CustomDocRow, IssuedCustomDoc } from "@/lib/actions/hr-custom-docs";
import type { HrEmployeeField, HrEmployeeRow } from "@/lib/actions/hr-employees";
import { EMPTY_COMPANY_PROFILE, type HrCompanyProfile } from "@/lib/hr/company-profile";
import { DEFAULT_FICHE_SETTINGS, type HrFicheSettings } from "@/lib/hr/fiche-settings";
import { mergeAffectationCatalog } from "@/lib/hr/affectation-options";
import type { MissionContractHint } from "@/lib/hr/mission-order";
import { createClient } from "@/lib/supabase/server";
import { type DocumentsTab, isDocumentsTab } from "@/lib/hr/document-tabs";

export type DocumentCounts = Record<DocumentsTab, number | null>;

export type DocumentScreenData = {
  tab: DocumentsTab;
  counts: DocumentCounts;
  files: HrFileRow[];
  correspondences: HrCorrespondenceRow[];
  employees: HrEmployeeRow[];
  sites: { id: string; name_fr: string }[];
  catalogs: CatalogItem[];
  contracts: MissionContractHint[];
  company: HrCompanyProfile;
  letterheadUrl: string | null;
  employeeFields: HrEmployeeField[];
  ficheCatalogs: CatalogItem[];
  ficheSettings: HrFicheSettings;
  customDefs: CustomDocRow[];
  issued: IssuedCustomDoc[];
  customError?: string;
  allowPastMissions: boolean;
  loadError?: string;
};

async function headCount(
  query: PromiseLike<{ count: number | null; error: { message: string } | null }>,
): Promise<number | null> {
  const { count, error } = await query;
  if (error) return null;
  return count ?? 0;
}

export const loadDocumentCounts = cache(async function loadDocumentCounts(): Promise<DocumentCounts> {
  const supabase = await createClient();
  const [fiches, contrats, missions, conges, autres] = await Promise.all([
    headCount(
      supabase.from("hr_employees").select("id", { count: "exact", head: true }).not("fiche_done_at", "is", null),
    ),
    headCount(supabase.from("hr_contracts").select("id", { count: "exact", head: true })),
    headCount(
      supabase.from("hr_correspondences").select("id", { count: "exact", head: true }).eq("type_code", "OM"),
    ),
    headCount(
      supabase.from("hr_correspondences").select("id", { count: "exact", head: true }).eq("type_code", "LEAVE"),
    ),
    headCount(supabase.from("hr_doc_issued").select("id", { count: "exact", head: true }).eq("status", "ISSUED")),
  ]);
  return { fiches, contrats, missions, conges, bulletins: null, autres };
});

/** One document register: its own rows, plus the counts shown on the other cards. */
export async function loadDocumentScreen(tab: DocumentsTab): Promise<DocumentScreenData> {
  const counts = await loadDocumentCounts();
  const needsPeople = tab === "fiches" || tab === "missions" || tab === "conges" || tab === "autres";
  const needsLookups = tab === "fiches" || tab === "missions" || tab === "conges" || tab === "autres";
  const needsContracts = tab === "missions" || tab === "conges";
  const needsCompany = tab === "missions" || tab === "conges";
  const needsFiche = tab === "fiches" || tab === "missions";

  const [files, correspondences, employees, lookups, hints, company, fiche, fields, customDefs, issued, workspace] =
    await Promise.all([
      tab === "fiches" ? listHrFiles("FICHE_RENSEIGNEMENTS") : Promise.resolve({ ok: true as const, data: [] }),
      tab === "missions"
        ? listHrCorrespondences("OM")
        : tab === "conges"
          ? listHrCorrespondences("LEAVE")
          : Promise.resolve({ ok: true as const, data: [] }),
      needsPeople
        ? listHrEmployeeRows(
            tab === "fiches"
              ? { withCompletion: true, completedOnly: true }
              : { picker: true },
          )
        : Promise.resolve({ ok: true as const, data: [] as HrEmployeeRow[] }),
      needsLookups ? loadHrLookups() : Promise.resolve(null),
      needsContracts ? listMissionContractHints() : Promise.resolve({ ok: true as const, data: [] }),
      needsCompany ? getHrCompanyProfile() : Promise.resolve(null),
      needsFiche ? getHrFicheSettings() : Promise.resolve(null),
      tab === "fiches" ? listHrEmployeeFields() : Promise.resolve({ ok: true as const, data: [] as HrEmployeeField[] }),
      tab === "autres" ? listCustomDocDefs() : Promise.resolve(null),
      tab === "autres" ? listIssuedCustomDocs() : Promise.resolve({ ok: true as const, data: [] as IssuedCustomDoc[] }),
      tab === "missions" ? getWorkspaceProfile() : Promise.resolve(null),
    ]);

  const catalogs = lookups?.catalogs ?? [];
  const sites = lookups?.sites ?? [];
  const errors = [
    !files.ok ? files.error : undefined,
    !correspondences.ok ? correspondences.error : undefined,
    !employees.ok ? employees.error : undefined,
    lookups?.error,
    !hints.ok ? hints.error : undefined,
    company && !company.ok ? company.error : undefined,
    fiche && !fiche.ok ? fiche.error : undefined,
    !fields.ok ? fields.error : undefined,
  ].filter((item): item is string => Boolean(item));

  const customError =
    tab === "autres"
      ? (!customDefs || !customDefs.ok ? customDefs?.error : undefined) || (!issued.ok ? issued.error : undefined)
      : undefined;

  return {
    tab,
    counts,
    files: files.ok ? files.data : [],
    correspondences: correspondences.ok ? correspondences.data : [],
    employees: employees.ok ? employees.data : [],
    sites,
    catalogs,
    contracts: hints.ok ? hints.data : [],
    company: company && company.ok ? company.data.profile : EMPTY_COMPANY_PROFILE,
    letterheadUrl: fiche && fiche.ok ? fiche.data.letterhead_url : null,
    employeeFields: fields.ok ? fields.data : [],
    ficheCatalogs: mergeAffectationCatalog(catalogs, sites),
    ficheSettings: fiche && fiche.ok ? fiche.data : DEFAULT_FICHE_SETTINGS,
    customDefs:
      customDefs && customDefs.ok
        ? customDefs.data.defs.filter((def) => def.is_active && def.approved_version != null)
        : [],
    issued: issued.ok ? issued.data : [],
    customError,
    allowPastMissions: workspace?.isSuperAdmin === true,
    loadError: errors[0] || customError,
  };
}

export function parseDocumentTab(value: string | undefined): DocumentsTab | null {
  return isDocumentsTab(value) ? value : null;
}
