// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { bulletinDocData, renderBulletinHtml, slipToBulletin, type BulletinSlipInput } from "@/components/rh/bulletin-print";
import { DEFAULT_BULLETIN_SETTINGS } from "@/lib/hr/bulletin-settings";
import { renderTemplate } from "@/lib/doc/engine";
import { seededTemplate } from "@/lib/doc/migration-templates";
import { installEditorStyle, serializeDesign } from "@/lib/doc/design-dom";

const slip: BulletinSlipInput = {
  employee_name: "Ben Ali",
  poste_fr: "Soudeur",
  site_name: "Chantier d'Oran",
  nss: "901234567890",
  matricule: "0042",
  period_year: 2026,
  period_month: 9,
  days_worked: 22,
  days_paid: 30,
  days_weekend: 4,
  days_by_code: { P: 20, CRP: 2, W: 4, CA: 3, CM: 1 },
  gross_amount: 52340.5,
  employee_ss: 4710.65,
  employer_ss: 13608.53,
  cacobatph: 6390.8,
  intemperies_employee: 196.28,
  intemperies_employer: 196.28,
  irg_base: 47629.85,
  irg_amount: 4210,
  net_payable: 123450.67,
  payment_mode_code: "VIREMENT",
  account_no: "0012345678",
  account_key: "67",
  lines: [
    { code: "BASE", label_fr: "Salaire de base", nature: "indemnite", unit: "month", category: "1", quantity: 1, unit_amount: 40000, amount: 40000, cotisable: true, taxable: true },
    { code: "302", label_fr: "Panier", nature: "prime", unit: "day", category: "3", quantity: 22, unit_amount: 400, amount: 8800, taxable: true },
    { code: "405", label_fr: "Avance", nature: "retenue", unit: "month", category: "4", quantity: 1, unit_amount: 3000, amount: -3000 },
  ],
};
const rates = { ss_pct: 9, pat_pct: 25.5, fos_pct: 0.5, caco_pct: 12.21, intemp_sal_pct: 0.375, intemp_pat_pct: 0.375 };
const model = slipToBulletin(slip, DEFAULT_BULLETIN_SETTINGS, rates);
const tpl = seededTemplate("bulletin_paie", "bulletin_paie_v2");
const printed = renderBulletinHtml(tpl, [model], "");

const cellText = (html: string, label: string) => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const cell = [...doc.querySelectorAll("td")].find((td) => td.textContent?.trim() === label);
  return (cell?.nextElementSibling as HTMLElement | null)?.textContent?.trim();
};

