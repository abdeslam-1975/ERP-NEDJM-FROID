"use server";

import { revalidatePath } from "next/cache";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import { workspaceHasRole } from "@/lib/auth/require-roles";
import {
  banqueDeleteGranted,
  resolveBanqueLineActions,
  isBanqueActionWindowUnit,
} from "@/lib/banque/action-policy";
import {
  banqueLinePosted,
  isBanqueApprovalAdmin,
  normalizeBanqueApprovalStatus,
} from "@/lib/banque/approval";
import { banqueDocsRequirementError } from "@/lib/banque/docs-required";
import {
  BANQUE_DOCS_BUCKET,
  guessExtFromMime,
  isBanqueDocKind,
  toBanqueStorageRef,
  type BanqueDocKind,
} from "@/lib/banque/documents";
import {
  dualBankBalances,
  formatDateIso,
  sumCautionCredits,
  withRunningBalances,
} from "@/lib/banque/ledger";
import type {
  BanqueAccount,
  BanqueActionPolicy,
  BanqueActionWindowUnit,
  BanqueDashboard,
  BanqueDeletedLine,
  BanqueLine,
  BanqueLists,
} from "@/lib/banque/types";
import { readAllPages } from "@/lib/caisse/read-pages";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import {
  banqueArchiveImportSchema,
  banqueArchiveListsSchema,
  banqueImportSchema,
  banqueLineSchema,
  banqueListItemSchema,
  banqueRapprochementSchema,
  banqueVirementSchema,
} from "@/lib/validations/banque";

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
  revalidatePath("/finance/parametres");
  revalidatePath("/parametres/finance");
}

const BANQUE_POLICY_COLUMNS =
  "user_id, can_edit, can_delete, window_value, window_unit, active, create_backdate_value, create_backdate_unit, all_banks";
const BANQUE_POLICY_COLUMNS_LEGACY =
  "user_id, can_edit, can_delete, window_value, window_unit, active, create_backdate_value, create_backdate_unit";

function missingAllBanksColumn(message: string | undefined): boolean {
  return !!message && /all_banks/i.test(message);
}

function missingAllBanksArgument(message: string | undefined): boolean {
  return (
    !!message &&
    /p_all_banks/i.test(message) &&
    /schema cache|could not find|PGRST202|does not exist/i.test(message)
  );
}

type BanqueClient = Awaited<ReturnType<typeof createClient>>;

async function readOwnBanquePolicy(supabase: BanqueClient, userId: string) {
  const full = await supabase
    .from("fin_bank_action_policies")
    .select(BANQUE_POLICY_COLUMNS)
    .eq("user_id", userId)
    .eq("active", true)
    .maybeSingle();
  if (!full.error || !missingAllBanksColumn(full.error.message)) return full;
  return supabase
    .from("fin_bank_action_policies")
    .select(BANQUE_POLICY_COLUMNS_LEGACY)
    .eq("user_id", userId)
    .eq("active", true)
    .maybeSingle();
}

async function readBanquePolicies(supabase: BanqueClient) {
  const full = await supabase.from("fin_bank_action_policies").select(BANQUE_POLICY_COLUMNS);
  if (!full.error || !missingAllBanksColumn(full.error.message)) return full;
  return supabase.from("fin_bank_action_policies").select(BANQUE_POLICY_COLUMNS_LEGACY);
}

function missingApprovalColumn(message: string | undefined): boolean {
  return !!message && /approval_status/i.test(message);
}

async function readBanqueAmountPages(supabase: BanqueClient, accountIds: string[]) {
  const full = await readAllPages<{
    account_id: string;
    debit: number;
    credit: number;
    frais: number;
    reconciled: boolean;
    libelle: string;
    approval_status?: string | null;
  }>((from, to) =>
    supabase
      .from("fin_bank_lines")
      .select("account_id, debit, credit, frais, reconciled, libelle, approval_status")
      .in("account_id", accountIds)
      .is("deleted_at", null)
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (!full.error || !missingApprovalColumn(full.error.message)) return full;
  return readAllPages<{
    account_id: string;
    debit: number;
    credit: number;
    frais: number;
    reconciled: boolean;
    libelle: string;
    approval_status?: string | null;
  }>((from, to) =>
    supabase
      .from("fin_bank_lines")
      .select("account_id, debit, credit, frais, reconciled, libelle")
      .in("account_id", accountIds)
      .is("deleted_at", null)
      .order("id", { ascending: true })
      .range(from, to),
  );
}

const BANQUE_SHEET_COLUMNS =
  "id, account_id, display_no, op_date, value_date, affectation, bc_label, bc_url, mode_label, mode_url, fac_label, fac_url, libelle, debit, credit, frais, reconciled, line_kind, transfer_group_id, created_at, recorded_at, approval_status";
const BANQUE_SHEET_COLUMNS_LEGACY =
  "id, account_id, display_no, op_date, value_date, affectation, bc_label, bc_url, mode_label, mode_url, fac_label, fac_url, libelle, debit, credit, frais, reconciled, line_kind, transfer_group_id, created_at, recorded_at";

async function readBanqueSheetLines(supabase: BanqueClient, accountId: string) {
  const full = await supabase
    .from("fin_bank_lines")
    .select(BANQUE_SHEET_COLUMNS)
    .eq("account_id", accountId)
    .is("deleted_at", null)
    .order("display_no", { ascending: true })
    .order("op_date", { ascending: true })
    .order("created_at", { ascending: true });
  if (!full.error || !missingApprovalColumn(full.error.message)) return full;
  return supabase
    .from("fin_bank_lines")
    .select(BANQUE_SHEET_COLUMNS_LEGACY)
    .eq("account_id", accountId)
    .is("deleted_at", null)
    .order("display_no", { ascending: true })
    .order("op_date", { ascending: true })
    .order("created_at", { ascending: true });
}

function algiersToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Algiers",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

async function can(action: "create" | "read" | "update" | "delete"): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fin_can_access", {
    p_action: action,
    p_site_id: null,
  });
  if (error) return false;
  return !!data;
}

