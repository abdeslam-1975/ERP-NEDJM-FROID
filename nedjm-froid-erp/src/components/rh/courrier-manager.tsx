"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Eye, FileText, FolderOpen, HardHat, Inbox, Landmark, Pencil, Plus, Printer, Scale, Send, Shield, Stethoscope, Trash2, Users, type LucideIcon } from "lucide-react";
import { deleteHrMail, listHrMail, listMailLookups, saveHrMail } from "@/lib/actions/hr-mail";
import { companyLetterheadUrl } from "@/lib/hr/company-letterhead";
import type { MailDirection, MailKind, MailParty, MailRow, MailStatus } from "@/lib/hr/mail";
import type { LeaveEmployee } from "@/lib/actions/hr-leave";
import { DocumentTypeCards } from "@/components/rh/document-type-cards";
import { useDeleteConfirm } from "@/components/rh/delete-confirm";
import { RhAlert, RhChip, RhField, RhModal, rhInput } from "@/components/rh/rh-ui";
import { Button } from "@/components/ui/button";
import { DataTable, dataColumns, type DataColumn } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";

const rowAction = "min-w-[8.75rem] w-auto shrink-0 gap-1.5 whitespace-nowrap border-transparent text-white shadow-sm";

const DIRECTION_FILL = {
  OUT: "linear-gradient(145deg,#0369a1 0%,#0284c7 52%,#38bdf8 140%)",
  IN: "linear-gradient(145deg,#047857 0%,#059669 52%,#34d399 140%)",
} as const;

const KIND_LABEL: Record<MailKind, string> = {
  REQUEST: "Demande",
  NOTICE: "Notification",
  SUMMONS: "Convocation",
  REPLY: "Réponse",
  COMPLAINT: "Réclamation",
  OTHER: "Autre",
};

const STATUS_LABEL: Record<MailStatus, string> = {
  REGISTERED: "Enregistré",
  WAITING: "En attente",
  REPLIED: "Répondu",
  ARCHIVED: "Archivé",
};

const STATUS_TONE: Record<MailStatus, "brand" | "warning" | "success" | "neutral"> = {
  REGISTERED: "brand",
  WAITING: "warning",
  REPLIED: "success",
  ARCHIVED: "neutral",
};

const col = dataColumns<MailRow>();

function formatDay(iso: string) {
  const [year, month, day] = iso.split("-");
  return year && month && day ? `${day}/${month}/${year}` : iso;
}

function columnsFor(partyKey: MailParty, act: (kind: "view" | "edit" | "print" | "pdf" | "delete", row: MailRow) => void): DataColumn<MailRow>[] {
  const columns: DataColumn<MailRow>[] = [
    col.accessor("number", { header: "N°", meta: { className: "whitespace-nowrap font-medium tabular-nums" } }),
    col.accessor("registered_on", {
      header: "Date",
      cell: (info) => formatDay(info.getValue()),
      meta: { className: "whitespace-nowrap tabular-nums" },
    }),
    col.accessor("subject", { header: "Objet" }),
  ];
  if (partyKey === "employees") {
    columns.push(col.accessor((row) => row.employee_label ?? "—", { id: "employee", header: "Employé" }));
  } else if (partyKey === "other") {
    columns.push(col.accessor("party", { header: "Correspondant" }));
  } else {
    columns.push(col.accessor((row) => row.their_ref ?? "—", { id: "their_ref", header: "Référence" }));
  }
  columns.push(
    col.accessor("kind", { header: "Nature", cell: (info) => KIND_LABEL[info.getValue() as MailKind] }),
    col.accessor("status", {
      header: "Statut",
      cell: (info) => {
        const status = info.getValue() as MailStatus;
        return <RhChip tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</RhChip>;
      },
    }),
    col.display({
      id: "actions",
      header: "",
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => (
        <div className="rh-row-actions flex flex-nowrap items-center justify-center gap-1.5">
          <Button variant="secondary" size="sm" className={`${rowAction} bg-brand hover:bg-brand-hover focus-visible:ring-brand`} onClick={() => act("view", row.original)}>
            <Eye aria-hidden /> Afficher
          </Button>
          <Button variant="secondary" size="sm" className={`${rowAction} bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-600`} onClick={() => act("edit", row.original)}>
            <Pencil aria-hidden /> Modifier
          </Button>
          <Button variant="secondary" size="sm" className={`${rowAction} bg-violet-600 hover:bg-violet-700 focus-visible:ring-violet-600`} onClick={() => act("print", row.original)}>
            <Printer aria-hidden /> Imprimer
          </Button>
          <Button variant="secondary" size="sm" className={`${rowAction} bg-emerald-600 hover:bg-emerald-700 focus-visible:ring-emerald-600`} onClick={() => act("pdf", row.original)}>
            <FileText aria-hidden /> PDF certifié
          </Button>
          <Button variant="secondary" size="sm" className={`${rowAction} bg-rose-600 hover:bg-rose-700 focus-visible:ring-rose-600`} onClick={() => act("delete", row.original)}>
            <Trash2 aria-hidden /> Supprimer
          </Button>
        </div>
      ),
    }),
  );
  return columns;
}

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>]/g, (char) => (char === "&" ? "&amp;" : char === "<" ? "&lt;" : "&gt;"));
}

