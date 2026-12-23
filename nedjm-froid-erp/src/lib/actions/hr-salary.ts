"use server";

import { revalidatePath } from "next/cache";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import { requireHrSalaryValues } from "@/lib/auth/require-roles";
import { createClient } from "@/lib/supabase/server";
import {
  amountAllowedForClass,
  NEGATIVE_AMOUNT_ERROR,
  salaryClassFlags,
  type SalaryCategory,
} from "@/lib/hr/payroll-calc";
import { salaryRubriqueSchema } from "@/lib/validations/hr";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type SalaryRubrique = {
  id: string;
  code: string;
  label_ar: string;
  label_fr: string;
  definition_fr: string;
  definition_ar: string;
  nature: "indemnite" | "prime" | "rappel" | "remboursement" | "retenue";
  unit: "day" | "month" | "percent" | "presence_day" | "month_days";
  category: SalaryCategory;
  cotisable: boolean;
  taxable: boolean;
  /** Default level offered for new values; values may be set at any level. */
  apply_scope: "employee" | "site" | "contract" | "poste";
  default_amount: number;
  sort_order: number;
  is_active: boolean;
};

export type SalaryAssignment = {
  id: string;
  rubrique_id: string;
  employee_id: string | null;
  site_id: string | null;
  contract_id: string | null;
  poste_id: string | null;
  amount: number;
  unit: SalaryRubrique["unit"] | null;
  is_active: boolean;
  /** WORK = jours travaillés ; CRP = jours de récupération. */
  period_scope: "WORK" | "CRP";
};

function revalidateSalary() {
  revalidatePath("/rh");
  revalidatePath("/parametres/rh/rubriques");
  revalidatePath("/rh/paie");
  revalidatePath("/rh/contrats");
  revalidatePath("/rh/employes");
}

async function requireSuperAdmin(): Promise<ActionResult<true>> {
  const workspace = await getWorkspaceProfile();
  if (!workspace) return { ok: false, error: "Session requise." };
  if (!workspace.isSuperAdmin) {
    return { ok: false, error: "Contrôle des rubriques réservé à SUPER_ADMIN. · التحكم في بنود الأجر محصور في SUPER_ADMIN." };
  }
  return { ok: true, data: true };
}

export async function listSalaryRubriques(): Promise<ActionResult<SalaryRubrique[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("hr_salary_rubriques")
    .select(
      "id, code, label_ar, label_fr, definition_fr, definition_ar, nature, unit, category, cotisable, taxable, apply_scope, default_amount, sort_order, is_active",
    )
    .order("sort_order");
  if (error) return { ok: false, error: error.message };
  return {
    ok: true,
    data: (data ?? []).map((row) => ({
      ...row,
      definition_fr: row.definition_fr ?? "",
      definition_ar: row.definition_ar ?? "",
      default_amount: Number(row.default_amount),
    })) as SalaryRubrique[],
  };
}

export async function listSalaryAssignments(): Promise<ActionResult<SalaryAssignment[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("hr_salary_assignments")
    .select("id, rubrique_id, employee_id, site_id, contract_id, poste_id, amount, unit, is_active, period_scope")
    .order("created_at");
  if (error) return { ok: false, error: error.message };
  return {
    ok: true,
    data: (data ?? []).map((row) => ({
      ...row,
      poste_id: row.poste_id ?? null,
      amount: Number(row.amount),
      unit: (row.unit as SalaryAssignment["unit"]) ?? null,
      period_scope: row.period_scope === "CRP" ? "CRP" : "WORK",
    })) as SalaryAssignment[],
  };
}

