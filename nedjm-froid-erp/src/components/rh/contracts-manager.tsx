"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import {
  Briefcase,
  CalendarClock,
  Eye,
  EyeOff,
  FileSignature,
  FileText,
  Landmark,
  ListChecks,
  MapPin,
  Pencil,
  Printer,
  Save,
  Trash2,
  ScanText,
  Upload,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { ContractImportDialog } from "@/components/rh/contract-import-dialog";
import { DayMonthYearField } from "@/components/rh/day-month-year-field";
import { ContractPdfDialog, OriginalContractView, type ContractPdfScan } from "@/components/rh/contract-pdf-dialog";
import { ToolbarSlot } from "@/components/layout/arrange";
import { useUiLayout } from "@/components/layout/ui-layout-context";
import { attachContractPdf } from "@/lib/actions/hr-contract-pdf";
import { contractFormFromPdf, matchPdfEmployee } from "@/lib/hr/contract-pdf";
import {
  deleteHrContract,
  upsertHrContract,
  type HrContractRow,
} from "@/lib/actions/hr-contracts";
import type { CatalogItem } from "@/lib/actions/hr-catalogs";
import { getContractCompliance, type ContractComplianceOptions } from "@/lib/actions/hr-compliance";
import type { HrEmployeeRow } from "@/lib/actions/hr-employees";
import type { SalaryAssignment, SalaryRubrique } from "@/lib/actions/hr-salary";
import type { PosteRow } from "@/lib/actions/hr-postes";
import {
  getContractPreviewContext,
  saveContractIdentity,
  saveContractRetenue,
  type ContractPreviewContext,
} from "@/lib/actions/hr-contract-print";
import { useDeleteConfirm } from "@/components/rh/delete-confirm";
import { confirmAnotherCopy } from "@/lib/hr/document-notice";
import { isActivityRegime, posteWithActivity, type ActivityRegime } from "@/lib/contracts/activity-regime";
import { contractTypeAllowsFixedIrg } from "@/lib/hr/compliance";
import { contractPrintDefaults, type ContractPrintSource } from "@/lib/hr/work-contract";
import { contractTypeDefaults } from "@/lib/hr/hr-lists";
import { usePrintKit } from "@/components/doc/use-print-kit";
import { gridAsOf } from "@/lib/hr/payroll-calc";
import { Button } from "@/components/ui/button";
import { isKeyHidden } from "@/lib/ui/resolve";
import { itemKey } from "@/lib/ui/registry";
import { Combobox } from "@/components/ui/combobox";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import { useScreenFilter } from "@/components/rh/screen-filter-bar";
import type { FilterRow } from "@/lib/hr/screen-filter";
import {
  CatalogSelect,
  RhAlert,
  RhChip,
  RhField,
  RhModal,
  RhPageHeader,
  bi,
  catalogOptions,
  rhInput,
} from "@/components/rh/rh-ui";
import { CONTRACT_DOC_TYPES, ContractPrintDialog, contractHtml } from "@/components/rh/contract-print-dialog";
import { ContractViewDialog } from "@/components/rh/contract-view-dialog";
import { WorkRegimeField } from "@/components/rh/work-regime-field";
import { ContractRubriquesField } from "@/components/rh/contract-rubriques-field";
import { ContractTrialBulletin } from "@/components/rh/contract-trial-bulletin";
import type { TrialRequest } from "@/lib/actions/hr-contract-trial";
import type { OpenClientContract } from "@/lib/actions/hr-contracts";
import {
  absenceEquivalentAmount,
  appendClientTerms,
  isRetenueText,
  retenueFromAbsence,
  storedFromWorkerTerms,
  workerTerms,
  type PenaltyField,
  type StoredClientTerms,
  type WorkerTerm,
} from "@/lib/hr/client-contract-terms";
import type { SelectedSalaryLine } from "@/components/rh/contract-salary-fields";
import {
  ContractLegalFields,
  emptyLegalChoice,
  legalChoiceFromCompliance,
  saveLegalChoice,
  type LegalChoice,
  type LegalOverrides,
} from "@/components/rh/contract-legal-fields";

/** Same width for every contract row action, including the longer archived-PDF label. */
const contractRowAction =
  "min-w-[8.75rem] w-auto shrink-0 gap-1.5 whitespace-nowrap border-transparent text-white shadow-sm";

function firstOfMonth() {
  return `${new Date().toISOString().slice(0, 7)}-01`;
}

const STATUS_OPTIONS = [
  { value: "DRAFT", label: "Brouillon", dot: "bg-slate-400", tone: "neutral" },
  { value: "ACTIVE", label: "Actif", dot: "bg-emerald-500", tone: "success" },
  { value: "SUSPENDED", label: "Suspendu", dot: "bg-amber-500", tone: "warning" },
  { value: "ENDED", label: "Clôturé", dot: "bg-red-500", tone: "danger" },
] as const;

const EMPTY_PRINT_EMPLOYEE: ContractPrintSource["employee"] = {
  matricule: "",
  last_name: "",
  first_name: "",
  last_name_ar: null,
  first_name_ar: null,
  birth_date: null,
  birth_place_ar: null,
  birth_place_fr: null,
  father_name: null,
  mother_name: null,
  marital_label_ar: null,
  id_type_code: null,
  id_number: null,
  id_issued_on: null,
  id_issued_by: null,
  address_ar: null,
  address_fr: null,
};

const NO_ARCHIVES: Record<string, { url: string; note: string }> = {};

function termsFor(contract: OpenClientContract | undefined, poste: string): WorkerTerm[] {
  if (!contract || !poste.trim()) return [];
  return workerTerms({ poste, labor: contract.labor, penalties: contract.penalties, clauses: contract.clauses });
}

function retenueForTerms(contract: OpenClientContract | undefined, terms: readonly WorkerTerm[]) {
  if (!contract) return "";
  const rule = contract.absence.find((item) => terms.some((term) => term.id === item.id));
  return rule ? retenueFromAbsence(rule) : "";
}

function blankPenalty(): PenaltyField {
  return { id: `penalty-${Date.now().toString(36)}`, name: "", value: "", amount: "" };
}

function addPenaltyRow(terms: readonly WorkerTerm[]): WorkerTerm[] {
  const row = blankPenalty();
  if (!terms.length) {
    return [{ id: "added-penalties", title: "", value: "", articleRef: "", penalties: [row] }];
  }
  return terms.map((term, index) =>
    index === 0 ? { ...term, penalties: [...(term.penalties ?? []), row] } : term,
  );
}

function patchPenalty(
  terms: readonly WorkerTerm[],
  id: string,
  patch: Partial<Pick<PenaltyField, "name" | "value" | "amount">>,
) {
  return terms.map((term) => ({
    ...term,
    penalties: (term.penalties ?? []).map((row) => (row.id === id ? { ...row, ...patch } : row)),
  }));
}

function dropPenalty(terms: readonly WorkerTerm[], id: string) {
  return terms.map((term) => ({ ...term, penalties: (term.penalties ?? []).filter((row) => row.id !== id) }));
}

function withStoredPenalties(terms: WorkerTerm[], stored: StoredClientTerms | null): WorkerTerm[] {
  const saved = stored?.penalties ?? [];
  const used = new Set<string>();
  const next = terms.map((term) => ({
    ...term,
    penalties: (term.penalties ?? []).map((row) => {
      const hit = saved.find((item) => item.id === row.id);
      if (!hit) return row;
      used.add(hit.id);
      return hit;
    }),
  }));
  const extras = saved.filter((item) => !used.has(item.id));
  if (!extras.length) return next;
  if (!next.length) return [{ id: "added-penalties", title: "", value: "", articleRef: "", penalties: extras }];
  return next.map((term, index) => (index === 0 ? { ...term, penalties: [...term.penalties, ...extras] } : term));
}

type IdentityFields = {
  nom: string;
  matricule: string;
  birth_date: string;
  birth_place: string;
  father: string;
  mother: string;
  id_number: string;
  address: string;
};

function statusOption(status: string) {
  return STATUS_OPTIONS.find((s) => s.value === status) ?? STATUS_OPTIONS[0];
}

function FormSection({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border/60 bg-surface p-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-5">
      <header className="mb-4 flex items-start gap-3 border-b border-border/50 pb-3.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-muted text-brand">
          <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold text-foreground">{title}</h3>
          {description ? <p className="mt-0.5 text-[13px] leading-relaxed text-foreground/65">{description}</p> : null}
        </div>
      </header>
      {children}
    </section>
  );
}

function MoneyInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <input
        className={`${rhInput} pr-11 text-right tabular-nums`}
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <span className="pointer-events-none absolute right-3.5 bottom-0 flex h-10 items-center text-xs font-medium text-foreground/40">
        DA
      </span>
    </div>
  );
}

type SiteOpt = {
  id: string;
  code?: string | null;
  name_fr: string;
  is_active: boolean;
  activity_code_id?: string | null;
};
type ActivityOpt = { id: string; code: string; label_fr: string };

function regimeOf(activityId: string, activities: readonly ActivityOpt[]): ActivityRegime | null {
  const code = activities.find((activity) => activity.id === activityId)?.code;
  return isActivityRegime(code) ? code : null;
}

function activityCaption(activityId: string, activities: readonly ActivityOpt[]) {
  const regime = regimeOf(activityId, activities);
  if (regime === "MAINTENANCE") return "MAINTENANCE · صيانة · MAINT.";
  if (regime === "BTPH") return "BTPH · أشغال · BTP";
  return activities.find((activity) => activity.id === activityId)?.label_fr ?? "";
}

const col = dataColumns<HrContractRow>();

