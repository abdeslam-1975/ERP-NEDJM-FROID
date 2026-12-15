"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  listFicheSearchDirectory,
  uploadHrEmployeePhoto,
  type FicheDirectoryChoice,
  type HrEmployeeField,
} from "@/lib/actions/hr-employees";
import { listHrFicheIssues, type HrFicheIssueRow } from "@/lib/actions/hr-documents";
import { isoToDayFirst } from "@/lib/hr/day-first-date";
import { expandFicheDirectorySuggestions } from "@/lib/hr/employee-fiche-search";
import type { CatalogItem } from "@/lib/actions/hr-catalogs";
import { Button } from "@/components/ui/button";
import {
  CatalogSelect,
  catalogOptions,
  RhAlert,
  RhChip,
  RhModal,
  rhInput,
} from "@/components/rh/rh-ui";
import { DayFirstDateField } from "@/components/rh/day-first-date-field";
import { ManualNumberInput } from "@/components/rh/manual-number-input";
import { fetchPrintKit } from "@/components/doc/use-print-kit";
import { FICHE_DOC_TYPES, ficheHtml } from "@/lib/hr/employee-fiche-doc";
import { sanitizeOcrSuggestion } from "@/lib/hr/ocr/extractors";
import { EmployeeDocumentsUpload } from "@/components/rh/employee-documents-upload";
import { DEFAULT_FICHE_SETTINGS, type HrFicheSettings } from "@/lib/hr/fiche-settings";
import {
  isFieldApplicable,
  maritalAllowsChildren,
} from "@/lib/hr/employee-field-utils";
import {
  digitMaxLength,
  finishedCalendarDate,
  isExpiryDateField,
  isIssueDateField,
  isLatinUppercaseField,
  sanitizeFicheInput,
} from "@/lib/hr/employee-fiche-constraints";

/** Champs fiche : hauteur compacte pour tenir dans l'écran. */
const ficheInput = `${rhInput} mt-0.5 h-8 rounded-lg px-2 py-0 text-xs`;

