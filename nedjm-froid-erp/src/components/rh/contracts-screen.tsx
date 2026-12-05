"use client";

import { useEffect, useState } from "react";
import { ContractsManager } from "@/components/rh/contracts-manager";
import { loadContractEditor, type ContractEditorData } from "@/lib/actions/hr-contract-editor";
import type { HrContractRow } from "@/lib/actions/hr-contracts";

const EMPTY_COMPLIANCE: ContractEditorData["complianceOptions"] = {
  regimes: [],
  zones: [],
  bareme_pcts: [],
  lissage_max: {},
  cacobatph: { conges_employer_pct: 0, intemperies_employee_pct: 0, intemperies_employer_pct: 0 },
  activity_cacobatph: {},
  site_zone: {},
  employee_social_profile: {},
};

/** The contract rows are already here. The form's lists arrive just after, without holding the table. */
export function ContractsScreen({ contracts, error }: { contracts: HrContractRow[]; error?: string }) {
  const [editor, setEditor] = useState<ContractEditorData | null>(null);

  useEffect(() => {
    let cancel = false;
    loadContractEditor().then((data) => {
      if (!cancel) setEditor(data);
    });
    return () => {
      cancel = true;
    };
  }, []);

  return (
    <ContractsManager
      initialContracts={contracts}
      employees={editor?.employees ?? []}
      sites={editor?.sites ?? []}
      activities={editor?.activities ?? []}
      catalogs={editor?.catalogs ?? []}
      rubriques={editor?.rubriques ?? []}
      assignments={editor?.assignments ?? []}
      complianceOptions={editor?.complianceOptions ?? EMPTY_COMPLIANCE}
      canEditCompliance={editor?.canEditCompliance ?? false}
      contractArchives={editor?.contractArchives ?? {}}
      postes={editor?.postes ?? []}
      clientContracts={editor?.clientContracts ?? []}
      agencies={editor?.agencies ?? []}
      isSuperAdmin={editor?.isSuperAdmin ?? false}
      loadError={error || editor?.error}
    />
  );
}