type ContractLines = {
  work: Record<string, SelectedSalaryLine>;
  crp: Record<string, SelectedSalaryLine>;
};

type FormState = {
  id?: string;
  employee_id: string;
  site_id: string;
  activity_code_id: string;
  contract_type_code: string;
  work_regime_code: string;
  cnas_regime_code: string;
  qualification_code: string;
  poste_id: string;
  grade: string;
  agency_id: string;
  interim_daily_rate: string;
  poste_fr: string;
  poste_ar: string;
  affectation_principale: boolean;
  salaire_base_monthly: string;
  salaire_net_ref_monthly: string;
  salaire_net_recup_monthly: string;
  start_date: string;
  end_date: string;
  status: "DRAFT" | "ACTIVE" | "SUSPENDED" | "ENDED";
  /** Number printed on the paper. Kept as-is when the contract is imported. */
  contract_number: string;
  /** Daily deduction for an unjustified absence, printed in the contract. */
  retenue: string;
  client_contract_id: string;
  clause_ids: string[];
  terms: WorkerTerm[];
};

const emptyForm = (): FormState => ({
  employee_id: "",
  site_id: "",
  activity_code_id: "",
  contract_type_code: "",
  work_regime_code: "",
  cnas_regime_code: "",
  qualification_code: "",
  poste_id: "",
  grade: "",
  agency_id: "",
  interim_daily_rate: "",
  poste_fr: "",
  poste_ar: "",
  affectation_principale: true,
  salaire_base_monthly: "",
  salaire_net_ref_monthly: "",
  salaire_net_recup_monthly: "",
  start_date: "",
  end_date: "",
  status: "DRAFT",
  contract_number: "",
  retenue: "",
  client_contract_id: "",
  clause_ids: [],
  terms: [],
});

/** Year then sequence. Accepts 2024/109 and 113/2024. */
function compareContractNumbers(a: string, b: string) {
  const parts = (value: string) => {
    const match = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(value);
    if (!match) return null;
    const left = Number(match[1]);
    const right = Number(match[2]);
    if (match[2].length === 4 && match[1].length !== 4) return [right, left] as const;
    return [left, right] as const;
  };
  const yearSeqA = parts(a);
  const yearSeqB = parts(b);
  if (yearSeqA && yearSeqB) {
    if (yearSeqA[0] !== yearSeqB[0]) return yearSeqA[0] - yearSeqB[0];
    return yearSeqA[1] - yearSeqB[1];
  }
  if (yearSeqA) return -1;
  if (yearSeqB) return 1;
  return a.localeCompare(b, "fr", { numeric: true });
}

function describeContract(row: HrContractRow): FilterRow {
  const status = STATUS_OPTIONS.find((item) => item.value === row.status)?.label ?? row.status;
  const year = row.start_date.slice(0, 4);
  const facets: FilterRow["facets"] = [
    { field: "statut", value: row.status, label: `Statut : ${status}` },
  ];
  if (row.contract_type_code) {
    facets.push({ field: "type", value: row.contract_type_code, label: `Type : ${row.contract_type_code}` });
  }
  if (row.site_name) facets.push({ field: "chantier", value: row.site_name, label: `Chantier : ${row.site_name}` });
  if (/^\d{4}$/.test(year)) facets.push({ field: "annee", value: year, label: `Année de début : ${year}` });
  if (!row.end_date) facets.push({ field: "fin", value: "ouverte", label: "Sans date de fin" });
  return {
    text: [row.contract_number, row.matricule, row.employee_name, row.site_name, row.contract_type_code, row.poste_fr, status].filter(Boolean).join(" "),
    matricule: row.matricule,
    facets,
  };
}

