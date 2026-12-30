import { formatDa, formatDateFr } from "@/lib/banque/ledger";
import { frenchAmountWords } from "@/lib/hr/doc-format";
import { computeInvoiceTotals, computeLineHt } from "@/lib/ventes/compute";
import { DOC_KIND_LABELS, type VentesDocKind, type VentesInvoice } from "@/lib/ventes/types";

export type SalInvoicePrintLine = {
  lineNo: number;
  itemCode: string;
  designation: string;
  unit: string;
  qty: number;
  unitPriceHt: number;
  posePriceHt: number;
  lineHt: number;
  sourceInvoiceRef: string;
  sourceAmount: number;
};

export type SalInvoicePrintInput = {
  number: string;
  issueDate: string;
  docKind: VentesDocKind | string;
  status: string;
  clientName: string;
  clientAddress: string;
  nif: string;
  article: string;
  rc: string;
  phone: string;
  contractRef: string;
  periodLabel: string;
  establishedBy: string;
  exoAttestationNo: string;
  exoAttestationDate: string;
  expectedBank: string;
  taxRate: number;
  retentionRate: number;
  stampAmount: number;
  totalHt: number;
  totalTva: number;
  retentionAmount: number;
  stamp: number;
  netPayable: number;
  lines: SalInvoicePrintLine[];
};

