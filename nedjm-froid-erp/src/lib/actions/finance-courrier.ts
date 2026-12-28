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
import {
  COURRIER_DEFAULT_PLACE,
  defaultSalutation,
  parseBanqueCourrierLang,
  renderBanqueCourrierSortantHtml,
  type BanqueCourrierLang,
  type BanqueCourrierStatus,
} from "@/lib/banque/courrier";
import {
  financeCourrierLocked,
  financeCourrierSaveError,
  isFinanceCourrierScanFile,
  parseFinanceCourrierSource,
  type FinanceCourrierDirection,
  type FinanceCourrierSource,
} from "@/lib/banque/finance-courrier";
import { companyLetterheadUrl } from "@/lib/hr/company-letterhead";
import { requestOrigin } from "@/lib/pdf/print-archive";
import { createClient } from "@/lib/supabase/server";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

export type FinanceCourrierRow = {
  id: string;
  direction: FinanceCourrierDirection;
  source: FinanceCourrierSource;
  account_id: string | null;
  account_name: string | null;
  client_id: string | null;
  client_name: string | null;
  affectation: string;
  tag: string;
  ref_no: string | null;
  doc_date: string;
  lang: BanqueCourrierLang;
  place: string;
  recipient_title: string;
  recipient_org: string;
  recipient_city: string;
  account_ref: string;
  salutation: string;
  subject: string;
  body_text: string;
  scan_url: string | null;
  scan_name: string;
  status: BanqueCourrierStatus;
  created_at: string;
  updated_at: string;
};

export type FinanceCourrierDesk = {
  rows: FinanceCourrierRow[];
  accounts: { id: string; name: string; bank_name: string | null; account_number: string | null }[];
  clients: { id: string; name: string }[];
  affectations: string[];
  tags: { direction: FinanceCourrierDirection; label: string }[];
  canWrite: boolean;
  canDeleteBanque: boolean;
  canDeleteVentes: boolean;
  today: string;
};

function fail(error: { message: string; code?: string } | string): ActionResult<never> {
  const message = typeof error === "string" ? error : error.message;
  const code = typeof error === "string" ? undefined : error.code;
  return {
    ok: false,
    error:
      code === "42501" || message.toLowerCase().includes("permission")
        ? "Accès refusé au registre Correspondance."
        : message,
  };
}

function refresh() {
  revalidatePath("/finance/courrier");
  revalidatePath("/finance");
  revalidatePath("/ventes");
}

async function access(): Promise<{
  read: boolean;
  write: boolean;
  canDeleteBanque: boolean;
  canDeleteVentes: boolean;
}> {
  const supabase = await createClient();
  const [fr, vr, fc, fu, vc, vu, bankDelete, ventesDelete] = await Promise.all([
    supabase.rpc("fin_can_access", { p_action: "read", p_site_id: null }),
    supabase.rpc("sal_can", { p_action: "read" }),
    supabase.rpc("fin_can_access", { p_action: "create", p_site_id: null }),
    supabase.rpc("fin_can_access", { p_action: "update", p_site_id: null }),
    supabase.rpc("sal_can", { p_action: "create" }),
    supabase.rpc("sal_can", { p_action: "update" }),
    supabase.rpc("fin_bank_can_delete"),
    supabase.rpc("sal_can", { p_action: "delete" }),
  ]);
  const read = !!fr.data || !!vr.data;
  const write = !!fc.data || !!fu.data || !!vc.data || !!vu.data;
  return {
    read,
    write,
    canDeleteBanque: !!bankDelete.data,
    canDeleteVentes: !!ventesDelete.data,
  };
}

function deleteDenied(source: FinanceCourrierSource, rights: { canDeleteBanque: boolean; canDeleteVentes: boolean }): boolean {
  return source === "VENTES" ? !rights.canDeleteVentes : !rights.canDeleteBanque;
}

const SELECT =
  "id, direction, source, account_id, client_id, affectation, tag, ref_no, doc_date, lang, place, recipient_title, recipient_org, recipient_city, account_ref, salutation, subject, body_text, scan_url, scan_name, status, created_at, updated_at";

