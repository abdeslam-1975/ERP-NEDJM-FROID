"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  Eye,
  ExternalLink,
  FileText,
  Pencil,
  Upload,
  Plane,
  Plus,
  Printer,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  createLeaveTitle,
  listHrFicheIssueRows,
  saveLeaveTitle,
  upsertHrCorrespondence,
  type HrCorrespondenceRow,
  type HrFileRow,
} from "@/lib/actions/hr-documents";
import { ficheCardRows, type HrFicheIssueListRow } from "@/lib/hr/fiche-card-rows";
import type { CatalogItem } from "@/lib/actions/hr-catalogs";
import {
  getHrEmployeeFiche,
  type HrEmployeeFiche,
  type HrEmployeeField,
  type HrEmployeeRow,
} from "@/lib/actions/hr-employees";
import { confirmAnotherCopy, documentDates } from "@/lib/hr/document-notice";
import { compareByHired, compareByName, compareBySerial } from "@/lib/hr/employee-order";
import { COMPLETION_LABELS } from "@/lib/hr/fiche-completion";
import { valuesFromFicheRecord } from "@/lib/hr/employee-field-utils";
import type { HrFicheSettings } from "@/lib/hr/fiche-settings";
import { emptyFicheValues, ficheWindowValues, valuesFromFiche } from "@/components/rh/employee-fiche-save";
import { loadDocumentExtras, type DocumentExtras } from "@/lib/actions/hr-document-extras";
import { documentPath, type DocumentsTab } from "@/lib/hr/document-tabs";

const EmployeeCardPreview = dynamic(() =>
  import("@/components/rh/employee-card-preview").then((m) => m.EmployeeCardPreview),
);
const EmployeeFicheWindow = dynamic(() =>
  import("@/components/rh/employee-fiche-window").then((m) => m.EmployeeFicheWindow),
);
import { numberTaken } from "@/components/rh/manual-number-input";
import { printHtml as printFrame } from "@/components/rh/print-frame";
import { fetchPrintKit } from "@/components/doc/use-print-kit";
import { printFromKit, type PrintKit } from "@/lib/doc/print-kit";
import type { DocTypeId } from "@/lib/doc/registry";
import { companyLetterheadUrl } from "@/lib/hr/company-letterhead";
import type { HrCompanyProfile } from "@/lib/hr/company-profile";
import { FICHE_DOC_TYPES, ficheHtml } from "@/lib/hr/employee-fiche-doc";
import { activeOptions, leaveKindOptions } from "@/lib/hr/hr-lists";
import {
  formatEstablishmentDate,
  formatOmDate,
  missionDocData,
  missionOrderFieldsSchema,
  missionPayload,
  missionPointageHref,
  missionReference,
  openReturnLabel,
  pickMissionContract,
  type MissionContractHint,
} from "@/lib/hr/mission-order";
import {
  LEAVE_TITLE_FIELD_KEYS,
  leaveDaysLabel,
  leaveNature,
  leaveOfCorrespondence,
  leaveTitleDocData,
  leaveTitleFieldsSchema,
  leaveTitleReference,
} from "@/lib/hr/leave-title";
import {
  MissionOrderDialog,
  emptyMissionDraft,
  missionDraftDateIssue,
  type MissionDraft,
} from "@/components/rh/mission-order-dialog";
import { LeaveTitleDialog, emptyLeaveTitleDraft, type LeaveTitleDraft } from "@/components/rh/leave-title-dialog";
import { uploadSignedPdf } from "@/components/rh/signed-pdf-upload";
import { Button } from "@/components/ui/button";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import { useScreenFilter } from "@/components/rh/screen-filter-bar";
import type { FilterRow } from "@/lib/hr/screen-filter";
import { RhAlert, RhChip, RhPanel, catalogOptions } from "@/components/rh/rh-ui";

type SiteOpt = { id: string; name_fr: string };

const corrCol = dataColumns<HrCorrespondenceRow>();
const empCol = dataColumns<HrEmployeeRow>();

const COMPLETION_MARK = {
  all: {
    chip: "border-alert-success/40 bg-alert-success/10 text-alert-success",
    dot: "bg-alert-success",
    fr: "Complet",
    ar: "مكتمل",
  },
  required: {
    chip: "border-alert-warning/40 bg-alert-warning/10 text-alert-warning",
    dot: "bg-alert-warning",
    fr: "Obligatoire",
    ar: "إجباري",
  },
  missing: {
    chip: "border-alert-critical/40 bg-alert-critical/10 text-alert-critical",
    dot: "bg-alert-critical",
    fr: "Incomplet",
    ar: "ناقص",
  },
} as const;

