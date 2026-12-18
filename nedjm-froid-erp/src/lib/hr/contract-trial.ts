import type { ResolvedCompliance } from "@/lib/hr/compliance";
import type { ContributionDef } from "@/lib/hr/contributions";
import type { IrgBracket, IrgRule } from "@/lib/hr/irg-calc";
import {
  computeSlip,
  slipEngineRates,
  type SlipEngine,
  type SlipResult,
} from "@/lib/hr/payroll-slip";
import type { PayrollAssignment, PayrollRubrique, SalaryUnit } from "@/lib/hr/payroll-calc";

/** April has 30 days, so a trial of 30 days is a complete month. */
export const TRIAL_YEAR = 2026;
export const TRIAL_MONTH = 4;
export const TRIAL_DAYS = 30;

const EMPLOYEE = "trial-employee";
const CONTRACT = "trial-contract";
const SITE = "trial-site";

export type TrialAmount = { rubrique_id: string; amount: number; unit: SalaryUnit };

export type TrialDraft = {
  base: number;
  work: TrialAmount[];
  crp: TrialAmount[];
  site: TrialAmount[];
};

export type TrialSlipView = {
  kind: "work" | "recovery";
  title_fr: string;
  title_ar: string;
  days: number;
  lines: { code: string; label_fr: string; quantity: number; amount: number }[];
  gross: number;
  cnas: number;
  irg: number;
  net: number;
};

function assignment(line: TrialAmount, scope: "WORK" | "CRP", where: "contract" | "site"): PayrollAssignment {
  return {
    rubrique_id: line.rubrique_id,
    employee_id: null,
    site_id: where === "site" ? SITE : null,
    contract_id: where === "contract" ? CONTRACT : null,
    amount: line.amount,
    unit: line.unit,
    is_active: true,
    period_scope: scope,
  };
}

export function trialAssignments(draft: TrialDraft): PayrollAssignment[] {
  return [
    ...draft.site.map((line) => assignment(line, "WORK", "site")),
    ...draft.work.map((line) => assignment(line, "WORK", "contract")),
    ...draft.crp.map((line) => assignment(line, "CRP", "contract")),
  ];
}

function subjectDays(kind: "work" | "recovery") {
  return {
    coveredDays: TRIAL_DAYS,
    contractCount: 1,
    daysPaid: TRIAL_DAYS,
    daysPresence: TRIAL_DAYS,
    daysCrp: kind === "recovery" ? TRIAL_DAYS : 0,
    daysCrpPresence: kind === "recovery" ? TRIAL_DAYS : 0,
    annualLeaveDays: 0,
  };
}

export function runContractTrial(input: {
  draft: TrialDraft;
  rubriques: PayrollRubrique[];
  compliance: ResolvedCompliance;
  rates?: ReturnType<typeof slipEngineRates>;
  irg: { brackets: IrgBracket[]; rulesByCategory: Record<string, IrgRule[]> };
  contributionDefs?: readonly ContributionDef[];
  legalVars?: Readonly<Record<string, number>>;
}): { work: SlipResult; recovery: SlipResult } {
  const rates = input.rates ?? slipEngineRates(input.legalVars ?? {});
  const engine: SlipEngine = {
    ...rates,
    contributionDefs: input.contributionDefs ?? [],
    legalVars: input.legalVars ?? {},
    irg: input.irg,
    rubriques: input.rubriques,
    assignments: trialAssignments(input.draft),
    exceptions: [],
    grid: [],
  };
  const run = (kind: "work" | "recovery") =>
    computeSlip({
      year: TRIAL_YEAR,
      month: TRIAL_MONTH,
      engine,
      subject: {
        contract: {
          id: CONTRACT,
          employee_id: EMPLOYEE,
          site_id: SITE,
          poste_id: null,
          grade: null,
        },
        employee: { matricule: "ESSAI", nss: null },
        ...subjectDays(kind),
        salary: { base: input.draft.base, net: 0 },
        compliance: input.compliance,
        overtimeHours: {},
        exitLines: null,
        advances: [],
        deductedElsewhere: new Map(),
      },
    });
  return { work: run("work"), recovery: run("recovery") };
}

export function trialSlipView(kind: "work" | "recovery", slip: SlipResult): TrialSlipView {
  const sum = slip.summary;
  return {
    kind,
    title_fr: kind === "work" ? "30 jours travaillés" : "30 jours de récupération",
    title_ar: kind === "work" ? "30 يوم عمل" : "30 يوم عطلة استرجاعية",
    days: TRIAL_DAYS,
    lines: slip.lines
      .filter((line) => line.code === "BASE" || Math.abs(line.amount) >= 0.005)
      .map((line) => ({
        code: line.code,
        label_fr: line.label_fr,
        quantity: line.quantity,
        amount: line.amount,
      })),
    gross: sum.gross_cotisable,
    cnas: sum.employee_ss,
    irg: sum.irg_amount,
    net: sum.net_payable,
  };
}
