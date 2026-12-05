import { Suspense } from "react";
import { RhHub } from "@/components/rh/rh-hub";
import { loadHrDashboardStats } from "@/lib/actions/hr-lookups";

export const dynamic = "force-dynamic";

function HubOpening() {
  return (
    <div className="rh-scope space-y-5" aria-busy="true">
      <div className="h-24 rounded-[1.4rem] bg-black/[0.04] dark:bg-white/[0.06]" />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="min-h-36 rounded-[1.4rem] bg-black/[0.04] dark:bg-white/[0.06]" />
        ))}
      </div>
    </div>
  );
}

async function Hub() {
  const stats = await loadHrDashboardStats();
  return <RhHub stats={stats} />;
}

export default function RhPage() {
  return (
    <Suspense fallback={<HubOpening />}>
      <Hub />
    </Suspense>
  );
}
