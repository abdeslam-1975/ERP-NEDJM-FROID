// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderBulletinHtml, slipToBulletin, type BulletinSlipInput } from "@/components/rh/bulletin-print";
import { DEFAULT_BULLETIN_SETTINGS, parseBulletinLayout } from "@/lib/hr/bulletin-settings";
import { seededTemplate } from "@/lib/doc/migration-templates";

const slip: BulletinSlipInput = {
  employee_name: "Ben Ali",
  poste_fr: "Soudeur",
  site_name: "Chantier d'Oran",
  nss: "901234567890",
  matricule: "0042",
  period_year: 2026,
  period_month: 1,
  days_worked: 28,
  days_paid: 31,
  days_by_code: { P: 28, CRP: 3 },
  gross_amount: 32967.03,
  employee_ss: 2967.03,
  employer_ss: 8406.6,
  cacobatph: 0,
  intemperies_employee: 0,
  intemperies_employer: 0,
  irg_base: 30000,
  irg_amount: 0,
  net_payable: 134600,
  payment_mode_code: "VIREMENT",
  lines: [
    { code: "BASE", label_fr: "Salaire de base", nature: "indemnite", unit: "month", category: "1", quantity: 1, unit_amount: 28666.98, amount: 25892.76, cotisable: true, taxable: true },
  ],
};
const rates = { ss_pct: 9, pat_pct: 25.5, fos_pct: 0.5, caco_pct: 12.21, intemp_sal_pct: 0.375, intemp_pat_pct: 0.375 };
const model = slipToBulletin(slip, DEFAULT_BULLETIN_SETTINGS, rates);
const ancien = seededTemplate("bulletin_paie", "bulletin_paie_avant_17");
const nouveau = seededTemplate("bulletin_paie", "bulletin_paie_v2");

describe("payslip model switch", () => {
  it("prints the new model until the settings choose the model from before 17 December", () => {
    expect(parseBulletinLayout({}).bulletin_model).toBe("nouveau");
    expect(parseBulletinLayout({ bulletin_model: "avant_17_decembre" }).bulletin_model).toBe("avant_17_decembre");
    expect(parseBulletinLayout({ bulletin_model: "autre" }).bulletin_model).toBe("nouveau");
  });

  it("keeps the pre-17-December payslip, including the zero CACOBATPH columns", () => {
    expect(ancien).toContain("bulletin-model:avant-17-decembre");
    expect(ancien).toContain("Georgia, serif");
    expect(ancien).not.toContain('data-if="cacobatph"');
    const html = renderBulletinHtml(ancien, [model], "");
    const text = new DOMParser().parseFromString(html, "text/html").body.textContent ?? "";
    expect(text).toContain("Congés P");
    expect(text).toContain("Intemp. Sal");
    expect(text).toContain("Intemp. Pat");
    expect(text).toContain("0,00");
    expect(text).toContain("BEN ALI");
  });

  it("keeps the adopted model as the current payslip template", () => {
    expect(nouveau).toContain("table.pay { width: 100%;");
    expect(nouveau).not.toContain("bulletin-model:avant-17-decembre");
    const html = renderBulletinHtml(nouveau, [model], "");
    expect(html).toContain("JOURS PRÉSENCE SITE");
    expect(html).toContain("134 600,00");
  });
});
