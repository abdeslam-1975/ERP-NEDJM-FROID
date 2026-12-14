"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { signalPayrollInputChange } from "@/lib/hr/payroll-input-signal";
import { htmlToPdf, withPdfTimeout } from "@/lib/pdf/html-to-pdf";
import { hrPdfOptions, requestOrigin, uploadHrPdf } from "@/lib/pdf/print-archive";
import { hrCorrespondenceSchema, hrFileSchema } from "@/lib/validations/hr";
import {
  missionDateIssue,
  missionOrderFieldsSchema,
  missionPayload,
  todayIsoAlgiers,
  type MissionOrderFields,
  type SheetDefaults,
} from "@/lib/hr/mission-order";
import { leaveTitleFieldsSchema, leaveTitlePayload } from "@/lib/hr/leave-title";
import { FICHE_DOC_TYPES, ficheHtml } from "@/lib/hr/employee-fiche-doc";
import { HR_DOCS_BUCKET, hrFileDisplayUrl, hrFileHref } from "@/lib/hr/hr-file-url";
import { loadCompanyProfile, loadHrListItems, loadPrintKit } from "@/lib/doc/print-kit";
import { isAnnualLeave, LEAVE_KIND_LIST, leaveKindOptions } from "@/lib/hr/hr-lists";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import { coversWorkPeriod, NO_COVERING_CONTRACT } from "@/lib/hr/work-cycle";
import { listCatalogItems } from "@/lib/actions/hr-catalogs";
import { listSites } from "@/lib/actions/sites";
import { mergeAffectationCatalog } from "@/lib/hr/affectation-options";
import {
  getHrEmployeeFiche,
  listHrEmployeeFields,
} from "@/lib/actions/hr-employees";
import { getHrFicheSettings } from "@/lib/actions/hr-fiche";
import { DEFAULT_FICHE_SETTINGS } from "@/lib/hr/fiche-settings";
import { valuesFromFicheRecord } from "@/lib/hr/employee-field-utils";
import { buildFicheRenseignementsFileName } from "@/lib/hr/fiche-renseignements-pdf";
import { createLeaveRequest, decideLeaveRequest, listLeaveBalances } from "@/lib/actions/hr-leave";
import { calendarDays } from "@/lib/hr/leave";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type HrFileRow = {
  id: string;
  employee_id: string;
  doc_type_code: string;
  file_url: string | null;
  file_name: string | null;
  storage_path: string | null;
  issued_on: string | null;
  expires_on: string | null;
  notes: string | null;
  created_at: string | null;
  matricule: string;
  employee_name: string;
};

export type HrCorrespondenceRow = {
  id: string;
  employee_id: string;
  site_id: string | null;
  type_code: string;
  number: string;
  status_code: string;
  start_date: string | null;
  end_date: string | null;
  payload: Record<string, unknown>;
  created_at: string | null;
  created_by: string | null;
  created_by_name: string;
  last_name: string;
  first_name: string;
  matricule: string;
  employee_name: string;
  archive_url: string | null;
  /** Signed scan attached after the paper is signed. The generated print is not this file. */
  signed_url: string | null;
};

function textField(payload: Record<string, unknown>, key: string) {
  const value = payload[key];
  return typeof value === "string" ? value : "";
}

function archiveUrlOf(payload: Record<string, unknown>) {
  return hrFileDisplayUrl(textField(payload, "archive_path"), textField(payload, "archive_url"));
}

function signedUrlOf(payload: Record<string, unknown>) {
  return hrFileDisplayUrl(textField(payload, "signed_path"), textField(payload, "signed_url"));
}

/** Renders a print document to PDF and stores it in the HR bucket under `path`. */
async function archivePrintPdf(
  supabase: Awaited<ReturnType<typeof createClient>>,
  html: string,
  origin: string,
  path: string,
): Promise<ActionResult> {
  const pdf = await htmlToPdf(html, hrPdfOptions(supabase, origin));
  const error = await uploadHrPdf(supabase, path, pdf);
  return error ? { ok: false, error } : { ok: true, data: undefined };
}

function revalidate() {
  revalidatePath("/rh");
  revalidatePath("/rh/documents", "layout");
  revalidatePath("/rh/employes");
  revalidatePath("/rh/presence");
}

function empName(row: {
  employee?:
    | { matricule?: string; last_name?: string; first_name?: string }
    | { matricule?: string; last_name?: string; first_name?: string }[]
    | null;
  payload?: Record<string, unknown> | null;
}) {
  const emp = Array.isArray(row.employee) ? row.employee[0] : row.employee;
  const payload = (row.payload ?? {}) as Record<string, unknown>;
  const last_name = emp?.last_name || textField(payload, "nom") || "";
  const first_name = emp?.first_name || textField(payload, "prenom") || "";
  return {
    matricule: emp?.matricule || textField(payload, "matricule") || "",
    last_name,
    first_name,
    employee_name: `${last_name} ${first_name}`.trim(),
  };
}

