"use server";

import type { CatalogItem } from "@/lib/actions/hr-catalogs";
import { listOpenClientContracts, type OpenClientContract } from "@/lib/actions/hr-contracts";
import { listContractComplianceOptions, type ContractComplianceOptions } from "@/lib/actions/hr-compliance";
import { listHrEmployeeRows, type HrEmployeeRow } from "@/lib/actions/hr-employees";
import { listAgencies } from "@/lib/actions/hr-interim";
import { loadHrLookups } from "@/lib/actions/hr-lookups";
import { listPostes, type PosteRow } from "@/lib/actions/hr-postes";
import { listSalaryAssignments, listSalaryRubriques, type SalaryAssignment, type SalaryRubrique } from "@/lib/actions/hr-salary";
import { getComplianceAccess } from "@/lib/auth/compliance-access";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import { listContractArchives } from "@/lib/hr/contract-archive";

export type ContractEditorData = {
  employees: HrEmployeeRow[];
  sites: { id: string; name_fr: string; is_active: boolean }[];
  activities: { id: string; code: string; label_fr: string }[];
  catalogs: CatalogItem[];
  rubriques: SalaryRubrique[];
  assignments: SalaryAssignment[];
  complianceOptions: ContractComplianceOptions;
  canEditCompliance: boolean;
  postes: PosteRow[];
  agencies: { id: string; label: string; default_daily_rate: number }[];
  contractArchives: Record<string, { url: string; note: string }>;
  clientContracts: OpenClientContract[];
  isSuperAdmin: boolean;
  error?: string;
};

/** Form data for creating or editing a contract. The register table does not wait for it. */
export async function loadContractEditor(): Promise<ContractEditorData> {
  const [employees, lookups, rubriques, assignments, postes, agencies, complianceOptions, compliance, archives, clientContracts, workspace] =
    await Promise.all([
      listHrEmployeeRows({ picker: true }),
      loadHrLookups(),
      listSalaryRubriques(),
      listSalaryAssignments(),
      listPostes(),
      listAgencies(),
      listContractComplianceOptions(),
      getComplianceAccess(),
      listContractArchives(),
      listOpenClientContracts(),
      getWorkspaceProfile(),
    ]);
  return {
    employees: employees.ok ? employees.data : [],
    sites: lookups.sites,
    activities: lookups.activities,
    catalogs: lookups.catalogs,
    rubriques: rubriques.ok ? rubriques.data : [],
    assignments: assignments.ok ? assignments.data : [],
    complianceOptions: complianceOptions.ok
      ? complianceOptions.data
      : {
          regimes: [],
          zones: [],
          bareme_pcts: [],
          lissage_max: {},
          cacobatph: { conges_employer_pct: 0, intemperies_employee_pct: 0, intemperies_employer_pct: 0 },
          activity_cacobatph: {},
          site_zone: {},
          employee_social_profile: {},
        },
    canEditCompliance: compliance.canWrite,
    postes: postes.ok ? postes.data : [],
    agencies: (agencies.ok ? agencies.data : [])
      .filter((agency) => agency.is_active)
      .map((agency) => ({ id: agency.id, label: `${agency.code} · ${agency.name}`, default_daily_rate: agency.default_daily_rate })),
    contractArchives: archives,
    clientContracts: clientContracts.ok ? clientContracts.data : [],
    isSuperAdmin: workspace?.isSuperAdmin ?? false,
    error:
      (!employees.ok && employees.error) ||
      lookups.error ||
      (!rubriques.ok && rubriques.error) ||
      (!complianceOptions.ok && complianceOptions.error) ||
      undefined,
  };
}