export async function getBanqueDashboard(accountId?: string | null): Promise<ActionResult<BanqueDashboard>> {
  const workspace = await getWorkspaceProfile();
  if (!workspace) return fail("Session requise.");
  const supabase = await createClient();

  const [accountsRes, listsRes, canCreate, canUpdate, canDelete, isActionAdminRes, myPolicyRes] =
    await Promise.all([
      supabase
        .from("fin_accounts")
        .select("id, code, name, active, opening_balance, opening_date, bank_name, account_number, rib")
        .eq("account_type", "BANK")
        .order("code"),
      supabase
        .from("fin_bank_lists")
        .select("list_key, label, sort_order")
        .eq("active", true)
        .order("sort_order")
        .order("label"),
      can("create"),
      can("update"),
      can("delete"),
      supabase.rpc("fin_bank_is_action_admin"),
      readOwnBanquePolicy(supabase, workspace.id),
    ]);

  if (accountsRes.error) return fail(accountsRes.error);
  if (listsRes.error) return fail(listsRes.error);

  const rawAccounts = accountsRes.data ?? [];
  const accountIds = rawAccounts.map((a) => a.id as string);
  const amountsRes =
    accountIds.length === 0
      ? {
          data: [] as {
            account_id: string;
            debit: number;
            credit: number;
            frais: number;
            reconciled: boolean;
            libelle: string;
            approval_status?: string | null;
          }[],
          error: null,
        }
      : await readBanqueAmountPages(supabase, accountIds);
  if (amountsRes.error) return fail(amountsRes.error);

  const linesByAccount = new Map<
    string,
    { debit: number; credit: number; frais: number; reconciled: boolean; libelle: string }[]
  >();
  for (const row of amountsRes.data ?? []) {
    if (!banqueLinePosted(row.approval_status)) continue;
    const id = String(row.account_id);
    const list = linesByAccount.get(id) ?? [];
    list.push({
      debit: Number(row.debit),
      credit: Number(row.credit),
      frais: Number(row.frais),
      reconciled: !!row.reconciled,
      libelle: String(row.libelle ?? ""),
    });
    linesByAccount.set(id, list);
  }

  const accounts: BanqueAccount[] = [];
  for (const a of rawAccounts) {
    const opening = Number(a.opening_balance);
    const dual = dualBankBalances(opening, linesByAccount.get(a.id) ?? []);
    accounts.push({
      id: a.id,
      code: a.code,
      name: a.name,
      active: a.active,
      opening_balance: opening,
      opening_date: a.opening_date,
      bank_name: a.bank_name,
      account_number: a.account_number,
      rib: a.rib,
      balance: dual.balanceLivre,
      balance_banque: dual.balanceBanque,
      ecart: dual.ecart,
      total_frais: dual.totalFrais,
    });
  }

  const activeBanks = accounts.filter((a) => a.active);
  const selected =
    (accountId && activeBanks.find((a) => a.id === accountId)) ||
    activeBanks[0] ||
    null;

  let lines: BanqueLine[] = [];
  let totalSoum = 0;
  let totalFin = 0;

  if (selected) {
    const linesRes = await readBanqueSheetLines(supabase, selected.id);
    if (linesRes.error) return fail(linesRes.error);

    const isActionAdmin = !!isActionAdminRes.data && !isActionAdminRes.error;
    const myActionPolicy = myPolicyRes.error ? null : mapActionPolicy(myPolicyRes.data);

    const asc = (linesRes.data ?? []).map((row) => {
      const created_at = row.created_at ? String(row.created_at) : null;
      const recorded_at = row.recorded_at ? String(row.recorded_at) : created_at;
      const approval_status = normalizeBanqueApprovalStatus(
        "approval_status" in row ? row.approval_status : "approved",
      );
      const actions = resolveBanqueLineActions({
        isActionAdmin,
        canUpdate,
        canDelete: banqueDeleteGranted(canDelete, myActionPolicy),
        policy: myActionPolicy,
        createdAt: recorded_at,
        reconciled: !!row.reconciled || approval_status === "rejected",
      });
      return {
        id: row.id as string,
        account_id: row.account_id as string,
        display_no: Number(row.display_no) || 0,
        op_date: String(row.op_date),
        value_date: String(row.value_date),
        affectation: String(row.affectation ?? ""),
        bc_label: String(row.bc_label ?? ""),
        bc_url: (row.bc_url as string | null) ?? null,
        mode_label: String(row.mode_label ?? ""),
        mode_url: (row.mode_url as string | null) ?? null,
        fac_label: String(row.fac_label ?? ""),
        fac_url: (row.fac_url as string | null) ?? null,
        libelle: String(row.libelle),
        debit: Number(row.debit),
        credit: Number(row.credit),
        frais: Number(row.frais),
        reconciled: !!row.reconciled,
        line_kind: row.line_kind as BanqueLine["line_kind"],
        transfer_group_id: (row.transfer_group_id as string | null) ?? null,
        created_at,
        approval_status,
        posted: banqueLinePosted(approval_status),
        can_edit_action: actions.can_edit_action,
        can_delete_action: actions.can_delete_action,
      };
    });

    // Archive N° is authoritative for running balance (same-day order).
    const withSolde = withRunningBalances(selected.opening_balance, asc);
    lines = [...withSolde].reverse();
  }

  const isActionAdmin = !!isActionAdminRes.data && !isActionAdminRes.error;
  const myActionPolicy = myPolicyRes.error ? null : mapActionPolicy(myPolicyRes.data);

  for (const account of activeBanks) {
    const rows = (linesByAccount.get(account.id) ?? []).map((row) => ({
      libelle: row.libelle,
      credit: row.credit,
    }));
    totalSoum += sumCautionCredits(rows, "S-CAUTION");
    totalFin += sumCautionCredits(rows, "B-CAUTION");
  }

  const lists: BanqueLists = {
    affectations: [],
    fournisseurs: [],
    modes: [],
  };
  for (const row of listsRes.data ?? []) {
    if (row.list_key === "AFFECTATION") lists.affectations.push(row.label);
    if (row.list_key === "FOURNISSEUR") lists.fournisseurs.push(row.label);
    if (row.list_key === "MODE") lists.modes.push(row.label);
  }

  return {
    ok: true,
    data: {
      accounts,
      lines,
      lists,
      totalSolde: activeBanks.reduce((s, a) => s + a.balance, 0),
      totalSoldeBanque: activeBanks.reduce((s, a) => s + a.balance_banque, 0),
      totalEcart: activeBanks.reduce((s, a) => s + a.ecart, 0),
      totalFrais: activeBanks.reduce((s, a) => s + a.total_frais, 0),
      totalSoum,
      totalFin,
      canCreate,
      canUpdate,
      canDelete,
      canRestore: banqueDeleteGranted(canDelete, myActionPolicy),
      isActionAdmin,
      canApproveBanque: isBanqueApprovalAdmin(workspace.email),
      canWorkAllBanks: isActionAdmin || !!(myActionPolicy?.all_banks && myActionPolicy.active),
      myActionPolicy,
      today: algiersToday(),
      selectedAccountId: selected?.id ?? null,
    },
  };
}