describe("official payslip template (modèle fiche de paie)", () => {
  it("prints in the v9 serif face", () => {
    expect(tpl).toContain('font-family: "Times New Roman", "Liberation Serif", Times, serif');
  });

  it("fills the identity box, period and payment block", () => {
    expect(printed).toContain("Employé :</span> <b>BEN ALI</b>");
    expect(printed).toContain("N° S.S :</span> <b>901234567890</b>");
    expect(printed).toContain("01/09/2026");
    expect(printed).toContain("30/09/2026");
    expect(printed).toContain("Clé : 67");
    expect(printed).toContain("C.C.P / Compte N° : 0012345678");
    expect(printed).toContain("Le : 30/09/2026");
  });

  it("splits Nbr, Base and Taux and prints amounts like the model", () => {
    const doc = new DOMParser().parseFromString(printed, "text/html");
    const base = [...doc.querySelectorAll("tr")].find((tr) => tr.textContent?.includes("SALAIRE DE BASE"));
    const cells = [...(base?.querySelectorAll("td") ?? [])].map((td) => td.textContent?.trim());
    expect(cells).toEqual(["100", "SALAIRE DE BASE", "28 j", "40 000,00", "1 333,33 DA/j", "40 000,00", ""]);
    expect(printed).toContain("NET À PAYER");
    expect(printed).toContain("123 450,67");
    expect(printed).toContain("Cent vingt-trois mille quatre cent cinquante dinars algériens et soixante-sept centimes");
    expect(printed).toContain("22 j");
    const releve = slipToBulletin(
      {
        ...slip,
        lines: [
          ...slip.lines,
          { code: "310", label_fr: "Frais de releve & transit (A/R)", nature: "indemnite", unit: "month", category: "2", quantity: 1, unit_amount: 1000, amount: 1000 },
        ],
      },
      DEFAULT_BULLETIN_SETTINGS,
      rates,
    );
    const releveHtml = renderBulletinHtml(tpl, [releve], "");
    expect(releveHtml).toContain("FRAIS DE RELÈVE &amp; TRANSIT (A/R)");
    expect(releveHtml).toContain("1 rot.");
    expect(releveHtml).toContain("Par relève");
    expect(printed).not.toContain("2 774.22");
    expect(printed).not.toContain("8 241.76");
  });

  it("shows each pointage code in the movements block", () => {
    expect(cellText(printed, "Jours travaillés (site)")).toBe("20 j");
    expect(cellText(printed, "Congés de récup. (CRP)")).toBe("2 j");
    expect(cellText(printed, "Week-end / fériés")).toBe("4 j");
    expect(cellText(printed, "Congé annuel")).toBe("3 j");
    expect(cellText(printed, "Congé maladie")).toBe("1 j");
    expect(cellText(printed, "Absence non justifiée")).toBe("0 j");
    expect(cellText(printed, "Congé sans solde")).toBe("0 j");
  });

  it("keeps the movements and charges tables on the same four rows", () => {
    const doc = new DOMParser().parseFromString(printed, "text/html");
    const tables = doc.querySelectorAll("table.mv");
    expect(tables).toHaveLength(2);
    expect(tables[0]?.querySelector("thead")?.textContent).toContain("MOUVEMENTS DU MOIS");
    expect(tables[1]?.querySelector("thead")?.textContent).toContain("RÉCAPITULATIF DES CHARGES");
    expect(tables[0]?.querySelectorAll("tbody tr")).toHaveLength(4);
    expect(tables[1]?.querySelectorAll("tbody tr")).toHaveLength(4);
    expect(doc.querySelector(".sec-title")).toBeNull();
    expect(doc.querySelector(".cot-title")).toBeNull();
    expect(doc.querySelector("table.treso thead")?.textContent).toContain("SUIVI TRÉSORERIE & COMPTE COURANT");
    expect(doc.querySelector("table.leave thead")?.textContent).toContain("COMPTEUR CONGÉ ANNUEL");
    expect(doc.querySelector("table.cot thead")?.textContent).toContain("COTISATIONS SOCIALES & IMPÔT");
  });

  it("prints the south leave column and a January balance of 3,33 j", () => {
    expect(printed).toContain("Acquis Congé Sud (+10 j/an)");
    expect(printed).toContain("+2,50 j");
    expect(printed).toContain("+0,83 j");
    const january = slipToBulletin(
      { ...slip, period_month: 1, days_by_code: { P: 28, CRP: 3 } },
      DEFAULT_BULLETIN_SETTINGS,
      rates,
    );
    const html = renderBulletinHtml(tpl, [january], "");
    expect(html).toContain("3,33 j");
    expect(january.leave_balance).toBe("3,33 j");
  });

  it("keeps the contribution headers of the model", () => {
    for (const h of ["Cotis. sal. 9,0%", "CNAS pat. 25,0%", "FNPOS 0,5%", "Congés P 12,21%", "Intemp. Sal 0,375%", "Intemp. Pat 0,375%"]) {
      expect(new DOMParser().parseFromString(printed, "text/html").body.textContent).toContain(h);
    }
    const caption = new DOMParser().parseFromString(printed, "text/html").querySelector("table.cot th.caption");
    expect(caption?.getAttribute("colspan")).toBe("9");
    expect(model.cot_cols).toBe(9);
  });

  it("hides a CACOBATPH column whose amount is zero even when the rate is filled", () => {
    const textOf = (cacobatph: number, intemperies: number) => {
      const model = slipToBulletin(
        { ...slip, cacobatph, intemperies_employee: intemperies, intemperies_employer: intemperies },
        DEFAULT_BULLETIN_SETTINGS,
        rates,
      );
      return new DOMParser().parseFromString(renderBulletinHtml(tpl, [model], ""), "text/html").body.textContent ?? "";
    };
    const zero = textOf(0, 0);
    expect(zero).not.toContain("Congés P");
    expect(zero).not.toContain("Intemp. Sal");
    expect(zero).not.toContain("Intemp. Pat");
    expect(zero).toContain("Cotis. sal. 9,0%");
    expect(zero).toContain("Base IRG");
    const leaveOnly = textOf(100, 0);
    expect(leaveOnly).toContain("Congés P 12,21%");
    expect(leaveOnly).not.toContain("Intemp. Sal");
    expect(leaveOnly).not.toContain("Intemp. Pat");
    const stored = new DOMParser()
      .parseFromString(renderBulletinHtml(tpl.replaceAll("data-bare", 'data-bare=""'), [slipToBulletin({ ...slip, cacobatph: 0, intemperies_employee: 0, intemperies_employer: 0 }, DEFAULT_BULLETIN_SETTINGS, rates)], ""), "text/html")
      .body.textContent ?? "";
    expect(stored).not.toContain("Congés P");
      expect(stored).toContain("FNPOS 0,5%");
  });

  it("keeps the treasury follow-up and the document footer, without the observation box", () => {
    expect(printed).not.toContain("Observation :");
    const assigned = slipToBulletin(
      { ...slip, site_name: "EL GASSI — MAINT.", contract_number: "I/111/HMD-DEG/2024", company_rc: "30/02-0122652 B 99", activity_regime: "MAINTENANCE", cacobatph: 0, intemperies_employee: 0, intemperies_employer: 0 },
      DEFAULT_BULLETIN_SETTINGS,
      rates,
    );
    expect(assigned.values.affectation).toBe("EL GASSI — MAINT. I/111/HMD-DEG/2024");
    expect(assigned.regime_line).toBe("Hors BTP");
    const assignedHtml = renderBulletinHtml(tpl, [assigned], "");
    expect(assignedHtml).toContain("Régime :</span> <b>Hors BTP</b>");
    expect(assignedHtml).not.toContain("Observation :");
    expect(printed).toContain("SUIVI TRÉSORERIE &amp; COMPTE COURANT");
    expect(printed).toContain("NET À PAYER");
    expect(printed).toContain("123 450,67");
    expect(printed).toContain("ÉLÉMENTS DE RÉMUNÉRATION");
    expect(model.treasury_previous).toBe("—");
    expect(model.treasury_transfer).toBe("—");
    expect(model.treasury_remainder).toBe("—");
    expect(printed).toContain("BP-2026-09-0042");
    expect(printed).toContain("data:image/svg+xml");
    expect(printed).not.toContain("non payable");
    const percent = [...new DOMParser().parseFromString(printed, "text/html").querySelectorAll("tr")]
      .find((tr) => tr.textContent?.includes("RET. SÉCURITÉ SOCIALE"));
    expect(percent?.querySelectorAll("td")[2]?.textContent?.trim()).toBe("—");
  });

  it("hides the letterhead on pre-printed paper and leaves no template directive", () => {
    expect(printed).not.toMatch(/data-(field|each|if|format|bare|attr-)/);
    expect(printed).not.toContain("hr-letterhead.png");
    expect(tpl).toContain("padding: 32mm 12mm 28mm 12.3mm");
    const headed = slipToBulletin(slip, { ...DEFAULT_BULLETIN_SETTINGS, preprinted_paper: false }, rates);
    expect(renderBulletinHtml(tpl, [headed], "")).toContain('src="/hr-letterhead.png"');
  });

  it("survives an editor round trip without changes", () => {
    const doc = new DOMParser().parseFromString(renderTemplate(tpl, bulletinDocData([model], ""), { design: true }), "text/html");
    installEditorStyle(doc);
    doc.body.setAttribute("contenteditable", "true");
    const saved = serializeDesign(doc);
    const displayed = (html: string) => new DOMParser().parseFromString(html, "text/html").documentElement.outerHTML;
    expect(displayed(renderBulletinHtml(saved, [model], ""))).toBe(displayed(printed));
  });

  it("matches the reviewed print", async () => {
    await expect(printed).toMatchFileSnapshot("__snapshots__/bulletin-v2.html");
  });
});
