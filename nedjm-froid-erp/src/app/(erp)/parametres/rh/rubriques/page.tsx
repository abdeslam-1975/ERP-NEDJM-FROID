import { AppShell } from "@/components/layout/app-shell";
import { SalaryRubricsManager } from "@/components/rh/salary-rubrics-manager";
import { RhAlert, RhPage } from "@/components/rh/rh-ui";
import { listSalaryRubriques } from "@/lib/actions/hr-salary";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";

export const dynamic = "force-dynamic";

export default async function SalaryRubricsPage() {
  const [workspace, rubriques] = await Promise.all([getWorkspaceProfile(), listSalaryRubriques()]);
  const loadError = !rubriques.ok ? rubriques.error : undefined;
  return (
    <AppShell title="Rubriques de salaire">
      <RhPage>
        {loadError ? <RhAlert tone="danger">{loadError}</RhAlert> : null}
        <SalaryRubricsManager
          isSuperAdmin={workspace?.isSuperAdmin ?? false}
          rubriques={rubriques.ok ? rubriques.data : []}
        />
      </RhPage>
    </AppShell>
  );
}