export async function upsertSalaryRubrique(
  input: unknown,
): Promise<ActionResult<{ id: string; cleared_assignments: boolean }>> {
  const gate = await requireSuperAdmin();
  if (!gate.ok) return gate;
  const parsed = salaryRubriqueSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Données invalides" };
  }
  const p = parsed.data;
  if (!amountAllowedForClass(p.category, p.default_amount)) return { ok: false, error: NEGATIVE_AMOUNT_ERROR };
  const supabase = await createClient();
  const cleared = false;
  const flags = salaryClassFlags(p.category);
  const payload = {
    code: p.code,
    label_ar: p.label_ar,
    label_fr: p.label_fr,
    definition_fr: p.definition_fr,
    definition_ar: p.definition_ar,
    nature: p.nature,
    unit: p.unit,
    category: p.category,
    cotisable: flags.cotisable,
    taxable: flags.taxable,
    apply_scope: p.apply_scope,
    default_amount: p.default_amount,
    sort_order: p.sort_order,
    is_active: p.is_active,
  };
  const q = p.id
    ? supabase.from("hr_salary_rubriques").update(payload).eq("id", p.id)
    : supabase.from("hr_salary_rubriques").insert(payload);
  const { data, error } = await q.select("id").maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "Enregistrement refusé (droits)." };
  revalidateSalary();
  return { ok: true, data: { id: data.id, cleared_assignments: cleared } };
}

export async function setSalaryRubriqueActive(input: {
  id: string;
  is_active: boolean;
}): Promise<ActionResult<{ id: string }>> {
  const gate = await requireSuperAdmin();
  if (!gate.ok) return gate;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("hr_salary_rubriques")
    .update({ is_active: input.is_active })
    .eq("id", input.id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "Mise à jour refusée." };
  revalidateSalary();
  return { ok: true, data: { id: data.id } };
}

export async function deleteSalaryRubrique(
  id: string,
): Promise<ActionResult<{ id: string }>> {
  const gate = await requireSuperAdmin();
  if (!gate.ok) return gate;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("hr_salary_rubriques")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: "Suppression refusée." };
  revalidateSalary();
  return { ok: true, data: { id } };
}

export async function replaceContractSalaryLines(input: {
  contract_id: string;
  employee_id: string;
  lines: { rubrique_id: string; amount: number; unit?: SalaryRubrique["unit"]; period_scope?: "WORK" | "CRP" }[];
}): Promise<ActionResult<{ count: number }>> {
  const gate = await requireHrSalaryValues();
  if (!gate.ok) return gate;
  const supabase = await createClient();
  const ids = [...new Set(input.lines.map((l) => l.rubrique_id))];
  const { data: rubs, error: rErr } = await supabase
    .from("hr_salary_rubriques")
    .select("id, apply_scope, is_active, unit, category");
  if (rErr) return { ok: false, error: rErr.message };
  const byId = new Map((rubs ?? []).map((r) => [r.id, r]));
  type Line = (typeof input.lines)[number];
  const contractLines: Line[] = [];
  const employeeLines: Line[] = [];
  for (const id of ids) {
    const rub = byId.get(id);
    if (!rub || !rub.is_active) {
      return { ok: false, error: "Rubrique introuvable. · البند غير موجود." };
    }
    if (rub.apply_scope === "site") {
      return {
        ok: false,
        error:
          "Les rubriques chantier restent héritées, elles ne se posent pas sur le contrat. · بنود الورشة موروثة ولا تُثبت على العقد.",
      };
    }
  }
  for (const line of input.lines) {
    const rub = byId.get(line.rubrique_id);
    if (!rub) continue;
    if (!amountAllowedForClass(rub.category, line.amount)) return { ok: false, error: NEGATIVE_AMOUNT_ERROR };
    if (rub.apply_scope === "employee") employeeLines.push(line);
    else contractLines.push(line);
  }
  const rows = [
    ...contractLines.map((line) => ({
      rubrique_id: line.rubrique_id,
      employee_id: null,
      site_id: null,
      contract_id: input.contract_id,
      amount: line.amount,
      unit: line.unit ?? byId.get(line.rubrique_id)?.unit ?? null,
      is_active: true,
      period_scope: line.period_scope ?? "WORK",
    })),
    ...employeeLines.map((line) => ({
      rubrique_id: line.rubrique_id,
      employee_id: input.employee_id,
      site_id: null,
      contract_id: null,
      amount: line.amount,
      unit: line.unit ?? byId.get(line.rubrique_id)?.unit ?? null,
      is_active: true,
      period_scope: line.period_scope ?? "WORK",
    })),
  ];
  const { error } = await supabase.rpc("hr_salary_assignments_replace", {
    p_contract_id: input.contract_id,
    p_employee_id: input.employee_id,
    p_rows: rows,
  });
  if (error) return { ok: false, error: error.message };
  revalidateSalary();
  return { ok: true, data: { count: rows.length } };
}
