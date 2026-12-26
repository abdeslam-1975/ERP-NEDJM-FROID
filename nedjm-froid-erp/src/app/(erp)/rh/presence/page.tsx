import { AttendanceManager } from "@/components/rh/attendance-manager";
import { RhPage } from "@/components/rh/rh-ui";
import { listAttendanceRoster } from "@/lib/actions/hr-ops";
import { loadHrLookups } from "@/lib/actions/hr-lookups";
import { listAttendanceColumns } from "@/lib/actions/hr-attendance-sheet";
import { rosterToAttendanceContract } from "@/lib/hr/attendance-columns";
import { attendancePostes } from "@/lib/hr/attendance-order";

export const dynamic = "force-dynamic";

export default async function PresencePage({
  searchParams,
}: {
  searchParams: Promise<{ employee?: string; site?: string; mois?: string }>;
}) {
  const sp = await searchParams;
  const [roster, lookups, columns] = await Promise.all([
    listAttendanceRoster(),
    loadHrLookups(),
    listAttendanceColumns(),
  ]);
  const rows = roster.ok ? roster.data : [];
  const siteId = sp.site || (!sp.employee ? lookups.sites[0]?.id : undefined);
  const scoped = sp.employee
    ? rows.filter((row) => row.employee_id === sp.employee && (!sp.site || row.site_id === sp.site))
    : siteId
      ? rows.filter((row) => row.site_id === siteId)
      : rows;
  const jobTitles = attendancePostes(lookups.catalogs);

  return (
    <RhPage>
      <AttendanceManager
        key={`${sp.employee ?? ""}|${sp.site ?? ""}|${sp.mois ?? ""}`}
        sites={lookups.sites}
        contracts={scoped.map(rosterToAttendanceContract)}
        legends={lookups.legends}
        columns={columns.ok ? columns.data.filter((c) => c.is_active) : []}
        jobTitles={jobTitles}
        focus={{ employeeId: sp.employee, siteId: sp.site, month: sp.mois }}
        loadError={
          (!roster.ok && roster.error) ||
          lookups.error ||
          (!columns.ok && columns.error) ||
          undefined
        }
      />
    </RhPage>
  );
}
