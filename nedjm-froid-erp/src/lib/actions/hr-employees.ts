"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import {
  hrEmployeeIdSchema,
  hrEmployeeUpsertSchema,
} from "@/lib/validations/hr-employee";
import {
  hrEmployeeFullSchema as hrFull,
  hrEmployeeFieldSchema,
  hrEmployeeFieldMetaSchema,
} from "@/lib/validations/hr";
import { maritalAllowsChildren, missingRequiredFields } from "@/lib/hr/employee-field-utils";
import { sortEmployees } from "@/lib/hr/employee-order";
import {
  digitsOnly,
  isLatinUppercaseField,
  normalizeFicheValues,
  validateFicheConstraints,
} from "@/lib/hr/employee-fiche-constraints";
import { matriculeKey } from "@/lib/hr/contract-import";
import { nextMatriculeForHire } from "@/lib/hr/employee-matricule";
import {
  collapseRegisterPeriods,
  ficheChoiceLabel,
  ficheDirectoryKeywords,
  resolveFicheCreationSearch,
  registerFicheValues,
  type RegisterPeriod,
} from "@/lib/hr/employee-fiche-search";
import { assessFicheCompletion, compareCompletedFiches, type FicheCompletion } from "@/lib/hr/fiche-completion";
import type { CardPeriod } from "@/lib/hr/filter-sentence";
import { missingRequiredDocuments } from "@/lib/hr/required-documents";
import { listCatalogItems } from "@/lib/actions/hr-catalogs";
import { listHrFilesForEmployee } from "@/lib/actions/hr-documents";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type HrEmployeeRow = {
  id: string;
  matricule: string;
  last_name: string;
  first_name: string;
  last_name_ar: string | null;
  first_name_ar: string | null;
  nss: string | null;
  nin: string | null;
  birth_date: string | null;
  hired_at: string | null;
  photo_url: string | null;
  irg_category: "STANDARD" | "DISABLED_OR_RETIREE";
  status: string;
  created_at: string;
  updated_at: string;
  import_seq?: number | null;
  id_number?: string | null;
  id_issued_on?: string | null;
  id_issued_by?: string | null;
  fiche_affectation?: string | null;
  fiche_poste?: string | null;
  id_type_code?: string | null;
  /** Null = pas de carte réalisée. */
  fiche_done_at?: string | null;
  /** Current fiche reference (YYYY/NNN). The matricule does not change on rehire. */
  fiche_reference?: string | null;
  /** Employee id when this row is a kept previous card. */
  card_employee_id?: string;
  /** True when the row is a previous card kept after a new entry. */
  previous_card?: boolean;
  previous_file_url?: string | null;
  previous_file_name?: string | null;
  issue_id?: string;
  /** Months when a signed-in save stored an Arabic name on this card. */
  card_periods?: CardPeriod[];
  /** Documents and fields filled on the card. */
  card_completion?: FicheCompletion;
};

export type HrEmployeeFiche = HrEmployeeRow & {
  attrs: Record<string, unknown>;
  sex_code: string | null;
  marital_code: string | null;
  children_count: number | null;
  blood_code: string | null;
  birth_place_ar: string | null;
  birth_place_fr: string | null;
  birth_act_no: string | null;
  father_name: string | null;
  mother_name: string | null;
  nationality: string | null;
  commune_birth: string | null;
  wilaya_birth: string | null;
  address_ar: string | null;
  address_fr: string | null;
  wilaya_code: string | null;
  commune: string | null;
  postal_code: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  payment_mode_code: string | null;
  account_no: string | null;
  account_key: string | null;
  declaration_date: string | null;
  social_profile_code: string | null;
  level_code: string | null;
  diploma_ar: string | null;
  diploma_fr: string | null;
  experience_years: number | null;
  languages: string | null;
  /** Null = carte non réalisée (seed / fiche jamais enregistrée). */
  fiche_done_at: string | null;
  uploaded_doc_codes: string[];
};

export type HrEmployeeField = {
  id: string;
  code: string;
  label_ar: string;
  label_fr: string;
  value_type: "text" | "date" | "number" | "catalog";
  catalog_kind: string | null;
  storage_group: string;
  section_ar: string | null;
  section_fr: string | null;
  sort_order: number;
  is_system: boolean;
  is_active: boolean;
  is_required: boolean;
};

function revalidateHr() {
  revalidatePath("/rh");
  revalidatePath("/rh/employes");
  revalidatePath("/rh/contrats");
  revalidatePath("/rh/documents", "layout");
  revalidatePath("/referentiels/contrats");
  revalidatePath("/parametres/rh/fiche");
}

