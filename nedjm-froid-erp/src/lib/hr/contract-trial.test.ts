import { describe, expect, it } from "vitest";
import type { ResolvedCompliance } from "@/lib/hr/compliance";
import { runContractTrial } from "@/lib/hr/contract-trial";
import type { PayrollRubrique } from "@/lib/hr/payroll-calc";

const panier: PayrollRubrique = {
  id: "r-302",
  code: "302",
  label_ar: "وجبة",
  label_fr: "Prime de panier",
  nature: "prime",
  unit: "day",
  category: "3",
  cotisable: false,
  taxable: false,
  is_active: true,
};

const exempt: ResolvedCompliance = {
  irg: {
    mode: "MANUAL",
    option: "EXEMPT",
    category: "STANDARD",
    zone_code: null,
    zone_rate: 0,
    zone_applies_to: "TAX",
    fixed_rate: null,
  },
  cnas: { mode: "AUTO", regime_code: "STANDARD", employee: 0, employer: 0, fos: 0 },
  cacobatph: { mode: "AUTO", conges: false, intemperies: false },
  override_ids: [],
};

describe("contract trial bulletins", () => {
  const result = runContractTrial({
    draft: {
      base: 30000,
      work: [{ rubrique_id: "r-302", amount: 100, unit: "day" }],
      crp: [{ rubrique_id: "r-302", amount: 40, unit: "day" }],
      site: [],
    },
    rubriques: [panier],
    compliance: exempt,
    rates: {
      divisor: 30,
      snmg: 0,
      monthlyHours: 173.33,
      overtimeSpecs: [],
      cacobatphRate: 0,
      intemperiesEmployeeRate: 0,
      intemperiesEmployerRate: 0,
    },
    irg: { brackets: [], rulesByCategory: {} },
  });

  it("pays 30 worked days with the work rubriques and the full base", () => {
    const base = result.work.lines.find((line) => line.code === "BASE");
    const prime = result.work.lines.find((line) => line.code === "302");
    expect(base?.amount).toBe(30000);
    expect(prime).toMatchObject({ quantity: 30, amount: 3000 });
    expect(result.work.lines.some((line) => line.label_fr.includes("récupération"))).toBe(false);
    expect(result.work.summary.net_payable).toBe(33000);
  });

  it("pays 30 recovery days with the CRP rubriques and no work-day base", () => {
    const base = result.recovery.lines.find((line) => line.code === "BASE");
    const prime = result.recovery.lines.find((line) => line.label_fr.includes("récupération"));
    expect(base?.amount).toBe(0);
    expect(prime).toMatchObject({ quantity: 30, amount: 1200 });
    expect(result.recovery.summary.net_payable).toBe(1200);
  });
});
