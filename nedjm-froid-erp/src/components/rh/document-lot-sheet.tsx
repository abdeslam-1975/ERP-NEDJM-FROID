"use client";

import { cloneElement, isValidElement, useEffect, useId, useState, useTransition, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Plus, Trash2, TriangleAlert, X } from "lucide-react";
import { useDeleteConfirm } from "@/components/rh/delete-confirm";
import { DayFirstDateField } from "@/components/rh/day-first-date-field";
import { produceDocumentLot } from "@/lib/actions/hr-document-lot";
import { typedDigits } from "@/lib/hr/day-first-date";
import { eligibleEmployeeIds, employeeCoverNote, lotCrew, lotHeadcount, lotOutcomeLine, lotPeriods, lotSpan, pickRenewalSource, suggestContractDates, type LotDateSpan, type LotKind, type LotOutcomeLine, type LotOutcomeTone, type LotSpan } from "@/lib/hr/document-lot";
import { calendarDays } from "@/lib/hr/leave";
import { showsMissionAffectation, showsMissionPoste, type PointageCode } from "@/lib/hr/mission-order";
import { cn } from "@/lib/utils";

export type LotEmployee = {
  id: string;
  matricule: string;
  last_name: string;
  first_name: string;
  last_name_ar: string | null;
  first_name_ar: string | null;
  fiche: boolean;
};

export type LotContractOption = {
  id: string;
  employee_id: string;
  contract_number: string | null;
  start_date: string;
  end_date: string | null;
  status: string;
  affectation_principale: boolean;
  poste_fr: string | null;
  salaire_base_monthly: number;
  salaire_net_ref_monthly: number;
  site_name: string;
};

type LeaveKind = { code: string; fr: string; ar: string };
type SiteOption = { id: string; name_fr: string };

type Draft = {
  key: string;
  kind: "" | LotKind;
  employee_id: string;
  /** Workers who each receive one copy. Absent means the single employee_id still applies. */
  crew?: string[];
  /** How many copies a mission or a leave produces. A contract ignores this and stays at one. */
  count?: number;
  /** `periods` repeats the dates for one worker. `workers` repeats the worker for one pair of dates. */
  span?: LotSpan;
  periods?: LotDateSpan[];
  query: string;
  start_date: string;
  end_date: string;
  poste_fr: string;
  salaire_base: string;
  salaire_net: string;
  pointageCode: PointageCode;
  missionSiteId: string;
  missionPoste: string;
  dest1: string;
  dateDepart: string;
  dateRetour: string;
  motif: string;
  leaveKind: string;
  days: string;
  confirmBalance: boolean;
  settled: boolean;
  result?: { ok: boolean; message: string };
};

const control =
  "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-[15px] font-medium text-black outline-none placeholder:font-medium placeholder:text-slate-700 focus:border-brand focus:ring-4 focus:ring-brand/10 disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-600 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-300";
const fieldLabel = "text-sm font-semibold text-black dark:text-white";
function focusNextField(event: ReactKeyboardEvent<HTMLElement>) {
  if (event.key !== "Enter" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.tagName === "TEXTAREA" || target.tagName === "BUTTON") return;
  if (target instanceof HTMLInputElement && ["hidden", "checkbox", "radio"].includes(target.type)) return;
  const fields = [...event.currentTarget.querySelectorAll<HTMLElement>("input, select, textarea")].filter((field) => {
    if (field.hasAttribute("disabled") || field.tabIndex < 0) return false;
    if (field instanceof HTMLInputElement && ["hidden", "checkbox", "radio"].includes(field.type)) return false;
    return true;
  });
  const index = fields.indexOf(target);
  if (index < 0) return;
  const next = fields[index + 1];
  if (!next) return;
  event.preventDefault();
  next.focus();
  if (next instanceof HTMLInputElement) next.select();
}

function blank(key: string, leaveKind: string): Draft {
  return {
    key,
    kind: "",
    employee_id: "",
    query: "",
    start_date: "",
    end_date: "",
    poste_fr: "",
    salaire_base: "",
    salaire_net: "",
    pointageCode: "MS",
    missionSiteId: "",
    missionPoste: "",
    dest1: "",
    dateDepart: "",
    dateRetour: "",
    motif: "",
    leaveKind,
    days: "",
    confirmBalance: false,
    settled: false,
  };
}

function shown(iso: string | null | undefined) {
  if (!iso) return "ouverte";
  const [y, m, d] = iso.split("-");
  return d && m && y ? `${d}/${m}/${y}` : iso;
}

function moneyOrNull(value: string) {
  const text = value.trim().replace(",", ".");
  if (!text) return null;
  const amount = Number(text);
  return Number.isFinite(amount) && amount >= 0 ? amount : undefined;
}

function personLabel(emp: LotEmployee) {
  return `${emp.matricule} — ${emp.last_name} ${emp.first_name}`.trim();
}

type SheetNotice =
  | { kind: "note"; tone: LotOutcomeTone; title: string; body: string }
  | { kind: "result"; lines: LotOutcomeLine[] };

function rowStatus(lines: LotOutcomeLine[]): { ok: boolean; message: string } {
  const refused = lines.filter((line) => line.tone === "danger").length;
  const warned = lines.filter((line) => line.tone === "warning").length;
  const saved = lines.length - refused;
  if (refused && !saved) return { ok: false, message: "Refusé." };
  if (refused) return { ok: false, message: `${saved} enregistré${saved > 1 ? "s" : ""}, ${refused} refusé${refused > 1 ? "s" : ""}.` };
  if (warned) return { ok: true, message: "Enregistré. L'archive existe déjà." };
  return { ok: true, message: "Enregistré." };
}