function asAttrs(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function mergeFiche(
  emp: HrEmployeeRow & { attrs?: unknown; fiche_done_at?: string | null },
  c: Record<string, unknown> | null,
  k: Record<string, unknown> | null,
  b: Record<string, unknown> | null,
  s: Record<string, unknown> | null,
  q: Record<string, unknown> | null,
  uploadedDocCodes: string[] = [],
): HrEmployeeFiche {
  return {
    id: emp.id,
    matricule: emp.matricule,
    fiche_reference: emp.fiche_reference ?? null,
    last_name: emp.last_name,
    first_name: emp.first_name,
    last_name_ar: emp.last_name_ar,
    first_name_ar: emp.first_name_ar,
    nss: emp.nss,
    nin: emp.nin,
    birth_date: emp.birth_date,
    hired_at: emp.hired_at,
    photo_url: emp.photo_url,
    irg_category: emp.irg_category,
    status: emp.status,
    created_at: emp.created_at,
    updated_at: emp.updated_at,
    attrs: asAttrs(emp.attrs),
    sex_code: (c?.sex_code as string | null) ?? null,
    marital_code: (c?.marital_code as string | null) ?? null,
    children_count:
      c?.children_count == null || c.children_count === ""
        ? null
        : Number(c.children_count),
    blood_code: (c?.blood_code as string | null) ?? null,
    birth_place_ar: (c?.birth_place_ar as string | null) ?? null,
    birth_place_fr: (c?.birth_place_fr as string | null) ?? null,
    birth_act_no: (c?.birth_act_no as string | null) ?? null,
    father_name: (c?.father_name as string | null) ?? null,
    mother_name: (c?.mother_name as string | null) ?? null,
    nationality: (c?.nationality as string | null) ?? null,
    commune_birth: (c?.commune_birth as string | null) ?? null,
    wilaya_birth: (c?.wilaya_birth as string | null) ?? null,
    address_ar: (k?.address_ar as string | null) ?? null,
    address_fr: (k?.address_fr as string | null) ?? null,
    wilaya_code: (k?.wilaya_code as string | null) ?? null,
    commune: (k?.commune as string | null) ?? null,
    postal_code: (k?.postal_code as string | null) ?? null,
    phone: (k?.phone as string | null) ?? null,
    whatsapp: (k?.whatsapp as string | null) ?? null,
    email: (k?.email as string | null) ?? null,
    payment_mode_code: (b?.payment_mode_code as string | null) ?? null,
    account_no: (b?.account_no as string | null) ?? null,
    account_key: (b?.account_key as string | null) ?? null,
    declaration_date: (s?.declaration_date as string | null) ?? null,
    social_profile_code: (s?.social_profile_code as string | null) ?? null,
    level_code: (q?.level_code as string | null) ?? null,
    diploma_ar: (q?.diploma_ar as string | null) ?? null,
    diploma_fr: (q?.diploma_fr as string | null) ?? null,
    experience_years:
      q?.experience_years == null ? null : Number(q.experience_years),
    languages: (q?.languages as string | null) ?? null,
    import_seq: importSeq(emp.attrs),
    fiche_done_at: emp.fiche_done_at ?? null,
    uploaded_doc_codes: uploadedDocCodes,
  };
}

function importSeq(attrs: unknown): number | null {
  const raw = asAttrs(attrs).excel_no;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function attrText(attrs: unknown, key: string): string | null {
  if (!attrs || typeof attrs !== "object" || Array.isArray(attrs)) return null;
  const value = (attrs as Record<string, unknown>)[key];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

const EMP_CORE_SELECT =
  "id, matricule, fiche_reference, last_name, first_name, last_name_ar, first_name_ar, nss, nin, birth_date, hired_at, photo_url, irg_category, status, created_at, updated_at, attrs, fiche_done_at";

function algiersMonth(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Algiers",
    year: "numeric",
    month: "2-digit",
  })
    .format(date)
    .slice(0, 7);
}

/** Card months come from signed-in saves that stored an Arabic name. Service-role imports are excluded. */
function cardPeriodQuery(supabase: Awaited<ReturnType<typeof createClient>>) {
  return supabase
    .from("sys_audit_logs")
    .select("target_id, occurred_at")
    .eq("table_name", "hr_employees")
    .eq("action", "UPDATE")
    .not("user_id", "is", null)
    .or("new_values->>last_name_ar.neq.,new_values->>first_name_ar.neq.")
    .order("occurred_at", { ascending: true });
}

async function loadCardPeriods(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<Map<string, CardPeriod[]>> {
  const pageSize = 1000;
  const head = await supabase
    .from("sys_audit_logs")
    .select("target_id", { count: "exact", head: true })
    .eq("table_name", "hr_employees")
    .eq("action", "UPDATE")
    .not("user_id", "is", null)
    .or("new_values->>last_name_ar.neq.,new_values->>first_name_ar.neq.");
  if (head.error || !head.count) return new Map();
  const pages = await mapPool(
    Array.from({ length: Math.ceil(head.count / pageSize) }, (_, index) => index),
    4,
    async (index) => {
      const from = index * pageSize;
      const { data, error } = await cardPeriodQuery(supabase).range(from, from + pageSize - 1);
      if (error) return [] as Array<{ target_id: string | null; occurred_at: string }>;
      return (data ?? []) as Array<{ target_id: string | null; occurred_at: string }>;
    },
  );
  const months = new Map<string, Set<string>>();
  for (const row of pages.flat()) {
    if (!row.target_id) continue;
    const month = algiersMonth(row.occurred_at);
    if (!month) continue;
    const set = months.get(row.target_id) ?? new Set<string>();
    set.add(month);
    months.set(row.target_id, set);
  }
  return periodsFromMonths(months);
}

function periodsFromMonths(months: Map<string, Set<string>>): Map<string, CardPeriod[]> {
  const periods = new Map<string, CardPeriod[]>();
  for (const [id, set] of months) {
    periods.set(
      id,
      [...set].sort().map((value) => ({ field: "card", value })),
    );
  }
  return periods;
}

function withCardPeriods<T extends { id: string }>(rows: T[], periods: Map<string, CardPeriod[]>): Array<T & { card_periods: CardPeriod[] }> {
  return rows.map((row) => ({ ...row, card_periods: periods.get(row.id) ?? [] }));
}

function ficheValues(fiche: HrEmployeeFiche, fields: HrEmployeeField[]): Record<string, string> {
  const values: Record<string, string> = { id: fiche.id };
  for (const field of fields) {
    const raw =
      field.storage_group === "extra"
        ? fiche.attrs?.[field.code]
        : (fiche as unknown as Record<string, unknown>)[field.code];
    values[field.code] = raw == null ? "" : String(raw);
  }
  return values;
}

async function mapPool<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await run(items[index]);
    }
  }
  const workers = Math.min(limit, items.length);
  if (workers > 0) await Promise.all(Array.from({ length: workers }, () => worker()));
  return out;
}

