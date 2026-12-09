"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import { upsertHrFile, type ActionResult } from "@/lib/actions/hr-documents";
import { HR_DOCS_BUCKET, hrFileHref } from "@/lib/hr/hr-file-url";
import { SIGNED_PDF_MAX_BYTES, signedDocumentType } from "@/lib/hr/signed-document";
import { archiveFolder } from "@/lib/pdf/print-archive";
import { createClient } from "@/lib/supabase/server";

const SIGNED_MIME = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;

const EXT: Record<(typeof SIGNED_MIME)[number], string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const stagedPath = z.string().regex(/^signed-pdf\/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/);

/** Signed upload slot. The scan is attached to the existing document only after this returns. */
export async function prepareSignedPdfUpload(input: unknown): Promise<ActionResult<{ path: string; token: string }>> {
  const parsed = z
    .object({
      correspondence_id: z.string().uuid(),
      mime: z.enum(SIGNED_MIME),
      size: z.number().int().positive().max(SIGNED_PDF_MAX_BYTES),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Choisissez un PDF ou une image (14 Mo maximum)." };
  if (!(await getWorkspaceProfile())) return { ok: false, error: "Session requise." };
  const supabase = await createClient();
  const { data: row, error } = await supabase
    .from("hr_correspondences")
    .select("id, type_code")
    .eq("id", parsed.data.correspondence_id)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!row || (row.type_code !== "OM" && row.type_code !== "LEAVE")) {
    return { ok: false, error: "Document introuvable." };
  }
  const path = `signed-pdf/${crypto.randomUUID()}.${EXT[parsed.data.mime]}`;
  const { data, error: slotError } = await supabase.storage.from(HR_DOCS_BUCKET).createSignedUploadUrl(path);
  if (slotError || !data) return { ok: false, error: slotError?.message ?? "Envoi refusé." };
  return { ok: true, data: { path, token: data.token } };
}

/** Moves the signed scan onto the original mission or leave created in the app. */
export async function attachSignedPdf(input: unknown): Promise<ActionResult<{ signed_url: string }>> {
  const parsed = z
    .object({
      correspondence_id: z.string().uuid(),
      path: stagedPath,
      file_name: z.string().trim().min(1).max(200),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Fichier invalide." };
  if (!(await getWorkspaceProfile())) return { ok: false, error: "Session requise." };
  const supabase = await createClient();
  const { data: row, error } = await supabase
    .from("hr_correspondences")
    .select("id, employee_id, type_code, number, payload")
    .eq("id", parsed.data.correspondence_id)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!row || (row.type_code !== "OM" && row.type_code !== "LEAVE")) {
    return { ok: false, error: "Document introuvable." };
  }

  const ext = parsed.data.path.split(".").pop();
  const folder = archiveFolder(row.employee_id);
  let path = `${folder}/SIG-${row.id.replace(/-/g, "")}.${ext}`;
  const moved = await supabase.storage.from(HR_DOCS_BUCKET).move(parsed.data.path, path);
  if (moved.error) path = parsed.data.path;
  const signedUrl = hrFileHref(path);
  const docType = signedDocumentType(row.id);
  const { data: existing, error: existingError } = await supabase
    .from("hr_employee_files")
    .select("id, storage_path")
    .eq("employee_id", row.employee_id)
    .eq("doc_type_code", docType)
    .maybeSingle();
  if (existingError) return { ok: false, error: existingError.message };

  const filed = await upsertHrFile({
    id: existing?.id,
    employee_id: row.employee_id,
    doc_type_code: docType,
    file_url: signedUrl,
    file_name: parsed.data.file_name,
    storage_path: path,
    notes: `PDF signé · ${row.type_code === "OM" ? "Ordre de mission" : "Titre de congé"} ${row.number}`,
  });
  if (!filed.ok) return filed;

  const payload = (row.payload ?? {}) as Record<string, unknown>;
  const previousPath = typeof payload.signed_path === "string" ? payload.signed_path : "";
  const { error: payErr } = await supabase
    .from("hr_correspondences")
    .update({ payload: { ...payload, signed_url: signedUrl, signed_path: path } })
    .eq("id", row.id);
  if (payErr) return { ok: false, error: payErr.message };
  if (previousPath && previousPath !== path) {
    await supabase.storage.from(HR_DOCS_BUCKET).remove([previousPath]);
  }
  if (existing?.storage_path && existing.storage_path !== path && existing.storage_path !== previousPath) {
    await supabase.storage.from(HR_DOCS_BUCKET).remove([existing.storage_path]);
  }

  revalidatePath("/rh/documents", "layout");
  return { ok: true, data: { signed_url: signedUrl } };
}
