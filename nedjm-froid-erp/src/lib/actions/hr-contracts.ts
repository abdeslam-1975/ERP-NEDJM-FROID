"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { hrContractSchema } from "@/lib/validations/hr";
import { replaceContractSalaryLines } from "@/lib/actions/hr-salary";
import { signalPayrollInputChange } from "@/lib/hr/payroll-input-signal";
import { payrollSignalNotice } from "@/lib/decisions/catalog";
import { pickRenewalSource, renewalPlan } from "@/lib/hr/document-lot";
import {
  isPrincipalExclusionError,
  planPrincipalClose,
} from "@/lib/hr/principal-contract";
import { contractAttributesSchema } from "@/lib/contracts/attributes-schema";
import { withdrawContractArchive } from "@/lib/hr/contract-archive";
import {
  absenceForPoste,
  absenceRules,
  asStoredClientTerms,
  citationsFromExtraction,
  citePenaltyRules,
  clientTermsKey,
  describedPenalties,
  laborPostes,
  posteMatchesLabor,
  storedClientTerms,
  storedFromWorkerTerms,
  transferableClauses,
  workerTerms,
  type StoredClientTerms,
  type WorkerTerm,
} from "@/lib/hr/client-contract-terms";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type HrContractRow = {
  id: string;
  employee_id: string;
  site_id: string;
  activity_code_id: string;
  contract_type_code: string | null;
  work_regime_code: string | null;
  cnas_regime_code: string | null;
  poste_ar: string | null;
  poste_fr: string | null;
  qualification_code: string | null;
  poste_id: string | null;
  grade: string | null;
  agency_id: string | null;
  interim_daily_rate: number | null;
  affectation_principale: boolean;
  salaire_base_monthly: number;
  salaire_net_ref_monthly: number;
  salaire_net_recup_monthly: number | null;
  start_date: string;
  end_date: string | null;
  status: string;
  last_name: string;
  first_name: string;
  employee_name: string;
  matricule: string;
  site_name: string;
  client_contract_id: string | null;
  client_terms: StoredClientTerms | null;
  contract_number: string | null;
};

function asStoredTerms(value: unknown): StoredClientTerms | null {
  return asStoredClientTerms(value);
}

function revalidate() {
  revalidatePath("/rh");
  revalidatePath("/rh/contrats");
  revalidatePath("/rh/documents", "layout");
  revalidatePath("/rh/employes");
  revalidatePath("/rh/paie");
  revalidatePath("/rh/paie/bulletins");
  revalidatePath("/rh/paie/social");
  revalidatePath("/rh/paie/fiscal");
}

export async function listHrContracts(options?: { refresh?: boolean }): Promise<ActionResult<HrContractRow[]>> {
  const supabase = await createClient();
  // Dated assignment changes whose month has come: the displayed site follows (failures only delay the display).
  // Screens that only read the list skip this pass; the contracts register still runs it.
  if (options?.refresh !== false) await supabase.rpc("hr_contract_assignments_refresh_due");
  const { data, error } = await supabase
    .from("hr_contracts")
    .select(
      `
      id, employee_id, site_id, activity_code_id, contract_type_code, work_regime_code, cnas_regime_code,
      poste_ar, poste_fr, qualification_code, poste_id, grade, agency_id, interim_daily_rate, affectation_principale,
      salaire_base_monthly, salaire_net_ref_monthly, salaire_net_recup_monthly,
      start_date, end_date, status, contract_number, client_contract_id, client_terms,
      employee:hr_employees ( matricule, last_name, first_name ),
      site:ref_sites ( name_fr )
    `,
    )
    .order("start_date", { ascending: false })
    .limit(1000);
  if (error) return { ok: false, error: error.message };

  return {
    ok: true,
    data: (data ?? []).map((row) => {
      const emp = Array.isArray(row.employee) ? row.employee[0] : row.employee;
      const site = Array.isArray(row.site) ? row.site[0] : row.site;
      return {
        id: row.id,
        employee_id: row.employee_id,
        site_id: row.site_id,
        activity_code_id: row.activity_code_id,
        contract_type_code: row.contract_type_code,
        work_regime_code: row.work_regime_code,
        cnas_regime_code: row.cnas_regime_code ?? null,
        poste_ar: row.poste_ar,
        poste_fr: row.poste_fr,
        qualification_code: row.qualification_code,
        poste_id: row.poste_id ?? null,
        grade: row.grade ?? null,
        agency_id: row.agency_id ?? null,
        interim_daily_rate: row.interim_daily_rate == null ? null : Number(row.interim_daily_rate),
        affectation_principale: row.affectation_principale,
        salaire_base_monthly: Number(row.salaire_base_monthly),
        salaire_net_ref_monthly: Number(row.salaire_net_ref_monthly),
        salaire_net_recup_monthly:
          row.salaire_net_recup_monthly == null
            ? null
            : Number(row.salaire_net_recup_monthly),
        start_date: row.start_date,
        end_date: row.end_date,
        status: row.status,
        last_name: emp?.last_name ?? "",
        first_name: emp?.first_name ?? "",
        employee_name: `${emp?.last_name ?? ""} ${emp?.first_name ?? ""}`.trim(),
        matricule: emp?.matricule ?? "",
        site_name: site?.name_fr ?? "",
        client_contract_id: row.client_contract_id ?? null,
        client_terms: asStoredTerms(row.client_terms),
        contract_number: typeof row.contract_number === "string" && row.contract_number.trim() ? row.contract_number : null,
      };
    }),
  };
}