/** Related rows for many workers. Slices stay short enough for the request URL, and they run together. */
async function rowsForEmployees<T>(
  load: (ids: string[], from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  ids: string[],
): Promise<T[]> {
  const slices: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) slices.push(ids.slice(i, i + 100));
  const batches = await mapPool(slices, 6, async (slice) => {
    const out: T[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await load(slice, from, from + 999);
      if (error || !data?.length) break;
      out.push(...data);
      if (data.length < 1000) break;
    }
    return out;
  });
  return batches.flat();
}

async function loadCardCompletion(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: Array<HrEmployeeRow & { attrs?: unknown }>,
): Promise<Map<string, FicheCompletion>> {
  const empty = new Map<string, FicheCompletion>();
  const ids = rows.map((row) => row.id);
  if (!ids.length) return empty;
  const [civil, contacts, bank, social, qual, files, fieldRows, catalogs] = await Promise.all([
    rowsForEmployees(
      (slice, from, to) => supabase.from("hr_employee_civil").select("*").in("employee_id", slice).range(from, to),
      ids,
    ),
    rowsForEmployees(
      (slice, from, to) => supabase.from("hr_employee_contacts").select("*").in("employee_id", slice).range(from, to),
      ids,
    ),
    rowsForEmployees(
      (slice, from, to) => supabase.from("hr_employee_bank").select("*").in("employee_id", slice).range(from, to),
      ids,
    ),
    rowsForEmployees(
      (slice, from, to) => supabase.from("hr_employee_social").select("*").in("employee_id", slice).range(from, to),
      ids,
    ),
    rowsForEmployees(
      (slice, from, to) =>
        supabase.from("hr_employee_qualifications").select("*").in("employee_id", slice).range(from, to),
      ids,
    ),
    rowsForEmployees(
      (slice, from, to) =>
        supabase
          .from("hr_employee_files")
          .select("employee_id, doc_type_code")
          .in("employee_id", slice)
          .range(from, to),
      ids,
    ),
    supabase
      .from("hr_employee_fields")
      .select(
        "id, code, label_ar, label_fr, value_type, catalog_kind, storage_group, section_ar, section_fr, sort_order, is_system, is_active, is_required",
      )
      .order("sort_order"),
    listCatalogItems(),
  ]);
  if (fieldRows.error || !catalogs.ok) return empty;
  const fields = (fieldRows.data ?? []) as HrEmployeeField[];
  const mapBy = (list: Array<Record<string, unknown>> | null) => {
    const mapped = new Map<string, Record<string, unknown>>();
    for (const row of list ?? []) mapped.set(String(row.employee_id), row);
    return mapped;
  };
  const civils = mapBy(civil);
  const ks = mapBy(contacts);
  const banks = mapBy(bank);
  const socials = mapBy(social);
  const quals = mapBy(qual);
  const docs = new Map<string, string[]>();
  for (const file of files as Array<{ employee_id: string; doc_type_code: string }>) {
    const list = docs.get(file.employee_id) ?? [];
    list.push(file.doc_type_code);
    docs.set(file.employee_id, list);
  }
  const completion = new Map<string, FicheCompletion>();
  for (const emp of rows) {
    const fiche = mergeFiche(
      { ...emp, irg_category: emp.irg_category as HrEmployeeRow["irg_category"] },
      civils.get(emp.id) ?? null,
      ks.get(emp.id) ?? null,
      banks.get(emp.id) ?? null,
      socials.get(emp.id) ?? null,
      quals.get(emp.id) ?? null,
      docs.get(emp.id) ?? [],
    );
    completion.set(
      emp.id,
      assessFicheCompletion({
        values: ficheValues(fiche, fields),
        fields,
        catalogs: catalogs.data,
        uploadedDocTypeCodes: docs.get(emp.id) ?? [],
      }),
    );
  }
  return completion;
}

export async function nextHrMatricule(hiredAt?: string): Promise<ActionResult<{ matricule: string }>> {
  const supabase = await createClient();
  const hired = /^\d{4}-\d{2}-\d{2}$/.test(hiredAt ?? "") ? (hiredAt as string) : new Date().toISOString().slice(0, 10);
  const pool = await loadMatriculePool(supabase);
  if ("error" in pool) return { ok: false, error: pool.error };
  const matricule = nextMatriculeForHire(hired, pool.matricules);
  if (!matricule) return { ok: false, error: "Matricule automatique indisponible." };
  return { ok: true, data: { matricule } };
}

function todayInAlgiers(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Algiers" }).format(new Date());
}

async function loadColumn(
  supabase: Awaited<ReturnType<typeof createClient>>,
  table: "hr_employees" | "hr_worker_register",
  column: string,
): Promise<{ values: string[] } | { error: string }> {
  const values: string[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from(table)
      .select(column)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) return { error: error.message };
    const page = (data ?? []) as unknown as Array<Record<string, unknown>>;
    for (const row of page) {
      const value = String(row[column] ?? "").trim();
      if (value) values.push(value);
    }
    if (page.length < pageSize) return { values };
  }
}

