"use client";

import { getPayslipsBulletinPdf } from "@/lib/actions/hr-bulletin-register";

export const PDF_SHARE_FALLBACK =
  "Partage indisponible dans ce navigateur : le PDF a été téléchargé. · المشاركة غير متاحة في هذا المتصفح: تم تنزيل الملف.";

export function pdfFileFromBase64(filename: string, base64: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], filename, { type: "application/pdf" });
}

/** Downloads the file, or shares it when the browser can send a PDF. A refused share stays silent. */
export async function deliverPdfFile(file: File, mode: "download" | "share"): Promise<"downloaded" | "shared" | "cancelled"> {
  if (mode === "share" && typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "downloaded";
}

export async function fetchPayslipPdfFile(input: { slip_ids: string[]; year: number; month: number }) {
  const r = await getPayslipsBulletinPdf(input);
  if (!r.ok) return r;
  return { ok: true as const, data: { file: pdfFileFromBase64(r.data.filename, r.data.base64) } };
}
