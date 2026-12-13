"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  DM_BUCKET,
  DM_MAX_BODY,
  DM_MAX_BYTES,
  DM_PAGE,
  extensionFor,
  safeFileName,
  sniffMime,
  type DmMessage,
  type DmPerson,
  type DmPulse,
  type DmThread,
} from "@/lib/hr/messagerie";

type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

const uuid = z.string().uuid();

function dbError(message: string) {
  if (/schema cache|does not exist|could not find the function/i.test(message)) {
    return "La messagerie n'est pas encore installée dans la base. Elle sera disponible dès que la migration sera appliquée.";
  }
  return message.replace(/^.*error:\s*/i, "");
}

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, userId: user?.id ?? null };
}

export async function currentMessagerieUser(): Promise<ActionResult<{ id: string }>> {
  const { userId } = await session();
  if (!userId) return { ok: false, error: "Session expirée." };
  return { ok: true, data: { id: userId } };
}

export async function listMessagerieDirectory(): Promise<ActionResult<DmPerson[]>> {
  const { supabase, userId } = await session();
  if (!userId) return { ok: false, error: "Session expirée." };
  const { data, error } = await supabase.rpc("hr_dm_directory");
  if (error) return { ok: false, error: dbError(error.message) };
  return { ok: true, data: (data ?? []) as DmPerson[] };
}

export async function listMessagerieThreads(): Promise<ActionResult<DmThread[]>> {
  const { supabase, userId } = await session();
  if (!userId) return { ok: false, error: "Session expirée." };
  const { data, error } = await supabase.rpc("hr_dm_list_threads");
  if (error) return { ok: false, error: dbError(error.message) };
  return { ok: true, data: (data ?? []) as DmThread[] };
}

export async function openMessagerieThread(peerId: string): Promise<ActionResult<{ id: string }>> {
  if (!uuid.safeParse(peerId).success) return { ok: false, error: "Compte introuvable." };
  const { supabase, userId } = await session();
  if (!userId) return { ok: false, error: "Session expirée." };
  const { data, error } = await supabase.rpc("hr_dm_open", { p_peer: peerId });
  if (error) return { ok: false, error: dbError(error.message) };
  if (typeof data !== "string") return { ok: false, error: "Conversation introuvable." };
  return { ok: true, data: { id: data } };
}

export async function listMessagerieMessages(
  threadId: string,
  before?: { at: string; id: string } | null,
): Promise<ActionResult<DmMessage[]>> {
  if (!uuid.safeParse(threadId).success) return { ok: false, error: "Conversation introuvable." };
  const { supabase, userId } = await session();
  if (!userId) return { ok: false, error: "Session expirée." };
  const { data, error } = await supabase.rpc("hr_dm_list_messages", {
    p_thread: threadId,
    p_before: before?.at ?? null,
    p_before_id: before?.id ?? null,
    p_limit: DM_PAGE,
  });
  if (error) return { ok: false, error: dbError(error.message) };
  return { ok: true, data: (data ?? []) as DmMessage[] };
}

export async function markMessagerieRead(threadId: string): Promise<ActionResult> {
  if (!uuid.safeParse(threadId).success) return { ok: false, error: "Conversation introuvable." };
  const { supabase, userId } = await session();
  if (!userId) return { ok: false, error: "Session expirée." };
  const { error } = await supabase.rpc("hr_dm_mark_read", { p_thread: threadId });
  if (error) return { ok: false, error: dbError(error.message) };
  return { ok: true, data: undefined };
}

export async function pulseMessagerie(): Promise<ActionResult<DmPulse>> {
  const { supabase, userId } = await session();
  if (!userId) return { ok: false, error: "Session expirée." };
  const { data, error } = await supabase.rpc("hr_dm_pulse");
  if (error) return { ok: false, error: dbError(error.message) };
  const pulse = (data ?? { unread: 0, latest: null }) as DmPulse;
  return { ok: true, data: { unread: Number(pulse.unread) || 0, latest: pulse.latest ?? null } };
}

export async function sendMessagerieMessage(form: FormData): Promise<ActionResult<{ id: string }>> {
  const threadId = String(form.get("threadId") ?? "");
  const body = String(form.get("body") ?? "").trim();
  if (!uuid.safeParse(threadId).success) return { ok: false, error: "Conversation introuvable." };
  if (body.length > DM_MAX_BODY) return { ok: false, error: "Message trop long (4000 caractères)." };

  const file = form.get("file");
  const upload = file instanceof File && file.size > 0 ? file : null;
  if (!body && !upload) return { ok: false, error: "Écrivez un message ou joignez un fichier." };
  if (upload && upload.size > DM_MAX_BYTES) return { ok: false, error: "Fichier trop volumineux (10 Mo max)." };

  const { supabase, userId } = await session();
  if (!userId) return { ok: false, error: "Session expirée." };

  const id = randomUUID();
  let path: string | null = null;
  let name: string | null = null;
  let mime: string | null = null;
  let size: number | null = null;

  if (upload) {
    const bytes = new Uint8Array(await upload.arrayBuffer());
    const detected = sniffMime(bytes);
    if (!detected) return { ok: false, error: "Formats acceptés : PDF, JPG, PNG, WEBP, GIF." };
    path = `${threadId}/${id}.${extensionFor(detected)}`;
    name = safeFileName(upload.name || "", detected);
    mime = detected;
    size = upload.size;
    const stored = await supabase.storage.from(DM_BUCKET).upload(path, bytes, { contentType: detected, upsert: false });
    if (stored.error) return { ok: false, error: dbError(stored.error.message) };
  }

  const { data, error } = await supabase.rpc("hr_dm_send", {
    p_id: id,
    p_thread: threadId,
    p_body: body,
    p_path: path,
    p_name: name,
    p_mime: mime,
    p_size: size,
  });
  if (error) {
    if (path) await supabase.storage.from(DM_BUCKET).remove([path]);
    return { ok: false, error: dbError(error.message) };
  }
  return { ok: true, data: { id: typeof data === "string" ? data : id } };
}