async function loadMatriculePool(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<{ matricules: string[] } | { error: string }> {
  const [employees, register] = await Promise.all([
    loadColumn(supabase, "hr_employees", "matricule"),
    loadColumn(supabase, "hr_worker_register", "matricule"),
  ]);
  if ("error" in employees) return employees;
  if ("error" in register) return register;
  return { matricules: [...employees.values, ...register.values] };
}

/** Every matricule already used by an employee or by a register period. */
export async function listHrMatriculePool(): Promise<ActionResult<string[]>> {
  const supabase = await createClient();
  const pool = await loadMatriculePool(supabase);
  if ("error" in pool) return { ok: false, error: pool.error };
  return { ok: true, data: pool.matricules };
}

type FicheRegisterKnown = {
  matricule: string;
  last_name: string;
  first_name: string;
  nss: string | null;
  birth_date: string | null;
  hired_at: string | null;
};

export type FicheDirectoryChoice =
  | { key: string; label: string; keywords: string; source: "employee"; id: string }
  | {
      key: string;
      label: string;
      keywords: string;
      /** Same worker serial number; opens a new card after the previous one. */
      source: "new_entry";
      id: string;
    }
  | {
      key: string;
      label: string;
      keywords: string;
      source: "register";
      values: Record<string, string>;
      known: FicheRegisterKnown;
    }
  | {
      key: string;
      label: string;
      keywords: string;
      /** Worker not in the database: create a card with a new serial number. */
      source: "new_person";
      query: string;
    };

export type FicheDirectoryHit =
  | { ok: true; source: "employee"; id: string }
  | { ok: true; source: "register"; values: Record<string, string>; known: FicheRegisterKnown }
  | { ok: true; source: "choices"; choices: FicheDirectoryChoice[] }
  | { ok: true; source: "new"; matricule: string }
  | { ok: false; error: string };

function registerKnown(person: RegisterPeriod): FicheRegisterKnown {
  return {
    matricule: person.matricule,
    last_name: person.last_name,
    first_name: person.first_name,
    nss: person.nss ?? null,
    birth_date: (person.birth_date ?? "").slice(0, 10) || null,
    hired_at: (person.hired_at ?? "").slice(0, 10) || null,
  };
}

function directoryChoice(
  choice:
    | { source: "employee"; employee: Parameters<typeof ficheDirectoryKeywords>[0] & { id: string } }
    | { source: "register"; person: RegisterPeriod },
): FicheDirectoryChoice {
  if (choice.source === "employee") {
    return {
      key: `employee:${choice.employee.id}`,
      label: ficheChoiceLabel(choice.employee),
      keywords: ficheDirectoryKeywords(choice.employee),
      source: "employee",
      id: choice.employee.id,
    };
  }
  return {
    key: `register:${choice.person.matricule}`,
    label: ficheChoiceLabel(choice.person),
    keywords: ficheDirectoryKeywords(choice.person),
    source: "register",
    values: registerFicheValues(choice.person),
    known: registerKnown(choice.person),
  };
}

/**
 * Looks through every employee and the worker register.
 * A miss returns the next free matricule instead of "nobody found".
 */
export async function searchDirectoryForFiche(query: string, hiredAt?: string): Promise<FicheDirectoryHit> {
  const supabase = await createClient();
  const [employees, register, pool] = await Promise.all([
    loadEmployeeSource(supabase, false, EMPLOYEE_PICKER_SELECT),
    loadRegisterPeriods(supabase),
    loadMatriculePool(supabase),
  ]);
  if ("error" in employees) return { ok: false, error: employees.error.message };
  if ("error" in register) return register;
  if ("error" in pool) return { ok: false, error: pool.error };

  const found = resolveFicheCreationSearch(employees.source, register.rows, query);
  if (!found.ok) return found;
  if (found.source === "employee") return { ok: true, source: "employee", id: found.employee.id };
  if (found.source === "choices") {
    return {
      ok: true,
      source: "choices",
      choices: found.choices.map((choice) => directoryChoice(choice)),
    };
  }
  if (found.source === "register") {
    return {
      ok: true,
      source: "register",
      values: registerFicheValues(found.person),
      known: registerKnown(found.person),
    };
  }
  const hired = /^\d{4}-\d{2}-\d{2}$/.test(hiredAt ?? "") ? (hiredAt as string) : todayInAlgiers();
  const matricule = nextMatriculeForHire(hired, pool.matricules);
  if (!matricule) return { ok: false, error: "Matricule automatique indisponible." };
  return { ok: true, source: "new", matricule };
}

/** Every employee card, then register people who have no card yet. Loaded once for the live search. */
export async function listFicheSearchDirectory(): Promise<
  ActionResult<{ employees: FicheDirectoryChoice[]; register: FicheDirectoryChoice[] }>
> {
  const supabase = await createClient();
  const [employees, register] = await Promise.all([
    loadEmployeeSource(supabase, false, EMPLOYEE_PICKER_SELECT),
    loadRegisterPeriods(supabase),
  ]);
  if ("error" in employees) return { ok: false, error: employees.error.message };
  if ("error" in register) return register;
  const taken = new Set(employees.source.map((row) => matriculeKey(row.matricule)));
  return {
    ok: true,
    data: {
      employees: employees.source.map((row) => directoryChoice({ source: "employee", employee: row })),
      register: collapseRegisterPeriods(register.rows)
        .filter((person) => !taken.has(matriculeKey(person.matricule)))
        .map((person) => directoryChoice({ source: "register", person })),
    },
  };
}

async function loadRegisterPeriods(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<{ rows: RegisterPeriod[] } | { ok: false; error: string }> {
  const rows: RegisterPeriod[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("hr_worker_register")
      .select("matricule, last_name, first_name, birth_date, birth_place, sex, poste, hired_at, nss, status")
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) return { ok: false, error: error.message };
    const page = (data ?? []) as unknown as Array<Record<string, string | null>>;
    for (const row of page) {
      rows.push({
        matricule: String(row.matricule ?? ""),
        last_name: String(row.last_name ?? ""),
        first_name: String(row.first_name ?? ""),
        nss: row.nss,
        birth_date: row.birth_date,
        birth_place: row.birth_place,
        sex: row.sex,
        poste: row.poste,
        hired_at: row.hired_at,
        status: row.status,
      });
    }
    if (page.length < pageSize) return { rows };
  }
}

export async function listHrEmployeeFiches(): Promise<ActionResult<HrEmployeeFiche[]>> {
  const supabase = await createClient();
  const loaded = await loadEmployeeSource(supabase, true, EMP_CORE_SELECT);
  if ("error" in loaded) {
    return {
      ok: false,
      error:
        loaded.error.message.includes("permission") || loaded.error.code === "42501"
          ? "Accès refusé à l'écran Employés (RBAC)."
          : loaded.error.message,
    };
  }
  const rows = loaded.source;
  const ids = rows.map((r) => r.id);
  if (!ids.length) return { ok: true, data: [] };

  const related = (table: "hr_employee_civil" | "hr_employee_contacts" | "hr_employee_bank" | "hr_employee_social" | "hr_employee_qualifications") =>
    rowsForEmployees(
      (slice, from, to) => supabase.from(table).select("*").in("employee_id", slice).range(from, to),
      ids,
    );
  const [civil, contacts, bank, social, qual, files, periods] = await Promise.all([
    related("hr_employee_civil"),
    related("hr_employee_contacts"),
    related("hr_employee_bank"),
    related("hr_employee_social"),
    related("hr_employee_qualifications"),
    rowsForEmployees(
      (slice, from, to) =>
        supabase.from("hr_employee_files").select("employee_id, doc_type_code").in("employee_id", slice).range(from, to),
      ids,
    ),
    loadCardPeriods(supabase),
  ]);
  const docsByEmployee = new Map<string, string[]>();
  for (const file of files as Array<{ employee_id: string; doc_type_code: string }>) {
    const list = docsByEmployee.get(file.employee_id) ?? [];
    list.push(file.doc_type_code);
    docsByEmployee.set(file.employee_id, list);
  }

  const mapBy = (list: Array<Record<string, unknown>>) => {
    const m = new Map<string, Record<string, unknown>>();
    for (const row of list) m.set(String(row.employee_id), row);
    return m;
  };
  const civils = mapBy(civil);
  const ks = mapBy(contacts);
  const banks = mapBy(bank);
  const socials = mapBy(social);
  const quals = mapBy(qual);

  return {
    ok: true,
    data: withCardPeriods(
      rows.map((emp) =>
        mergeFiche(
          {
            ...emp,
            irg_category: emp.irg_category as HrEmployeeRow["irg_category"],
          },
          civils.get(emp.id) ?? null,
          ks.get(emp.id) ?? null,
          banks.get(emp.id) ?? null,
          socials.get(emp.id) ?? null,
          quals.get(emp.id) ?? null,
          docsByEmployee.get(emp.id) ?? [],
        ),
      ),
      periods,
    ).sort(compareCompletedFiches),
  };
}

const EMPLOYEE_LIST_SELECT =
  "id, matricule, fiche_reference, last_name, first_name, last_name_ar, first_name_ar, nss, nin, birth_date, hired_at, photo_url, irg_category, status, created_at, updated_at, fiche_done_at, attrs";

/** Names and identity only. Dialogs and contracts do not need the card's extra JSON. */
const EMPLOYEE_PICKER_SELECT =
  "id, matricule, last_name, first_name, last_name_ar, first_name_ar, nss, nin, birth_date, hired_at, photo_url, irg_category, status, created_at, updated_at, fiche_done_at";

/** PostgREST returns at most 1000 rows. A single limit drops workers past that cut. */
async function loadEmployeeSource(
  supabase: Awaited<ReturnType<typeof createClient>>,
  completedOnly: boolean,
  columns = EMPLOYEE_LIST_SELECT,
): Promise<{ source: Array<HrEmployeeRow & { attrs?: unknown }> } | { error: { message: string; code?: string } }> {
  const pageSize = 1000;
  const source: Array<HrEmployeeRow & { attrs?: unknown }> = [];
  for (let from = 0; ; from += pageSize) {
    const query = supabase
      .from("hr_employees")
      .select(columns)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    const { data, error } = await (completedOnly ? query.not("fiche_done_at", "is", null) : query);
    if (error) return { error };
    const page = (data ?? []) as unknown as Array<HrEmployeeRow & { attrs?: unknown }>;
    source.push(...page);
    if (page.length < pageSize) return { source };
  }
}

export async function listHrEmployeeRows(options?: {
  withCardPeriods?: boolean;
  withCompletion?: boolean;
  /** Fiche register: every completed card, not the first thousand workers. */
  completedOnly?: boolean;
  /** Skip the card JSON. Enough for a name list, a mission, a leave or a contract. */
  picker?: boolean;
}): Promise<ActionResult<HrEmployeeRow[]>> {
  const supabase = await createClient();
  const loaded = await loadEmployeeSource(
    supabase,
    options?.completedOnly === true,
    options?.picker ? EMPLOYEE_PICKER_SELECT : EMPLOYEE_LIST_SELECT,
  );

  if ("error" in loaded) {
    return {
      ok: false,
      error:
        loaded.error.message.includes("permission") || loaded.error.code === "42501"
          ? "Accès refusé à l'écran Employés (RBAC)."
          : loaded.error.message,
    };
  }

  const source = loaded.source;
  const completion =
    options?.withCompletion && !options.picker
      ? await loadCardCompletion(
          supabase,
          source.filter((row) => row.fiche_done_at),
        )
      : null;
  const mapped = source.map((row) => {
    const { attrs, ...rest } = row;
    return {
      ...rest,
      irg_category: rest.irg_category as HrEmployeeRow["irg_category"],
      import_seq: importSeq(attrs),
      id_number: attrText(attrs, "id_number"),
      id_issued_on: attrText(attrs, "id_issued_on"),
      id_issued_by: attrText(attrs, "id_issued_by"),
      fiche_affectation: attrText(attrs, "affectation"),
      fiche_poste: attrText(attrs, "poste"),
      id_type_code: attrText(attrs, "id_type_code"),
      fiche_done_at: rest.fiche_done_at ?? null,
      fiche_reference: rest.fiche_reference ?? null,
      card_completion: completion?.get(row.id),
    };
  });
  const rows =
    options?.withCardPeriods && !options.picker
      ? withCardPeriods(mapped, await loadCardPeriods(supabase))
      : mapped;

  return {
    ok: true,
    data: sortEmployees(rows),
  };
}

export async function getHrEmployeeFiche(
  id: string,
): Promise<ActionResult<HrEmployeeFiche>> {
  const supabase = await createClient();
  const { data: emp, error } = await supabase
    .from("hr_employees")
    .select(EMP_CORE_SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!emp) return { ok: false, error: "Employé introuvable." };

  const [civil, contacts, bank, social, qual, files] = await Promise.all([
    supabase.from("hr_employee_civil").select("*").eq("employee_id", id).maybeSingle(),
    supabase.from("hr_employee_contacts").select("*").eq("employee_id", id).maybeSingle(),
    supabase.from("hr_employee_bank").select("*").eq("employee_id", id).maybeSingle(),
    supabase.from("hr_employee_social").select("*").eq("employee_id", id).maybeSingle(),
    supabase
      .from("hr_employee_qualifications")
      .select("*")
      .eq("employee_id", id)
      .maybeSingle(),
    supabase.from("hr_employee_files").select("doc_type_code").eq("employee_id", id),
  ]);
  if (files.error) return { ok: false, error: files.error.message };

  return {
    ok: true,
    data: mergeFiche(
      {
        ...emp,
        irg_category: emp.irg_category as HrEmployeeRow["irg_category"],
      },
      (civil.data as Record<string, unknown> | null) ?? null,
      (contacts.data as Record<string, unknown> | null) ?? null,
      (bank.data as Record<string, unknown> | null) ?? null,
      (social.data as Record<string, unknown> | null) ?? null,
      (qual.data as Record<string, unknown> | null) ?? null,
      ((files.data ?? []) as Array<{ doc_type_code: string }>).map((file) => file.doc_type_code),
    ),
  };
}

async function sameEmployeeElsewhere(
  supabase: Awaited<ReturnType<typeof createClient>>,
  person: { id?: string; nss: string; nin: string; allowAnotherEntry?: boolean },
): Promise<string | null> {
  const nin = person.nin.replace(/\D/g, "");
  const nss = person.nss.replace(/\D/g, "");
  const load = async (column: "nin" | "nss", value: string) => {
    if (!value) return [];
    const { data } = await supabase
      .from("hr_employees")
      .select("id, matricule, last_name, first_name")
      .eq(column, value)
      .limit(5);
    return (data ?? []).filter((row) => row.id !== person.id);
  };
  const [byNin, byNss] = await Promise.all([
    load("nin", nin.length === 18 ? nin : ""),
    load("nss", nss.length === 12 ? nss : ""),
  ]);
  const ninRow = byNin[0];
  const nssRow = byNss[0];
  if (ninRow && nssRow && ninRow.id !== nssRow.id) {
    return `NIN déjà porté par ${ninRow.last_name} ${ninRow.first_name} (${ninRow.matricule}), NSS déjà porté par ${nssRow.last_name} ${nssRow.first_name} (${nssRow.matricule}).`;
  }
  const other = ninRow || nssRow;
  if (!other) return null;
  if (person.allowAnotherEntry) return null;
  const name = [other.last_name, other.first_name].filter(Boolean).join(" ");
  return `Employé déjà connu : ${name}, matricule ${other.matricule}. Ouvrez sa fiche.`;
}

export async function upsertHrEmployee(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
  const rawObject =
    input && typeof input === "object" ? { ...(input as Record<string, unknown>) } : null;
  const newEntry = rawObject?.new_entry === true;
  if (rawObject) delete rawObject.new_entry;
  const rawInput = rawObject
    ? (() => {
        const obj = rawObject;
        if (obj.attrs && typeof obj.attrs === "object" && !Array.isArray(obj.attrs)) {
            const attrs = { ...(obj.attrs as Record<string, unknown>) };
            for (const [k, v] of Object.entries(attrs)) {
              if (typeof v !== "string") continue;
              if (k === "id_number") attrs[k] = digitsOnly(v, 9) || null;
              else if (isLatinUppercaseField(k)) {
                attrs[k] = v.trim() ? v.toLocaleUpperCase("fr-DZ") : null;
              }
            }
            obj.attrs = attrs;
          }
          return normalizeFicheValues(obj);
        })()
      : input;

  const full = hrFull.safeParse(rawInput);
  const parsed = full.success ? full : hrEmployeeUpsertSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données invalides",
    };
  }

  const p = parsed.data as ReturnType<typeof hrFull.parse>;
  const supabase = await createClient();

  const identityError = await sameEmployeeElsewhere(supabase, {
    id: p.id,
    nss: p.nss ?? "",
    nin: p.nin ?? "",
    allowAnotherEntry: newEntry && !p.id,
  });
  if (identityError) return { ok: false, error: identityError };

  const fieldsRes = await listHrEmployeeFields();
  if (fieldsRes.ok) {
    const checkValues: Record<string, unknown> = { ...(p as Record<string, unknown>) };
    if (full.success && full.data.attrs) {
      Object.assign(checkValues, full.data.attrs);
    }
    const missing = missingRequiredFields(checkValues, fieldsRes.data);
    if (missing.length) {
      const labels = missing
        .slice(0, 6)
        .map((f) => f.label_fr || f.label_ar || f.code)
        .join(", ");
      return {
        ok: false,
        error: `Champs obligatoires manquants · حقول إجبارية ناقصة: ${labels}`,
      };
    }
    const constraints = validateFicheConstraints(checkValues);
    if (constraints.length) {
      return { ok: false, error: constraints.map((c) => c.message).join(" ") };
    }
  }

  // The information card is saved only after every required personal document is uploaded.
  const catalogs = await listCatalogItems();
  if (!catalogs.ok) return { ok: false, error: catalogs.error };
  const uploaded = p.id ? await listHrFilesForEmployee(p.id) : { ok: true as const, data: [] };
  if (!uploaded.ok) return { ok: false, error: uploaded.error };
  const missingDocs = missingRequiredDocuments(
    catalogs.data,
    uploaded.data.map((file) => file.doc_type_code),
  );
  if (p.id && missingDocs.length) {
    const labels = missingDocs
      .slice(0, 6)
      .map((doc) => doc.label_fr || doc.code)
      .join(", ");
    return {
      ok: false,
      error: `Documents obligatoires manquants : ${labels}. Téléversez-les dans l'onglet Documents puis réessayez. · الوثائق الإجبارية ناقصة.`,
    };
  }
  const documentsReady = missingDocs.length === 0;

  const core: Record<string, unknown> = {
    matricule: p.matricule,
    last_name: p.last_name,
    first_name: p.first_name,
    last_name_ar: "last_name_ar" in p ? p.last_name_ar : null,
    first_name_ar: "first_name_ar" in p ? p.first_name_ar : null,
    nss: p.nss,
    nin: p.nin,
    birth_date: p.birth_date,
    hired_at: p.hired_at,
    photo_url: "photo_url" in p ? p.photo_url : null,
    irg_category: p.irg_category,
    status: p.status,
  };
  let existingDoneAt: string | null = null;
  if (p.id) {
    const { data: current } = await supabase
      .from("hr_employees")
      .select("attrs, fiche_done_at")
      .eq("id", p.id)
      .maybeSingle();
    existingDoneAt = (current?.fiche_done_at as string | null) ?? null;
    if (full.success) {
      core.attrs = { ...asAttrs(current?.attrs), ...(full.data.attrs ?? {}) };
    }
  } else if (full.success) {
    core.attrs = { ...(full.data.attrs ?? {}) };
  }
  if (!existingDoneAt && documentsReady) core.fiche_done_at = new Date().toISOString();

  let satellites: {
    p_civil: Record<string, unknown> | null;
    p_contacts: Record<string, unknown> | null;
    p_bank: Record<string, unknown> | null;
    p_social: Record<string, unknown> | null;
    p_qualification: Record<string, unknown> | null;
  } = { p_civil: null, p_contacts: null, p_bank: null, p_social: null, p_qualification: null };
  if (full.success) {
    const f = full.data;
    satellites = {
      p_civil: {
        sex_code: f.sex_code,
        marital_code: f.marital_code,
        children_count: maritalAllowsChildren(f.marital_code)
          ? f.children_count ?? null
          : null,
        blood_code: f.blood_code,
        birth_place_ar: f.birth_place_ar,
        birth_place_fr: f.birth_place_fr,
        birth_act_no: f.birth_act_no,
        father_name: f.father_name,
        mother_name: f.mother_name,
        nationality: f.nationality,
        commune_birth: f.commune_birth,
        wilaya_birth: f.wilaya_birth,
      },
      p_contacts: {
        address_ar: f.address_ar,
        address_fr: f.address_fr,
        wilaya_code: f.wilaya_code,
        commune: f.commune,
        postal_code: f.postal_code,
        phone: f.phone,
        whatsapp: f.whatsapp,
        email: f.email,
      },
      p_bank: {
        payment_mode_code: f.payment_mode_code,
        account_no: f.account_no,
        account_key: f.account_key,
      },
      p_social: {
        declaration_date: f.declaration_date,
        social_profile_code: f.social_profile_code,
      },
      p_qualification: {
        level_code: f.level_code,
        diploma_ar: f.diploma_ar,
        diploma_fr: f.diploma_fr,
        experience_years: f.experience_years ?? null,
        languages: f.languages,
      },
    };
  }

  const { data: savedId, error } = await supabase.rpc("hr_employee_save", {
    p_id: p.id ?? null,
    p_core: core,
    ...satellites,
  });
  if (error) {
    return {
      ok: false,
      error: error.message.includes("hr_employees_matricule_key")
        ? "Matricule déjà utilisé."
        : error.message,
    };
  }
  if (typeof savedId !== "string") {
    return {
      ok: false,
      error: p.id ? "Employé introuvable ou accès refusé." : "Création refusée (RBAC).",
    };
  }
  const id = savedId;

  revalidateHr();
  return { ok: true, data: { id } };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Erreur enregistrement employé.",
    };
  }
}