/** Short contract rows so a mission or a leave title can follow the worker's contract. */
export async function listMissionContractHints(): Promise<
  ActionResult<
    {
      employee_id: string;
      site_id: string;
      poste_fr: string | null;
      poste_ar: string | null;
      affectation_principale: boolean;
      status: string;
      start_date: string;
    }[]
  >
> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("hr_contracts")
    .select("employee_id, site_id, poste_fr, poste_ar, affectation_principale, status, start_date")
    .in("status", ["ACTIVE", "DRAFT", "SUSPENDED"])
    .order("start_date", { ascending: false })
    .limit(1000);
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: data ?? [] };
}

export type OpenClientContract = {
  id: string;
  contract_number: string;
  client_name: string;
  site_id: string;
  labor: { id: string; designation: string; unit: string }[];
  absence: { id: string; label: string; detail: string; fixedAmount: number | null }[];
  penalties: {
    id: string;
    label: string;
    detail: string;
    fixedAmount: number | null;
    absence: boolean;
    grace: string;
    articleRef: string;
    statement: string;
  }[];
  clauses: { id: string; article_ref: string; title: string; content: string }[];
};

async function penaltyCitations(
  supabase: Awaited<ReturnType<typeof createClient>>,
  contractIds: string[],
) {
  const byContract = new Map<string, ReturnType<typeof citationsFromExtraction>>();
  if (!contractIds.length) return byContract;
  const { data, error } = await supabase
    .from("contract_extractions")
    .select("contract_id, result, created_at")
    .in("contract_id", contractIds)
    .in("status", ["APPLIED", "DONE"])
    .order("created_at", { ascending: false });
  if (error || !data) return byContract;
  for (const row of data) {
    if (typeof row.contract_id !== "string" || byContract.has(row.contract_id)) continue;
    byContract.set(row.contract_id, citationsFromExtraction(row.result));
  }
  return byContract;
}

type ClientTermInput = {
  site_id: string;
  poste_fr: string | null;
  poste_ar: string | null;
  client_contract_id: string | null;
  clause_ids?: string[];
  /** Terms shown in the form. When present, their edited values replace the contract text. */
  terms?: WorkerTerm[];
  /** An existing contract can be edited before a client contract is linked. */
  allowMissing?: boolean;
};

