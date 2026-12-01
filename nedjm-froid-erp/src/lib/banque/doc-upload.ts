"use client";

import { createClient } from "@supabase/supabase-js";
import { prepareBanqueDocUpload } from "@/lib/actions/banque";
import {
  BANQUE_DOCS_BUCKET,
  type BanqueDocKind,
} from "@/lib/banque/documents";

const MAX_BYTES = 8 * 1024 * 1024;

export async function uploadBanqueOpDocument(params: {
  accountId: string;
  kind: BanqueDocKind;
  file: File;
}): Promise<string> {
  if (params.file.size > MAX_BYTES) {
    throw new Error(`Fichier trop volumineux (max 8 Mo) — ${params.kind.toUpperCase()}.`);
  }
  const prepared = await prepareBanqueDocUpload({
    account_id: params.accountId,
    kind: params.kind,
    file_name: params.file.name,
    mime: params.file.type || "application/octet-stream",
    size: params.file.size,
  });
  if (!prepared.ok) throw new Error(prepared.error);

  const storage = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  ).storage.from(BANQUE_DOCS_BUCKET);

  const { error } = await storage.uploadToSignedUrl(
    prepared.data.path,
    prepared.data.token,
    params.file,
    { contentType: params.file.type || "application/octet-stream" },
  );
  if (error) {
    throw new Error(`Envoi ${params.kind.toUpperCase()} impossible : ${error.message}`);
  }
  return prepared.data.ref;
}

/** New file → Storage ref; otherwise keep existing URL/ref. */
export async function resolveBanqueDocUrl(params: {
  accountId: string;
  kind: BanqueDocKind;
  file: File | null;
  existing: string | null | undefined;
}): Promise<string | null> {
  if (params.file) {
    return uploadBanqueOpDocument({
      accountId: params.accountId,
      kind: params.kind,
      file: params.file,
    });
  }
  const existing = String(params.existing ?? "").trim();
  return existing || null;
}
