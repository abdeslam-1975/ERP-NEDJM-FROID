"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, FileDown, FileText, Plus, Printer, RefreshCw, Share2, Trash2 } from "lucide-react";
import {
  decideEmployeeBulletin,
  deleteDraftPayslip,
  getPayslipBulletinHtml,
  requestEmployeeBulletin,
  type BulletinEmployee,
  type EmployeeBulletinStep,
  type PayslipRegisterRow,
} from "@/lib/actions/hr-bulletin-register";
import { runStatusLabel } from "@/lib/hr/payroll-run-status";
import { bulletinArchiveKey } from "@/lib/hr/bulletin-archive-key";
import { printHtml } from "@/components/rh/print-frame";
import { deliverPdfFile, fetchPayslipPdfFile, PDF_SHARE_FALLBACK } from "@/components/rh/payslip-pdf-client";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { RhAlert, RhChip, RhField, RhModal, RhPageHeader, bi, rhInput } from "@/components/rh/rh-ui";
import { DocumentScroll } from "@/components/ui/document-scroll";
import { formatExactAmount } from "@/lib/hr/exact-amount";

function money(n: number) {
  return formatExactAmount(n);
}

function periodLabel(year: number, month: number) {
  return `${String(month).padStart(2, "0")}/${year}`;
}

function statusTone(status: string) {
  return status === "LOCKED" ? "danger" : status === "VALIDATED" ? "success" : "neutral";
}