function mapCorrespondenceRow(row: {
  id: string;
  employee_id: string;
  site_id: string | null;
  type_code: string;
  number: string;
  status_code: string;
  start_date: string | null;
  end_date: string | null;
  payload?: Record<string, unknown> | null;
  created_at?: string | null;
  created_by?: string | null;
  creator?:
    | { full_name?: string; email?: string }
    | { full_name?: string; email?: string }[]
    | null;
  employee?:
    | { matricule?: string; last_name?: string; first_name?: string }
    | { matricule?: string; last_name?: string; first_name?: string }[]
    | null;
}): HrCorrespondenceRow {
  const payload = (row.payload ?? {}) as Record<string, unknown>;
  const creator = Array.isArray(row.creator) ? row.creator[0] : row.creator;
  return {
    id: row.id,
    employee_id: row.employee_id,
    site_id: row.site_id,
    type_code: row.type_code,
    number: row.number,
    status_code: row.status_code,
    start_date: row.start_date,
    end_date: row.end_date,
    payload,
    created_at: row.created_at ?? null,
    created_by: row.created_by ?? null,
    created_by_name: creator?.full_name || creator?.email || textField(payload, "etabli_par") || "—",
    archive_url: archiveUrlOf(payload),
    signed_url: signedUrlOf(payload),
    ...empName({ employee: row.employee, payload }),
  };
}

function mapFileRow(row: {
  id: string;
  employee_id: string;
  doc_type_code: string;
  file_url: string | null;
  file_name?: string | null;
  storage_path?: string | null;
  issued_on: string | null;
  expires_on: string | null;
  notes: string | null;
  created_at?: string | null;
  employee?: HrFileRow extends never ? never : unknown;
}): HrFileRow {
  return {
    id: row.id,
    employee_id: row.employee_id,
    doc_type_code: row.doc_type_code,
    file_url: hrFileDisplayUrl(row.storage_path, row.file_url),
    file_name: row.file_name ?? null,
    storage_path: row.storage_path ?? null,
    issued_on: row.issued_on,
    expires_on: row.expires_on,
    notes: row.notes,
    created_at: row.created_at ?? null,
    ...empName(row as Parameters<typeof empName>[0]),
  };
}

const FILE_SELECT =
  "id, employee_id, doc_type_code, file_url, file_name, storage_path, issued_on, expires_on, notes, created_at, employee:hr_employees ( matricule, last_name, first_name )";

export async function listHrFiles(docType?: string): Promise<ActionResult<HrFileRow[]>> {
  const supabase = await createClient();
  let query = supabase.from("hr_employee_files").select(FILE_SELECT).order("created_at", { ascending: false }).limit(1000);
  if (docType) query = query.eq("doc_type_code", docType);
  const { data, error } = await query;
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []).map((row) => mapFileRow(row)) };
}

export async function listHrFilesForEmployee(
  employeeId: string,
): Promise<ActionResult<HrFileRow[]>> {
  if (!employeeId) return { ok: true, data: [] };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("hr_employee_files")
    .select(FILE_SELECT)
    .eq("employee_id", employeeId)
    .order("doc_type_code");
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []).map((row) => mapFileRow(row)) };
}

export async function upsertHrFile(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = hrFileSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Données invalides" };
  }
  const p = parsed.data;
  const supabase = await createClient();
  const payload = {
    employee_id: p.employee_id,
    doc_type_code: p.doc_type_code,
    file_url: p.file_url,
    file_name: p.file_name ?? null,
    storage_path: p.storage_path ?? null,
    issued_on: p.issued_on,
    expires_on: p.expires_on,
    notes: p.notes,
  };

  if (p.id) {
    const { data, error } = await supabase
      .from("hr_employee_files")
      .update(payload)
      .eq("id", p.id)
      .select("id")
      .maybeSingle();
    if (error) return { ok: false, error: error.message };
    if (!data) return { ok: false, error: "Enregistrement refusé." };
    revalidate();
    return { ok: true, data: { id: data.id } };
  }

  const { data, error } = await supabase
    .from("hr_employee_files")
    .insert(payload)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "Enregistrement refusé." };
  revalidate();
  return { ok: true, data: { id: data.id } };
}

