"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { Handshake, HeartPulse, Megaphone, Scale, ScrollText, type LucideIcon } from "lucide-react";
import { QuickDialog } from "@/components/rules/rule-ui";
import { Button } from "@/components/ui/button";
import { RhAlert, RhField, RhPage, RhPanel, rhInput } from "@/components/rh/rh-ui";
import {
  addCharterInstruction,
  getCharterFileUrl,
  prepareCharterUpload,
  registerCharterConvention,
  registerCharterReglement,
  withdrawCharterInstruction,
} from "@/lib/actions/hr-charter";
import { fileSizeLabel, LEGAL_DOC_MAX_BYTES, LEGAL_DOC_MIME, type LegalDocMime } from "@/lib/rules/legal-documents";
import { StatuteArticles, StatuteInbox } from "@/components/rules/statute-review";
import {
  ESTABLISHMENT_CHARTER,
  charterInstrument,
  instructionError,
  type CharterDesk,
  type CharterId,
  type CharterReglement,
} from "@/lib/rules/establishment-charter";
import type { StatuteArticle, StatuteUpdate } from "@/lib/rules/statute-texts";

const CARDS: Record<CharterId, { icon: LucideIcon; color: string }> = {
  interne: { icon: ScrollText, color: "#16a34a" },
  convention: { icon: Handshake, color: "#f59e0b" },
  notes: { icon: Megaphone, color: "#0ea5e9" },
  hygiene: { icon: HeartPulse, color: "#e11d48" },
  textes: { icon: Scale, color: "#334155" },
};

const BUCKET = "establishment-charter";

function storage() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage.from(BUCKET);
}

export function EstablishmentCharter({
  desk,
  deskError,
  articles,
  updates,
  canReview,
}: {
  desk: CharterDesk | null;
  deskError: string | null;
  articles: StatuteArticle[];
  updates: StatuteUpdate[];
  canReview: boolean;
}) {
  const [id, setId] = useState<CharterId>("interne");
  const [dialog, setDialog] = useState<"reglement" | "convention" | "notes" | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [pendingOpen, startOpen] = useTransition();
  const current = charterInstrument(id);
  const card = CARDS[id];
  const Icon = card.icon;
  const shownArticles =
    id === "hygiene"
      ? articles.filter((article) => article.code.startsWith("L8807") || article.code.startsWith("D9105"))
      : id === "textes"
        ? articles.filter((article) => !article.code.startsWith("L8807") && !article.code.startsWith("D9105"))
        : [];
  const activeFile = id === "interne" ? desk?.reglement : id === "convention" ? desk?.convention : null;

  function openFile(file: CharterReglement) {
    setOpenError(null);
    startOpen(async () => {
      const r = await getCharterFileUrl(file.id);
      if (!r.ok) return setOpenError(r.error);
      window.open(r.data.url, "_blank", "noopener,noreferrer");
    });
  }

  return (
    <RhPage>
      <div className="grid grid-cols-5 gap-3">
        {ESTABLISHMENT_CHARTER.map((item) => {
          const visual = CARDS[item.id];
          const ItemIcon = visual.icon;
          const selected = item.id === id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={selected}
              onClick={() => setId(item.id)}
              className="flex min-w-0 flex-col rounded-2xl border-4 bg-[var(--card-bg,var(--surface))] p-4 text-left shadow-[var(--card-shadow)] transition hover:-translate-y-0.5"
              style={{ borderColor: visual.color, background: selected ? `${visual.color}14` : undefined }}
            >
              <span className="flex items-start gap-3">
                <span
                  className="flex size-11 shrink-0 items-center justify-center rounded-2xl"
                  style={{ background: `${visual.color}22`, color: visual.color }}
                >
                  <ItemIcon className="size-5" strokeWidth={2.25} aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-base font-bold leading-snug text-foreground">
                    {item.titleFr}
                  </span>
                  <span className="mt-1 block text-[15px] font-bold leading-snug text-foreground" dir="rtl">
                    {item.titleAr}
                  </span>
                </span>
              </span>
              <span className="mt-3 block text-sm font-semibold leading-snug text-foreground">
                {item.lineFr}
              </span>
            </button>
          );
        })}
      </div>

      <RhPanel padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl" style={{ background: `${card.color}17`, color: card.color }}>
              <Icon className="size-5" strokeWidth={1.8} aria-hidden />
            </span>
            <h3 className="font-display text-lg font-bold tracking-tight text-foreground">
              {current.titleFr}
              <span className="ms-2 text-base font-semibold text-foreground/60" dir="rtl">
                / {current.titleAr}
              </span>
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {id === "interne" && activeFile ? (
              <Button variant="secondary" disabled={pendingOpen} onClick={() => openFile(activeFile)}>
                Version en vigueur / النسخة السارية
              </Button>
            ) : null}
            {id === "interne" && desk?.canWrite ? <Button onClick={() => setDialog("reglement")}>Importer</Button> : null}
            {id === "convention" && desk?.canWrite ? <Button onClick={() => setDialog("convention")}>Importer</Button> : null}
            {id === "notes" && desk?.canWrite ? <Button onClick={() => setDialog("notes")}>Ajouter</Button> : null}
          </div>
        </div>
        <div className="space-y-4 p-4 sm:p-5">
          {deskError ? <RhAlert tone="warning">{deskError}</RhAlert> : null}
          {openError ? <RhAlert tone="danger">{openError}</RhAlert> : null}
          {id === "textes" ? <StatuteInbox updates={updates} canReview={canReview} /> : null}
          {id === "interne" || id === "convention" ? (
            <DepositedFile file={activeFile ?? null} published={id === "interne" && Boolean(activeFile)} />
          ) : null}
          {id === "notes" ? <InstructionList instructions={desk?.instructions ?? []} /> : null}
          {shownArticles.length ? <StatuteArticles articles={shownArticles} /> : null}
        </div>
      </RhPanel>

      {dialog === "reglement" || dialog === "convention" ? (
        <FileDialog
          kind={dialog}
          hasFile={Boolean(dialog === "reglement" ? desk?.reglement : desk?.convention)}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "notes" && desk ? (
        <NotesDialog instructions={desk.instructions} onClose={() => setDialog(null)} />
      ) : null}
    </RhPage>
  );
}