export function DocumentLotSheet({
  employees,
  contracts,
  sites,
  leaveKinds,
  today,
  loadError,
  embedded = false,
}: {
  employees: LotEmployee[];
  contracts: LotContractOption[];
  sites: SiteOption[];
  leaveKinds: LeaveKind[];
  today: string;
  loadError?: string;
  /** The window already shows the title, so the sheet keeps only the working rows. */
  embedded?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const confirmDelete = useDeleteConfirm();
  const [seq, setSeq] = useState(1);
  const defaultKind = leaveKinds[0]?.code ?? "";
  const [rows, setRows] = useState<Draft[]>(() => [blank("1", defaultKind)]);
  const [notice, setNotice] = useState<SheetNotice | null>(null);
  useEffect(() => {
    if (!notice) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      setNotice(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [notice]);

  function patch(key: string, next: Partial<Draft>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...next, settled: false, result: undefined } : row)));
  }

  function chooseEmployee(row: Draft, emp: LotEmployee) {
    if (row.kind !== "contrat") {
      const span = lotSpan(row.kind, row.count, row.span);
      const limit = span === "periods" ? 1 : lotHeadcount(row.kind, row.count);
      const crew = lotCrew(row.kind, row.employee_id, row.crew, row.count, span);
      if (crew.includes(emp.id)) {
        patch(row.key, { query: "" });
        return;
      }
      const nextCrew = limit === 1 ? [emp.id] : crew.length >= limit ? crew : [...crew, emp.id];
      patch(row.key, {
        crew: nextCrew,
        employee_id: nextCrew[0] ?? "",
        query: limit === 1 ? personLabel(emp) : "",
      });
      return;
    }
    const source = pickRenewalSource(contracts.filter((contract) => contract.employee_id === emp.id));
    const dates = source ? suggestContractDates(source, today) : { start_date: "", end_date: "" };
    patch(row.key, {
      employee_id: emp.id,
      query: personLabel(emp),
      start_date: dates.start_date,
      poste_fr: source?.poste_fr ?? "",
      salaire_base: source ? String(source.salaire_base_monthly) : "",
      salaire_net: source ? String(source.salaire_net_ref_monthly) : "",
    });
  }

  function changeFields(row: Draft, next: Partial<Draft>) {
    const merged = { ...row, ...next };
    if (merged.kind && merged.kind !== "contrat") {
      const allowed = eligibleFor(merged);
      const crew = lotCrew(merged.kind, merged.employee_id, merged.crew, merged.count, merged.span).filter((id) => allowed.has(id));
      const previous = lotCrew(row.kind, row.employee_id, row.crew, merged.count, merged.span);
      if (crew.join("|") !== previous.join("|")) next = { ...next, crew, employee_id: crew[0] ?? "" };
    }
    patch(row.key, next);
  }

  function removeEmployee(row: Draft, id: string) {
    const span = lotSpan(row.kind, row.count, row.span);
    const crew = lotCrew(row.kind, row.employee_id, row.crew, row.count, span).filter((item) => item !== id);
    const many = span === "workers" && lotHeadcount(row.kind, row.count) > 1;
    const only = crew.length === 1 ? employees.find((emp) => emp.id === crew[0]) : undefined;
    patch(row.key, {
      crew,
      employee_id: crew[0] ?? "",
      query: !many && only ? personLabel(only) : "",
    });
  }

  function eligibleFor(row: Draft) {
    if (!row.kind) return new Set<string>();
    if (lotSpan(row.kind, row.count, row.span) !== "periods") {
      return eligibleEmployeeIds(row.kind, employees, contracts, periodFor(row));
    }
    const ranges = rowRanges(row).filter((range) => /^\d{4}-\d{2}-\d{2}$/.test(range.start));
    if (!ranges.length) return eligibleEmployeeIds(row.kind, employees, contracts);
    return ranges.reduce<Set<string> | null>((ids, range) => {
      const end = range.end >= range.start ? range.end : range.start;
      const set = eligibleEmployeeIds(row.kind as LotKind, employees, contracts, { start: range.start, end });
      if (!ids) return set;
      return new Set([...ids].filter((id) => set.has(id)));
    }, null) ?? new Set<string>();
  }

  function submit(onlyKey?: string) {
    setNotice(null);
    const active = rows.filter((row) => (onlyKey ? row.key === onlyKey : row.kind || row.employee_id));
    if (!active.length) {
      setNotice({
        kind: "note",
        tone: "warning",
        title: "Ligne incomplète",
        body: "Choisissez un document et un employé sur au moins une ligne.",
      });
      return;
    }
    const problems = new Map<string, string>();
    const payload: unknown[] = [];
    const slots: { key: string; employeeId: string; periodIndex: number }[] = [];
    for (const row of active) {
      if (row.settled) continue;
      const problem = problemOf(row);
      if (problem) {
        problems.set(row.key, problem);
        continue;
      }
      if (row.kind !== "contrat" && lotSpan(row.kind, row.count, row.span) === "periods") {
        rowRanges(row).forEach((range, periodIndex) => {
          slots.push({ key: row.key, employeeId: row.employee_id, periodIndex });
          payload.push(payloadOf(row, range));
        });
        continue;
      }
      const ids = row.kind === "contrat" ? [row.employee_id] : lotCrew(row.kind, row.employee_id, row.crew, row.count, "workers");
      for (const employeeId of ids) {
        slots.push({ key: row.key, employeeId, periodIndex: 0 });
        payload.push(payloadOf({ ...row, employee_id: employeeId }));
      }
    }
    if (payload.length > 40) {
      setNotice({
        kind: "note",
        tone: "warning",
        title: "Trop de documents",
        body: "40 documents au maximum par enregistrement.",
      });
      return;
    }
    setRows((current) =>
      current.map((row) => (problems.has(row.key) ? { ...row, result: { ok: false, message: problems.get(row.key) ?? "" } } : row)),
    );
    if (!payload.length) {
      setNotice(
        problems.size
          ? { kind: "note", tone: "warning", title: "Lignes à corriger", body: "Corrigez les lignes signalées avant d'enregistrer." }
          : { kind: "note", tone: "success", title: "Déjà établi", body: "Ces lignes sont déjà établies." },
      );
      return;
    }
    start(async () => {
      const result = await produceDocumentLot({ rows: payload });
      if (!result.ok) {
        setNotice({ kind: "note", tone: "danger", title: "Enregistrement impossible", body: result.error });
        return;
      }
      const done = result.data.results.some((item) => item.ok);
      setRows((current) =>
        current.map((row) => {
          const mine = result.data.results.filter((item) => slots[item.index]?.key === row.key);
          if (!mine.length) return row;
          const status = rowStatus(mine.map((item) => lotOutcomeLine(item.message, item.ok)));
          const message = status.message;
          if (lotSpan(row.kind, row.count, row.span) === "periods") {
            const failedIndexes = new Set(mine.filter((item) => !item.ok).map((item) => slots[item.index]?.periodIndex));
            if (!failedIndexes.size) return { ...row, settled: status.ok, result: { ok: status.ok, message } };
            const kept = rowRanges(row).filter((_, index) => failedIndexes.has(index));
            const count = Math.max(kept.length, 1);
            const first = kept[0] ?? { start: "", end: "" };
            if (count < 2) {
              return {
                ...row,
                settled: false,
                span: "workers" as const,
                count: 1,
                periods: undefined,
                dateDepart: row.kind === "mission" ? first.start : row.dateDepart,
                dateRetour: row.kind === "mission" ? first.end : row.dateRetour,
                start_date: row.kind === "conge" ? first.start : row.start_date,
                end_date: row.kind === "conge" ? first.end : row.end_date,
                result: { ok: false, message },
              };
            }
            return { ...row, settled: false, count, periods: kept, result: { ok: false, message } };
          }
          const failedIds = mine.filter((item) => !item.ok).map((item) => slots[item.index]?.employeeId ?? "").filter(Boolean);
          if (!failedIds.length) return { ...row, settled: status.ok, result: { ok: status.ok, message } };
          return {
            ...row,
            settled: false,
            crew: failedIds,
            employee_id: failedIds[0] ?? "",
            count: Math.max(failedIds.length, 1),
            query: "",
            result: { ok: false, message },
          };
        }),
      );
      setNotice({
        kind: "result",
        lines: result.data.results.map((item) => {
          const line = lotOutcomeLine(item.message, item.ok);
          const person = employees.find((emp) => emp.id === slots[item.index]?.employeeId);
          return person ? { ...line, title: `${line.title} · ${personLabel(person)}` } : line;
        }),
      });
      if (done) router.refresh();
    });
  }

  return (
    <section
      className={embedded ? "space-y-4" : "ui-panel overflow-visible rounded-[calc(var(--radius-2xl)+0.5rem)] border"}
      onKeyDown={focusNextField}
    >
      {embedded ? null : (
        <div className="border-b border-border/70 px-4 py-4 sm:px-6">
          <div className="max-w-3xl space-y-1">
            <h3 className="font-display text-lg font-semibold text-black dark:text-white">Préparation groupée</h3>
            <p className="text-sm font-medium leading-relaxed text-slate-800 dark:text-slate-100">
              Chaque document ne propose que les employés qui remplissent sa condition. Indiquez d&apos;abord la période : la liste se limite
              au contrat qui la couvre.
            </p>
            <p className="text-sm font-medium leading-relaxed text-slate-800 dark:text-slate-100" dir="rtl">
              كل وثيقة تعرض فقط العمال الذين تتوفر فيهم شروطها. حدّدوا الفترة أولاً فيظهر من يغطي عقده تلك الفترة.
            </p>
          </div>
        </div>
      )}
      {loadError ? <p className="px-4 py-3 text-sm text-alert-critical sm:px-6">{loadError}</p> : null}
      {notice ? <LotNoticeCard notice={notice} onClose={() => setNotice(null)} /> : null}
      <div className={embedded ? "space-y-3" : "space-y-3 px-4 py-4 sm:px-6"}>
        {rows.map((row) => {
          const source = row.employee_id
            ? pickRenewalSource(contracts.filter((contract) => contract.employee_id === row.employee_id))
            : null;
          const allowed = row.kind ? eligibleFor(row) : new Set<string>();
          const choices = employees.filter((emp) => allowed.has(emp.id));
          return (
            <article
              key={row.key}
              className={cn(
                "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900",
                row.settled && "opacity-70",
              )}
            >
              <div className="mb-5 flex items-end gap-3 border-b border-slate-200 pb-4 dark:border-slate-700">
                <div className="flex w-full max-w-sm flex-col gap-1.5">
                  <label className={fieldLabel} htmlFor={`lot-doc-${row.key}`}>
                    Document
                  </label>
                  <select
                    id={`lot-doc-${row.key}`}
                    aria-label="Document"
                    className={control}
                    value={row.kind}
                    disabled={row.settled}
                    onChange={(event) => {
                      const kind = event.target.value as Draft["kind"];
                      const still = kind ? eligibleFor({ ...row, kind }) : new Set<string>();
                      const crew = lotCrew(kind, row.employee_id, row.crew, row.count, row.span).filter((id) => still.has(id));
                      const kept = crew[0] ? employees.find((emp) => emp.id === crew[0]) : undefined;
                      const many = lotSpan(kind, row.count, row.span) === "workers" && lotHeadcount(kind, row.count) > 1;
                      patch(row.key, {
                        kind,
                        count: kind === "contrat" ? 1 : row.count,
                        crew: kind === "contrat" ? undefined : crew,
                        employee_id: crew[0] ?? "",
                        query: kept && !many ? personLabel(kept) : "",
                      });
                    }}
                  >
                    <option value="">Choisir…</option>
                    <option value="contrat">Contrat de travail</option>
                    <option value="mission">Ordre de mission</option>
                    <option value="conge">Titre de congé</option>
                  </select>
                </div>
                <button
                  type="button"
                  aria-label="Retirer la ligne"
                  className="ml-auto inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-600 dark:text-slate-200"
                  onClick={() => {
                    void confirmDelete({
                      message: "Retirer cette ligne ?",
                      confirmLabel: "Retirer",
                    }).then((ok) => {
                      if (!ok) return;
                      setRows((current) => (current.length === 1 ? [blank(`n${seq + 1}`, defaultKind)] : current.filter((item) => item.key !== row.key)));
                    });
                  }}
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </div>
              {row.kind ? (
                <VariableCells
                  row={row}
                  source={source}
                  sites={sites}
                  leaveKinds={leaveKinds}
                  choices={choices}
                  people={employees}
                  noteFor={(emp) => (row.kind ? employeeCoverNote(row.kind, emp, contracts, coverPeriods(row)) : null)}
                  disabled={row.settled}
                  onChange={(next) => changeFields(row, next)}
                  onQuery={(query) =>
                    patch(
                      row.key,
                      lotSpan(row.kind, row.count, row.span) === "workers" && lotHeadcount(row.kind, row.count) > 1
                        ? { query }
                        : { query, employee_id: "", crew: [] },
                    )
                  }
                  onPick={(emp) => chooseEmployee(row, emp)}
                  onRemove={(id) => removeEmployee(row, id)}
                />
              ) : (
                <p className="text-sm font-medium text-black dark:text-white">Choisissez d&apos;abord le document.</p>
              )}
              {row.result ? (
                <p className={cn("mt-3 text-sm font-medium", row.result.ok ? "text-emerald-700 dark:text-emerald-300" : "text-alert-critical")}>
                  {row.result.message}
                </p>
              ) : null}
              {row.kind ? (
                <div className="mt-5 flex justify-end border-t border-slate-200 pt-4 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => submit(row.key)}
                    disabled={pending || row.settled}
                    className="inline-flex h-11 items-center justify-center rounded-lg bg-brand px-5 text-sm font-semibold text-white shadow-sm shadow-brand/20 hover:bg-brand-hover disabled:opacity-50"
                  >
                    {row.settled ? "Enregistré" : pending ? "Enregistrement…" : lotHeadcount(row.kind, row.count) > 1 ? `Enregistrer (${lotHeadcount(row.kind, row.count)})` : "Enregistrer"}
                  </button>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
      <div className={cn("flex flex-wrap items-center justify-between gap-3", embedded ? "" : "px-4 pb-4 sm:px-6")}>
        <button
          type="button"
          className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-black hover:bg-slate-100 dark:text-white dark:hover:bg-slate-800"
          onClick={() => {
            setSeq((value) => value + 1);
            setRows((current) => [...current, blank(`n${seq + 1}`, defaultKind)]);
          }}
        >
          <Plus className="size-4" aria-hidden />
          Ajouter une ligne
        </button>
        <button
          type="button"
          onClick={() => submit()}
          disabled={pending}
          className="inline-flex h-11 items-center justify-center rounded-lg bg-brand px-5 text-sm font-semibold text-white shadow-sm shadow-brand/20 hover:bg-brand-hover disabled:opacity-50"
        >
          {pending ? "Établissement…" : "Établir la sélection"}
        </button>
      </div>
    </section>
  );
}

const NOTICE_TONE = {
  success: {
    icon: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300",
    count: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    rule: "border-l-emerald-500",
  },
  warning: {
    icon: "bg-amber-500/12 text-amber-600 dark:text-amber-300",
    count: "bg-amber-500/10 text-amber-800 dark:text-amber-200",
    rule: "border-l-amber-500",
  },
  danger: {
    icon: "bg-rose-500/12 text-rose-600 dark:text-rose-300",
    count: "bg-rose-500/10 text-rose-700 dark:text-rose-300",
    rule: "border-l-rose-500",
  },
} as const;

function LotNoticeCard({ notice, onClose }: { notice: SheetNotice; onClose: () => void }) {
  const lines = notice.kind === "result" ? notice.lines : [];
  const saved = lines.filter((line) => line.tone !== "danger").length;
  const warned = lines.filter((line) => line.tone === "warning").length;
  const refused = lines.filter((line) => line.tone === "danger").length;
  const tone: LotOutcomeTone =
    notice.kind === "note" ? notice.tone : refused && !saved ? "danger" : warned || refused ? "warning" : "success";
  const Icon = tone === "success" ? CircleCheck : tone === "warning" ? TriangleAlert : CircleAlert;
  const title =
    notice.kind === "note"
      ? notice.title
      : tone === "success"
        ? "Documents enregistrés"
        : tone === "danger"
          ? "Enregistrement refusé"
          : "Enregistrement terminé";
  const arabic =
    notice.kind === "note"
      ? ""
      : tone === "success"
        ? "تم حفظ الوثائق."
        : tone === "danger"
          ? "لم تُحفظ الوثائق."
          : "حُفظت الوثائق. بعض الأرشيف لم يُضف لأن أرشيفاً من نفس النوع موجود مسبقاً.";
  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lot-notice-title"
        className="flex max-h-[min(82vh,680px)] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-white/50 bg-surface shadow-[0_28px_80px_-24px_rgba(15,23,42,0.55)] ring-1 ring-black/5"
      >
        <div className="h-1 w-full bg-gradient-to-r from-brand via-[#5b8aff] to-brand/40" />
        <div className="px-6 pt-7 pb-4 text-center">
          <span className={cn("mx-auto mb-4 inline-flex size-14 items-center justify-center rounded-2xl", NOTICE_TONE[tone].icon)}>
            <Icon className="size-7" aria-hidden />
          </span>
          <h3 id="lot-notice-title" className="font-display text-xl font-semibold tracking-tight text-foreground">
            {title}
          </h3>
          {arabic ? (
            <p className="mt-1 text-sm text-foreground/55" dir="rtl">
              {arabic}
            </p>
          ) : null}
          {notice.kind === "note" && notice.body ? <p className="mt-3 text-sm leading-relaxed text-foreground/70">{notice.body}</p> : null}
          {lines.length ? (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", NOTICE_TONE.success.count)}>
                {saved} enregistré{saved > 1 ? "s" : ""}
              </span>
              {warned ? (
                <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", NOTICE_TONE.warning.count)}>
                  {warned} archive{warned > 1 ? "s" : ""} déjà présente{warned > 1 ? "s" : ""}
                </span>
              ) : null}
              {refused ? (
                <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", NOTICE_TONE.danger.count)}>
                  {refused} refusé{refused > 1 ? "s" : ""}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        {lines.length ? (
          <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 pb-2">
            {lines.map((line, index) => (
              <li key={`${line.title}-${index}`} className={cn("rounded-2xl border border-border/60 border-l-4 bg-surface-muted/35 px-3.5 py-3 text-left", NOTICE_TONE[line.tone].rule)}>
                <p className="text-sm font-semibold text-foreground">{line.title}</p>
                {line.detail ? <p className="mt-1 text-sm leading-relaxed text-foreground/65">{line.detail}</p> : null}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="px-5 pt-3 pb-5">
          <button
            type="button"
            autoFocus
            onClick={onClose}
            className="inline-flex h-11 w-full items-center justify-center rounded-2xl bg-brand text-sm font-semibold text-white shadow-sm shadow-brand/20 hover:bg-brand-hover"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

function rowRanges(row: Draft): LotDateSpan[] {
  const shared = row.kind === "conge" ? { start: row.start_date, end: row.end_date } : { start: row.dateDepart, end: row.dateRetour };
  return lotPeriods(row.kind, row.count, row.span, shared, row.periods);
}

function periodFor(row: Draft): { start: string; end: string } | undefined {
  if (row.kind === "mission" && /^\d{4}-\d{2}-\d{2}$/.test(row.dateDepart)) {
    const end = row.dateRetour && row.dateRetour >= row.dateDepart ? row.dateRetour : row.dateDepart;
    return { start: row.dateDepart, end };
  }
  if (
    row.kind === "conge" &&
    /^\d{4}-\d{2}-\d{2}$/.test(row.start_date) &&
    /^\d{4}-\d{2}-\d{2}$/.test(row.end_date) &&
    row.end_date >= row.start_date
  ) {
    return { start: row.start_date, end: row.end_date };
  }
  return undefined;
}

function coverPeriods(row: Draft): { start: string; end: string }[] {
  if (lotSpan(row.kind, row.count, row.span) === "periods") {
    return rowRanges(row).filter((range) => /^\d{4}-\d{2}-\d{2}$/.test(range.start));
  }
  const one = periodFor(row);
  return one ? [one] : [];
}

function listHint(row: Draft) {
  if (row.kind === "contrat") return "Fiche enregistrée et contrat principal.";
  if (periodFor(row)) return "Contrat ouvert qui couvre cette période.";
  return "Contrat ouvert. Les dates limitent ensuite la liste à la période.";
}

function emptyHint(row: Draft) {
  if (row.kind === "contrat") return "Aucun employé avec une fiche et un contrat principal.";
  if (periodFor(row)) return "Aucun contrat ne couvre cette période.";
  return "Aucun employé sous contrat ouvert.";
}

function problemOf(row: Draft) {
  if (!row.kind) return "Choisissez le document.";
  const copies = lotHeadcount(row.kind, row.count);
  const span = lotSpan(row.kind, row.count, row.span);
  const crew = lotCrew(row.kind, row.employee_id, row.crew, row.count, span);
  if (row.kind === "contrat" && !row.employee_id) return "Choisissez l'employé par son nom ou son matricule.";
  if (row.kind !== "contrat" && span === "periods" && crew.length !== 1) return "Choisissez l'employé par son nom ou son matricule.";
  if (row.kind !== "contrat" && span === "workers" && crew.length !== copies) {
    return copies === 1
      ? "Choisissez l'employé par son nom ou son matricule."
      : `Choisissez ${copies} employés. ${crew.length} pour l'instant.`;
  }
  if (row.kind === "contrat") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.start_date)) return "Date de début requise.";
    if (row.end_date && row.end_date < row.start_date) return "La fin précède le début.";
    if (moneyOrNull(row.salaire_base) === undefined || moneyOrNull(row.salaire_net) === undefined) return "Montant de salaire invalide.";
  }
  if (row.kind === "mission") {
    if (!row.dest1.trim()) return "La destination est obligatoire.";
    const ranges = rowRanges(row);
    for (let index = 0; index < ranges.length; index += 1) {
      const range = ranges[index];
      const label = ranges.length > 1 ? `Période ${index + 1} : ` : "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(range.start)) return `${label}Date de départ obligatoire.`;
      if (range.end && range.end <= range.start) return `${label}Le retour doit suivre le départ.`;
    }
    if (showsMissionAffectation(row.pointageCode) && !row.missionSiteId) return "Choisissez le chantier de la mission.";
    if (showsMissionPoste(row.pointageCode) && !row.missionPoste.trim()) return "Indiquez le poste de la mission.";
  }
  if (row.kind === "conge") {
    if (!row.leaveKind) return "Choisissez la nature du congé.";
    const ranges = rowRanges(row);
    for (let index = 0; index < ranges.length; index += 1) {
      const range = ranges[index];
      const label = ranges.length > 1 ? `Période ${index + 1} : ` : "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(range.start) || !/^\d{4}-\d{2}-\d{2}$/.test(range.end)) return `${label}Dates du congé requises.`;
      if (range.end < range.start) return `${label}La fin précède le début.`;
    }
  }
  return "";
}

function payloadOf(row: Draft, range?: LotDateSpan) {
  if (row.kind === "contrat") {
    return {
      kind: "contrat" as const,
      employee_id: row.employee_id,
      start_date: row.start_date,
      end_date: row.end_date,
      poste_fr: row.poste_fr,
      salaire_base_monthly: moneyOrNull(row.salaire_base),
      salaire_net_ref_monthly: moneyOrNull(row.salaire_net),
    };
  }
  if (row.kind === "mission") {
    return {
      kind: "mission" as const,
      employee_id: row.employee_id,
      pointageCode: row.pointageCode,
      missionSiteId: row.missionSiteId,
      missionPoste: row.missionPoste,
      dest1: row.dest1.trim(),
      dateDepart: range?.start ?? row.dateDepart,
      dateRetour: range?.end ?? row.dateRetour,
      motif: row.motif,
    };
  }
  return {
    kind: "conge" as const,
    employee_id: row.employee_id,
    leaveKind: row.leaveKind,
    start_date: range?.start ?? row.start_date,
    end_date: range?.end ?? row.end_date,
    days: range?.start && range?.end ? String(calendarDays(range.start, range.end)) : row.days,
    confirmBalance: row.confirmBalance,
  };
}

function EmployeePick({
  row,
  choices,
  people,
  noteFor,
  disabled,
  onQuery,
  onPick,
  onRemove,
}: {
  row: Draft;
  choices: LotEmployee[];
  people: LotEmployee[];
  noteFor: (emp: LotEmployee) => string | null;
  disabled: boolean;
  onQuery: (query: string) => void;
  onPick: (emp: LotEmployee) => void;
  onRemove: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const span = lotSpan(row.kind, row.count, row.span);
  const many = span === "workers" && lotHeadcount(row.kind, row.count) > 1;
  const crew = lotCrew(row.kind, row.employee_id, row.crew, row.count, span);
  const needle = row.query.trim().toLocaleLowerCase("fr");
  const selected = choices.find((emp) => emp.id === row.employee_id);
  const browsing = !needle || (!many && selected && needle === personLabel(selected).toLocaleLowerCase("fr"));
  const pool = many ? choices.filter((emp) => !crew.includes(emp.id)) : choices;
  const found = (browsing ? pool : people.filter((emp) => personHay(emp).includes(needle))).slice(0, 12);
  const named = (id: string) => people.find((emp) => emp.id === id);
  return (
    <Mini label="Employé">
      <div className="relative">
        {many && crew.length ? (
          <ul className="mb-2 flex flex-wrap gap-1.5">
            {crew.map((id) => {
              const emp = named(id);
              return (
                <li key={id}>
                  <button
                    type="button"
                    disabled={disabled}
                    className="inline-flex max-w-full items-center gap-1 rounded-full bg-brand-muted px-2.5 py-1 text-left text-xs font-semibold text-foreground disabled:opacity-60"
                    onClick={() => onRemove(id)}
                  >
                    <span className="truncate">{emp ? personLabel(emp) : id}</span>
                    <X className="size-3 shrink-0" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
        <input
          aria-label="Employé"
          className={control}
          placeholder={many ? "Ajouter un nom ou un matricule" : "Nom ou matricule"}
          value={row.query}
          disabled={disabled || (many && crew.length >= lotHeadcount(row.kind, row.count))}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          onChange={(event) => {
            onQuery(event.target.value);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || !open || !found[0] || noteFor(found[0])) return;
            event.preventDefault();
            event.stopPropagation();
            onPick(found[0]);
            setOpen(false);
          }}
        />
        <p className="mt-1.5 text-sm font-medium text-slate-800 dark:text-slate-100">
          {span === "periods"
            ? `Même employé, un document par période. ${listHint(row)}`
            : many
              ? `${crew.length} / ${lotHeadcount(row.kind, row.count)} · même dates, un document par employé. ${listHint(row)}`
              : listHint(row)}
        </p>
        {open && !disabled ? (
          <ul className="mt-1 max-h-56 w-full overflow-auto rounded-xl border border-border/80 bg-surface shadow-lg">
            {found.length ? (
              found.map((emp) => {
                const note = noteFor(emp);
                return (
                  <li key={emp.id}>
                    {note ? (
                      <div className="px-3 py-2.5 text-left">
                        <p className="text-sm font-medium text-black dark:text-white">{personLabel(emp)}</p>
                        <p className="mt-0.5 text-xs font-medium text-amber-800 dark:text-amber-200">{note}</p>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="block w-full px-3 py-2.5 text-left text-sm font-medium text-black hover:bg-brand-muted dark:text-white"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          onPick(emp);
                          setOpen(false);
                        }}
                      >
                        {personLabel(emp)}
                      </button>
                    )}
                  </li>
                );
              })
            ) : (
              <li className="px-3 py-2.5 text-sm font-medium text-black dark:text-white">
                {needle ? "Aucun employé ne correspond." : emptyHint(row)}
              </li>
            )}
          </ul>
        ) : null}
      </div>
    </Mini>
  );
}

function personHay(emp: LotEmployee) {
  return [emp.matricule, emp.last_name, emp.first_name, emp.last_name_ar, emp.first_name_ar]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase("fr");
}

function VariableCells({
  row,
  source,
  sites,
  leaveKinds,
  choices,
  people,
  noteFor,
  disabled,
  onChange,
  onQuery,
  onPick,
  onRemove,
}: {
  row: Draft;
  source: LotContractOption | null;
  sites: SiteOption[];
  leaveKinds: LeaveKind[];
  choices: LotEmployee[];
  people: LotEmployee[];
  noteFor: (emp: LotEmployee) => string | null;
  disabled: boolean;
  onChange: (next: Partial<Draft>) => void;
  onQuery: (query: string) => void;
  onPick: (emp: LotEmployee) => void;
  onRemove: (id: string) => void;
}) {
  const employee = (
    <EmployeePick row={row} choices={choices} people={people} noteFor={noteFor} disabled={disabled} onQuery={onQuery} onPick={onPick} onRemove={onRemove} />
  );
  const count = lotHeadcount(row.kind, row.count);
  const span = lotSpan(row.kind, row.count, row.span);
  function sharedDates(): LotDateSpan {
    return row.kind === "conge" ? { start: row.start_date, end: row.end_date } : { start: row.dateDepart, end: row.dateRetour };
  }
  function sized(nextSpan: LotSpan, nextCount: number): Partial<Draft> {
    const shared = sharedDates();
    if (nextSpan === "periods" && nextCount > 1) {
      const periods = lotPeriods(row.kind, nextCount, "periods", shared, row.periods);
      const id = row.employee_id || lotCrew(row.kind, row.employee_id, row.crew, nextCount, "workers")[0] || "";
      const emp = people.find((person) => person.id === id);
      const first = periods[0] ?? { start: "", end: "" };
      return {
        count: nextCount,
        span: "periods",
        periods,
        crew: id ? [id] : [],
        employee_id: id,
        query: emp ? personLabel(emp) : "",
        dateDepart: row.kind === "mission" ? first.start : row.dateDepart,
        dateRetour: row.kind === "mission" ? first.end : row.dateRetour,
        start_date: row.kind === "conge" ? first.start : row.start_date,
        end_date: row.kind === "conge" ? first.end : row.end_date,
      };
    }
    const first = lotPeriods(row.kind, row.count, row.span, shared, row.periods)[0] ?? shared;
    const crew = lotCrew(row.kind, row.employee_id, row.crew, nextCount, "workers");
    const only = nextCount === 1 ? people.find((person) => person.id === crew[0]) : undefined;
    const start = first.start || shared.start;
    const end = first.end || shared.end;
    return {
      count: nextCount,
      span: "workers",
      periods: undefined,
      crew,
      employee_id: crew[0] ?? "",
      query: only ? personLabel(only) : "",
      ...(row.kind === "conge"
        ? { start_date: start, end_date: end, days: start && end ? String(calendarDays(start, end)) : row.days }
        : { dateDepart: start, dateRetour: end }),
    };
  }
  function setPeriod(index: number, patchDates: Partial<LotDateSpan>) {
    const periods = lotPeriods(row.kind, row.count, "periods", sharedDates(), row.periods).map((period, position) =>
      position === index ? { ...period, ...patchDates } : period,
    );
    const first = periods[0] ?? { start: "", end: "" };
    onChange({
      periods,
      span: "periods",
      ...(row.kind === "conge"
        ? {
            start_date: first.start,
            end_date: first.end,
            days: first.start && first.end ? String(calendarDays(first.start, first.end)) : row.days,
          }
        : { dateDepart: first.start, dateRetour: first.end }),
    });
  }
  const copies = (
    <Mini label="Nombre">
      <input
        aria-label="Nombre"
        className={control}
        value={String(count)}
        disabled={disabled}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          const digits = typedDigits(event.target.value, 2);
          onChange(sized(span, lotHeadcount(row.kind, digits ? Number(digits) : 1)));
        }}
      />
    </Mini>
  );
  const countLine = (
    <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
      {copies}
      <div className="flex flex-col gap-1.5">
        <span className={fieldLabel}>Répartition</span>
        <div className="flex h-11 w-fit items-center rounded-lg border border-slate-300 bg-white p-1 dark:border-slate-600 dark:bg-slate-900" role="group" aria-label="Répartition">
          <button
            type="button"
            aria-pressed={span === "workers"}
            disabled={disabled}
            className={cn("h-9 rounded-md px-3 text-sm font-semibold", span === "workers" ? "bg-brand text-white" : "text-black dark:text-white")}
            onClick={() => onChange(sized("workers", count))}
          >
            Employés
          </button>
          <button
            type="button"
            aria-pressed={span === "periods"}
            disabled={disabled}
            className={cn("h-9 rounded-md px-3 text-sm font-semibold", span === "periods" ? "bg-brand text-white" : "text-black dark:text-white")}
            onClick={() => onChange(sized("periods", Math.max(count, 2)))}
          >
            Périodes
          </button>
        </div>
      </div>
    </div>
  );
  const periodRows = span === "periods" ? lotPeriods(row.kind, row.count, "periods", sharedDates(), row.periods) : [];
  const missionExtra = showsMissionAffectation(row.pointageCode) || showsMissionPoste(row.pointageCode);
  if (row.kind === "contrat") {
    return (
      <div className="space-y-4">
        {employee}
        <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
          {source
            ? `Contrat ${source.contract_number ?? "sans numéro"} · ${source.site_name || "—"} · ${shown(source.start_date)} → ${shown(source.end_date)}. L'ancien reste enregistré.`
            : "Choisissez l'employé pour reprendre son contrat principal."}
        </p>
        <FieldLine>
          <Mini label="Début">
            <DayFirstDateField className={control} value={row.start_date} disabled={disabled || !source} onChange={(start_date) => onChange({ start_date })} />
          </Mini>
          <Mini label="Fin">
            <DayFirstDateField className={control} value={row.end_date} disabled={disabled || !source} onChange={(end_date) => onChange({ end_date })} />
          </Mini>
        </FieldLine>
        <FieldLine cols={3}>
          <Mini label="Poste">
            <input className={control} value={row.poste_fr} disabled={disabled || !source} onChange={(event) => onChange({ poste_fr: event.target.value })} />
          </Mini>
          <Mini label="Base">
            <input className={control} inputMode="decimal" value={row.salaire_base} disabled={disabled || !source} onChange={(event) => onChange({ salaire_base: event.target.value })} />
          </Mini>
          <Mini label="Net">
            <input className={control} inputMode="decimal" value={row.salaire_net} disabled={disabled || !source} onChange={(event) => onChange({ salaire_net: event.target.value })} />
          </Mini>
        </FieldLine>
      </div>
    );
  }
  if (row.kind === "mission") {
    return (
      <div className="space-y-4">
        {countLine}
        {employee}
        {span === "periods" ? (
          <div className="space-y-4">
            {periodRows.map((range, index) => (
              <FieldLine key={index}>
                <Mini label={`Départ ${index + 1}`}>
                  <DayFirstDateField className={control} value={range.start} disabled={disabled} onChange={(start) => setPeriod(index, { start })} />
                </Mini>
                <Mini label={`Retour ${index + 1}`}>
                  <DayFirstDateField className={control} value={range.end} disabled={disabled} onChange={(end) => setPeriod(index, { end })} />
                </Mini>
              </FieldLine>
            ))}
          </div>
        ) : (
          <FieldLine>
            <Mini label="Départ">
              <DayFirstDateField className={control} value={row.dateDepart} disabled={disabled} onChange={(dateDepart) => onChange({ dateDepart })} />
            </Mini>
            <Mini label="Retour">
              <DayFirstDateField className={control} value={row.dateRetour} disabled={disabled} onChange={(dateRetour) => onChange({ dateRetour })} />
            </Mini>
          </FieldLine>
        )}
        <FieldLine>
          <Mini label="Destination">
            <input className={control} value={row.dest1} disabled={disabled} onChange={(event) => onChange({ dest1: event.target.value })} />
          </Mini>
          <Mini label="Code">
            <select className={control} value={row.pointageCode} disabled={disabled} onChange={(event) => onChange({ pointageCode: event.target.value as PointageCode })}>
              <option value="MS">MS</option>
              <option value="CH">CH</option>
              <option value="HP">HP</option>
              <option value="CH-HP">CH-HP</option>
            </select>
          </Mini>
        </FieldLine>
        {missionExtra ? (
          <FieldLine>
            {showsMissionAffectation(row.pointageCode) ? (
              <Mini label="Chantier">
                <select className={control} value={row.missionSiteId} disabled={disabled} onChange={(event) => onChange({ missionSiteId: event.target.value })}>
                  <option value="">—</option>
                  {sites.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.name_fr}
                    </option>
                  ))}
                </select>
              </Mini>
            ) : null}
            {showsMissionPoste(row.pointageCode) ? (
              <Mini label="Poste mission">
                <input className={control} value={row.missionPoste} disabled={disabled} onChange={(event) => onChange({ missionPoste: event.target.value })} />
              </Mini>
            ) : null}
          </FieldLine>
        ) : null}
        <Mini label="Motif">
          <input className={control} value={row.motif} disabled={disabled} onChange={(event) => onChange({ motif: event.target.value })} />
        </Mini>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {countLine}
      {employee}
      {span === "periods" ? (
        <div className="space-y-4">
          {periodRows.map((range, index) => (
            <FieldLine key={index} cols={3}>
              <Mini label={`Du ${index + 1}`}>
                <DayFirstDateField className={control} value={range.start} disabled={disabled} onChange={(start) => setPeriod(index, { start })} />
              </Mini>
              <Mini label={`Au ${index + 1}`}>
                <DayFirstDateField className={control} value={range.end} disabled={disabled} onChange={(end) => setPeriod(index, { end })} />
              </Mini>
              <Mini label="Jours">
                <input
                  className={control}
                  readOnly
                  tabIndex={-1}
                  value={range.start && range.end && range.end >= range.start ? String(calendarDays(range.start, range.end)) : ""}
                />
              </Mini>
            </FieldLine>
          ))}
        </div>
      ) : (
        <FieldLine cols={3}>
          <Mini label="Du">
            <DayFirstDateField
              className={control}
              value={row.start_date}
              disabled={disabled}
              onChange={(start_date) => onChange({ start_date, days: start_date && row.end_date ? String(calendarDays(start_date, row.end_date)) : row.days })}
            />
          </Mini>
          <Mini label="Au">
            <DayFirstDateField
              className={control}
              value={row.end_date}
              disabled={disabled}
              onChange={(end_date) => onChange({ end_date, days: row.start_date && end_date ? String(calendarDays(row.start_date, end_date)) : row.days })}
            />
          </Mini>
          <Mini label="Jours">
            <input className={control} value={row.days} disabled={disabled} onChange={(event) => onChange({ days: event.target.value })} />
          </Mini>
        </FieldLine>
      )}
      <FieldLine>
        <Mini label="Nature">
          <select className={control} value={row.leaveKind} disabled={disabled} onChange={(event) => onChange({ leaveKind: event.target.value })}>
            {leaveKinds.map((kind) => (
              <option key={kind.code} value={kind.code}>
                {kind.ar && kind.ar !== kind.fr ? `${kind.fr} — ${kind.ar}` : kind.fr}
              </option>
            ))}
          </select>
        </Mini>
        <label className="flex h-11 items-center gap-2 text-sm font-semibold text-black dark:text-white">
          <input type="checkbox" className="size-4 accent-brand" checked={row.confirmBalance} disabled={disabled} onChange={(event) => onChange({ confirmBalance: event.target.checked })} />
          malgré le solde
        </label>
      </FieldLine>
    </div>
  );
}

function FieldLine({ children, cols = 2 }: { children: React.ReactNode; cols?: 2 | 3 }) {
  return <div className={cn("grid grid-cols-1 items-end gap-4", cols === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>{children}</div>;
}

function Mini({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  const id = useId();
  const field = isValidElement(children) ? cloneElement(children as React.ReactElement<{ id?: string }>, { id }) : children;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", fieldLabel, className)}>
      <label htmlFor={id}>{label}</label>
      {field}
    </div>
  );
}
