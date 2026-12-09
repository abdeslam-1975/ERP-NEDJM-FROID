"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { listLeaveEmployees, type LeaveEmployee } from "@/lib/actions/hr-leave";
import { HR_DOCS_BUCKET, hrFileHref } from "@/lib/hr/hr-file-url";
import {
  MAIL_DIRECTIONS,
  MAIL_KINDS,
  MAIL_PARTIES,
  MAIL_STATUSES,
  type MailClient,
  type MailDirection,
  type MailKind,
  type MailParty,
  type MailRow,
  type MailStatus,
} from "@/lib/hr/mail";
import { createClient } from "@/lib/supabase/server";

type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const FILE_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"];

const schema = z.object({
  id: z.string().uuid().nullable(),
  direction: z.enum(MAIL_DIRECTIONS),
  registered_on: z.string().regex(DATE, "Date d'enregistrement invalide."),
  document_on: z.string().regex(DATE, "Date du document invalide."),
  party: z.string().trim().min(2, "Correspondant requis.").max(200),
  party_key: z.enum(MAIL_PARTIES),
  their_ref: z.string().trim().max(80).nullable(),
  subject: z.string().trim().min(4, "Objet : 4 caractères minimum.").max(300),
  kind: z.enum(MAIL_KINDS),
  employee_id: z.string().uuid().nullable(),
  client_id: z.string().uuid().nullable(),
  confidential: z.boolean(),
  reply_to: z.string().uuid().nullable(),
  status: z.enum(MAIL_STATUSES),
  notes: z.string().trim().max(2000).nullable(),
});

function dbError(message: string) {
  return /schema cache|does not exist/i.test(message)
    ? "Le registre n'est pas encore installé dans la base. Le courrier pourra être enregistré dès que la migration sera appliquée."
    : message;
}

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function day(value: string | null | undefined) {
  return String(value ?? "").slice(0, 10);
}

function folder(confidential: boolean) {
  return confidential ? "courrier-secret" : "courrier";
}

function extOf(type: string) {
  if (type === "application/pdf") return "pdf";
  if (type === "image/png") return "png";
  if (type === "image/webp") return "webp";
  if (type === "image/gif") return "gif";
  return "jpg";
}

function mapRow(row: {
  id: string;
  direction: string;
  number: string;
  registered_on: string;
  document_on: string;
  party: string;
  party_key: string;
  their_ref: string | null;
  subject: string;
  kind: string;
  employee_id: string | null;
  client_id: string | null;
  confidential: boolean;
  reply_to: string | null;
  status: string;
  storage_path: string | null;
  file_name: string | null;
  notes: string | null;
  employee: { matricule: string | null; last_name: string | null; first_name: string | null } | { matricule: string | null; last_name: string | null; first_name: string | null }[] | null;
  client: { nom_fr: string | null } | { nom_fr: string | null }[] | null;
  author: { full_name: string | null } | { full_name: string | null }[] | null;
}, numbers: Map<string, string>): MailRow {
  const employee = one(row.employee);
  const client = one(row.client);
  return {
    id: row.id,
    direction: row.direction as MailDirection,
    number: row.number,
    registered_on: day(row.registered_on),
    document_on: day(row.document_on),
    party: row.party,
    party_key: (MAIL_PARTIES as readonly string[]).includes(row.party_key) ? (row.party_key as MailParty) : "other",
    their_ref: row.their_ref,
    subject: row.subject,
    kind: row.kind as MailKind,
    employee_id: row.employee_id,
    employee_label: employee ? `${employee.matricule ?? ""} · ${employee.last_name ?? ""} ${employee.first_name ?? ""}`.trim() : null,
    client_id: row.client_id,
    client_label: client?.nom_fr ?? null,
    confidential: row.confidential,
    reply_to: row.reply_to,
    reply_number: row.reply_to ? numbers.get(row.reply_to) ?? null : null,
    status: row.status as MailStatus,
    file_href: row.storage_path ? hrFileHref(row.storage_path) : null,
    file_name: row.file_name,
    notes: row.notes,
    created_by_name: one(row.author)?.full_name ?? null,
  };
}

const COLUMNS = `id, direction, number, registered_on, document_on, party, party_key, their_ref, subject, kind,
  employee_id, client_id, confidential, reply_to, status, storage_path, file_name, notes,
  employee:hr_employees ( matricule, last_name, first_name ),
  client:ref_clients ( nom_fr ),
  author:sys_users!created_by ( full_name )`;

export async function listHrMail(): Promise<ActionResult<MailRow[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("hr_mail").select(COLUMNS).order("registered_on", { ascending: false }).limit(1000);
  if (error) {
    return { ok: false, error: dbError(error.message) };
  }
  const numbers = new Map((data ?? []).map((row) => [row.id as string, row.number as string]));
  return { ok: true, data: (data ?? []).map((row) => mapRow(row, numbers)) };
}

export async function listMailLookups(): Promise<ActionResult<{ employees: LeaveEmployee[]; clients: MailClient[] }>> {
  const [employees, supabase] = await Promise.all([listLeaveEmployees(), createClient()]);
  const clientsRes = await supabase.from("ref_clients").select("id, nom_fr").order("nom_fr").limit(500);
  return {
    ok: true,
    data: {
      employees: employees.ok ? employees.data : [],
      clients: clientsRes.error ? [] : (clientsRes.data ?? []).map((row) => ({ id: row.id, label: row.nom_fr ?? "Client" })),
    },
  };
}

