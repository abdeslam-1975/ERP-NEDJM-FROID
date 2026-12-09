"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import { createClient } from "@/lib/supabase/server";
import { LEGAL_DOC_MAX_BYTES, LEGAL_DOC_MIME } from "@/lib/rules/legal-documents";
import { instructionError, parseCharterDesk, type CharterDesk } from "@/lib/rules/establishment-charter";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

const EXT: Record<(typeof LEGAL_DOC_MIME)[number], string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const BUCKET = "establishment-charter";

function revalidateCharter() {
  revalidatePath("/rh/legal/cadre");
}

export async function getCharterDesk(): Promise<ActionResult<CharterDesk>> {
  const ws = await getWorkspaceProfile();
  if (!ws) return { ok: false, error: "Session requise. · يلزم تسجيل الدخول." };
  const supabase = await createClient();
  const [list, write] = await Promise.all([
    supabase.rpc("hr_charter_list"),
    supabase.rpc("hr_charter_can_write"),
  ]);
  if (list.error) return { ok: false, error: list.error.message };
  return { ok: true, data: parseCharterDesk(list.data, ws.isSuperAdmin || write.data === true) };
}

const prepareSchema = z.object({
  mime: z.enum(LEGAL_DOC_MIME, "Format non accepté (PDF, JPEG, PNG ou WebP)."),
  size: z.number().int().positive().max(LEGAL_DOC_MAX_BYTES, "Fichier trop volumineux (25 Mo maximum)."),
});

export async function prepareCharterUpload(input: unknown): Promise<ActionResult<{ path: string; token: string }>> {
  const parsed = prepareSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Fichier invalide." };
  const supabase = await createClient();
  const path = `${crypto.randomUUID()}/${crypto.randomUUID()}.${EXT[parsed.data.mime]}`;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { ok: false, error: error?.message ?? "Envoi refusé." };
  return { ok: true, data: { path, token: data.token } };
}

const registerSchema = z.object({
  path: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/i, "Chemin de fichier invalide."),
  file_name: z.string().trim().min(1).max(200),
  mime: z.enum(LEGAL_DOC_MIME),
});

async function registerCharterFile(input: unknown, rpc: "hr_charter_register_reglement" | "hr_charter_register_convention"): Promise<ActionResult<{ id: string }>> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Données invalides." };
  const p = parsed.data;
  if (!p.path.toLowerCase().endsWith(`.${EXT[p.mime]}`)) return { ok: false, error: "Le type du fichier ne correspond pas." };
  const supabase = await createClient();
  const { data: blob, error: dlErr } = await supabase.storage.from(BUCKET).download(p.path);
  if (dlErr || !blob) return { ok: false, error: "Fichier non reçu : réessayez l'envoi." };
  const bytes = Buffer.from(await blob.arrayBuffer());
  if (bytes.byteLength > LEGAL_DOC_MAX_BYTES) return { ok: false, error: "Fichier trop volumineux (25 Mo maximum)." };
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const { data, error } = await supabase.rpc(rpc, {
    p_path: p.path,
    p_name: p.file_name,
    p_mime: p.mime,
    p_size: bytes.byteLength,
    p_sha256: sha256,
  });
  revalidateCharter();
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: { id: String(data) } };
}

export async function registerCharterReglement(input: unknown) {
  return registerCharterFile(input, "hr_charter_register_reglement");
}

export async function registerCharterConvention(input: unknown) {
  return registerCharterFile(input, "hr_charter_register_convention");
}

export async function addCharterInstruction(input: { title: string; body: string }): Promise<ActionResult<{ id: string }>> {
  const errorText = instructionError(input.title ?? "", input.body ?? "");
  if (errorText) return { ok: false, error: errorText };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hr_charter_add_instruction", {
    p_title: input.title.trim(),
    p_body: input.body.trim(),
  });
  revalidateCharter();
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: { id: String(data) } };
}

export async function withdrawCharterInstruction(id: string): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Instruction invalide." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("hr_charter_withdraw_instruction", { p_id: id });
  revalidateCharter();
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

export async function getCharterFileUrl(id: string): Promise<ActionResult<{ url: string }>> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Document invalide." };
  const supabase = await createClient();
  const { data: path, error } = await supabase.rpc("hr_charter_file_path", { p_id: id });
  if (error || typeof path !== "string") return { ok: false, error: error?.message ?? "Règlement introuvable." };
  const { data, error: urlErr } = await supabase.storage.from(BUCKET).createSignedUrl(path, 120);
  if (urlErr || !data) return { ok: false, error: urlErr?.message ?? "Lien indisponible." };
  return { ok: true, data: { url: data.signedUrl } };
}
