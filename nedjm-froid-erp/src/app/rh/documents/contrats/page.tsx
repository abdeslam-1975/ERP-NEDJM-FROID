import { ContractsRegister } from "@/components/rh/contracts-register";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

/** The register starts at once. Card counts live in the documents layout. */
export default function ContratsPage() {
  return <ContractsRegister />;
}