export async function clientTermsForContract(
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: ClientTermInput,
): Promise<ActionResult<StoredClientTerms | null>> {
  const { data, error } = await supabase
    .from("ref_contracts")
    .select(
      "id, contract_number, client_name, site_id, status, attributes, items:contract_items(id, item_type, designation, unit)",
    )
    .eq("site_id", input.site_id)
    .in("status", ["VALIDE", "EN_COURS"]);
  if (error) return { ok: false, error: error.message };
  const open = (data ?? []).filter(
    (row) => typeof row.contract_number === "string" && typeof row.client_name === "string" && row.site_id === input.site_id,
  );
  if (!input.client_contract_id) {
    if (open.length && !input.allowMissing) {
      return {
        ok: false,
        error: "Choisissez le contrat client de cette affectation. · اختاروا عقد العميل لهذا التعيين.",
      };
    }
    return { ok: true, data: null };
  }
  const chosen = open.find((row) => row.id === input.client_contract_id);
  if (!chosen) {
    return { ok: false, error: "Le contrat client choisi n'est pas ouvert sur cette affectation." };
  }
  const parsed = contractAttributesSchema.safeParse(chosen.attributes ?? {});
  const attrs = parsed.success ? parsed.data : contractAttributesSchema.parse({});
  const citations = (await penaltyCitations(supabase, [chosen.id])).get(chosen.id) ?? [];
  const labor = laborPostes((chosen.items ?? []) as { id: string; item_type: string; designation: string; unit?: string }[]);
  const poste = posteMatchesLabor(input.poste_fr || input.poste_ar || "", labor);
  if (!poste) {
    const names = labor.map((item) => item.designation).join(", ") || "aucun poste";
    return {
      ok: false,
      error: `Le poste doit être l'un des postes du contrat client : ${names}. · المنصب يجب أن يكون مذكوراً في عقد العميل.`,
    };
  }
  const rules = describedPenalties(citePenaltyRules([...attrs.penalties.presets, ...attrs.penalties.custom], citations));
  const clauses = transferableClauses(attrs.clauses.items);
  if (input.terms) {
    const drafted = workerTerms({ poste: poste.designation, labor, penalties: rules, clauses });
    const edited = new Map(input.terms.map((term) => [term.id, term]));
    const overlay = (term: WorkerTerm, edit: WorkerTerm | undefined): WorkerTerm[] => {
      const value = (edit ? edit.value : term.value).trim();
      const title = (edit?.title ?? term.title).trim();
      const penalties = (edit?.penalties ?? term.penalties).flatMap((row) => {
        const name = row.name.trim();
        const rate = row.value.trim();
        const amount = (row.amount ?? "").trim();
        if (!name && !rate && !amount) return [];
        return [{ id: row.id, name, value: rate, amount }];
      });
      if ((!value || !title) && !penalties.length) return [];
      return [{ ...term, title, value, articleRef: edit?.articleRef || term.articleRef, penalties }];
    };
    const merged = drafted.flatMap((term) => overlay(term, edited.get(term.id)));
    for (const edit of input.terms) {
      if (drafted.some((term) => term.id === edit.id)) continue;
      merged.push(...overlay(edit, edit));
    }
    return {
      ok: true,
      data: storedFromWorkerTerms({
        clientContractId: chosen.id,
        contractNumber: chosen.contract_number,
        poste: poste.designation,
        terms: merged,
        absenceIds: new Set(rules.filter((rule) => rule.absence).map((rule) => rule.id)),
      }),
    };
  }
  const matched = absenceForPoste(poste.designation, rules.filter((rule) => rule.absence));
  return {
    ok: true,
    data: storedClientTerms({
      clientContractId: chosen.id,
      contractNumber: chosen.contract_number,
      poste: poste.designation,
      rules: matched ? [matched] : [],
      clauses,
      confirmedIds: input.clause_ids ?? [],
    }),
  };
}

/** Open client contracts an HR user can apply to a work contract. */
export async function listOpenClientContracts(): Promise<ActionResult<OpenClientContract[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ref_contracts")
    .select(
      "id, contract_number, client_name, site_id, status, attributes, items:contract_items(id, item_type, designation, unit)",
    )
    .in("status", ["VALIDE", "EN_COURS"])
    .limit(500);
  if (error) return { ok: false, error: error.message };
  const rows = (data ?? []).filter(
    (row) => typeof row.contract_number === "string" && typeof row.client_name === "string",
  );
  const citations = await penaltyCitations(
    supabase,
    rows.map((row) => row.id),
  );
  return {
    ok: true,
    data: rows.map((row) => {
        const parsed = contractAttributesSchema.safeParse(row.attributes ?? {});
        const attrs = parsed.success ? parsed.data : contractAttributesSchema.parse({});
        const rules = citePenaltyRules(
          [...attrs.penalties.presets, ...attrs.penalties.custom],
          citations.get(row.id) ?? [],
        );
        return {
          id: row.id,
          contract_number: row.contract_number,
          client_name: row.client_name,
          site_id: row.site_id,
          labor: laborPostes((row.items ?? []) as { id: string; item_type: string; designation: string; unit?: string }[]),
          absence: absenceRules(rules),
          penalties: describedPenalties(rules),
          clauses: transferableClauses(attrs.clauses.items),
        };
      }),
  };
}