export async function uploadHrEmployeeDocument(
  formData: FormData,
): Promise<ActionResult<HrFileRow>> {
  const file = formData.get("file");
  const employeeId = String(formData.get("employee_id") || "").trim();
  const docType = String(formData.get("doc_type_code") || "").trim();
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Choisissez un fichier. · اختر ملفاً." };
  }
  if (!employeeId || employeeId === "draft") {
    return {
      ok: false,
      error: "Enregistrez d'abord la fiche employé. · احفظ بطاقة العامل أولاً.",
    };
  }
  if (!docType) {
    return { ok: false, error: "Type de document requis. · نوع الوثيقة مطلوب." };
  }
  if (file.size > 15 * 1024 * 1024) {
    return { ok: false, error: "Fichier trop volumineux (15 Mo max)." };
  }
  const allowed = [
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
  ];
  if (!allowed.includes(file.type)) {
    return { ok: false, error: "Formats: PDF, JPG, PNG, WEBP." };
  }

  const ext =
    file.type === "application/pdf"
      ? "pdf"
      : file.type === "image/png"
        ? "png"
        : file.type === "image/webp"
          ? "webp"
          : file.type === "image/gif"
            ? "gif"
            : "jpg";
  const safeId = employeeId.replace(/[^a-zA-Z0-9-]/g, "");
  const safeType = docType.replace(/[^a-zA-Z0-9_-]/g, "");
  const path = `${safeId}/${safeType}-${crypto.randomUUID()}.${ext}`;
  const supabase = await createClient();
  const { data: existing, error: existErr } = await supabase
    .from("hr_employee_files")
    .select("id, storage_path")
    .eq("employee_id", employeeId)
    .eq("doc_type_code", docType)
    .maybeSingle();
  if (existErr) return { ok: false, error: existErr.message };
  const { error: upErr } = await supabase.storage.from(HR_DOCS_BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (upErr) return { ok: false, error: upErr.message };
  const saved = await upsertHrFile({
    id: existing?.id,
    employee_id: employeeId,
    doc_type_code: docType,
    file_url: hrFileHref(path),
    file_name: file.name || `${safeType}.${ext}`,
    storage_path: path,
  });
  if (!saved.ok) {
    await supabase.storage.from(HR_DOCS_BUCKET).remove([path]);
    return saved;
  }
  if (existing?.storage_path && existing.storage_path !== path) {
    await supabase.storage.from(HR_DOCS_BUCKET).remove([existing.storage_path]);
  }
  const files = await listHrFilesForEmployee(employeeId);
  if (!files.ok) return { ok: false, error: files.error };
  const row = files.data.find((f) => f.id === saved.data.id);
  if (!row) return { ok: false, error: "Fichier enregistré mais illisible." };
  return { ok: true, data: row };
}

/** Removes an archived employee file so another one can be imported. */
export async function deleteHrEmployeeDocument(fileId: string): Promise<ActionResult<{ id: string }>> {
  const id = fileId.trim();
  if (!id) return { ok: false, error: "Document introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("hr_employee_files")
    .select("id, storage_path, doc_type_code")
    .eq("id", id)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "Document introuvable." };
  if (data.doc_type_code === "FICHE_RENSEIGNEMENTS") {
    return { ok: false, error: "La fiche de renseignements est conservée. · بطاقة المعلومات تبقى محفوظة." };
  }
  if (data.storage_path) {
    await supabase.storage.from(HR_DOCS_BUCKET).remove([data.storage_path]);
  }
  const { error: delErr } = await supabase.from("hr_employee_files").delete().eq("id", id);
  if (delErr) return { ok: false, error: delErr.message };
  revalidate();
  return { ok: true, data: { id } };
}

export type HrFicheIssueRow = {
  id: string;
  reference: string;
  hired_at: string | null;
  file_url: string | null;
  file_name: string | null;
  is_current: boolean;
  created_at: string | null;
};

/** Previous cards stay linked to their own PDF after a new card is created. */
export async function preserveCurrentFicheIssue(
  employeeId: string,
): Promise<ActionResult<{ kept: boolean }>> {
  if (!employeeId) return { ok: false, error: "Employé requis." };
  const supabase = await createClient();
  const { data: file, error: fileErr } = await supabase
    .from("hr_employee_files")
    .select("file_url, storage_path, file_name")
    .eq("employee_id", employeeId)
    .eq("doc_type_code", "FICHE_RENSEIGNEMENTS")
    .maybeSingle();
  if (fileErr) return { ok: false, error: fileErr.message };
  if (!file?.storage_path) return { ok: true, data: { kept: false } };
  const { error } = await supabase
    .from("hr_fiche_issues")
    .update({
      file_url: file.file_url,
      storage_path: file.storage_path,
      file_name: file.file_name,
    })
    .eq("employee_id", employeeId)
    .eq("is_current", true);
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: { kept: true } };
}

export async function listHrFicheIssueRows(): Promise<
  ActionResult<import("@/lib/hr/fiche-card-rows").HrFicheIssueListRow[]>
> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("hr_fiche_issues")
    .select("id, employee_id, reference, hired_at, file_url, storage_path, file_name, is_current, created_at")
    .order("created_at", { ascending: false });
  if (error) return { ok: false, error: error.message };
  const rows = data ?? [];
  const ids = [...new Set(rows.map((row) => row.employee_id as string).filter(Boolean))];
  const people = new Map<string, Record<string, unknown>>();
  if (ids.length) {
    const { data: employees, error: peopleError } = await supabase
      .from("hr_employees")
      .select(
        "id, matricule, last_name, first_name, last_name_ar, first_name_ar, nss, nin, birth_date, status, fiche_done_at, photo_url, irg_category, created_at, updated_at",
      )
      .in("id", ids);
    if (peopleError) return { ok: false, error: peopleError.message };
    for (const person of employees ?? []) people.set(person.id as string, person as Record<string, unknown>);
  }
  return {
    ok: true,
    data: rows.flatMap((row) => {
      const person = people.get(row.employee_id as string);
      if (!person) return [];
      return [
        {
          id: row.id as string,
          employee_id: row.employee_id as string,
          reference: String(row.reference ?? ""),
          hired_at: (row.hired_at as string | null) ?? null,
          file_url: hrFileDisplayUrl(row.storage_path as string | null, row.file_url as string | null),
          file_name: (row.file_name as string | null) ?? null,
          is_current: Boolean(row.is_current),
          created_at: (row.created_at as string | null) ?? null,
          matricule: String(person.matricule ?? ""),
          last_name: String(person.last_name ?? ""),
          first_name: String(person.first_name ?? ""),
          last_name_ar: (person.last_name_ar as string | null) ?? null,
          first_name_ar: (person.first_name_ar as string | null) ?? null,
          nss: (person.nss as string | null) ?? null,
          nin: (person.nin as string | null) ?? null,
          birth_date: (person.birth_date as string | null) ?? null,
          status: String(person.status ?? ""),
          fiche_done_at: (person.fiche_done_at as string | null) ?? null,
          photo_url: (person.photo_url as string | null) ?? null,
          irg_category: (person.irg_category as "STANDARD" | "DISABLED_OR_RETIREE") ?? "STANDARD",
          employee_created_at: String(person.created_at ?? ""),
          updated_at: String(person.updated_at ?? ""),
        },
      ];
    }),
  };
}

export async function listHrFicheIssues(
  employeeId: string,
): Promise<ActionResult<HrFicheIssueRow[]>> {
  if (!employeeId) return { ok: true, data: [] };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("hr_fiche_issues")
    .select("id, reference, hired_at, file_url, storage_path, file_name, is_current, created_at")
    .eq("employee_id", employeeId)
    .order("created_at", { ascending: false });
  if (error) return { ok: false, error: error.message };
  return {
    ok: true,
    data: (data ?? []).map((row) => ({
      id: row.id as string,
      reference: String(row.reference ?? ""),
      hired_at: (row.hired_at as string | null) ?? null,
      file_url: hrFileDisplayUrl(row.storage_path as string | null, row.file_url as string | null),
      file_name: (row.file_name as string | null) ?? null,
      is_current: Boolean(row.is_current),
      created_at: (row.created_at as string | null) ?? null,
    })),
  };
}

export async function archiveEmployeeFicheRenseignements(
  employeeId: string,
  options?: { keepPreviousFile?: boolean },
): Promise<ActionResult<{ id: string; file_name: string; file_url: string }>> {
  try {
    void options;
    return await withPdfTimeout(
      archiveEmployeeFicheNow(employeeId),
      90_000,
      "Archivage de la fiche expiré.",
    );
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Échec génération PDF.",
    };
  }
}

async function archiveEmployeeFicheNow(
  employeeId: string,
): Promise<ActionResult<{ id: string; file_name: string; file_url: string }>> {
  try {
    if (!employeeId) {
      return { ok: false, error: "Employé requis." };
    }
    const [fiche, fields, catalogs, sites, settings, origin] = await Promise.all([
      getHrEmployeeFiche(employeeId),
      listHrEmployeeFields(),
      listCatalogItems(),
      listSites(),
      getHrFicheSettings(),
      requestOrigin(),
    ]);
    if (!fiche.ok) return { ok: false, error: fiche.error };
    if (!fields.ok) return { ok: false, error: fields.error };
    if (!catalogs.ok) return { ok: false, error: catalogs.error };

    const values = valuesFromFicheRecord(fiche.data, fields.data);
    if (fiche.data.fiche_reference) values.fiche_reference = fiche.data.fiche_reference;
    const fileName = buildFicheRenseignementsFileName({
      matricule: values.matricule,
      last_name: values.last_name,
      first_name: values.first_name,
    });
    const supabase = await createClient();
    const kit = await loadPrintKit(supabase, FICHE_DOC_TYPES);
    if (!kit.ok) return kit;
    const html = ficheHtml(
      kit.data,
      values,
      mergeAffectationCatalog(catalogs.data, sites.ok ? sites.data.filter((s) => s.is_active) : []),
      fields.data,
      settings.ok ? settings.data : DEFAULT_FICHE_SETTINGS,
      origin,
    );
    if (!html.ok) return html;

    const { data: existing, error: existErr } = await supabase
      .from("hr_employee_files")
      .select("id, storage_path")
      .eq("employee_id", employeeId)
      .eq("doc_type_code", "FICHE_RENSEIGNEMENTS")
      .maybeSingle();
    if (existErr) return { ok: false, error: existErr.message };
    const path = `${employeeId.replace(/[^a-zA-Z0-9-]/g, "")}/FICHE_RENSEIGNEMENTS-${crypto.randomUUID()}.pdf`;
    const stored = await archivePrintPdf(supabase, html.data, origin, path);
    if (!stored.ok) return stored;
    const fileUrl = hrFileHref(path);
    const saved = await upsertHrFile({
      id: existing?.id,
      employee_id: employeeId,
      doc_type_code: "FICHE_RENSEIGNEMENTS",
      file_url: fileUrl,
      file_name: fileName,
      storage_path: path,
      notes: "Générée automatiquement · مُنشأة تلقائياً",
    });
    if (!saved.ok) return saved;
    // The previous card PDF stays in storage. A new file is added beside it.
    await supabase
      .from("hr_fiche_issues")
      .update({ file_url: fileUrl, storage_path: path, file_name: fileName })
      .eq("employee_id", employeeId)
      .eq("is_current", true);
    return {
      ok: true,
      data: { id: saved.data.id, file_name: fileName, file_url: fileUrl },
    };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Échec génération PDF.",
    };
  }
}

