import { describe, expect, it } from "vitest";
import { cellText } from "./attendance-import";
import { contractsForMonth } from "./attendance-columns";

describe("attendance import", () => {
  it("flattens exceljs rich values", () => {
    expect(cellText({ richText: [{ text: "C" }, { text: "A" }] })).toBe("CA");
    expect(cellText({ formula: "x", result: 3 })).toBe("3");
    expect(cellText(null)).toBe("");
  });

  it("keeps contracts that covered the month, ended ones included", () => {
    const rows = [
      { employee_id: "e1", site_id: "s1", start_date: "2025-01-01", end_date: "2026-01-20" },
      { employee_id: "e2", site_id: "s1", start_date: "2025-01-01", end_date: null },
      { employee_id: "e3", site_id: "s1", start_date: "2026-03-01", end_date: null },
      { employee_id: "e2", site_id: "s1", start_date: "2026-01-10", end_date: null },
    ];
    const jan = contractsForMonth(rows, 2026, 1);
    expect(jan.map((c) => c.employee_id).sort()).toEqual(["e1", "e2"]);
    expect(jan.find((c) => c.employee_id === "e2")?.start_date).toBe("2026-01-10");
    expect(contractsForMonth(rows, 2026, 2).map((c) => c.employee_id)).toEqual(["e2"]);
  });
});
