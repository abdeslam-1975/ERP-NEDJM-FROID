import { AppShell } from "@/components/layout/app-shell";
import { FinanceCourrierDesk } from "@/components/finance/finance-courrier-desk";
import { FinanceWorkTracker } from "@/components/finance/finance-work-tracker";
import { getFinanceCourrierDesk } from "@/lib/actions/finance-courrier";
import { parseFinanceCourrierSource } from "@/lib/banque/finance-courrier";

export const dynamic = "force-dynamic";

export default async function FinanceCourrierPage({
  searchParams,
}: {
  searchParams: Promise<{ source?: string }>;
}) {
  const params = await searchParams;
  const source = params.source === "VENTES" || params.source === "BANQUE" ? parseFinanceCourrierSource(params.source) : "";
  const result = await getFinanceCourrierDesk();
  return (
    <AppShell title="Correspondance">
      <FinanceWorkTracker module={source === "VENTES" ? "ventes" : "banque"} />
      <FinanceCourrierDesk
        initial={result.ok ? result.data : null}
        loadError={result.ok ? undefined : result.error}
        initialSource={source}
      />
    </AppShell>
  );
}
