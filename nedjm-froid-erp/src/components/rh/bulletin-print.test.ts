import { describe, expect, it } from "vitest";
import { buildBulletinLines, formatDa, formatDateDot, renderBulletinHtml, slipToBulletin } from "@/components/rh/bulletin-print";
import { seededTemplate } from "@/lib/doc/migration-templates";

const TPL = seededTemplate("bulletin_paie");
const buildBulletinHtml = (models: Parameters<typeof renderBulletinHtml>[1], origin = "") => renderBulletinHtml(TPL, models, origin);
import { DEFAULT_BULLETIN_SETTINGS } from "@/lib/hr/bulletin-settings";

describe("bulletin GAS layout helpers", () => {
  it("formats amounts like 21.000,00", () => {
    expect(formatDa(21000)).toBe("21.000,00");
    expect(formatDa(2457)).toBe("2.457,00");
  });

  it("formats dates as dd.mm.yyyy", () => {
    expect(formatDateDot("1991-12-28")).toBe("28.12.1991");
  });

  it("prints the activity abbreviation beside the profession", () => {
    const model = slipToBulletin(
      {
        employee_name: "Saïd Fredj",
        matricule: "031",
        poste_fr: "Technicien Supérieur HVAC",
        activity_regime: "MAINTENANCE",
        period_year: 2026,
        period_month: 1,
        days_worked: 30,
        days_paid: 30,
        gross_amount: 21000,
        employee_ss: 0,
        employer_ss: 0,
        cacobatph: 0,
        irg_amount: 0,
        net_payable: 21000,
        lines: [],
      },
      DEFAULT_BULLETIN_SETTINGS,
    );
    expect(model.values.fonction.endsWith(" MAINT.")).toBe(true);
    expect(model.values.fonction.length).toBeLessThanOrEqual(30);
    expect(model.values.fonction).not.toBe("TECHNICIEN SUPERIEUR HVAC");
  });

  it("shows one bulletin row when work and recovery share the rubrique", () => {
    const rows = buildBulletinLines({
      lines: [
        { code: "302", label_fr: "Salissure", nature: "indemnite", unit: "month_days", category: "2", quantity: 19, unit_amount: 935.05, amount: 634.5 },
        { code: "302", label_fr: "Salissure (récupération)", nature: "indemnite", unit: "month_days", category: "2", quantity: 9, unit_amount: 935.05, amount: 300.55 },
        { code: "922", label_fr: "Remboursement retenue (récupération)", nature: "indemnite", unit: "month_days", category: "5", quantity: 9, unit_amount: 65000, amount: 20892.86 },
      ],
      daysPaid: 19,
      periodYear: 2026,
      periodMonth: 2,
      grossCotisable: 935.05,
      employeeSs: 0,
      irgBase: 0,
      irgAmount: 0,
      ssRatePct: 9,
      settings: DEFAULT_BULLETIN_SETTINGS,
    });
    const salissure = rows.filter((row) => row.code === "302");
    expect(salissure).toHaveLength(1);
    expect(salissure[0]).toMatchObject({ label: "SALISSURE", nbr: 28, gain: 935.05 });
    expect(rows.some((row) => row.code === "922")).toBe(true);
  });

  it("puts SS and IRG from the modèle, not hardcoded codes", () => {
    const rows = buildBulletinLines({
      lines: [
        {
          code: "BASE",
          label_fr: "Salaire de base",
          nature: "indemnite",
          unit: "month",
          quantity: 1,
          unit_amount: 21000,
          amount: 21000,
        },
      ],
      daysPaid: 31,
      periodYear: 2026,
      periodMonth: 1,
      grossCotisable: 27300,
      employeeSs: 2457,
      irgBase: 30000,
      irgAmount: 0,
      ssRatePct: 9,
      settings: DEFAULT_BULLETIN_SETTINGS,
    });
    expect(rows[0]?.code).toBe(DEFAULT_BULLETIN_SETTINGS.base_code);
    expect(rows[0]?.nombre).toBe(31);
    expect(rows[0]?.taux).toBeCloseTo(21000 / 31, 2);
    expect(rows[0]?.tauxSuffix).toBe(" DA/j");
    expect(rows.find((r) => r.code === DEFAULT_BULLETIN_SETTINGS.ss_code)?.retenue).toBe(2457);
    expect(rows.find((r) => r.code === DEFAULT_BULLETIN_SETTINGS.irg_code)).toBeUndefined();
  });

  it("builds net and charges from the slip", () => {
    const model = slipToBulletin(
      {
        employee_name: "Chine Aboubakr",
        matricule: "031",
        period_year: 2026,
        period_month: 1,
        days_worked: 31,
        days_paid: 31,
        gross_amount: 27300,
        employee_ss: 2457,
        employer_ss: 7098,
        cacobatph: 0,
        irg_amount: 0,
        net_payable: 120000,
        lines: [
          {
            code: "BASE",
            label_fr: "Salaire de base",
            nature: "indemnite",
            unit: "month",
            quantity: 1,
            unit_amount: 21000,
            amount: 21000,
            taxable: true,
          },
        ],
      },
      DEFAULT_BULLETIN_SETTINGS,
      { ss_pct: 9, pat_pct: 26, caco_pct: 12.21 },
    );
    expect(model.period_text).toBe("Janvier / 2026");
    expect(model.charges_totales).toBe(9555);
    expect(model.cout_global).toBe(129555);
    expect(model.values.employee_name).toBe("CHINE ABOUBAKR");
  });

  it("prints a closed-contract review slip without an account and marked unpaid", () => {
    const model = slipToBulletin({
      employee_name: "Brouq Ahmed Tarek",
      matricule: "014",
      period_year: 2025,
      period_month: 4,
      days_worked: 22,
      days_paid: 22,
      gross_amount: 45000,
      employee_ss: 4050,
      employer_ss: 11700,
      cacobatph: 0,
      irg_amount: 0,
      net_payable: 40950,
      payment_mode_code: "CCP",
      account_no: "00799999001234567890",
      account_key: "12",
      review_only: true,
      lines: [
        { code: "BASE", label_fr: "Salaire de base", nature: "indemnite", unit: "month", quantity: 1, unit_amount: 45000, amount: 45000 },
      ],
    });
    expect(model.review_only).toBe(true);
    expect(model.account_no).toBe("");
    expect(model.account_key).toBe("");
    expect(model.values.account_no).toBe("");
    expect(model.payment_mode).toBe("Revue uniquement");
    expect(model.period_text).toContain("للمراجعة فقط");
    const html = buildBulletinHtml([model]);
    expect(html).toContain("غير قابل للصرف");
    expect(html).not.toContain("00799999001234567890");
  });

  it("prints the employee share of added contributions as deductions and counts both shares in charges", () => {
    const model = slipToBulletin({
      employee_name: "Test",
      matricule: "001",
      period_year: 2026,
      period_month: 9,
      days_worked: 30,
      days_paid: 30,
      gross_amount: 40000,
      employee_ss: 3600,
      employer_ss: 10200,
      cacobatph: 0,
      extra_employee: 200,
      extra_employer: 400,
      extra_contributions: [
        { code: "992", label_fr: "Retraite anticipée", part: "EMPLOYEE", rate: 0.005, base_amount: 40000, amount: 200 },
        { code: "993", label_fr: "Formation", part: "EMPLOYER", rate: 0.01, base_amount: 40000, amount: 400 },
      ],
      irg_amount: 0,
      net_payable: 36200,
      lines: [
        { code: "BASE", label_fr: "Salaire de base", nature: "indemnite", unit: "month", quantity: 1, unit_amount: 40000, amount: 40000 },
      ],
    });
    const extra = model.lines.find((l) => l.code === "992");
    expect(extra).toMatchObject({ label: "RETRAITE ANTICIPÉE", nombre: 40000, taux: 0.5, retenue: 200 });
    expect(model.lines.find((l) => l.code === "993")).toBeUndefined();
    expect(model.charges_salariales).toBe(3800);
    expect(model.charges_patronales).toBe(10600);
  });

  it("prints the 0.5% FOS in its own box, apart from the employer CNAS share", () => {
    const model = slipToBulletin(
      {
        employee_name: "Test",
        matricule: "001",
        period_year: 2026,
        period_month: 9,
        days_worked: 30,
        days_paid: 30,
        gross_amount: 40000,
        employee_ss: 3600,
        employer_ss: 10200,
        cacobatph: 0,
        irg_amount: 0,
        net_payable: 36400,
        lines: [
          { code: "BASE", label_fr: "Salaire de base", nature: "indemnite", unit: "month", quantity: 1, unit_amount: 40000, amount: 40000 },
        ],
      },
      DEFAULT_BULLETIN_SETTINGS,
      { ss_pct: 9, pat_pct: 25, fos_pct: 0.5, caco_pct: null },
    );
    expect(model.employer_ss).toBe(10000);
    expect(model.fos_amount).toBe(200);
    expect(model.charges_patronales).toBe(10200);
    const html = buildBulletinHtml([model]);
    expect(html).toContain("FOS 0.5%");
    expect(html).toContain("200,00");
  });

  it("drops extra zero lines and prints on the company letterhead", () => {
    const rows = buildBulletinLines({
      lines: [
        {
          code: "BASE",
          label_fr: "Salaire de base",
          nature: "indemnite",
          unit: "month",
          quantity: 1,
          unit_amount: 21000,
          amount: 21000,
        },
        {
          code: "PANIER",
          label_fr: "Panier",
          nature: "indemnite",
          unit: "day",
          quantity: 0,
          unit_amount: 0,
          amount: 0,
        },
      ],
      daysPaid: 31,
      periodYear: 2026,
      periodMonth: 1,
      grossCotisable: 21000,
      employeeSs: 1890,
      irgBase: 0,
      irgAmount: 0,
      ssRatePct: 9,
      settings: DEFAULT_BULLETIN_SETTINGS,
    });
    expect(rows.some((r) => r.code === "PANIER")).toBe(false);
    const html = buildBulletinHtml(
      [
        slipToBulletin(
          {
            employee_name: "Test",
            matricule: "001",
            period_year: 2026,
            period_month: 1,
            days_worked: 20,
            days_paid: 20,
            gross_amount: 21000,
            employee_ss: 1890,
            employer_ss: 0,
            cacobatph: 0,
            irg_amount: 0,
            net_payable: 19110,
            lines: [
              {
                code: "BASE",
                label_fr: "Salaire de base",
                nature: "indemnite",
                unit: "month",
                quantity: 1,
                unit_amount: 21000,
                amount: 21000,
              },
            ],
          },
          { ...DEFAULT_BULLETIN_SETTINGS, preprinted_paper: false },
          { ss_pct: 9, pat_pct: 26, caco_pct: null },
        ),
      ],
      "https://nedjm-froid-erp.vercel.app",
    );
    expect(html).toContain('class="letterhead-img"');
    expect(html).toContain("/hr-letterhead.png");
    const preprinted = buildBulletinHtml(
      [
        slipToBulletin(
          {
            employee_name: "Test",
            matricule: "001",
            period_year: 2026,
            period_month: 1,
            days_worked: 20,
            days_paid: 20,
            gross_amount: 21000,
            employee_ss: 1890,
            employer_ss: 0,
            cacobatph: 0,
            irg_amount: 0,
            net_payable: 19110,
            lines: [],
          },
          DEFAULT_BULLETIN_SETTINGS,
        ),
      ],
      "https://nedjm-froid-erp.vercel.app",
    );
    expect(preprinted).not.toContain("/hr-letterhead.png");
    expect(html).toContain("@page { size: A4; margin: 0; }");
  });

  it("orders class 1, 2, CNAS 9%, class 3, IRG, class 4, class 5 with signed retenues", () => {
    const line = (code: string, category: string, amount: number) => ({
      code,
      label_fr: `R${code}`,
      nature: "indemnite" as const,
      unit: "month" as const,
      category,
      quantity: 1,
      unit_amount: Math.abs(amount),
      amount,
    });
    const rows = buildBulletinLines({
      lines: [
        line("502", "5", 300),
        line("501", "5", -1500),
        line("405", "4", 900),
        line("302", "3", 8000),
        line("201", "2", 2000),
        line("111", "1", 4000),
        line("BASE", "1", 40000),
      ],
      daysPaid: 30,
      periodYear: 2026,
      periodMonth: 1,
      grossCotisable: 46000,
      employeeSs: 4140,
      irgBase: 49860,
      irgAmount: 3000,
      ssRatePct: 9,
      settings: DEFAULT_BULLETIN_SETTINGS,
    });
    const { ss_code, irg_code } = DEFAULT_BULLETIN_SETTINGS;
    expect(rows.map((r) => r.code)).toEqual([
      "100",
      "111",
      "201",
      ss_code,
      "302",
      irg_code,
      "405",
      "501",
      "502",
    ]);
    expect(rows.find((r) => r.code === "501")).toMatchObject({ gain: null, retenue: 1500 });
    expect(rows.find((r) => r.code === "502")).toMatchObject({ gain: null, retenue: 300 });
  });

  it("sorts print lines by class and writes DA / % / DA/j", () => {
    const rows = buildBulletinLines({
      lines: [
        {
          code: "302",
          label_fr: "Panier",
          nature: "prime",
          unit: "day",
          category: "3",
          quantity: 20,
          unit_amount: 400,
          amount: 8000,
        },
        {
          code: "111",
          label_fr: "IEP",
          nature: "indemnite",
          unit: "percent",
          category: "1",
          quantity: 1,
          unit_amount: 10,
          amount: 4000,
        },
        {
          code: "BASE",
          label_fr: "Salaire de base",
          nature: "indemnite",
          unit: "month",
          category: "1",
          quantity: 1,
          unit_amount: 40000,
          amount: 40000,
        },
      ],
      daysPaid: 20,
      periodYear: 2026,
      periodMonth: 1,
      grossCotisable: 48000,
      employeeSs: 4320,
      irgBase: 0,
      irgAmount: 0,
      ssRatePct: 9,
      settings: DEFAULT_BULLETIN_SETTINGS,
    });
    expect(rows.map((r) => r.code).slice(0, 4)).toEqual([
      "100",
      "111",
      DEFAULT_BULLETIN_SETTINGS.ss_code,
      "302",
    ]);
    const base = rows.find((r) => r.code === "100");
    expect(base?.nombre).toBe(20);
    expect(base?.taux).toBeCloseTo(40000 / 31, 2);
    expect(base?.tauxSuffix).toBe(" DA/j");
    const panier = rows.find((r) => r.code === "302");
    expect(panier?.nombre).toBe(20);
    expect(panier?.taux).toBe(400);
    expect(panier?.tauxSuffix).toBe(" DA/j");
    const iep = rows.find((r) => r.code === "111");
    expect(iep?.tauxSuffix).toBe(" %");
    const html = buildBulletinHtml(
      [
        slipToBulletin(
          {
            employee_name: "Test",
            matricule: "001",
            period_year: 2026,
            period_month: 1,
            days_worked: 20,
            days_paid: 20,
            gross_amount: 48000,
            employee_ss: 4320,
            employer_ss: 0,
            cacobatph: 0,
            irg_amount: 0,
            net_payable: 43680,
            lines: [
              {
                code: "BASE",
                label_fr: "Salaire de base",
                nature: "indemnite",
                unit: "month",
                quantity: 1,
                unit_amount: 40000,
                amount: 40000,
              },
            ],
          },
          DEFAULT_BULLETIN_SETTINGS,
          { ss_pct: 9, pat_pct: 26, caco_pct: null },
        ),
      ],
      "https://nedjm-froid-erp.vercel.app",
    );
    expect(html).toContain(" DA");
    expect(html).toContain(" %");
  });

  it("prints intempéries on the bulletin when the CACOBATPH activity applies", () => {
    const rows = buildBulletinLines({
      lines: [
        {
          code: "BASE",
          label_fr: "Salaire de base",
          nature: "indemnite",
          unit: "month",
          quantity: 1,
          unit_amount: 40000,
          amount: 40000,
        },
      ],
      daysPaid: 30,
      periodYear: 2026,
      periodMonth: 1,
      grossCotisable: 40000,
      employeeSs: 3600,
      irgBase: 36400,
      irgAmount: 1500,
      ssRatePct: 9,
      intemperiesEmployee: 150,
      intemperiesRatePct: 0.375,
      settings: DEFAULT_BULLETIN_SETTINGS,
    });
    const intemp = rows.find((r) => r.code === DEFAULT_BULLETIN_SETTINGS.intemp_code);
    expect(intemp?.retenue).toBe(150);
    expect(intemp?.nombre).toBe(40000);
    expect(intemp?.taux).toBe(0.375);
    const irg = rows.find((r) => r.code === DEFAULT_BULLETIN_SETTINGS.irg_code);
    expect(irg?.nombre).toBe(36400);
    expect(irg?.retenue).toBe(1500);
    const html = buildBulletinHtml(
      [
        slipToBulletin(
          {
            employee_name: "Test",
            matricule: "001",
            period_year: 2026,
            period_month: 1,
            days_worked: 26,
            days_paid: 30,
            gross_amount: 40000,
            employee_ss: 3600,
            employer_ss: 10200,
            cacobatph: 4884,
            intemperies_employee: 150,
            intemperies_employer: 150,
            irg_base: 36400,
            irg_amount: 1500,
            net_payable: 34750,
            lines: [
              {
                code: "BASE",
                label_fr: "Salaire de base",
                nature: "indemnite",
                unit: "month",
                quantity: 1,
                unit_amount: 40000,
                amount: 40000,
                taxable: true,
              },
            ],
          },
          DEFAULT_BULLETIN_SETTINGS,
          { ss_pct: 9, pat_pct: 25.5, caco_pct: 12.21, intemp_sal_pct: 0.375, intemp_pat_pct: 0.375 },
        ),
      ],
      "https://nedjm-froid-erp.vercel.app",
    );
    expect(html).toContain("RET. INTEMPERIES");
    expect(html).toContain("Intempéries sal.");
    expect(html).toContain("Congés Annuels");
  });

  it("prints the principal IRG scale and the two secondary scales", () => {
    const html = buildBulletinHtml([
      slipToBulletin(
        {
          employee_name: "Test",
          matricule: "001",
          period_year: 2026,
          period_month: 9,
          days_worked: 22,
          days_paid: 22,
          gross_amount: 80000,
          employee_ss: 7200,
          employer_ss: 20400,
          cacobatph: 0,
          irg_base: 40000,
          irg_amount: 3100,
          net_payable: 69700,
          lines: [],
        },
        DEFAULT_BULLETIN_SETTINGS,
        { ss_pct: 9, pat_pct: 25, caco_pct: null, intemp_sal_pct: null, intemp_pat_pct: null },
        {
          brackets: [
            { min_annual: 0, max_annual: 240000, rate: 0 },
            { min_annual: 240001, max_annual: 480000, rate: 0.23 },
          ],
          rulesByCategory: {
            STANDARD: [
              { kind: "EXEMPTION_THRESHOLD", params: { monthly_max: 30000 }, formula: null },
              { kind: "ABATEMENT_ON_TAX", params: { rate: 0.4, min_monthly: 1000, max_monthly: 1500 }, formula: null },
              {
                kind: "LISSAGE",
                params: { monthly_min: 30001, monthly_max: 35000 },
                formula: "[IRG_AFTER_ABATEMENT] * (137/51) - (27925/8)",
              },
            ],
          },
        },
      ),
    ]);
    const model = slipToBulletin(
      {
        employee_name: "Test",
        matricule: "001",
        period_year: 2026,
        period_month: 9,
        days_worked: 22,
        days_paid: 22,
        gross_amount: 80000,
        employee_ss: 7200,
        employer_ss: 20400,
        cacobatph: 0,
        irg_base: 40000,
        irg_amount: 3100,
        net_payable: 69700,
        lines: [],
      },
      DEFAULT_BULLETIN_SETTINGS,
      { ss_pct: 9, pat_pct: 25, caco_pct: null, intemp_sal_pct: null, intemp_pat_pct: null },
      {
        brackets: [
          { min_annual: 0, max_annual: 240000, rate: 0 },
          { min_annual: 240001, max_annual: 480000, rate: 0.23 },
        ],
        rulesByCategory: {
          STANDARD: [
            { kind: "EXEMPTION_THRESHOLD", params: { monthly_max: 30000 }, formula: null },
            { kind: "ABATEMENT_ON_TAX", params: { rate: 0.4, min_monthly: 1000, max_monthly: 1500 }, formula: null },
            {
              kind: "LISSAGE",
              params: { monthly_min: 30001, monthly_max: 35000 },
              formula: "[IRG_AFTER_ABATEMENT] * (137/51) - (27925/8)",
            },
          ],
        },
      },
    );
    expect(model.irg?.brackets[1]).toEqual({ from: 240001, to: 480000, rate_pct: 23 });
    expect(model.irg?.abatement).toEqual({ rate_pct: 40, min: 1000, max: 1500 });
    expect(model.irg?.exempt_max).toBe(30000);
    expect(model.irg?.lissage).toEqual({ min: 30001, max: 35000 });
    expect(model.irg?.mode).toBe("BAREME");
    expect(model.irg?.amount).toBe(3100);
    expect(html).not.toContain("Barème principal");
    expect(html).toContain("RET. I.R.G.</td>\n        <td class=\"num\">40.000,00</td>\n        <td class=\"num\"></td>");
    const linesTable = html.slice(html.indexOf('<table class="lines">'), html.indexOf("</table>"));
    expect(linesTable).not.toContain("Totaux");
    expect(html).toContain('class="totaux"');
    expect(html).toContain("text-align: center");
    expect(html).toContain("vertical-align: middle");
    expect(html).toContain("border-radius: 8px");
    expect(html).not.toContain("Congés Annuels");
    expect(html).not.toContain("Intempéries");
  });
});