function esc(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function dash(value: string | null | undefined): string {
  const t = (value ?? "").trim();
  return t ? esc(t) : "—";
}

export function invoiceToPrintInput(inv: VentesInvoice): SalInvoicePrintInput {
  const totals = computeInvoiceTotals({
    doc_kind: inv.docKind,
    tax_rate: inv.taxRate,
    retention_rate: inv.retentionRate,
    stamp_amount: inv.stampAmount,
    lines: inv.lines.map((l) => ({
      designation: l.designation,
      qty: l.qty,
      unit_price_ht: l.unitPriceHt,
      pose_price_ht: l.posePriceHt,
      source_amount: l.sourceAmount,
    })),
  });
  return {
    number: inv.number,
    issueDate: inv.issueDate,
    docKind: inv.docKind,
    status: inv.status,
    clientName: inv.clientName,
    clientAddress: inv.clientAddress,
    nif: inv.nif,
    article: inv.article,
    rc: inv.rc,
    phone: inv.phone,
    contractRef: inv.contractRef,
    periodLabel: inv.periodLabel,
    establishedBy: inv.establishedBy,
    exoAttestationNo: inv.exoAttestationNo,
    exoAttestationDate: inv.exoAttestationDate,
    expectedBank: inv.expectedBank,
    taxRate: inv.taxRate,
    retentionRate: inv.retentionRate,
    stampAmount: inv.stampAmount,
    totalHt: totals.total_ht,
    totalTva: totals.total_tva,
    retentionAmount: totals.retention_amount,
    stamp: totals.stamp_amount,
    netPayable: totals.net_payable,
    lines: inv.lines.map((l, i) => ({
      lineNo: l.lineNo || i + 1,
      itemCode: l.itemCode,
      designation: l.designation,
      unit: l.unit,
      qty: l.qty,
      unitPriceHt: l.unitPriceHt,
      posePriceHt: l.posePriceHt,
      lineHt: computeLineHt(
        inv.docKind,
        {
          designation: l.designation,
          qty: l.qty,
          unit_price_ht: l.unitPriceHt,
          pose_price_ht: l.posePriceHt,
          source_amount: l.sourceAmount,
        },
        inv.retentionRate,
      ),
      sourceInvoiceRef: l.sourceInvoiceRef,
      sourceAmount: l.sourceAmount,
    })),
  };
}

function kindTitle(kind: string): string {
  if (kind in DOC_KIND_LABELS) return DOC_KIND_LABELS[kind as VentesDocKind];
  return kind;
}

const FIRST_PAGE_WITH_TOTALS = 8;
const FIRST_PAGE_LINES = 12;
const NEXT_PAGE_WITH_TOTALS = 14;
const NEXT_PAGE_LINES = 20;

export type SalInvoicePrintPage = {
  lines: SalInvoicePrintLine[];
  last: boolean;
  reportHt: number;
};

/** Découpe les lignes comme Formulaire1/4/6 : pages, Reporter, totaux en dernière page. */
export function paginateInvoiceLines(lines: SalInvoicePrintLine[]): SalInvoicePrintPage[] {
  if (lines.length <= FIRST_PAGE_WITH_TOTALS) {
    return [{ lines, last: true, reportHt: 0 }];
  }
  const pages: SalInvoicePrintPage[] = [];
  let index = 0;
  let carried = 0;
  while (index < lines.length) {
    const first = pages.length === 0;
    const remaining = lines.length - index;
    const withTotals = first ? FIRST_PAGE_WITH_TOTALS : NEXT_PAGE_WITH_TOTALS;
    const capacity = first ? FIRST_PAGE_LINES : NEXT_PAGE_LINES;
    if (remaining <= withTotals) {
      pages.push({ lines: lines.slice(index), last: true, reportHt: carried });
      break;
    }
    const take = Math.min(capacity, remaining - 1);
    const chunk = lines.slice(index, index + take);
    carried = round2(carried + chunk.reduce((s, line) => s + (line.lineHt || 0), 0));
    pages.push({ lines: chunk, last: false, reportHt: carried });
    index += take;
  }
  return pages;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function lineRow(line: SalInvoicePrintLine, fp: boolean, sit: boolean, rg: boolean): string {
  if (sit) {
    return `<tr>
          <td class="c">${esc(line.lineNo)}</td>
          <td>${dash(line.designation)}</td>
          <td class="r">${formatDa(line.lineHt)}</td>
        </tr>`;
  }
  if (rg) {
    return `<tr>
          <td class="c">${esc(line.lineNo)}</td>
          <td>${dash(line.sourceInvoiceRef || line.designation)}</td>
          <td class="r">${formatDa(line.sourceAmount)}</td>
          <td class="r">${formatDa(line.lineHt)}</td>
        </tr>`;
  }
  const pose = fp ? `<td class="r">${formatDa(line.posePriceHt)}</td>` : "";
  return `<tr>
        <td class="c">${esc(line.lineNo)}</td>
        <td class="c">${dash(line.itemCode)}</td>
        <td>${dash(line.designation)}</td>
        <td class="c">${dash(line.unit)}</td>
        <td class="r">${esc(line.qty)}</td>
        <td class="r">${formatDa(line.unitPriceHt)}</td>
        ${pose}
        <td class="r">${formatDa(line.lineHt)}</td>
      </tr>`;
}

function amountColspan(fp: boolean, sit: boolean, rg: boolean): number {
  if (sit) return 2;
  if (rg) return 3;
  if (fp) return 7;
  return 6;
}

export function buildSalInvoicePrintHtml(input: SalInvoicePrintInput): string {
  const fp = input.docKind === "FP";
  const sit = input.docKind === "SIT";
  const rg = input.docKind === "RG";
  const headerCols = sit
    ? `<th style="width:8%">N°</th><th>Désignation</th><th style="width:16%">Montant</th>`
    : rg
      ? `<th style="width:8%">N°</th><th>Facture source</th><th style="width:18%">Montant source</th><th style="width:16%">R.G</th>`
      : fp
        ? `<th style="width:6%">N°</th><th style="width:10%">Item</th><th>Désignation</th><th style="width:7%">U</th><th style="width:8%">Qté</th><th style="width:11%">P.U HT</th><th style="width:11%">P. Pose</th><th style="width:13%">Montant</th>`
        : `<th style="width:6%">N°</th><th style="width:10%">Item</th><th>Désignation</th><th style="width:7%">U</th><th style="width:8%">Qté</th><th style="width:12%">P.U HT</th><th style="width:14%">Montant</th>`;
  const span = amountColspan(fp, sit, rg);
  const pages = paginateInvoiceLines(input.lines);
  const pageCount = pages.length;

  const taxPct = `${Math.round((input.taxRate || 0) * 100)} %`;
  const words = frenchAmountWords(input.netPayable);
  const statusNote =
    input.status === "BROUILLON"
      ? `<div class="draft">BROUILLON — document non émis</div>`
      : input.status === "ANNULEE"
        ? `<div class="draft">FACTURE ANNULÉE</div>`
        : "";

  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>Facture ${esc(input.number)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    body { font-family: "Times New Roman", Times, serif; color: #111; margin: 0; }
    .sheet { max-width: 190mm; margin: 0 auto 18px; page-break-after: always; }
    .sheet:last-child { page-break-after: auto; margin-bottom: 0; }
    .page-no { text-align: right; font-size: 11px; margin-top: 4px; }
    .cont { margin-top: 10px; font-size: 12px; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1a472a; padding-bottom: 8px; }
    .issuer { font-size: 18px; font-weight: 700; letter-spacing: .04em; color: #1a472a; }
    .doc-title { text-align: right; }
    .doc-title h1 { margin: 0; font-size: 22px; }
    .doc-title .sub { font-size: 12px; margin-top: 2px; }
    .draft { margin: 8px 0 0; text-align: center; font-weight: 700; color: #9a3412; }
    table.meta { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 12px; }
    table.meta td { padding: 3px 6px; vertical-align: top; }
    table.meta .lbl { width: 22%; font-weight: 700; white-space: nowrap; }
    table.lines { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 11px; }
    table.lines th { background: #1a472a; color: #fff; padding: 6px 4px; }
    table.lines td { border: 1px solid #c5c5c5; padding: 5px 4px; }
    table.lines .c { text-align: center; }
    table.lines .r { text-align: right; }
    table.tot { width: 46%; margin-left: auto; border-collapse: collapse; margin-top: 12px; font-size: 12px; }
    table.tot td { padding: 4px 6px; border-bottom: 1px solid #ddd; }
    table.tot td.r { text-align: right; font-weight: 700; }
    table.tot tr.net td { border-top: 2px solid #1a472a; font-size: 13px; }
    .words { margin-top: 16px; font-size: 12px; }
    .sign { display: flex; justify-content: space-between; margin-top: 36px; font-size: 12px; }
    .sign div { width: 40%; text-align: center; }
    .sign .line { margin-top: 42px; border-top: 1px solid #999; padding-top: 4px; }
  </style>
</head>
<body>
  ${pages
    .map((page, pageIndex) => {
      const rows = page.lines.map((line) => lineRow(line, fp, sit, rg)).join("");
      const reportRow = page.last
        ? page.reportHt > 0
          ? `<tr><td colspan="${span}">Report</td><td class="r">${formatDa(page.reportHt)}</td></tr>`
          : ""
        : `<tr><td colspan="${span}">À reporter</td><td class="r">${formatDa(page.reportHt)}</td></tr>`;
      const pageNo =
        pageCount > 1 ? `<div class="page-no">${pageIndex + 1}/${pageCount}</div>` : "";
      const header =
        pageIndex === 0
          ? `<div class="top">
      <div>
        <div class="issuer">NEDJM FROID</div>
      </div>
      <div class="doc-title">
        <h1>FACTURE</h1>
        <div class="sub">${esc(kindTitle(String(input.docKind)))}</div>
      </div>
    </div>
    ${statusNote}
    <table class="meta">
      <tr>
        <td class="lbl">Facture N°</td><td>${dash(input.number)}</td>
        <td class="lbl">Doit</td><td>${dash(input.clientName)}</td>
      </tr>
      <tr>
        <td class="lbl">HMD le</td><td>${esc(formatDateFr(input.issueDate) || "—")}</td>
        <td class="lbl">Adresse</td><td>${dash(input.clientAddress)}</td>
      </tr>
      <tr>
        <td class="lbl">Paiement / Banque</td><td>${dash(input.expectedBank)}</td>
        <td class="lbl">ID Fiscale NIF</td><td>${dash(input.nif)}</td>
      </tr>
      <tr>
        <td class="lbl">Contrat ou B.C N°</td><td>${dash(input.contractRef)}</td>
        <td class="lbl">Article</td><td>${dash(input.article)}</td>
      </tr>
      <tr>
        <td class="lbl">Période</td><td>${dash(input.periodLabel)}</td>
        <td class="lbl">R.C N°</td><td>${dash(input.rc)}</td>
      </tr>
      <tr>
        <td class="lbl">Établie par</td><td>${dash(input.establishedBy)}</td>
        <td class="lbl">Contact Tél</td><td>${dash(input.phone)}</td>
      </tr>
      <tr>
        <td class="lbl">Attes. d’exo TVA N°</td><td>${dash(input.exoAttestationNo)}</td>
        <td class="lbl">Date exo</td><td>${esc(formatDateFr(input.exoAttestationDate) || "—")}</td>
      </tr>
      <tr>
        <td class="lbl">Type</td><td>${esc(String(input.docKind))} — ${esc(kindTitle(String(input.docKind)))}</td>
        <td class="lbl">TVA</td><td>${esc(taxPct)}</td>
      </tr>
    </table>`
          : `<div class="top">
      <div>
        <div class="issuer">NEDJM FROID</div>
      </div>
      <div class="doc-title">
        <h1>FACTURE</h1>
        <div class="sub">Facture N° ${dash(input.number)} — suite</div>
      </div>
    </div>
    ${statusNote}
    <div class="cont">Doit : <strong>${dash(input.clientName)}</strong> · ${esc(formatDateFr(input.issueDate) || "—")}</div>`;
      const footer = page.last
        ? `<table class="tot">
      <tr><td>Total HT</td><td class="r">${formatDa(input.totalHt)} DA</td></tr>
      <tr><td>TVA ${esc(taxPct)}</td><td class="r">${formatDa(input.totalTva)} DA</td></tr>
      <tr><td>R. Garantie</td><td class="r">${formatDa(input.retentionAmount)} DA</td></tr>
      <tr><td>Timbre</td><td class="r">${formatDa(input.stamp)} DA</td></tr>
      <tr class="net"><td>Net à payer</td><td class="r">${formatDa(input.netPayable)} DA</td></tr>
    </table>
    <div class="words">Arrêtée la présente facture à la somme de : <strong>${esc(words)}</strong>.</div>
    <div class="sign">
      <div>Le client<div class="line">Cachet et signature</div></div>
      <div>NEDJM FROID<div class="line">Cachet et signature</div></div>
    </div>`
        : "";
      return `<div class="sheet">
    ${header}
    ${pageNo}
    <table class="lines">
      <thead><tr>${headerCols}</tr></thead>
      <tbody>${rows}${reportRow}</tbody>
    </table>
    ${footer}
  </div>`;
    })
    .join("\n")}
</body>
</html>`;
}