function mapActionPolicy(row: unknown): BanqueActionPolicy | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const unit = String(r.window_unit ?? "");
  if (!isBanqueActionWindowUnit(unit)) return null;
  const createUnitRaw = r.create_backdate_unit == null ? null : String(r.create_backdate_unit);
  const createUnit =
    createUnitRaw && isBanqueActionWindowUnit(createUnitRaw) ? createUnitRaw : null;
  const createValueRaw =
    r.create_backdate_value == null || r.create_backdate_value === ""
      ? null
      : Number(r.create_backdate_value);
  const createValue =
    createValueRaw != null && Number.isFinite(createValueRaw) && createValueRaw > 0
      ? createValueRaw
      : null;
  return {
    user_id: String(r.user_id),
    can_edit: !!r.can_edit,
    can_delete: !!r.can_delete,
    window_value: Number(r.window_value) || 0,
    window_unit: unit,
    active: r.active !== false,
    create_backdate_value: createUnit ? createValue : null,
    create_backdate_unit: createValue ? createUnit : null,
    all_banks: !!r.all_banks,
  };
}

async function banqueDeleteAllowed(): Promise<boolean> {
  if (await can("delete")) return true;
  const workspace = await getWorkspaceProfile();
  if (!workspace) return false;
  const supabase = await createClient();
  const { data } = await supabase
    .from("fin_bank_action_policies")
    .select("can_delete, active")
    .eq("user_id", workspace.id)
    .eq("active", true)
    .maybeSingle();
  return !!data?.can_delete;
}

