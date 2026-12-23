"use client";

import { createClient } from "@supabase/supabase-js";
import { prepareFinanceCourrierScanUpload } from "@/lib/actions/finance-courrier";
import { BANQUE_DOCS_BUCKET } from "@/lib/banque/documents";
import { isFinanceCourrierScanFile } from "@/lib/banque/finance-courrier";

const MAX_BYTES = 8 * 1024 * 1024;

export async function uploadFinanceCourrierScan(file: File): Promise<{ ref: string; name: string }> {
  if (file.size > MAX_BYTES) throw new Error("Fichier trop volumineux (max 8 Mo).");
  if (!isFinanceCourrierScanFile(file.name, file.type || "")) throw new Error("PDF ou image uniquement.");
  const prepared = await prepareFinanceCourrierScanUpload({
    file_name: file.name,
    mime: file.type || "application/octet-stream",
    size: file.size,
  });
  if (!prepared.ok) throw new Error(prepared.error);

  const storage = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  ).storage.from(BANQUE_DOCS_BUCKET);

  const { error } = await storage.uploadToSignedUrl(prepared.data.path, prepared.data.token, file, {
    contentType: file.type || "application/octet-stream",
  });
  if (error) throw new Error(`Envoi scan impossible : ${error.message}`);
  return { ref: prepared.data.ref, name: file.name };
}