export async function setHrEmployeeStatus(
  input: unknown,
): Promise<ActionResult<{ id: string; status: string }>> {
  const parsed = hrEmployeeIdSchema
    .extend({ status: hrEmployeeUpsertSchema.shape.status })
    .safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données invalides",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("hr_employees")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id)
    .select("id, status")
    .maybeSingle();

  if (error) return { ok: false, error: error.message };
  if (!data) {
    return { ok: false, error: "Employé introuvable ou accès refusé." };
  }
  revalidateHr();
  return { ok: true, data: { id: data.id, status: data.status } };
}

export async function listHrEmployeeFields(): Promise<ActionResult<HrEmployeeField[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("hr_employee_fields")
    .select(
      "id, code, label_ar, label_fr, value_type, catalog_kind, storage_group, section_ar, section_fr, sort_order, is_system, is_active, is_required",
    )
    .order("sort_order");
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []) as HrEmployeeField[] };
}

export async function upsertHrEmployeeField(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = hrEmployeeFieldSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Données invalides" };
  }
  const p = parsed.data;
  if (p.value_type === "catalog" && !p.catalog_kind) {
    return { ok: false, error: "Choisissez une liste pour cette colonne." };
  }
  if (p.is_required !== undefined) {
    const workspace = await getWorkspaceProfile();
    if (!workspace?.isSuperAdmin) {
      return { ok: false, error: "Réservé à SUPER_ADMIN. · محصور في SUPER_ADMIN." };
    }
  }
  const supabase = await createClient();
  const payload: Record<string, unknown> = {
    code: p.code,
    label_ar: p.label_ar,
    label_fr: p.label_fr,
    value_type: p.value_type,
    catalog_kind: p.catalog_kind,
    storage_group: "extra",
    section_ar: p.section_ar ?? "إضافي",
    section_fr: p.section_fr ?? "Extra",
    sort_order: p.sort_order,
    is_active: p.is_active,
    is_system: false,
  };
  if (p.is_required !== undefined) payload.is_required = p.is_required;
  const q = p.id
    ? supabase.from("hr_employee_fields").update(payload).eq("id", p.id).eq("is_system", false)
    : supabase.from("hr_employee_fields").insert(payload);
  const { data, error } = await q.select("id").maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "Enregistrement refusé (colonne système ou droits)." };
  revalidateHr();
  return { ok: true, data: { id: data.id } };
}