export async function listDeletedBanqueLines(
  accountId?: string | null,
): Promise<ActionResult<{ rows: BanqueDeletedLine[] }>> {
  if (!(await banqueDeleteAllowed())) {
    return fail("Accès réservé : restauration (droit supprimer Banque).");
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fin_bank_list_deleted_lines", {
    p_account_id: accountId && /^[0-9a-f-]{36}$/i.test(accountId) ? accountId : null,
    p_limit: 150,
  });
  if (error) {
    const msg = error.message || "";
    if (/schema cache|could not find the function|PGRST202/i.test(msg)) {
      return fail(
        "Fonctions corbeille Banque invisibles pour l'API. Appliquez la migration banque_restore_deleted (ou NOTIFY pgrst, 'reload schema').",
      );
    }
    return fail(error);
  }

  const rows: BanqueDeletedLine[] = (data ?? []).map((row: Record<string, unknown>) => ({
    id: String(row.id),
    account_id: String(row.account_id),
    account_name: String(row.account_name ?? ""),
    display_no: Number(row.display_no) || 0,
    op_date: String(row.op_date ?? ""),
    value_date: String(row.value_date ?? ""),
    affectation: String(row.affectation ?? ""),
    libelle: String(row.libelle ?? ""),
    debit: Number(row.debit) || 0,
    credit: Number(row.credit) || 0,
    frais: Number(row.frais) || 0,
    line_kind: (String(row.line_kind || "MANUAL") as BanqueDeletedLine["line_kind"]),
    transfer_group_id: (row.transfer_group_id as string | null) ?? null,
    deleted_at: String(row.deleted_at ?? ""),
  }));

  return { ok: true, data: { rows } };
}

export async function restoreBanqueLine(
  lineId: string,
): Promise<ActionResult<{ message: string }>> {
  if (!/^[0-9a-f-]{36}$/i.test(lineId)) return fail("Opération invalide.");
  if (!(await banqueDeleteAllowed())) {
    return fail("Accès réservé : restauration (droit supprimer Banque).");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_bank_restore_line", { p_line_id: lineId });
  if (error) {
    const msg = error.message || "";
    if (/schema cache|could not find the function|PGRST202/i.test(msg)) {
      return fail(
        "Fonction restauration Banque invisible. Appliquez la migration banque_restore_deleted.",
      );
    }
    return fail(error);
  }

  const check = await supabase
    .from("fin_bank_lines")
    .select("id, display_no, deleted_at")
    .eq("id", lineId)
    .maybeSingle();
  if (check.error) return fail(check.error);
  if (!check.data || check.data.deleted_at) {
    return fail("Restauration non confirmée en base.");
  }

  refresh();
  const no = Number(check.data.display_no) || 0;
  return {
    ok: true,
    data: {
      message: no
        ? `Opération restaurée (N° ${no}). Les numéros ont été réordonnés.`
        : "Opération restaurée.",
    },
  };
}

const BANQUE_UPLOAD_MAX_BYTES = 8 * 1024 * 1024;

/** Signed upload so Mode/BC/FAC files never travel as base64 in the save action body. */
export async function prepareBanqueDocUpload(input: {
  account_id: string;
  kind: string;
  file_name: string;
  mime: string;
  size: number;
}): Promise<ActionResult<{ path: string; token: string; ref: string }>> {
  if (!(await can("create")) && !(await can("update"))) {
    return fail("Permission refusée pour joindre un document.");
  }
  if (!/^[0-9a-f-]{36}$/i.test(input.account_id)) return fail("Banque invalide.");
  if (!isBanqueDocKind(input.kind)) return fail("Type de document invalide.");
  const kind = input.kind as BanqueDocKind;
  if (!Number.isFinite(input.size) || input.size < 1) return fail("Fichier vide.");
  if (input.size > BANQUE_UPLOAD_MAX_BYTES) {
    return fail("Fichier trop volumineux (max 8 Mo).");
  }

  const supabase = await createClient();
  const { data: account, error: accErr } = await supabase
    .from("fin_accounts")
    .select("id")
    .eq("id", input.account_id)
    .eq("account_type", "BANK")
    .maybeSingle();
  if (accErr) return fail(accErr);
  if (!account) return fail("Banque introuvable.");

  const ext = guessExtFromMime(input.mime, input.file_name);
  const path = `${input.account_id}/uploads/${crypto.randomUUID()}/${kind}.${ext}`;
  const { data, error } = await supabase.storage
    .from(BANQUE_DOCS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data?.token) {
    return fail(error?.message ?? "Envoi de fichier refusé.");
  }
  return {
    ok: true,
    data: { path, token: data.token, ref: toBanqueStorageRef(path) },
  };
}

export async function saveBanqueLine(
  input: unknown,
): Promise<ActionResult<{ id: string; approval_status: "pending" | "approved" | "rejected" }>> {
  const parsed = banqueLineSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path?.length ? `${issue.path.join(".")}: ` : "";
    return fail(`${path}${issue?.message ?? "Opération invalide."}`);
  }
  const p = parsed.data;
  const supabase = await createClient();
  const { data: isAdminRaw, error: adminErr } = await supabase.rpc("fin_bank_is_action_admin");
  if (adminErr) return fail(adminErr);
  const docsErr = banqueDocsRequirementError(
    {
      mode_label: p.mode_label,
      mode_url: p.mode_url,
      bc_label: p.bc_label,
      bc_url: p.bc_url,
      fac_label: p.fac_label,
      fac_url: p.fac_url,
      line_kind: p.line_kind,
      affectation: p.affectation,
      libelle: p.libelle,
      debit: p.debit,
      credit: p.credit,
      frais: p.frais,
    },
    !!isAdminRaw,
  );
  if (docsErr) return fail(docsErr);
  const { data, error } = await supabase.rpc("fin_bank_save_line", {
    p_account_id: p.account_id,
    p_line_id: p.id ?? null,
    p_op_date: p.op_date,
    p_affectation: p.affectation,
    p_libelle: p.libelle,
    p_debit: p.debit,
    p_credit: p.credit,
    p_frais: p.frais,
    p_bc_label: p.bc_label,
    p_bc_url: p.bc_url,
    p_mode_label: p.mode_label,
    p_mode_url: p.mode_url,
    p_fac_label: p.fac_label,
    p_fac_url: p.fac_url,
    p_line_kind: p.line_kind,
    p_value_date: p.value_date ?? p.op_date,
  });
  if (error) return fail(error);
  refresh();
  const payload = (data ?? {}) as { id?: string; approval_status?: string };
  return {
    ok: true,
    data: {
      id: String(payload.id ?? ""),
      approval_status: normalizeBanqueApprovalStatus(payload.approval_status),
    },
  };
}