export async function listHrCorrespondences(typeCode?: string): Promise<
  ActionResult<HrCorrespondenceRow[]>
> {
  const supabase = await createClient();
  let query = supabase
    .from("hr_correspondences")
    .select(
      "id, employee_id, site_id, type_code, number, status_code, start_date, end_date, payload, created_at, created_by, employee:hr_employees ( matricule, last_name, first_name ), creator:sys_users!hr_correspondences_created_by_fkey ( full_name, email )",
    )
    .order("created_at", { ascending: false })
    .limit(1000);
  if (typeCode) query = query.eq("type_code", typeCode);
  const { data, error } = await query;
  if (error) {
    // Fallback if the creator FK embed is unavailable.
    let retryQuery = supabase
      .from("hr_correspondences")
      .select(
        "id, employee_id, site_id, type_code, number, status_code, start_date, end_date, payload, created_at, created_by, employee:hr_employees ( matricule, last_name, first_name )",
      )
      .order("created_at", { ascending: false })
      .limit(1000);
    if (typeCode) retryQuery = retryQuery.eq("type_code", typeCode);
    const retry = await retryQuery;
    if (retry.error) return { ok: false, error: retry.error.message };
    const creatorIds = [
      ...new Set(
        (retry.data ?? [])
          .map((row) => row.created_by)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    ];
    const creators = new Map<string, string>();
    if (creatorIds.length) {
      const { data: users } = await supabase
        .from("sys_users")
        .select("id, full_name, email")
        .in("id", creatorIds);
      for (const user of users ?? []) {
        creators.set(user.id, user.full_name || user.email || "—");
      }
    }
    return {
      ok: true,
      data: (retry.data ?? []).map((row) => {
        const mapped = mapCorrespondenceRow(row);
        return {
          ...mapped,
          created_by_name:
            (row.created_by && creators.get(row.created_by)) || mapped.created_by_name,
        };
      }),
    };
  }
  return {
    ok: true,
    data: (data ?? []).map((row) => mapCorrespondenceRow(row)),
  };
}

async function coveringContractSite(
  supabase: Awaited<ReturnType<typeof createClient>>,
  employeeId: string,
  start: string,
  end: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("hr_contracts")
    .select("site_id, status, start_date, end_date")
    .eq("employee_id", employeeId);
  const row = (data ?? []).find((contract) =>
    coversWorkPeriod(
      {
        status: String(contract.status),
        start_date: String(contract.start_date),
        end_date: contract.end_date ? String(contract.end_date) : null,
      },
      start,
      end,
    ),
  );
  return row?.site_id ?? null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export type SaveLeaveTitleResult =
  | {
      status: "saved";
      titre: Record<string, string | null>;
      start_date: string | null;
      end_date: string | null;
      kind: string | null;
      days: number | null;
      legend: string | null;
      archive_url: string | null;
      archive_path: string | null;
      archive_error: string | null;
    }
  | { status: "balance"; balance: number; days: number };

/** Saves a titre de congé. With `leave`, the nature, dates and day count are updated too. */
export async function saveLeaveTitle(input: {
  id: string;
  fields: unknown;
  leave?: { kind: string; start_date: string; end_date: string; days?: string };
  confirmBalance?: boolean;
}): Promise<ActionResult<SaveLeaveTitleResult>> {
  if (!UUID.test(input.id ?? "")) return { ok: false, error: "Titre de congé invalide." };
  const checked = leaveTitleFieldsSchema.safeParse(input.fields);
  if (!checked.success) {
    return { ok: false, error: checked.error.issues[0]?.message ?? "Données invalides" };
  }
  const supabase = await createClient();
  const { data: current, error: readErr } = await supabase
    .from("hr_correspondences")
    .select("payload, status_code, employee_id, number, start_date, end_date")
    .eq("id", input.id)
    .eq("type_code", "LEAVE")
    .maybeSingle();
  if (readErr) return { ok: false, error: readErr.message };
  if (!current) return { ok: false, error: "Titre de congé introuvable. · سند الإجازة غير موجود." };
  if (current.status_code === "CANCELLED") {
    return { ok: false, error: "Ce congé a été annulé. · هذه الإجازة ملغاة." };
  }
  const company = await loadCompanyProfile(supabase);
  if (!company.ok) return company;
  const titre = leaveTitlePayload(checked.data, company.data);
  const payload = (current.payload ?? {}) as Record<string, unknown>;
  let start = current.start_date ? String(current.start_date).slice(0, 10) : null;
  let end = current.end_date ? String(current.end_date).slice(0, 10) : null;
  let kind = typeof payload.kind === "string" ? payload.kind : null;
  const storedDays = Number(payload.days);
  let days = Number.isFinite(storedDays) ? storedDays : null;
  let legend = typeof payload.legend === "string" ? payload.legend : null;
  const nextPayload: Record<string, unknown> = { ...payload, titre };
  const leave = input.leave;

  if (leave) {
    if (!ISO_DAY.test(leave.start_date ?? "") || !ISO_DAY.test(leave.end_date ?? "")) {
      return { ok: false, error: "Dates du congé requises (du … au …). · تواريخ الإجازة مطلوبة" };
    }
    if (leave.end_date < leave.start_date) {
      return { ok: false, error: "La fin est avant le début. · تاريخ النهاية قبل البداية." };
    }
    const kinds = await loadHrListItems(supabase, [LEAVE_KIND_LIST]);
    if (!kinds.ok) return kinds;
    const options = leaveKindOptions(kinds.data);
    const chosen = options.find((item) => item.code === leave.kind);
    if (!chosen) return { ok: false, error: "Nature de congé inconnue. · طبيعة الإجازة غير معروفة." };
    if (!chosen.legend) {
      return { ok: false, error: "Ce type de congé n'a pas de code de présence. · هذا النوع بلا رمز حضور." };
    }
    const { data: legendRow, error: legendErr } = await supabase
      .from("ref_legendes")
      .select("code")
      .eq("code", chosen.legend)
      .eq("is_active", true)
      .maybeSingle();
    if (legendErr) return { ok: false, error: legendErr.message };
    if (!legendRow) {
      return { ok: false, error: `Code de présence « ${chosen.legend} » inconnu. · رمز الحضور غير معروف.` };
    }
    const nextDays = Number(String(leave.days ?? "").replace(",", ".")) || calendarDays(leave.start_date, leave.end_date);
    if (!(nextDays > 0)) return { ok: false, error: "Nombre de jours invalide. · عدد الأيام غير صالح." };
    const oldAnnual = isAnnualLeave(options, kind ?? "") ? (days ?? 0) : 0;
    if (isAnnualLeave(options, chosen.code) && !input.confirmBalance) {
      const balances = await listLeaveBalances({ employeeId: current.employee_id });
      if (!balances.ok) return balances;
      const balance = balances.data[0]?.balance;
      if (balance !== undefined && balance + oldAnnual < nextDays) {
        return { ok: true, data: { status: "balance", balance: balance + oldAnnual, days: nextDays } };
      }
    }
    const requestId = typeof payload.leave_request_id === "string" ? payload.leave_request_id : "";
    const { data: overlap, error: overlapErr } = await supabase
      .from("hr_leave_requests")
      .select("id, correspondence_id")
      .eq("employee_id", current.employee_id)
      .in("status", ["SUBMITTED", "APPROVED"])
      .lte("start_date", leave.end_date)
      .gte("end_date", leave.start_date)
      .limit(20);
    if (overlapErr) return { ok: false, error: overlapErr.message };
    if ((overlap ?? []).some((row) => row.id !== requestId && row.correspondence_id !== input.id)) {
      return { ok: false, error: "Chevauchement avec une autre demande. · تداخل مع طلب آخر" };
    }
    const { data: contracts, error: contractErr } = await supabase
      .from("hr_contracts")
      .select("status, start_date, end_date")
      .eq("employee_id", current.employee_id);
    if (contractErr) return { ok: false, error: contractErr.message };
    const covered = (contracts ?? []).some((row) =>
      coversWorkPeriod(
        {
          status: String(row.status),
          start_date: String(row.start_date),
          end_date: row.end_date ? String(row.end_date) : null,
        },
        leave.start_date,
        leave.end_date,
      ),
    );
    if (!covered) return { ok: false, error: NO_COVERING_CONTRACT };
    start = leave.start_date;
    end = leave.end_date;
    kind = chosen.code;
    days = nextDays;
    legend = chosen.legend;
    nextPayload.kind = kind;
    nextPayload.days = days;
    nextPayload.legend = legend;
  }

  const { data: saved, error } = await supabase
    .from("hr_correspondences")
    .update(leave ? { payload: nextPayload, start_date: start, end_date: end } : { payload: nextPayload })
    .eq("id", input.id)
    .select("id");
  if (error) return { ok: false, error: error.message };
  if (!saved?.length) return { ok: false, error: "Enregistrement refusé (droits)." };

  if (leave && kind && start && end && days != null) {
    const requestId = typeof payload.leave_request_id === "string" ? payload.leave_request_id : "";
    try {
      const service = createServiceClient();
      const patch = { kind, start_date: start, end_date: end, days };
      const byCorr = await service.from("hr_leave_requests").update(patch).eq("correspondence_id", input.id).select("id");
      if (byCorr.error) {
        return { ok: false, error: `Le titre est enregistré, mais la demande n'a pas suivi. ${byCorr.error.message}` };
      }
      if (!byCorr.data?.length && UUID.test(requestId)) {
        const byId = await service.from("hr_leave_requests").update(patch).eq("id", requestId).select("id");
        if (byId.error) {
          return { ok: false, error: `Le titre est enregistré, mais la demande n'a pas suivi. ${byId.error.message}` };
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "demande non mise à jour";
      return { ok: false, error: `Le titre est enregistré, mais la demande n'a pas suivi. ${message}` };
    }
    const months = new Set<string>();
    for (const day of [current.start_date, start]) {
      const iso = day ? String(day).slice(0, 10) : "";
      if (ISO_DAY.test(iso)) months.add(iso.slice(0, 7));
    }
    for (const month of months) {
      await signalPayrollInputChange(supabase, {
        source: "LEAVE",
        employeeId: current.employee_id,
        year: Number(month.slice(0, 4)),
        month: Number(month.slice(5, 7)),
      });
    }
    revalidatePath("/rh/conges");
    revalidatePath("/rh/presence");
    revalidatePath("/rh/paie");
  }

  revalidatePath("/rh/documents", "layout");
  return {
    ok: true,
    data: {
      status: "saved",
      titre,
      start_date: start,
      end_date: end,
      kind,
      days,
      legend,
      archive_url: null,
      archive_path: null,
      archive_error: null,
    },
  };
}

export type NewLeaveTitleResult =
  | { status: "balance"; balance: number; days: number }
  | { status: "submitted"; message: string }
  | { status: "created"; row: HrCorrespondenceRow; archive_error: string | null };

/**
 * « Nouveau titre de congé »: records the leave request, approves it (which numbers the title) and saves the
 * print fields. Without the right to approve, the request stays pending and the title comes with the approval.
 */
export async function createLeaveTitle(input: {
  request: { employee_id: string; kind: string; start_date: string; end_date: string; days?: string };
  fields: unknown;
  number?: string;
  confirmBalance?: boolean;
}): Promise<ActionResult<NewLeaveTitleResult>> {
  const checked = leaveTitleFieldsSchema.safeParse(input.fields);
  if (!checked.success) {
    return { ok: false, error: checked.error.issues[0]?.message ?? "Données invalides" };
  }
  const { employee_id, kind, start_date, end_date } = input.request;
  if (!UUID.test(employee_id ?? "")) return { ok: false, error: "Recherchez d'abord l'employé. · ابحث عن العامل" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start_date ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(end_date ?? "")) {
    return { ok: false, error: "Dates du congé requises (du … au …). · تواريخ الإجازة مطلوبة" };
  }
  const days = Number(String(input.request.days ?? "").replace(",", ".")) || calendarDays(start_date, end_date);
  const kinds = await loadHrListItems(await createClient(), [LEAVE_KIND_LIST]);
  if (!kinds.ok) return kinds;
  if (isAnnualLeave(leaveKindOptions(kinds.data), kind) && !input.confirmBalance) {
    const balances = await listLeaveBalances({ employeeId: employee_id });
    const balance = balances.ok ? balances.data[0]?.balance : undefined;
    if (balance !== undefined && balance < days) return { ok: true, data: { status: "balance", balance, days } };
  }
  const wanted = input.number?.trim() ?? "";
  if (wanted) {
    const existingNumber = await createClient().then((db) =>
      db.from("hr_correspondences").select("id").eq("number", wanted).maybeSingle(),
    );
    if (existingNumber.data) return { ok: false, error: "Numéro déjà utilisé. · هذا الرقم مستعمل مسبقاً" };
  }
  const created = await createLeaveRequest({ employee_id, kind, start_date, end_date, days: input.request.days || undefined });
  if (!created.ok) return created;
  const decided = await decideLeaveRequest({ id: created.data.id, status: "APPROVED" });
  if (!decided.ok || !decided.data.correspondence_id) {
    return {
      ok: true,
      data: {
        status: "submitted",
        message: `Demande de congé enregistrée, en attente d'approbation : le titre sera établi à l'approbation.${
          decided.ok ? "" : ` (${decided.error})`
        }`,
      },
    };
  }
  const corrId = decided.data.correspondence_id;
  if (wanted) {
    const renamed = await (await createClient()).from("hr_correspondences").update({ number: wanted }).eq("id", corrId);
    if (renamed.error) {
      return {
        ok: false,
        error: renamed.error.code === "23505" ? "Numéro déjà utilisé. · هذا الرقم مستعمل مسبقاً" : renamed.error.message,
      };
    }
  }
  const saved = await saveLeaveTitle({ id: corrId, fields: checked.data });
  const supabase = await createClient();
  const { data: row, error } = await supabase
    .from("hr_correspondences")
    .select(
      "id, employee_id, site_id, type_code, number, status_code, start_date, end_date, payload, created_at, created_by, employee:hr_employees ( matricule, last_name, first_name ), creator:sys_users!hr_correspondences_created_by_fkey ( full_name, email )",
    )
    .eq("id", corrId)
    .maybeSingle();
  if (error || !row) return { ok: false, error: error?.message ?? "Titre de congé introuvable après création." };
  return {
    ok: true,
    data: {
      status: "created",
      row: mapCorrespondenceRow(row),
      archive_error: saved.ok && saved.data.status === "saved" ? saved.data.archive_error : saved.ok ? null : saved.error,
    },
  };
}

const UNIQUE_VIOLATION = "23505";

export async function upsertHrCorrespondence(input: unknown): Promise<
  ActionResult<{
    id: string;
    number: string;
    site_id: string | null;
    archive_url: string | null;
    archive_error: string | null;
  }>
> {
  const parsed = hrCorrespondenceSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Données invalides" };
  }
  const p = parsed.data;
  const supabase = await createClient();

  let existing: {
    number: string;
    start_date: string | null;
    end_date: string | null;
    payload: Record<string, unknown> | null;
  } | null = null;
  if (p.id) {
    const { data, error } = await supabase
      .from("hr_correspondences")
      .select("number, start_date, end_date, payload")
      .eq("id", p.id)
      .maybeSingle();
    if (error) return { ok: false, error: error.message };
    if (!data) return { ok: false, error: "Document introuvable. · الوثيقة غير موجودة." };
    existing = data;
  }

  const isMission = p.type_code === "OM";
  let fields: MissionOrderFields | null = null;
  let siteId = p.site_id ?? null;
  let startDate = p.start_date;
  let endDate = p.end_date;

  let defaults: SheetDefaults = { hr_service: "", city_short: "" };
  if (isMission) {
    const company = await loadCompanyProfile(supabase);
    if (!company.ok) return company;
    defaults = company.data;
    const checked = missionOrderFieldsSchema.safeParse(p.payload ?? {});
    if (!checked.success) {
      return { ok: false, error: checked.error.issues[0]?.message ?? "Données de mission invalides" };
    }
    fields = checked.data;
    const actor = await getWorkspaceProfile();
    const issue = missionDateIssue(
      fields,
      todayIsoAlgiers(),
      existing ? { dateDepart: existing.start_date, dateRetour: existing.end_date } : null,
      { allowPast: actor?.isSuperAdmin === true },
    );
    if (issue) return { ok: false, error: issue.message };
    startDate = fields.dateDepart;
    endDate = fields.dateRetour;
    const covered = await coveringContractSite(supabase, p.employee_id, startDate ?? "", endDate ?? startDate ?? "");
    if (!covered) return { ok: false, error: NO_COVERING_CONTRACT };
    if (!siteId) siteId = covered;
  }

  const previous = (existing?.payload ?? {}) as Record<string, unknown>;
  let etabliPar = textField(previous, "etabli_par");
  if (!existing) {
    const profile = await getWorkspaceProfile();
    etabliPar = profile?.fullName || profile?.email || "";
  }
  const payload: Record<string, unknown> = {
    ...previous,
    ...(fields ? missionPayload(fields, defaults) : (p.payload ?? {})),
    ...(etabliPar ? { etabli_par: etabliPar } : {}),
  };
  const row = {
    employee_id: p.employee_id,
    site_id: siteId,
    type_code: p.type_code,
    status_code: p.status_code,
    start_date: startDate,
    end_date: endDate,
    payload,
  };

  let id = p.id ?? "";
  let number = existing?.number ?? "";
  if (p.id) {
    const { error } = await supabase.from("hr_correspondences").update(row).eq("id", p.id);
    if (error) return { ok: false, error: error.message };
  } else {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const manual = p.number?.trim() ?? "";
    for (let attempt = 0; attempt < 3 && !id; attempt += 1) {
      let next = manual;
      if (!manual) {
        const numbered = await supabase.rpc("hr_next_doc_number", { p_prefix: p.type_code });
        if (numbered.error || typeof numbered.data !== "string") {
          return { ok: false, error: numbered.error?.message ?? "Numérotation indisponible." };
        }
        next = numbered.data;
      }
      const { data, error } = await supabase
        .from("hr_correspondences")
        .insert({ ...row, number: next, created_by: user?.id ?? null })
        .select("id, number")
        .maybeSingle();
      if (error?.code === UNIQUE_VIOLATION) {
        if (manual) return { ok: false, error: "Numéro déjà utilisé. · هذا الرقم مستعمل مسبقاً" };
        continue;
      }
      if (error) return { ok: false, error: error.message };
      if (!data) return { ok: false, error: "Enregistrement refusé." };
      id = data.id;
      number = data.number;
    }
    if (!id) return { ok: false, error: "Numéro déjà attribué, réessayez." };
  }

  revalidate();
  return {
    ok: true,
    data: { id, number, site_id: siteId, archive_url: archiveUrlOf(previous), archive_error: null },
  };
}
