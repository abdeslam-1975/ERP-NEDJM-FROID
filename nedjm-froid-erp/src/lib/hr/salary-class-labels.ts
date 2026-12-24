import { isSalaryCategory, type SalaryCategory } from "@/lib/hr/payroll-calc";

export type SalaryClassLabel = { id: SalaryCategory; fr: string; ar: string };

/** Shown until Listes et codes has supplied the names chosen by the super admin. */
export const SALARY_CLASSES: SalaryClassLabel[] = [
  { id: "1", fr: "CNAS + IRG", ar: "ضمان + ضريبة" },
  { id: "2", fr: "CNAS", ar: "ضمان فقط" },
  { id: "3", fr: "IRG", ar: "ضريبة فقط" },
  { id: "4", fr: "Ni CNAS ni IRG", ar: "لا ضمان ولا ضريبة" },
  { id: "5", fr: "Retenues", ar: "الاقتطاعات" },
];

export function salaryClassesFromCatalog(
  items: { kind?: string; code: string; label_fr: string; label_ar: string; is_active?: boolean }[],
): SalaryClassLabel[] {
  const rows = items.filter((item) => (item.kind == null || item.kind === "salary_tax_class") && isSalaryCategory(item.code));
  return SALARY_CLASSES.map((fallback) => {
    const matches = rows.filter((row) => row.code === fallback.id);
    const row = matches.find((item) => item.is_active !== false) ?? matches[0];
    if (!row) return fallback;
    return {
      id: fallback.id,
      fr: row.label_fr.trim() || fallback.fr,
      ar: row.label_ar.trim() || fallback.ar,
    };
  });
}

export function classOptionLabel(row: SalaryClassLabel) {
  return `${row.id} · ${row.fr}`;
}

export function classTitle(id: string, classes: readonly SalaryClassLabel[] = SALARY_CLASSES) {
  const row = classes.find((item) => item.id === id);
  return row ? `Classe ${id} · ${row.fr} · ${row.ar}` : id;
}