function readForm(form: FormData) {
  const text = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" ? value.trim() : "";
  };
  const empty = (value: string) => (value ? value : null);
  return schema.safeParse({
    id: empty(text("id")),
    direction: text("direction"),
    registered_on: text("registered_on"),
    document_on: text("document_on"),
    party: text("party"),
    party_key: text("party_key"),
    their_ref: empty(text("their_ref")),
    subject: text("subject"),
    kind: text("kind"),
    employee_id: empty(text("employee_id")),
    client_id: empty(text("client_id")),
    confidential: text("confidential") === "true",
    reply_to: empty(text("reply_to")),
    status: text("status") || "REGISTERED",
    notes: empty(text("notes")),
  });
}

async function storeFile(
  supabase: Awaited<ReturnType<typeof createClient>>,
  id: string,
  confidential: boolean,
  file: File,
  previous: string | null,
) {
  if (file.size > 15 * 1024 * 1024) return { ok: false as const, error: "Fichier trop volumineux (15 Mo max)." };
  if (!FILE_TYPES.includes(file.type)) return { ok: false as const, error: "Formats : PDF, JPG, PNG, WEBP." };
  const path = `${folder(confidential)}/${id}.${extOf(file.type)}`;
  const { error } = await supabase.storage.from(HR_DOCS_BUCKET).upload(path, file, { contentType: file.type, upsert: true });
  if (error) return { ok: false as const, error: error.message };
  if (previous && previous !== path) await supabase.storage.from(HR_DOCS_BUCKET).remove([previous]);
  return { ok: true as const, path, name: file.name || path };
}

export async function saveHrMail(form: FormData): Promise<ActionResult<{ id: string }>> {
  const parsed = readForm(form);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Courrier incomplet." };
  const input = parsed.data;
  if (input.id && input.reply_to === input.id) return { ok: false, error: "Un courrier ne répond pas à lui-même." };
  const file = form.get("file");
  const upload = file instanceof File && file.size > 0 ? file : null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const payload = {
    direction: input.direction,
    registered_on: input.registered_on,
    document_on: input.document_on,
    party: input.party,
    party_key: input.party_key,
    their_ref: input.their_ref,
    subject: input.subject,
    kind: input.kind,
    employee_id: input.employee_id,
    client_id: input.client_id,
    confidential: input.confidential,
    reply_to: input.reply_to,
    status: input.status,
    notes: input.notes,
  };

  let id = input.id;
  let previousPath: string | null = null;
  if (id) {
    const existing = await supabase.from("hr_mail").select("id, storage_path, confidential").eq("id", id).maybeSingle();
    if (existing.error) return { ok: false, error: dbError(existing.error.message) };
    if (!existing.data) return { ok: false, error: "Courrier introuvable." };
    previousPath = existing.data.storage_path;
    const { error } = await supabase.from("hr_mail").update(payload).eq("id", id);
    if (error) return { ok: false, error: dbError(error.message) };
  } else {
    const { data, error } = await supabase
      .from("hr_mail")
      .insert({ ...payload, number: "E/000000/00", created_by: user?.id ?? null })
      .select("id")
      .single();
    if (error) return { ok: false, error: dbError(error.message) };
    id = data.id;
  }

  if (upload && id) {
    const stored = await storeFile(supabase, id, input.confidential, upload, previousPath);
    if (!stored.ok) return stored;
    const { error } = await supabase.from("hr_mail").update({ storage_path: stored.path, file_name: stored.name }).eq("id", id);
    if (error) return { ok: false, error: error.message };
  } else if (id && previousPath && previousPath.startsWith(input.confidential ? "courrier/" : "courrier-secret/")) {
    const next = `${folder(input.confidential)}/${previousPath.split("/").pop()}`;
    const moved = await supabase.storage.from(HR_DOCS_BUCKET).move(previousPath, next);
    if (!moved.error) {
      await supabase.from("hr_mail").update({ storage_path: next }).eq("id", id);
    }
  }

  revalidatePath("/rh/courrier");
  return { ok: true, data: { id: id! } };
}

export async function deleteHrMail(id: string): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Courrier introuvable." };
  const supabase = await createClient();
  const existing = await supabase.from("hr_mail").select("id, storage_path").eq("id", id).maybeSingle();
  if (existing.error) return { ok: false, error: dbError(existing.error.message) };
  if (!existing.data) return { ok: false, error: "Courrier introuvable." };
  const { error } = await supabase.from("hr_mail").delete().eq("id", id);
  if (error) {
    const linked = /foreign key|violates/i.test(error.message);
    return {
      ok: false,
      error: linked ? "Ce courrier est lié à une réponse. Retirez le lien avant de le supprimer." : error.message,
    };
  }
  if (existing.data.storage_path) await supabase.storage.from(HR_DOCS_BUCKET).remove([existing.data.storage_path]);
  revalidatePath("/rh/courrier");
  return { ok: true, data: undefined };
}
