import { AppShell } from "@/components/layout/app-shell";
import { WorkClockReportView } from "@/components/admin/work-clock-report";
import { getWorkClockReport } from "@/lib/actions/work-clock";
import { algiersDateIso } from "@/lib/work-clock/engine";

export const dynamic = "force-dynamic";

export default async function ChronometrePage() {
  const day = algiersDateIso();
  const report = await getWorkClockReport(day);
  const empty = {
    work_date: day,
    timezone: "Africa/Algiers",
    generated_at: new Date().toISOString(),
    scope: "self" as const,
    users: [],
  };

  return (
    <AppShell title="Chronomètre de travail — الكرونومتر">
      <WorkClockReportView
        initialReport={report.ok ? report.data : empty}
        loadError={report.ok ? undefined : report.error}
      />
    </AppShell>
  );
}
