"use server";

import { revalidatePath } from "next/cache";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import { notifyPurchaseRequest } from "@/lib/caisse/notify-purchase-request";
import {
  purchaseRuleStarted,
  purchaseRuleStartLabel,
  type PurchaseRequestStatus,
} from "@/lib/caisse/purchase-request";
import { isCaissePrincipaleName } from "@/lib/caisse/soldes";
import { createClient } from "@/lib/supabase/server";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

export type PurchaseRequestLine = {
  designation: string;
  itemVal: string;
  unit: string;
  qty: number;
  unitPrice: number;
};

export type PurchaseRequestRow = {
  id: string;
  requestNumber: number;
  status: PurchaseRequestStatus;
  buyer: string;
  affectation: string;
  matricule: string;
  reason: string;
  estimatedTotal: number;
  notifyEmailOk: boolean;
  notifyTelegramOk: boolean;
  notifyError: string | null;
  rejectReason: string | null;
  usedOperationId: string | null;
  createdAt: string;
  lines: PurchaseRequestLine[];
};

export type PurchaseRequestBoard = {
  ready: boolean;
  threshold: number;
  activeFrom: string | null;
  isSuperAdmin: boolean;
  canChooseBuyer: boolean;
  userName: string;
  buyers: string[];
  affectations: string[];
  units: string[];
  matricules: string[];
  requests: PurchaseRequestRow[];
};

function fail(error: string): ActionResult<never> {
  return { ok: false, error };
}

function refresh() {
  revalidatePath("/caisse");
}

function missingSchema(message: string): boolean {
  return /caisse_purchase_request|purchase_threshold|purchase_rule|schema cache|does not exist/i.test(message);
}

