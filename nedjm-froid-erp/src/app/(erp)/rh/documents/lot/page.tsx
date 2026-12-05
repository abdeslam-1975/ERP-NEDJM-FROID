import { DocumentLotSheet } from "@/components/rh/document-lot-sheet";
import { listHrContracts } from "@/lib/actions/hr-contracts";
import { listHrEmployeeRows } from "@/lib/actions/hr-employees";
import { loadHrLookups } from "@/lib/actions/hr-lookups";
import { activeOptions, leaveKindOptions } from "@/lib/hr/hr-lists";
import { todayIsoAlgiers } from "@/lib/hr/mission-order";

export const dynamic = "force-dynamic";

export default async function DocumentLotPage() {
  const [employees, contracts, lookups] = await Promise.all([listHrEmployeeRows(), listHrContracts(), loadHrLookups()]);
  const loadError = (!employees.ok && employees.error) || (!contracts.ok && contracts.error) || lookups.error || undefined;
  const kinds = activeOptions(leaveKindOptions(lookups.catalogs));
  return (
    <DocumentLotSheet
      today={todayIsoAlgiers()}
      loadError={loadError}
      employees={
        employees.ok
          ? employees.data.map((emp) => ({
              id: emp.id,
              matricule: emp.matricule,
              last_name: emp.last_name,
              first_name: emp.first_name,
              last_name_ar: emp.last_name_ar,
              first_name_ar: emp.first_name_ar,
              fiche: Boolean(emp.fiche_done_at),
            }))
          : []
      }
      contracts={
        contracts.ok
          ? contracts.data.map((contract) => ({
              id: contract.id,
              employee_id: contract.employee_id,
              contract_number: contract.contract_number,
              start_date: String(contract.start_date).slice(0, 10),
              end_date: contract.end_date ? String(contract.end_date).slice(0, 10) : null,
              status: contract.status,
              affectation_principale: contract.affectation_principale,
              poste_fr: contract.poste_fr,
              salaire_base_monthly: contract.salaire_base_monthly,
              salaire_net_ref_monthly: contract.salaire_net_ref_monthly,
              site_name: contract.site_name,
            }))
          : []
      }
      sites={lookups.sites.map((site) => ({ id: site.id, name_fr: site.name_fr }))}
      leaveKinds={kinds.map((kind) => ({ code: kind.code, fr: kind.fr, ar: kind.ar }))}
    />
  );
}