export function ContractsManager({
  initialContracts,
  employees,
  sites,
  activities,
  catalogs: initialCatalogs,
  rubriques,
  assignments,
  complianceOptions,
  isSuperAdmin = false,
  canEditCompliance = false,
  postes = [],
  agencies = [],
  contractArchives = NO_ARCHIVES,
  clientContracts = [],
  loadError,
}: {
  contractArchives?: Record<string, { url: string; note: string }>;
  postes?: PosteRow[];
  agencies?: { id: string; label: string; default_daily_rate: number }[];
  initialContracts: HrContractRow[];
  employees: HrEmployeeRow[];
  sites: readonly SiteOpt[];
  activities: readonly ActivityOpt[];
  catalogs: CatalogItem[];
  rubriques: SalaryRubrique[];
  assignments: SalaryAssignment[];
  complianceOptions: ContractComplianceOptions;
  isSuperAdmin?: boolean;
  canEditCompliance?: boolean;
  loadError?: string;
  clientContracts?: OpenClientContract[];
}) {
  const router = useRouter();
  const [rows, setRows] = useState(initialContracts);
  const [seenContracts, setSeenContracts] = useState(initialContracts);
  if (seenContracts !== initialContracts) {
    setSeenContracts(initialContracts);
    setRows(initialContracts);
  }
  const [importOpen, setImportOpen] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
  /** Scanned contract read by the AI for the form being filled; archived once the contract is saved. */
  const [scan, setScan] = useState<(ContractPdfScan & { warnings: string[]; matched: boolean }) | null>(null);
  const [showOriginal, setShowOriginal] = useState(true);
  const [asgRows, setAsgRows] = useState(assignments);
  const [seenAssignments, setSeenAssignments] = useState(assignments);
  if (seenAssignments !== assignments) {
    setSeenAssignments(assignments);
    setAsgRows(assignments);
  }
  const [catalogs, setCatalogs] = useState(initialCatalogs);
  const [seenCatalogs, setSeenCatalogs] = useState(initialCatalogs);
  if (seenCatalogs !== initialCatalogs) {
    setSeenCatalogs(initialCatalogs);
    setCatalogs(initialCatalogs);
  }
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [selectedLines, setSelectedLines] = useState<Record<string, SelectedSalaryLine>>({});
  /** Rubriques paid only on récupération (CRP) days. */
  const [crpLines, setCrpLines] = useState<Record<string, SelectedSalaryLine>>({});
  const [legal, setLegal] = useState<LegalChoice>(emptyLegalChoice());
  /** What the contract had when the form opened; null while it loads. */
  const [legalBase, setLegalBase] = useState<{ choice: LegalChoice; overrides: LegalOverrides } | null>(null);
  const openedId = useRef<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(loadError ?? null);
  const [info, setInfo] = useState<string | null>(null);
  const layout = useUiLayout();
  const showContractAction = (id: string) => !isKeyHidden(layout, itemKey("btn_rh_contract_row", id));
  const [pending, start] = useTransition();
  const confirmDelete = useDeleteConfirm();
  const [printId, setPrintId] = useState<string | null>(null);
  const [viewRow, setViewRow] = useState<HrContractRow | null>(null);
  const [archives, setArchives] = useState(contractArchives);
  const [seenArchives, setSeenArchives] = useState(contractArchives);
  if (seenArchives !== contractArchives) {
    setSeenArchives(contractArchives);
    setArchives(contractArchives);
  }
  const [showPreview, setShowPreview] = useState(true);
  const [trialOpen, setTrialOpen] = useState(false);
  const [preview, setPreview] = useState<(ContractPreviewContext & { key: string }) | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  /** Retenue saved on the contract; null until it is known for an existing contract. */
  const [retenueBase, setRetenueBase] = useState<string | null>("");
  const [identity, setIdentity] = useState<IdentityFields | null>(null);
  const identityEmployee = useRef("");
  const jobs = useMemo(() => catalogOptions(catalogs, "job_title"), [catalogs]);

  const previewEmployee = open ? form.employee_id : "";
  const previewContract = open ? (form.id ?? "") : "";
  const previewKey = `${previewEmployee}|${previewContract}`;
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getContractPreviewContext({
      employee_id: previewEmployee || null,
      contract_id: previewContract || null,
    }).then((r) => {
      if (cancelled) return;
      if (!r.ok) {
        setPreviewError(r.error);
        return;
      }
      setPreviewError(null);
      setPreview({ ...r.data, key: `${previewEmployee}|${previewContract}` });
      if (previewEmployee && identityEmployee.current !== previewEmployee) {
        identityEmployee.current = previewEmployee;
        const filled = contractPrintDefaults(
          {
            contract_number: r.data.contract_number,
            contract_type_code: null,
            poste_ar: null,
            poste_fr: null,
            start_date: "",
            end_date: null,
            salaire_net_ref_monthly: null,
            salaire_net_recup_monthly: null,
            print_data: r.data.print_data,
            employee: r.data.employee ?? EMPTY_PRINT_EMPLOYEE,
          },
          contractTypeDefaults(catalogs, ""),
        );
        setIdentity({
          nom: filled.nom,
          matricule: filled.matricule,
          birth_date: filled.birth_date,
          birth_place: filled.birth_place,
          father: filled.father,
          mother: filled.mother,
          id_number: filled.id_number,
          address: filled.address,
        });
      }
      if (previewContract) {
        const saved = typeof r.data.print_data.retenue === "string" ? r.data.print_data.retenue : "";
        setRetenueBase(saved);
        setForm((f) => (f.id === previewContract && !f.retenue ? { ...f, retenue: saved } : f));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, previewEmployee, previewContract, catalogs]);

  const { kit: printKit, error: kitError } = usePrintKit(CONTRACT_DOC_TYPES);
  const printedPreview = useMemo(() => {
    if (!open || !preview || !printKit) return null;
    const current = preview.key === previewKey;
    const values = contractPrintDefaults({
      contract_number: (current ? preview.contract_number : null) || scan?.read.contract_number || null,
      contract_type_code: form.contract_type_code || null,
      poste_ar: form.poste_ar || null,
      poste_fr: form.poste_fr || null,
      start_date: form.start_date,
      end_date: form.end_date || null,
      salaire_net_ref_monthly: form.salaire_net_ref_monthly ? Number(form.salaire_net_ref_monthly) : null,
      salaire_net_recup_monthly: form.salaire_net_recup_monthly ? Number(form.salaire_net_recup_monthly) : null,
      print_data: {
        ...(current ? preview.print_data : {}),
        retenue: form.retenue.trim(),
        retenue_equivalent: absenceEquivalentAmount(form.terms.flatMap((term) => term.penalties)),
        ...(identity ?? {}),
      },
      employee: (current && preview.employee) || EMPTY_PRINT_EMPLOYEE,
    }, contractTypeDefaults(catalogs, form.contract_type_code));
    return contractHtml(printKit, values);
  }, [open, preview, printKit, previewKey, form, catalogs, identity, scan]);
  const previewClient = clientContracts.find((contract) => contract.id === form.client_contract_id) ?? null;
  const previewHtml = printedPreview?.ok
    ? appendClientTerms(
        printedPreview.data,
        previewClient
          ? storedFromWorkerTerms({
              clientContractId: previewClient.id,
              contractNumber: previewClient.contract_number,
              poste: form.poste_fr,
              terms: form.terms,
              absenceIds: new Set(previewClient.absence.map((rule) => rule.id)),
            })
          : null,
      ).replace("</head>", "<style>@media screen { body { padding: 28px 34px; } }</style></head>")
    : "";
  const previewProblem =
    previewError ?? kitError ?? (printedPreview && !printedPreview.ok ? printedPreview.error : null);
  const employeeOptions = useMemo(
    () =>
      employees
        .filter((e) => e.fiche_done_at || e.id === form.employee_id)
        .map((e) => ({
          value: e.id,
          label: `${e.matricule} · ${e.last_name} ${e.first_name}`,
          keywords: `${e.first_name} ${e.last_name}`,
        })),
    [employees, form.employee_id],
  );
  const gridSuggestion = useMemo(() => {
    const p = postes.find((x) => x.id === form.poste_id);
    if (!p) return null;
    return gridAsOf(
      p.grid.map((g) => ({ ...g, poste_id: p.id })),
      p.id,
      form.grade,
      form.start_date || new Date().toISOString().slice(0, 10),
    );
  }, [postes, form.poste_id, form.grade, form.start_date]);

  function openModal(next: FormState, lines: ContractLines, nextScan: typeof scan = null) {
    identityEmployee.current = "";
    setIdentity(null);
    setScan(nextScan);
    setForm(next);
    setSelectedLines(lines.work);
    setCrpLines(lines.crp);
    setTrialOpen(false);
    setLegal(emptyLegalChoice());
    setLegalBase(next.id ? null : { choice: emptyLegalChoice(), overrides: { IRG: null, CACOBATPH: null } });
    setRetenueBase(next.id ? null : "");
    setError(null);
    setOpen(true);
    openedId.current = next.id;
    if (next.id) {
      const contractId = next.id;
      getContractCompliance(contractId).then((r) => {
        if (openedId.current !== contractId) return;
        if (!r.ok) {
          setError(r.error);
          return;
        }
        const base = legalChoiceFromCompliance(r.data);
        setLegal(base.choice);
        setLegalBase(base);
      });
    }
  }

  function defaultContractLines(): ContractLines {
    const work: Record<string, SelectedSalaryLine> = {};
    for (const r of rubriques) {
      if (r.is_active && r.apply_scope !== "site" && r.default_amount > 0) {
        work[r.id] = { amount: String(r.default_amount), unit: r.unit };
      }
    }
    return { work, crp: {} };
  }

  function linesForContract(contractId: string, employeeId: string): ContractLines {
    const lines: ContractLines = { work: {}, crp: {} };
    for (const a of asgRows) {
      if (!a.is_active) continue;
      if (a.contract_id === contractId || a.employee_id === employeeId) {
        const rub = rubriques.find((r) => r.id === a.rubrique_id);
        const target = a.period_scope === "CRP" ? lines.crp : lines.work;
        target[a.rubrique_id] = { amount: String(a.amount), unit: a.unit ?? rub?.unit ?? "month" };
      }
    }
    return lines;
  }

  function openScan(read: ContractPdfScan) {
    setPdfOpen(false);
    const { form: values, warnings } = contractFormFromPdf(read.read);
    const match = matchPdfEmployee(read.read, employees, read.file_name);
    const hint = (read.read.site ?? "").toLowerCase();
    const site = hint
      ? sites.find(
          (s) =>
            s.is_active &&
            (hint.includes(s.name_fr.toLowerCase()) || (s.code ? hint.includes(s.code.toLowerCase()) : false)),
        )
      : undefined;
    if (!match.employee_id) {
      const near = match.candidates
        .map((id) => employees.find((e) => e.id === id))
        .filter((e) => e !== undefined)
        .map((e) => `${e.matricule} ${e.last_name} ${e.first_name}`);
      warnings.unshift(
        near.length
          ? `Employé non identifié avec certitude : choisissez-le (proches : ${near.join(", ")}).`
          : "Employé introuvable : créez d'abord sa fiche, puis choisissez-le.",
      );
    }
    if (values.retenue) warnings.push("Vérifiez la retenue / jour d'absence lue dans le contrat.");
    setShowOriginal(true);
    openModal(
      {
        ...emptyForm(),
        ...values,
        employee_id: match.employee_id ?? "",
        site_id: site?.id ?? "",
        activity_code_id: site?.activity_code_id ?? "",
        status: "ACTIVE",
      },
      defaultContractLines(),
      { ...read, warnings, matched: Boolean(match.employee_id) },
    );
  }

  function openRow(row: HrContractRow) {
    const contract = clientContracts.find((item) => item.id === row.client_contract_id);
    const fresh = termsFor(contract, row.poste_fr ?? "");
    const stored = row.client_terms;
    const terms = withStoredPenalties(
      fresh.length
        ? fresh.map((term) => {
            const clause = stored?.clauses.find((item) => item.id === term.id);
            if (clause) return { ...term, title: clause.title, value: clause.content, articleRef: clause.article_ref };
            if (stored?.penalty_text && contract?.absence.some((rule) => rule.id === term.id)) {
              const parts = stored.penalty_text.split(" : ");
              return { ...term, value: parts.length > 1 ? parts.slice(1).join(" : ") : stored.penalty_text };
            }
            return term;
          })
        : [
            ...(stored?.penalty_text
              ? [{ id: "penalty", title: "عقوبة الغياب", value: stored.penalty_text, articleRef: "", penalties: [] }]
              : []),
            ...(stored?.clauses.map((clause) => ({
              id: clause.id,
              title: clause.title,
              value: clause.content,
              articleRef: clause.article_ref,
              penalties: [],
            })) ?? []),
          ],
      stored,
    );
    openModal(
      {
        id: row.id,
        contract_number: row.contract_number ?? "",
        employee_id: row.employee_id,
        site_id: row.site_id,
        activity_code_id:
          sites.find((site) => site.id === row.site_id)?.activity_code_id || row.activity_code_id,
        contract_type_code: row.contract_type_code ?? "",
        work_regime_code: row.work_regime_code ?? "",
        cnas_regime_code: row.cnas_regime_code ?? "",
        qualification_code: row.qualification_code ?? "",
        poste_id: row.poste_id ?? "",
        grade: row.grade ?? "",
        agency_id: row.agency_id ?? "",
        interim_daily_rate: row.interim_daily_rate == null ? "" : String(row.interim_daily_rate),
        poste_fr: row.poste_fr ?? "",
        poste_ar: row.poste_ar ?? "",
        affectation_principale: row.affectation_principale,
        salaire_base_monthly: String(row.salaire_base_monthly),
        salaire_net_ref_monthly: String(row.salaire_net_ref_monthly),
        salaire_net_recup_monthly:
          row.salaire_net_recup_monthly == null ? "" : String(row.salaire_net_recup_monthly),
        start_date: row.start_date,
        end_date: row.end_date ?? "",
        status: row.status as FormState["status"],
        retenue: retenueForTerms(contract, terms),
        client_contract_id: row.client_contract_id ?? "",
        clause_ids: terms.map((term) => term.id),
        terms,
      },
      linesForContract(row.id, row.employee_id),
    );
  }

  const openPrincipal =
    !form.id && form.employee_id
      ? rows.find(
          (r) => r.employee_id === form.employee_id && r.affectation_principale && r.status !== "ENDED",
        ) ?? null
      : null;

  const showCacobatph = Boolean(complianceOptions.activity_cacobatph[form.activity_code_id]?.conges);
  const selectedEmployee = employees.find((e) => e.id === form.employee_id);
  const selectedSite = sites.find((s) => s.id === form.site_id);
  const trialRequest = useMemo<TrialRequest>(() => {
    const pack = (lines: Record<string, SelectedSalaryLine>) =>
      Object.entries(lines).map(([rubrique_id, line]) => ({
        rubrique_id,
        amount: Number(line.amount || 0),
        unit: line.unit,
      }));
    const site = asgRows.flatMap((row) => {
      if (!row.is_active || row.site_id !== form.site_id || row.contract_id || row.employee_id) return [];
      if (row.period_scope === "CRP") return [];
      const rub = rubriques.find((item) => item.id === row.rubrique_id);
      const unit = row.unit ?? rub?.unit;
      if (!unit) return [];
      return [{ rubrique_id: row.rubrique_id, amount: Number(row.amount), unit }];
    });
    return {
      base: Number(form.salaire_base_monthly || 0),
      siteId: form.site_id,
      activityId: form.activity_code_id,
      employeeIrgCategory: selectedEmployee?.irg_category ?? null,
      cnasRegime: form.cnas_regime_code,
      irgOption: legal.irg_option,
      irgZone: legal.irg_zone,
      irgRate: Number(legal.irg_rate) || 0,
      cacoOption: legal.caco_option,
      work: pack(selectedLines),
      crp: pack(crpLines),
      site,
    };
  }, [
    asgRows,
    crpLines,
    form.activity_code_id,
    form.cnas_regime_code,
    form.salaire_base_monthly,
    form.site_id,
    legal,
    rubriques,
    selectedEmployee?.irg_category,
    selectedLines,
  ]);

  function submit(thenPrint = false) {
    setError(null);
    if (!form.employee_id) {
      setError(bi("Choisissez l'employé.", "اختر العامل."));
      return;
    }
    if (!form.site_id) {
      setError(bi("Choisissez l'affectation.", "اختر التعيين."));
      return;
    }
    if (!form.activity_code_id) {
      setError(
        bi(
          "Cette affectation n'a pas de classification. Validez-la sur le contrat client.",
          "هذه الورشة بلا تصنيف. صادق عليه في عقد العميل.",
        ),
      );
      return;
    }
    if (!form.start_date) {
      setError(bi("Date de début obligatoire.", "أدخل تاريخ بداية العقد."));
      return;
    }
    if (scan && !form.id && !(form.contract_number ?? "").trim()) {
      setError(bi("Saisissez le numéro écrit sur le contrat.", "أدخل رقم العقد كما هو مكتوب على الورقة."));
      return;
    }
    if (form.retenue.trim() && !isRetenueText(form.retenue)) {
      setError("Retenue / jour d'absence : montant en DA, ou le taux du poste (ex. 5 % par jour).");
      return;
    }
    if (form.id && !legalBase) {
      setError("Chargement des choix IRG / CACOBATPH en cours, réessayez dans un instant.");
      return;
    }
    if (!form.id) {
      const dates = rows
        .filter((row) => row.employee_id === form.employee_id)
        .map((row) => row.start_date)
        .filter(Boolean);
      if (!confirmAnotherCopy("Contrat", "عقد", dates)) return;
    }
    start(async () => {
      const toLines = (lines: Record<string, SelectedSalaryLine>, period_scope: "WORK" | "CRP") =>
        Object.entries(lines).map(([rubrique_id, line]) => ({
          rubrique_id,
          amount: Number(line.amount || 0),
          unit: line.unit,
          period_scope,
        }));
      const salary_lines = [...toLines(selectedLines, "WORK"), ...toLines(crpLines, "CRP")];
      let result: Awaited<ReturnType<typeof upsertHrContract>>;
      try {
        result = await upsertHrContract({
          ...form,
          salaire_base_monthly: Number(form.salaire_base_monthly || 0),
          salaire_net_ref_monthly: Number(form.salaire_net_ref_monthly || 0),
          salaire_net_recup_monthly: form.salaire_net_recup_monthly
            ? Number(form.salaire_net_recup_monthly)
            : null,
          end_date: form.end_date || null,
          interim_daily_rate: (form.interim_daily_rate ?? "").trim()
            ? Number(form.interim_daily_rate)
            : null,
          salary_lines,
        });
      } catch (err) {
        const detail = err instanceof Error ? err.message.trim() : "";
        const hidden =
          !detail ||
          /unexpected response was received|failed to fetch|was not found on the server|network error|load failed/i.test(
            detail,
          );
        setError(
          hidden
            ? bi(
                "Le serveur n'a pas confirmé l'enregistrement. Rechargez la page et vérifiez la liste avant de réessayer.",
                "لم يؤكد الخادم الحفظ. أعد تحميل الصفحة وتحقق من القائمة قبل إعادة المحاولة.",
              )
            : detail,
        );
        router.refresh();
        return;
      }
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const done = result.data;
      const reissue = done.reissue_notice ? ` ${done.reissue_notice}` : "";
      if (done.reissue_notice) {
        setArchives((current) => {
          const nextArchives = { ...current };
          delete nextArchives[done.id];
          return nextArchives;
        });
      }
      let scanNote = "";
      if (scan && !form.id) {
        const attached = await attachContractPdf({ contract_id: done.id, path: scan.path, file_name: scan.file_name });
        if (attached.ok) {
          setArchives((a) => ({ ...a, [done.id]: { url: attached.data.archive_url, note: attached.data.note } }));
        }
        else scanNote = ` Le PDF importé n'a pas été archivé : ${attached.error}`;
        setScan(null);
      }
      const emp = employees.find((e) => e.id === form.employee_id);
      const site = sites.find((s) => s.id === form.site_id);
      const next: HrContractRow = {
        id: done.id,
        employee_id: form.employee_id,
        site_id: form.site_id,
        activity_code_id: form.activity_code_id,
        contract_type_code: form.contract_type_code || null,
        work_regime_code: form.work_regime_code || null,
        cnas_regime_code: form.cnas_regime_code || null,
        poste_ar: form.poste_ar || null,
        poste_fr: form.poste_fr || null,
        qualification_code: form.qualification_code || null,
        poste_id: form.poste_id || null,
        grade: form.grade ? form.grade.toUpperCase() : null,
        agency_id: form.contract_type_code === "INTERIM" ? form.agency_id || null : null,
        interim_daily_rate:
          form.contract_type_code === "INTERIM" && form.interim_daily_rate ? Number(form.interim_daily_rate) : null,
        affectation_principale: form.affectation_principale,
        salaire_base_monthly: Number(form.salaire_base_monthly || 0),
        salaire_net_ref_monthly: Number(form.salaire_net_ref_monthly || 0),
        salaire_net_recup_monthly: form.salaire_net_recup_monthly
          ? Number(form.salaire_net_recup_monthly)
          : null,
        start_date: form.start_date,
        end_date: form.end_date || null,
        status: form.status,
        last_name: emp?.last_name ?? "",
        first_name: emp?.first_name ?? "",
        matricule: emp?.matricule ?? "",
        employee_name: emp ? `${emp.last_name} ${emp.first_name}` : "",
        site_name: site?.name_fr ?? "",
        client_contract_id: form.client_contract_id || null,
        client_terms: null,
        contract_number: (form.contract_number ?? "").trim() || null,
      };
      setRows((prev) => {
        const ended = done.closed_previous
          ? prev.map((r) =>
              r.employee_id === form.employee_id &&
              r.id !== next.id &&
              r.affectation_principale &&
              r.status !== "ENDED"
                ? { ...r, status: "ENDED" }
                : r,
            )
          : prev;
        return [next, ...ended.filter((r) => r.id !== next.id)];
      });
      if (done.warning) {
        setForm((f) => ({ ...f, id: done.id }));
        setError(done.warning + scanNote + reissue);
        return;
      }
      setAsgRows((prev) => {
        const kept = prev.filter((a) => a.contract_id !== next.id && a.employee_id !== form.employee_id);
        const added = salary_lines.flatMap((line) => {
          const rub = rubriques.find((r) => r.id === line.rubrique_id);
          if (!rub || rub.apply_scope === "site") return [];
          return [
            {
              id: `${next.id}-${line.rubrique_id}-${line.period_scope}`,
              rubrique_id: line.rubrique_id,
              employee_id: rub.apply_scope === "employee" ? form.employee_id : null,
              site_id: null,
              contract_id: rub.apply_scope === "employee" ? null : next.id,
              poste_id: null,
              amount: line.amount,
              unit: line.unit ?? rub.unit,
              is_active: true,
              period_scope: line.period_scope,
            },
          ];
        });
        return [...kept, ...added];
      });
      const retenue = form.retenue.trim();
      if (retenueBase === null ? retenue !== "" : retenue !== retenueBase) {
        const saved = await saveContractRetenue({ contract_id: done.id, retenue });
        if (!saved.ok) {
          setForm((f) => ({ ...f, id: done.id }));
          openedId.current = done.id;
          setError(`Contrat enregistré, mais la retenue / jour d'absence ne l'a pas été : ${saved.error}${reissue}`);
          return;
        }
        setRetenueBase(retenue);
      }
      if (identity) {
        const savedIdentity = await saveContractIdentity({ contract_id: done.id, fields: identity });
        if (!savedIdentity.ok) {
          setForm((f) => ({ ...f, id: done.id }));
          openedId.current = done.id;
          setError(`Contrat enregistré, mais les données de la fiche n'ont pas été reportées : ${savedIdentity.error}${reissue}`);
          return;
        }
      }
      if (canEditCompliance && legalBase) {
        const thisMonth = firstOfMonth();
        const legalErrors = await saveLegalChoice({
          contractId: done.id,
          effectiveFrom: !form.id || form.start_date > thisMonth ? form.start_date : thisMonth,
          initial: legalBase.choice,
          next: legal,
          overrides: legalBase.overrides,
          includeCacobatph: showCacobatph,
        });
        if (legalErrors.length) {
          setForm((f) => ({ ...f, id: done.id }));
          openedId.current = done.id;
          const fresh = await getContractCompliance(done.id);
          if (fresh.ok) setLegalBase(legalChoiceFromCompliance(fresh.data));
          setError(`Contrat enregistré, mais IRG / CACOBATPH non appliqué : ${legalErrors.join(" · ")}${reissue}`);
          return;
        }
      }
      setOpen(false);
      if (thenPrint) setPrintId(done.id);
      const saved = done.closed_previous
        ? bi(
            "Contrat enregistré. L'ancien contrat principal a été clôturé la veille.",
            "تم حفظ العقد. أُغلق العقد الرئيسي السابق في اليوم السابق.",
          )
        : bi("Contrat enregistré.", "تم حفظ العقد.");
      setInfo(
        (done.payroll_notice
          ? `${saved} ${done.payroll_notice}`
          : `${saved} ${bi(
              "Les bulletins seront calculés à la génération de la paie, sur décision.",
              "تُحسب الكشوف عند توليد الأجور، بقرار.",
            )}`) + scanNote + reissue,
      );
    });
  }

  function removeContract(row: HrContractRow) {
    const label = row.contract_number || row.employee_name;
    void confirmDelete(
      bi(
        `Supprimer le contrat ${label} ? La fiche et le nom du salarié restent dans le dossier du personnel.`,
        `حذف العقد ${label}؟ تبقى بطاقة العامل واسمه في ملف العمال.`,
      ),
    ).then((confirmed) => {
    if (!confirmed) return;
    start(async () => {
      const result = await deleteHrContract(row.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setRows((prev) => prev.filter((item) => item.id !== row.id));
      setViewRow((current) => (current?.id === row.id ? null : current));
      setError(null);
      setInfo(
        bi(
          "Contrat supprimé. La fiche et le nom du salarié restent dans le dossier du personnel.",
          "تم حذف العقد. بطاقة العامل واسمه باقيان في ملف العمال.",
        ),
      );
    });
    });
  }

  const contractFilter = useScreenFilter({ screen: "rh.contrats", rows, describe: describeContract });

  const columns = [
    col.accessor((r) => r.contract_number ?? "", {
      id: "number",
      header: bi("N° contrat", "رقم العقد"),
      sortFn: (a, b, id) => compareContractNumbers(String(a.getValue(id) ?? ""), String(b.getValue(id) ?? "")),
      cell: ({ row }) => row.original.contract_number || "—",
    }),
    col.accessor("matricule", {
      header: bi("Matricule", "الرقم التسلسلي"),
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.matricule || "—"}</span>,
    }),
    col.accessor("employee_name", {
      header: bi("Nom", "الاسم"),
      cell: ({ row }) => row.original.employee_name || "—",
    }),
    col.accessor("site_name", { header: bi("Affectation", "التعيين") }),
    col.accessor((r) => r.poste_fr || r.poste_ar || "", {
      id: "poste",
      header: bi("Poste", "المنصب"),
      sortFn: (a, b, id) =>
        String(a.getValue(id) ?? "").localeCompare(String(b.getValue(id) ?? ""), "fr", { sensitivity: "base" }),
      cell: ({ row }) =>
        posteWithActivity(
          row.original.poste_fr || row.original.poste_ar,
          regimeOf(row.original.activity_code_id, activities),
        ) || "—",
    }),
    col.accessor((r) => r.contract_type_code ?? "", {
      id: "type",
      header: bi("Type", "النوع"),
      cell: (info) => info.getValue() || "—",
    }),
    col.accessor("salaire_net_ref_monthly", { header: bi("Net chantier", "صافي الميدان") }),
    col.accessor((r) => archives[r.id]?.note ?? "", {
      id: "import_note",
      header: bi("Note", "ملاحظة"),
      cell: ({ row }) => archives[row.original.id]?.note || "—",
    }),
    col.accessor("status", {
      header: bi("Statut", "الحالة"),
      cell: (info) => {
        const s = statusOption(info.getValue());
        return <RhChip tone={s.tone}>{s.label}</RhChip>;
      },
    }),
    col.display({
      id: "actions",
      header: "",
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => (
        <div className="rh-row-actions flex flex-nowrap items-center justify-center gap-1.5">
          {showContractAction("view") ? (
            <Button
              variant="secondary"
              size="sm"
              className={`${contractRowAction} bg-brand hover:bg-brand-hover focus-visible:ring-brand`}
              onClick={() => setViewRow(row.original)}
            >
              <Eye aria-hidden />
              {bi("Afficher", "عرض")}
            </Button>
          ) : null}
          {showContractAction("edit") ? (
            <Button
              variant="secondary"
              size="sm"
              className={`${contractRowAction} bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-600`}
              onClick={() => openRow(row.original)}
            >
              <Pencil aria-hidden />
              {bi("Modifier", "تعديل")}
            </Button>
          ) : null}
          {showContractAction("print") ? (
            <Button
              variant="secondary"
              size="sm"
              className={`${contractRowAction} bg-violet-600 hover:bg-violet-700 focus-visible:ring-violet-600`}
              onClick={() => setPrintId(row.original.id)}
            >
              <Printer aria-hidden />
              {bi("Imprimer", "طباعة")}
            </Button>
          ) : null}
          {showContractAction("archive") && archives[row.original.id] ? (
            <Button
              variant="secondary"
              size="sm"
              className={`${contractRowAction} bg-emerald-600 hover:bg-emerald-700 focus-visible:ring-emerald-600`}
              onClick={() => window.open(archives[row.original.id].url, "_blank", "noopener,noreferrer")}
            >
              <FileText aria-hidden />
              {bi("PDF archivé", "PDF مؤرشف")}
            </Button>
          ) : null}
          {showContractAction("delete") ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={pending}
              className={`${contractRowAction} bg-rose-600 hover:bg-rose-700 focus-visible:ring-rose-600`}
              onClick={() => removeContract(row.original)}
            >
              <Trash2 aria-hidden />
              {bi("Supprimer", "حذف")}
            </Button>
          ) : null}
        </div>
      ),
    }),
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-hidden">
      <RhPageHeader
        title={bi("Contrats de travail", "عقود العمل")}
        actionsTabset="btn_rh_contracts"
        actions={
          <>
            <ToolbarSlot id="exceptions">
              <Button asChild variant="secondary">
                <Link href="/rh/paie/exceptions">{bi("Exceptions", "استثناءات")}</Link>
              </Button>
            </ToolbarSlot>
            <ToolbarSlot id="import">
              <Button variant="secondary" onClick={() => setImportOpen(true)}>
                <Upload aria-hidden />
                {bi("Importer des contrats", "استيراد العقود")}
              </Button>
            </ToolbarSlot>
            <ToolbarSlot id="import_pdf">
              <Button variant="secondary" onClick={() => setPdfOpen(true)}>
                <ScanText aria-hidden />
                {bi("Contrat PDF", "عقد PDF")}
              </Button>
            </ToolbarSlot>
            <ToolbarSlot id="new">
              <Button
                onClick={() => {
                  openModal(emptyForm(), defaultContractLines());
                }}
              >
                {bi("Nouveau contrat", "عقد جديد")}
              </Button>
            </ToolbarSlot>
          </>
        }
      />
      {error ? <RhAlert tone="danger">{error}</RhAlert> : null}
      {info && !error ? <RhAlert tone="success">{info}</RhAlert> : null}
      {importOpen ? (
        <ContractImportDialog
          employees={employees}
          sites={sites}
          activities={activities}
          catalogs={catalogs}
          contracts={rows}
          onClose={() => setImportOpen(false)}
          onImported={() => router.refresh()}
        />
      ) : null}
      {pdfOpen ? <ContractPdfDialog onClose={() => setPdfOpen(false)} onRead={openScan} /> : null}
      {contractFilter.bar}
      <DataTable
        data={contractFilter.rows}
        columns={columns}
        getRowId={(r) => r.id}
        searchable={false}
        pageSize={0}
        numbered
        pinnedScroll
        initialSorting={[{ id: "number", desc: false }]}
        emptyTitle="Aucun contrat"
        emptyBody={contractFilter.emptyHint ?? undefined}
      />

      {open ? (
        <RhModal
          wide
          title={form.id ? bi("Contrat de travail", "عقد عمل") : bi("Nouveau contrat de travail", "عقد عمل جديد")}
          subtitle={
            selectedEmployee ? (
              <span className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-foreground/65">
                  {selectedEmployee.matricule}
                </span>
                <span className="font-medium text-foreground/80">
                  {selectedEmployee.last_name} {selectedEmployee.first_name}
                </span>
                {selectedSite ? <span className="text-foreground/45">· {selectedSite.name_fr}</span> : null}
                <RhChip tone={statusOption(form.status).tone}>{statusOption(form.status).label}</RhChip>
              </span>
            ) : (
              "Remplissez les sections puis enregistrez."
            )
          }
          onClose={() => {
            setOpen(false);
            setTrialOpen(false);
          }}
          footer={
            <>
              <Button
                variant="ghost"
                className="hidden lg:inline-flex"
                onClick={() => setShowPreview((v) => !v)}
              >
                {showPreview ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                {showPreview ? "Masquer l'aperçu" : "Afficher l'aperçu"}
              </Button>
              {error ? (
                <span role="alert" className="mr-auto max-w-xl text-xs font-semibold text-alert-critical">
                  {error}
                </span>
              ) : (
                <span className="mr-auto" />
              )}
              <Button
                variant="secondary"
                onClick={() => {
                  setOpen(false);
                  setTrialOpen(false);
                }}
              >
                {bi("Annuler", "إلغاء")}
              </Button>
              <Button
                variant="secondary"
                disabled={pending}
                title="Enregistre le contrat puis ouvre l'aperçu d'impression"
                onClick={() => submit(true)}
              >
                <Printer aria-hidden />
                {bi("Aperçu et impression", "معاينة وطباعة")}
              </Button>
              <Button disabled={pending} onClick={() => submit()}>
                <Save aria-hidden />
                {pending ? bi("Enregistrement…", "جارٍ الحفظ…") : bi("Enregistrer", "حفظ")}
              </Button>
            </>
          }
        >
          {scan ? (
            <div className="p-1 pb-3 sm:px-2">
              <RhAlert tone={scan.warnings.length ? "warning" : "info"}>
                <p className="font-semibold">
                  {scan.unread
                    ? bi(
                        `Fichier « ${scan.file_name} » affiché. La lecture automatique n'a pas abouti : complétez les champs depuis ses pages.`,
                        "الملف معروض. القراءة الآلية لم تكتمل: أكمل الحقول من صفحاته.",
                      )
                    : bi(
                        `Lu par l'IA depuis « ${scan.file_name} »`,
                        "قُرئ بالذكاء الاصطناعي",
                      )}{" "}
                  — vérifiez chaque champ avant d&apos;enregistrer.
                </p>
                <p className="mt-1">
                  {[
                    scan.read.contract_number ? `N° ${scan.read.contract_number}` : null,
                    [scan.read.last_name_ar, scan.read.first_name_ar].filter(Boolean).join(" ") || null,
                    [scan.read.last_name_latin, scan.read.first_name_latin].filter(Boolean).join(" ") || null,
                    scan.read.birth_date ? `né le ${scan.read.birth_date.split("-").reverse().join("/")}` : null,
                    scan.read.serial_number ? `réf. ${scan.read.serial_number}` : null,
                    scan.read.site ? `chantier : ${scan.read.site}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {scan.warnings.length ? (
                  <ul className="mt-1 list-disc ps-5">
                    {scan.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                ) : null}
                <p className="mt-1 text-xs opacity-75">Le fichier sera archivé avec le contrat à l&apos;enregistrement.</p>
              </RhAlert>
            </div>
          ) : null}
          {!form.id ? (
            <div className="p-1 sm:px-2">
              <RhField label={bi("Numéro écrit sur le PDF", "رقم العقد المكتوب في الملف")} required={Boolean(scan)}>
                <input
                  className={`${rhInput} !placeholder:font-normal !placeholder:text-slate-400`}
                  value={form.contract_number ?? ""}
                  placeholder="tel qu'imprimé, ex. 2025/061"
                  autoComplete="off"
                  onChange={(e) => setForm({ ...form, contract_number: e.target.value })}
                />
              </RhField>
            </div>
          ) : null}
          <div
            className={`grid gap-4 p-1 sm:p-2 ${showPreview || trialOpen ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:items-start" : ""}`}
          >
            <div className={showPreview || trialOpen ? "space-y-4" : "grid gap-4 lg:grid-cols-2 lg:items-start"}>
              <div className="space-y-4">
                <FormSection
                  icon={MapPin}
                  title="Employé, affectation et poste"
                  description="Qui, où, pour quelle activité et à quel poste."
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <RhField label={bi("Employé", "العامل")} required>
                        <Combobox
                          options={employeeOptions}
                          value={form.employee_id}
                          onChange={(v) => setForm({ ...form, employee_id: v })}
                          placeholder="Choisir l'employé…"
                          searchPlaceholder="Matricule, nom ou prénom…"
                          emptyText="Aucun employé trouvé"
                        />
                      </RhField>
                      {form.employee_id && identity ? (
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <p className="sm:col-span-2 text-xs text-foreground/65">
                            {bi(
                              "Données reprises de sa fiche. Laissez-les ou corrigez-les avant d'enregistrer.",
                              "البيانات من بطاقة المعلومات. اتركوها أو عدّلوها قبل الحفظ.",
                            )}
                          </p>
                          {(
                            [
                              ["nom", bi("Nom", "الاسم")],
                              ["matricule", bi("Matricule", "الرقم التسلسلي")],
                              ["birth_date", bi("Date de naissance", "تاريخ الميلاد")],
                              ["birth_place", bi("Lieu de naissance", "مكان الميلاد")],
                              ["father", bi("Père", "الأب")],
                              ["mother", bi("Mère", "الأم")],
                              ["id_number", bi("N° de pièce", "رقم الوثيقة")],
                              ["address", bi("Adresse", "العنوان")],
                            ] as const
                          ).map(([key, label]) => (
                            <RhField key={key} label={label}>
                              <input
                                className={rhInput}
                                value={identity[key]}
                                onChange={(e) => setIdentity({ ...identity, [key]: e.target.value })}
                              />
                            </RhField>
                          ))}
                        </div>
                      ) : form.employee_id ? (
                        <p className="mt-2 text-xs text-foreground/55">{bi("Chargement de la fiche…", "جارٍ تحميل البطاقة…")}</p>
                      ) : null}
                      {openPrincipal ? (
                        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200/80 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/40 dark:text-amber-100">
                          {bi(
                            `Contrat principal encore ouvert (début ${openPrincipal.start_date.split("-").reverse().join("/")}). Clôturez-le avant d'en créer un autre.`,
                            "لهذا العامل عقد رئيسي ما زال مفتوحاً. أقفلوه قبل إنشاء عقد جديد.",
                          )}
                          <button
                            type="button"
                            className="font-semibold text-brand underline"
                            onClick={() => openRow(openPrincipal)}
                          >
                            {bi("Ouvrir ce contrat", "فتح هذا العقد")}
                          </button>
                        </div>
                      ) : null}
                    </div>
                    <RhField
                      label={bi("Affectation", "التعيين")}
                      required
                      hint={form.id ? "Affectation en vigueur : elle ne se modifie pas depuis le contrat." : undefined}
                    >
                      <select
                        className={rhInput}
                        value={form.site_id}
                        disabled={Boolean(form.id)}
                        onChange={(e) => {
                          const nextSite = sites.find((s) => s.id === e.target.value);
                          const onSite = clientContracts.filter((contract) => contract.site_id === e.target.value);
                          const only = onSite.length === 1 ? onSite[0] : undefined;
                          const poste = only?.labor.length === 1 ? only.labor[0].designation : "";
                          const terms = termsFor(only, poste);
                          setForm({
                            ...form,
                            site_id: e.target.value,
                            activity_code_id: nextSite?.activity_code_id || form.activity_code_id,
                            client_contract_id: only?.id ?? "",
                            clause_ids: terms.map((term) => term.id),
                            poste_fr: poste,
                            poste_ar: poste,
                            terms,
                            retenue: retenueForTerms(only, terms),
                          });
                        }}
                      >
                        <option value="">—</option>
                        {sites.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name_fr}
                          </option>
                        ))}
                      </select>
                    </RhField>
                    <RhField
                      label={bi("Activité", "النشاط")}
                      required
                      hint={bi(
                        "Reprise de la classification de l'affectation. Elle se confirme sur le contrat client.",
                        "تصنيف الورشة. يُصادق عليه في عقد العميل ولا يُغيَّر من هنا.",
                      )}
                    >
                      <input
                        className={rhInput}
                        value={activityCaption(form.activity_code_id, activities)}
                        readOnly
                        disabled
                      />
                    </RhField>
                    <div className="space-y-3 sm:col-span-2">
                      <RhField
                        label={bi("Contrat client", "عقد العميل")}
                        hint={bi(
                          "Ses postes, la pénalité d'absence et les clauses confirmées entrent dans le contrat de travail.",
                          "مناصبه وعقوبة الغياب والبنود المؤكدة تدخل في عقد العمل.",
                        )}
                      >
                        <select
                          className={rhInput}
                          value={form.client_contract_id}
                          onChange={(e) => {
                            const chosen = clientContracts.find((contract) => contract.id === e.target.value);
                            const poste = chosen?.labor.length === 1 ? chosen.labor[0].designation : "";
                            const terms = termsFor(chosen, poste);
                            setForm({
                              ...form,
                              client_contract_id: e.target.value,
                              clause_ids: terms.map((term) => term.id),
                              poste_fr: poste,
                              poste_ar: poste,
                              terms,
                              retenue: retenueForTerms(chosen, terms),
                            });
                          }}
                        >
                          <option value="">—</option>
                          {clientContracts
                            .filter((contract) => !form.site_id || contract.site_id === form.site_id)
                            .map((contract) => (
                              <option key={contract.id} value={contract.id}>
                                {contract.contract_number} · {contract.client_name}
                              </option>
                            ))}
                        </select>
                      </RhField>
                      {clientContracts.find((contract) => contract.id === form.client_contract_id)?.labor.length ? (
                        <RhField label={bi("Poste du contrat client", "منصب عقد العميل")} required>
                          <select
                            className={rhInput}
                            value={
                              clientContracts
                                .find((contract) => contract.id === form.client_contract_id)
                                ?.labor.find((item) => item.designation === form.poste_fr)?.id ?? ""
                            }
                            onChange={(e) => {
                              const chosen = clientContracts.find((contract) => contract.id === form.client_contract_id);
                              const labor = chosen?.labor.find((item) => item.id === e.target.value);
                              if (!labor || !chosen) return;
                              const terms = termsFor(chosen, labor.designation);
                              setForm({
                                ...form,
                                poste_fr: labor.designation,
                                poste_ar: labor.designation,
                                terms,
                                clause_ids: terms.map((term) => term.id),
                                retenue: retenueForTerms(chosen, terms),
                              });
                            }}
                          >
                            <option value="">—</option>
                            {clientContracts
                              .find((contract) => contract.id === form.client_contract_id)
                              ?.labor.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.designation}
                                  {item.unit ? ` · ${item.unit}` : ""}
                                </option>
                              ))}
                          </select>
                        </RhField>
                      ) : null}
                      {form.terms.length || form.poste_fr ? (
                        <div className="space-y-3 sm:col-span-2">
                          <p className="text-xs text-foreground/70">
                            {bi(
                              "Clauses du contrat client qui concernent ce poste. Enregistrez pour les confirmer, ou modifiez le texte.",
                              "بنود عقد العميل الخاصة بهذا المنصب. الحفظ مصادقة، ويمكن تعديل النص.",
                            )}
                          </p>
                          {form.terms.filter((term) => term.title || term.value).map((term) => (
                            <RhField key={term.id} label={term.title || bi("Clause", "البند")}>
                              <textarea
                                className={`${rhInput} min-h-16 py-2`}
                                value={term.value}
                                onChange={(e) => {
                                  const terms = form.terms.map((item) =>
                                    item.id === term.id ? { ...item, value: e.target.value } : item,
                                  );
                                  const chosen = clientContracts.find((contract) => contract.id === form.client_contract_id);
                                  setForm({ ...form, terms, retenue: retenueForTerms(chosen, terms) });
                                }}
                              />
                            </RhField>
                          ))}
                          <div className="space-y-2 rounded-xl border border-border/70 bg-surface-muted/30 p-3">
                            <p className="text-xs text-foreground/70">
                              {bi(
                                "Sanctions. Écrivez le type, le taux, puis le montant équivalent au pourcentage pour que le travailleur le voie. Un champ vide n'entre pas dans le contrat.",
                                "العقوبات. اكتبوا النوع والاسم، ثم النسبة أو الرمز، ثم المبلغ المكافئ للنسبة ليطّلع عليه العامل. الحقل الفارغ لا يُكتب في العقد.",
                              )}
                            </p>
                            {form.terms.flatMap((term) => term.penalties ?? []).map((row) => (
                              <div key={row.id} className="grid gap-2 sm:grid-cols-[1fr_1.3fr_0.9fr_auto]">
                                <input
                                  className={rhInput}
                                  dir="auto"
                                  value={row.name}
                                  placeholder={bi("Type et nom, ex. absence ou faute", "النوع والاسم، مثل الغياب أو ارتكاب خطأ")}
                                  onChange={(e) => setForm({ ...form, terms: patchPenalty(form.terms, row.id, { name: e.target.value }) })}
                                />
                                <input
                                  className={rhInput}
                                  dir="auto"
                                  value={row.value}
                                  placeholder={bi("Taux ou symbole, ex. 5 %", "النسبة أو الرمز، مثل 5 %")}
                                  onChange={(e) => setForm({ ...form, terms: patchPenalty(form.terms, row.id, { value: e.target.value }) })}
                                />
                                <input
                                  className={rhInput}
                                  dir="auto"
                                  value={row.amount ?? ""}
                                  placeholder={bi("Montant équivalent, ex. 4 500 DA", "المبلغ المكافئ، مثل 4 500 دج")}
                                  onChange={(e) => setForm({ ...form, terms: patchPenalty(form.terms, row.id, { amount: e.target.value }) })}
                                />
                                <button
                                  type="button"
                                  className="rounded-md px-2 text-xs text-foreground/60 hover:text-foreground"
                                  onClick={() => {
                                    void confirmDelete({
                                      message: bi("Retirer cette sanction ?", "حذف هذه العقوبة؟"),
                                      confirmLabel: "Retirer",
                                    }).then((ok) => {
                                      if (ok) setForm({ ...form, terms: dropPenalty(form.terms, row.id) });
                                    });
                                  }}
                                >
                                  {bi("Retirer", "حذف")}
                                </button>
                              </div>
                            ))}
                            <button
                              type="button"
                              className="text-sm font-medium text-brand"
                              onClick={() => setForm({ ...form, terms: addPenaltyRow(form.terms) })}
                            >
                              {bi("Ajouter une sanction", "إضافة عقوبة")}
                            </button>
                          </div>
                        </div>
                      ) : form.client_contract_id && !form.poste_fr ? (
                        <p className="text-xs text-foreground/70 sm:col-span-2">
                          {bi(
                            "Confirmez le poste du contrat client pour écrire ses clauses.",
                            "أكّدوا منصب عقد العميل لتُكتب بنوده.",
                          )}
                        </p>
                      ) : null}
                    </div>
                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border/70 bg-surface-muted/40 px-3.5 py-2.5 sm:col-span-2">
                      <span>
                        <span className="block text-sm font-medium text-foreground">
                          {bi("Affectation principale", "التعيين الرئيسي")}
                        </span>
                        <span className="block text-xs text-foreground/65">
                          Un seul contrat principal ouvert par employé.
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        className="peer sr-only"
                        checked={form.affectation_principale}
                        onChange={(e) => setForm({ ...form, affectation_principale: e.target.checked })}
                      />
                      <span className="relative h-5 w-9 shrink-0 rounded-full bg-border transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-brand peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40" />
                    </label>
                  </div>
                  <div className="mt-6 mb-4 flex items-center gap-2 text-[13px] font-semibold tracking-wide text-foreground/80 uppercase">
                    <Briefcase className="size-4 text-brand" aria-hidden />
                    Poste
                    <span className="h-px flex-1 bg-border/70" />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <RhField label={bi("Poste (liste)", "المنصب (قائمة)")}>
                      <select
                        className={rhInput}
                        value={form.qualification_code}
                        onChange={(e) => {
                          const job = jobs.find((j) => j.code === e.target.value);
                          setForm({
                            ...form,
                            qualification_code: e.target.value,
                            poste_fr: job?.label_fr ?? form.poste_fr,
                            poste_ar: job?.label_ar ?? form.poste_ar,
                          });
                        }}
                      >
                        <option value="">—</option>
                        {jobs.map((j) => (
                          <option key={j.code} value={j.code}>
                            {j.label_fr === j.label_ar ? j.label_fr : `${j.label_fr} — ${j.label_ar}`}
                          </option>
                        ))}
                      </select>
                    </RhField>
                    {postes.length ? (
                      <>
                        <RhField label={bi("Poste (référentiel)", "المنصب (المرجع)")}>
                          <select
                            className={rhInput}
                            value={form.poste_id}
                            onChange={(e) => {
                              const p = postes.find((x) => x.id === e.target.value);
                              setForm({
                                ...form,
                                poste_id: e.target.value,
                                poste_fr: p?.label_fr ?? form.poste_fr,
                                poste_ar: p?.label_ar ?? form.poste_ar,
                                grade: form.grade || (p?.grid[0]?.grade ?? ""),
                              });
                            }}
                          >
                            <option value="">—</option>
                            {postes
                              .filter((p) => p.is_active || p.id === form.poste_id)
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.code} · {p.label_fr}
                                </option>
                              ))}
                          </select>
                        </RhField>
                        <RhField
                          label={bi("Grade / échelon", "الدرجة")}
                          hint={
                            gridSuggestion
                              ? `Grille : ${gridSuggestion.base_monthly.toLocaleString("fr-DZ")} DA`
                              : form.poste_id
                                ? "Pas de grille pour ce grade"
                                : undefined
                          }
                        >
                          <div className="flex gap-2">
                            <input
                              className={rhInput}
                              value={form.grade}
                              onChange={(e) => setForm({ ...form, grade: e.target.value.toUpperCase() })}
                            />
                            {gridSuggestion && Number(form.salaire_base_monthly) !== gridSuggestion.base_monthly ? (
                              <Button
                                variant="secondary"
                                className="mt-1.5 shrink-0"
                                onClick={() =>
                                  setForm({
                                    ...form,
                                    salaire_base_monthly: String(gridSuggestion.base_monthly),
                                    salaire_net_ref_monthly:
                                      gridSuggestion.net_ref_monthly != null
                                        ? String(gridSuggestion.net_ref_monthly)
                                        : form.salaire_net_ref_monthly,
                                  })
                                }
                              >
                                {bi("Appliquer", "تطبيق")}
                              </Button>
                            ) : null}
                          </div>
                        </RhField>
                      </>
                    ) : null}
                    <RhField
                      label={bi("Intitulé (français)", "المنصب FR")}
                      hint={
                        regimeOf(form.activity_code_id, activities)
                          ? posteWithActivity(form.poste_fr, regimeOf(form.activity_code_id, activities))
                          : bi(
                              "L'abréviation s'ajoute à côté du métier.",
                              "الاختصار يُعرض بجانب المهنة.",
                            )
                      }
                    >
                      <input
                        className={rhInput}
                        value={form.poste_fr}
                        onChange={(e) => setForm({ ...form, poste_fr: e.target.value })}
                      />
                    </RhField>
                    <RhField label={bi("Intitulé (arabe)", "المنصب")}>
                      <input
                        dir="rtl"
                        className={rhInput}
                        value={form.poste_ar}
                        onChange={(e) => setForm({ ...form, poste_ar: e.target.value })}
                      />
                    </RhField>
                  </div>
                </FormSection>

                <FormSection icon={FileSignature} title="Contrat" description="Type, régime de travail, période et statut.">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <RhField label={bi("Type de contrat", "نوع العقد")}>
                      <CatalogSelect
                        items={catalogs}
                        kind="contract_type"
                        value={form.contract_type_code}
                        onChange={(v) => setForm({ ...form, contract_type_code: v })}
                      />
                    </RhField>
                    <WorkRegimeField
                      catalogs={catalogs}
                      value={form.work_regime_code}
                      onChange={(v) => setForm((f) => ({ ...f, work_regime_code: v }))}
                      onCatalogsChange={setCatalogs}
                      canManage={isSuperAdmin}
                    />
                    {form.contract_type_code === "INTERIM" ? (
                      <>
                        <RhField
                          label="Agence d'intérim"
                          hint="Intérimaire : présent au pointage, hors paie, facturé par l'agence"
                        >
                          <select
                            className={rhInput}
                            value={form.agency_id}
                            onChange={(e) => setForm({ ...form, agency_id: e.target.value })}
                          >
                            <option value="">—</option>
                            {agencies.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.label}
                              </option>
                            ))}
                          </select>
                        </RhField>
                        <RhField
                          label="Taux journalier facturé"
                          hint={`Vide = taux de l'agence (${agencies.find((a) => a.id === form.agency_id)?.default_daily_rate ?? 0} DA)`}
                        >
                          <MoneyInput
                            value={form.interim_daily_rate}
                            onChange={(v) => setForm({ ...form, interim_daily_rate: v })}
                          />
                        </RhField>
                      </>
                    ) : null}
                    <RhField label={bi("Début", "البداية")} required>
                      <DayMonthYearField value={form.start_date} onChange={(iso) => setForm({ ...form, start_date: iso })} />
                    </RhField>
                    <RhField label={bi("Fin", "النهاية")} hint="Vide = durée indéterminée">
                      <DayMonthYearField value={form.end_date} onChange={(iso) => setForm({ ...form, end_date: iso })} />
                    </RhField>
                    <div className="sm:col-span-2">
                      <span className="text-[13px] font-semibold text-foreground/85">{bi("Statut", "الحالة")}</span>
                      <div
                        role="radiogroup"
                        aria-label="Statut"
                        className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl border border-border/70 bg-surface-muted/60 p-1 sm:grid-cols-4"
                      >
                        {STATUS_OPTIONS.map((s) => {
                          const active = form.status === s.value;
                          return (
                            <button
                              key={s.value}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => setForm({ ...form, status: s.value })}
                              className={`flex h-9 items-center justify-center gap-2 rounded-lg text-[13px] font-semibold transition ${
                                active
                                  ? "bg-surface text-foreground shadow-sm ring-1 ring-border/70"
                                  : "text-foreground/70 hover:text-foreground"
                              }`}
                            >
                              <span className={`size-2 rounded-full ${s.dot}`} aria-hidden />
                              {s.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </FormSection>
              </div>

              <div className="space-y-4">
                <FormSection icon={Wallet} title="Rémunération" description="Montants mensuels et retenue d'absence.">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <RhField label={bi("Salaire de base", "الأجر الأساسي")}>
                      <MoneyInput
                        value={form.salaire_base_monthly}
                        onChange={(v) => setForm({ ...form, salaire_base_monthly: v })}
                      />
                    </RhField>
                    <RhField label={bi("Net chantier", "صافي الميدان")}>
                      <MoneyInput
                        value={form.salaire_net_ref_monthly}
                        onChange={(v) => setForm({ ...form, salaire_net_ref_monthly: v })}
                      />
                    </RhField>
                    <RhField label={bi("Net récupération", "صافي الراحة")}>
                      <MoneyInput
                        value={form.salaire_net_recup_monthly}
                        onChange={(v) => setForm({ ...form, salaire_net_recup_monthly: v })}
                      />
                    </RhField>
                    {form.terms.some((term) =>
                      clientContracts
                        .find((contract) => contract.id === form.client_contract_id)
                        ?.absence.some((rule) => rule.id === term.id),
                    ) ? null : (
                    <RhField
                      label={bi("Retenue / jour d'absence", "اقتطاع الغياب")}
                      hint={
                        form.id && retenueBase === null
                          ? "Chargement…"
                          : bi(
                              "Selon la clause d'absence du poste choisi.",
                              "حسب بند الغياب الخاص بالمنصب المختار.",
                            )
                      }
                    >
                      <div className="relative">
                        <input
                          className={`${rhInput} ${/^\d/.test(form.retenue) && !form.retenue.includes("%") ? "pr-11 text-right tabular-nums" : ""}`}
                          value={form.retenue}
                          onChange={(e) => setForm({ ...form, retenue: e.target.value })}
                        />
                        {/^\d/.test(form.retenue) && !form.retenue.includes("%") ? (
                          <span className="pointer-events-none absolute right-3.5 bottom-0 flex h-10 items-center text-xs font-medium text-foreground/40">
                            DA
                          </span>
                        ) : null}
                      </div>
                    </RhField>
                    )}
                  </div>
                </FormSection>

                <FormSection
                  icon={Landmark}
                  title="Cotisations et impôts"
                  description="Chaque option affiche ses taux ; les cadres sous chaque champ montrent les taux appliqués."
                >
                  <ContractLegalFields
                    options={complianceOptions}
                    cnasCode={form.cnas_regime_code}
                    onCnasChange={(v) => setForm((f) => ({ ...f, cnas_regime_code: v }))}
                    choice={legal}
                    onChoiceChange={setLegal}
                    employeeId={form.employee_id}
                    employeeIrgCategory={selectedEmployee?.irg_category ?? null}
                    siteId={form.site_id}
                    activityId={form.activity_code_id}
                    showCacobatph={showCacobatph}
                    allowsFixedIrg={contractTypeAllowsFixedIrg(catalogs, form.contract_type_code)}
                    canEdit={canEditCompliance}
                    loading={!legalBase}
                  />
                </FormSection>

                <FormSection
                  icon={ListChecks}
                  title="Rubriques de salaire"
                  description="Choisissez par classe, puis réglez le mode et la valeur de chaque rubrique."
                >
                  <ContractRubriquesField
                    rubriques={rubriques}
                    selected={selectedLines}
                    onChange={(lines) => {
                      setSelectedLines(lines);
                      if (Object.keys(lines).length > 0) setTrialOpen(true);
                    }}
                  />
                </FormSection>

                <FormSection
                  icon={CalendarClock}
                  title="Rubriques de récupération (CRP) · بنود العطلة التعويضية"
                  description="Payées seulement sur les jours pointés CRP. Ces jours sortent du salaire de base et des rubriques à la journée ; les rubriques mensuelles fixes restent dues."
                >
                  <ContractRubriquesField
                    rubriques={rubriques}
                    selected={crpLines}
                    onChange={(lines) => {
                      setCrpLines(lines);
                      if (Object.keys(lines).length > 0) setTrialOpen(true);
                    }}
                    scope="CRP"
                  />
                  <Button type="button" variant="outline" className="mt-3" onClick={() => setTrialOpen((open) => !open)}>
                    <Wallet aria-hidden />
                    {trialOpen
                      ? bi("Fermer le bulletin d'essai", "إغلاق الكشف التجريبي")
                      : bi("Tester les rubriques", "عرض الكشف التجريبي")}
                  </Button>
                </FormSection>
              </div>
            </div>
            {showPreview || trialOpen ? (
              <aside className={trialOpen ? "min-w-0" : "hidden min-w-0 lg:block"}>
                <div className={trialOpen ? "flex flex-col gap-3 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-11rem)] lg:overflow-y-auto" : ""}>
                {trialOpen ? (
                  <div className="overflow-hidden rounded-2xl border border-border/60 bg-surface-muted/70 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
                    <ContractTrialBulletin request={trialRequest} />
                  </div>
                ) : null}
                {showPreview ? (
              <div className="hidden lg:block">
                <div className={`flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-surface-muted/70 shadow-[0_1px_3px_rgba(15,23,42,0.05)] ${trialOpen ? "min-h-[22rem]" : "sticky top-0 h-[calc(100dvh-11rem)]"}`}>
                  <div className="flex items-center justify-between gap-3 border-b border-border/60 bg-surface px-4 py-3">
                    <span className="flex items-center gap-2 font-display text-base font-semibold text-foreground">
                      <FileText className="size-[18px] text-brand" strokeWidth={1.8} aria-hidden />
                      {scan && showOriginal
                        ? bi("Document importé", "الوثيقة المرفوعة")
                        : bi("Aperçu du contrat", "معاينة العقد")}
                    </span>
                    {scan ? (
                      <button
                        type="button"
                        className="text-xs font-semibold text-brand"
                        onClick={() => setShowOriginal((value) => !value)}
                      >
                        {showOriginal
                          ? bi("Voir le modèle", "عرض النموذج")
                          : bi("Voir le fichier", "عرض الملف")}
                      </button>
                    ) : (
                      <span className="text-xs text-foreground/60">
                        {form.employee_id ? "Mis à jour pendant la saisie" : "Choisissez l'employé pour compléter le document"}
                      </span>
                    )}
                  </div>
                  <div className="min-h-0 flex-1 p-3">
                    {scan && showOriginal ? (
                      <OriginalContractView path={scan.path} />
                    ) : previewHtml ? (
                      <iframe
                        title="Aperçu du contrat"
                        srcDoc={previewHtml}
                        className="h-full w-full rounded-lg bg-white shadow-md ring-1 ring-black/5"
                      />
                    ) : (
                      <p className="p-6 text-center text-sm text-foreground/60">
                        {previewProblem ?? "Chargement de l'aperçu…"}
                      </p>
                    )}
                  </div>
                </div>
              </div>
                ) : null}
                </div>
              </aside>
            ) : null}
          </div>
        </RhModal>
      ) : null}
      {viewRow ? (
        <ContractViewDialog
          contractId={viewRow.id}
          title={`${viewRow.matricule} · ${viewRow.employee_name}`.trim()}
          subtitle={[viewRow.site_name, viewRow.contract_type_code, statusOption(viewRow.status).label]
            .filter(Boolean)
            .join(" · ")}
          onClose={() => setViewRow(null)}
          onEdit={() => {
            setViewRow(null);
            openRow(viewRow);
          }}
          onPrint={() => {
            setViewRow(null);
            setPrintId(viewRow.id);
          }}
        />
      ) : null}
      {printId ? (
        <ContractPrintDialog
          contractId={printId}
          onClose={() => setPrintId(null)}
          onArchived={(url) =>
            setArchives((prev) => ({ ...prev, [printId]: { url, note: prev[printId]?.note ?? "" } }))
          }
        />
      ) : null}
    </div>
  );
}