function createdLabel(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** Payslips already produced, with « Nouveau bulletin » per employee (the generation still goes through a decision). */
export function BulletinsRegisterView({
  rows,
  employees,
  archives,
  loadError,
}: {
  rows: PayslipRegisterRow[];
  employees: readonly BulletinEmployee[];
  /** Archived bulletin PDFs, by `bulletinArchiveKey`. */
  archives: Record<string, string>;
  loadError?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [period, setPeriod] = useState("");
  const [error, setError] = useState<string | null>(loadError ?? null);
  const [note, setNote] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{
    title: string;
    subtitle: string;
    html: string;
    slipId: string;
    year: number;
    month: number;
  } | null>(null);
  const [creating, setCreating] = useState<boolean | BulletinDialogInitial>(false);
  const [pending, start] = useTransition();

  /** A draft payslip computed before the latest changes opens the recalculation instead of the stale copy. */
  function view(row: PayslipRegisterRow, then: (html: string, slipId: string) => void, force = false) {
    if (row.status_code !== "DRAFT") return withHtml(row, (html) => then(html, row.id));
    setError(null);
    start(async () => {
      const purpose = row.review_only ? "review" : "payment";
      const r = await requestEmployeeBulletin({
        employee_id: row.employee_id,
        year: row.period_year,
        month: row.period_month,
        purpose,
        force,
      });
      if (!r.ok) return setError(r.error);
      if (r.data.kind === "decision") {
        setCreating({
          employeeId: row.employee_id,
          year: row.period_year,
          month: row.period_month,
          decision: r.data,
          purpose,
        });
        return;
      }
      const html = await getPayslipBulletinHtml({ slip_id: r.data.slip_id, year: row.period_year, month: row.period_month });
      if (html.ok) then(html.data.html, r.data.slip_id);
      else setError(html.error);
    });
  }

  const periods = useMemo(
    () => [...new Set(rows.map((r) => `${r.period_year}-${String(r.period_month).padStart(2, "0")}`))],
    [rows],
  );
  const visible = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter((r) => {
      if (period && `${r.period_year}-${String(r.period_month).padStart(2, "0")}` !== period) return false;
      const hay = `${r.matricule} ${r.employee_name} ${r.poste} ${r.site_name}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [rows, query, period]);
  function withHtml(row: PayslipRegisterRow, then: (html: string) => void) {
    setError(null);
    start(async () => {
      const r = await getPayslipBulletinHtml({ slip_id: row.id, year: row.period_year, month: row.period_month });
      if (r.ok) then(r.data.html);
      else setError(r.error);
    });
  }

  function openSlip(row: PayslipRegisterRow, html: string, slipId = row.id) {
    setViewing({
      title: `Bulletin de paie ${periodLabel(row.period_year, row.period_month)}`,
      subtitle: `${row.matricule} · ${row.employee_name}`,
      html,
      slipId,
      year: row.period_year,
      month: row.period_month,
    });
  }

  function savePdf(slip: { slipId: string; year: number; month: number }, mode: "download" | "share") {
    setError(null);
    setNote(null);
    start(async () => {
      const r = await fetchPayslipPdfFile({ slip_ids: [slip.slipId], year: slip.year, month: slip.month });
      if (!r.ok) return setError(r.error);
      const delivered = await deliverPdfFile(r.data.file, mode);
      if (mode === "share" && delivered === "downloaded") setNote(PDF_SHARE_FALLBACK);
    });
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-hidden">
      <RhPageHeader
        title="Bulletins de paie"
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            Nouveau bulletin de paie
          </Button>
        }
      />
      {error ? <RhAlert tone="danger">{error}</RhAlert> : null}
      {note && !error ? <RhAlert tone="warning">{note}</RhAlert> : null}

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          className={`${rhInput} mt-0 max-w-md`}
          placeholder="Rechercher (matricule, nom, poste, chantier)…"
          aria-label="Rechercher un bulletin"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className={`${rhInput} mt-0 w-auto`}
          aria-label="Période"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        >
          <option value="">Toutes les périodes</option>
          {periods.map((p) => (
            <option key={p} value={p}>
              {periodLabel(Number(p.slice(0, 4)), Number(p.slice(5)))}
            </option>
          ))}
        </select>
        <span className="text-sm font-semibold text-foreground">
          {visible.length} bulletin{visible.length > 1 ? "s" : ""}
        </span>
      </div>

      <DocumentScroll className="ui-table-wrap rounded-[calc(var(--radius-2xl)+0.5rem)] border shadow-[var(--card-shadow)]">
        <table className="min-w-full text-sm">
          <thead className="sticky top-0 z-10 border-b border-border/70 bg-surface-muted text-[13px] font-bold text-foreground">
            <tr>
              <th className="w-14 px-3.5 py-3 text-center tabular-nums">N°</th>
              <th className="px-3.5 py-3 text-left">Période</th>
              <th className="px-3.5 py-3 text-left">Matricule</th>
              <th className="px-3.5 py-3 text-left">Nom</th>
              <th className="px-3.5 py-3 text-left">Poste</th>
              <th className="px-3.5 py-3 text-left">Chantier</th>
              <th className="px-3.5 py-3 text-right">Jours</th>
              <th className="px-3.5 py-3 text-right">Net à payer</th>
              <th className="px-3.5 py-3 text-left">Créé le</th>
              <th className="px-3.5 py-3 text-left">Statut</th>
              <th className="px-3.5 py-3" />
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={11} className="px-3.5 py-6 text-center text-foreground/55">
                  {rows.length ? "Aucun bulletin ne correspond à la recherche." : "Aucun bulletin établi pour le moment."}
                </td>
              </tr>
            ) : (
              visible.map((r, index) => {
                const archive = archives[bulletinArchiveKey(r.employee_id, r.period_year, r.period_month)];
                return (
                  <tr key={r.id} className="border-b border-border/60">
                    <td className="px-3.5 py-3 text-center text-sm font-semibold tabular-nums text-foreground/70">{index + 1}</td>
                    <td className="whitespace-nowrap px-3.5 py-3 font-mono text-sm font-semibold text-foreground">
                      {periodLabel(r.period_year, r.period_month)}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-3 font-mono text-[13px] font-semibold text-foreground">{r.matricule}</td>
                    <td className="px-3.5 py-3 font-semibold text-foreground">
                      {r.employee_name}
                      {r.review_only ? (
                        <span className="mt-1 block">
                          <RhChip tone="warning">Revue uniquement</RhChip>
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3.5 py-3 font-medium text-foreground">{r.poste || "—"}</td>
                    <td className="px-3.5 py-3 font-medium text-foreground">{r.site_name || "—"}</td>
                    <td className="px-3.5 py-3 text-right font-semibold tabular-nums text-foreground">{r.days_paid}</td>
                    <td className="whitespace-nowrap px-3.5 py-3 text-right font-semibold tabular-nums text-foreground">{money(r.net_payable)} DA</td>
                    <td className="whitespace-nowrap px-3.5 py-3 text-sm font-medium tabular-nums text-foreground" title="Heure de Paris">
                      {createdLabel(r.created_at)}
                    </td>
                    <td className="px-3.5 py-3">
                      <RhChip tone={statusTone(r.status_code)}>{runStatusLabel(r.status_code).fr}</RhChip>
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="rh-row-actions flex flex-nowrap items-center justify-center gap-1">
                        <Button variant="secondary" disabled={pending} onClick={() => view(r, (html, slipId) => openSlip(r, html, slipId))}>
                          <Eye aria-hidden />
                          Afficher
                        </Button>
                        <Button variant="ghost" disabled={pending} onClick={() => view(r, (html) => printHtml(html))}>
                          <Printer aria-hidden />
                          Imprimer
                        </Button>
                        <Button
                          variant="ghost"
                          disabled={pending}
                          title="Télécharger ce bulletin en PDF · تحميل هذا الكشف PDF"
                          onClick={() => savePdf({ slipId: r.id, year: r.period_year, month: r.period_month }, "download")}
                        >
                          <FileDown aria-hidden />
                          PDF
                        </Button>
                        <Button
                          variant="ghost"
                          disabled={pending}
                          title="Partager ce bulletin en PDF · مشاركة هذا الكشف PDF"
                          onClick={() => savePdf({ slipId: r.id, year: r.period_year, month: r.period_month }, "share")}
                        >
                          <Share2 aria-hidden />
                          Partager
                        </Button>
                        {r.status_code === "DRAFT" ? (
                          <Button
                            variant="ghost"
                            disabled={pending}
                            title="Recalculer ce bulletin brouillon avec les règles et données actuelles"
                            onClick={() => view(r, (html, slipId) => openSlip(r, html, slipId), true)}
                          >
                            <RefreshCw aria-hidden />
                            Recalculer
                          </Button>
                        ) : null}
                        {r.status_code === "DRAFT" ? (
                          <Button
                            variant="ghost"
                            disabled={pending}
                            title="Supprimer ce bulletin brouillon"
                            onClick={() => {
                              const label = `${periodLabel(r.period_year, r.period_month)} · ${r.matricule} ${r.employee_name}`;
                              if (!window.confirm(`Supprimer le bulletin brouillon ${label} ?\nحذف مسودة هذا الكشف؟`)) return;
                              setError(null);
                              start(async () => {
                                const res = await deleteDraftPayslip(r.id);
                                if (!res.ok) return setError(res.error);
                                router.refresh();
                              });
                            }}
                          >
                            <Trash2 aria-hidden />
                            Supprimer
                          </Button>
                        ) : null}
                        {r.status_code !== "DRAFT" && archive ? (
                          <Button variant="ghost" onClick={() => window.open(archive, "_blank", "noopener,noreferrer")}>
                            <FileText aria-hidden />
                            PDF archivé
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </DocumentScroll>

      {viewing ? (
        <RhModal
          size="lg"
          title={viewing.title}
          subtitle={viewing.subtitle}
          onClose={() => setViewing(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setViewing(null)}>
                Fermer
              </Button>
              <Button onClick={() => printHtml(viewing.html)}>
                <Printer aria-hidden />
                Imprimer
              </Button>
              <Button
                variant="secondary"
                disabled={pending}
                title="Télécharger ce bulletin en PDF · تحميل هذا الكشف PDF"
                onClick={() => savePdf(viewing, "download")}
              >
                <FileDown aria-hidden />
                PDF
              </Button>
              <Button
                variant="secondary"
                disabled={pending}
                title="Partager ce bulletin en PDF · مشاركة هذا الكشف PDF"
                onClick={() => savePdf(viewing, "share")}
              >
                <Share2 aria-hidden />
                Partager
              </Button>
            </>
          }
        >
          <div className="h-[calc(100dvh-12rem)] min-h-[24rem] overflow-hidden rounded-xl bg-surface-muted/70 p-3">
            <iframe
              title="Bulletin de paie"
              srcDoc={viewing.html}
              className="h-full w-full rounded-lg bg-white shadow-md ring-1 ring-black/5"
            />
          </div>
        </RhModal>
      ) : null}

      {creating ? (
        <NewBulletinDialog
          employees={employees}
          initial={creating === true ? undefined : creating}
          onClose={() => setCreating(false)}
          onReady={(slip) => {
            setCreating(false);
            router.refresh();
            start(async () => {
              const r = await getPayslipBulletinHtml({ slip_id: slip.slip_id, year: slip.year, month: slip.month });
              if (!r.ok) return setError(r.error);
              setViewing({
                title: `Bulletin de paie ${periodLabel(slip.year, slip.month)}`,
                subtitle: `${slip.employee.matricule} · ${slip.employee.name}`,
                html: r.data.html,
                slipId: slip.slip_id,
                year: slip.year,
                month: slip.month,
              });
            });
          }}
        />
      ) : null}
    </div>
  );
}

const DECISION_TEXT: Record<"D1" | "D3" | "D4", string> = {
  D4: "Générer la paie du mois (tous les chantiers). Une paie brouillon est créée ; rien n'est validé, payé ni déclaré.",
  D3: "Recalculer la paie brouillon du mois avec les données actuelles (contrats, rubriques, pointage).",
  D1: "Des règles du mois attendent une approbation : la paie ne peut pas encore être générée. La demande (D1) est ouverte au Centre de décisions.",
};

type DecisionStep = Extract<EmployeeBulletinStep, { kind: "decision" }>;

type BulletinDialogInitial = {
  employeeId: string;
  year: number;
  month: number;
  decision: DecisionStep;
  purpose: "review" | "payment";
};

function justificationFor(year: number, month: number, employee: BulletinEmployee | undefined) {
  return employee ? `Bulletin de paie ${periodLabel(year, month)} de ${employee.matricule} ${employee.name}.` : "";
}

function NewBulletinDialog({
  employees,
  initial,
  onClose,
  onReady,
}: {
  employees: readonly BulletinEmployee[];
  initial?: BulletinDialogInitial;
  onClose: () => void;
  onReady: (slip: { slip_id: string; year: number; month: number; employee: BulletinEmployee }) => void;
}) {
  const now = new Date();
  const [employeeId, setEmployeeId] = useState(initial?.employeeId ?? "");
  const [year, setYear] = useState(initial?.year ?? now.getFullYear());
  const [month, setMonth] = useState(initial?.month ?? now.getMonth() + 1);
  const [error, setError] = useState<string | null>(null);
  const [decision, setDecision] = useState<DecisionStep | null>(initial?.decision ?? null);
  const [justification, setJustification] = useState(() =>
    initial ? justificationFor(initial.year, initial.month, employees.find((e) => e.id === initial.employeeId)) : "",
  );
  const [purpose, setPurpose] = useState<"review" | "payment">(initial?.purpose ?? "payment");
  const [pending, start] = useTransition();
  const employee = employees.find((e) => e.id === employeeId);
  const staleSlipId = decision?.stale_slip_id;
  const valid = Boolean(employee) && month >= 1 && month <= 12 && year >= 2000 && year <= 2100;
  const options = useMemo(
    () => employees.map((e) => ({ value: e.id, label: `${e.matricule} · ${e.name}`, keywords: e.name })),
    [employees],
  );

  function submit() {
    if (!employee) return;
    setError(null);
    start(async () => {
      const r = await requestEmployeeBulletin({ employee_id: employee.id, year, month, purpose });
      if (!r.ok) return setError(r.error);
      if (r.data.kind === "slip") return onReady({ slip_id: r.data.slip_id, year, month, employee });
      setDecision(r.data);
      setJustification(justificationFor(year, month, employee));
    });
  }

  function decide() {
    if (!employee || !decision) return;
    setError(null);
    start(async () => {
      const r = await decideEmployeeBulletin({
        employee_id: employee.id,
        year,
        month,
        purpose,
        decision_id: decision.decision_id,
        justification,
      });
      if (!r.ok) return setError(r.error);
      onReady({ slip_id: r.data.slip_id, year, month, employee });
    });
  }

  return (
    <RhModal
      title="Nouveau bulletin de paie"
      subtitle="Choisissez l'employé et le mois. La paie du mois couvre tous les chantiers où il a travaillé."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {decision && !decision.can_decide ? "Fermer" : "Annuler"}
          </Button>
          {staleSlipId && employee ? (
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => onReady({ slip_id: staleSlipId, year, month, employee })}
            >
              Afficher sans recalculer
            </Button>
          ) : null}
          {!decision ? (
            <Button disabled={pending || !valid} onClick={submit}>
              {pending ? "Recherche…" : "Établir le bulletin"}
            </Button>
          ) : decision.can_decide ? (
            <Button disabled={pending || justification.trim().length < 10} onClick={decide}>
              {pending ? "Calcul de la paie…" : decision.type_code === "D4" ? "Générer et afficher" : "Recalculer et afficher"}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="space-y-3">
        {error ? <RhAlert tone="danger">{error}</RhAlert> : null}
        {decision ? (
          <>
            <RhAlert tone={decision.can_decide ? "info" : "warning"}>
              <p className="font-semibold">
                Décision {decision.type_code} — {periodLabel(year, month)}
              </p>
              {decision.stale_slip_id ? (
                <p className="mt-1">
                  Son bulletin brouillon a été calculé avant les dernières modifications (contrat, rubriques ou
                  pointage) : il doit être recalculé pour être juste.
                </p>
              ) : null}
              <p className="mt-1">{DECISION_TEXT[decision.type_code]}</p>
              {!decision.can_decide && decision.type_code !== "D1" ? (
                <p className="mt-1">
                  Vous êtes à l&apos;origine de la demande : un autre décideur doit la trancher au Centre de décisions.
                  Le bulletin apparaîtra ensuite dans cette liste.
                </p>
              ) : null}
            </RhAlert>
            {decision.can_decide ? (
              <RhField label="Justification de la décision">
                <textarea
                  className={`${rhInput} min-h-20`}
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                />
              </RhField>
            ) : null}
          </>
        ) : null}
        <RhField label={bi("Ce bulletin", "هذا الكشف")}>
          <select
            className={rhInput}
            value={purpose}
            disabled={pending}
            onChange={(e) => {
              setPurpose(e.target.value === "review" ? "review" : "payment");
              setDecision(null);
            }}
          >
            <option value="payment">{bi("Pour paiement", "للصرف")}</option>
            <option value="review">{bi("Pour revue — non payable", "للمراجعة — غير قابل للصرف")}</option>
          </select>
        </RhField>
        <RhField label="Employé">
          <Combobox
            options={options}
            value={employeeId}
            onChange={(v) => {
              setEmployeeId(v);
              setDecision(null);
            }}
            placeholder="Matricule ou nom…"
            disabled={pending}
          />
        </RhField>
        <div className="grid gap-3 sm:grid-cols-2">
          <RhField label="Mois">
            <select
              className={rhInput}
              value={month}
              disabled={pending}
              onChange={(e) => {
                setMonth(Number(e.target.value));
                setDecision(null);
              }}
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {String(m).padStart(2, "0")}
                </option>
              ))}
            </select>
          </RhField>
          <RhField label="Année">
            <input
              className={rhInput}
              type="number"
              min={2000}
              max={2100}
              value={year}
              disabled={pending}
              onChange={(e) => {
                setYear(Number(e.target.value));
                setDecision(null);
              }}
            />
          </RhField>
        </div>
        <p className="text-xs text-foreground/60">
          Le choix vaut pour ce salarié. Un bulletin déjà établi avec le même choix s&apos;affiche directement. Un
          autre choix recalcule son brouillon. Une paie validée ou clôturée ne change plus.
        </p>
      </div>
    </RhModal>
  );
}