export async function approveBanqueLine(lineId: string): Promise<ActionResult> {
  if (!/^[0-9a-f-]{36}$/i.test(lineId)) return fail("Opération invalide.");
  const workspace = await getWorkspaceProfile();
  if (!isBanqueApprovalAdmin(workspace?.email)) {
    return fail("Approbation réservée à l'administrateur.");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_bank_approve_line", { p_line_id: lineId });
  if (error) return fail(error);
  refresh();
  return { ok: true, data: undefined };
}

export async function rejectBanqueLine(lineId: string): Promise<ActionResult> {
  if (!/^[0-9a-f-]{36}$/i.test(lineId)) return fail("Opération invalide.");
  const workspace = await getWorkspaceProfile();
  if (!isBanqueApprovalAdmin(workspace?.email)) {
    return fail("Refus réservé à l'administrateur.");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_bank_reject_line", { p_line_id: lineId });
  if (error) return fail(error);
  refresh();
  return { ok: true, data: undefined };
}

export async function deleteBanqueLine(lineId: string): Promise<ActionResult> {
  if (!/^[0-9a-f-]{36}$/i.test(lineId)) return fail("Opération invalide.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_bank_delete_line", { p_line_id: lineId });
  if (error) return fail(error);
  refresh();
  return { ok: true, data: undefined };
}

export async function executeBanqueVirement(input: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = banqueVirementSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Virement invalide.");
  const p = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fin_bank_execute_virement", {
    p_from_account_id: p.from_account_id,
    p_to_account_id: p.to_account_id,
    p_amount: p.amount,
    p_op_date: p.op_date,
  });
  if (error) return fail(error);
  refresh();
  return {
    ok: true,
    data: { id: String((data as { transfer_group_id?: string })?.transfer_group_id ?? "") },
  };
}

export async function setBanqueRapprochement(input: unknown): Promise<ActionResult> {
  const parsed = banqueRapprochementSchema.safeParse(input);
  if (!parsed.success) return fail("Rapprochement invalide.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_bank_set_rapprochement", {
    p_line_id: parsed.data.line_id,
    p_reconciled: parsed.data.reconciled,
    p_value_date: parsed.data.value_date ?? null,
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, data: undefined };
}

export async function importBanqueReleve(input: unknown): Promise<ActionResult<{ matched: number; added: number }>> {
  const parsed = banqueImportSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Relevé invalide.");
  const rows = parsed.data.rows.map((r) => ({
    dateOp: r.dateOp,
    dateVal: r.dateVal ?? r.dateOp,
    libelle: r.libelle,
    debit: r.debit,
    credit: r.credit,
  }));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fin_bank_import_releve", {
    p_account_id: parsed.data.account_id,
    p_rows: rows,
  });
  if (error) return fail(error);
  refresh();
  const payload = (data ?? {}) as { matched?: number; added?: number };
  return {
    ok: true,
    data: { matched: Number(payload.matched ?? 0), added: Number(payload.added ?? 0) },
  };
}

export async function addBanqueListItem(input: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = banqueListItemSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Paramètre invalide.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fin_bank_add_list_item", {
    p_list_key: parsed.data.list_key,
    p_label: parsed.data.label,
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, data: { id: String((data as { id?: string })?.id ?? "") } };
}