function CompletionMark({ level, detail }: { level: keyof typeof COMPLETION_MARK; detail: string }) {
  const mark = COMPLETION_MARK[level];
  return (
    <span
      aria-label={detail}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${mark.chip}`}
    >
      <span className={`size-1.5 shrink-0 rounded-full ${mark.dot}`} aria-hidden />
      <span>{mark.fr}</span>
      <span aria-hidden className="opacity-40">·</span>
      <bdi>{mark.ar}</bdi>
    </span>
  );
}

function ReferenceCell({ reference, sub }: { reference: string; sub?: string }) {
  return (
    <div className="whitespace-nowrap">
      <div className="font-mono text-[13px] font-semibold tracking-tight text-brand">{reference || "—"}</div>
      {sub ? <div className="mt-0.5 text-[13px] font-medium text-foreground">{sub}</div> : null}
    </div>
  );
}

function PersonCell({ name, matricule }: { name: string; matricule?: string | null }) {
  return (
    <div className="min-w-0">
      <div className="truncate font-semibold text-foreground">{name || "—"}</div>
      {matricule ? <div className="font-mono text-[13px] font-medium text-foreground">{matricule}</div> : null}
    </div>
  );
}

function RowAction({ label, icon: Icon, onClick }: { label: string; icon: LucideIcon; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-8 rounded-lg text-foreground/55 hover:text-brand"
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      <Icon className="size-4" strokeWidth={1.9} />
    </Button>
  );
}

/** Same width and colors as the contract register actions. */
const registerRowAction =
  "min-w-[8.75rem] w-auto shrink-0 gap-1.5 whitespace-nowrap border-transparent text-white shadow-sm";

const REGISTER_ACTION_TONE = {
  view: "bg-brand hover:bg-brand-hover focus-visible:ring-brand",
  edit: "bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-600",
  print: "bg-violet-600 hover:bg-violet-700 focus-visible:ring-violet-600",
  archive: "bg-emerald-600 hover:bg-emerald-700 focus-visible:ring-emerald-600",
  pointage: "bg-sky-600 hover:bg-sky-700 focus-visible:ring-sky-600",
} as const;

function SignedPdfButton({ url, onAttach }: { url: string | null; onAttach: () => void }) {
  if (url) {
    return (
      <RegisterAction
        label="PDF signé"
        icon={FileText}
        tone="archive"
        title="Ouvrir le PDF signé"
        onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
      />
    );
  }
  return (
    <Button
      variant="secondary"
      size="sm"
      title="Joindre le PDF après signature"
      className="min-w-[8.75rem] w-auto shrink-0 gap-1.5 whitespace-nowrap border-emerald-600 bg-white text-emerald-800 shadow-sm hover:bg-emerald-50 focus-visible:ring-emerald-600"
      onClick={onAttach}
    >
      <Upload aria-hidden />
      PDF signé
    </Button>
  );
}

function RegisterAction({
  label,
  icon: Icon,
  tone,
  title,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  tone: keyof typeof REGISTER_ACTION_TONE;
  title?: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="secondary"
      size="sm"
      title={title ?? label}
      className={`${registerRowAction} ${REGISTER_ACTION_TONE[tone]}`}
      onClick={onClick}
    >
      <Icon aria-hidden />
      {label}
    </Button>
  );
}

function RegisterSection({
  icon: Icon,
  color,
  title,
  action,
  children,
}: {
  icon: LucideIcon;
  color: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <RhPanel padded={false} className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-border/60 px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3.5">
          <span
            className="flex size-11 shrink-0 items-center justify-center rounded-2xl"
            style={{ background: `${color}17`, color }}
          >
            <Icon className="size-5" strokeWidth={1.8} aria-hidden />
          </span>
          <h3 className="font-display text-lg font-bold tracking-tight text-foreground">{title}</h3>
        </div>
        {action}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-4 sm:p-5">{children}</div>
    </RhPanel>
  );
}

function periodLabel(start: string | null | undefined, end: string | null | undefined) {
  const from = formatOmDate(start);
  const to = formatOmDate(end);
  if (from && to) return from === to ? from : `${from} → ${to}`;
  return from || to || "—";
}

function textPayload(payload: Record<string, unknown>, key: string) {
  const value = payload[key];
  return typeof value === "string" ? value : "";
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
  const cleanup = () => frame.remove();
  win.addEventListener("afterprint", cleanup);
  const run = () => {
    win.focus();
    win.print();
    window.setTimeout(cleanup, 2000);
  };
  const images = Array.from(doc.images);
  if (images.length === 0) {
    run();
    return;
  }
  let pending = images.length;
  const done = () => {
    pending -= 1;
    if (pending <= 0) run();
  };
  for (const image of images) {
    if (image.complete) done();
    else {
      image.addEventListener("load", done);
      image.addEventListener("error", done);
    }
  }
}

/** Prints a document from its approved template; resolves to the error message, if any. */
async function printFromTemplate(
  types: readonly DocTypeId[],
  render: (kit: PrintKit, origin: string) => { ok: true; data: string } | { ok: false; error: string },
  output: (html: string) => void = printHtml,
): Promise<string | null> {
  const kit = await fetchPrintKit(types);
  if (!kit.ok) return kit.error;
  const html = render(kit.data, window.location.origin);
  if (!html.ok) return html.error;
  output(html.data);
  return null;
}

export type { DocumentsTab };

/** Registers rendered by the page (server data), not by this component. */
function isPageRegister(tab: DocumentsTab) {
  return tab === "contrats" || tab === "bulletins";
}

function documentYear(value: string | null | undefined) {
  const year = (value ?? "").slice(0, 4);
  return /^\d{4}$/.test(year) ? year : "";
}

function describeCorrespondence(row: HrCorrespondenceRow, yearLabel: string): FilterRow {
  const year = documentYear(row.start_date || row.created_at);
  const facets: FilterRow["facets"] = [];
  if (year) facets.push({ field: "annee", value: year, label: `${yearLabel} : ${year}` });
  return {
    text: [row.number, row.matricule, row.last_name, row.first_name, row.employee_name].filter(Boolean).join(" "),
    matricule: row.matricule,
    facets,
  };
}

function describeFicheEmployee(row: HrEmployeeRow): FilterRow {
  const year = documentYear(row.hired_at);
  const facets: FilterRow["facets"] = [];
  if (row.status) facets.push({ field: "statut", value: row.status, label: `Statut : ${row.status}` });
  if (year) facets.push({ field: "annee", value: year, label: `Année d'embauche : ${year}` });
  if (!row.nss) facets.push({ field: "manque", value: "nss", label: "Sans NSS" });
  if (!row.nin) facets.push({ field: "manque", value: "nin", label: "Sans NIN" });
  if (row.card_completion) {
    facets.push({
      field: "documents",
      value: row.card_completion.documents,
      label: COMPLETION_LABELS.documents[row.card_completion.documents].ar,
    });
    facets.push({
      field: "champs",
      value: row.card_completion.fields,
      label: COMPLETION_LABELS.fields[row.card_completion.fields].ar,
    });
  }
  return {
    text: [
      row.matricule,
      row.fiche_reference,
      row.previous_card ? "précédente" : "actuelle",
      row.last_name,
      row.first_name,
      row.last_name_ar,
      row.first_name_ar,
      row.nss,
      row.nin,
      row.card_completion ? COMPLETION_LABELS.documents[row.card_completion.documents].fr : "",
      row.card_completion ? COMPLETION_LABELS.documents[row.card_completion.documents].ar : "",
      row.card_completion ? COMPLETION_LABELS.fields[row.card_completion.fields].fr : "",
      row.card_completion ? COMPLETION_LABELS.fields[row.card_completion.fields].ar : "",
    ]
      .filter(Boolean)
      .join(" "),
    matricule: row.matricule,
    facets,
    periods: row.card_periods,
  };
}

const PAGE_WIDTH = 794;
const PAGE_HEIGHT = 1123;

function MissionPreviewFrame({ html, title }: { html: string; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1, Math.max(0.35, (el.clientWidth - 32) / PAGE_WIDTH)));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} className="min-h-0 flex-1 overflow-auto bg-neutral-100 px-4 py-4">
      <div className="mx-auto" style={{ width: PAGE_WIDTH * scale, height: PAGE_HEIGHT * scale }}>
        <iframe
          title={title}
          srcDoc={html}
          className="origin-top-left bg-white shadow"
          style={{ width: PAGE_WIDTH, height: PAGE_HEIGHT, transform: `scale(${scale})` }}
        />
      </div>
    </div>
  );
}

