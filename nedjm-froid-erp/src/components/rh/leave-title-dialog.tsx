"use client";

import { useMemo, useState } from "react";
import type { CatalogItem } from "@/lib/actions/hr-catalogs";
import type { HrCorrespondenceRow } from "@/lib/actions/hr-documents";
import type { HrEmployeeRow } from "@/lib/actions/hr-employees";
import { calendarDays } from "@/lib/hr/leave";
import type { HrCompanyProfile } from "@/lib/hr/company-profile";
import { activeOptions, leaveKindOptions, transportModeOptions } from "@/lib/hr/hr-lists";
import {
  LEAVE_TITLE_FIELD_KEYS,
  leaveDaysLabel,
  leaveNature,
  leaveReprise,
  leaveTitleDocData,
  leaveTitleFieldsSchema,
  leaveTitleReference,
  type LeaveTitleFieldKey,
  type LeaveTitleLeave,
} from "@/lib/hr/leave-title";
import { usePrintKit } from "@/components/doc/use-print-kit";
import { printFromKit } from "@/lib/doc/print-kit";
import { companyLetterheadUrl } from "@/lib/hr/company-letterhead";
import { DayMonthYearField } from "@/components/rh/day-month-year-field";
import {
  formatOmDate,
  todayIsoAlgiers,
  type MissionContractHint,
  type SheetDefaults,
} from "@/lib/hr/mission-order";
import { employeeIdentity, findEmployees, withCurrent } from "@/components/rh/mission-order-dialog";
import { hasOpenWorkContract } from "@/lib/hr/work-cycle";
import { Button } from "@/components/ui/button";
import { ManualNumberInput } from "@/components/rh/manual-number-input";
import { RhAlert, RhField, RhModal, catalogOptions, rhInput } from "@/components/rh/rh-ui";

export type LeaveTitleDraft = Record<LeaveTitleFieldKey, string> & {
  /** Empty for a new title: saving records and approves the leave request, which numbers the title. */
  id: string;
  numero: string;
  employee_id: string;
  status_code: string;
  leave: LeaveTitleLeave;
  /** Days typed for a new title (empty = calendar days). */
  daysText: string;
  /** The print fields were already saved once (« MODIFIER » instead of « ENREGISTRER »). */
  saved: boolean;
};

/** `kind`: leave kind preselected for a new title (first of the leave_kind list). */
export function emptyLeaveTitleDraft(defaults: SheetDefaults, kind: string): LeaveTitleDraft {
  const fields = Object.fromEntries(LEAVE_TITLE_FIELD_KEYS.map((key) => [key, ""])) as Record<LeaveTitleFieldKey, string>;
  return {
    ...fields,
    donneur: defaults.hr_service,
    faitA: defaults.city_short,
    dateDoc: todayIsoAlgiers(),
    id: "",
    numero: "",
    employee_id: "",
    status_code: "",
    leave: { kind, dateDebut: "", dateFin: "", jours: 0 },
    daysText: "",
    saved: false,
  };
}

type SiteOpt = { id: string; name_fr: string };