function mapRow(
  row: Record<string, unknown>,
  names: { accounts: Map<string, string>; clients: Map<string, string> },
): FinanceCourrierRow {
  const accountId = (row.account_id as string | null) ?? null;
  const clientId = (row.client_id as string | null) ?? null;
  return {
    id: String(row.id),
    direction: row.direction === "IN" ? "IN" : "OUT",
    source: parseFinanceCourrierSource(row.source),
    account_id: accountId,
    account_name: accountId ? names.accounts.get(accountId) ?? null : null,
    client_id: clientId,
    client_name: clientId ? names.clients.get(clientId) ?? null : null,
    affectation: String(row.affectation ?? ""),
    tag: String(row.tag ?? ""),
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

function todayAlgiers(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Algiers",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function getFinanceCourrierDesk(): Promise<ActionResult<FinanceCourrierDesk>> {
  const rights = await access();
  if (!rights.read) return fail("Accès refusé.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_bank_courriers")
    .select(SELECT)
    .order("doc_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(800);
  if (error) {
    if (/schema cache|does not exist|PGRST|column/i.test(error.message)) {
      return fail("Registre Correspondance absent. Appliquez la migration finance_courrier_register.");
    }
    return fail(error);
  }

  const [accountsRes, clientsRes, listsRes, tagsRes] = await Promise.all([
    supabase.from("fin_accounts").select("id, name, bank_name, account_number").eq("account_type", "BANK").order("name"),
    supabase.from("ref_clients").select("id, nom_fr, nom_ar, code_client").order("nom_fr").limit(1000),
    supabase.from("fin_bank_lists").select("label").eq("list_key", "AFFECTATION").eq("active", true).order("sort_order"),
    supabase.from("fin_courrier_tags").select("direction, label").eq("active", true).order("sort_order"),
  ]);

  const accounts = (accountsRes.data ?? []).map((a) => ({
    id: String(a.id),
    name: String(a.name),
    bank_name: a.bank_name ? String(a.bank_name) : null,
    account_number: a.account_number ? String(a.account_number) : null,
  }));
  const clients = (clientsRes.data ?? []).map((c) => ({
    id: String(c.id),
    name: String(c.nom_fr || c.nom_ar || c.code_client || "Client"),
  }));
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  const clientNames = new Map(clients.map((c) => [c.id, c.name]));

  const missingAccounts = [
    ...new Set(
      (data ?? [])
        .map((r) => r.account_id as string | null)
        .filter((id): id is string => !!id && !accountNames.has(id)),
    ),
  ];
  if (missingAccounts.length) {
    const extra = await supabase.from("fin_accounts").select("id, name").in("id", missingAccounts);
    for (const a of extra.data ?? []) accountNames.set(String(a.id), String(a.name));
  }

  return {
    ok: true,
    data: {
      rows: (data ?? []).map((r) => mapRow(r as Record<string, unknown>, { accounts: accountNames, clients: clientNames })),
      accounts,
      clients,
      affectations: (listsRes.data ?? []).map((r) => String(r.label)),
      tags: (tagsRes.data ?? []).map((t) => ({
        direction: t.direction === "IN" ? "IN" : "OUT",
        label: String(t.label),
      })),
      canWrite: rights.write,
      canDeleteBanque: rights.canDeleteBanque,
      canDeleteVentes: rights.canDeleteVentes,
      today: todayAlgiers(),
    },
  };
}

export async function saveFinanceCourrier(input: {
  id?: string | null;
  direction: FinanceCourrierDirection;
  source: FinanceCourrierSource;
  lang?: string | null;
  account_id?: string | null;
  client_id?: string | null;
  affectation?: string | null;
  tag?: string | null;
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
}): Promise<ActionResult<FinanceCourrierRow>> {
  const rights = await access();
  if (!rights.write) return fail("Permission refusée.");
  if (input.direction !== "OUT" && input.direction !== "IN") return fail("Direction invalide.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.doc_date)) return fail("Date invalide.");

  const source = parseFinanceCourrierSource(input.source);
  const lang = parseBanqueCourrierLang(input.lang);
  const subject = String(input.subject ?? "").trim();
  const body = String(input.body_text ?? "");
  const place = String(input.place ?? COURRIER_DEFAULT_PLACE).trim() || COURRIER_DEFAULT_PLACE;
  const recipientTitle = String(input.recipient_title ?? "").trim();
  const recipientOrg = String(input.recipient_org ?? "").trim();
  const recipientCity = String(input.recipient_city ?? "").trim();
  const accountRef = String(input.account_ref ?? "").trim();
  const salutation = String(input.salutation ?? "").trim() || defaultSalutation(lang, recipientTitle);
  const accountId = input.account_id && /^[0-9a-f-]{36}$/i.test(input.account_id) ? input.account_id : null;
  const clientId = input.client_id && /^[0-9a-f-]{36}$/i.test(input.client_id) ? input.client_id : null;
  const affectation = String(input.affectation ?? "").trim();
  const tag = String(input.tag ?? "").trim();
  const finalize = !!input.finalize;

  const workspace = await getWorkspaceProfile();
  if (!workspace) return fail("Session requise.");
  const supabase = await createClient();

  let existing: Record<string, unknown> | null = null;
  if (input.id) {
    if (!/^[0-9a-f-]{36}$/i.test(input.id)) return fail("Correspondance invalide.");
    const { data, error } = await supabase.from("fin_bank_courriers").select("*").eq("id", input.id).maybeSingle();
    if (error) return fail(error);
    if (!data) return fail("Correspondance introuvable.");
    existing = data as Record<string, unknown>;
    if (String(existing.direction) !== input.direction) return fail("Direction non modifiable.");
    if (financeCourrierLocked(String(existing.status ?? ""))) {
      return fail("Correspondance archivée : modification impossible.");
    }
  }

  const scanUrl = (input.scan_url ?? (existing?.scan_url as string | null) ?? null)?.trim() || null;
  const scanName = String(input.scan_name ?? existing?.scan_name ?? "").trim();
  const problem = financeCourrierSaveError({
    direction: input.direction,
    source,
    finalize,
    accountId,
    clientId,
    subject,
    body,
    place,
    recipientTitle,
    recipientOrg,
    recipientCity,
    accountRef,
    scanUrl: input.direction === "IN" ? scanUrl : scanUrl,
  });
  if (problem) return fail(problem);

  if (accountId) {
    const { data: acc, error: accErr } = await supabase
      .from("fin_accounts")
      .select("id")
      .eq("id", accountId)
      .eq("account_type", "BANK")
      .maybeSingle();
    if (accErr) return fail(accErr);
    if (!acc && source === "BANQUE") return fail("Banque introuvable.");
  } else if (finalize && source === "BANQUE") {
    return fail("Banque obligatoire.");
  }
  if (clientId) {
    const { data: client, error: clientErr } = await supabase.from("ref_clients").select("id").eq("id", clientId).maybeSingle();
    if (clientErr) return fail(clientErr);
    if (!client) return fail("Client introuvable.");
  }

  let refNo = (existing?.ref_no as string | null) ?? null;
  let status: BanqueCourrierStatus = (existing?.status as BanqueCourrierStatus) ?? "DRAFT";
  if (finalize && input.direction === "OUT") {
    if (!refNo) {
      const { data: nextNo, error: noErr } = await supabase.rpc("fin_bank_next_courrier_out_no");
      if (noErr) return fail(noErr);
      refNo = String(nextNo);
    }
    if (status !== "ARCHIVED") status = "SENT";
  }
  if (finalize && input.direction === "IN") {
    if (!refNo) {
      const { data: nextNo, error: noErr } = await supabase.rpc("fin_bank_next_courrier_in_no");
      if (noErr) return fail(noErr);
      refNo = String(nextNo);
    }
    status = "ARCHIVED";
  }
  if (!finalize && !existing) status = "DRAFT";

  const payload = {
    direction: input.direction,
    source,
    account_id: source === "BANQUE" ? accountId : null,
    client_id: clientId,
    affectation,
    tag,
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
    scan_url: scanUrl,
    scan_name: scanName,
    status,
    updated_at: new Date().toISOString(),
    ...(existing ? {} : { created_by: workspace.id }),
  };

  const query = existing
    ? supabase.from("fin_bank_courriers").update(payload).eq("id", String(existing.id)).select("*").single()
    : supabase.from("fin_bank_courriers").insert(payload).select("*").single();
  const { data, error } = await query;
  if (error) return fail(error);
  refresh();
  return {
    ok: true,
    data: mapRow(data as Record<string, unknown>, { accounts: new Map(), clients: new Map() }),
  };
}

export async function attachFinanceCourrierSignedScan(input: {
  id: string;
  scan_url: string;
  scan_name: string;
}): Promise<ActionResult> {
  const rights = await access();
  if (!rights.write) return fail("Permission refusée.");
  if (!/^[0-9a-f-]{36}$/i.test(input.id)) return fail("Correspondance invalide.");
  const scanUrl = input.scan_url.trim();
  if (!scanUrl) return fail("PDF signé manquant.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_bank_courriers")
    .select("id, direction, ref_no, status")
    .eq("id", input.id)
    .maybeSingle();
  if (error) return fail(error);
  if (!data) return fail("Correspondance introuvable.");
  if (financeCourrierLocked(String(data.status ?? ""))) {
    return fail("Correspondance archivée : modification impossible.");
  }
  if (data.direction !== "OUT") return fail("Le PDF ou le scan signé concerne le départ.");
  if (!data.ref_no) return fail("Enregistrez d'abord le départ pour lui attribuer un numéro.");
  const { error: upErr } = await supabase
    .from("fin_bank_courriers")
    .update({
      scan_url: scanUrl,
      scan_name: String(input.scan_name ?? "").trim(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.id);
  if (upErr) return fail(upErr);
  refresh();
  return { ok: true, data: undefined };
}

export async function archiveFinanceCourrier(id: string): Promise<ActionResult> {
  const rights = await access();
  if (!rights.write) return fail("Permission refusée.");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("Correspondance invalide.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_bank_courriers")
    .select("id, direction, status, scan_url, ref_no")
    .eq("id", id)
    .maybeSingle();
  if (error) return fail(error);
  if (!data) return fail("Correspondance introuvable.");
  if (data.direction === "OUT" && !data.scan_url) {
    return fail("Déposez d'abord le PDF ou le scan signé avant d'archiver le départ.");
  }
  if (data.direction === "IN" && !data.scan_url) return fail("L'arrivée doit avoir un scan.");
  if (!data.ref_no) return fail("Enregistrez la correspondance avant de l'archiver.");
  if (financeCourrierLocked(String(data.status ?? ""))) return fail("Correspondance déjà archivée.");
  const { error: upErr } = await supabase
    .from("fin_bank_courriers")
    .update({ status: "ARCHIVED", updated_at: new Date().toISOString() })
    .eq("id", id);
  if (upErr) return fail(upErr);
  refresh();
  return { ok: true, data: undefined };
}

export async function deleteFinanceCourrier(id: string): Promise<ActionResult> {
  const rights = await access();
  if (!rights.read) return fail("Accès refusé.");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("Correspondance invalide.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_bank_courriers")
    .select("id, source, status")
    .eq("id", id)
    .maybeSingle();
  if (error) return fail(error);
  if (!data) return fail("Correspondance introuvable.");
  if (financeCourrierLocked(String(data.status ?? ""))) {
    return fail("Correspondance archivée : suppression impossible.");
  }
  const source = parseFinanceCourrierSource(data.source);
  if (deleteDenied(source, rights)) return fail("Permission de suppression refusée.");
  const { error: delErr } = await supabase.from("fin_bank_courriers").delete().eq("id", id);
  if (delErr) return fail(delErr);
  refresh();
  return { ok: true, data: undefined };
}

export async function addFinanceCourrierTag(input: {
  direction: FinanceCourrierDirection;
  label: string;
}): Promise<ActionResult> {
  const rights = await access();
  if (!rights.write) return fail("Permission refusée.");
  if (input.direction !== "OUT" && input.direction !== "IN") return fail("Direction invalide.");
  const label = input.label.trim();
  if (!label || label.length > 80) return fail("Tag invalide.");
  const supabase = await createClient();
  const { error } = await supabase.from("fin_courrier_tags").upsert(
    { direction: input.direction, label, active: true },
    { onConflict: "direction,label" },
  );
  if (error) return fail(error);
  refresh();
  return { ok: true, data: undefined };
}

export async function prepareFinanceCourrierScanUpload(input: {
  file_name: string;
  mime: string;
  size: number;
}): Promise<ActionResult<{ path: string; token: string; ref: string }>> {
  const rights = await access();
  if (!rights.write) return fail("Permission refusée.");
  if (!Number.isFinite(input.size) || input.size < 1) return fail("Fichier vide.");
  if (input.size > 8 * 1024 * 1024) return fail("Fichier trop volumineux (max 8 Mo).");
  if (!isFinanceCourrierScanFile(input.file_name, input.mime)) return fail("PDF ou image uniquement.");
  const supabase = await createClient();
  const ext = guessExtFromMime(input.mime, input.file_name);
  const path = `courrier/scans/${crypto.randomUUID()}/scan.${ext}`;
  const { data, error } = await supabase.storage.from(BANQUE_DOCS_BUCKET).createSignedUploadUrl(path);
  if (error || !data?.token) return fail(error?.message ?? "Envoi de scan refusé.");
  return { ok: true, data: { path, token: data.token, ref: toBanqueStorageRef(path) } };
}

export async function getFinanceCourrierScanUrl(id: string): Promise<ActionResult<{ url: string }>> {
  const rights = await access();
  if (!rights.read) return fail("Accès refusé.");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("Correspondance invalide.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("fin_bank_courriers").select("scan_url").eq("id", id).maybeSingle();
  if (error) return fail(error);
  const ref = data?.scan_url ? String(data.scan_url) : "";
  const path = parseBanqueStorageRef(ref);
  if (!path) {
    const fallback = allowedBanqueExternalUrl(ref) ?? (isSafeBanqueDataUrl(ref) ? ref.trim() : null);
    if (fallback) return { ok: true, data: { url: fallback } };
    return fail("Scan introuvable.");
  }
  const signed = await supabase.storage.from(BANQUE_DOCS_BUCKET).createSignedUrl(path, 60 * 30);
  if (signed.error || !signed.data?.signedUrl) return fail(signed.error?.message ?? "Lien scan indisponible.");
  return { ok: true, data: { url: signed.data.signedUrl } };
}

export async function getFinanceCourrierPrintHtml(id: string): Promise<ActionResult<{ html: string }>> {
  const rights = await access();
  if (!rights.read) return fail("Accès refusé.");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("Correspondance invalide.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("fin_bank_courriers").select(SELECT).eq("id", id).maybeSingle();
  if (error) return fail(error);
  if (!data) return fail("Correspondance introuvable.");
  if (data.direction !== "OUT") return fail("Impression réservée au départ.");
  if (!data.ref_no) return fail("Enregistrez d'abord le départ pour l'imprimer.");

  let bankName: string | null = null;
  if (data.account_id) {
    const acc = await supabase.from("fin_accounts").select("name").eq("id", data.account_id).maybeSingle();
    bankName = acc.data?.name ? String(acc.data.name) : null;
  }
  if (!bankName && data.client_id) {
    const client = await supabase.from("ref_clients").select("nom_fr").eq("id", data.client_id).maybeSingle();
    bankName = client.data?.nom_fr ? String(client.data.nom_fr) : null;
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
