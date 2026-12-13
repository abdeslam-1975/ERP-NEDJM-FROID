"use server";

import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import { createClient } from "@/lib/supabase/server";
import {
  algiersDateIso,
  isWorkClockModule,
  parseWorkClockReport,
  type WorkClockReport,
} from "@/lib/work-clock/engine";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

function fail(error: string): ActionResult<never> {
  return { ok: false, error };
}

function missing(message: string): boolean {
  return /sys_work_clock_|does not exist|schema cache/i.test(message);
}

export async function getMyWorkClock(): Promise<ActionResult<{ workDate: string; activeSeconds: number }>> {
  const workspace = await getWorkspaceProfile();
  if (!workspace) return fail("Session expirée.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sys_work_clock_mine");
  if (error) {
    if (missing(error.message)) return { ok: true, data: { workDate: algiersDateIso(), activeSeconds: 0 } };
    return fail(error.message);
  }
  const row = (data ?? {}) as { work_date?: string; active_seconds?: number };
  return {
    ok: true,
    data: {
      workDate: typeof row.work_date === "string" ? row.work_date : algiersDateIso(),
      activeSeconds: Number(row.active_seconds) || 0,
    },
  };
}

export async function addWorkClockSeconds(
  seconds: number,
  module: string,
): Promise<ActionResult<{ activeSeconds: number }>> {
  const workspace = await getWorkspaceProfile();
  if (!workspace) return fail("Session expirée.");
  if (!isWorkClockModule(module)) return fail("Module invalide.");
  const whole = Math.floor(Number(seconds));
  if (!Number.isFinite(whole) || whole <= 0) return { ok: true, data: { activeSeconds: 0 } };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sys_work_clock_add", {
    p_seconds: Math.min(whole, 900),
    p_module: module,
  });
  if (error) {
    if (missing(error.message)) return { ok: true, data: { activeSeconds: 0 } };
    return fail(error.message);
  }
  return { ok: true, data: { activeSeconds: Number(data) || 0 } };
}

export async function getWorkClockReport(day?: string): Promise<ActionResult<WorkClockReport>> {
  const workspace = await getWorkspaceProfile();
  if (!workspace) return fail("Session expirée.");
  const workDay = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : algiersDateIso();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sys_work_clock_report", { p_day: workDay });
  if (error) {
    if (missing(error.message)) {
      return fail("Chronomètre non installé en base. Appliquez la migration work_clock.");
    }
    return fail(error.message);
  }
  const parsed = parseWorkClockReport(data);
  if (!parsed) return fail("Rapport vide.");
  return { ok: true, data: parsed };
}
