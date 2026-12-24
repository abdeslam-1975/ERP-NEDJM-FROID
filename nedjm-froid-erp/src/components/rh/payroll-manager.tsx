"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  closePayrollRun,
  loadPayrollSlipDetails,
  requestPayrollCalculation,
  requestPayrollChainDecision,
  validatePayrollRun,
  type PayrollGenerationRequest,
  type PayrollIrgScales,
  type PayrollRunRow,
  type PayrollSlipDetail,
  type PayrollSlipLineRow,
  type PayrollSlipRow,
} from "@/lib/actions/hr-ops";
import { runStatusLabel, canRequestReopen, type PayrollRunAction } from "@/lib/hr/payroll-run-status";
import { ReopenRequestDialog, SlipVersionsDialog } from "@/components/rh/payroll-reopen-dialogs";
import { DeclarationExportDialog, type DeclarationExportTarget } from "@/components/rh/declaration-export-dialog";
import { periodNatureOf, type DeclarationKind } from "@/lib/hr/external-operations";
import { searchEmployeesForPayroll, type PayrollSearchEmployee } from "@/lib/actions/global-search";
import { ToolbarSlot, UiToolbar } from "@/components/layout/arrange";
import { Button } from "@/components/ui/button";
import { useScreenFilter } from "@/components/rh/screen-filter-bar";
import type { FilterRow } from "@/lib/hr/screen-filter";
import {
  RhAlert,
  RhChip,
  RhField,
  RhPageHeader,
  RhTableWrap,
  RhToolbar,
  bi,
  rhInput,
} from "@/components/rh/rh-ui";
import {
  renderBulletinHtml,
  slipToBulletin,
  type BulletinModel,
} from "@/components/rh/bulletin-print";
import { classTitle, useSalaryClasses } from "@/components/rh/contract-salary-fields";
import { isSalaryCategory, sortBySalaryClass, type SalaryCategory } from "@/lib/hr/payroll-calc";
import { DEFAULT_CNAS_REGIME } from "@/lib/hr/compliance";
import { unverifiedRules } from "@/lib/hr/legal-vars-as-of";
import { SlipTraceDialog } from "@/components/rh/slip-trace-dialog";
import { printHtml } from "@/components/rh/print-frame";
import { deliverPdfFile, fetchPayslipPdfFile, PDF_SHARE_FALLBACK } from "@/components/rh/payslip-pdf-client";
import {
  bulletinRatesFromVars,
  DEFAULT_BULLETIN_SETTINGS,
  tauxUnitSuffix,
  type BulletinLegalRates,
  type HrBulletinSettings,
} from "@/lib/hr/bulletin-settings";

type SiteOpt = { id: string; name_fr: string };
type View = "all" | "social" | "fiscal";
const SLIP_PAGE = 40;
const NO_ARCHIVES: Record<string, string> = {};

function printBulletins(template: string, models: BulletinModel[]) {
  printHtml(renderBulletinHtml(template, models, window.location.origin));
}

function money(n: number) {
  return new Intl.NumberFormat("fr-DZ", {
    maximumFractionDigits: 2,
  }).format(n);
}

function rubricColumns(slips: PayrollSlipRow[], hideZero: boolean) {
  const byCode = new Map<string, PayrollSlipLineRow>();
  for (const slip of slips) {
    for (const line of slip.lines ?? []) {
      if (hideZero && Math.abs(line.amount) === 0) continue;
      if (!byCode.has(line.code)) byCode.set(line.code, line);
    }
  }
  return sortBySalaryClass([...byCode.values()]);
}

function groupByClass(columns: PayrollSlipLineRow[]) {
  const groups: { category: SalaryCategory; cols: PayrollSlipLineRow[] }[] = [];
  for (const col of columns) {
    const category: SalaryCategory = isSalaryCategory(col.category) ? col.category : "1";
    const last = groups[groups.length - 1];
    if (last && last.category === category) last.cols.push(col);
    else groups.push({ category, cols: [col] });
  }
  return groups;
}

function lineForCode(lines: PayrollSlipLineRow[] | undefined, code: string) {
  return (lines ?? []).find((line) => line.code === code);
}