function printMail(row: MailRow) {
  const win = window.open("", "_blank", "noopener,noreferrer");
  if (!win) return;
  const letterhead = companyLetterheadUrl(null, window.location.origin);
  const line = (label: string, value: string) =>
    `<p><strong>${label}</strong> ${escapeHtml(value)}</p>`;
  win.document.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(row.number)}</title>
    <style>
      @page { size: A4; margin: 0; }
      html, body { margin: 0; background: #fff; }
      .page { position: relative; width: 210mm; height: 297mm; overflow: hidden; }
      .page img { position: absolute; inset: 0; width: 210mm; height: 297mm; object-fit: fill; }
      .content { position: relative; z-index: 1; box-sizing: border-box; height: 297mm; padding: 36mm 16mm 34mm; font-family: "Times New Roman", Times, serif; font-size: 14pt; line-height: 1.45; color: #111; }
      .content p { margin: 0 0 8px; }
      h1 { margin: 12px 0 16px; font-size: 16pt; font-weight: 700; }
    </style></head><body><div class="page"><img src="${escapeHtml(letterhead)}" alt=""><div class="content">
    <p>${row.direction === "OUT" ? "Courrier sortant" : "Courrier entrant"} ${escapeHtml(row.number)}</p>
    ${line("Date", formatDay(row.registered_on))}
    ${line("Document", formatDay(row.document_on))}
    ${line("Correspondant", row.party)}
    ${line("Référence", row.their_ref ?? "—")}
    <h1>${escapeHtml(row.subject)}</h1>
    ${line("Nature", KIND_LABEL[row.kind])}
    ${line("Statut", STATUS_LABEL[row.status])}
    ${row.employee_label ? line("Employé", row.employee_label) : ""}
    ${row.notes ? `<p>${escapeHtml(row.notes)}</p>` : ""}
    </div></div><script>document.querySelector("img").addEventListener("load",()=>window.print())</script></body></html>`);
  win.document.close();
}

type MailDraft = {
  id: string | null;
  registered_on: string;
  document_on: string;
  party: string;
  their_ref: string;
  subject: string;
  kind: MailKind;
  employee_id: string;
  status: MailStatus;
  notes: string;
  confidential: boolean;
};

function emptyDraft(card: { key: MailParty; title: string }): MailDraft {
  const day = today();
  return {
    id: null,
    registered_on: day,
    document_on: day,
    party: card.key === "other" || card.key === "employees" ? "" : card.title,
    their_ref: "",
    subject: "",
    kind: "REQUEST",
    employee_id: "",
    status: "REGISTERED",
    notes: "",
    confidential: false,
  };
}

function draftFromRow(row: MailRow): MailDraft {
  return {
    id: row.id,
    registered_on: row.registered_on,
    document_on: row.document_on,
    party: row.party,
    their_ref: row.their_ref ?? "",
    subject: row.subject,
    kind: row.kind,
    employee_id: row.employee_id ?? "",
    status: row.status,
    notes: row.notes ?? "",
    confidential: row.confidential,
  };
}

const PARTIES: Array<{ key: MailParty; title: string; icon: LucideIcon; color: string }> = [
  { key: "tax", title: "Impôts", icon: Landmark, color: "#f59e0b" },
  { key: "cnas", title: "CNAS", icon: Shield, color: "#0ea5e9" },
  { key: "cacobatph", title: "CACOBATPH", icon: HardHat, color: "#14b8a6" },
  { key: "inspection", title: "Inspection du travail", icon: Scale, color: "#8b5cf6" },
  { key: "medicine", title: "Médecine du travail", icon: Stethoscope, color: "#22a06b" },
  { key: "employees", title: "Employés", icon: Users, color: "#6366f1" },
  { key: "other", title: "Autres", icon: FolderOpen, color: "#64748b" },
];

function DirectionCard({
  label,
  value,
  hint,
  icon: Icon,
  fill,
  selected,
  onSelect,
}: {
  label: string;
  value: number;
  hint: string;
  icon: LucideIcon;
  fill: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "relative flex min-h-[8.75rem] w-full items-center gap-5 overflow-hidden rounded-[1.4rem] px-6 py-5 text-left text-white shadow-[0_18px_34px_-18px_rgba(15,23,42,0.65)] transition hover:-translate-y-0.5",
        selected && "shadow-[inset_0_0_0_3px_rgba(255,255,255,0.9),0_18px_34px_-18px_rgba(15,23,42,0.65)]",
      )}
      style={{ background: fill }}
    >
      <span className="pointer-events-none absolute -top-14 -right-12 h-40 w-40 rounded-full bg-white/15" aria-hidden />
      <span className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/18 ring-1 ring-white/30">
        <Icon className="h-7 w-7" strokeWidth={1.8} aria-hidden />
      </span>
      <span className="relative min-w-0">
        <span className="block text-4xl leading-none font-semibold tracking-tight text-white">{label}</span>
        <span className="mt-3 flex items-baseline gap-2">
          <span className="text-3xl leading-none font-semibold tracking-tight tabular-nums">
            {value.toLocaleString("fr-FR")}
          </span>
          <span className="text-sm text-white/85">{hint}</span>
        </span>
      </span>
    </button>
  );
}

export function CourrierManager({ initialRows }: { initialRows: MailRow[] }) {
  const confirmDelete = useDeleteConfirm();
  const [mail, setMail] = useState(initialRows);
  const [direction, setDirection] = useState<MailDirection>("OUT");
  const [party, setParty] = useState<MailParty | null>(null);
  const [draft, setDraft] = useState<MailDraft | null>(null);
  const [view, setView] = useState<MailRow | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [employees, setEmployees] = useState<LeaveEmployee[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const outgoing = mail.filter((row) => row.direction === "OUT").length;
  const incoming = mail.filter((row) => row.direction === "IN").length;
  const selected = PARTIES.find((item) => item.key === party) ?? null;
  const rows = useMemo(
    () => (party ? mail.filter((row) => row.direction === direction && row.party_key === party) : []),
    [mail, direction, party],
  );

  useEffect(() => setMail(initialRows), [initialRows]);

  function openCreate() {
    if (!selected || direction !== "OUT") return;
    setFormError(null);
    setFile(null);
    setDraft(emptyDraft(selected));
    startTransition(async () => {
      const lookups = await listMailLookups();
      if (lookups.ok) setEmployees(lookups.data.employees);
    });
  }

  function openEdit(row: MailRow) {
    setFormError(null);
    setFile(null);
    setView(null);
    setDraft(draftFromRow(row));
    startTransition(async () => {
      const lookups = await listMailLookups();
      if (lookups.ok) setEmployees(lookups.data.employees);
    });
  }

  function act(kind: "view" | "edit" | "print" | "pdf" | "delete", row: MailRow) {
    if (kind === "view") {
      setView(row);
      return;
    }
    if (kind === "edit") {
      openEdit(row);
      return;
    }
    if (kind === "print") {
      printMail(row);
      return;
    }
    if (kind === "pdf") {
      if (row.file_href) window.open(row.file_href, "_blank", "noopener,noreferrer");
      else setError("Aucune pièce certifiée n'est jointe à ce courrier.");
      return;
    }
    void confirmDelete(`Supprimer le courrier ${row.number} ? Son numéro ne sera pas réattribué.`).then((ok) => {
      if (!ok) return;
      setError(null);
      startTransition(async () => {
        const result = await deleteHrMail(row.id);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setMail((current) => current.filter((item) => item.id !== row.id));
      });
    });
  }

  const columns = party ? columnsFor(party, act) : [];

  function save() {
    if (!draft || !party) return;
    setFormError(null);
    const body = new FormData();
    if (draft.id) body.set("id", draft.id);
    body.set("direction", draft.id ? (mail.find((row) => row.id === draft.id)?.direction ?? direction) : "OUT");
    body.set("registered_on", draft.registered_on);
    body.set("document_on", draft.document_on);
    body.set("party", draft.party);
    body.set("party_key", party);
    body.set("their_ref", draft.their_ref);
    body.set("subject", draft.subject);
    body.set("kind", draft.kind);
    body.set("employee_id", draft.employee_id);
    body.set("status", draft.status);
    body.set("notes", draft.notes);
    body.set("confidential", draft.confidential ? "true" : "false");
    if (file) body.set("file", file);
    startTransition(async () => {
      const result = await saveHrMail(body);
      if (!result.ok) {
        setFormError(result.error);
        return;
      }
      setDraft(null);
      setFile(null);
      const listed = await listHrMail();
      if (listed.ok) setMail(listed.data);
      else setError(listed.error);
    });
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <DirectionCard
          label="Sortant"
          value={outgoing}
          hint="Cette année"
          icon={Send}
          fill={DIRECTION_FILL.OUT}
          selected={direction === "OUT"}
          onSelect={() => setDirection("OUT")}
        />
        <DirectionCard
          label="Entrant"
          value={incoming}
          hint="Cette année"
          icon={Inbox}
          fill={DIRECTION_FILL.IN}
          selected={direction === "IN"}
          onSelect={() => setDirection("IN")}
        />
      </div>
      <DocumentTypeCards
        className="rh-doc-cards"
        cards={PARTIES.map((item) => ({
          ...item,
          summary: "",
          selected: party === item.key,
          onSelect: () => setParty(item.key),
        }))}
      />
      {error ? <RhAlert tone="danger">{error}</RhAlert> : null}
      {selected && direction === "OUT" ? (
        <div className="flex justify-end">
          <Button onClick={openCreate}>
            <Plus aria-hidden /> Créer le courrier
          </Button>
        </div>
      ) : null}
      {selected ? (
        <DataTable
          key={`${direction}-${selected.key}`}
          data={rows}
          columns={columns}
          getRowId={(row) => row.id}
          searchPlaceholder="Rechercher…"
          searchText={(row) =>
            [row.number, row.subject, row.their_ref, row.party, row.employee_label, KIND_LABEL[row.kind], STATUS_LABEL[row.status]]
              .filter(Boolean)
              .join(" ")
          }
          emptyTitle="Aucun courrier"
          emptyBody={direction === "OUT" ? `Aucun sortant pour ${selected.title}.` : `Aucun entrant pour ${selected.title}.`}
          initialSorting={[{ id: "registered_on", desc: true }]}
        />
      ) : null}
      {view ? (
        <RhModal title={view.number} subtitle={view.party} onClose={() => setView(null)} footer={<Button variant="secondary" onClick={() => setView(null)}>Fermer</Button>}>
          <dl className="grid gap-3 p-2 text-sm sm:grid-cols-2">
            <div><dt className="text-foreground/55">Date</dt><dd>{formatDay(view.registered_on)}</dd></div>
            <div><dt className="text-foreground/55">Document</dt><dd>{formatDay(view.document_on)}</dd></div>
            <div><dt className="text-foreground/55">Objet</dt><dd>{view.subject}</dd></div>
            <div><dt className="text-foreground/55">Nature</dt><dd>{KIND_LABEL[view.kind]}</dd></div>
            <div><dt className="text-foreground/55">Statut</dt><dd>{STATUS_LABEL[view.status]}</dd></div>
            <div><dt className="text-foreground/55">Référence</dt><dd>{view.their_ref || "—"}</dd></div>
            {view.employee_label ? <div><dt className="text-foreground/55">Employé</dt><dd>{view.employee_label}</dd></div> : null}
            {view.notes ? <div className="sm:col-span-2"><dt className="text-foreground/55">Notes</dt><dd>{view.notes}</dd></div> : null}
          </dl>
        </RhModal>
      ) : null}
      {draft && selected ? (
        <RhModal
          title={draft.id ? "Modifier le courrier" : "Créer le courrier"}
          subtitle={selected.title}
          onClose={() => setDraft(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDraft(null)}>Annuler</Button>
              <Button disabled={pending || draft.subject.trim().length < 4 || draft.party.trim().length < 2} onClick={save}>Enregistrer</Button>
            </>
          }
        >
          <div className="space-y-4 p-2">
            {formError ? <RhAlert tone="danger">{formError}</RhAlert> : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <RhField label="Date d'enregistrement" required>
                <input type="date" className={rhInput} value={draft.registered_on} onChange={(e) => setDraft({ ...draft, registered_on: e.target.value })} />
              </RhField>
              <RhField label="Date du document" required>
                <input type="date" className={rhInput} value={draft.document_on} onChange={(e) => setDraft({ ...draft, document_on: e.target.value })} />
              </RhField>
              {selected.key === "employees" ? (
                <RhField label="Employé" required>
                  <select
                    className={rhInput}
                    value={draft.employee_id}
                    onChange={(e) => {
                      const employee = employees.find((item) => item.id === e.target.value);
                      setDraft({ ...draft, employee_id: e.target.value, party: employee?.label ?? draft.party });
                    }}
                  >
                    <option value="">—</option>
                    {employees.map((employee) => (
                      <option key={employee.id} value={employee.id}>{employee.label}</option>
                    ))}
                  </select>
                </RhField>
              ) : (
                <RhField label="Correspondant" required>
                  <input className={rhInput} value={draft.party} onChange={(e) => setDraft({ ...draft, party: e.target.value })} />
                </RhField>
              )}
              <RhField label="Référence">
                <input className={rhInput} value={draft.their_ref} onChange={(e) => setDraft({ ...draft, their_ref: e.target.value })} />
              </RhField>
              <div className="sm:col-span-2">
                <RhField label="Objet" required>
                  <input className={rhInput} value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
                </RhField>
              </div>
              <RhField label="Nature">
                <select className={rhInput} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as MailKind })}>
                  {(Object.keys(KIND_LABEL) as MailKind[]).map((kind) => (
                    <option key={kind} value={kind}>{KIND_LABEL[kind]}</option>
                  ))}
                </select>
              </RhField>
              <RhField label="Statut">
                <select className={rhInput} value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as MailStatus })}>
                  {(Object.keys(STATUS_LABEL) as MailStatus[]).map((status) => (
                    <option key={status} value={status}>{STATUS_LABEL[status]}</option>
                  ))}
                </select>
              </RhField>
              <div className="sm:col-span-2">
                <RhField label="Notes">
                  <textarea className={`${rhInput} h-24 py-2`} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
                </RhField>
              </div>
              <RhField label="Pièce (PDF ou image)">
                <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/gif" className={rhInput} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </RhField>
              <label className="mt-7 flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={draft.confidential} onChange={(e) => setDraft({ ...draft, confidential: e.target.checked })} />
                Confidentiel
              </label>
            </div>
          </div>
        </RhModal>
      ) : null}
    </div>
  );
}
