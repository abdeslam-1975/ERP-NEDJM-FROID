"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseStatuteArticles, parseStatuteUpdates, type StatuteArticle, type StatuteUpdate } from "@/lib/rules/statute-texts";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

function refresh() {
  revalidatePath("/rh/legal/cadre");
}

export async function canReviewStatutes(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hr_statute_can_ratify");
  return !error && data === true;
}

export async function listStatuteArticles(): Promise<ActionResult<StatuteArticle[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hr_statute_articles_list");
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: parseStatuteArticles(data) };
}

export async function listStatuteUpdates(): Promise<ActionResult<StatuteUpdate[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hr_statute_updates_list");
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: parseStatuteUpdates(data) };
}

export async function consultStatuteUpdate(id: string): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Texte invalide." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("hr_statute_consult", { p_id: id });
  refresh();
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

export async function ratifyStatuteUpdate(id: string): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Texte invalide." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("hr_statute_ratify", { p_id: id });
  refresh();
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

export async function setAsideStatuteUpdate(id: string, reason: string): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Texte invalide." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("hr_statute_set_aside", { p_id: id, p_reason: reason });
  refresh();
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}
