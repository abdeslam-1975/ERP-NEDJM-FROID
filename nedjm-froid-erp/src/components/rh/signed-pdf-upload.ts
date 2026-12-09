"use client";

import { createClient } from "@supabase/supabase-js";
import { attachSignedPdf, prepareSignedPdfUpload } from "@/lib/actions/hr-signed-pdf";
import { HR_DOCS_BUCKET } from "@/lib/hr/hr-file-url";
import { SIGNED_PDF_MAX_BYTES } from "@/lib/hr/signed-document";

const MIME = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
type SignedMime = (typeof MIME)[number];

function storage() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage.from(HR_DOCS_BUCKET);
}

function mimeOf(file: File): SignedMime | null {
  const type = file.type || (/\.pdf$/i.test(file.name) ? "application/pdf" : "");
  return (MIME as readonly string[]).includes(type) ? (type as SignedMime) : null;
}

/** Uploads the signed paper and attaches it to the document already created in the app. */
export async function uploadSignedPdf(correspondenceId: string, file: File): Promise<{ ok: true; signed_url: string } | { ok: false; error: string }> {
  const mime = mimeOf(file);
  if (!mime) return { ok: false, error: "Choisissez un PDF ou une image (JPG, PNG, WEBP)." };
  if (file.size > SIGNED_PDF_MAX_BYTES) return { ok: false, error: "Fichier supérieur à 14 Mo." };
  const slot = await prepareSignedPdfUpload({ correspondence_id: correspondenceId, mime, size: file.size });
  if (!slot.ok) return slot;
  const uploaded = await storage().uploadToSignedUrl(slot.data.path, slot.data.token, file, { contentType: mime });
  if (uploaded.error) return { ok: false, error: uploaded.error.message };
  const attached = await attachSignedPdf({
    correspondence_id: correspondenceId,
    path: slot.data.path,
    file_name: file.name,
  });
  if (!attached.ok) return attached;
  return { ok: true, signed_url: attached.data.signed_url };
}
