import { compareAttendancePeople } from "@/lib/hr/attendance-order";

export type PayslipRegisterOrder = {
  period_year: number;
  period_month: number;
  site_id: string;
  site_name: string;
  poste: string;
  matricule: string;
  /** Saved attendance-sheet place for this worker. Null keeps the poste order. */
  sheet_rank: number | null;
};

/** The integer stored on the employee as the attendance-sheet place. */
export function sheetRankFromAttrs(attrs: unknown): number | null {
  if (!attrs || typeof attrs !== "object" || Array.isArray(attrs)) return null;
  const raw = (attrs as Record<string, unknown>).pointage_order;
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.trunc(raw);
  if (typeof raw === "string" && /^[0-9]+$/.test(raw)) return Number(raw);
  return null;
}

/**
 * Newest period first, then one workshop at a time. Inside a workshop the rows follow the
 * attendance sheet: the saved place, otherwise the poste catalog, then the older matricule.
 */
export function comparePayslipRegister(
  a: PayslipRegisterOrder,
  b: PayslipRegisterOrder,
  posteOrder: readonly string[],
): number {
  if (a.period_year !== b.period_year) return b.period_year - a.period_year;
  if (a.period_month !== b.period_month) return b.period_month - a.period_month;
  const bySite = a.site_name.localeCompare(b.site_name, "fr", { sensitivity: "base" });
  if (bySite) return bySite;
  if (a.site_id !== b.site_id) return a.site_id.localeCompare(b.site_id);
  return compareAttendancePeople(
    { poste: a.poste, matricule: a.matricule, rank: a.sheet_rank },
    { poste: b.poste, matricule: b.matricule, rank: b.sheet_rank },
    posteOrder,
  );
}
