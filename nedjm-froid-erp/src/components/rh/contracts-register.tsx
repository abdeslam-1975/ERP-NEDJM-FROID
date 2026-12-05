import { ContractsScreen } from "@/components/rh/contracts-screen";
import { listHrContracts } from "@/lib/actions/hr-contracts";

/** Register of work contracts. One query paints the table; the form loads behind it. */
export async function ContractsRegister() {
  const contracts = await listHrContracts({ refresh: false });
  return <ContractsScreen contracts={contracts.ok ? contracts.data : []} error={contracts.ok ? undefined : contracts.error} />;
}
