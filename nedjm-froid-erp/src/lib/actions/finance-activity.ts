"use server";

import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import { workspaceHasRole } from "@/lib/auth/require-roles";
import {
  algiersDateIso,
  isFinanceWorkModule,
  parseFinanceWorkDailyReport,
  type FinanceWorkDailyReport,
  type FinanceWorkModule,
} from "@/lib/finance/work-activity";
import { createClient } from "@/lib/supabase/server";
import { ignoreSlow } from "@/lib/supabase/transient";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

function fail(error: string): ActionResult<never> {
  return { ok: false, error };
}

function canManageFinanceActivity(workspace: NonNullable<Awaited<ReturnType<typeof getWorkspaceProfile>>>) {
  return (
    workspace.isSuperAdmin ||
    workspaceHasRole(workspace, ["ADMIN_FINANCE", "GERANT"])
  );
}

/** Heartbeat from Banque / Caisse / Ventes / Achats pages. */
export async function pingFinanceWork(
  module: string,
): Promise<ActionResult<{ sessionId: string }>> {
  if (!isFinanceWorkModule(module)) return fail("Module invalide.");
  const workspace = await getWorkspaceProfile();
  if (!workspace) return fail("Session expirée.");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fin_work_ping", { p_module: module });
  if (error) {
    // Table/RPC may be absent before migration — do not break the desks.
    if (/fin_work_ping|does not exist|schema cache/i.test(error.message)) {
      return { ok: true, data: { sessionId: "" } };
    }
    return fail(error.message);
  }
  return { ok: true, data: { sessionId: String(data ?? "") } };
}

export async function endFinanceWork(
  reason: "logout" | "idle" | "manual" = "logout",
): Promise<ActionResult<{ closed: number }>> {
  const workspace = await getWorkspaceProfile();
  if (!workspace) return { ok: true, data: { closed: 0 } };
  const supabase = await createClient();
  const result = await ignoreSlow<{ data: number | null; error: { message: string } | null }>(
    Promise.resolve(supabase.rpc("fin_work_end", { p_reason: reason })),
  );
  if (result?.error && !/fin_work_end|does not exist|schema cache/i.test(result.error.message)) {
    return fail(result.error.message);
  }
  return { ok: true, data: { closed: Number(result?.data ?? 0) } };
}

export async function getFinanceActivityReport(
  day?: string,
): Promise<ActionResult<FinanceWorkDailyReport>> {
  const workspace = await getWorkspaceProfile();
  if (!workspace) return fail("Session expirée.");
  if (!canManageFinanceActivity(workspace)) {
    return fail("Accès réservé à la responsable finance / gérant.");
  }

  const workDay = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : algiersDateIso();
  const supabase = await createClient();

  // Prefer live rebuild for today; stored snapshot for past days when present.
  const today = algiersDateIso();
  if (workDay === today) {
    const built = await supabase.rpc("fin_work_build_daily_report", { p_day: workDay });
    if (built.error) {
      if (/fin_work_build_daily_report|does not exist|schema cache/i.test(built.error.message)) {
        return fail(
          "Suivi d'activité non installé en base. Appliquez la migration finance_work_activity.",
        );
      }
      return fail(built.error.message);
    }
    const parsed = parseFinanceWorkDailyReport(built.data);
    if (!parsed) return fail("Rapport vide.");
    return { ok: true, data: parsed };
  }

  const stored = await supabase
    .from("fin_work_daily_reports")
    .select("payload")
    .eq("work_date", workDay)
    .maybeSingle();

  if (stored.error) {
    if (/fin_work_daily_reports|does not exist|schema cache/i.test(stored.error.message)) {
      return fail(
        "Suivi d'activité non installé en base. Appliquez la migration finance_work_activity.",
      );
    }
    return fail(stored.error.message);
  }

  if (stored.data?.payload) {
    const parsed = parseFinanceWorkDailyReport(stored.data.payload);
    if (parsed) return { ok: true, data: parsed };
  }

  const built = await supabase.rpc("fin_work_build_daily_report", { p_day: workDay });
  if (built.error) return fail(built.error.message);
  const parsed = parseFinanceWorkDailyReport(built.data);
  if (!parsed) return fail("Rapport vide.");
  return { ok: true, data: parsed };
}

export async function listFinanceActivityReportDates(): Promise<ActionResult<string[]>> {
  const workspace = await getWorkspaceProfile();
  if (!workspace) return fail("Session expirée.");
  if (!canManageFinanceActivity(workspace)) {
    return fail("Accès réservé à la responsable finance / gérant.");
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_work_daily_reports")
    .select("work_date")
    .order("work_date", { ascending: false })
    .limit(60);
  if (error) {
    if (/fin_work_daily_reports|does not exist|schema cache/i.test(error.message)) {
      return { ok: true, data: [algiersDateIso()] };
    }
    return fail(error.message);
  }
  const days = (data ?? []).map((r) => String(r.work_date)).filter(Boolean);
  const today = algiersDateIso();
  if (!days.includes(today)) days.unshift(today);
  return { ok: true, data: days };
}

export type { FinanceWorkModule };
