"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { CatalogItem } from "@/lib/actions/hr-catalogs";
import {
  deleteHrEmployeeDocument,
  listHrFilesForEmployee,
  uploadHrEmployeeDocument,
  type HrFileRow,
} from "@/lib/actions/hr-documents";
import { Button } from "@/components/ui/button";
import { useDeleteConfirm } from "@/components/rh/delete-confirm";
import { RhAlert, rhInput } from "@/components/rh/rh-ui";
import { sanitizeOcrSuggestion } from "@/lib/hr/ocr/extractors";
import {
  isOcrDocProfile,
  type OcrDocProfile,
  type OcrFieldSuggestion,
} from "@/lib/hr/ocr/types";
import {
  isDocumentRequiredForSave,
  isEmployeeUploadDocument,
  orderEmployeeUploadDocuments,
} from "@/lib/hr/required-documents";

function isOcrEnabled(item: CatalogItem): boolean {
  return (
    isOcrDocProfile(item.code) &&
    (item.extra?.ocr_enabled === true || item.extra?.upload_slot === true)
  );
}

type DoneDoc = {
  id?: string;
  code: string;
  label: string;
  file_url?: string | null;
  file_name?: string | null;
};

export function EmployeeDocumentsUpload({
  employeeId,
  catalogs,
  onApplySuggestions,
}: {
  employeeId: string | undefined;
  catalogs: CatalogItem[];
  onApplySuggestions: (fields: Record<string, string>) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<HrFileRow[]>([]);
  /** Suivi local immédiat (même avant reload serveur). */
  const [doneDocs, setDoneDocs] = useState<DoneDoc[]>([]);
  const [selectedCode, setSelectedCode] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [suggestions, setSuggestions] = useState<OcrFieldSuggestion[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [ocrProfile, setOcrProfile] = useState<OcrDocProfile | null>(null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState(false);
  const confirmDelete = useDeleteConfirm();

  const slots = useMemo(
    () =>
      orderEmployeeUploadDocuments(
        catalogs.filter(
          (c) => c.kind === "document_type" && c.is_active && isEmployeeUploadDocument(c),
        ),
      ),
    [catalogs],
  );

  const doneByCode = useMemo(() => {
    const map = new Map<string, DoneDoc>();
    const ordered = (employeeId ? files : []).slice().sort((a, b) => (a.created_at || "").localeCompare(b.created_at || ""));
    for (const f of ordered) {
      const slot = slots.find((s) => s.code === f.doc_type_code);
      map.set(f.doc_type_code, {
        id: f.id,
        code: f.doc_type_code,
        label: slot?.label_fr ?? f.doc_type_code,
        file_url: f.file_url,
        file_name: f.file_name,
      });
    }
    for (const d of doneDocs) {
      if (!map.has(d.code)) map.set(d.code, d);
      else {
        const cur = map.get(d.code)!;
        map.set(d.code, {
          ...cur,
          id: cur.id || d.id,
          file_url: cur.file_url || d.file_url,
          file_name: cur.file_name || d.file_name,
        });
      }
    }
    return map;
  }, [employeeId, files, doneDocs, slots]);

  const completedList = slots
    .filter((s) => doneByCode.has(s.code))
    .map((s) => doneByCode.get(s.code)!);

  const selectedSlot = slots.find((s) => s.code === selectedCode);
  const selectedNeedsOcr = selectedSlot ? isOcrEnabled(selectedSlot) : false;

  function markDone(doc: DoneDoc) {
    setDoneDocs((prev) => {
      const rest = prev.filter((d) => d.code !== doc.code);
      return [...rest, doc];
    });
    setSelectedCode("");
    setMenuOpen(false);
  }

  async function removeDocument(doc: DoneDoc) {
    const ok = await confirmDelete({
      message: `Retirer « ${doc.label} » ? Vous pourrez importer un autre fichier.`,
      confirmLabel: "Retirer",
    });
    if (!ok) return;
    setError(null);
    if (!doc.id) {
      setDoneDocs((prev) => prev.filter((item) => item.code !== doc.code));
      return;
    }
    setBusy(true);
    try {
      const result = await deleteHrEmployeeDocument(doc.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setFiles((prev) => prev.filter((file) => file.id !== doc.id));
      setDoneDocs((prev) => prev.filter((item) => item.code !== doc.code));
    } finally {
      setBusy(false);
    }
  }

  function syncFromServer(rows: HrFileRow[]) {
    setFiles(rows);
    setDoneDocs((prev) =>
      prev.filter((d) => !rows.some((r) => r.doc_type_code === d.code)),
    );
  }

  useEffect(() => {
    if (!employeeId) return;
    let cancelled = false;
    void (async () => {
      const result = await listHrFilesForEmployee(employeeId);
      if (cancelled) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      syncFromServer(result.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [employeeId]);

  function resetOcrUi() {
    setSuggestions([]);
    setSelected({});
    setEdited({});
    setPendingFile(null);
    setOcrProfile(null);
    setProgress(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function uploadFile(docType: string, file: File): Promise<HrFileRow | "cancel" | null> {
    if (!employeeId) {
      setError("Enregistrez d'abord la fiche, puis importez le document.");
      return null;
    }
    const previous = files.filter((item) => item.doc_type_code === docType);
    const label = slots.find((slot) => slot.code === docType)?.label_fr || docType;
    if (previous.length) {
      const ok = await confirmDelete({
        title: "Confirmer le remplacement",
        message: `${label} est déjà archivé. Remplacer le fichier ? L'ancien sera supprimé.`,
        confirmLabel: "Remplacer",
      });
      if (!ok) return "cancel";
    }
    const data = new FormData();
    data.set("file", file);
    data.set("employee_id", employeeId);
    data.set("doc_type_code", docType);
    const result = await uploadHrEmployeeDocument(data);
    if (!result.ok) {
      setError(result.error);
      return null;
    }
    setFiles((prev) => [result.data, ...prev.filter((item) => item.id !== result.data.id)]);
    return result.data;
  }

  async function handlePickedFile(file: File | null) {
    if (!file || !selectedCode) return;
    setError(null);
    const label = selectedSlot?.label_fr ?? selectedCode;

    if (selectedNeedsOcr && isOcrDocProfile(selectedCode)) {
      setPendingFile(file);
      setOcrProfile(selectedCode);
      setSuggestions([]);
      setBusy(true);
      setProgress(0);
      try {
        const { runDocumentOcr } = await import("@/lib/hr/ocr/run-ocr");
        const result = await runDocumentOcr(file, selectedCode, setProgress);
        setSuggestions(result.suggestions);
        if (result.notice) setError(result.notice);
        const sel: Record<string, boolean> = {};
        const ed: Record<string, string> = {};
        for (const s of result.suggestions) {
          sel[s.code] = true;
          ed[s.code] = sanitizeOcrSuggestion(s.code, s.value);
        }
        setSelected(sel);
        setEdited(ed);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Échec OCR.");
        setPendingFile(null);
        setOcrProfile(null);
      } finally {
        setBusy(false);
        setProgress(null);
      }
      return;
    }

    // Document sans OCR : téléversement direct → ✓ sous la liste
    setBusy(true);
    try {
      if (!employeeId) {
        // Pas encore de fiche : marquer localement pour le suivi UI
        markDone({ code: selectedCode, label, file_name: file.name });
        setError("Document noté. Enregistrez la fiche pour l'archiver définitivement.");
        return;
      }
      const row = await uploadFile(selectedCode, file);
      if (!row || row === "cancel") return;
      markDone({
        id: row.id,
        code: row.doc_type_code,
        label,
        file_url: row.file_url,
        file_name: row.file_name,
      });
    } finally {
      setBusy(false);
    }
  }

  function confirmOcrAndArchive() {
    if (!ocrProfile || !pendingFile) {
      setError("Choisissez d'abord un fichier.");
      return;
    }
    const label = slots.find((s) => s.code === ocrProfile)?.label_fr ?? ocrProfile;

    const patch: Record<string, string> = {};
    for (const s of suggestions) {
      if (!selected[s.code]) continue;
      const v = sanitizeOcrSuggestion(s.code, edited[s.code] ?? s.value);
      if (v) patch[s.code] = v;
    }
    if (Object.keys(patch).length) onApplySuggestions(patch);

    start(async () => {
      if (employeeId) {
        const row = await uploadFile(ocrProfile, pendingFile);
        if (row === "cancel") {
          resetOcrUi();
          return;
        }
        if (row) {
          markDone({
            id: row.id,
            code: row.doc_type_code,
            label,
            file_url: row.file_url,
            file_name: row.file_name,
          });
        } else {
          markDone({ code: ocrProfile, label, file_name: pendingFile.name });
        }
      } else {
        markDone({ code: ocrProfile, label, file_name: pendingFile.name });
        setError("Champs appliqués. Enregistrez la fiche pour archiver le fichier.");
      }
      resetOcrUi();
    });
  }

  return (
    <div className="rounded-lg border border-border/60 bg-surface px-2.5 py-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-[14rem] flex-1 text-[11px] font-semibold text-foreground/70">
          Type de document
          <div className="mt-0.5">
            <button
              type="button"
              className={`${rhInput} flex h-9 w-full items-center justify-between px-2 text-left text-sm font-normal ${
                selectedSlot && doneByCode.has(selectedSlot.code) ? "bg-emerald-100 font-semibold text-emerald-950" : ""
              }`}
              disabled={busy || pending || !!ocrProfile}
              aria-expanded={menuOpen}
              aria-haspopup="listbox"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span className="truncate">
                {selectedSlot
                  ? `${selectedSlot.label_fr}${doneByCode.has(selectedSlot.code) ? " — déjà archivé" : ""}${isDocumentRequiredForSave(selectedSlot) ? " *" : ""}`
                  : "— Choisir un document —"}
              </span>
              <span aria-hidden className="text-foreground/40">▾</span>
            </button>
            {menuOpen ? (
              <ul
                role="listbox"
                aria-label="Type de document"
                className="mt-1 max-h-64 overflow-y-auto rounded-lg border border-border bg-surface py-1 shadow-lg"
              >
                {slots.map((slot) => {
                  const done = doneByCode.has(slot.code);
                  const required = isDocumentRequiredForSave(slot);
                  return (
                    <li key={slot.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={slot.code === selectedCode}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-sm ${
                          done
                            ? "bg-emerald-100 font-semibold text-emerald-950"
                            : slot.code === selectedCode
                              ? "bg-foreground/10"
                              : "hover:bg-foreground/5"
                        }`}
                        onClick={() => {
                          setSelectedCode(slot.code);
                          setError(null);
                          setMenuOpen(false);
                        }}
                      >
                        <span className="truncate">
                          {slot.label_fr}
                          {required ? " *" : ""}
                        </span>
                        {done ? <span className="shrink-0 text-[11px]">déjà archivé</span> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        </label>
        <input
          ref={fileRef}
          type="file"
          accept={
            selectedNeedsOcr
              ? "image/jpeg,image/png,image/webp"
              : "application/pdf,image/jpeg,image/png,image/webp,image/gif"
          }
          className="hidden"
          disabled={busy || pending || !selectedCode || !!ocrProfile}
          onChange={(e) => {
            void handlePickedFile(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="secondary"
          className="h-9 px-3 text-xs"
          disabled={busy || pending || !selectedCode || !!ocrProfile}
          onClick={() => fileRef.current?.click()}
        >
          {busy
            ? progress != null
              ? `${progress}%`
              : "…"
            : "Importer"}
        </Button>
        {selectedSlot && doneByCode.has(selectedSlot.code) ? (
          <Button
            type="button"
            variant="ghost"
            className="h-9 px-3 text-xs text-alert-critical"
            disabled={busy || pending || !!ocrProfile}
            onClick={() => {
              const doc = doneByCode.get(selectedSlot.code);
              if (doc) void removeDocument(doc);
            }}
          >
            Retirer
          </Button>
        ) : null}
      </div>

      {/* Liste des documents traités — sous la liste déroulante, avec ✓ */}
      {completedList.length > 0 ? (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {completedList.map((doc) => (
            <li
              key={doc.code}
              className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-emerald-300/80 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-950"
            >
              <span
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"
                aria-hidden
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M5 12.5l5 5L19 7"
                    stroke="currentColor"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <span className="truncate">{doc.label}</span>
              {doc.file_url ? (
                <a
                  className="font-medium text-brand underline"
                  href={doc.file_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Voir
                </a>
              ) : null}
              <button
                type="button"
                className="font-medium text-alert-critical underline disabled:opacity-50"
                disabled={busy || pending}
                onClick={() => void removeDocument(doc)}
              >
                Retirer
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {files.filter((file) => files.filter((item) => item.doc_type_code === file.doc_type_code).length > 1).length ? (
        <ul className="mt-1.5 space-y-1 text-xs text-foreground/70">
          {files
            .filter((file) => files.filter((item) => item.doc_type_code === file.doc_type_code).length > 1)
            .map((file) => (
              <li key={file.id} className="flex flex-wrap gap-2">
                <span>{slots.find((slot) => slot.code === file.doc_type_code)?.label_fr ?? file.doc_type_code}</span>
                <span>
                  {file.issued_on || (file.created_at ? file.created_at.slice(0, 10) : "sans date")}
                </span>
                {file.file_url ? (
                  <a className="font-medium text-brand underline" href={file.file_url} target="_blank" rel="noreferrer">
                    Voir
                  </a>
                ) : null}
              </li>
            ))}
        </ul>
      ) : null}

      {error ? (
        <div className="mt-1.5">
          <RhAlert tone="danger">{error}</RhAlert>
        </div>
      ) : null}

      {suggestions.length > 0 || (ocrProfile && pendingFile) ? (
        <div className="mt-1.5 max-h-[28vh] space-y-1.5 overflow-y-auto rounded-md border border-brand/20 bg-brand/[0.03] p-2">
          <p className="text-[11px] font-semibold text-brand">
            Vérification — {selectedSlot?.label_fr ?? ocrProfile}
          </p>
          {suggestions.length > 0 ? (
            <ul className="space-y-1">
              {suggestions.map((s) => (
                <li key={s.code} className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={!!selected[s.code]}
                    onChange={(e) =>
                      setSelected((prev) => ({ ...prev, [s.code]: e.target.checked }))
                    }
                  />
                  <span className="min-w-[6rem] text-[11px] font-medium">{s.label}</span>
                  <input
                    className={`${rhInput} mt-0 h-8 min-w-[8rem] flex-1 py-1 text-xs`}
                    value={edited[s.code] ?? s.value}
                    onChange={(e) =>
                      setEdited((prev) => ({
                        ...prev,
                        [s.code]: sanitizeOcrSuggestion(s.code, e.target.value),
                      }))
                    }
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11px] text-foreground/60">Aucune suggestion.</p>
          )}
          <div className="flex gap-2">
            <Button
              type="button"
              className="h-8 px-3 text-xs"
              disabled={pending || busy}
              onClick={confirmOcrAndArchive}
            >
              Valider
            </Button>
            <Button
              type="button"
              className="h-8 px-3 text-xs"
              variant="ghost"
              disabled={pending || busy}
              onClick={() => {
                resetOcrUi();
                setSelectedCode("");
              }}
            >
              Annuler
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