type SavedContract = {
  id: string;
  closed_previous: number;
  payroll_notice: string | null;
  warning: string | null;
  reissue_notice: string | null;
};

function rethrowNavigation(err: unknown): void {
  if (
    typeof err === "object" &&
    err !== null &&
    "digest" in err &&
    typeof err.digest === "string" &&
    (err.digest.startsWith("NEXT_REDIRECT") || err.digest.startsWith("NEXT_HTTP_ERROR_FALLBACK"))
  ) {
    throw err;
  }
}

export async function upsertHrContract(input: unknown): Promise<ActionResult<SavedContract>> {
  try {
    return await saveWorkContract(input);
  } catch (err) {
    rethrowNavigation(err);
    console.error("upsertHrContract", err);
    const message = err instanceof Error && err.message ? err.message : "Enregistrement impossible.";
    return { ok: false, error: message };
  }
}

async function saveWorkContract(
  input: unknown,
  explicitClose?: { id: string; end_date: string }[],
): Promise<ActionResult<SavedContract>> {
  const parsed = hrContractSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Données invalides" };
  }
  const p = parsed.data;
  if (p.contract_type_code === "INTERIM" && !p.agency_id) {
    return { ok: false, error: "Contrat d'intérim : choisissez l'agence." };
  }
  const supabase = await createClient();
  const holder = await supabase
    .from("hr_employees")
    .select("fiche_done_at")
    .eq("id", p.employee_id)
    .maybeSingle();
  if (holder.error) return { ok: false, error: holder.error.message };
  if (!holder.data?.fiche_done_at) {
    return {
      ok: false,
      error:
        "Aucune fiche de renseignements enregistrée pour cet employé. · لا توجد بطاقة معلومات محفوظة لهذا العامل.",
    };
  }
  const siteActivity = await supabase
    .from("ref_sites")
    .select("activity_code_id")
    .eq("id", p.site_id)
    .maybeSingle();
  if (siteActivity.error) return { ok: false, error: siteActivity.error.message };
  const lockedActivity = siteActivity.data?.activity_code_id;
  if (!lockedActivity) {
    return {
      ok: false,
      error:
        "Cette affectation n'a pas de classification. Validez-la sur le contrat client. · هذه الورشة بلا تصنيف. صادق عليه في عقد العميل.",
    };
  }
  let closePlan: { id: string; end_date: string }[] = [];
  const requestedClose = (explicitClose ?? []).map((item) => ({ id: item.id, end_date: item.end_date }));
  if (p.affectation_principale || requestedClose.length) {
    const { data: existing, error: existingErr } = await supabase
      .from("hr_contracts")
      .select("id, start_date, end_date, status")
      .eq("employee_id", p.employee_id)
      .eq("affectation_principale", true);
    if (existingErr) return { ok: false, error: existingErr.message };
    const spans = (existing ?? []).map((row) => ({
      id: row.id,
      start_date: String(row.start_date).slice(0, 10),
      end_date: row.end_date ? String(row.end_date).slice(0, 10) : null,
      status: row.status,
    }));
    if (requestedClose.some((item) => !spans.some((row) => row.id === item.id))) {
      return {
        ok: false,
        error: "Le contrat à clôturer est introuvable pour cet employé. · العقد المراد إقفاله غير موجود لهذا العامل.",
      };
    }
    const simulated = spans.map((row) => {
      const close = requestedClose.find((item) => item.id === row.id);
      return close ? { ...row, status: "ENDED", end_date: close.end_date } : row;
    });
    if (p.affectation_principale) {
      const plan = planPrincipalClose(simulated, {
        id: p.id,
        start_date: p.start_date,
        end_date: p.end_date,
        status: p.status,
      });
      if (!plan.ok) return plan;
      closePlan = requestedClose.length ? requestedClose : plan.close;
    } else {
      closePlan = requestedClose;
    }
  }
  let previousKey = "";
  if (p.id) {
    const previous = await supabase
      .from("hr_contracts")
      .select("client_terms")
      .eq("id", p.id)
      .maybeSingle();
    if (previous.error) return { ok: false, error: previous.error.message };
    previousKey = clientTermsKey(asStoredTerms(previous.data?.client_terms));
  }
  const linked = await clientTermsForContract(supabase, { ...p, allowMissing: Boolean(p.id) });
  if (!linked.ok) return linked;
  const payload = {
    employee_id: p.employee_id,
    site_id: p.site_id,
    activity_code_id: lockedActivity,
    contract_type_code: p.contract_type_code,
    work_regime_code: p.work_regime_code,
    cnas_regime_code: p.cnas_regime_code,
    poste_ar: p.poste_ar,
    poste_fr: linked.data?.poste_label || p.poste_fr,
    qualification_code: p.qualification_code,
    poste_id: p.poste_id,
    grade: p.grade ? p.grade.toUpperCase() : null,
    agency_id: p.contract_type_code === "INTERIM" ? p.agency_id : null,
    interim_daily_rate: p.contract_type_code === "INTERIM" ? p.interim_daily_rate ?? null : null,
    affectation_principale: p.affectation_principale,
    salaire_base_monthly: p.salaire_base_monthly,
    salaire_net_ref_monthly: p.salaire_net_ref_monthly,
    salaire_net_recup_monthly: p.salaire_net_recup_monthly ?? null,
    start_date: p.start_date,
    end_date: p.end_date,
    status: p.status,
    currency: "DZD",
    client_contract_id: linked.data?.client_contract_id ?? null,
    client_terms: linked.data,
    ...(p.id || !p.contract_number ? {} : { contract_number: p.contract_number }),
  };
  // After creation the site mirrors the dated assignment in force; it changes only through assignments.
  const updatePayload: Partial<typeof payload> = { ...payload };
  delete updatePayload.site_id;
  const { data: savedId, error } = await supabase.rpc("hr_contract_save", {
    p_close: closePlan,
    p_id: p.id ?? null,
    p_payload: p.id ? updatePayload : payload,
  });
  const data = typeof savedId === "string" ? { id: savedId } : null;
  if (error) {
    const dbMessage = typeof error.message === "string" ? error.message : "";
    if (error.code === "23505" && /contract_number|hr_contracts_number/i.test(dbMessage)) {
      return { ok: false, error: `Le numéro ${p.contract_number} est déjà utilisé. · الرقم مستعمل` };
    }
    if (isPrincipalExclusionError(dbMessage)) {
      return {
        ok: false,
        error:
          "Un seul contrat principal ouvert par employé sur une même période. Terminez l'ancien ou décochez le principal. · عقد رئيسي واحد مفتوح للعامل في نفس الفترة. أنهِ السابق أو ألغِ خانة التعيين الرئيسي.",
      };
    }
    return { ok: false, error: dbMessage || "Enregistrement refusé." };
  }
  if (!data) return { ok: false, error: "Enregistrement refusé (droits ou overlap)." };
  // The contract row is saved from here on: later failures are reported as warnings with its id,
  // otherwise a retry from the form would try to insert a second principal contract.
  let warning: string | null = null;
  let reissueNotice: string | null = null;
  if (p.id && clientTermsKey(linked.data) !== previousKey) {
    const withdrawn = await withdrawContractArchive(supabase, data.id);
    if (!withdrawn.ok) {
      warning = `Contrat enregistré, mais l'archive signée n'a pas été retirée : ${withdrawn.error}`;
    } else if (withdrawn.removed) {
      reissueNotice =
        "Conditions du contrat client modifiées : l'archive signée est retirée. Réimprimez et refaites signer. · تغيّرت شروط عقد العميل: سُحبت النسخة الموقّعة. أعيدوا الطباعة والتوقيع.";
    }
  }
  if (p.salary_lines) {
    const lines = await replaceContractSalaryLines({
      contract_id: data.id,
      employee_id: p.employee_id,
      lines: p.salary_lines,
    });
    if (!lines.ok) {
      const failed = `Contrat enregistré, mais les rubriques de salaire ne l'ont pas été : ${lines.error}`;
      warning = warning ? `${warning}\n${failed}` : failed;
    }
  }
  const signal = await signalPayrollInputChange(supabase, {
    source: "CONTRACT",
    employeeId: p.employee_id,
    contractIds: [data.id],
    siteId: p.site_id,
  });
  if (!signal.ok) {
    const failed = `Paie brouillon non signalée : ${signal.error}`;
    warning = warning ? `${warning}\n${failed}` : failed;
  }
  revalidate();
  return {
    ok: true,
    data: {
      id: data.id,
      closed_previous: closePlan.length,
      payroll_notice: signal.ok ? payrollSignalNotice(signal.data) : null,
      warning,
      reissue_notice: reissueNotice,
    },
  };
}

