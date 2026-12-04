"use server";

import { listCatalogItems, listCatalogKinds, listLegends } from "@/lib/actions/hr-catalogs";
import { listHrEmployeeRows } from "@/lib/actions/hr-employees";
import { listHrContracts } from "@/lib/actions/hr-contracts";
import { listHrCorrespondences, listHrFiles } from "@/lib/actions/hr-documents";
import { listSites } from "@/lib/actions/sites";
import {
  attendanceSnapshot,
  contractAlerts,
  contractMix,
  headcountByMonth,
  isOpenContract,
  type AttendanceSnapshot,
  type ContractAlert,
} from "@/lib/hr/dashboard-stats";
import { createClient } from "@/lib/supabase/server";

export async function listActivityOptions() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ref_activity_codes")
    .select("id, code, label_fr")
    .order("code");
  if (error) return { ok: false as const, error: error.message };
  return { ok: true as const, data: data ?? [] };
}

export async function loadHrLookups() {
  const [kinds, items, legends, sites, activities] = await Promise.all([
    listCatalogKinds(),
    listCatalogItems(),
    listLegends(),
    listSites(),
    listActivityOptions(),
  ]);
  return {
    kinds: kinds.ok ? kinds.data : [],
    catalogs: items.ok ? items.data : [],
    legends: legends.ok ? legends.data.filter((l) => l.is_active) : [],
    sites: sites.ok ? sites.data.filter((s) => s.is_active) : [],
    activities: activities.ok ? activities.data : [],
    error:
      (!kinds.ok && kinds.error) ||
      (!items.ok && items.error) ||
      (!legends.ok && legends.error) ||
      (!sites.ok && sites.error) ||
      (!activities.ok && activities.error) ||
      undefined,
  };
}

export async function loadHrHubCounts() {
  const [employees, contracts, files, corr] = await Promise.all([
    listHrEmployeeRows({ picker: true }),
    listHrContracts({ refresh: false }),
    listHrFiles(),
    listHrCorrespondences(),
  ]);
  return {
    employees: employees.ok ? employees.data.length : 0,
    contracts: contracts.ok ? contracts.data.length : 0,
    documents:
      (files.ok ? files.data.length : 0) + (corr.ok ? corr.data.length : 0),
    error:
      (!employees.ok && employees.error) ||
      (!contracts.ok && contracts.error) ||
      undefined,
  };
}

export type HrDashboardStats = {
  employeesTotal: number;
  employeesActive: number;
  employeesActivePrev: number;
  contractsOpen: number;
  payrollBase: number;
  averageBase: number;
  coverage: number;
  headcount: { key: string; label: string; count: number }[];
  contractMix: { code: string; label: string; count: number; color: string }[];
  attendance: AttendanceSnapshot;
  alerts: ContractAlert[];
  recentHires: {
    id: string;
    matricule: string;
    name: string;
    photo_url: string | null;
    poste: string | null;
    hired_at: string | null;
  }[];
  error?: string;
};

/**
 * Latest pointage day of the last month (optionally one site). Capped at the most recent 1 000 marks,
 * which always covers that day.
 */
export async function loadAttendanceSnapshot(siteId?: string): Promise<AttendanceSnapshot> {
  const supabase = await createClient();
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 31);
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  let query = supabase
    .from("hr_attendance")
    .select("employee_id, work_date, legend_code")
    .gte("work_date", iso(from))
    .lte("work_date", iso(now))
    .order("work_date", { ascending: false })
    .limit(1000);
  if (siteId) query = query.eq("site_id", siteId);
  const [marks, legends] = await Promise.all([query, listLegends()]);
  return attendanceSnapshot(marks.data ?? [], legends.ok ? legends.data : []);
}

export async function loadHrDashboardStats(): Promise<HrDashboardStats> {
  const [employees, contracts, catalogs, attendance] = await Promise.all([
    listHrEmployeeRows({ picker: true }),
    listHrContracts({ refresh: false }),
    listCatalogItems(),
    loadAttendanceSnapshot(),
  ]);

  const empRows = employees.ok ? employees.data : [];
  const contractRows = contracts.ok ? contracts.data : [];
  const now = new Date();
  const endPrevMonth = new Date(now.getFullYear(), now.getMonth(), 0);

  const activeStatuses = new Set(["ACTIVE", "INVITED"]);
  const activeEmployees = empRows.filter((e) => activeStatuses.has(e.status));
  const employeesActivePrev = activeEmployees.filter((e) => !e.hired_at || new Date(e.hired_at) <= endPrevMonth).length;

  const open = contractRows.filter(isOpenContract);
  const paid = contractRows.filter((c) => c.status === "ACTIVE");
  const payrollBase = paid.reduce((s, c) => s + (Number(c.salaire_base_monthly) || 0), 0);
  const covered = new Set(open.map((c) => c.employee_id));
  const coverage = activeEmployees.length
    ? Math.round((activeEmployees.filter((e) => covered.has(e.id)).length / activeEmployees.length) * 100)
    : 0;

  const typeLabels = Object.fromEntries(
    (catalogs.ok ? catalogs.data : []).filter((c) => c.kind === "contract_type").map((c) => [c.code, c.label_fr]),
  );

  const mainContract = new Map<string, (typeof contractRows)[number]>();
  for (const c of open) {
    const current = mainContract.get(c.employee_id);
    if (!current || (c.affectation_principale && !current.affectation_principale)) mainContract.set(c.employee_id, c);
  }
  const recentHires = empRows
    .slice()
    .sort((a, b) => String(b.hired_at ?? b.created_at).localeCompare(String(a.hired_at ?? a.created_at)))
    .slice(0, 4)
    .map((e) => ({
      id: e.id,
      matricule: e.matricule,
      name: `${e.last_name} ${e.first_name}`.trim(),
      photo_url: e.photo_url,
      poste: mainContract.get(e.id)?.poste_fr ?? null,
      hired_at: e.hired_at,
    }));

  return {
    employeesTotal: empRows.length,
    employeesActive: activeEmployees.length,
    employeesActivePrev,
    contractsOpen: open.length,
    payrollBase,
    averageBase: paid.length ? Math.round(payrollBase / paid.length) : 0,
    coverage,
    headcount: headcountByMonth(contractRows, now, 12),
    contractMix: contractMix(contractRows, typeLabels),
    attendance,
    alerts: contractAlerts(
      contractRows,
      activeEmployees.map((e) => ({ id: e.id, name: `${e.last_name} ${e.first_name}`.trim() })),
      now,
    ),
    recentHires,
    error:
      (!employees.ok && employees.error) ||
      (!contracts.ok && contracts.error) ||
      undefined,
  };
}

