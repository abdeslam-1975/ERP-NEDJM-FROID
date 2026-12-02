import { AppShell } from "@/components/layout/app-shell";
import { FinanceActivityReport } from "@/components/finance/finance-activity-report";
import {
  getFinanceActivityReport,
  listFinanceActivityReportDates,
} from "@/lib/actions/finance-activity";
import { requireRoles } from "@/lib/auth/require-roles";
import { algiersDateIso } from "@/lib/finance/work-activity";

export const dynamic = "force-dynamic";

export default async function FinanceActivitePage() {
  await requireRoles(["SUPER_ADMIN", "ADMIN_FINANCE", "GERANT"]);
  const day = algiersDateIso();
  const [report, dates] = await Promise.all([
    getFinanceActivityReport(day),
    listFinanceActivityReportDates(),
  ]);

  const empty = {
    work_date: day,
    timezone: "Africa/Algiers",
    generated_at: new Date().toISOString(),
    users: [],
  };

  return (
    <AppShell title="Activité finance — تقرير النشاط">
      <FinanceActivityReport
        initialReport={report.ok ? report.data : empty}
        availableDates={dates.ok ? dates.data : [day]}
        loadError={report.ok ? undefined : report.error}
      />
    </AppShell>
  );
}