const SALARY_UNITS = new Set(["day", "month", "percent", "presence_day", "month_days"]);

function clauseIdsOf(value: unknown) {
  if (!value || typeof value !== "object") return [];
  const clauses = (value as { clauses?: unknown }).clauses;
  if (!Array.isArray(clauses)) return [];
  return clauses.flatMap((clause) => {
    if (!clause || typeof clause !== "object") return [];
    const id = (clause as { id?: unknown }).id;
    return typeof id === "string" && id.trim() ? [id.trim()] : [];
  });
}

function moneyOf(value: unknown) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
}

/**
 * Keeps the current principal contract and writes a new one.
 * An open contract is closed on its own end date, or the day before the new start when it has none.
 * Salary rubrics tied to the old contract are copied onto the new one.
 */
export async function renewHrContract(input: {
  employee_id: string;
  start_date: string;
  end_date?: string | null;
  poste_fr?: string | null;
  salaire_base_monthly?: number | null;
  salaire_net_ref_monthly?: number | null;
}): Promise<
  ActionResult<{ id: string; contract_number: string | null; closed_end: string | null; kept_end: boolean; warning: string | null }>
> {
  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from("hr_contracts")
    .select(
      `
      id, employee_id, site_id, activity_code_id, contract_type_code, work_regime_code, cnas_regime_code,
      poste_ar, poste_fr, qualification_code, poste_id, grade, agency_id, interim_daily_rate, affectation_principale,
      salaire_base_monthly, salaire_net_ref_monthly, salaire_net_recup_monthly,
      start_date, end_date, status, client_contract_id, client_terms
    `,
    )
    .eq("employee_id", input.employee_id);
  if (error) return { ok: false, error: error.message };
  const contracts = (rows ?? []).map((row) => ({
    ...row,
    start_date: String(row.start_date).slice(0, 10),
    end_date: row.end_date ? String(row.end_date).slice(0, 10) : null,
    affectation_principale: Boolean(row.affectation_principale),
    status: String(row.status),
  }));
  const source = pickRenewalSource(contracts);
  if (!source) {
    return { ok: false, error: "Aucun contrat principal à renouveler. · لا يوجد عقد رئيسي للتجديد." };
  }
  const plan = renewalPlan(source, input.start_date);
  if (!plan.ok) return plan;
  const poste = input.poste_fr?.trim() ? input.poste_fr.trim() : source.poste_fr;
  const saved = await saveWorkContract(
    {
      employee_id: source.employee_id,
      site_id: source.site_id,
      activity_code_id: source.activity_code_id,
      contract_type_code: source.contract_type_code,
      work_regime_code: source.work_regime_code,
      cnas_regime_code: source.cnas_regime_code,
      poste_ar: source.poste_ar,
      poste_fr: poste,
      qualification_code: source.qualification_code,
      poste_id: source.poste_id,
      grade: source.grade,
      agency_id: source.agency_id,
      interim_daily_rate: source.interim_daily_rate == null ? null : Number(source.interim_daily_rate),
      affectation_principale: true,
      salaire_base_monthly: input.salaire_base_monthly ?? moneyOf(source.salaire_base_monthly),
      salaire_net_ref_monthly: input.salaire_net_ref_monthly ?? moneyOf(source.salaire_net_ref_monthly),
      salaire_net_recup_monthly:
        source.salaire_net_recup_monthly == null ? null : Number(source.salaire_net_recup_monthly),
      start_date: input.start_date,
      end_date: input.end_date || null,
      status: "ACTIVE",
      client_contract_id: source.client_contract_id,
      clause_ids: clauseIdsOf(source.client_terms),
    },
    plan.close ? [{ id: plan.close.id, end_date: plan.close.end_date }] : undefined,
  );
  if (!saved.ok) return saved;

  const warnings = [saved.data.warning, saved.data.reissue_notice].filter((item): item is string => Boolean(item));
  const copied = await supabase
    .from("hr_salary_assignments")
    .select("rubrique_id, amount, unit, period_scope")
    .eq("contract_id", source.id)
    .eq("is_active", true);
  if (copied.error) {
    warnings.push(`Contrat créé, mais les rubriques n'ont pas été recopiées : ${copied.error.message}`);
  } else if (copied.data?.length) {
    const inserted = await supabase.from("hr_salary_assignments").insert(
      copied.data.flatMap((line) => {
        const unit = typeof line.unit === "string" && SALARY_UNITS.has(line.unit) ? line.unit : null;
        const scope = line.period_scope === "CRP" ? "CRP" : "WORK";
        return [
          {
            rubrique_id: line.rubrique_id,
            employee_id: null,
            site_id: null,
            contract_id: saved.data.id,
            amount: Number(line.amount),
            unit,
            is_active: true,
            period_scope: scope,
          },
        ];
      }),
    );
    if (inserted.error) warnings.push(`Contrat créé, mais les rubriques n'ont pas été recopiées : ${inserted.error.message}`);
  }

  const numbered = await supabase.rpc("hr_contract_assign_number", { p_contract: saved.data.id });
  if (numbered.error) warnings.push(`Contrat créé sans numéro : ${numbered.error.message}`);
  return {
    ok: true,
    data: {
      id: saved.data.id,
      contract_number: typeof numbered.data === "string" ? numbered.data : null,
      closed_end: plan.close?.end_date ?? null,
      kept_end: plan.close?.keptEnd ?? false,
      warning: warnings.length ? warnings.join("\n") : null,
    },
  };
}

