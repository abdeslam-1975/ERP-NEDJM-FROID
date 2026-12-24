import { describe, expect, it } from "vitest";
import { classOptionLabel, salaryClassesFromCatalog } from "@/lib/hr/salary-class-labels";

describe("salary class labels", () => {
  it("keeps the five classes and uses the catalog name", () => {
    const classes = salaryClassesFromCatalog([
      { kind: "salary_tax_class", code: "5", label_fr: "Retenue de garantie", label_ar: "اقتطاع الضمان", is_active: true },
      { kind: "job_title", code: "1", label_fr: "Autre", label_ar: "آخر", is_active: true },
    ]);
    expect(classes.map((row) => row.id)).toEqual(["1", "2", "3", "4", "5"]);
    expect(classes[0]?.fr).toBe("CNAS + IRG");
    expect(classOptionLabel(classes[4]!)).toBe("5 · Retenue de garantie");
    expect(classes[4]?.ar).toBe("اقتطاع الضمان");
  });
});
