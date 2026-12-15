import { describe, expect, it } from "vitest";
import { comparePayslipRegister, sheetRankFromAttrs } from "@/lib/hr/payslip-register-order";

const postes = ["Chef de maintenance HVAC", "Technicien Supérieur HVAC", "Agent frigoriste", "Factotum"];

function order(rows: Parameters<typeof comparePayslipRegister>[0][]) {
  return [...rows]
    .sort((a, b) => comparePayslipRegister(a, b, postes))
    .map((row) => `${row.period_year}-${row.period_month}|${row.site_name}|${row.matricule}`);
}

describe("payslip register order", () => {
  it("keeps each workshop in its attendance-sheet order", () => {
    expect(
      order([
        { period_year: 2026, period_month: 11, site_id: "gassi", site_name: "El Gassi", poste: "Agent frigoriste", matricule: "012/25", sheet_rank: 3 },
        { period_year: 2026, period_month: 11, site_id: "gassi", site_name: "El Gassi", poste: "Chef de maintenance HVAC", matricule: "048/24", sheet_rank: 1 },
        { period_year: 2026, period_month: 11, site_id: "autre", site_name: "Hassi", poste: "Factotum", matricule: "001/20", sheet_rank: 1 },
        { period_year: 2026, period_month: 11, site_id: "gassi", site_name: "El Gassi", poste: "Technicien Supérieur HVAC", matricule: "050/24", sheet_rank: 2 },
      ]),
    ).toEqual([
      "2026-11|El Gassi|048/24",
      "2026-11|El Gassi|050/24",
      "2026-11|El Gassi|012/25",
      "2026-11|Hassi|001/20",
    ]);
  });

  it("falls back to the poste catalog when the sheet has no saved place", () => {
    expect(
      order([
        { period_year: 2026, period_month: 11, site_id: "gassi", site_name: "El Gassi", poste: "Factotum", matricule: "061/24", sheet_rank: null },
        { period_year: 2026, period_month: 11, site_id: "gassi", site_name: "El Gassi", poste: "Agent frigoriste", matricule: "015/24", sheet_rank: null },
        { period_year: 2026, period_month: 11, site_id: "gassi", site_name: "El Gassi", poste: "Agent frigoriste", matricule: "004/25", sheet_rank: null },
      ]),
    ).toEqual(["2026-11|El Gassi|015/24", "2026-11|El Gassi|004/25", "2026-11|El Gassi|061/24"]);
  });

  it("reads the sheet place stored on the employee", () => {
    expect(sheetRankFromAttrs({ pointage_order: 22 })).toBe(22);
    expect(sheetRankFromAttrs({ pointage_order: "7" })).toBe(7);
    expect(sheetRankFromAttrs({ pointage_order: "x" })).toBeNull();
    expect(sheetRankFromAttrs(null)).toBeNull();
  });
});