function groupFields(fields: HrEmployeeField[], values: Record<string, string>) {
  const active = fields
    .filter((f) => f.is_active && f.code !== "photo_url" && isFieldApplicable(f, values))
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order);
  const groups: { titleFr: string; titleAr: string; key: string; fields: HrEmployeeField[] }[] = [];
  for (const field of active) {
    const key = `${field.section_fr ?? ""}|${field.section_ar ?? ""}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.fields.push(field);
    else
      groups.push({
        titleFr: field.section_fr || "Informations",
        titleAr: field.section_ar || "",
        key,
        fields: [field],
      });
  }
  return groups;
}

const STATUS_TONE: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  ACTIVE: "success",
  INACTIVE: "neutral",
  SUSPENDED: "warning",
  DISABLED: "danger",
};

export function EmployeeFicheDialog({
  values,
  setValues,
  fields,
  catalogs,
  fiche,
  pending,
  formError,
  saveNotice,
  saved = false,
  onEdit,
  onClose,
  onSubmit,
  onNew,
  onNewEntry,
  newEntry = false,
  onSearch,
  onPickSearchChoice,
  takenMatricules = [],
}: {
  values: Record<string, string>;
  setValues: (next: Record<string, string> | ((prev: Record<string, string>) => Record<string, string>)) => void;
  fields: HrEmployeeField[];
  catalogs: CatalogItem[];
  fiche: HrFicheSettings;
  pending: boolean;
  formError: string | null;
  /** Shown beside the save button: saving, then saved. */
  saveNotice?: string | null;
  /** True once the employee row is stored, even if the PDF archive is still running. */
  saved?: boolean;
  onEdit?: () => void;
  onClose: () => void;
  onSubmit: () => void;
  onNew: () => void;
  /** Copies this person onto a second card. The current card stays as it is. */
  onNewEntry?: () => void;
  newEntry?: boolean;
  onSearch: (query: string) => void;
  onPickSearchChoice?: (choice: FicheDirectoryChoice) => void;
  takenMatricules?: string[];
}) {
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [fieldHint, setFieldHint] = useState<string | null>(null);
  /** Unlocked only for the current card; switching employee locks it again. */
  const [unlockedMatriculeFor, setUnlockedMatriculeFor] = useState<string | null>(null);
  const [issueState, setIssueState] = useState<{ id: string; rows: HrFicheIssueRow[] }>({ id: "", rows: [] });
  const issues = issueState.id === values.id ? issueState.rows : [];
  const fileRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [directory, setDirectory] = useState<{
    employees: FicheDirectoryChoice[];
    register: FicheDirectoryChoice[];
  } | null>(null);
  const [searchText, setSearchText] = useState("");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [, start] = useTransition();
  const photoField = fields.find((f) => f.code === (fiche.photo_field || "photo_url"));
  const groups = useMemo(() => groupFields(fields, values), [fields, values]);
  const headerGroup = groups[0];
  const restGroups = groups.slice(1);
  const suggestions = useMemo(
    () =>
      directory
        ? (expandFicheDirectorySuggestions(
            directory.employees,
            directory.register,
            searchText,
          ) as FicheDirectoryChoice[])
        : [],
    [directory, searchText],
  );
  useEffect(() => {
    let cancelled = false;
    listFicheSearchDirectory().then((result) => {
      if (cancelled || !result.ok) return;
      setDirectory(result.data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const employeeId = values.id;
    if (!employeeId) return;
    let cancelled = false;
    listHrFicheIssues(employeeId).then((result) => {
      if (!cancelled && result.ok) setIssueState({ id: employeeId, rows: result.data });
    });
    return () => {
      cancelled = true;
    };
  }, [values.id, values.fiche_reference, saved]);

  function pickSuggestion(choice: FicheDirectoryChoice) {
    setSuggestOpen(false);
    onPickSearchChoice?.(choice);
  }

  function runExplicitSearch() {
    if (suggestions.length === 1) {
      pickSuggestion(suggestions[0]);
      return;
    }
    if (suggestions.length > 1) {
      setSuggestOpen(true);
      return;
    }
    onSearch(searchText);
  }
  const matriculeKey = values.id || "new";
  const matriculeUnlocked = unlockedMatriculeFor === matriculeKey;

  const displayName =
    [values.last_name, values.first_name].filter(Boolean).join(" ") ||
    [values.last_name_ar, values.first_name_ar].filter(Boolean).join(" ") ||
    "Nouvel employé";
  const displayNameAr = [values.last_name_ar, values.first_name_ar].filter(Boolean).join(" ");
  const photoUrl = values[photoField?.code ?? "photo_url"];
  const status = values.status || "ACTIVE";

  function set(code: string, value: string) {
    onEdit?.();
    const nextValue = sanitizeFicheInput(code, value);
    if (isIssueDateField(code) && value && !nextValue) {
      setFieldHint("Date de délivrance : une date future n'est pas autorisée.");
    } else if (isExpiryDateField(code) && finishedCalendarDate(value) && !nextValue) {
      setFieldHint(
        "Date d'expiration : aujourd'hui et les dates passées sont refusées. Choisissez une date future.",
      );
    } else if (fieldHint) {
      setFieldHint(null);
    }
    setValues((prev) => {
      const next = { ...prev, [code]: nextValue };
      if (code === "marital_code" && !maritalAllowsChildren(nextValue)) {
        next.children_count = "";
      }
      return next;
    });
  }

  function printFiche() {
    setPrintError(null);
    void fetchPrintKit(FICHE_DOC_TYPES).then((kit) => {
      const html = kit.ok
        ? ficheHtml(kit.data, values, catalogs, fields, fiche ?? DEFAULT_FICHE_SETTINGS, window.location.origin)
        : kit;
      if (html.ok) printHtml(html.data);
      else setPrintError(html.error);
    });
  }

  function unlockMatricule() {
    setUnlockedMatriculeFor(matriculeKey);
  }

  return (
    <RhModal
      size="xl"
      title={
        <span className="flex flex-wrap items-center gap-2.5">
          <span>Fiche employé</span>
          {values.matricule ? (
            <span className="rounded-lg bg-brand/10 px-2.5 py-1 font-mono text-xs font-bold tracking-wide text-brand">
              {values.matricule}
              {values.fiche_reference ? ` · ${values.fiche_reference}` : ""}
            </span>
          ) : (
            <RhChip tone="brand">Brouillon</RhChip>
          )}
        </span>
      }
      onClose={onClose}
      subtitle={
        <div className="relative z-20 mt-2 space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <svg
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-foreground/35"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden
              >
                <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.7" />
                <path d="M20 20l-3.2-3.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
              <input
                ref={searchRef}
                className={`${rhInput} mt-0 h-11 pl-10`}
                placeholder="Rechercher : nom, prénom, matricule, NSS ou NIN…"
                value={searchText}
                role="combobox"
                aria-expanded={suggestOpen && suggestions.length > 0}
                aria-controls="fiche-search-suggestions"
                aria-autocomplete="list"
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setActiveIndex(0);
                  setSuggestOpen(true);
                }}
                onFocus={() => {
                  if (searchText.trim()) setSuggestOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" && suggestions.length) {
                    e.preventDefault();
                    setSuggestOpen(true);
                    setActiveIndex((index) => Math.min(index + 1, suggestions.length - 1));
                    return;
                  }
                  if (e.key === "ArrowUp" && suggestions.length) {
                    e.preventDefault();
                    setActiveIndex((index) => Math.max(index - 1, 0));
                    return;
                  }
                  if (e.key === "Escape") {
                    setSuggestOpen(false);
                    return;
                  }
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (suggestOpen && suggestions.length) pickSuggestion(suggestions[Math.min(activeIndex, suggestions.length - 1)]);
                    else runExplicitSearch();
                  }
                }}
              />
              {suggestOpen && searchText.trim() && suggestions.length ? (
                <ul
                  id="fiche-search-suggestions"
                  role="listbox"
                  className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg"
                >
                  {suggestions.map((choice, index) => {
                    const action =
                      choice.source === "new_entry"
                        ? "Nouvelle carte · même matricule · بطاقة جديدة · نفس الرقم التسلسلي"
                        : choice.source === "new_person"
                          ? "Créer une nouvelle carte · nouveau matricule · إنشاء بطاقة جديدة · رقم تسلسلي جديد"
                          : choice.source === "register"
                            ? "Créer la carte · matricule conservé · إنشاء البطاقة · الرقم التسلسلي محفوظ"
                            : "Ouvrir la carte existante · فتح البطاقة الحالية";
                    return (
                      <li key={choice.key} role="option" aria-selected={index === activeIndex}>
                        <button
                          type="button"
                          className={`w-full px-3 py-2 text-left ${index === activeIndex ? "bg-slate-100" : "hover:bg-slate-50"}`}
                          onMouseDown={(event) => event.preventDefault()}
                          onMouseEnter={() => setActiveIndex(index)}
                          onClick={() => pickSuggestion(choice)}
                        >
                          <span className="block text-xs font-semibold text-brand">{action}</span>
                          <span className="block truncate text-sm text-foreground">{choice.label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
            <Button
              variant="secondary"
              className="h-11 shrink-0"
              onClick={runExplicitSearch}
            >
              Rechercher
            </Button>
          </div>
        </div>
      }
      footer={
        <>
          {saveNotice || pending || saved ? (
            <span
              className={`basis-full rounded-lg px-3 py-2 text-center text-base font-bold ${
                saved
                  ? "bg-emerald-100 text-emerald-900"
                  : saveNotice === "لم يتم الحفظ"
                    ? "bg-red-100 text-red-900"
                    : "bg-amber-100 text-amber-950"
              }`}
              role="status"
              aria-live="polite"
            >
              {saveNotice || (pending ? (saved ? "تم الحفظ" : "جاري الحفظ…") : "تم الحفظ")}
            </span>
          ) : null}
          <Button variant="ghost" className="hidden sm:inline-flex" onClick={onClose}>
            Fermer
          </Button>
          <span className="mr-auto" />
          <Button variant="secondary" className="gap-2" onClick={printFiche}>
            <IconPrint />
            Imprimer
          </Button>
          {onNewEntry ? (
            <Button
              variant="secondary"
              disabled={pending || newEntry || !values.id}
              onClick={onNewEntry}
            >
              Nouvelle entrée
            </Button>
          ) : null}
          <Button variant="secondary" className="gap-2" disabled={pending} onClick={onNew}>
            <IconPlus />
            Nouveau
          </Button>
          <Button className="min-w-[8.5rem] gap-2" disabled={pending} onClick={onSubmit}>
            <IconSave />
            {pending ? (saved ? "تم الحفظ" : "جاري الحفظ…") : saved ? "تم الحفظ" : "Enregistrer"}
          </Button>
        </>
      }
    >
      <div className="space-y-2">
        <EmployeeDocumentsUpload
          employeeId={values.id || undefined}
          catalogs={catalogs}
            onApplySuggestions={(patch) => {
              setValues((prev) => {
                const next = { ...prev };
                for (const [code, value] of Object.entries(patch)) {
                  next[code] = sanitizeOcrSuggestion(code, value);
                }
                return next;
              });
              setFieldHint(null);
            }}
        />
        {/* Identity hero — compact */}
        <div className="overflow-hidden rounded-xl border border-border/60 bg-surface">
          <div className="bg-[linear-gradient(135deg,#1a2f8a_0%,#3b6ef5_55%,#7aa0ff_100%)] px-3 py-2">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="group relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-white/15 ring-2 ring-white/25 transition hover:ring-white/45"
              >
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const data = new FormData();
                    data.set("file", file);
                    data.set("employee_id", values.id || "draft");
                    start(async () => {
                      const result = await uploadHrEmployeePhoto(data);
                      if (!result.ok) {
                        setPhotoError(result.error);
                        return;
                      }
                      setPhotoError(null);
                      set(photoField?.code ?? "photo_url", result.data.url);
                    });
                  }}
                />
                {photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-white/90">
                    <IconUser />
                  </span>
                )}
              </button>

              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-base font-semibold tracking-tight text-white sm:text-lg">
                  {displayName}
                </p>
                {displayNameAr ? (
                  <p className="truncate text-sm text-white/80" dir="rtl">
                    {displayNameAr}
                  </p>
                ) : null}
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <RhChip tone={STATUS_TONE[status] ?? "neutral"}>{status}</RhChip>
                  {values.nss ? (
                    <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-medium text-white/95">
                      NSS · {values.nss}
                    </span>
                  ) : null}
                  {values.nin ? (
                    <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-medium text-white/95">
                      NIN · {values.nin}
                    </span>
                  ) : null}
                </div>
                {photoError ? (
                  <p className="mt-0.5 text-[10px] font-medium text-red-200">{photoError}</p>
                ) : null}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 p-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {(headerGroup?.fields ?? []).map((field) => (
              <FicheField key={field.id} field={field}>
                <FieldControl
                  field={field}
                  catalogs={catalogs}
                  value={values[field.code] ?? ""}
                  onChange={(v) => set(field.code, v)}
                  matriculeUnlocked={matriculeUnlocked}
                  onUnlockMatricule={unlockMatricule}
                  takenMatricules={takenMatricules}
                />
              </FicheField>
            ))}
          </div>
        </div>

        {restGroups.map((group, index) => (
          <SectionCard
            key={group.key}
            index={index + 1}
            titleFr={group.titleFr}
            titleAr={group.titleAr}
          >
            {group.fields.map((field) => (
              <FicheField key={field.id} field={field}>
                <FieldControl
                  field={field}
                  catalogs={catalogs}
                  value={values[field.code] ?? ""}
                  onChange={(v) => set(field.code, v)}
                  matriculeUnlocked={matriculeUnlocked}
                  onUnlockMatricule={unlockMatricule}
                  takenMatricules={takenMatricules}
                />
              </FicheField>
            ))}
          </SectionCard>
        ))}
      </div>

      {issues.length ? (
        <div className="mt-2 rounded-lg border border-border/60 px-3 py-2 text-sm">
          <p className="font-semibold">
            Cartes de {values.matricule || "cet employé"}
            <span className="mx-1.5 text-foreground/30">·</span>
            <span dir="rtl">بطاقات العامل</span>
          </p>
          <ul className="mt-1 space-y-1">
            {issues.map((issue) => (
              <li key={issue.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {issue.reference}
                  {issue.hired_at ? ` · ${isoToDayFirst(issue.hired_at.slice(0, 10)) || issue.hired_at}` : ""}
                  {issue.is_current ? " · actuelle · الحالية" : " · précédente · السابقة"}
                </span>
                {issue.file_url ? (
                  <a className="text-brand underline" href={issue.file_url} target="_blank" rel="noreferrer">
                    {issue.file_name || "Ouvrir le PDF"}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {newEntry ? (
        <div className="mt-2">
          <RhAlert tone="warning">
            Nouvelle entrée. Le matricule reste le même. L&apos;ancienne fiche est archivée avec son numéro.
            Indiquez la nouvelle date de début, puis Enregistrer.
          </RhAlert>
        </div>
      ) : null}
      {saveNotice || pending || saved ? (
        <div
          className={`mt-2 rounded-lg px-3 py-2 text-center text-base font-bold ${
            saved
              ? "bg-emerald-100 text-emerald-900"
              : saveNotice === "لم يتم الحفظ"
                ? "bg-red-100 text-red-900"
                : "bg-amber-100 text-amber-950"
          }`}
          role="status"
          aria-live="polite"
        >
          {saveNotice || (pending ? (saved ? "تم الحفظ" : "جاري الحفظ…") : "تم الحفظ")}
        </div>
      ) : null}
      {fieldHint ? (
        <div className="mt-2">
          <RhAlert tone="warning">{fieldHint}</RhAlert>
        </div>
      ) : null}
      {formError || printError ? (
        <div className="mt-2">
          <RhAlert tone="danger">{formError ?? printError}</RhAlert>
        </div>
      ) : null}
    </RhModal>
  );
}

function FicheField({
  field,
  children,
}: {
  field: HrEmployeeField;
  children: ReactNode;
}) {
  return (
    <label className="group block min-w-0">
      <span className="flex items-baseline justify-between gap-1">
        <span className="truncate text-sm font-semibold text-black dark:text-white">
          {field.label_fr}
          {field.is_required ? <span className="ml-0.5 text-alert-critical">*</span> : null}
        </span>
        {field.label_ar ? (
          <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-100" dir="rtl">
            {field.label_ar}
          </span>
        ) : null}
      </span>
      {children}
    </label>
  );
}

function SectionCard({
  index,
  titleFr,
  titleAr,
  children,
}: {
  index: number;
  titleFr: string;
  titleAr: string;
  children: ReactNode;
}) {
  const roman = ["I", "II", "III", "IV", "V", "VI"][index - 1] ?? String(index);
  return (
    <section className="overflow-hidden rounded-xl border border-border/60 bg-surface">
      <header className="flex items-center gap-2 border-b border-border/40 bg-surface-muted/30 px-2.5 py-1.5">
        <span className="flex h-5 w-5 items-center justify-center rounded-md bg-brand text-[9px] font-bold text-white">
          {roman}
        </span>
        <div className="min-w-0 flex flex-1 items-baseline gap-2">
          <h4 className="truncate font-display text-xs font-semibold text-foreground">
            {titleFr}
          </h4>
          {titleAr ? (
            <p className="truncate text-[10px] text-foreground/40" dir="rtl">
              {titleAr}
            </p>
          ) : null}
        </div>
      </header>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 p-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {children}
      </div>
    </section>
  );
}

function FieldControl({
  field,
  catalogs,
  value,
  onChange,
  matriculeUnlocked = false,
  onUnlockMatricule,
  takenMatricules = [],
  ownMatricule = "",
}: {
  field: HrEmployeeField;
  catalogs: CatalogItem[];
  value: string;
  onChange: (value: string) => void;
  matriculeUnlocked?: boolean;
  onUnlockMatricule?: () => void;
  takenMatricules?: string[];
  ownMatricule?: string;
}) {
  if (field.code === "matricule") {
    return (
      <ManualNumberInput
        className={`${ficheInput} font-mono font-semibold text-brand ${matriculeUnlocked ? "bg-white" : "bg-brand-muted/50"}`}
        value={value}
        onChange={onChange}
        manual={matriculeUnlocked}
        onManual={() => onUnlockMatricule?.()}
        taken={takenMatricules}
        own={ownMatricule}
      />
    );
  }
  if (field.code === "status") {
    const fromList = catalogs.filter((item) => item.kind === "employee_status" && item.is_active);
    const options = fromList.length
      ? fromList.map((item) => ({ code: item.code, label: item.label_fr || item.code }))
      : [
          { code: "ACTIVE", label: "ACTIVE" },
          { code: "INACTIVE", label: "INACTIVE" },
          { code: "SUSPENDED", label: "SUSPENDED" },
          { code: "DISABLED", label: "DISABLED" },
        ];
    return (
      <select className={ficheInput} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.some((item) => item.code === value) ? null : <option value={value}>{value}</option>}
        {options.map((item) => (
          <option key={item.code} value={item.code}>
            {item.label}
          </option>
        ))}
      </select>
    );
  }
  if (field.code === "poste") {
    const suggestions = catalogOptions(catalogs, field.catalog_kind || "job_title");
    const known = suggestions.find((item) => item.code === value);
    const shown = known ? known.label_fr || known.label_ar || value : value;
    return (
      <>
        <input
          className={ficheInput}
          list="fiche-poste-suggestions"
          value={shown}
          placeholder="Écrire ou choisir"
          onChange={(e) => onChange(e.target.value)}
        />
        <datalist id="fiche-poste-suggestions">
          {suggestions.map((item) => (
            <option key={item.code} value={item.label_fr || item.label_ar || item.code} />
          ))}
        </datalist>
      </>
    );
  }
  if (field.value_type === "catalog" && field.catalog_kind) {
    return (
      <CatalogSelect
        items={catalogs}
        kind={field.catalog_kind}
        value={value}
        onChange={onChange}
        className={ficheInput}
      />
    );
  }
  if (field.value_type === "date") {
    return <DayFirstDateField className={rhInput} value={value} onChange={onChange} fieldCode={field.code} />;
  }
  if (field.value_type === "number") {
    return (
      <input type="number" className={ficheInput} value={value} onChange={(e) => onChange(e.target.value)} />
    );
  }

  const digitLen = digitMaxLength(field.code);
  if (digitLen != null) {
    return (
      <input
        inputMode="numeric"
        pattern={`\\d{0,${digitLen}}`}
        maxLength={digitLen}
        autoComplete="off"
        className={`${ficheInput} font-mono tracking-wide`}
        value={value}
        placeholder={`${digitLen} chiffres`}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }

  const upper = isLatinUppercaseField(field.code);
  return (
    <input
      dir={field.code.endsWith("_ar") ? "rtl" : undefined}
      className={`${ficheInput}${upper ? " uppercase" : ""}`}
      style={upper ? { textTransform: "uppercase" } : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function printHtml(html: string) {
  const existing = document.getElementById("hr-print-frame");
  existing?.remove();
  const frame = document.createElement("iframe");
  frame.id = "hr-print-frame";
  frame.setAttribute("aria-hidden", "true");
  frame.style.position = "fixed";
  frame.style.left = "-10000px";
  frame.style.top = "0";
  frame.style.width = "794px";
  frame.style.height = "1123px";
  frame.style.border = "0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    frame.remove();
  };
  win.addEventListener("afterprint", cleanup);

  const run = () => {
    win.focus();
    win.print();
    window.setTimeout(cleanup, 2000);
  };
  const images = Array.from(doc.images);
  if (!images.length) {
    window.setTimeout(run, 50);
    return;
  }
  let pending = images.length;
  const done = () => {
    pending -= 1;
    if (pending <= 0) window.setTimeout(run, 50);
  };
  for (const image of images) {
    if (image.complete) done();
    else {
      image.addEventListener("load", done);
      image.addEventListener("error", done);
    }
  }
}

function IconPrint() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M7 8V4h10v4M7 16H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v6H7v-6Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconPlus() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconSave() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M5 5h11l3 3v11H5V5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M8 5v5h7V5M8 19v-6h8v6" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}

function IconUser() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="9" r="3.5" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M5.5 19c1.2-3 3.5-4.5 6.5-4.5s5.3 1.5 6.5 4.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