export async function toggleBanqueAccountActive(
  accountId: string,
  active: boolean,
): Promise<ActionResult> {
  if (!/^[0-9a-f-]{36}$/i.test(accountId)) return fail("Compte invalide.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("fin_accounts")
    .update({ active })
    .eq("id", accountId)
    .eq("account_type", "BANK");
  if (error) return fail(error);
  refresh();
  return { ok: true, data: undefined };
}

/** Create a bank account by display name (Apps Script addNewBank). */
export async function createBanqueAccount(nameInput: string): Promise<ActionResult<{ id: string }>> {
  const name = nameInput.trim();
  if (!name || name.length > 160) return fail("Nom de banque invalide.");
  if (!(await can("update"))) return fail("Accès refusé par les droits financiers (RBAC).");

  const supabase = await createClient();
  const existing = await supabase
    .from("fin_accounts")
    .select("id")
    .eq("account_type", "BANK")
    .eq("name", name)
    .maybeSingle();
  if (existing.data) return fail("Cette banque existe déjà !");

  const baseCode = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28);
  const code = `B-${baseCode || "BANQUE"}`.slice(0, 40);

  const { data, error } = await supabase
    .from("fin_accounts")
    .insert({
      code,
      name,
      account_type: "BANK",
      currency_code: "DZD",
      bank_name: name,
      opening_balance: 0,
      opening_date: "2025-12-31",
      allow_negative: false,
      active: true,
      notes: "Créée depuis ADMIN · GESTION BANQUES",
    })
    .select("id")
    .maybeSingle();
  if (error) {
    if (error.code === "23505") {
      const retryCode = `${code}-${Date.now().toString(36).slice(-4)}`.slice(0, 40);
      const second = await supabase
        .from("fin_accounts")
        .insert({
          code: retryCode,
          name,
          account_type: "BANK",
          currency_code: "DZD",
          bank_name: name,
          opening_balance: 0,
          opening_date: "2025-12-31",
          allow_negative: false,
          active: true,
          notes: "Créée depuis ADMIN · GESTION BANQUES",
        })
        .select("id")
        .maybeSingle();
      if (second.error) return fail(second.error);
      if (!second.data) return fail("Création refusée.");
      refresh();
      return { ok: true, data: { id: second.data.id } };
    }
    return fail(error);
  }
  if (!data) return fail("Création refusée.");
  refresh();
  return { ok: true, data: { id: data.id } };
}

export type BanqueAdminUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  actionPolicy: BanqueActionPolicy | null;
};

