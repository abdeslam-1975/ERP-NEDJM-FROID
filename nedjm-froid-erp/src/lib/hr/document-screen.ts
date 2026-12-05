import { cache } from "react";
import { getHrCompanyProfile } from "@/lib/actions/hr-company";
import { listCustomDocDefs, listIssuedCustomDocs } from "@/lib/actions/hr-custom-docs";
import { listHrCorrespondences, listHrFiles } from "@/lib/actions/hr-documents";
import { listHrEmployeeRows } from "@/lib/actions/hr-employees";
import { loadHrLookups } from "@/lib/actions/hr-lookups";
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
  // The table waits only on its own rows. Dialog data (people, sites, completion) follows in the browser.
  const needsPeople = tab === "fiches" || tab === "autres";
  const needsCompany = tab === "missions" || tab === "conges";

  const [files, correspondences, employees, lookups, company, customDefs, issued] = await Promise.all([
    tab === "fiches" ? listHrFiles("FICHE_RENSEIGNEMENTS") : Promise.resolve({ ok: true as const, data: [] as HrFileRow[] }),
    tab === "missions"
      ? listHrCorrespondences("OM")
      : tab === "conges"
        ? listHrCorrespondences("LEAVE")
        : Promise.resolve({ ok: true as const, data: [] as HrCorrespondenceRow[] }),
    needsPeople
      ? listHrEmployeeRows(tab === "fiches" ? { completedOnly: true } : { picker: true })
      : Promise.resolve({ ok: true as const, data: [] as HrEmployeeRow[] }),
    tab === "autres" ? loadHrLookups() : Promise.resolve(null),
    needsCompany ? getHrCompanyProfile() : Promise.resolve(null),
    tab === "autres" ? listCustomDocDefs() : Promise.resolve(null),
    tab === "autres" ? listIssuedCustomDocs() : Promise.resolve({ ok: true as const, data: [] as IssuedCustomDoc[] }),
  ]);

  const catalogs = lookups?.catalogs ?? [];
  const sites = lookups?.sites ?? [];
  const errors = [
    !files.ok ? files.error : undefined,
    !correspondences.ok ? correspondences.error : undefined,
    !employees.ok ? employees.error : undefined,
    lookups?.error,
    company && !company.ok ? company.error : undefined,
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
    contracts: [],
    company: company && company.ok ? company.data.profile : EMPTY_COMPANY_PROFILE,
    letterheadUrl: null,
    employeeFields: [],
    ficheCatalogs: mergeAffectationCatalog(catalogs, sites),
    ficheSettings: DEFAULT_FICHE_SETTINGS,
    customDefs:
      customDefs && customDefs.ok
        ? customDefs.data.defs.filter((def) => def.is_active && def.approved_version != null)
        : [],
    issued: issued.ok ? issued.data : [],
    customError,
    allowPastMissions: false,
    loadError: errors[0] || customError,
  };
}

export function parseDocumentTab(value: string | undefined): DocumentsTab | null {
  return isDocumentsTab(value) ? value : null;
}