export function DocumentsManager({
  files,
  correspondences,
  employees: employeesProp,
  sites: sitesProp,
  catalogs: catalogsProp,
  contracts: contractsProp,
  company,
  letterheadUrl: letterheadProp = null,
  employeeFields: fieldsProp,
  ficheCatalogs: ficheCatalogsProp,
  ficheSettings: ficheSettingsProp,
  openMission = false,
  initialTab = "missions",
  register = null,
  customRegister = null,
  openTitleId,
  loadError,
  allowPastMissions: allowPastProp = false,
}: {
  files: HrFileRow[];
  correspondences: HrCorrespondenceRow[];
  employees: HrEmployeeRow[];
  sites: readonly SiteOpt[];
  catalogs: CatalogItem[];
  contracts: MissionContractHint[];
  /** Company identity: document references and default « donneur d'ordre » / « fait à ». */
  company: HrCompanyProfile;
  letterheadUrl?: string | null;
  employeeFields: HrEmployeeField[];
  /** Catalogues of the employee card (sites merged into the affectations). */
  ficheCatalogs: CatalogItem[];
  ficheSettings: HrFicheSettings;
  openMission?: boolean;
  initialTab?: DocumentsTab;
  /** Contracts or payslips register of `initialTab`, rendered by the page. */
  register?: ReactNode;
  /** Register of the documents created from the interface (« Autres documents »). */
  customRegister?: ReactNode;
  /** LEAVE correspondence whose titre de congé opens on arrival. */
  openTitleId?: string;
  loadError?: string;
  /** Super admin may create a mission order on a past date. */
  allowPastMissions?: boolean;
}) {
  const router = useRouter();
  const titleOnArrival = openTitleId
    ? correspondences.find((row) => row.id === openTitleId && row.type_code === "LEAVE")
    : undefined;
  const [tab, setTab] = useState<DocumentsTab>(titleOnArrival ? "conges" : initialTab);
  const [missionOpen, setMissionOpen] = useState(openMission);
  const [ficheSort, setFicheSort] = useState<"serial" | "hired" | "alpha">("serial");
  const [ficheIssues, setFicheIssues] = useState<HrFicheIssueListRow[]>([]);
  const emptyMission = () => emptyMissionDraft(company);
  const [missionForm, setMissionForm] = useState<MissionDraft>(emptyMission);
  const [missionError, setMissionError] = useState<string | null>(null);
  const [missionPreview, setMissionPreview] = useState<{ title: string; html: string | null; error: string | null } | null>(null);
  const [titleForm, setTitleForm] = useState<LeaveTitleDraft | null>(() =>
    titleOnArrival ? titleDraftFromRow(titleOnArrival) : null,
  );
  const [titleError, setTitleError] = useState<string | null>(null);
  const [corrRows, setCorrRows] = useState(correspondences);
  useEffect(() => {
    setCorrRows(correspondences);
  }, [correspondences]);
  const signedFile = useRef<HTMLInputElement>(null);
  const signTarget = useRef<HrCorrespondenceRow | null>(null);
  const [pending, start] = useTransition();
  const [cardPreview, setCardPreview] = useState<HrEmployeeFiche | null>(null);
  const [ficheWindow, setFicheWindow] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState<string | null>(loadError ?? null);
  const [info, setInfo] = useState<string | null>(null);
  const [pointageHref, setPointageHref] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<DocumentExtras | null>(null);
  const employees = loaded?.employees.length ? loaded.employees : employeesProp;
  const sites = loaded?.sites ?? sitesProp;
  const catalogs = loaded?.catalogs ?? catalogsProp;
  const contracts = loaded?.contracts.length ? loaded.contracts : contractsProp;
  const letterheadUrl = loaded?.letterheadUrl ?? letterheadProp;
  const employeeFields = loaded?.employeeFields.length ? loaded.employeeFields : fieldsProp;
  const ficheCatalogs = loaded?.ficheCatalogs.length ? loaded.ficheCatalogs : ficheCatalogsProp;
  const ficheSettings = loaded?.ficheSettings ?? ficheSettingsProp;
  const allowPastMissions = loaded?.allowPastMissions ?? allowPastProp;

  useEffect(() => {
    if (tab !== "fiches" && tab !== "missions" && tab !== "conges") return;
    let cancel = false;
    loadDocumentExtras(tab).then((extra) => {
      if (!cancel) setLoaded(extra);
    });
    if (tab === "fiches") {
      listHrFicheIssueRows().then((result) => {
        if (!cancel && result.ok) setFicheIssues(result.data);
      });
    }
    return () => {
      cancel = true;
    };
  }, [tab]);

  function closeMission() {
    setMissionOpen(false);
    setMissionForm(emptyMission());
    setMissionError(null);
    if (openMission) router.replace(documentPath("missions"));
  }

  function draftFromRow(row: HrCorrespondenceRow): MissionDraft {
    const emp = employees.find((item) => item.id === row.employee_id);
    const [fallbackNom, ...rest] = (row.employee_name || "").split(" ");
    const legacyMoyen =
      textPayload(row.payload, "moyen") ||
      (textPayload(row.payload, "transport_mode") === "TRAIN"
        ? "Train"
        : textPayload(row.payload, "transport_mode") === "TAXI"
          ? "Taxi"
          : textPayload(row.payload, "transport_mode") === "PLANE" ||
              textPayload(row.payload, "transport_mode") === "AVION"
            ? "Avion"
            : "");
    return {
      ...emptyMission(),
      id: row.id,
      numero: row.number,
      employee_id: row.employee_id,
      site_id: row.site_id ?? "",
      matricule: textPayload(row.payload, "matricule") || row.matricule,
      nom: textPayload(row.payload, "nom") || emp?.last_name || fallbackNom || "",
      prenom: textPayload(row.payload, "prenom") || emp?.first_name || rest.join(" "),
      affectation: textPayload(row.payload, "affectation"),
      codeAffectation: textPayload(row.payload, "codeAffectation"),
      poste: textPayload(row.payload, "poste") || textPayload(row.payload, "fonction"),
      pointageCode: (["MS", "CH", "HP", "CH-HP"].includes(textPayload(row.payload, "pointageCode"))
        ? textPayload(row.payload, "pointageCode")
        : "MS") as MissionDraft["pointageCode"],
      missionAffectation: textPayload(row.payload, "missionAffectation"),
      missionSiteId: textPayload(row.payload, "missionSiteId"),
      missionPoste: textPayload(row.payload, "missionPoste"),
      dest1: textPayload(row.payload, "dest1") || textPayload(row.payload, "destination_1") || textPayload(row.payload, "destination"),
      dest2: textPayload(row.payload, "dest2") || textPayload(row.payload, "destination_2"),
      lieuDepart: textPayload(row.payload, "lieuDepart") || textPayload(row.payload, "depart_lieu"),
      dateDepart: textPayload(row.payload, "dateDepart") || textPayload(row.payload, "depart_date") || row.start_date || "",
      heureDepart: textPayload(row.payload, "heureDepart") || textPayload(row.payload, "depart_heure"),
      lieuRetour: textPayload(row.payload, "lieuRetour") || textPayload(row.payload, "retour_lieu"),
      dateRetour: textPayload(row.payload, "dateRetour") || textPayload(row.payload, "retour_date") || row.end_date || "",
      heureRetour: textPayload(row.payload, "heureRetour") || textPayload(row.payload, "retour_heure"),
      motif: textPayload(row.payload, "motif") || textPayload(row.payload, "object"),
      moyen: legacyMoyen,
      modele: textPayload(row.payload, "modele") || textPayload(row.payload, "vehicle_model"),
      immat: textPayload(row.payload, "immat") || textPayload(row.payload, "vehicle_plate"),
      kmDepart: textPayload(row.payload, "kmDepart") || textPayload(row.payload, "km_depart"),
      kmRetour: textPayload(row.payload, "kmRetour") || textPayload(row.payload, "km_retour"),
      pieceType: textPayload(row.payload, "pieceType"),
      pieceNum: textPayload(row.payload, "pieceNum") || textPayload(row.payload, "id_number"),
      pieceDelivre: textPayload(row.payload, "pieceDelivre") || textPayload(row.payload, "id_issued_on"),
      pieceFonction: textPayload(row.payload, "pieceFonction") || textPayload(row.payload, "issuer_fonction"),
      pieceLieu: textPayload(row.payload, "pieceLieu") || textPayload(row.payload, "id_issued_place"),
      donneur: textPayload(row.payload, "donneur") || textPayload(row.payload, "issuer_service") || emptyMission().donneur,
      faitA: textPayload(row.payload, "faitA") || textPayload(row.payload, "done_at") || emptyMission().faitA,
      dateDoc: textPayload(row.payload, "dateDoc") || textPayload(row.payload, "done_on") || emptyMission().dateDoc,
      savedDateDepart: row.start_date ?? "",
      savedDateRetour: row.end_date ?? "",
    };
  }

  function printMission(draft: MissionDraft, report: (message: string) => void = setMissionError) {
    const checked = missionOrderFieldsSchema.safeParse({
      ...draft,
      matricule: draft.matricule || "—",
      nom: draft.nom || "—",
    });
    if (!checked.success) {
      report(checked.error.issues[0]?.message ?? "Données invalides");
      return;
    }
    const fields = { ...checked.data, numero: draft.numero };
    printFromTemplate(["ordre_mission"], (kit, origin) =>
      printFromKit(kit, "ordre_mission", missionDocData(fields, kit.company, companyLetterheadUrl(letterheadUrl, origin), kit.lists), origin),
    ).then((problem) => problem && report(problem));
  }

  function openMissionRow(row: HrCorrespondenceRow) {
    setTab("missions");
    setMissionError(null);
    setMissionForm(draftFromRow(row));
    setMissionOpen(true);
  }

  function saveMission() {
    setMissionError(null);
    if (!missionForm.employee_id) {
      setMissionError("Employé requis.");
      return;
    }
    const checked = missionOrderFieldsSchema.safeParse(missionForm);
    if (!checked.success) {
      setMissionError(checked.error.issues[0]?.message ?? "Données invalides");
      return;
    }
    const dateIssue = missionDraftDateIssue(missionForm, undefined, allowPastMissions);
    if (dateIssue) {
      setMissionError(dateIssue.message);
      return;
    }
    if (!missionForm.id && numberTaken(missionForm.numero, omRows.map((row) => row.number))) {
      setMissionError("Ce numéro est déjà utilisé.");
      return;
    }
    if (
      !missionForm.id &&
      !confirmAnotherCopy(
        "Ordre de mission",
        "أمر بمهمة",
        documentDates(omRows, missionForm.employee_id),
      )
    ) {
      return;
    }
    start(async () => {
      const r = await upsertHrCorrespondence({
        id: missionForm.id,
        employee_id: missionForm.employee_id,
        site_id: missionForm.site_id || null,
        type_code: "OM",
        status_code: "ISSUED",
        start_date: checked.data.dateDepart,
        end_date: checked.data.dateRetour,
        payload: missionPayload(checked.data, company),
        ...(!missionForm.id && missionForm.numero.trim() ? { number: missionForm.numero.trim() } : {}),
      });
      if (!r.ok) {
        setMissionError(r.error);
        return;
      }
      const saved: HrCorrespondenceRow = {
        id: r.data.id,
        employee_id: missionForm.employee_id,
        site_id: r.data.site_id,
        type_code: "OM",
        number: r.data.number,
        status_code: "ISSUED",
        start_date: checked.data.dateDepart,
        end_date: checked.data.dateRetour,
        payload: {
          ...missionPayload(checked.data, company),
          ...(r.data.archive_url ? { archive_url: r.data.archive_url } : {}),
        },
        created_at: new Date().toISOString(),
        created_by: null,
        created_by_name: "—",
        last_name: checked.data.nom,
        first_name: checked.data.prenom ?? "",
        matricule: checked.data.matricule,
        employee_name: `${checked.data.nom} ${checked.data.prenom ?? ""}`.trim(),
        archive_url: r.data.archive_url,
        signed_url: null,
      };
      setCorrRows((prev) => {
        const previous = prev.find((row) => row.id === saved.id);
        return [{ ...saved, signed_url: previous?.signed_url ?? null }, ...prev.filter((row) => row.id !== saved.id)];
      });
      setInfo(`Ordre de mission ${r.data.number} enregistré. Jours MS proposés dans le pointage, à valider.`);
      setPointageHref(
        missionPointageHref({
          employeeId: missionForm.employee_id,
          siteId: r.data.site_id,
          dateDepart: checked.data.dateDepart,
        }),
      );
      setError(null);
      closeMission();
    });
  }

  function consultMission(row: HrCorrespondenceRow) {
    const draft = draftFromRow(row);
    const title = missionReference(row.number, company);
    setMissionPreview({ title, html: null, error: null });
    const checked = missionOrderFieldsSchema.safeParse({
      ...draft,
      matricule: draft.matricule || "—",
      nom: draft.nom || "—",
    });
    if (!checked.success) {
      setMissionPreview({ title, html: null, error: checked.error.issues[0]?.message ?? "Données invalides" });
      return;
    }
    const fields = { ...checked.data, numero: draft.numero };
    printFromTemplate(
      ["ordre_mission"],
      (kit, origin) =>
        printFromKit(kit, "ordre_mission", missionDocData(fields, kit.company, companyLetterheadUrl(letterheadUrl, origin), kit.lists), origin),
      (html) => setMissionPreview({ title, html, error: null }),
    ).then((problem) => {
      if (problem) setMissionPreview({ title, html: null, error: problem });
    });
  }

  function titleDraftFromRow(row: HrCorrespondenceRow): LeaveTitleDraft {
    const emp = employees.find((item) => item.id === row.employee_id);
    const contract = pickMissionContract(contracts, row.employee_id);
    const site = sites.find((item) => item.id === contract?.site_id);
    const idType = catalogOptions(catalogs, "id_type").find((item) => item.code === emp?.id_type_code);
    const saved = (row.payload.titre ?? {}) as Record<string, unknown>;
    const defaults: Record<string, string> = {
      matricule: row.matricule || emp?.matricule || "",
      nom: row.last_name || emp?.last_name || "",
      prenom: row.first_name || emp?.first_name || "",
      affectation: site?.name_fr || emp?.fiche_affectation || "",
      poste: contract?.poste_fr || emp?.fiche_poste || "",
      pieceType: idType?.label_fr || emp?.id_type_code || "",
      pieceNum: emp?.id_number || "",
      donneur: company.hr_service,
      faitA: company.city_short,
      dateDoc: (row.created_at ?? "").slice(0, 10),
    };
    const fields = Object.fromEntries(
      LEAVE_TITLE_FIELD_KEYS.map((key) => [
        key,
        typeof saved[key] === "string" ? (saved[key] as string) : (defaults[key] ?? ""),
      ]),
    ) as Record<(typeof LEAVE_TITLE_FIELD_KEYS)[number], string>;
    const leave = leaveOfCorrespondence(row);
    return {
      ...fields,
      id: row.id,
      numero: row.number,
      employee_id: row.employee_id,
      status_code: row.status_code,
      leave,
      daysText: leave.jours ? String(leave.jours) : "",
      saved: Object.keys(saved).length > 0,
    };
  }

  function newTitle() {
    setTitleError(null);
    setTitleForm(emptyLeaveTitleDraft(company, activeOptions(leaveKindOptions(catalogs))[0]?.code ?? ""));
  }

  function createTitle(draft: LeaveTitleDraft, confirmBalance = false) {
    if (numberTaken(draft.numero, leaveRows.map((row) => row.number))) {
      setTitleError("Ce numéro est déjà utilisé.");
      return;
    }
    if (
      !confirmBalance &&
      !confirmAnotherCopy("Titre de congé", "سند عطلة", documentDates(leaveRows, draft.employee_id))
    ) {
      return;
    }
    start(async () => {
      const r = await createLeaveTitle({
        request: {
          employee_id: draft.employee_id,
          kind: draft.leave.kind,
          start_date: draft.leave.dateDebut,
          end_date: draft.leave.dateFin,
          days: draft.daysText,
        },
        fields: draft,
        number: draft.numero.trim() || undefined,
        confirmBalance,
      });
      if (!r.ok) {
        setTitleError(r.error);
        return;
      }
      if (r.data.status === "balance") {
        const { balance, days } = r.data;
        if (window.confirm(`Solde insuffisant (${balance} j disponibles pour ${days} j demandés). Enregistrer quand même ?`)) {
          createTitle(draft, true);
        }
        return;
      }
      setPointageHref(null);
      setError(null);
      if (r.data.status === "submitted") {
        setInfo(r.data.message);
        setTitleForm(null);
        return;
      }
      const { row } = r.data;
      setCorrRows((prev) => [row, ...prev.filter((item) => item.id !== row.id)]);
      setInfo(
        `Titre de congé ${leaveTitleReference(row.number, company)} enregistré. Jours proposés dans le pointage, à valider.`,
      );
      setTitleForm(null);
    });
  }

  function openTitle(row: HrCorrespondenceRow) {
    setTitleError(null);
    setTitleForm(titleDraftFromRow(row));
  }

  function printTitle(draft: LeaveTitleDraft, report: (message: string) => void = setTitleError) {
    const checked = leaveTitleFieldsSchema.safeParse({
      ...draft,
      matricule: draft.matricule || "—",
      nom: draft.nom || "—",
    });
    if (!checked.success) {
      report(checked.error.issues[0]?.message ?? "Données invalides");
      return;
    }
    printFromTemplate(["titre_conge"], (kit, origin) =>
      printFromKit(
        kit,
        "titre_conge",
        leaveTitleDocData(
          checked.data,
          draft.leave,
          draft.numero,
          kit.company,
          companyLetterheadUrl(letterheadUrl, origin),
          kit.lists,
        ),
        origin,
      ),
    ).then((problem) => problem && report(problem));
  }

  function consultTitle(row: HrCorrespondenceRow) {
    const draft = titleDraftFromRow(row);
    const title = leaveTitleReference(row.number, company);
    setMissionPreview({ title, html: null, error: null });
    const checked = leaveTitleFieldsSchema.safeParse({
      ...draft,
      matricule: draft.matricule || "—",
      nom: draft.nom || "—",
    });
    if (!checked.success) {
      setMissionPreview({ title, html: null, error: checked.error.issues[0]?.message ?? "Données invalides" });
      return;
    }
    printFromTemplate(
      ["titre_conge"],
      (kit, origin) =>
        printFromKit(
          kit,
          "titre_conge",
          leaveTitleDocData(
            checked.data,
            draft.leave,
            draft.numero,
            kit.company,
            companyLetterheadUrl(letterheadUrl, origin),
            kit.lists,
          ),
          origin,
        ),
      (html) => setMissionPreview({ title, html, error: null }),
    ).then((problem) => {
      if (problem) setMissionPreview({ title, html: null, error: problem });
    });
  }

  function saveTitle(confirmBalance = false) {
    if (!titleForm) return;
    setTitleError(null);
    const draft = titleForm;
    if (!draft.id) {
      createTitle(draft);
      return;
    }
    start(async () => {
      const r = await saveLeaveTitle({
        id: draft.id,
        fields: draft,
        confirmBalance,
        leave: {
          kind: draft.leave.kind,
          start_date: draft.leave.dateDebut,
          end_date: draft.leave.dateFin,
          days: draft.daysText,
        },
      });
      if (!r.ok) {
        setTitleError(r.error);
        return;
      }
      if (r.data.status === "balance") {
        const { balance, days } = r.data;
        if (window.confirm(`Solde insuffisant (${balance} j disponibles pour ${days} j demandés). Enregistrer quand même ?`)) {
          saveTitle(true);
        }
        return;
      }
      const { titre, start_date, end_date, kind, days, legend } = r.data;
      setCorrRows((prev) =>
        prev.map((row) =>
          row.id !== draft.id
            ? row
            : {
                ...row,
                start_date: start_date ?? row.start_date,
                end_date: end_date ?? row.end_date,
                payload: {
                  ...row.payload,
                  titre,
                  ...(kind ? { kind } : {}),
                  ...(days != null ? { days } : {}),
                  ...(legend ? { legend } : {}),
                },
              },
        ),
      );
      setPointageHref(null);
      setError(null);
      setInfo(`Titre de congé ${leaveTitleReference(draft.numero, company)} enregistré.`);
      setTitleForm(null);
    });
  }

  const leaveKinds = leaveKindOptions(catalogs);
  const omRows = corrRows.filter((row) => row.type_code === "OM");
  const leaveRows = corrRows.filter((row) => row.type_code === "LEAVE");
  const archiveOf = new Map(
    files.filter((row) => row.doc_type_code === "FICHE_RENSEIGNEMENTS").map((row) => [row.employee_id, row]),
  );

  const employeeColumn = corrCol.accessor((r) => `${r.last_name} ${r.first_name}`.trim() || r.employee_name, {
    id: "employee",
    header: "Employé",
    cell: (info) => <PersonCell name={info.getValue()} matricule={info.row.original.matricule} />,
  });

  const omColumns = [
    corrCol.accessor((r) => missionReference(r.number, company), {
      id: "reference",
      header: "Référence",
      cell: ({ row: { original: r } }) => (
        <ReferenceCell reference={missionReference(r.number, company)} sub={`Établi le ${formatEstablishmentDate(r.created_at)}`} />
      ),
    }),
    employeeColumn,
    corrCol.accessor((r) => textPayload(r.payload, "dest1") || textPayload(r.payload, "destination"), {
      id: "mission",
      header: "Mission",
      cell: (info) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-foreground">{info.getValue() || "—"}</div>
          <div className="whitespace-nowrap text-[13px] font-medium tabular-nums text-foreground">
            {periodLabel(
              info.row.original.start_date,
              info.row.original.end_date || (info.row.original.start_date ? openReturnLabel(company) || null : null),
            )}
          </div>
        </div>
      ),
    }),
    corrCol.accessor((r) => r.created_by_name || "—", {
      id: "created_by",
      header: "Établi par",
      cell: (info) => <span className="font-medium text-foreground">{info.getValue()}</span>,
    }),
    corrCol.display({
      id: "actions",
      header: "",
      enableSorting: false,
      enableHiding: false,
      meta: { align: "right" },
      cell: ({ row: { original: r } }) => (
        <div className="rh-row-actions flex flex-nowrap items-center justify-center gap-1.5">
          <RegisterAction label="Afficher" icon={Eye} tone="view" onClick={() => consultMission(r)} />
          <RegisterAction label="Modifier" icon={Pencil} tone="edit" onClick={() => openMissionRow(r)} />
          <RegisterAction label="Imprimer" icon={Printer} tone="print" onClick={() => printMission(draftFromRow(r), setError)} />
          <SignedPdfButton url={r.signed_url} onAttach={() => chooseSignedPdf(r)} />
          {r.start_date ? (
            <RegisterAction
              label="Pointage"
              icon={CalendarDays}
              tone="pointage"
              title="Voir le pointage"
              onClick={() =>
                router.push(
                  missionPointageHref({ employeeId: r.employee_id, siteId: r.site_id, dateDepart: r.start_date }),
                )
              }
            />
          ) : null}
        </div>
      ),
    }),
  ];

  const leaveColumns = [
    corrCol.accessor((r) => leaveTitleReference(r.number, company), {
      id: "reference",
      header: "Référence",
      cell: ({ row: { original: r } }) => (
        <ReferenceCell reference={leaveTitleReference(r.number, company)} sub={`Émis le ${formatEstablishmentDate(r.created_at)}`} />
      ),
    }),
    employeeColumn,
    corrCol.accessor((r) => leaveNature(leaveKinds, leaveOfCorrespondence(r).kind).fr, {
      id: "nature",
      header: "Nature",
      cell: (info) => <RhChip tone="brand">{info.getValue()}</RhChip>,
    }),
    corrCol.accessor((r) => r.start_date ?? "", {
      id: "period",
      header: "Période",
      cell: ({ row: { original: r } }) => {
        const leave = leaveOfCorrespondence(r);
        return (
          <div className="whitespace-nowrap">
            <div className="font-medium tabular-nums text-foreground">{periodLabel(leave.dateDebut, leave.dateFin)}</div>
            <div className="text-[13px] font-medium text-foreground">{leaveDaysLabel(leave.jours)}</div>
          </div>
        );
      },
    }),
    corrCol.accessor((r) => (r.status_code === "CANCELLED" ? 2 : r.payload.titre ? 0 : 1), {
      id: "state",
      header: "État",
      cell: ({ row: { original: r } }) =>
        r.status_code === "CANCELLED" ? (
          <RhChip tone="danger">Annulé</RhChip>
        ) : r.payload.titre ? (
          <RhChip tone="success">Complété</RhChip>
        ) : (
          <RhChip tone="warning">À compléter</RhChip>
        ),
    }),
    corrCol.display({
      id: "actions",
      header: "",
      enableSorting: false,
      enableHiding: false,
      meta: { align: "right" },
      cell: ({ row: { original: r } }) =>
        r.status_code === "CANCELLED" ? null : (
          <div className="rh-row-actions flex flex-nowrap items-center justify-center gap-1.5">
            <RegisterAction label="Afficher" icon={Eye} tone="view" onClick={() => consultTitle(r)} />
            <RegisterAction label="Modifier" icon={Pencil} tone="edit" onClick={() => openTitle(r)} />
            <RegisterAction
              label="Imprimer"
              icon={Printer}
              tone="print"
              onClick={() => printTitle(titleDraftFromRow(r), setError)}
            />
            <SignedPdfButton url={r.signed_url} onAttach={() => chooseSignedPdf(r)} />
          </div>
        ),
    }),
  ];

  const ficheColumns = [
    empCol.accessor((r) => `${r.last_name} ${r.first_name}`.trim(), {
      id: "employee",
      header: "Employé",
      enableSorting: false,
      cell: (info) => <PersonCell name={info.getValue()} matricule={info.row.original.matricule} />,
    }),
    empCol.accessor((r) => r.fiche_reference ?? "", {
      id: "fiche_reference",
      header: () => (
        <span className="flex flex-col items-start">
          <span>N° de carte</span>
          <span className="font-normal normal-case tracking-normal" dir="rtl">
            رقم البطاقة
          </span>
        </span>
      ),
      enableSorting: false,
      meta: { label: "N° de carte" },
      cell: ({ row: { original: r } }) => (
        <span className="whitespace-nowrap text-sm font-semibold text-foreground">
          {r.fiche_reference || "—"}
          {r.previous_card ? " · précédente" : r.fiche_reference ? " · actuelle" : ""}
        </span>
      ),
    }),
    empCol.accessor((r) => r.hired_at ?? "", {
      id: "hired_at",
      header: () => (
        <span className="flex flex-col items-start">
          <span>Date d&apos;entrée</span>
          <span className="font-normal normal-case tracking-normal" dir="rtl">
            تاريخ الدخول
          </span>
        </span>
      ),
      enableSorting: false,
      meta: { label: "Date d'entrée" },
      cell: ({ row: { original: r } }) => (
        <span className="whitespace-nowrap text-sm font-semibold text-foreground">
          {r.hired_at ? r.hired_at.slice(0, 10).split("-").reverse().join("/") : "—"}
        </span>
      ),
    }),
    empCol.accessor((r) => r.card_completion?.documents ?? "", {
      id: "documents",
      header: () => (
        <span className="flex flex-col items-start">
          <span>Documents</span>
          <span className="font-normal normal-case tracking-normal" dir="rtl">
            الوثائق
          </span>
        </span>
      ),
      enableSorting: false,
      meta: { label: "Documents" },
      cell: ({ row: { original: r } }) => {
        const level = r.card_completion?.documents;
        if (!level) return <span className="text-sm font-semibold text-foreground">—</span>;
        const label = COMPLETION_LABELS.documents[level];
        return <CompletionMark level={level} detail={`${label.fr} — ${label.ar}`} />;
      },
    }),
    empCol.accessor((r) => r.card_completion?.fields ?? "", {
      id: "fields",
      header: () => (
        <span className="flex flex-col items-start">
          <span>Champs</span>
          <span className="font-normal normal-case tracking-normal" dir="rtl">
            الحقول
          </span>
        </span>
      ),
      enableSorting: false,
      meta: { label: "Champs" },
      cell: ({ row: { original: r } }) => {
        const level = r.card_completion?.fields;
        if (!level) return <span className="text-sm font-semibold text-foreground">—</span>;
        const label = COMPLETION_LABELS.fields[level];
        return <CompletionMark level={level} detail={`${label.fr} — ${label.ar}`} />;
      },
    }),
    empCol.accessor((r) => (archiveOf.get(r.id)?.file_url ? 1 : 0), {
      id: "archive",
      header: "PDF archivé",
      enableSorting: false,
      cell: ({ row: { original: r } }) => {
        const archive = r.previous_card
          ? { file_url: r.previous_file_url ?? null }
          : archiveOf.get(r.card_employee_id ?? r.id);
        return archive?.file_url ? (
          <a
            href={archive.file_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            Ouvrir le PDF
          </a>
        ) : (
          <span className="text-sm font-semibold text-foreground">Pas encore archivée</span>
        );
      },
    }),
    empCol.display({
      id: "actions",
      header: "",
      enableSorting: false,
      enableHiding: false,
      meta: { align: "right" },
      cell: ({ row: { original: r } }) => (
        <div className="rh-row-actions flex flex-nowrap items-center justify-center gap-0.5">
          <RowAction label="Afficher la fiche" icon={Eye} onClick={() => showCard(r.card_employee_id ?? r.id)} />
          <RowAction label="Imprimer la fiche" icon={Printer} onClick={() => printCard(r.card_employee_id ?? r.id)} />
          <RowAction label="Modifier la fiche" icon={Pencil} onClick={() => openFicheWindow(r.card_employee_id ?? r.id)} />
        </div>
      ),
    }),
  ];

  function loadCard(employeeId: string, then: (card: HrEmployeeFiche) => void) {
    start(async () => {
      const result = await getHrEmployeeFiche(employeeId);
      if (result.ok) then(result.data);
      else setError(result.error);
    });
  }

  function showCard(employeeId: string) {
    loadCard(employeeId, setCardPreview);
  }

  function printCard(employeeId: string) {
    loadCard(employeeId, (card) =>
      printFromTemplate(
        FICHE_DOC_TYPES,
        (kit, origin) =>
          ficheHtml(kit, valuesFromFicheRecord(card, employeeFields), ficheCatalogs, employeeFields, ficheSettings, origin),
        (html) => printFrame(html, "hr-fiche-print-frame"),
      ).then((problem) => problem && setError(problem)),
    );
  }

  function openFicheWindow(employeeId: string | null) {
    setCardPreview(null);
    if (!employeeId) {
      setFicheWindow(emptyFicheValues(employeeFields.filter((field) => field.is_active)));
      return;
    }
    const row = employees.find((item) => item.id === employeeId);
    setFicheWindow(valuesFromFiche({ ...(row ?? { id: employeeId }), attrs: {} } as HrEmployeeFiche, employeeFields));
    start(async () => {
      const result = await ficheWindowValues(employeeId, employeeFields);
      if (result.ok) setFicheWindow(result.values);
      else setError(result.error);
    });
  }

  function chooseSignedPdf(row: HrCorrespondenceRow) {
    signTarget.current = row;
    const input = signedFile.current;
    if (!input) return;
    input.value = "";
    input.click();
  }

  function onSignedPdf(file: File | undefined) {
    const row = signTarget.current;
    if (!file || !row) return;
    start(async () => {
      const result = await uploadSignedPdf(row.id, file);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setCorrRows((prev) =>
        prev.map((item) =>
          item.id === row.id
            ? { ...item, signed_url: result.signed_url, payload: { ...item.payload, signed_url: result.signed_url } }
            : item,
        ),
      );
      setError(null);
      setInfo(`PDF signé ajouté au document ${row.number}.`);
    });
  }

  function newMission() {
    setMissionError(null);
    setMissionForm(emptyMission());
    setMissionOpen(true);
  }

  const missionFilter = useScreenFilter({
    screen: "rh.documents.missions",
    rows: omRows,
    describe: (row) => describeCorrespondence(row, "Année de la mission"),
    enabled: tab === "missions",
  });
  const leaveTitleFilter = useScreenFilter({
    screen: "rh.documents.conges",
    rows: leaveRows,
    describe: (row) => describeCorrespondence(row, "Année du titre"),
    enabled: tab === "conges",
  });
  const ficheEmployees = ficheCardRows(employees, ficheIssues);
  const ficheFilter = useScreenFilter({
    screen: "rh.documents.fiches",
    rows: ficheEmployees,
    describe: describeFicheEmployee,
    enabled: tab === "fiches",
  });
  const ficheRows = [...ficheFilter.rows].sort(
    ficheSort === "hired" ? compareByHired : ficheSort === "alpha" ? compareByName : compareBySerial,
  );
  const ficheSorts = [
    { id: "serial" as const, fr: "N° de série", ar: "الرقم التسلسلي" },
    { id: "hired" as const, fr: "Date de travail", ar: "تاريخ العمل" },
    { id: "alpha" as const, fr: "Alphabétique", ar: "أبجدي" },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-hidden">
      <input
        ref={signedFile}
        type="file"
        accept=".pdf,application/pdf,image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(event) => onSignedPdf(event.target.files?.[0])}
      />
      {error ? <RhAlert tone="danger">{error}</RhAlert> : null}
      {info && !error ? (
        <RhAlert tone="success">
          {info}
          {pointageHref ? (
            <>
              {" "}
              <Link href={pointageHref} className="font-semibold underline">
                Ouvrir le pointage
              </Link>
            </>
          ) : null}
        </RhAlert>
      ) : null}

      {isPageRegister(tab) ? (
        register
      ) : tab === "autres" ? (
        customRegister
      ) : tab === "missions" ? (
        <RegisterSection
          icon={Plane}
          color="#0ea5e9"
          title="Ordres de mission"
          action={
            <Button onClick={newMission}>
              <Plus aria-hidden />
              Nouvel ordre de mission
            </Button>
          }
        >
          {missionFilter.bar}
          <DataTable
            data={missionFilter.rows}
            columns={omColumns}
            getRowId={(r) => r.id}
            searchable={false}
            pageSize={0}
            numbered
            pinnedScroll
            emptyTitle="Aucun ordre de mission"
            emptyBody={missionFilter.emptyHint ?? "Créez le premier avec « Nouvel ordre de mission »."}
          />
        </RegisterSection>
      ) : tab === "conges" ? (
        <RegisterSection
          icon={CalendarCheck}
          color="#22a06b"
          title="Titres de congé"
          action={
            <Button onClick={newTitle}>
              <Plus aria-hidden />
              Nouveau titre de congé
            </Button>
          }
        >
          {leaveTitleFilter.bar}
          <DataTable
            data={leaveTitleFilter.rows}
            columns={leaveColumns}
            getRowId={(r) => r.id}
            searchable={false}
            pageSize={0}
            numbered
            pinnedScroll
            emptyTitle="Aucun titre de congé"
            emptyBody={leaveTitleFilter.emptyHint ?? "Créez le premier avec « Nouveau titre de congé »."}
          />
        </RegisterSection>
      ) : (
        <RegisterSection
          icon={ClipboardList}
          color="#6366f1"
          title="Fiches de renseignements"
          action={
            <Button disabled={pending} onClick={() => openFicheWindow(null)}>
              <Users aria-hidden />
              Fiche employé
            </Button>
          }
        >
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            {ficheFilter.bar}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="inline-flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <span>Tri</span>
                  <span aria-hidden className="text-foreground/25">·</span>
                  <bdi>الترتيب</bdi>
                </span>
                <div className="inline-flex rounded-full border border-border/70 bg-surface-muted/60 p-0.5" role="group" aria-label="Tri">
                  {ficheSorts.map((item) => {
                    const selected = ficheSort === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setFicheSort(item.id)}
                        className={
                          selected
                            ? "inline-flex items-center rounded-full bg-brand px-3 py-1 text-xs font-semibold text-white"
                            : "inline-flex items-center rounded-full px-3 py-1 text-[13px] font-semibold text-foreground hover:bg-surface"
                        }
                      >
                        {item.fr}
                        <span aria-hidden className={selected ? "mx-1.5 text-white/45" : "mx-1.5 text-foreground/25"}>·</span>
                        <bdi className={selected ? "font-semibold text-white" : "font-semibold text-foreground"}>{item.ar}</bdi>
                      </button>
                    );
                  })}
                </div>
              </div>
              {ficheFilter.active ? (
                <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-muted px-3 py-1 text-xs text-brand" role="status">
                  <span className="size-1.5 rounded-full bg-brand" aria-hidden />
                  <span className="font-semibold">Filtre utilisé</span>
                  <span aria-hidden className="text-brand/40">·</span>
                  <bdi>فلتر مستعمل</bdi>
                </p>
              ) : null}
            </div>
            <DataTable
              key={ficheSort}
              data={ficheRows}
              columns={ficheColumns}
              getRowId={(r) => r.id}
              searchable={false}
              pageSize={0}
              numbered
              pinnedScroll
              emptyTitle="Aucune fiche enregistrée"
              emptyBody={ficheFilter.emptyHint ?? "Créez la première fiche avec « Fiche employé »."}
            />
          </div>
        </RegisterSection>
      )}

      {cardPreview ? (
        <EmployeeCardPreview
          employee={cardPreview}
          fields={employeeFields}
          catalogs={ficheCatalogs}
          fiche={ficheSettings}
          onClose={() => setCardPreview(null)}
          onEdit={() => openFicheWindow(cardPreview.id)}
        />
      ) : null}
      {ficheWindow ? (
        <EmployeeFicheWindow
          employees={employees}
          initialValues={ficheWindow}
          fields={employeeFields}
          catalogs={ficheCatalogs}
          fiche={ficheSettings}
          onClose={() => setFicheWindow(null)}
          onSaved={(saved, message) => {
            setPointageHref(null);
            setError(null);
            setInfo(message);
            if (saved?.fiche_done_at || saved?.fiche_reference) {
              setLoaded((current) => {
                if (!current) return current;
                const without = current.employees.filter((row) => row.id !== saved.id);
                return { ...current, employees: [...without, saved] };
              });
            }
            loadDocumentExtras("fiches").then((extra) => setLoaded(extra));
            listHrFicheIssueRows().then((result) => {
              if (result.ok) setFicheIssues(result.data);
            });
            router.refresh();
          }}
        />
      ) : null}

      {missionPreview ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={`Aperçu · ${missionPreview.title}`}>
          <div className="flex h-[min(92vh,960px)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl">
            <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
              <h3 className="font-display text-base font-semibold text-foreground">Aperçu · {missionPreview.title}</h3>
              <button
                type="button"
                className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-semibold text-foreground/70 hover:bg-surface-muted"
                onClick={() => setMissionPreview(null)}
              >
                Fermer
              </button>
            </div>
            {missionPreview.html ? (
              <MissionPreviewFrame html={missionPreview.html} title={`Aperçu · ${missionPreview.title}`} />
            ) : (
              <p className="p-6 text-center text-sm text-foreground/60">{missionPreview.error ?? "Chargement de l'aperçu…"}</p>
            )}
          </div>
        </div>
      ) : null}
      {missionOpen ? (
        <MissionOrderDialog
          pending={pending}
          error={missionError}
          employees={employees}
          sites={sites}
          catalogs={catalogs}
          contracts={contracts}
          orders={omRows}
          value={missionForm}
          onChange={setMissionForm}
          onClose={closeMission}
          onSubmit={saveMission}
          onPrint={() => printMission(missionForm)}
          onReset={() => {
            setMissionError(null);
            setMissionForm(emptyMission());
          }}
          onOpenOrder={openMissionRow}
          allowPastDates={allowPastMissions}
          letterheadUrl={letterheadUrl}
        />
      ) : null}
      {titleForm ? (
        <LeaveTitleDialog
          company={company}
          pending={pending}
          error={titleError}
          employees={employees}
          sites={sites}
          catalogs={catalogs}
          contracts={contracts}
          titles={leaveRows}
          value={titleForm}
          onChange={setTitleForm}
          onClose={() => {
            setTitleForm(null);
            setTitleError(null);
          }}
          onSubmit={() => saveTitle()}
          onPrint={() => printTitle(titleForm)}
          onReset={newTitle}
          onOpenTitle={openTitle}
          letterheadUrl={letterheadUrl}
        />
      ) : null}
    </div>
  );
}