export async function updateHrEmployeeFieldMeta(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = hrEmployeeFieldMetaSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Données invalides" };
  }
  const p = parsed.data;
  if (p.value_type === "catalog" && !p.catalog_kind) {
    return { ok: false, error: "Choisissez une liste pour cette colonne." };
  }
  const supabase = await createClient();
  const payload: Record<string, unknown> = {
    label_ar: p.label_ar,
    label_fr: p.label_fr,
    section_ar: p.section_ar,
    section_fr: p.section_fr,
    sort_order: p.sort_order,
    is_active: p.is_active,
  };
  if (p.value_type) payload.value_type = p.value_type;
  if (p.catalog_kind !== undefined) payload.catalog_kind = p.catalog_kind;
  if (p.is_required !== undefined) {
    const workspace = await getWorkspaceProfile();
    if (!workspace?.isSuperAdmin) {
      return {
        ok: false,
        error: "Réservé à SUPER_ADMIN. · محصور في SUPER_ADMIN.",
      };
    }
    payload.is_required = p.is_required;
  }
  const { data, error } = await supabase
    .from("hr_employee_fields")
    .update(payload)
    .eq("id", p.id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "Mise à jour refusée." };
  revalidateHr();
  return { ok: true, data: { id: data.id } };
}

export async function setHrEmployeeFieldActive(input: {
  id: string;
  is_active: boolean;
}): Promise<ActionResult<{ id: string }>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("hr_employee_fields")
    .update({ is_active: input.is_active })
    .eq("id", input.id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "Mise à jour refusée." };
  revalidateHr();
  return { ok: true, data: { id: data.id } };
}