async function gate() {
  const workspace = await getWorkspaceProfile();
  if (!workspace) return fail("Session requise.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("caisse_my_context");
  if (error) return fail(error.message);
  if (!data || typeof data !== "object") return fail("Accès caisse refusé.");
  const ctx = data as Record<string, unknown>;
  return {
    supabase,
    userName: String(ctx.userName || workspace.fullName),
    isAdmin: !!ctx.isAdmin,
    isMaster: !!ctx.isMaster,
    isSuperAdmin: ctx.isSuperAdmin != null ? !!ctx.isSuperAdmin : workspace.isSuperAdmin,
  };
}

async function refuseBeforeStart(supabase: Awaited<ReturnType<typeof createClient>>): Promise<string | null> {
  const rule = await supabase.rpc("caisse_purchase_rule");
  if (rule.error) return rule.error.message;
  const row = Array.isArray(rule.data) ? rule.data[0] : rule.data;
  const activeFrom = row?.active_from ? String(row.active_from) : null;
  if (!activeFrom) return "Demandes d'achat inactives.";
  if (purchaseRuleStarted(activeFrom)) return null;
  return `Les demandes d'achat démarrent le ${purchaseRuleStartLabel(activeFrom)}.`;
}

export async function getCaissePurchaseBoard(): Promise<ActionResult<PurchaseRequestBoard>> {
  const access = await gate();
  if ("ok" in access) return access;
  const { supabase, userName, isAdmin, isMaster, isSuperAdmin } = access;

  const rule = await supabase.rpc("caisse_purchase_rule");
  if (rule.error) {
    if (missingSchema(rule.error.message)) {
      return {
        ok: true,
        data: {
          ready: false,
          threshold: 5000,
          activeFrom: null,
          isSuperAdmin,
          canChooseBuyer: isAdmin || isMaster,
          userName,
          buyers: [],
          affectations: [],
          units: [],
          matricules: [],
          requests: [],
        },
      };
    }
    return fail(rule.error.message);
  }
  const ruleRow = Array.isArray(rule.data) ? rule.data[0] : rule.data;
  const [requestsRes, buyersRes, directoryRes, listsRes] = await Promise.all([
    supabase
      .from("caisse_purchase_requests")
      .select(
        "id, request_number, status, buyer_name, affectation, matricule, reason, estimated_total, notify_email_ok, notify_telegram_ok, notify_error, reject_reason, used_operation_id, created_at, lines:caisse_purchase_request_lines(line_no, designation, item_val, unit, qty, unit_price)",
      )
      .order("request_number", { ascending: false })
      .limit(300),
    supabase.from("caisse_journal_buyers").select("name").eq("active", true).order("name"),
    // Même annuaire que la liste « Au nom de » d'une opération : utilisateurs caisse actifs + acheteurs du journal.
    supabase.rpc("caisse_name_directory"),
    supabase.from("caisse_lists").select("list_key, label, sort_order").order("sort_order"),
  ]);
  if (requestsRes.error) return fail(requestsRes.error.message);
  if (buyersRes.error) return fail(buyersRes.error.message);
  if (listsRes.error) return fail(listsRes.error.message);
  const buyerNames = new Set<string>();
  if (!directoryRes.error) {
    for (const row of (directoryRes.data ?? []) as { name?: string }[]) {
      if (row.name) buyerNames.add(row.name);
    }
  }
  for (const row of buyersRes.data ?? []) {
    if (row.name) buyerNames.add(String(row.name));
  }
  if (userName) buyerNames.add(userName);
  const buyers = [...buyerNames]
    .filter((name) => !isCaissePrincipaleName(name))
    .sort((a, b) => a.localeCompare(b, "fr"));

  const requests = (requestsRes.data ?? []).map((row) => {
    const lines = Array.isArray(row.lines) ? [...row.lines] : [];
    lines.sort((a, b) => Number(a.line_no) - Number(b.line_no));
    return {
      id: row.id as string,
      requestNumber: Number(row.request_number) || 0,
      status: row.status as PurchaseRequestStatus,
      buyer: String(row.buyer_name || ""),
      affectation: String(row.affectation || ""),
      matricule: String(row.matricule || ""),
      reason: String(row.reason || ""),
      estimatedTotal: Number(row.estimated_total) || 0,
      notifyEmailOk: !!row.notify_email_ok,
      notifyTelegramOk: !!row.notify_telegram_ok,
      notifyError: (row.notify_error as string | null) ?? null,
      rejectReason: (row.reject_reason as string | null) ?? null,
      usedOperationId: (row.used_operation_id as string | null) ?? null,
      createdAt: String(row.created_at || ""),
      lines: lines.map((line) => ({
        designation: String(line.designation || ""),
        itemVal: String(line.item_val || ""),
        unit: String(line.unit || "U"),
        qty: Number(line.qty) || 0,
        unitPrice: Number(line.unit_price) || 0,
      })),
    };
  });

  const lists = listsRes.data ?? [];
  return {
    ok: true,
    data: {
      ready: true,
      threshold: Number(ruleRow?.threshold) || 5000,
      activeFrom: ruleRow?.active_from ? String(ruleRow.active_from) : null,
      isSuperAdmin,
      canChooseBuyer: isAdmin || isMaster,
      userName,
      buyers,
      affectations: lists.filter((row) => row.list_key === "AFFECTATION").map((row) => String(row.label)),
      units: lists.filter((row) => row.list_key === "UNIT").map((row) => String(row.label)),
      matricules: lists.filter((row) => row.list_key === "MATRICULE").map((row) => String(row.label)),
      requests,
    },
  };
}

export async function saveCaissePurchaseRequest(input: {
  id?: string;
  buyer: string;
  affectation: string;
  matricule: string;
  reason: string;
  lines: PurchaseRequestLine[];
}): Promise<ActionResult<{ id: string; message: string }>> {
  const access = await gate();
  if ("ok" in access) return access;
  const notStarted = await refuseBeforeStart(access.supabase);
  if (notStarted) return fail(notStarted);
  const saved = await access.supabase.rpc("caisse_save_purchase_request", {
    p_id: input.id || null,
    p_buyer: input.buyer,
    p_affectation: input.affectation,
    p_matricule: input.matricule,
    p_reason: input.reason,
    p_lines: input.lines.map((line) => ({
      designation: line.designation,
      itemVal: line.itemVal,
      unit: line.unit,
      qty: line.qty,
      unitPrice: line.unitPrice,
    })),
  });
  if (saved.error) return fail(saved.error.message);
  refresh();
  return { ok: true, data: { id: String(saved.data), message: "Demande enregistrée en brouillon." } };
}

async function deliverNotice(
  supabase: Awaited<ReturnType<typeof createClient>>,
  id: string,
): Promise<ActionResult<{ message: string }>> {
  const row = await supabase
    .from("caisse_purchase_requests")
    .select(
      "request_number, buyer_name, affectation, matricule, reason, estimated_total, lines:caisse_purchase_request_lines(designation, qty, unit, unit_price, line_no)",
    )
    .eq("id", id)
    .maybeSingle();
  if (row.error) return fail(row.error.message);
  if (!row.data) return fail("Demande introuvable.");
  const lines = Array.isArray(row.data.lines) ? [...row.data.lines] : [];
  lines.sort((a, b) => Number(a.line_no) - Number(b.line_no));
  const notice = await notifyPurchaseRequest({
    requestNumber: Number(row.data.request_number) || 0,
    buyer: String(row.data.buyer_name || ""),
    affectation: String(row.data.affectation || ""),
    matricule: String(row.data.matricule || ""),
    reason: String(row.data.reason || ""),
    estimatedTotal: Number(row.data.estimated_total) || 0,
    lines: lines.map((line) => ({
      designation: String(line.designation || ""),
      qty: Number(line.qty) || 0,
      unit: String(line.unit || "U"),
      unitPrice: Number(line.unit_price) || 0,
    })),
  });
  const marked = await supabase.rpc("caisse_mark_purchase_request_notify", {
    p_id: id,
    p_email_ok: notice.emailOk,
    p_telegram_ok: notice.telegramOk,
    p_error: notice.error,
  });
  if (marked.error) return fail(marked.error.message);
  refresh();
  if (!notice.emailOk || !notice.telegramOk) {
    return {
      ok: true,
      data: {
        message: `Demande enregistrée, avis incomplet : ${notice.error || "e-mail ou Telegram non envoyé"}. L'achat reste bloqué. Vous pouvez renvoyer l'avis.`,
      },
    };
  }
  return { ok: true, data: { message: "Demande envoyée au super-admin par e-mail et Telegram." } };
}

export async function submitCaissePurchaseRequest(id: string): Promise<ActionResult<{ message: string }>> {
  const access = await gate();
  if ("ok" in access) return access;
  const notStarted = await refuseBeforeStart(access.supabase);
  if (notStarted) return fail(notStarted);
  const submitted = await access.supabase.rpc("caisse_submit_purchase_request", { p_id: id });
  if (submitted.error) return fail(submitted.error.message);
  return deliverNotice(access.supabase, id);
}

export async function retryCaissePurchaseRequestNotify(id: string): Promise<ActionResult<{ message: string }>> {
  const access = await gate();
  if ("ok" in access) return access;
  const notStarted = await refuseBeforeStart(access.supabase);
  if (notStarted) return fail(notStarted);
  const row = await access.supabase.from("caisse_purchase_requests").select("status").eq("id", id).maybeSingle();
  if (row.error) return fail(row.error.message);
  if (row.data?.status !== "sent") return fail("Seul un avis d'une demande envoyée peut être renvoyé.");
  return deliverNotice(access.supabase, id);
}

export async function decideCaissePurchaseRequest(input: {
  id: string;
  approve: boolean;
  reason?: string;
}): Promise<ActionResult<{ message: string }>> {
  const access = await gate();
  if ("ok" in access) return access;
  const notStarted = await refuseBeforeStart(access.supabase);
  if (notStarted) return fail(notStarted);
  if (!access.isSuperAdmin) return fail("Décision réservée au super-admin.");
  const decided = await access.supabase.rpc("caisse_decide_purchase_request", {
    p_id: input.id,
    p_approve: input.approve,
    p_reason: input.reason || "",
  });
  if (decided.error) return fail(decided.error.message);
  refresh();
  return {
    ok: true,
    data: {
      message: input.approve
        ? `Demande N° ${decided.data} acceptée. L'achat peut être enregistré.`
        : `Demande N° ${decided.data} refusée.`,
    },
  };
}

export async function setCaissePurchaseThreshold(amount: number): Promise<ActionResult<{ message: string }>> {
  const access = await gate();
  if ("ok" in access) return access;
  if (!access.isSuperAdmin) return fail("Le seuil est réservé au super-admin.");
  const saved = await access.supabase.rpc("caisse_set_purchase_threshold", { p_amount: amount });
  if (saved.error) return fail(saved.error.message);
  refresh();
  return { ok: true, data: { message: `Seuil enregistré : ${Number(saved.data).toFixed(2)} DA.` } };
}