function BulletinPreview({
  template,
  models,
  pending,
  onPdf,
  onClose,
}: {
  template: string;
  models: BulletinModel[];
  pending: boolean;
  onPdf: (mode: "download" | "share") => void;
  onClose: () => void;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const html = useMemo(
    () => renderBulletinHtml(template, models, typeof window !== "undefined" ? window.location.origin : ""),
    [template, models],
  );

  useEffect(() => {
    const frame = frameRef.current;
    const doc = frame?.contentDocument;
    if (!doc) return;
    doc.open();
    doc.write(html);
    doc.close();
  }, [html]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/45 p-2 backdrop-blur-[2px] sm:p-4">
      <div className="mx-auto flex h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border/60 bg-surface shadow-2xl shadow-slate-950/20">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-gradient-to-b from-surface to-surface-muted/40 px-4 py-3">
          <h3 className="font-display text-lg font-semibold tracking-tight">
            {bi("Bulletin de Paie", "كشف الأجر")}
          </h3>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={pending} onClick={() => printBulletins(template, models)}>
              {bi("Imprimer", "طباعة")}
            </Button>
            <Button
              variant="secondary"
              disabled={pending}
              title="Télécharger le PDF · تحميل PDF"
              onClick={() => onPdf("download")}
            >
              {bi("PDF", "PDF")}
            </Button>
            <Button
              variant="secondary"
              disabled={pending}
              title="Partager le PDF · مشاركة PDF"
              onClick={() => onPdf("share")}
            >
              {bi("Partager", "مشاركة")}
            </Button>
            <Button variant="ghost" onClick={onClose}>
              {bi("Fermer", "إغلاق")}
            </Button>
          </div>
        </div>
        <iframe
          ref={frameRef}
          title="Bulletin de Paie"
          className="min-h-0 w-full flex-1 bg-white"
        />
      </div>
    </div>
  );
}

export function PayrollManager({
  initialSlips,
  initialRuns = [],
  generationRequests = [],
  chainDecisionId = null,
  canValidate = false,
  canClose = false,
  sites,
  year,
  month,
  view = "all",
  bulletin = DEFAULT_BULLETIN_SETTINGS,
  bulletinTemplate = "",
  legalRates = { ss_pct: null, pat_pct: null, caco_pct: null, intemp_sal_pct: null, intemp_pat_pct: null },
  irgScales = null,
  bulletinArchives = NO_ARCHIVES,
  loadError,
}: {
  initialSlips: PayrollSlipRow[];
  initialRuns?: PayrollRunRow[];
  generationRequests?: PayrollGenerationRequest[];
  chainDecisionId?: string | null;
  canValidate?: boolean;
  canClose?: boolean;
  sites: readonly SiteOpt[];
  year: number;
  month: number;
  view?: View;
  bulletin?: HrBulletinSettings;
  bulletinTemplate?: string;
  legalRates?: BulletinLegalRates;
  irgScales?: PayrollIrgScales | null;
  /** Archived bulletin PDFs of the month, by employee id. */
  bulletinArchives?: Record<string, string>;
  loadError?: string;
}) {
  const classes = useSalaryClasses();
  const [slips, setSlips] = useState(initialSlips);
  const [archives, setArchives] = useState(bulletinArchives);
  const [seenArchives, setSeenArchives] = useState(bulletinArchives);
  if (seenArchives !== bulletinArchives) {
    setSeenArchives(bulletinArchives);
    setArchives(bulletinArchives);
  }
  const [runs, setRuns] = useState(initialRuns);
  const [siteId, setSiteId] = useState(sites[0]?.id ?? "");
  const [periodYear, setPeriodYear] = useState(year);
  const [periodMonth, setPeriodMonth] = useState(month);
  const [purpose, setPurpose] = useState<"review" | "payment">("payment");
  const [seenServer, setSeenServer] = useState({ initialSlips, initialRuns, year, month });
  if (
    seenServer.initialSlips !== initialSlips ||
    seenServer.initialRuns !== initialRuns ||
    seenServer.year !== year ||
    seenServer.month !== month
  ) {
    setSeenServer({ initialSlips, initialRuns, year, month });
    setSlips(initialSlips);
    setRuns(initialRuns);
    setPeriodYear(year);
    setPeriodMonth(month);
  }
  const [error, setError] = useState<string | null>(loadError ?? null);
  const [info, setInfo] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ models: BulletinModel[]; slips: PayrollSlipRow[] } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get("q") ?? "";
  const payrollFilter = useScreenFilter({
    screen: "rh.paie",
    rows: slips,
    initialText: urlQuery,
    describe: (slip) => {
      const period = `${slip.period_year}-${String(slip.period_month).padStart(2, "0")}`;
      const facets: FilterRow["facets"] = [
        { field: "statut", value: slip.status_code, label: `Statut : ${runStatusLabel(slip.status_code).fr}` },
        {
          field: "mois",
          value: period,
          label: `Mois de paie : ${String(slip.period_month).padStart(2, "0")}/${slip.period_year}`,
        },
      ];
      if (slip.site_name) facets.push({ field: "chantier", value: slip.site_name, label: `Chantier : ${slip.site_name}` });
      if (!slip.nss) facets.push({ field: "manque", value: "nss", label: "Sans NSS" });
      return {
        text: [slip.matricule, slip.employee_name, slip.nss, slip.site_name].filter(Boolean).join(" "),
        matricule: slip.matricule,
        facets,
      };
    },
  });
  const visibleSlips = payrollFilter.rows;
  const listKey = `${year}-${month}-${payrollFilter.signature}`;
  const [page, setPage] = useState(0);
  const [seenListKey, setSeenListKey] = useState(listKey);
  if (seenListKey !== listKey) {
    setSeenListKey(listKey);
    setPage(0);
  }
  const pageCount = Math.max(1, Math.ceil(visibleSlips.length / SLIP_PAGE));
  const safePage = Math.min(page, pageCount - 1);
  const pageSlips = visibleSlips.slice(safePage * SLIP_PAGE, safePage * SLIP_PAGE + SLIP_PAGE);
  const [candidates, setCandidates] = useState<{ q: string; rows: PayrollSearchEmployee[] }>({ q: "", rows: [] });
  const missQuery = payrollFilter.text.trim().length >= 2 && visibleSlips.length === 0 ? payrollFilter.text.trim() : "";
  useEffect(() => {
    if (!missQuery) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const rows = await searchEmployeesForPayroll(missQuery).catch(() => []);
      if (!cancelled) setCandidates({ q: missQuery, rows });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [missQuery]);
  const missing = missQuery && candidates.q === missQuery ? candidates.rows : [];
  const currentRun = runs.find((r) => r.site_id === siteId) ?? null;
  const currentStatus = currentRun?.status_code ?? "DRAFT";
  const generationRequest = currentRun ? null : generationRequests.find((g) => g.site_id === siteId) ?? null;
  const siteName = sites.find((s) => s.id === siteId)?.name_fr ?? "";
  const rateSlip =
    slips.find((s) => !s.compliance || s.compliance.cnas.regime_code === DEFAULT_CNAS_REGIME) ?? slips[0];
  const periodRates = rateSlip ? bulletinRatesFromVars(rateSlip.legal_vars, bulletin) : legalRates;
  const manualSlips = slips.filter((s) => (s.compliance?.override_ids.length ?? 0) > 0);
  const unverifiedKeys = [
    ...new Set(slips.flatMap((s) => unverifiedRules(s.trace).map((r) => r.key))),
  ].sort();
  const unverifiedSlipCount = slips.filter((s) => unverifiedRules(s.trace).length > 0).length;
  const [traceSlip, setTraceSlip] = useState<PayrollSlipRow | null>(null);
  const [runDialog, setRunDialog] = useState<"reopen" | "versions" | null>(null);
  const declarationsProvisional = !runs.length || runs.some((r) => r.status_code === "DRAFT");
  const [declTarget, setDeclTarget] = useState<DeclarationExportTarget | null>(null);
  const exporting = declTarget !== null;

  function openDeclaration(kind: DeclarationKind, site: string | null = null) {
    setError(null);
    setDeclTarget({
      kind,
      year,
      month: kind === "das" || kind === "das_file" ? null : month,
      siteId: site,
      siteName: site ? siteName : undefined,
    });
  }

  function transitionRun(action: PayrollRunAction) {
    if (!currentRun) return;
    if (
      action === "close" &&
      !window.confirm(
        `Clôturer définitivement la paie ${String(month).padStart(2, "0")}/${year} — ${siteName} ?\n` +
          "Bulletins et pointage du mois seront figés ; les corrections passeront en rappel le mois suivant.",
      )
    ) {
      return;
    }
    setError(null);
    setInfo(null);
    const runId = currentRun.id;
    const run = action === "validate" ? validatePayrollRun : closePayrollRun;
    start(async () => {
      const r = await run({ run_id: runId });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      const next = r.data.status_code;
      const from = action === "validate" ? "DRAFT" : "VALIDATED";
      setRuns((prev) => prev.map((x) => (x.id === runId ? { ...x, status_code: next } : x)));
      setSlips((prev) =>
        prev.map((s) => (s.run_id === runId && s.status_code === from ? { ...s, status_code: next } : s)),
      );
      setArchives((prev) => ({ ...prev, ...r.data.archives }));
      const archivedCount = Object.keys(r.data.archives).length;
      setInfo(
        `${
          action === "validate"
            ? "Paie validée : bulletins et pointage du mois figés (réouverture seulement sur décision D7 du SUPER_ADMIN)."
            : "Paie clôturée définitivement."
        }${archivedCount ? ` ${archivedCount} bulletin${archivedCount > 1 ? "s" : ""} archivé${archivedCount > 1 ? "s" : ""} en PDF.` : ""}${
          r.data.archive_error ? ` Archive PDF non créée : ${r.data.archive_error}` : ""
        }`,
      );
    });
  }

  function requestChainDecision() {
    if (!currentRun) return;
    setError(null);
    setInfo(null);
    const runId = currentRun.id;
    start(async () => {
      const r = await requestPayrollChainDecision({ run_id: runId });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      router.push(`/decisions/${r.data.decision_id}`);
    });
  }
  const showLineColumns = slips.every((s) => s.detail_loaded !== false);
  const itemCols = useMemo(
    () => (showLineColumns ? rubricColumns(slips, bulletin.hide_zero_lines) : []),
    [showLineColumns, slips, bulletin.hide_zero_lines],
  );
  const classGroups = useMemo(() => groupByClass(itemCols), [itemCols]);
  const totalCols =
    1 +
    (view !== "fiscal" ? 2 : 0) +
    (view === "social" ? 6 : 0) +
    (view === "fiscal" ? 2 : 0) +
    itemCols.length +
    (view === "all" ? 1 : 0) +
    1;

  function generate(site: string, y: number, m: number, slipPurpose: "review" | "payment") {
    setError(null);
    start(async () => {
      let r: Awaited<ReturnType<typeof requestPayrollCalculation>>;
      try {
        r = await requestPayrollCalculation({
          period_year: y,
          period_month: m,
          site_id: site,
          purpose: slipPurpose,
        });
      } catch {
        setError(bi("Le serveur n'a pas répondu. Rechargez la page et réessayez.", "لم يستجب الخادم. أعد تحميل الصفحة."));
        return;
      }
      if (!r.ok) {
        setError(r.error);
        return;
      }
      router.push(`/decisions/${r.data.decision_id}`);
    });
  }

  function toBulletin(s: PayrollSlipRow) {
    return slipToBulletin(s, bulletin, bulletinRatesFromVars(s.legal_vars, bulletin), irgScales);
  }

  async function withDetails(rows: PayrollSlipRow[]): Promise<PayrollSlipRow[]> {
    const missing = rows.filter((s) => s.detail_loaded === false).map((s) => s.id);
    if (!missing.length) return rows;
    const patches = new Map<string, PayrollSlipDetail>();
    for (let i = 0; i < missing.length; i += SLIP_PAGE * 2) {
      const res = await loadPayrollSlipDetails(missing.slice(i, i + SLIP_PAGE * 2));
      if (!res.ok) throw new Error(res.error);
      for (const patch of res.data) patches.set(patch.id, patch);
    }
    setSlips((prev) => prev.map((s) => (patches.has(s.id) ? { ...s, ...patches.get(s.id)! } : s)));
    return rows.map((s) => (patches.has(s.id) ? { ...s, ...patches.get(s.id)! } : s));
  }

  function openBulletin(rows: PayrollSlipRow[]) {
    setError(null);
    start(async () => {
      try {
        const full = await withDetails(rows);
        setPreview({ models: full.map(toBulletin), slips: full });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Bulletin indisponible.");
      }
    });
  }

  function printRows(rows: PayrollSlipRow[]) {
    setError(null);
    start(async () => {
      try {
        const full = await withDetails(rows);
        printBulletins(bulletinTemplate, full.map(toBulletin));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Impression impossible.");
      }
    });
  }

  function savePdf(rows: PayrollSlipRow[], mode: "download" | "share") {
    const slip = rows[0];
    if (!slip) return;
    setError(null);
    setInfo(null);
    start(async () => {
      const r = await fetchPayslipPdfFile({
        slip_ids: rows.map((row) => row.id),
        year: slip.period_year,
        month: slip.period_month,
      });
      if (!r.ok) return setError(r.error);
      const delivered = await deliverPdfFile(r.data.file, mode);
      if (mode === "share" && delivered === "downloaded") setInfo(PDF_SHARE_FALLBACK);
    });
  }

  return (
    <div className="space-y-5">
      {preview ? (
        <BulletinPreview
          template={bulletinTemplate}
          models={preview.models}
          pending={pending}
          onPdf={(mode) => savePdf(preview.slips, mode)}
          onClose={() => setPreview(null)}
        />
      ) : null}
      <RhPageHeader
        title="Paie"
        description={
          <>
            Taux issus des variables légales (CNAS, IRG, CACOBATPH). Coefficient issu des légendes de présence.
            Rubriques (panier, hygiène…) depuis le dictionnaire et le contrat.
            Aucune paie n&apos;est créée ni recalculée automatiquement : chaque génération ou recalcul passe par une
            décision du Centre de décisions.
            <span className="mt-1 block" dir="rtl">
              النسب من المتغيرات القانونية (الضمان، الضريبة، كاكوباتف). المعامل من رموز الحضور. بنود الأجر (وجبة العامل، النظافة…)
              من القاموس والعقد. لا تُولَّد الأجور ولا يُعاد حسابها تلقائياً: كل عملية تمر بقرار.
            </span>
          </>
        }
        actions={
          <UiToolbar tabset="btn_rh_payroll_links" className="flex flex-wrap gap-2">
            {(
              [
                ["fiches", "/rh/paie", "Fiches"],
                ["social", "/rh/paie/social", "Social"],
                ["fiscal", "/rh/paie/fiscal", "Fiscal"],
                ["legal", "/parametres/rh/cotisations", bi("Cotisations & impôts", "الاشتراكات والضرائب")],
                ["simulator", "/simulateur?cible=paie", "Simulateur"],
                ["exceptions", "/rh/paie/exceptions", bi("Exceptions", "استثناءات")],
                ["advances", "/rh/paie/avances", bi("Avances & prêts", "التسبيقات والقروض")],
                ["transfers", "/rh/paie/virements", "Virements"],
                ["rubrics", "/parametres/rh/rubriques", "Rubriques"],
              ] as const
            ).map(([id, href, label]) => (
              <ToolbarSlot key={id} id={id}>
                <Link
                  href={href}
                  className="inline-flex items-center rounded-xl border border-border/70 bg-surface px-3 py-1.5 text-xs font-semibold text-foreground/75 transition hover:border-brand/40 hover:bg-brand-muted hover:text-brand"
                >
                  {label}
                </Link>
              </ToolbarSlot>
            ))}
          </UiToolbar>
        }
      />
      {error ? (
        <RhAlert tone="danger">
          <span className="whitespace-pre-wrap">{error}</span>
        </RhAlert>
      ) : null}
      {info && !error ? (
        <RhAlert tone="success">
          <span className="whitespace-pre-wrap">{info}</span>
        </RhAlert>
      ) : null}
      {periodNatureOf(year, month) === "EXTERNAL" ? (
        <RhAlert tone="warning">
          Paie de reprise (janvier à août 2026) : ces salaires ont été payés et déclarés hors de l&apos;application. Un
          virement ou une déclaration produit ici présente un risque de double paiement ou de double déclaration
          (décisions D9 / D10). Mention affichée à l&apos;écran seulement, jamais imprimée sur les bulletins.
        </RhAlert>
      ) : null}
      {manualSlips.length ? (
        <RhAlert tone="warning">
          <details>
            <summary className="cursor-pointer">
              {manualSlips.length} {bi("salarié(s) en régime manuel (IRG / CNAS / CACOBATPH)", "عامل بوضع يدوي")}
            </summary>
            <ul className="mt-1 space-y-0.5 text-xs">
              {manualSlips.map((s) => (
                <li key={s.id}>
                  {s.matricule} {s.employee_name} — IRG : {s.compliance?.labels.irg} · CNAS :{" "}
                  {s.compliance?.labels.cnas} · CACOBATPH : {s.compliance?.labels.cacobatph}
                </li>
              ))}
            </ul>
          </details>
        </RhAlert>
      ) : null}
      {unverifiedSlipCount ? (
        <RhAlert tone="warning">
          <details>
            <summary className="cursor-pointer">
              {unverifiedSlipCount}{" "}
              {bi(
                "bulletin(s) calculé(s) avec des valeurs légales reprises jamais vérifiées",
                "كشف محسوب بقيم قانونية منقولة غير متحقق منها",
              )}
            </summary>
            <p className="mt-1 text-xs">
              {unverifiedKeys.join(", ")} —{" "}
              <Link href="/parametres/rh/cotisations" className="underline">
                {bi("faire approuver ces valeurs", "اعتماد هذه القيم")}
              </Link>
            </p>
          </details>
        </RhAlert>
      ) : null}
      {currentRun && runDialog === "reopen" ? (
        <ReopenRequestDialog
          runId={currentRun.id}
          label={`${String(month).padStart(2, "0")}/${year} · ${siteName}`}
          status={currentStatus}
          onClose={() => setRunDialog(null)}
        />
      ) : null}
      {declTarget ? (
        <DeclarationExportDialog
          target={declTarget}
          onClose={() => setDeclTarget(null)}
          onDone={(message) => setInfo(message)}
        />
      ) : null}
      {currentRun && runDialog === "versions" ? (
        <SlipVersionsDialog
          runId={currentRun.id}
          label={`${String(month).padStart(2, "0")}/${year} · ${siteName}`}
          onClose={() => setRunDialog(null)}
        />
      ) : null}
      {traceSlip?.trace ? (
        <SlipTraceDialog
          title={`${traceSlip.matricule} ${traceSlip.employee_name} — ${String(traceSlip.period_month).padStart(2, "0")}/${traceSlip.period_year}`}
          trace={traceSlip.trace}
          onClose={() => setTraceSlip(null)}
        />
      ) : null}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-border/60 bg-surface/80 px-4 py-3 text-xs text-foreground/75 backdrop-blur-sm">
        <RhChip tone="brand">
          {bi("CNAS salarié", "ضمان العامل")} {periodRates.ss_pct ?? "—"}
          {bulletin.unit_percent}
        </RhChip>
        <RhChip tone="brand">
          {bi("CNAS employeur", "ضمان المؤسسة")} {periodRates.pat_pct ?? "—"}
          {bulletin.unit_percent}
        </RhChip>
        <RhChip tone="brand">
          FOS {periodRates.fos_pct ?? "—"}
          {bulletin.unit_percent}
        </RhChip>
        <RhChip>
          {bi("Congés CACOBATPH", "عطل كاكوباتف")} {periodRates.caco_pct ?? "—"}
          {bulletin.unit_percent}
        </RhChip>
        <RhChip>
          {bi("Intempéries", "انقطاعات الطقس")} {periodRates.intemp_sal_pct ?? "—"}
          {" / "}
          {periodRates.intemp_pat_pct ?? "—"}
          {bulletin.unit_percent}
        </RhChip>
        <RhChip tone="warning">
          IRG {bi("barème + règles", "السلم والقواعد")}
        </RhChip>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/60 bg-surface px-4 py-3 text-sm">
        <span className="font-semibold">
          Paie {String(month).padStart(2, "0")}/{year}
          {siteName ? ` · ${siteName}` : ""}
        </span>
        {currentRun ? (
          <>
            <RhChip
              tone={
                currentStatus === "LOCKED" ? "danger" : currentStatus === "VALIDATED" ? "success" : "neutral"
              }
            >
              {runStatusLabel(currentStatus).fr}
            </RhChip>
            <span className="text-xs text-foreground/60">{currentRun.slip_count} bulletin(s)</span>
            {currentStatus === "DRAFT" && currentRun.pending_changes > 0 ? (
              <Link
                href={currentRun.open_decision_id ? `/decisions/${currentRun.open_decision_id}` : "/decisions"}
                title="Validation bloquée tant qu'une décision de recalcul n'a pas été prise."
              >
                <RhChip tone="warning">
                  {bi(
                    `Données modifiées depuis le calcul (${currentRun.pending_changes}) · décision requise`,
                    "بيانات تغيّرت منذ الحساب · يلزم قرار",
                  )}
                </RhChip>
              </Link>
            ) : null}
            {currentRun.reopen_decision_id ? (
              <Link href={`/decisions/${currentRun.reopen_decision_id}`}>
                <RhChip tone="warning">
                  {bi("Réouverture demandée · décision D7 en attente", "إعادة الفتح مطلوبة · قرار D7 معلق")}
                </RhChip>
              </Link>
            ) : null}
            {currentStatus === "DRAFT" && currentRun.chain_required ? (
              <Link
                href={chainDecisionId ? `/decisions/${chainDecisionId}` : "/decisions"}
                title="Des mois de reprise (janvier–août 2026) sont encore ouverts : valider ce mois figerait leurs paramètres."
              >
                <RhChip tone="warning">
                  {chainDecisionId
                    ? bi("Validation bloquée · décision D6 en attente", "الاعتماد موقوف · قرار D6 معلق")
                    : bi("Validation soumise à décision D6 (mois de reprise ouverts)", "الاعتماد يتطلب قرار D6")}
                </RhChip>
              </Link>
            ) : null}
            <UiToolbar tabset="btn_rh_payroll_run" className="ml-auto flex flex-wrap gap-2">
              {currentRun.version_count > 0 ? (
                <ToolbarSlot id="history">
                  <Button variant="ghost" disabled={pending} onClick={() => setRunDialog("versions")}>
                    {bi(`Historique (${currentRun.version_count})`, "السجل")}
                  </Button>
                </ToolbarSlot>
              ) : null}
              {currentStatus === "DRAFT" && canValidate && currentRun.chain_required && !chainDecisionId ? (
                <ToolbarSlot id="request_d6">
                  <Button
                    variant="secondary"
                    disabled={pending || currentRun.slip_count === 0 || currentRun.pending_changes > 0}
                    onClick={requestChainDecision}
                  >
                    Demander la décision D6
                  </Button>
                </ToolbarSlot>
              ) : null}
              {currentStatus === "DRAFT" && canValidate && !currentRun.chain_required ? (
                <ToolbarSlot id="validate">
                  <Button
                    variant="secondary"
                    disabled={pending || currentRun.slip_count === 0 || currentRun.pending_changes > 0}
                    onClick={() => transitionRun("validate")}
                  >
                    Valider la paie
                  </Button>
                </ToolbarSlot>
              ) : null}
              {canRequestReopen(currentStatus) && canValidate && !currentRun.reopen_decision_id ? (
                <ToolbarSlot id="request_reopen">
                  <Button variant="ghost" disabled={pending} onClick={() => setRunDialog("reopen")}>
                    Demander la réouverture (D7)
                  </Button>
                </ToolbarSlot>
              ) : null}
              {currentStatus === "VALIDATED" && canClose ? (
                <ToolbarSlot id="close">
                  <Button disabled={pending} onClick={() => transitionRun("close")}>
                    Clôturer le mois
                  </Button>
                </ToolbarSlot>
              ) : null}
            </UiToolbar>
          </>
        ) : (
          <>
            <span className="text-xs text-foreground/60">Pas encore générée pour ce chantier.</span>
            {generationRequest ? (
              <Link href={`/decisions/${generationRequest.decision_id}`}>
                <RhChip tone="warning">
                  {bi("Génération demandée · en attente de décision", "توليد مطلوب · في انتظار القرار")}
                </RhChip>
              </Link>
            ) : null}
          </>
        )}
      </div>
      {canValidate ? (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border/60 bg-surface px-4 py-3 text-sm">
          <span className="font-semibold">{bi("Déclarations", "التصريحات")}</span>
          {declarationsProvisional ? (
            <RhChip tone="warning">{bi("Provisoire : paie non validée", "مؤقت: الأجور غير معتمدة")}</RhChip>
          ) : (
            <RhChip tone="success">{bi("Paie validée", "الأجور معتمدة")}</RhChip>
          )}
          <UiToolbar tabset="btn_rh_payroll_declarations" className="ml-auto flex flex-wrap gap-2">
            <ToolbarSlot id="export_monthly">
              <Button disabled={exporting} onClick={() => openDeclaration("monthly")}>
                {bi("CNAS · G50 · CACOBATPH · Virements (Excel)", "تصدير الشهر")}
              </Button>
            </ToolbarSlot>
            {siteId ? (
              <ToolbarSlot id="export_site">
                <Button variant="secondary" disabled={exporting} onClick={() => openDeclaration("monthly", siteId)}>
                  {bi("Ce chantier seulement", "هذه الورشة فقط")}
                </Button>
              </ToolbarSlot>
            ) : null}
            <ToolbarSlot id="das">
              <Button variant="secondary" disabled={exporting} onClick={() => openDeclaration("das")}>
                {bi(`DAS annuelle ${year}`, `التصريح السنوي ${year}`)}
              </Button>
            </ToolbarSlot>
            <ToolbarSlot id="cnas_file">
              <Button variant="secondary" disabled={exporting} onClick={() => openDeclaration("cnas_file")}>
                Fichier CNAS (CSV)
              </Button>
            </ToolbarSlot>
            <ToolbarSlot id="das_file">
              <Button variant="secondary" disabled={exporting} onClick={() => openDeclaration("das_file")}>
                Fichier DAS (CSV)
              </Button>
            </ToolbarSlot>
            <ToolbarSlot id="g50">
              <Button variant="secondary" disabled={exporting} onClick={() => openDeclaration("g50")}>
                État G50 (imprimer)
              </Button>
            </ToolbarSlot>
            <ToolbarSlot id="declarations_register">
              <Link
                href={`/rh/paie/declarations?year=${year}`}
                className="inline-flex items-center rounded-xl border border-border/70 bg-surface px-3.5 py-2 text-sm font-semibold text-foreground/75 transition hover:bg-surface-muted"
              >
                Registre des déclarations
              </Link>
            </ToolbarSlot>
            <ToolbarSlot id="transfers">
              <Link
                href={`/rh/paie/virements?year=${year}&month=${month}`}
                className="inline-flex items-center rounded-xl border border-border/70 bg-surface px-3.5 py-2 text-sm font-semibold text-foreground/75 transition hover:bg-surface-muted"
              >
                Virements CCP / banque
              </Link>
            </ToolbarSlot>
          </UiToolbar>
        </div>
      ) : null}
      <RhToolbar tabset="btn_rh_payroll_period">
        <RhField label={bi("Chantier", "الورشة")}>
          <select
            className={rhInput}
            value={siteId}
            onChange={(e) => setSiteId(e.target.value)}
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name_fr}
              </option>
            ))}
          </select>
        </RhField>
        <RhField label={bi("Année", "السنة")}>
          <input
            className={rhInput}
            type="number"
            value={periodYear}
            onChange={(e) => setPeriodYear(Number(e.target.value))}
          />
        </RhField>
        <RhField label={bi("Mois", "الشهر")}>
          <input
            className={rhInput}
            type="number"
            min={1}
            max={12}
            value={periodMonth}
            onChange={(e) => setPeriodMonth(Number(e.target.value))}
          />
        </RhField>
        <RhField label={bi("Bulletin", "الكشف")}>
          <select
            className={rhInput}
            value={purpose}
            onChange={(e) => setPurpose(e.target.value === "review" ? "review" : "payment")}
          >
            <option value="payment">{bi("Pour paiement", "للصرف")}</option>
            <option value="review">{bi("Pour revue — non payable", "للمراجعة — غير قابل للصرف")}</option>
          </select>
        </RhField>
        <ToolbarSlot id="view_month">
          <Button
            variant="secondary"
            disabled={
              pending ||
              (periodYear === year && periodMonth === month) ||
              !(periodMonth >= 1 && periodMonth <= 12) ||
              !(periodYear >= 2000 && periodYear <= 2100)
            }
            onClick={() => {
              const qs = new URLSearchParams(searchParams.toString());
              qs.set("year", String(periodYear));
              qs.set("month", String(periodMonth));
              qs.delete("q");
              router.push(`${pathname}?${qs.toString()}`);
            }}
          >
            {bi("Voir ce mois", "عرض الشهر")}
          </Button>
        </ToolbarSlot>
        <ToolbarSlot id="generate">
          <Button
            disabled={
              pending ||
              !siteId ||
              (periodYear === year && periodMonth === month && currentStatus !== "DRAFT")
            }
            onClick={() => generate(siteId, periodYear, periodMonth, purpose)}
            title="Ouvre la décision de génération (D4) ou de recalcul (D3). Le choix revue ou paiement s'applique à chaque bulletin de cette demande."
          >
            {periodYear === year && periodMonth === month && currentRun
              ? purpose === "review"
                ? bi("Demander un recalcul — revue", "طلب إعادة الحساب — للمراجعة")
                : bi("Demander un recalcul — paiement", "طلب إعادة الحساب — للصرف")
              : purpose === "review"
                ? bi("Demander la génération — revue", "طلب التوليد — للمراجعة")
                : bi("Demander la génération — paiement", "طلب التوليد — للصرف")}
          </Button>
        </ToolbarSlot>
        {pageSlips.length > 0 ? (
          <>
            <ToolbarSlot id="show_bulletin">
              <Button variant="secondary" disabled={pending} onClick={() => openBulletin(pageSlips)}>
                {bi("Afficher Bulletin de Paie", "إظهار كشف الأجر")}
              </Button>
            </ToolbarSlot>
            <ToolbarSlot id="print">
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" disabled={pending} onClick={() => printRows(pageSlips)}>
                  {bi("Imprimer les bulletins", "طباعة الكشوف")}
                </Button>
                <Button
                  variant="secondary"
                  disabled={pending}
                  title="Télécharger les bulletins de cette page en PDF · تحميل كشوف هذه الصفحة PDF"
                  onClick={() => savePdf(pageSlips, "download")}
                >
                  {bi("PDF", "PDF")}
                </Button>
                <Button
                  variant="secondary"
                  disabled={pending}
                  title="Partager les bulletins de cette page en PDF · مشاركة كشوف هذه الصفحة PDF"
                  onClick={() => savePdf(pageSlips, "share")}
                >
                  {bi("Partager", "مشاركة")}
                </Button>
              </div>
            </ToolbarSlot>
          </>
        ) : null}
      </RhToolbar>

      {payrollFilter.bar}
      {missing.length ? (
        <RhAlert tone="warning">
          <p className="font-semibold">
            {bi(
              `Pas encore de bulletin pour ${String(month).padStart(2, "0")}/${year} :`,
              `لا يوجد كشف أجر بعد لشهر ${String(month).padStart(2, "0")}/${year}:`,
            )}
          </p>
          <ul className="mt-1 space-y-1.5 text-sm">
            {missing.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2">
                <span>
                  <span className="font-mono text-xs">{e.matricule}</span> {e.name}
                  {e.site_name ? ` — ${e.site_name}` : ""}
                </span>
                {e.site_id ? (
                  <Button
                    variant="secondary"
                    disabled={pending}
                    onClick={() => {
                      setSiteId(e.site_id ?? "");
                      generate(e.site_id ?? "", year, month, purpose);
                    }}
                  >
                    {bi(
                      `Demander la paie ${e.site_name ?? ""} ${String(month).padStart(2, "0")}/${year}`,
                      "طلب كشوف الورشة",
                    )}
                  </Button>
                ) : (
                  <span className="text-xs">
                    {bi(
                      "Aucun contrat principal : créez son contrat de travail d'abord.",
                      "لا يوجد عقد رئيسي: أنشئ عقد العمل أولاً.",
                    )}{" "}
                    <Link href="/rh/documents/contrats" className="font-semibold text-brand underline">
                      {bi("Contrats", "العقود")}
                    </Link>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </RhAlert>
      ) : null}

      <RhTableWrap>
        <table className="min-w-full text-sm">
          <thead className="border-b border-border/70 bg-surface-muted/80 text-xs text-foreground/60">
            <tr>
              <th className="sticky left-0 z-10 bg-surface-muted/80 px-3.5 py-3 text-left" rowSpan={itemCols.length ? 2 : 1}>
                {bi("Employé", "العامل")}
              </th>
              {view !== "fiscal" ? (
                <>
                  <th className="px-3.5 py-3 text-left" rowSpan={itemCols.length ? 2 : 1}>
                    {bi("Jours", "الأيام")}
                  </th>
                  <th className="px-3.5 py-3 text-left" rowSpan={itemCols.length ? 2 : 1}>
                    {bi("Net", "الصافي")}
                  </th>
                </>
              ) : null}
              {view === "social" ? (
                <>
                  <th className="px-3.5 py-3 text-left" rowSpan={itemCols.length ? 2 : 1}>
                    {bi("SS salarié", "ضمان العامل")}
                  </th>
                  <th className="px-3.5 py-3 text-left" rowSpan={itemCols.length ? 2 : 1}>
                    {bi("SS employeur", "ضمان المؤسسة")}
                  </th>
                  <th className="px-3.5 py-3 text-left" rowSpan={itemCols.length ? 2 : 1}>
                    CACOBATPH
                  </th>
                  <th className="px-3.5 py-3 text-left" rowSpan={itemCols.length ? 2 : 1}>
                    {bi("Intemp. sal.", "طقس العامل")}
                  </th>
                  <th className="px-3.5 py-3 text-left" rowSpan={itemCols.length ? 2 : 1}>
                    {bi("Intemp. pat.", "طقس المؤسسة")}
                  </th>
                  <th className="px-3.5 py-3 text-left" rowSpan={itemCols.length ? 2 : 1}>
                    {bi("Autres cot. sal. / pat.", "اشتراكات أخرى")}
                  </th>
                </>
              ) : null}
              {view === "fiscal" ? (
                <>
                  <th className="px-3.5 py-3 text-left" rowSpan={itemCols.length ? 2 : 1}>
                    {bi("Base IRG", "وعاء الضريبة")}
                  </th>
                  <th className="px-3.5 py-3 text-left" rowSpan={itemCols.length ? 2 : 1}>
                    IRG
                  </th>
                </>
              ) : null}
              {classGroups.map((group) => (
                <th
                  key={group.category}
                  className="border-l border-border px-3.5 py-3 text-center"
                  colSpan={group.cols.length}
                >
                  {classTitle(group.category, classes)}
                </th>
              ))}
              {view === "all" ? (
                <th className="px-3.5 py-3 text-left" rowSpan={itemCols.length ? 2 : 1}>
                  Statut
                </th>
              ) : null}
              <th rowSpan={itemCols.length ? 2 : 1} />
            </tr>
            {itemCols.length ? (
              <tr>
                {itemCols.map((col) => (
                  <th key={col.code} className="whitespace-nowrap border-l border-border px-2 py-2 text-right font-normal">
                    <span className="block font-mono text-[11px]">{col.code}</span>
                    <span className="block max-w-[9rem] truncate" title={col.label_fr}>
                      {col.label_fr}
                    </span>
                    <span className="block text-[11px]">{tauxUnitSuffix(col.unit, bulletin).trim()}</span>
                  </th>
                ))}
              </tr>
            ) : null}
          </thead>
          <tbody>
            {visibleSlips.length === 0 ? (
              <tr>
                <td className="px-3.5 py-6 text-center text-foreground/55" colSpan={totalCols}>
                  {slips.length && payrollFilter.active
                    ? payrollFilter.emptyHint ?? "Aucun bulletin ne correspond au filtre."
                    : bi("Aucun bulletin pour cette période.", "لا توجد كشوف لهذه الفترة.")}
                </td>
              </tr>
            ) : (
              pageSlips.map((s) => (
                <tr key={s.id} className="border-b border-border/60">
                  <td className="sticky left-0 z-10 bg-surface px-3.5 py-3">
                    <span className="font-mono text-xs">{s.matricule}</span>{" "}
                    {s.employee_name}
                    {s.review_only ? (
                      <span className="mt-1 block">
                        <RhChip tone="warning">{bi("Revue uniquement — non payable", "للمراجعة فقط — غير قابل للصرف")}</RhChip>
                      </span>
                    ) : null}
                    {s.inputs_changed ? (
                      <span className="mt-0.5 block text-[11px] text-amber-700">
                        {bi("Données modifiées depuis le calcul", "بيانات تغيّرت منذ الحساب")}
                      </span>
                    ) : null}
                    {view === "social" && !String(s.nss ?? "").trim() && s.employee_ss > 0 ? (
                      <span className="mt-0.5 block text-[11px] text-amber-700">
                        {bi("NSS manquant", "رقم الضمان ناقص")}
                      </span>
                    ) : null}
                  </td>
                  {view !== "fiscal" ? (
                    <>
                      <td className="px-3.5 py-3">{s.days_paid}</td>
                      <td className="whitespace-nowrap px-3.5 py-3">
                        {money(s.net_payable)}
                        {bulletin.unit_da}
                      </td>
                    </>
                  ) : null}
                  {view === "social" ? (
                    <>
                      <td className="whitespace-nowrap px-3.5 py-3">
                        {money(s.employee_ss)}
                        {bulletin.unit_da}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-3">
                        {money(s.employer_ss)}
                        {bulletin.unit_da}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-3">
                        {s.cacobatph ? `${money(s.cacobatph)}${bulletin.unit_da}` : ""}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-3">
                        {s.intemperies_employee
                          ? `${money(s.intemperies_employee)}${bulletin.unit_da}`
                          : ""}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-3">
                        {s.intemperies_employer
                          ? `${money(s.intemperies_employer)}${bulletin.unit_da}`
                          : ""}
                      </td>
                      <td
                        className="whitespace-nowrap px-3.5 py-3"
                        title={s.extra_contributions
                          .map((c) => `${c.code} ${c.label_fr} : ${money(c.amount)}`)
                          .join("\n")}
                      >
                        {s.extra_employee || s.extra_employer
                          ? `${money(s.extra_employee)} / ${money(s.extra_employer)}${bulletin.unit_da}`
                          : ""}
                      </td>
                    </>
                  ) : null}
                  {view === "fiscal" ? (
                    <>
                      <td className="whitespace-nowrap px-3.5 py-3">
                        {money(s.irg_base)}
                        {bulletin.unit_da}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-3">
                        {money(s.irg_amount)}
                        {bulletin.unit_da}
                      </td>
                    </>
                  ) : null}
                  {itemCols.map((col) => {
                    const line = lineForCode(s.lines, col.code);
                    return (
                      <td key={col.code} className="whitespace-nowrap border-l border-border px-2 py-3 text-right font-mono text-xs">
                        {line ? `${money(line.amount)}${bulletin.unit_da}` : ""}
                      </td>
                    );
                  })}
                  {view === "all" ? (
                    <td className="px-3.5 py-3">{s.status_code}</td>
                  ) : null}
                  <td className="px-3.5 py-3">
                    <div className="flex flex-wrap gap-1">
                      <Button variant="secondary" onClick={() => openBulletin([s])}>
                        {bi("Bulletin de Paie", "كشف الأجر")}
                      </Button>
                      <Button variant="ghost" disabled={pending} onClick={() => printRows([s])}>
                        {bi("Imprimer", "طباعة")}
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={pending}
                        title="Télécharger ce bulletin en PDF · تحميل هذا الكشف PDF"
                        onClick={() => savePdf([s], "download")}
                      >
                        {bi("PDF", "PDF")}
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={pending}
                        title="Partager ce bulletin en PDF · مشاركة هذا الكشف PDF"
                        onClick={() => savePdf([s], "share")}
                      >
                        {bi("Partager", "مشاركة")}
                      </Button>
                      {s.status_code !== "DRAFT" && archives[s.employee_id] ? (
                        <Button
                          variant="ghost"
                          onClick={() => window.open(archives[s.employee_id], "_blank", "noopener,noreferrer")}
                        >
                          {bi("PDF archivé", "PDF المؤرشف")}
                        </Button>
                      ) : null}
                      {s.trace ? (
                        <Button variant="ghost" onClick={() => setTraceSlip(s)}>
                          {bi("Traçabilité", "التتبع")}
                          {unverifiedRules(s.trace).length ? " ⚠" : ""}
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </RhTableWrap>
      {pageCount > 1 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button variant="secondary" disabled={pending || safePage === 0} onClick={() => setPage(safePage - 1)}>
            {bi("Précédent", "السابق")}
          </Button>
          <span className="text-foreground/70">
            {safePage * SLIP_PAGE + 1}–{Math.min(visibleSlips.length, (safePage + 1) * SLIP_PAGE)} / {visibleSlips.length}
          </span>
          <Button
            variant="secondary"
            disabled={pending || safePage >= pageCount - 1}
            onClick={() => setPage(safePage + 1)}
          >
            {bi("Suivant", "التالي")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