export async function deleteHrEmployeeField(
  id: string,
): Promise<ActionResult<{ id: string }>> {
  const supabase = await createClient();
  const { data: field, error: readErr } = await supabase
    .from("hr_employee_fields")
    .select("id, is_system")
    .eq("id", id)
    .maybeSingle();
  if (readErr) return { ok: false, error: readErr.message };
  if (!field) return { ok: false, error: "Colonne introuvable." };
  if (field.is_system) {
    const hidden = await setHrEmployeeFieldActive({ id, is_active: false });
    return hidden;
  }
  const { error } = await supabase.from("hr_employee_fields").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidateHr();
  return { ok: true, data: { id } };
}

/** Assigns the current fiche reference, or the next one when the hire date changes. */
export async function assignFicheReference(
  employeeId: string,
  hiredAt: string,
  reissue: boolean,
): Promise<ActionResult<{ reference: string }>> {
  if (!employeeId) return { ok: false, error: "Employé requis." };
  const hired = /^\d{4}-\d{2}-\d{2}$/.test(hiredAt) ? hiredAt : null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hr_fiche_assign_reference", {
    p_employee: employeeId,
    p_hired: hired,
    p_reissue: reissue,
  });
  if (error) return { ok: false, error: error.message };
  if (typeof data !== "string" || !data) return { ok: false, error: "Référence de fiche non attribuée." };
  return { ok: true, data: { reference: data } };
}

export async function uploadHrEmployeePhoto(
  formData: FormData,
): Promise<ActionResult<{ url: string }>> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Choisissez une photo." };
  }
  if (file.size > 5 * 1024 * 1024) {
    return { ok: false, error: "Photo trop volumineuse (5 Mo max)." };
  }
  const type = file.type;
  if (!["image/jpeg", "image/png", "image/webp"].includes(type)) {
    return { ok: false, error: "Formats acceptés: JPG, PNG, WEBP." };
  }
  const employeeId = String(formData.get("employee_id") || "draft").replace(
    /[^a-zA-Z0-9-]/g,
    "",
  );
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  const path = `${employeeId || "draft"}/${crypto.randomUUID()}.${ext}`;
  const supabase = await createClient();
  const { error } = await supabase.storage.from("hr-photos").upload(path, file, {
    contentType: type,
    upsert: false,
  });
  if (error) return { ok: false, error: error.message };
  const { data } = supabase.storage.from("hr-photos").getPublicUrl(path);
  return { ok: true, data: { url: data.publicUrl } };
}
