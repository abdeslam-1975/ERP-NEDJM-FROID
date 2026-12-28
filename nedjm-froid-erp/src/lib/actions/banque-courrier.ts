"use server";

import { revalidatePath } from "next/cache";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import {
  allowedBanqueExternalUrl,
  BANQUE_DOCS_BUCKET,
  guessExtFromMime,
  isSafeBanqueDataUrl,
  parseBanqueStorageRef,
  toBanqueStorageRef,
} from "@/lib/banque/documents";
import type {
  BanqueCourrier,
  BanqueCourrierDirection,
  BanqueCourrierStatus,
} from "@/lib/banque/courrier";
import {
  COURRIER_DEFAULT_PLACE,
  courrierUiLabels,
  defaultSalutation,
  parseBanqueCourrierLang,
  renderBanqueCourrierSortantHtml,
} from "@/lib/banque/courrier";
import { companyLetterheadUrl } from "@/lib/hr/company-letterhead";
import { requestOrigin } from "@/lib/pdf/print-archive";
import { createClient } from "@/lib/supabase/server";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

function fail(error: { message: string; code?: string } | string): ActionResult<never> {
  const message = typeof error === "string" ? error : error.message;
  const code = typeof error === "string" ? undefined : error.code;
  return {
    ok: false,
    error:
      code === "42501" || message.toLowerCase().includes("permission")
        ? "Accès refusé par les droits financiers (RBAC)."
        : message,
  };
}

function refresh() {
  revalidatePath("/finance");
}

async function canWrite(): Promise<boolean> {
  const supabase = await createClient();
  const [c, u] = await Promise.all([
    supabase.rpc("fin_can_access", { p_action: "create", p_site_id: null }),
    supabase.rpc("fin_can_access", { p_action: "update", p_site_id: null }),
  ]);
  return !!c.data || !!u.data;
}

async function canRead(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("fin_can_access", {
    p_action: "read",
    p_site_id: null,
  });
  return !!data;
}

const COURRIER_SELECT =
  "id, direction, account_id, ref_no, doc_date, lang, place, recipient_title, recipient_org, recipient_city, account_ref, salutation, subject, body_text, scan_url, scan_name, status, created_at, updated_at";