export type HrSenseStats = {
  employeesActive: number;
  employeesTotal: number;
  payrollBase: number;
  averageBase: number;
  attendance: AttendanceSnapshot;
  alerts: { count: number }[];
  error?: string;
};

async function pageIds(
  load: (from: number, to: number) => PromiseLike<{ data: { id?: string; employee_id?: string }[] | null; error: { message: string } | null }>,
  key: "id" | "employee_id",
): Promise<{ ids: string[]; error?: string }> {
  const ids: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await load(from, from + 999);
    if (error) return { ids, error: error.message };
    const page = data ?? [];
    for (const row of page) {
      const id = row[key];
      if (id) ids.push(id);
    }
    if (page.length < 1000) return { ids };
  }
}

/** Counts for the strip on every HR screen. The overview keeps the full figures. */
export async function loadHrSenseCounts(): Promise<HrSenseStats> {
  const supabase = await createClient();
  const now = new Date();
  const iso = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const today = iso(now);
  const horizon = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30));
  const [total, active, payroll, ending, drafts, openIds, activeIds, latest, legends] = await Promise.all([
    supabase.from("hr_employees").select("id", { count: "exact", head: true }),
    supabase.from("hr_employees").select("id", { count: "exact", head: true }).in("status", ["ACTIVE", "INVITED"]),
    (async () => {
      let sum = 0;
      let count = 0;
      for (let from = 0; ; from += 1000) {
        const page = await supabase
          .from("hr_contracts")
          .select("salaire_base_monthly")
          .eq("status", "ACTIVE")
          .order("id")
          .range(from, from + 999);
        if (page.error) return { sum, count, error: page.error.message };
        const amounts = page.data ?? [];
        for (const row of amounts) {
          sum += Number(row.salaire_base_monthly) || 0;
          count += 1;
        }
        if (amounts.length < 1000) return { sum, count, error: undefined as string | undefined };
      }
    })(),
    supabase
      .from("hr_contracts")
      .select("id", { count: "exact", head: true })
      .eq("status", "ACTIVE")
      .gte("end_date", today)
      .lte("end_date", horizon),
    supabase.from("hr_contracts").select("id", { count: "exact", head: true }).eq("status", "DRAFT"),
    pageIds(
      (from, to) =>
        supabase
          .from("hr_contracts")
          .select("employee_id")
          .in("status", ["ACTIVE", "DRAFT", "SUSPENDED"])
          .order("employee_id")
          .range(from, to),
      "employee_id",
    ),
    pageIds(
      (from, to) =>
        supabase.from("hr_employees").select("id").in("status", ["ACTIVE", "INVITED"]).order("id").range(from, to),
      "id",
    ),
    supabase.from("hr_attendance").select("work_date").lte("work_date", today).order("work_date", { ascending: false }).limit(1),
    listLegends(),
  ]);

  const errors = [
    total.error?.message,
    active.error?.message,
    payroll.error,
    ending.error?.message,
    drafts.error?.message,
    openIds.error,
    activeIds.error,
    latest.error?.message,
  ].filter((item): item is string => Boolean(item));
  const payrollBase = payroll.sum;
  const covered = new Set(openIds.ids);
  const uncovered = activeIds.ids.filter((id) => !covered.has(id)).length;
  const alerts: { count: number }[] = [];
  if (ending.count) alerts.push({ count: ending.count });
  if (drafts.count) alerts.push({ count: drafts.count });
  if (uncovered) alerts.push({ count: uncovered });

  const day = latest.data?.[0]?.work_date ? String(latest.data[0].work_date).slice(0, 10) : null;
  let attendance: AttendanceSnapshot = { date: null, present: 0, absent: 0, leave: 0, mission: 0 };
  if (day) {
    const marks = await supabase.from("hr_attendance").select("employee_id, work_date, legend_code").eq("work_date", day);
    if (marks.error) errors.push(marks.error.message);
    attendance = attendanceSnapshot(
      (marks.data ?? []).map((row) => ({
        employee_id: row.employee_id,
        work_date: String(row.work_date).slice(0, 10),
        legend_code: row.legend_code,
      })),
      legends.ok ? legends.data : [],
    );
  }
  return {
    employeesTotal: total.count ?? 0,
    employeesActive: active.count ?? activeIds.ids.length,
    payrollBase,
    averageBase: payroll.count ? Math.round(payrollBase / payroll.count) : 0,
    attendance,
    alerts,
    error: errors[0] || (!legends.ok ? legends.error : undefined),
  };
}
