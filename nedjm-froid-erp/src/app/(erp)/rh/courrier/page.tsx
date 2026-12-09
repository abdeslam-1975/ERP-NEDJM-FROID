import { CourrierManager } from "@/components/rh/courrier-manager";
import { listHrMail } from "@/lib/actions/hr-mail";

export const dynamic = "force-dynamic";

export default async function CourrierPage() {
  const rows = await listHrMail();
  return <CourrierManager initialRows={rows.ok ? rows.data : []} />;
}