function mapRow(row: Record<string, unknown>, accountName?: string | null): BanqueCourrier {
  return {
    id: String(row.id),
    direction: row.direction as BanqueCourrierDirection,
    account_id: (row.account_id as string | null) ?? null,
    account_name: accountName ?? null,
    ref_no: (row.ref_no as string | null) ?? null,
    doc_date: String(row.doc_date),
    lang: parseBanqueCourrierLang(row.lang),
    place: String(row.place ?? COURRIER_DEFAULT_PLACE),
    recipient_title: String(row.recipient_title ?? ""),
    recipient_org: String(row.recipient_org ?? ""),
    recipient_city: String(row.recipient_city ?? ""),
    account_ref: String(row.account_ref ?? ""),
    salutation: String(row.salutation ?? ""),
    subject: String(row.subject ?? ""),
    body_text: String(row.body_text ?? ""),
    scan_url: (row.scan_url as string | null) ?? null,
    scan_name: String(row.scan_name ?? ""),
    status: row.status as BanqueCourrierStatus,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export async function listBanqueCourriers(
  direction: BanqueCourrierDirection,
): Promise<ActionResult<{ rows: BanqueCourrier[] }>> {
  if (!(await canRead())) return fail("Accès refusé.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_bank_courriers")
    .select(COURRIER_SELECT)
    .eq("direction", direction)
    .order("doc_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    if (/schema cache|does not exist|PGRST/i.test(error.message)) {
      return fail(
        "Table courrier Banque absente ou colonnes manquantes. Appliquez les migrations courrier (dont 20261210120000_banque_courrier_letter_fields).",
      );
    }
    return fail(error);
  }

  const accountIds = [
    ...new Set(
      (data ?? [])
        .map((r) => r.account_id as string | null)
        .filter((id): id is string => !!id),
    ),
  ];
  const nameById = new Map<string, string>();
  if (accountIds.length > 0) {
    const { data: accounts } = await supabase
      .from("fin_accounts")
      .select("id, name")
      .in("id", accountIds);
    for (const a of accounts ?? []) {
      nameById.set(String(a.id), String(a.name));
    }
  }

  return {
    ok: true,
    data: {
      rows: (data ?? []).map((r) =>
        mapRow(r as Record<string, unknown>, r.account_id ? nameById.get(String(r.account_id)) : null),
      ),
    },
  };
}

export async function saveBanqueCourrier(input: {
  id?: string | null;
  direction: BanqueCourrierDirection;
  lang?: string | null;
  account_id?: string | null;
  doc_date: string;
  place?: string | null;
  recipient_title?: string | null;
  recipient_org?: string | null;
  recipient_city?: string | null;
  account_ref?: string | null;
  salutation?: string | null;
  subject: string;
  body_text?: string;
  scan_url?: string | null;
  scan_name?: string;
  finalize?: boolean;
}): Promise<ActionResult<BanqueCourrier>> {
  if (!(await canWrite())) return fail("Permission refusée.");
  if (input.direction !== "OUT" && input.direction !== "IN") {
    return fail("Direction invalide.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.doc_date)) return fail("Date invalide.");
  const lang = parseBanqueCourrierLang(input.lang);
  const labels = courrierUiLabels(lang);
  const subject = String(input.subject ?? "").trim();
  if (!subject) return fail(labels.subjectMissing);
  const body = String(input.body_text ?? "");
  const place =
    String(input.place ?? COURRIER_DEFAULT_PLACE).trim() || COURRIER_DEFAULT_PLACE;
  const recipientTitle = String(input.recipient_title ?? "").trim();
  const recipientOrg = String(input.recipient_org ?? "").trim();
  const recipientCity = String(input.recipient_city ?? "").trim();
  const accountRef = String(input.account_ref ?? "").trim();
  const salutation =
    String(input.salutation ?? "").trim() ||
    defaultSalutation(lang, recipientTitle);
  const accountId =
    input.account_id && /^[0-9a-f-]{36}$/i.test(input.account_id) ? input.account_id : null;

  const workspace = await getWorkspaceProfile();
  if (!workspace) return fail("Session requise.");
  const supabase = await createClient();

  if (accountId) {
    const { data: acc, error: accErr } = await supabase
      .from("fin_accounts")
      .select("id, name")
      .eq("id", accountId)
      .eq("account_type", "BANK")
      .maybeSingle();
    if (accErr) return fail(accErr);
    if (!acc) return fail("Banque introuvable.");
  }

  let existing: Record<string, unknown> | null = null;
  if (input.id) {
    if (!/^[0-9a-f-]{36}$/i.test(input.id)) return fail("Correspondance invalide.");
    const { data, error } = await supabase
      .from("fin_bank_courriers")
      .select("*")
      .eq("id", input.id)
      .maybeSingle();
    if (error) return fail(error);
    if (!data) return fail("Correspondance introuvable.");
    existing = data as Record<string, unknown>;
    if (String(existing.direction) !== input.direction) {
      return fail("Direction non modifiable.");
    }
  }

  if (input.direction === "IN") {
    const scanUrl = (input.scan_url ?? (existing?.scan_url as string | null) ?? null)?.trim() || null;
    const scanName = String(input.scan_name ?? existing?.scan_name ?? "").trim();
    if (input.finalize && !scanUrl) return fail(labels.scanMissing);
    const status: BanqueCourrierStatus = input.finalize ? "RECEIVED" : "DRAFT";
    const payload = {
      direction: "IN" as const,
      account_id: accountId,
      doc_date: input.doc_date,
      lang,
      place,
      recipient_title: recipientTitle,
      recipient_org: recipientOrg,
      recipient_city: recipientCity,
      account_ref: accountRef,
      salutation,
      subject,
      body_text: body,
      scan_url: scanUrl,
      scan_name: scanName,
      status,
      updated_at: new Date().toISOString(),
      ...(existing ? {} : { created_by: workspace.id }),
    };
    if (existing) {
      const { data, error } = await supabase
        .from("fin_bank_courriers")
        .update(payload)
        .eq("id", existing.id)
        .select("*")
        .single();
      if (error) return fail(error);
      refresh();
      return { ok: true, data: mapRow(data as Record<string, unknown>) };
    }
    const { data, error } = await supabase
      .from("fin_bank_courriers")
      .insert(payload)
      .select("*")
      .single();
    if (error) return fail(error);
    refresh();
    return { ok: true, data: mapRow(data as Record<string, unknown>) };
  }

  // OUT — header fields required on finalize (and recommended on draft)
  if (input.finalize) {
    if (!accountId) return fail(labels.bankMissing);
    if (!place) return fail(labels.placeMissing);
    if (!recipientTitle || !recipientOrg || !recipientCity) {
      return fail(labels.recipientMissing);
    }
    if (!accountRef) return fail(labels.accountRefMissing);
    if (!body.trim()) return fail(labels.bodyMissing);
  }

  let refNo = (existing?.ref_no as string | null) ?? null;
  let status: BanqueCourrierStatus = (existing?.status as BanqueCourrierStatus) ?? "DRAFT";
  if (input.finalize) {
    if (!refNo) {
      const { data: nextNo, error: noErr } = await supabase.rpc("fin_bank_next_courrier_out_no");
      if (noErr) {
        if (/schema cache|does not exist|PGRST/i.test(noErr.message)) {
          return fail(
            "Fonction numéro de sortant absente. Appliquez la migration courrier.",
          );
        }
        return fail(noErr);
      }
      refNo = String(nextNo);
    }
    status = "SENT";
  }

  const payload = {
    direction: "OUT" as const,
    account_id: accountId,
    ref_no: refNo,
    doc_date: input.doc_date,
    lang,
    place,
    recipient_title: recipientTitle,
    recipient_org: recipientOrg,
    recipient_city: recipientCity,
    account_ref: accountRef,
    salutation,
    subject,
    body_text: body,
    scan_url: null,
    scan_name: "",
    status,
    updated_at: new Date().toISOString(),
    ...(existing ? {} : { created_by: workspace.id }),
  };

  if (existing) {
    const { data, error } = await supabase
      .from("fin_bank_courriers")
      .update(payload)
      .eq("id", existing.id)
      .select("*")
      .single();
    if (error) return fail(error);
    refresh();
    return { ok: true, data: mapRow(data as Record<string, unknown>) };
  }
  const { data, error } = await supabase
    .from("fin_bank_courriers")
    .insert(payload)
    .select("*")
    .single();
  if (error) return fail(error);
  refresh();
  return { ok: true, data: mapRow(data as Record<string, unknown>) };
}

export async function deleteBanqueCourrier(id: string): Promise<ActionResult> {
  if (!(await canWrite())) return fail("Permission refusée.");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("Correspondance invalide.");
  const supabase = await createClient();
  const { error } = await supabase.from("fin_bank_courriers").delete().eq("id", id);
  if (error) return fail(error);
  refresh();
  return { ok: true, data: undefined };
}

export async function prepareBanqueCourrierScanUpload(input: {
  file_name: string;
  mime: string;
  size: number;
}): Promise<ActionResult<{ path: string; token: string; ref: string }>> {
  if (!(await canWrite())) return fail("Permission refusée.");
  if (!Number.isFinite(input.size) || input.size < 1) return fail("Fichier vide.");
  if (input.size > 8 * 1024 * 1024) return fail("Fichier trop volumineux (max 8 Mo).");
  const supabase = await createClient();
  const ext = guessExtFromMime(input.mime, input.file_name);
  const path = `courrier/scans/${crypto.randomUUID()}/scan.${ext}`;
  const { data, error } = await supabase.storage
    .from(BANQUE_DOCS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data?.token) {
    return fail(error?.message ?? "Envoi de scan refusé.");
  }
  return {
    ok: true,
    data: { path, token: data.token, ref: toBanqueStorageRef(path) },
  };
}

export async function getBanqueCourrierScanUrl(
  courrierId: string,
): Promise<ActionResult<{ url: string }>> {
  if (!(await canRead())) return fail("Accès refusé.");
  if (!/^[0-9a-f-]{36}$/i.test(courrierId)) return fail("Correspondance invalide.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_bank_courriers")
    .select("scan_url")
    .eq("id", courrierId)
    .maybeSingle();
  if (error) return fail(error);
  const ref = data?.scan_url ? String(data.scan_url) : "";
  const path = parseBanqueStorageRef(ref);
  if (!path) {
    const fallback = allowedBanqueExternalUrl(ref) ?? (isSafeBanqueDataUrl(ref) ? ref.trim() : null);
    if (fallback) return { ok: true, data: { url: fallback } };
    return fail("Scan introuvable.");
  }
  const signed = await supabase.storage.from(BANQUE_DOCS_BUCKET).createSignedUrl(path, 60 * 30);
  if (signed.error || !signed.data?.signedUrl) {
    return fail(signed.error?.message ?? "Lien scan indisponible.");
  }
  return { ok: true, data: { url: signed.data.signedUrl } };
}

export async function getBanqueCourrierPrintHtml(
  courrierId: string,
): Promise<ActionResult<{ html: string }>> {
  if (!(await canRead())) return fail("Accès refusé.");
  if (!/^[0-9a-f-]{36}$/i.test(courrierId)) return fail("Correspondance invalide.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_bank_courriers")
    .select(COURRIER_SELECT)
    .eq("id", courrierId)
    .maybeSingle();
  if (error) return fail(error);
  if (!data) return fail("Correspondance introuvable.");
  if (data.direction !== "OUT") return fail("Impression réservée aux correspondances départ.");
  if (!data.ref_no) return fail("Attribuez d'abord le N° de départ (Enregistrer / Envoyer).");

  let bankName: string | null = null;
  if (data.account_id) {
    const acc = await supabase
      .from("fin_accounts")
      .select("name")
      .eq("id", data.account_id)
      .maybeSingle();
    bankName = acc.data?.name ? String(acc.data.name) : null;
  }

  const origin = await requestOrigin();
  const html = renderBanqueCourrierSortantHtml({
    letterheadUrl: companyLetterheadUrl(null, origin),
    refNo: String(data.ref_no),
    docDate: String(data.doc_date),
    subject: String(data.subject ?? ""),
    bodyText: String(data.body_text ?? ""),
    place: String(data.place ?? COURRIER_DEFAULT_PLACE),
    recipientTitle: String(data.recipient_title ?? ""),
    recipientOrg: String(data.recipient_org ?? ""),
    recipientCity: String(data.recipient_city ?? ""),
    accountRef: String(data.account_ref ?? ""),
    salutation: String(data.salutation ?? ""),
    bankName,
    origin,
    lang: parseBanqueCourrierLang(data.lang),
  });
  return { ok: true, data: { html } };
}
