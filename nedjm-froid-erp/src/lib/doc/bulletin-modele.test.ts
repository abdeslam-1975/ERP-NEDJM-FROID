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

describe("official payslip template (modèle fiche de paie)", () => {
  it("prints in the v9 serif face", () => {
    expect(tpl).toContain('font-family: "Times New Roman", "Liberation Serif", Times, serif');
  });

  it("fills the identity box and the period", () => {
    expect(printed).toContain("Employé :</span> <b>BEN ALI</b>");
    expect(printed).toContain("N° S.S :</span> <b>901234567890</b>");
    expect(printed).toContain("01/09/2026");
    expect(printed).toContain("30/09/2026");
    expect(printed).toContain("Paiement :");
    expect(printed).toContain("Virement");
    expect(printed).toContain("C.C.P N° :");
    expect(printed).toContain("0012345678");
    expect(printed).toContain("Clé :");
    expect(printed).toContain("67");
    expect(printed).toContain("Le :");
    expect(tpl).toContain("table.pay { width: 100%;");
    expect(tpl).not.toContain("width: 126.8mm");
  });

  it("prints BASE / QTÉ and TAUX and the amounts of the replacement body", () => {
    const doc = new DOMParser().parseFromString(printed, "text/html");
    const base = [...doc.querySelectorAll("tr")].find((tr) => tr.textContent?.includes("SALAIRE DE BASE"));
    const cells = [...(base?.querySelectorAll("td") ?? [])].map((td) => td.textContent?.trim());
    expect(cells).toEqual(["100", "SALAIRE DE BASE", "28,00 j", "40 000 / 30", "40 000,00", ""]);
    expect(printed).toContain("NET À PAYER");
    expect(printed).toContain("123 450,67");
    expect(printed).toContain("Cent vingt-trois mille quatre cent cinquante dinars algériens et soixante-sept centimes");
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
    expect(releveHtml).toContain("1,00 rot.");
    expect(releveHtml).toContain("1 000,00");
    expect(releve.rotations_text).toBe("1 A/R");
    expect(printed).not.toContain("2 774.22");
    expect(printed).not.toContain("8 241.76");
  });

  it("always prints the four movement columns and adds the others only when they have days", () => {
    const doc = new DOMParser().parseFromString(printed, "text/html");
    const table = doc.querySelector("table.mv");
    expect(table?.querySelector("thead")?.textContent).toContain("MOUVEMENTS DU MOIS");
    expect(table?.querySelector("th.caption")?.getAttribute("colspan")).toBe("7");
    const heads = [...(table?.querySelectorAll("thead tr:last-child th") ?? [])].map((th) => th.textContent?.trim());
    const cells = [...(table?.querySelectorAll("tbody td") ?? [])].map((td) => td.textContent?.trim());
    expect(heads).toEqual([
      "JOURS PRÉSENCE SITE",
      "JOURS CRP",
      "ROTATIONS (A/R)",
      "JOURS DU MOIS",
      "WeekEnd et Fériés du Mois",
      "Congés Annuel",
      "Congés Maladie",
    ]);
    expect(cells).toEqual(["20 j", "2 j", "0 A/R", "30 j", "4 j", "3 j", "1 j"]);
    expect(printed).not.toContain("Congé Sans Solde");
    expect(printed).not.toContain("Absences pour Décé");
    const january = slipToBulletin(
      { ...slip, period_month: 1, days_worked: 28, days_by_code: { P: 28, CRP: 3 } },
      DEFAULT_BULLETIN_SETTINGS,
      rates,
    );
    const januaryTable = new DOMParser().parseFromString(renderBulletinHtml(tpl, [january], ""), "text/html").querySelector("table.mv");
    expect([...(januaryTable?.querySelectorAll("thead tr:last-child th") ?? [])].map((th) => th.textContent?.trim())).toEqual([
      "JOURS PRÉSENCE SITE",
      "JOURS CRP",
      "ROTATIONS (A/R)",
      "JOURS DU MOIS",
    ]);
    expect([...(januaryTable?.querySelectorAll("tbody td") ?? [])].map((td) => td.textContent?.trim())).toEqual(["28 j", "3 j", "0 A/R", "31 j"]);
    const zeroCrp = slipToBulletin(
      { ...slip, days_by_code: { P: 22 } },
      DEFAULT_BULLETIN_SETTINGS,
      rates,
    );
    const zeroTable = new DOMParser().parseFromString(renderBulletinHtml(tpl, [zeroCrp], ""), "text/html").querySelector("table.mv");
    expect([...(zeroTable?.querySelectorAll("thead tr:last-child th") ?? [])].map((th) => th.textContent?.trim())).toContain("JOURS CRP");
    expect([...(zeroTable?.querySelectorAll("tbody td") ?? [])].map((td) => td.textContent?.trim())[1]).toBe("0 j");
    expect(printed).not.toContain("RÉCAPITULATIF DES CHARGES");
  });

  it("keeps the replacement section order and the letterhead colors", () => {
    const doc = new DOMParser().parseFromString(printed, "text/html");
    expect(doc.querySelector("table.treso thead")?.textContent).toContain("SUIVI TRÉSORERIE & COMPTE COURANT");
    expect(doc.querySelector("table.treso thead")?.textContent).toContain("SOLDE ANTÉRIEUR");
    expect(doc.querySelector("table.treso thead")?.textContent).toContain("VIREMENT BANCAIRE");
    expect(doc.querySelector("table.treso thead")?.textContent).toContain("SOLDE 421");
    expect(doc.querySelector("table.leave thead")?.textContent).toContain("COMPTEUR CONGÉ ANNUEL");
    expect(doc.querySelector("table.leave thead")?.textContent).toContain("ACQUIS MOIS");
    expect(doc.querySelector("table.leave thead")?.textContent).toContain("SOLDE FIN DE MOIS");
    expect(doc.querySelector("table.cot thead")?.textContent).toContain("COTISATIONS SOCIALES & IMPÔT");
    expect(tpl).toContain("background: #e2e8f0");
    expect(tpl).toContain("background: #f1f5f9");
    expect(tpl).toContain("#cbd5e1");
    expect(tpl).not.toContain("#0f2744");
    expect(tpl).not.toContain("#1e3a5f");
  });

  it("prints the south leave accrual and a January balance of 3,33 j", () => {
    expect(printed).toContain("+2,50 j / +0,83 j Sud");
    expect(model.leave_previous).toBe("26,64 j");
    const january = slipToBulletin(
      { ...slip, period_month: 1, days_by_code: { P: 28, CRP: 3 } },
      DEFAULT_BULLETIN_SETTINGS,
      rates,
    );
    const html = renderBulletinHtml(tpl, [january], "");
    expect(html).toContain("3,33 j");
    expect(january.leave_previous).toBe("0,00 j");
    expect(january.leave_balance).toBe("3,33 j");
  });

  it("prints the contribution rows, including CACOBATPH at zero", () => {
    const text = new DOMParser().parseFromString(printed, "text/html").body.textContent ?? "";
    for (const h of ["ORGANISME", "ASSIETTE (DA)", "TAUX SAL.", "PART SAL. (DA)", "TAUX PAT.", "PART PAT. (DA)", "CNAS", "FNPOS", "CACOBATPH", "IRG — Barème 2026"]) {
      expect(text).toContain(h);
    }
    expect(text).toContain("TOTAL DES CHARGES À PAYER (HORS NET : PART SAL. + PART PAT.)");
    const zero = slipToBulletin(
      { ...slip, cacobatph: 0, intemperies_employee: 0, intemperies_employer: 0 },
      DEFAULT_BULLETIN_SETTINGS,
      rates,
    );
    const zeroText = new DOMParser().parseFromString(renderBulletinHtml(tpl, [zero], ""), "text/html").body.textContent ?? "";
    expect(zero.cotisations.some((row) => row.organisme === "CACOBATPH" && row.part_pat === "0,00")).toBe(true);
    expect(zeroText).toContain("CACOBATPH");
    expect(zeroText).not.toContain("INTEMPÉRIES SAL.");
    expect(zeroText).not.toContain("INTEMPÉRIES PAT.");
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
    expect(printed).toContain("Empreinte de vérification (SHA-256)");
    expect(printed).toContain("MATRICULE :");
    expect(printed).toContain("EXERCICE");
    expect(model.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(printed).not.toContain("non payable");
    const percent = [...new DOMParser().parseFromString(printed, "text/html").querySelectorAll("tr")]
      .find((tr) => tr.textContent?.includes("RET. SÉCURITÉ SOCIALE"));
    expect(percent?.querySelectorAll("td")[2]?.textContent?.trim()).toBe("52 340,50");
    expect(percent?.querySelectorAll("td")[3]?.textContent?.trim()).toBe("9,00 %");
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
