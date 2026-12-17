"use server";

import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_CNAS_REGIME, DEFAULT_IRG_ZONE, resolveCompliance, type ComplianceOverride } from "@/lib/hr/compliance";
import { loadComplianceContext } from "@/lib/hr/compliance-load";
import { runContractTrial, trialSlipView, type TrialAmount, type TrialSlipView } from "@/lib/hr/contract-trial";
import { loadIrgEngine } from "@/lib/hr/irg-engine-load";
import { legalVarsAsOf, loadContributionDefs } from "@/lib/hr/legal-vars-as-of";
import { isSalaryCategory, type PayrollRubrique, type SalaryNature, type SalaryUnit } from "@/lib/hr/payroll-calc";
import { slipEngineRates } from "@/lib/hr/payroll-slip";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

const UNITS = new Set<SalaryUnit>(["day", "month", "percent", "presence_day", "month_days"]);
const NATURES = new Set<SalaryNature>(["indemnite", "prime", "rappel", "remboursement", "retenue"]);

export type TrialRequest = {
  base: number;
  siteId: string;
  activityId: string;
  employeeIrgCategory: string | null;
  cnasRegime: string;
  irgOption: string;
  irgZone: string;
  irgRate: number;
  cacoOption: "" | "BOTH" | "CONGES" | "INTEMPERIES" | "NONE";
  work: TrialAmount[];
  crp: TrialAmount[];
  site: TrialAmount[];
};

function linesOf(raw: TrialAmount[] | undefined): TrialAmount[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((line) => {
    const amount = Number(line?.amount);
    const unit = line?.unit;
    if (!line?.rubrique_id || !Number.isFinite(amount) || !UNITS.has(unit)) return [];
    return [{ rubrique_id: line.rubrique_id, amount, unit }];
  });
}

function overrides(input: TrialRequest, start: string): ComplianceOverride[] {
  const rows: ComplianceOverride[] = [];
  if (input.irgOption) {
    rows.push({
      id: "trial-irg",
      contract_id: "trial",
      domain: "IRG",
      option_code: input.irgOption,
      params: { zone_code: input.irgZone, rate: input.irgRate },
      reason: "Essai",
      effective_from: start,
      effective_to: null,
    });
  }
  if (input.cacoOption) {
    rows.push({
      id: "trial-caco",
      contract_id: "trial",
      domain: "CACOBATPH",
      option_code: "MANUAL",
      params: {
        conges: input.cacoOption === "BOTH" || input.cacoOption === "CONGES",
        intemperies: input.cacoOption === "BOTH" || input.cacoOption === "INTEMPERIES",
      },
      reason: "Essai",
      effective_from: start,
      effective_to: null,
    });
  }
  return rows;
}

/** Two trial payslips for the contract being typed: 30 worked days, then 30 recovery days. */
export async function previewContractTrial(
  input: TrialRequest,
): Promise<ActionResult<{ work: TrialSlipView; recovery: TrialSlipView }>> {
  const workspace = await getWorkspaceProfile();
  if (!workspace) return { ok: false, error: "Session expirée." };
  const supabase = await createClient();
  const asOf = new Date().toISOString().slice(0, 10);
  const periodStart = `${asOf.slice(0, 8)}01`;
  let vars: Record<string, number>;
  try {
    vars = await legalVarsAsOf(supabase, asOf);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Variables légales illisibles." };
  }
  const [irg, contrib, ctx, rubriques, activity] = await Promise.all([
    loadIrgEngine(supabase, periodStart),
    loadContributionDefs(supabase, asOf),
    loadComplianceContext(supabase, {
      contractIds: [],
      siteIds: input.siteId ? [input.siteId] : [],
      employeeIds: [],
      asOf,
    }),
    supabase
      .from("hr_salary_rubriques")
      .select("id, code, label_ar, label_fr, nature, unit, category, cotisable, taxable, is_active"),
    input.activityId
      ? supabase
          .from("ref_activity_codes")
          .select("applies_cacobatph, applies_intemperies")
          .eq("id", input.activityId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (!irg.ok) return irg;
  if (!contrib.ok) return contrib;
  if (!ctx.ok) return ctx;
  if (rubriques.error) return { ok: false, error: rubriques.error.message };
  if (activity.error) return { ok: false, error: activity.error.message };

  const dictionary: PayrollRubrique[] = (rubriques.data ?? []).flatMap((row) => {
    const nature = String(row.nature) as SalaryNature;
    const unit = String(row.unit) as SalaryUnit;
    if (!isSalaryCategory(row.category) || !NATURES.has(nature) || !UNITS.has(unit)) return [];
    return [
      {
        id: row.id,
        code: row.code,
        label_ar: row.label_ar,
        label_fr: row.label_fr,
        nature,
        unit,
        category: row.category,
        cotisable: row.cotisable,
        taxable: row.taxable,
        is_active: row.is_active,
      },
    ];
  });
  const compliance = resolveCompliance({
    overrides: overrides(input, periodStart),
    periodStart,
    periodEnd: asOf,
    employeeIrgCategory: input.employeeIrgCategory,
    socialProfileCode: input.cnasRegime || DEFAULT_CNAS_REGIME,
    siteZoneCode: (input.siteId && ctx.data.siteZone.get(input.siteId)?.code) || DEFAULT_IRG_ZONE,
    activity: {
      cacobatph: Boolean(activity.data?.applies_cacobatph),
      intemperies: Boolean(activity.data?.applies_intemperies),
    },
    vars,
    zones: ctx.data.zones,
    regimes: ctx.data.regimes,
  });
  const slips = runContractTrial({
    draft: { base: Number(input.base) || 0, work: linesOf(input.work), crp: linesOf(input.crp), site: linesOf(input.site) },
    rubriques: dictionary,
    compliance,
    rates: slipEngineRates(vars),
    irg: { brackets: irg.data.brackets, rulesByCategory: irg.data.rulesByCategory },
    contributionDefs: contrib.data,
    legalVars: vars,
  });
  return {
    ok: true,
    data: {
      work: trialSlipView("work", slips.work),
      recovery: trialSlipView("recovery", slips.recovery),
    },
  };
}