/** Removes one work contract. The employee row is not deleted: hr_contracts.employee_id is ON DELETE RESTRICT the other way. */
export async function deleteHrContract(id: string): Promise<ActionResult> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return { ok: false, error: "Contrat introuvable." };
  }
  const supabase = await createClient();
  const { data: allowed, error: permErr } = await supabase.rpc("erp_has_perm", {
    p_screen: "contracts",
    p_action: "delete",
  });
  if (permErr) return { ok: false, error: permErr.message };
  if (!allowed) return { ok: false, error: "Suppression non autorisée. · الحذف غير مسموح." };
  const slip = await supabase.from("hr_payroll_slips").select("id").eq("hr_contract_id", id).limit(1).maybeSingle();
  if (slip.error) return { ok: false, error: slip.error.message };
  if (slip.data) {
    return {
      ok: false,
      error: "Ce contrat a déjà un bulletin de paie. Il ne peut pas être supprimé. · لهذا العقد كشف أجر، لا يمكن حذفه.",
    };
  }
  const removed = await supabase.from("hr_contracts").delete().eq("id", id).select("id");
  if (removed.error) {
    const code = "code" in removed.error ? removed.error.code : "";
    if (code === "23503") {
      return {
        ok: false,
        error: "Ce contrat est encore utilisé. Terminez-le au lieu de le supprimer. · العقد ما زال مستعملاً. أنهِه بدل حذفه.",
      };
    }
    return { ok: false, error: removed.error.message || "Suppression refusée." };
  }
  if (!removed.data?.length) return { ok: false, error: "Suppression refusée." };
  revalidate();
  return { ok: true, data: undefined };
}