/** Users with finance rights — visual equivalent of Apps Script Users sheet. */
export async function listBanqueAdminUsers(): Promise<ActionResult<BanqueAdminUser[]>> {
  if (!(await can("update"))) return fail("Accès refusé par les droits financiers (RBAC).");
  const supabase = await createClient();
  const [usersRes, linksRes, policiesRes] = await Promise.all([
    supabase.from("sys_users").select("id, email, full_name, status").eq("status", "ACTIVE").order("full_name"),
    supabase.from("sys_user_site_roles").select("user_id, role:sys_roles ( code )"),
    readBanquePolicies(supabase),
  ]);
  if (usersRes.error) return fail(usersRes.error);
  if (linksRes.error) return fail(linksRes.error);
  // Table may be absent before migration — treat as empty.
  const policiesByUser = new Map<string, BanqueActionPolicy>();
  if (!policiesRes.error) {
    for (const row of policiesRes.data ?? []) {
      const mapped = mapActionPolicy(row);
      if (mapped) policiesByUser.set(mapped.user_id, mapped);
    }
  }

  const one = <T,>(v: T | T[] | null | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
  const rolesByUser = new Map<string, Set<string>>();
  for (const link of linksRes.data ?? []) {
    const code = one(link.role as { code: string } | { code: string }[] | null)?.code;
    if (!code) continue;
    const set = rolesByUser.get(link.user_id) ?? new Set<string>();
    set.add(code);
    rolesByUser.set(link.user_id, set);
  }

  // Roles that can work on Banque / finance screens (not only GERANT).
  const BANQUE_VISIBLE_ROLES = new Set([
    "SUPER_ADMIN",
    "ADMIN_FINANCE",
    "GERANT",
    "COMPTABLE",
  ]);

  const rows: BanqueAdminUser[] = [];
  for (const u of usersRes.data ?? []) {
    const codes = rolesByUser.get(u.id) ?? new Set();
    const finance = [...codes].filter((c) => BANQUE_VISIBLE_ROLES.has(c));
    if (finance.length === 0) continue;
    const primary =
      finance.find((c) => c === "SUPER_ADMIN") ||
      finance.find((c) => c === "ADMIN_FINANCE") ||
      finance.find((c) => c === "GERANT") ||
      finance.find((c) => c === "COMPTABLE") ||
      finance[0]!;
    rows.push({
      id: u.id,
      email: String(u.email ?? ""),
      name: String(u.full_name ?? ""),
      role:
        primary === "SUPER_ADMIN" || primary === "ADMIN_FINANCE"
          ? "admin"
          : primary === "COMPTABLE"
            ? "comptable"
            : "user",
      status: String(u.status ?? "ACTIVE"),
      actionPolicy: policiesByUser.get(u.id) ?? null,
    });
  }
  return { ok: true, data: rows };
}

export async function upsertBanqueActionPolicy(input: {
  user_id: string;
  can_edit: boolean;
  can_delete: boolean;
  window_value: number;
  window_unit: BanqueActionWindowUnit;
  active?: boolean;
  create_backdate_value?: number | null;
  create_backdate_unit?: BanqueActionWindowUnit | null;
  all_banks?: boolean;
}): Promise<ActionResult<BanqueActionPolicy>> {
  const gate = await requireBanqueUserAdmin();
  if (!gate.ok) return gate;
  if (!/^[0-9a-f-]{36}$/i.test(input.user_id)) return fail("Utilisateur invalide.");
  if (!Number.isFinite(input.window_value) || input.window_value < 1) {
    return fail("Durée ACTION invalide.");
  }
  if (!isBanqueActionWindowUnit(input.window_unit)) return fail("Unité ACTION invalide.");

  const createValue =
    input.create_backdate_value == null || input.create_backdate_value === undefined
      ? null
      : Math.floor(Number(input.create_backdate_value));
  const createUnit = input.create_backdate_unit ?? null;
  if ((createValue == null) !== (createUnit == null)) {
    return fail("Fenêtre date de saisie incomplete (valeur + unité).");
  }
  if (createValue != null && createValue < 1) return fail("Durée date de saisie invalide.");
  if (createUnit != null && !isBanqueActionWindowUnit(createUnit)) {
    return fail("Unité date de saisie invalide.");
  }

  const supabase = await createClient();
  const policyArgs = {
    p_user_id: input.user_id,
    p_can_edit: input.can_edit,
    p_can_delete: input.can_delete,
    p_window_value: Math.floor(input.window_value),
    p_window_unit: input.window_unit,
    p_active: input.active !== false,
    p_create_backdate_value: createValue,
    p_create_backdate_unit: createUnit,
  };
  let { data, error } = await supabase.rpc("fin_bank_upsert_action_policy", {
    ...policyArgs,
    p_all_banks: input.all_banks === true,
  });
  if (error && missingAllBanksArgument(error.message)) {
    ({ data, error } = await supabase.rpc("fin_bank_upsert_action_policy", policyArgs));
  }
  if (error) return fail(error);
  const mapped = mapActionPolicy(data);
  if (!mapped) return fail("Politique invalide.");
  refresh();
  return { ok: true, data: mapped };
}

export async function clearBanqueActionPolicy(userId: string): Promise<ActionResult> {
  const gate = await requireBanqueUserAdmin();
  if (!gate.ok) return gate;
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return fail("Utilisateur invalide.");
  const supabase = await createClient();
  const { error } = await supabase.from("fin_bank_action_policies").delete().eq("user_id", userId);
  if (error) return fail(error);
  refresh();
  return { ok: true, data: undefined };
}

async function requireBanqueUserAdmin(): Promise<
  ActionResult<{ workspace: NonNullable<Awaited<ReturnType<typeof getWorkspaceProfile>>> }>
> {
  const workspace = await getWorkspaceProfile();
  if (!workspace) return fail("Session requise.");
  if (!(await can("update"))) return fail("Accès refusé par les droits financiers (RBAC).");
  if (
    !workspace.isSuperAdmin &&
    !workspaceHasRole(workspace, ["ADMIN_FINANCE", "GERANT"])
  ) {
    return fail("Réservé à l'administrateur Banque (admin).");
  }
  return { ok: true, data: { workspace } };
}

/**
 * Apps Script addNewUser — crée un compte ERP + rôle finance.
 * role "admin" → ADMIN_FINANCE ; "user" → GERANT.
 */
export async function createBanqueAdminUser(input: {
  email: string;
  password: string;
  name: string;
  role: "admin" | "user";
}): Promise<ActionResult<{ id: string }>> {
  const gate = await requireBanqueUserAdmin();
  if (!gate.ok) return gate;
  const { workspace } = gate.data;

  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  const password = input.password;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Email invalide.");
  if (!name || name.length < 2) return fail("Nom complet requis.");
  if (!password || password.length < 8) return fail("Mot de passe: 8 caractères minimum.");
  if (input.role !== "admin" && input.role !== "user") return fail("Rôle invalide.");

  const roleCode = input.role === "admin" ? "ADMIN_FINANCE" : "GERANT";
  if (roleCode === "ADMIN_FINANCE" && !workspace.isSuperAdmin) {
    return fail("Seul un SUPER_ADMIN peut créer un Administrateur finance.");
  }

  const supabase = await createClient();
  const { data: role, error: roleErr } = await supabase
    .from("sys_roles")
    .select("id, code, hierarchy_level, site_scoped_allowed, sites_only, is_active")
    .eq("code", roleCode)
    .eq("is_active", true)
    .maybeSingle();
  if (roleErr || !role) return fail(`Rôle ${roleCode} introuvable.`);

  let siteId: string | null = null;
  if (role.sites_only) {
    siteId =
      workspace.activeSite?.id ??
      workspace.roles.find((r) => r.siteId)?.siteId ??
      workspace.accessibleSites[0]?.id ??
      null;
    if (!siteId) return fail("Aucun chantier actif pour rattacher l'utilisateur.");
  } else if (!role.site_scoped_allowed) {
    siteId = null;
  }

  let service;
  try {
    service = createServiceClient();
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Service role indisponible.");
  }

  const { data: created, error: createErr } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (createErr || !created.user) {
    return fail(createErr?.message ?? "Échec création du compte.");
  }
  const userId = created.user.id;

  const { error: profileErr } = await service.from("sys_users").upsert(
    {
      id: userId,
      email,
      full_name: name,
      status: "ACTIVE",
      locale: "fr",
      must_reset_password: true,
    },
    { onConflict: "id" },
  );
  if (profileErr) {
    await service.auth.admin.deleteUser(userId);
    return fail(profileErr.message);
  }

  const { error: assignErr } = await supabase.from("sys_user_site_roles").insert({
    user_id: userId,
    role_id: role.id,
    site_id: siteId,
    created_by: workspace.id,
  });
  if (assignErr) {
    await service.from("sys_users").delete().eq("id", userId);
    await service.auth.admin.deleteUser(userId);
    return fail(assignErr.message);
  }

  refresh();
  revalidatePath("/parametres/utilisateurs");
  return { ok: true, data: { id: userId } };
}

/** Apps Script deleteUser — suppression ERP (auth + profil). */
export async function deleteBanqueAdminUser(userId: string): Promise<ActionResult<{ id: string }>> {
  const gate = await requireBanqueUserAdmin();
  if (!gate.ok) return gate;
  const { workspace } = gate.data;
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return fail("Utilisateur invalide.");
  if (userId === workspace.id) return fail("Vous ne pouvez pas supprimer votre propre compte.");

  let service;
  try {
    service = createServiceClient();
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Service role indisponible.");
  }

  const { data: links } = await service
    .from("sys_user_site_roles")
    .select("role:sys_roles ( code, hierarchy_level )")
    .eq("user_id", userId);
  const one = <T,>(v: T | T[] | null | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
  for (const link of links ?? []) {
    const role = one(
      link.role as { code: string; hierarchy_level: number } | { code: string; hierarchy_level: number }[] | null,
    );
    if (role?.code === "SUPER_ADMIN" || (role?.hierarchy_level ?? 0) >= 90) {
      return fail("Impossible de supprimer un SUPER_ADMIN depuis Banque.");
    }
    if ((role?.hierarchy_level ?? 0) >= 80 && !workspace.isSuperAdmin) {
      return fail("Seul un SUPER_ADMIN peut supprimer ce compte.");
    }
  }

  const { data: target, error: loadErr } = await service
    .from("sys_users")
    .select("id, email, full_name")
    .eq("id", userId)
    .maybeSingle();
  if (loadErr) return fail(loadErr);
  if (!target) return fail("Utilisateur introuvable.");

  const { error } = await service.rpc("erp_delete_user", { p_user_id: userId });
  if (error) return fail(error.message);

  refresh();
  revalidatePath("/parametres/utilisateurs");
  return { ok: true, data: { id: userId } };
}

/** Helper for UI edit forms: normalize FR date cells to ISO. */
export async function normalizeBanqueDate(value: string): Promise<string> {
  return formatDateIso(value);
}

export type BanqueArchiveImportResult = {
  added: number;
  deleted: number;
  opening_balance: number;
  final_balance: number;
  mode: string;
};

/** Import one bank sheet from the GESTION DES BANQUES archive (after client-side parse). */
export async function importBanqueArchive(
  input: unknown,
): Promise<ActionResult<BanqueArchiveImportResult>> {
  const parsed = banqueArchiveImportSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Archive invalide.");
  if (!(await can("update"))) return fail("Accès refusé par les droits financiers (RBAC).");

  const p = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fin_bank_import_archive", {
    p_account_id: p.account_id,
    p_opening_balance: p.opening_balance,
    p_opening_date: p.opening_date,
    p_rows: p.rows,
    p_mode: p.mode,
    p_expected_final: p.expected_final,
    p_allow_negative: p.allow_negative ?? p.expected_final < 0,
  });
  if (error) return fail(error);
  refresh();
  const payload = (data ?? {}) as {
    added?: number;
    deleted?: number;
    opening_balance?: number;
    final_balance?: number;
    mode?: string;
  };
  return {
    ok: true,
    data: {
      added: Number(payload.added ?? 0),
      deleted: Number(payload.deleted ?? 0),
      opening_balance: Number(payload.opening_balance ?? p.opening_balance),
      final_balance: Number(payload.final_balance ?? p.expected_final),
      mode: String(payload.mode ?? p.mode),
    },
  };
}

/** Sync ADMIN list values from the archive Settings sheet (no Users / passwords). */
export async function syncBanqueArchiveLists(input: unknown): Promise<ActionResult<{ added: number }>> {
  const parsed = banqueArchiveListsSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Listes invalides.");
  if (!(await can("update"))) return fail("Accès refusé par les droits financiers (RBAC).");

  const supabase = await createClient();
  let added = 0;
  const batches: { key: "AFFECTATION" | "FOURNISSEUR" | "MODE"; labels: string[] }[] = [
    { key: "AFFECTATION", labels: parsed.data.affectations },
    { key: "FOURNISSEUR", labels: parsed.data.fournisseurs },
    { key: "MODE", labels: parsed.data.modes },
  ];
  for (const batch of batches) {
    for (const label of batch.labels) {
      const { error } = await supabase.rpc("fin_bank_add_list_item", {
        p_list_key: batch.key,
        p_label: label,
      });
      if (error) return fail(error);
      added += 1;
    }
  }
  refresh();
  return { ok: true, data: { added } };
}
