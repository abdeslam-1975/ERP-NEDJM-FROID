"use client";

import { useEffect, useState, useTransition } from "react";
import { createClient } from "@supabase/supabase-js";
import { ScanText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RhAlert, RhModal } from "@/components/rh/rh-ui";
import { prepareContractPdfUpload, readContractPdf } from "@/lib/actions/hr-contract-pdf";
import {
  blankContractPdfRead,
  CONTRACT_PDF_MAX_BYTES,
  CONTRACT_PDF_MIME,
  type ContractPdfMime,
  type ContractPdfRead,
} from "@/lib/hr/contract-pdf";
import { HR_DOCS_BUCKET, hrFileHref } from "@/lib/hr/hr-file-url";

export type ContractPdfScan = { path: string; file_name: string; read: ContractPdfRead; unread?: string };

function storage() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage.from(HR_DOCS_BUCKET);
}

function mimeOf(file: File): ContractPdfMime | null {
  const type = file.type || (/\.pdf$/i.test(file.name) ? "application/pdf" : "");
  return (CONTRACT_PDF_MIME as readonly string[]).includes(type) ? (type as ContractPdfMime) : null;
}

/** The uploaded pages themselves. A direct frame is refused by the site, so the bytes are shown locally. */
export function OriginalContractView({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let objectUrl = "";
    setUrl(null);
    setError(null);
    fetch(hrFileHref(path))
      .then(async (response) => {
        if (!response.ok) throw new Error("Fichier introuvable.");
        const type = response.headers.get("content-type")?.split(";")[0]?.trim() || "application/pdf";
        objectUrl = URL.createObjectURL(new Blob([await response.arrayBuffer()], { type }));
        if (!cancelled) setUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setError("Le fichier importé n'a pas pu s'afficher.");
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);

  if (error) return <p className="p-6 text-center text-sm text-foreground/60">{error}</p>;
  if (!url) return <p className="p-6 text-center text-sm text-foreground/60">Chargement du fichier…</p>;
  return <iframe title="Document importé" src={url} className="h-full w-full rounded-lg bg-white shadow-md ring-1 ring-black/5" />;
}

export function ContractPdfDialog({ onClose, onRead }: { onClose: () => void; onRead: (scan: ContractPdfScan) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState("");
  const [pending, start] = useTransition();

  function read() {
    if (!file) return;
    const mime = mimeOf(file);
    if (!mime) return setError("Choisissez un PDF ou une image (JPG, PNG, WEBP).");
    if (file.size > CONTRACT_PDF_MAX_BYTES) return setError("Fichier supérieur à 14 Mo.");
    setError(null);
    start(async () => {
      let uploaded: { path: string } | null = null;
      try {
        setStage("Envoi du fichier…");
        const slot = await prepareContractPdfUpload({ mime, size: file.size });
        if (!slot.ok) {
          setError(slot.error);
          return;
        }
        const up = await storage().uploadToSignedUrl(slot.data.path, slot.data.token, file, { contentType: mime });
        if (up.error) {
          setError(up.error.message);
          return;
        }
        uploaded = { path: slot.data.path };
        setStage("Lecture du contrat…");
        const result = await readContractPdf({ path: slot.data.path, file_name: file.name });
        if (!result.ok) {
          onRead({
            path: slot.data.path,
            file_name: file.name,
            read: blankContractPdfRead(),
            unread: result.error,
          });
          return;
        }
        onRead({ path: slot.data.path, file_name: file.name, read: result.data });
      } catch (err) {
        const detail = err instanceof Error ? err.message.trim() : "";
        const message =
          !detail || /unexpected response|failed to fetch|network error|load failed|timed? ?out/i.test(detail)
            ? "La lecture a été interrompue. Le formulaire s'ouvre pour une saisie manuelle, et le fichier reste joint. · انقطعت القراءة. تُفتح الاستمارة للملء اليدوي ويبقى الملف مرفقاً."
            : detail;
        if (uploaded) {
          onRead({ path: uploaded.path, file_name: file.name, read: blankContractPdfRead(), unread: message });
          return;
        }
        setError(message);
      }
    });
  }

  return (
    <RhModal
      title="Importer un contrat PDF · استيراد عقد PDF"
      subtitle="Contrat signé scanné (PDF ou photo). L'IA remplit la fiche contrat ; vous vérifiez avant d'enregistrer."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button disabled={!file || pending} onClick={read}>
            <ScanText aria-hidden />
            {pending ? "Lecture…" : "Lire le contrat"}
          </Button>
        </>
      }
    >
      <div className="space-y-4 p-2">
        {error ? <RhAlert tone="danger">{error}</RhAlert> : null}
        {pending ? <RhAlert tone="info">{stage}</RhAlert> : null}
        <label className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border bg-surface px-6 py-14 text-center transition hover:border-brand/60 hover:bg-brand/[0.03]">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-muted text-brand">
            <ScanText className="h-7 w-7" strokeWidth={1.6} aria-hidden />
          </span>
          <span className="text-base font-semibold text-foreground">{file ? file.name : "Choisir le contrat"}</span>
          <span className="max-w-xl text-sm text-foreground/55">
            Une seule personne par fichier. Le fichier original est ensuite archivé avec le contrat.
          </span>
          <input
            type="file"
            accept=".pdf,application/pdf,image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={pending}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
      </div>
    </RhModal>
  );
}