export function LeaveTitleDialog({
  company,
  pending,
  error,
  employees,
  sites,
  catalogs,
  contracts,
  titles,
  value,
  onChange,
  onClose,
  onSubmit,
  onPrint,
  onReset,
  onOpenTitle,
  letterheadUrl = null,
}: {
  company: HrCompanyProfile;
  pending: boolean;
  error: string | null;
  employees: HrEmployeeRow[];
  sites: readonly SiteOpt[];
  catalogs: CatalogItem[];
  contracts: MissionContractHint[];
  titles: HrCorrespondenceRow[];
  value: LeaveTitleDraft;
  onChange: (next: LeaveTitleDraft) => void;
  onClose: () => void;
  onSubmit: () => void;
  onPrint: () => void;
  onReset: () => void;
  onOpenTitle: (row: HrCorrespondenceRow) => void;
  letterheadUrl?: string | null;
}) {
  const [manualNumero, setManualNumero] = useState(false);
  const [titleQuery, setTitleQuery] = useState("");
  const [employeeQuery, setEmployeeQuery] = useState("");
  const [matches, setMatches] = useState<HrEmployeeRow[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const set = (patch: Partial<LeaveTitleDraft>) => onChange({ ...value, ...patch });
  const input = (key: LeaveTitleFieldKey, props: { type?: string; placeholder?: string } = {}) => (
    <input
      className={rhInput}
      type={props.type}
      min={props.type === "number" ? 0 : undefined}
      placeholder={props.placeholder}
      value={value[key]}
      onChange={(e) => set({ [key]: e.target.value } as Partial<LeaveTitleDraft>)}
    />
  );
  const readOnly = (text: string) => <input className={rhInput} value={text || "—"} readOnly />;
  const isNew = !value.id;
  const jobs = catalogOptions(catalogs, "job_title").map((item) => item.label_fr);
  const affectations = sites.map((site) => site.name_fr);
  const leaveKinds = leaveKindOptions(catalogs);
  const kindChoices = activeOptions(leaveKinds);
  const transportChoices = activeOptions(transportModeOptions(catalogs)).map((m) => m.fr);
  const nature = leaveNature(leaveKinds, value.leave.kind);
  const { dateDebut, dateFin } = value.leave;
  const reprise = formatOmDate(leaveReprise(dateFin));
  const cancelled = value.status_code === "CANCELLED";
  const reference = leaveTitleReference(value.numero, company) || value.numero;
  const calendar = dateDebut && dateFin && dateFin >= dateDebut ? calendarDays(dateDebut, dateFin) : 0;
  const { kit, error: kitError } = usePrintKit(["titre_conge"]);
  const preview = useMemo(() => {
    if (!kit) return null;
    const origin = typeof window === "undefined" ? "" : window.location.origin;
    const checked = leaveTitleFieldsSchema.safeParse({
      ...value,
      matricule: value.matricule || "—",
      nom: value.nom || "—",
    });
    if (!checked.success) return { ok: false as const, error: checked.error.issues[0]?.message ?? "Données invalides" };
    return printFromKit(
      kit,
      "titre_conge",
      leaveTitleDocData(
        checked.data,
        value.leave,
        value.numero,
        kit.company,
        companyLetterheadUrl(letterheadUrl, origin),
        kit.lists,
      ),
      origin,
    );
  }, [kit, letterheadUrl, value]);

  function setLeave(patch: Partial<LeaveTitleLeave>) {
    const leave = { ...value.leave, ...patch };
    const days = leave.dateDebut && leave.dateFin && leave.dateFin >= leave.dateDebut ? calendarDays(leave.dateDebut, leave.dateFin) : 0;
    onChange({ ...value, leave: { ...leave, jours: Number(value.daysText.replace(",", ".")) || days } });
  }

  function applyEmployee(emp: HrEmployeeRow) {
    const identity = employeeIdentity(emp, contracts, sites, catalogs);
    onChange({
      ...value,
      employee_id: emp.id,
      matricule: identity.matricule,
      nom: identity.nom,
      prenom: identity.prenom,
      affectation: identity.affectation,
      poste: identity.poste,
      pieceType: identity.pieceType,
      pieceNum: identity.pieceNum,
    });
    setMatches([]);
    setEmployeeQuery("");
    setLocalError(null);
  }

  function searchEmployee() {
    const needle = (employeeQuery || value.matricule || value.nom || value.prenom).trim().toUpperCase();
    if (!needle) {
      setLocalError("Saisissez un matricule, un nom ou un prénom.");
      return;
    }
    const named = findEmployees(employees, needle);
    const found = named.filter((emp) => hasOpenWorkContract(contracts, emp.id));
    if (found.length === 0) {
      setMatches([]);
      setLocalError(
        named.length
          ? "Aucun contrat de travail pour cet employé. · هذا العامل ليس لديه عقد عمل."
          : `Aucun employé trouvé pour « ${needle} ».`,
      );
      return;
    }
    if (found.length === 1) {
      applyEmployee(found[0]);
      return;
    }
    setLocalError(null);
    setMatches(found.slice(0, 40));
  }

  function searchTitle() {
    const needle = titleQuery.trim().toUpperCase();
    if (!needle) {
      setLocalError("Veuillez entrer un critère.");
      return;
    }
    const hit = titles.find((row) => {
      const name = `${row.last_name} ${row.first_name}`.trim().toUpperCase() || row.employee_name.toUpperCase();
      return (
        row.number.toUpperCase() === needle ||
        leaveTitleReference(row.number, company).toUpperCase() === needle ||
        row.matricule.toUpperCase() === needle ||
        name === needle ||
        name.includes(needle)
      );
    });
    if (!hit) {
      setLocalError("Aucun titre trouvé.");
      return;
    }
    setLocalError(null);
    onOpenTitle(hit);
  }

  function stepTitle(dir: -1 | 1) {
    const numbered = titles.filter((row) => row.number);
    const index = numbered.findIndex((row) => row.id === value.id);
    const next = numbered[index + dir];
    if (next) onOpenTitle(next);
  }

  return (
    <RhModal
      size="xl"
      title="Titre de Congé"
      subtitle={reference || "Nouveau"}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={() => { setManualNumero(false); onReset(); }}>
            NOUVEAU
          </Button>
          <Button variant="secondary" onClick={onPrint} disabled={cancelled}>
            IMPRIMER
          </Button>
          <Button disabled={pending || cancelled} onClick={onSubmit}>
            {value.saved ? "MODIFIER" : "ENREGISTRER"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Fermer
          </Button>
        </>
      }
    >
      {error || localError ? (
        <div className="mb-3">
          <RhAlert tone="danger">{error || localError}</RhAlert>
        </div>
      ) : null}
      {cancelled ? (
        <div className="mb-3">
          <RhAlert tone="danger">Ce congé a été annulé : le titre ne peut plus être imprimé. · هذه الإجازة ملغاة.</RhAlert>
        </div>
      ) : null}
      <div className="grid items-start gap-4 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(17rem,0.9fr)]">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <input
            className={`${rhInput} mt-0 min-w-[16rem] flex-1`}
            placeholder="Rechercher par N° titre, matricule ou nom..."
            value={titleQuery}
            onChange={(e) => setTitleQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                searchTitle();
              }
            }}
          />
          <Button type="button" onClick={searchTitle}>
            RECHERCHER
          </Button>
          {value.numero ? (
            <>
              <Button type="button" variant="secondary" onClick={() => stepTitle(-1)}>
                ❮ Précédent
              </Button>
              <Button type="button" variant="secondary" onClick={() => stepTitle(1)}>
                Suivant ❯
              </Button>
            </>
          ) : null}
        </div>

        <section className="space-y-3 rounded-2xl border border-border/70 p-4">
          <h4 className="text-sm font-semibold">Identification</h4>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <RhField label="N° Titre de congé">
              {isNew ? (
                <ManualNumberInput
                  className={rhInput}
                  value={value.numero}
                  onChange={(numero) => set({ numero })}
                  manual={manualNumero}
                  onManual={() => setManualNumero(true)}
                  taken={titles.map((title) => title.number)}
                />
              ) : (
                readOnly(reference)
              )}
            </RhField>
            {isNew ? (
              <RhField label="Rechercher un employé">
                <div className="mt-1.5 flex gap-2">
                  <input
                    className={`${rhInput} mt-0`}
                    placeholder="Matricule, nom ou prénom..."
                    value={employeeQuery}
                    onChange={(e) => setEmployeeQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        searchEmployee();
                      }
                    }}
                  />
                  <Button type="button" onClick={searchEmployee}>
                    Chercher
                  </Button>
                </div>
              </RhField>
            ) : null}
            <RhField label="Matricule">{readOnly(value.matricule)}</RhField>
            <RhField label="Nom">{input("nom")}</RhField>
            <RhField label="Prénom">{input("prenom")}</RhField>
            <RhField label="Affectation">
              <select className={rhInput} value={value.affectation} onChange={(e) => set({ affectation: e.target.value })}>
                <option value="" />
                {withCurrent(affectations, value.affectation).map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </RhField>
            <RhField label="Fonction / Poste">
              <select className={rhInput} value={value.poste} onChange={(e) => set({ poste: e.target.value })}>
                <option value="" />
                {withCurrent(jobs, value.poste).map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </RhField>
          </div>
          {matches.length > 1 ? (
            <ul className="max-h-40 overflow-auto rounded-xl border border-border/70">
              {matches.map((emp) => (
                <li key={emp.id}>
                  <button
                    type="button"
                    className="block w-full px-3 py-2 text-left text-sm hover:bg-brand/10"
                    onClick={() => applyEmployee(emp)}
                  >
                    {emp.last_name} {emp.first_name}
                    <span className="text-foreground/55">
                      {" "}
                      · {emp.matricule}
                      {emp.fiche_poste ? ` — ${emp.fiche_poste}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <section className="space-y-3 rounded-2xl border border-border/70 p-4">
          <h4 className="text-sm font-semibold">Congé — الإجازة</h4>
          {cancelled ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <RhField label="Nature du congé — طبيعة الإجازة">{readOnly(nature.fr)}</RhField>
                <RhField label="Date de reprise — تاريخ الاستئناف">{readOnly(reprise)}</RhField>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <RhField label="Du — من">{readOnly(formatOmDate(dateDebut))}</RhField>
                <RhField label="Au — إلى">{readOnly(formatOmDate(dateFin))}</RhField>
                <RhField label="Nombre de jours — عدد الأيام">{readOnly(leaveDaysLabel(value.leave.jours))}</RhField>
              </div>
            </div>
          ) : (
            <>
            <div className="grid gap-4 sm:grid-cols-2">
              <RhField label="Nature du congé — طبيعة الإجازة">
                <select className={rhInput} value={value.leave.kind} onChange={(e) => setLeave({ kind: e.target.value })}>
                  {value.leave.kind ? null : <option value="" />}
                  {(kindChoices.some((k) => k.code === value.leave.kind) || !value.leave.kind
                    ? kindChoices
                    : [...kindChoices, ...leaveKinds.filter((k) => k.code === value.leave.kind)]
                  ).map((k) => (
                    <option key={k.code} value={k.code}>
                      {k.fr}
                      {k.legend ? ` (${k.legend})` : ""}
                    </option>
                  ))}
                </select>
              </RhField>
              <RhField label="Date de reprise — تاريخ الاستئناف">{readOnly(reprise)}</RhField>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <RhField label="Du — من">
                <DayMonthYearField value={dateDebut} onChange={(dateDebut) => setLeave({ dateDebut })} />
              </RhField>
              <RhField label="Au (inclus) — إلى">
                <DayMonthYearField value={dateFin} onChange={(dateFin) => setLeave({ dateFin })} />
                {dateDebut && dateFin && dateFin < dateDebut ? (
                  <p className="mt-1 text-sm font-medium text-red-600">
                    La fin est avant le début. · تاريخ النهاية قبل البداية.
                  </p>
                ) : null}
              </RhField>
              <RhField label="Nombre de jours — عدد الأيام" hint={calendar ? `${calendar} j calendaires` : undefined}>
                <input
                  inputMode="decimal"
                  className={rhInput}
                  placeholder={calendar ? String(calendar) : ""}
                  value={value.daysText}
                  onChange={(e) => {
                    const daysText = e.target.value;
                    onChange({
                      ...value,
                      daysText,
                      leave: { ...value.leave, jours: Number(daysText.replace(",", ".")) || calendar },
                    });
                  }}
                />
              </RhField>
            </div>
            </>
          )}
          <p className="text-[11px] text-foreground/60">
            {cancelled
              ? "Ce congé est annulé. · هذه الإجازة ملغاة."
              : isNew
              ? "À l'enregistrement, la demande de congé est enregistrée et approuvée, le titre est numéroté et les jours sont proposés dans le pointage (non validés). · عند الحفظ يُسجَّل طلب الإجازة ويُعتمد ويُرقَّم السند وتُقترح الأيام في جدول الحضور."
              : "La nature, les dates et le nombre de jours de ce titre se modifient ici. Le pointage proposé suit la nouvelle période. · طبيعة الإجازة وتواريخها وعدد أيامها تُعدَّل من هنا، ويتبع جدول الحضور الفترة الجديدة."}
          </p>
        </section>

        <section className="space-y-3 rounded-2xl border border-border/70 p-4">
          <h4 className="text-sm font-semibold">Transport</h4>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <RhField label="Moyen de transport">
              <select className={rhInput} value={value.moyen} onChange={(e) => set({ moyen: e.target.value })}>
                <option value="" />
                {withCurrent(transportChoices, value.moyen).map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </RhField>
            <RhField label="Véhicule — Modèle">{input("modele")}</RhField>
            <RhField label="Immatriculation">{input("immat")}</RhField>
            <RhField label="Kilométrage au départ">{input("kmDepart", { type: "number" })}</RhField>
            <RhField label="Kilométrage au retour">{input("kmRetour", { type: "number" })}</RhField>
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-border/70 p-4">
          <h4 className="text-sm font-semibold">Pièce d&apos;identité de l&apos;intéressé(e) — وثيقة التعريف</h4>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <RhField label="Type de pièce">{input("pieceType", { placeholder: "Carte d'identité..." })}</RhField>
            <RhField label="N° pièce">{input("pieceNum")}</RhField>
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-border/70 p-4">
          <h4 className="text-sm font-semibold">Validation & émission — المصادقة والإصدار</h4>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <RhField label="Établi par">{input("donneur")}</RhField>
            <RhField label="Fonction">{input("pieceFonction")}</RhField>
            <RhField label="Fait à">{input("faitA")}</RhField>
            <RhField label="Date du document">
              <DayMonthYearField value={value.dateDoc} onChange={(dateDoc) => set({ dateDoc })} />
            </RhField>
          </div>
        </section>
      </div>
      <aside className="min-[900px]:sticky min-[900px]:top-0">
        <div className="flex h-[70vh] flex-col overflow-hidden rounded-2xl border border-border/60 bg-surface-muted/70 shadow-[0_1px_3px_rgba(15,23,42,0.05)] min-[900px]:h-[calc(100dvh-11rem)]">
          <div className="flex items-center justify-between gap-3 border-b border-border/60 bg-surface px-4 py-3">
            <span className="font-display text-base font-semibold text-foreground">Aperçu · معاينة الإجازة</span>
            <span className="text-xs text-foreground/60">أثناء الكتابة</span>
          </div>
          <div className="min-h-0 flex-1 p-3">
            {preview?.ok ? (
              <iframe
                title="Aperçu du titre de congé"
                srcDoc={preview.data}
                className="h-full w-full rounded-lg bg-white shadow-md ring-1 ring-black/5"
              />
            ) : (
              <p className="p-6 text-center text-sm text-foreground/60">
                {kitError ?? (preview && !preview.ok ? preview.error : "Chargement de l'aperçu…")}
              </p>
            )}
          </div>
        </div>
      </aside>
      </div>
    </RhModal>
  );
}