function DepositedFile({ file, published }: { file: CharterReglement | null; published?: boolean }) {
  if (!file) return <p className="text-sm text-foreground/60">Aucun document déposé</p>;
  return (
    <div>
      <p className="text-sm text-foreground">
        <span className="font-semibold">{file.file_name}</span>
        <span className="text-foreground/60"> · {fileSizeLabel(file.size_bytes)}</span>
      </p>
      {published ? <p className="mt-2 text-sm font-semibold text-foreground" dir="rtl">مودع ومشهُر</p> : null}
    </div>
  );
}

function InstructionList({ instructions }: { instructions: CharterDesk["instructions"] }) {
  if (!instructions.length) return <p className="text-sm text-foreground/60">Aucune instruction</p>;
  return (
    <ul className="space-y-2">
      {instructions.map((item) => (
        <li key={item.id} className="rounded-xl border border-border/60 px-3.5 py-3">
          <p className="text-sm font-semibold text-foreground">{item.title}</p>
          <p className="mt-1 text-sm leading-relaxed text-foreground/70">{item.body}</p>
        </li>
      ))}
    </ul>
  );
}

function FileDialog({ kind, hasFile, onClose }: { kind: "reglement" | "convention"; hasFile: boolean; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const title = kind === "reglement" ? "Règlement intérieur" : "Convention collective";

  function upload() {
    if (!file) return setError("Choisissez un fichier.");
    const mime = file.type as LegalDocMime;
    if (!(LEGAL_DOC_MIME as readonly string[]).includes(mime)) return setError("Format refusé : PDF, JPEG, PNG ou WebP.");
    if (file.size > LEGAL_DOC_MAX_BYTES) return setError("Fichier trop volumineux (25 Mo maximum).");
    setError(null);
    start(async () => {
      const prepared = await prepareCharterUpload({ mime, size: file.size });
      if (!prepared.ok) return setError(prepared.error);
      const { error: upErr } = await storage().uploadToSignedUrl(prepared.data.path, prepared.data.token, file, { contentType: mime });
      if (upErr) return setError(`Envoi du fichier impossible : ${upErr.message}`);
      const register = kind === "reglement" ? registerCharterReglement : registerCharterConvention;
      const saved = await register({ path: prepared.data.path, file_name: file.name, mime });
      if (!saved.ok) return setError(saved.error);
      setFile(null);
      setInfo("Fichier déposé.");
      router.refresh();
    });
  }

  return (
    <QuickDialog
      title={title}
      subtitle={kind === "reglement" ? "القانون الداخلي" : "الاتفاقية الجماعية"}
      onClose={onClose}
      footer={
        <Button variant="secondary" disabled={pending} onClick={onClose}>
          Fermer
        </Button>
      }
    >
      {error ? <RhAlert tone="danger">{error}</RhAlert> : null}
      {info ? <RhAlert tone="success">{info}</RhAlert> : null}
      <RhField label="Fichier" hint="PDF, JPEG, PNG ou WebP, 25 Mo maximum. Un nouveau dépôt remplace le précédent.">
        <input type="file" className={rhInput} accept={LEGAL_DOC_MIME.join(",")} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </RhField>
      <Button disabled={pending || !file} onClick={upload}>
        {hasFile ? "Remplacer le fichier" : "Déposer le fichier"}
      </Button>
    </QuickDialog>
  );
}

function NotesDialog({ instructions, onClose }: { instructions: CharterDesk["instructions"]; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  function addInstruction() {
    const invalid = instructionError(title, body);
    if (invalid) return setError(invalid);
    setError(null);
    start(async () => {
      const saved = await addCharterInstruction({ title, body });
      if (!saved.ok) return setError(saved.error);
      setTitle("");
      setBody("");
      router.refresh();
    });
  }

  function removeInstruction(id: string) {
    setError(null);
    start(async () => {
      const saved = await withdrawCharterInstruction(id);
      if (!saved.ok) return setError(saved.error);
      router.refresh();
    });
  }

  return (
    <QuickDialog
      title="Notes de service et instructions"
      subtitle="المذكرات والتعليمات"
      onClose={onClose}
      footer={
        <Button variant="secondary" disabled={pending} onClick={onClose}>
          Fermer
        </Button>
      }
    >
      {error ? <RhAlert tone="danger">{error}</RhAlert> : null}
      <RhField label="Intitulé" required>
        <input className={rhInput} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
      </RhField>
      <RhField label="Instruction" required>
        <textarea className={`${rhInput} min-h-24`} value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} />
      </RhField>
      <Button disabled={pending} onClick={addInstruction}>
        Ajouter
      </Button>
      {instructions.length ? (
        <ul className="space-y-2">
          {instructions.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-3 rounded-xl border border-border/60 px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{item.title}</p>
                <p className="text-sm text-foreground/70">{item.body}</p>
              </div>
              <Button variant="secondary" disabled={pending} onClick={() => removeInstruction(item.id)}>
                Retirer
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </QuickDialog>
  );
}
