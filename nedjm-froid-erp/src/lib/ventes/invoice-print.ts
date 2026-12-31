import { formatDa, formatDateFr } from "@/lib/banque/ledger";
import { frenchAmountWords } from "@/lib/hr/doc-format";
import { computeInvoiceTotals, computeLineHt } from "@/lib/ventes/compute";
import type { VentesDocKind, VentesInvoice } from "@/lib/ventes/types";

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
  clientCode: string;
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

const LETTERHEAD = {
  nameAr: "مؤسسة نجم التبريد",
  nameFr: "E.U.R.L NEDJM FROID",
  activity: "Froid et Climatisation - Electricité industrielle",
  activitySub: "(Fabrication de chambres froides) pièces de rechange - outillage",
  nif: "099930012265249",
  nis: "099930041382226",
  rc: "122852/99/B",
  banks:
    "COMPTES BANCAIRE N° : 032001009552701208 19 AGB. N° 002000530532200128 88 BEA SETIF. N° 006004013030241584 41 BARAKA SETIF",
  address: "Adresse : Cité du 19 Mars 1962 Zone d'agglomération N° 01. BP 1116-30500 HASSI MESSAOUD.",
  phones: "Tel : 029.79.40.05 à 07 Fax : 029.79.40.03",
  branch: "Antenne : Cité Amar deggou, Bt E19 N° 318 « face au tribunal » SETIF 19000.",
  branchContact: "Tél : 036.84.74.11 Fax : 036.84.90.15 — E-mail : nedjm_froid@yahoo.fr",
};

function esc(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cell(value: string | null | undefined): string {
  return esc((value ?? "").trim());
}

function money(value: number, blankZero = false): string {
  if (blankZero && Math.abs(value) < 0.005) return "";
  return `${formatDa(value)} DA`;
}

function invoiceAmountWords(value: number): string {
  return frenchAmountWords(value)
    .replace(/dinars algériens/gi, "Dinars")
    .replace(/dinar algérien/gi, "Dinar")
    .replace(/\bcentimes?\b/gi, (word) => (word.toLowerCase() === "centimes" ? "Centimes" : "Centime"));
}

export function invoiceToPrintInput(inv: VentesInvoice, clientCode = ""): SalInvoicePrintInput {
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
    clientCode,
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

/** La facture papier tient l'en-tête société, puis le tableau et les totaux. */
const FIRST_PAGE_SLOTS = 12;
const FIRST_PAGE_WITH_TOTALS = 8;
const NEXT_PAGE_SLOTS = 18;
const NEXT_PAGE_WITH_TOTALS = 14;

export type SalInvoicePrintPage = {
  lines: SalInvoicePrintLine[];
  last: boolean;
  reportHt: number;
  slots: number;
};

export function paginateInvoiceLines(lines: SalInvoicePrintLine[]): SalInvoicePrintPage[] {
  if (lines.length <= FIRST_PAGE_WITH_TOTALS) {
    return [{ lines, last: true, reportHt: 0, slots: Math.max(FIRST_PAGE_SLOTS, lines.length) }];
  }
  const pages: SalInvoicePrintPage[] = [];
  let index = 0;
  let carried = 0;
  while (index < lines.length) {
    const first = pages.length === 0;
    const remaining = lines.length - index;
    const withTotals = first ? FIRST_PAGE_WITH_TOTALS : NEXT_PAGE_WITH_TOTALS;
    const capacity = first ? FIRST_PAGE_SLOTS : NEXT_PAGE_SLOTS;
    if (remaining <= withTotals) {
      pages.push({
        lines: lines.slice(index),
        last: true,
        reportHt: carried,
        slots: Math.max(withTotals, remaining),
      });
      break;
    }
    const take = Math.min(capacity, remaining - 1);
    const chunk = lines.slice(index, index + take);
    carried = round2(carried + chunk.reduce((s, line) => s + (line.lineHt || 0), 0));
    pages.push({ lines: chunk, last: false, reportHt: carried, slots: capacity });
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
          <td>${cell(line.designation)}</td>
          <td class="r">${money(line.lineHt)}</td>
        </tr>`;
  }
  if (rg) {
    return `<tr>
          <td class="c">${esc(line.lineNo)}</td>
          <td>${cell(line.sourceInvoiceRef || line.designation)}</td>
          <td class="r">${money(line.sourceAmount)}</td>
          <td class="r">${money(line.lineHt)}</td>
        </tr>`;
  }
  const pose = fp ? `<td class="r">${money(line.posePriceHt)}</td>` : "";
  return `<tr>
        <td class="c">${esc(line.lineNo)}</td>
        <td class="c">${cell(line.itemCode)}</td>
        <td>${cell(line.designation)}</td>
        <td class="c">${cell(line.unit)}</td>
        <td class="r">${esc(line.qty)}</td>
        <td class="r">${money(line.unitPriceHt)}</td>
        ${pose}
        <td class="r">${money(line.lineHt)}</td>
      </tr>`;
}

function blankRow(fp: boolean, sit: boolean, rg: boolean): string {
  const count = sit ? 3 : rg ? 4 : fp ? 8 : 7;
  return `<tr class="blank">${"<td></td>".repeat(count)}</tr>`;
}

function amountColspan(fp: boolean, sit: boolean, rg: boolean): number {
  if (sit) return 2;
  if (rg) return 3;
  if (fp) return 7;
  return 6;
}

function letterhead(logoUrl: string): string {
  const logo = logoUrl
    ? `<img class="logo" src="${esc(logoUrl)}" alt="Nedjm Froid" />`
    : `<div class="logo-fallback">Nedjm Froid</div>`;
  return `<div class="letterhead">
      ${logo}
      <div class="brand">
        <div class="ar">${esc(LETTERHEAD.nameAr)}</div>
        <div class="name">${esc(LETTERHEAD.nameFr)}</div>
        <div>${esc(LETTERHEAD.activity)}</div>
        <div class="sub">${esc(LETTERHEAD.activitySub)}</div>
        <div class="legal">NIF N° : ${esc(LETTERHEAD.nif)}. NIS N° : ${esc(LETTERHEAD.nis)}. RC N° : ${esc(LETTERHEAD.rc)}.</div>
        <div class="legal">${esc(LETTERHEAD.banks)}</div>
      </div>
    </div>`;
}

function footerBlock(): string {
  return `<div class="doc-foot">
      <div>${esc(LETTERHEAD.address)}</div>
      <div>${esc(LETTERHEAD.phones)}</div>
      <div>${esc(LETTERHEAD.branch)}</div>
      <div>${esc(LETTERHEAD.branchContact)}</div>
    </div>`;
}

export function buildSalInvoicePrintHtml(input: SalInvoicePrintInput, logoUrl = "/ventes/nedjm-logo.png"): string {
  const fp = input.docKind === "FP";
  const sit = input.docKind === "SIT";
  const rg = input.docKind === "RG";
  const headerCols = sit
    ? `<th>N°</th><th>Désignation</th><th>Montant</th>`
    : rg
      ? `<th>N°</th><th>Désignation</th><th>M. Facture</th><th>R. Garantie</th>`
      : fp
        ? `<th>N°</th><th>Item</th><th>Désignation</th><th>U</th><th>Qte</th><th>P. Fourniture</th><th>Prix Pose</th><th>Montant HT</th>`
        : `<th>N°</th><th>Item</th><th>Désignation</th><th>U</th><th>Qte</th><th>P.U HT</th><th>Montant</th>`;
  const span = amountColspan(fp, sit, rg);
  const pages = paginateInvoiceLines(input.lines);
  const pageCount = pages.length;
  const words = invoiceAmountWords(input.netPayable);
  const payableHt = round2(input.totalHt + input.totalTva);
  const statusNote =
    input.status === "BROUILLON"
      ? `<div class="draft">BROUILLON — document non émis</div>`
      : input.status === "ANNULEE"
        ? `<div class="draft">FACTURE ANNULÉE</div>`
        : "";
  const exo = [input.exoAttestationNo, formatDateFr(input.exoAttestationDate)].filter((part) => part.trim()).join(" — ");

  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>Facture ${esc(input.number)}</title>
  <style>
    @page { size: A4; margin: 8mm; }
    * { box-sizing: border-box; }
    body { font-family: Calibri, "Segoe UI", Arial, sans-serif; color: #000; margin: 0; font-size: 12px; }
    .sheet { max-width: 190mm; margin: 0 auto 16px; page-break-after: always; }
    .sheet:last-child { page-break-after: auto; margin-bottom: 0; }
    .letterhead { display: flex; gap: 12px; align-items: center; border-bottom: 1px solid #000; padding-bottom: 6px; }
    .logo { width: 108px; height: auto; }
    .logo-fallback { width: 92px; font-weight: 700; }
    .brand { flex: 1; text-align: center; line-height: 1.25; }
    .brand .ar { font-size: 20px; font-weight: 700; }
    .brand .name { font-size: 18px; font-weight: 700; letter-spacing: .04em; }
    .brand .sub { font-size: 11px; }
    .brand .legal { font-size: 9px; }
    .draft { margin: 6px 0 0; text-align: center; font-weight: 700; }
    .meta { display: flex; gap: 16px; margin: 8px 0; align-items: flex-start; }
    .meta-left { flex: 1; }
    .meta-left div { margin: 1px 0; }
    .meta-left .lbl { display: inline-block; min-width: 148px; }
    .doit { width: 46%; border: 1.5px solid #000; border-radius: 10px; padding: 6px 10px; min-height: 118px; }
    .doit .who { font-weight: 700; }
    .doit .row { display: flex; justify-content: space-between; gap: 8px; margin-top: 2px; }
    table.lines { width: 100%; border-collapse: collapse; }
    table.lines th, table.lines td { border: 1px solid #000; padding: 3px 4px; }
    table.lines th { background: #d9d9d9; font-weight: 700; text-align: center; }
    table.lines td { height: 20px; }
    table.lines .c { text-align: center; }
    table.lines .r { text-align: right; white-space: nowrap; }
    table.lines tr.report td { font-weight: 700; }
    table.tot { width: 48%; margin: 0 0 0 auto; border-collapse: collapse; }
    table.tot td { border: 1px solid #000; padding: 3px 6px; }
    table.tot td.lbl { font-weight: 700; width: 58%; background: #d9d9d9; }
    table.tot td.r { text-align: right; width: 42%; }
    table.tot tr.net td { font-weight: 700; }
    .words { margin-top: 10px; }
    .sign-space { height: 72px; }
    .doc-foot { margin-top: 8px; border-top: 1px solid #000; padding-top: 4px; text-align: center; font-size: 10px; line-height: 1.35; }
    .page-no { text-align: right; margin-top: 4px; font-size: 11px; }
    .cont { margin: 6px 0; }
  </style>
</head>
<body>
  ${pages
    .map((page, pageIndex) => {
      const filled = page.lines.map((line) => lineRow(line, fp, sit, rg)).join("");
      const blanks = Array.from({ length: Math.max(0, page.slots - page.lines.length) }, () =>
        blankRow(fp, sit, rg),
      ).join("");
      const reportLabel = page.last ? "Reporter :" : "A reporter :";
      const reportRow =
        page.reportHt > 0 || !page.last
          ? `<tr class="report"><td colspan="${span}">${reportLabel}</td><td class="r">${money(page.reportHt)}</td></tr>`
          : "";
      const pageNo = pageCount > 1 ? `<div class="page-no">${pageIndex + 1}/${pageCount}</div>` : "";
      const header =
        pageIndex === 0
          ? `${letterhead(logoUrl)}
    ${statusNote}
    <div class="meta">
      <div class="meta-left">
        <div><span class="lbl">Facture N°:</span> ${cell(input.number)}</div>
        <div><span class="lbl">HMD le:</span> ${esc(formatDateFr(input.issueDate) || "")}</div>
        <div><span class="lbl">Paiement:</span> ${cell(input.expectedBank)}</div>
        <div><span class="lbl">Code client:</span> ${cell(input.clientCode)}</div>
        <div><span class="lbl">Contrat ou B.C N°:</span> ${cell(input.contractRef)}</div>
        <div><span class="lbl">Période:</span> ${cell(input.periodLabel)}</div>
        <div><span class="lbl">Etablie par:</span> ${cell(input.establishedBy)}</div>
        <div><span class="lbl">Attes d'Exo de TVA N°:</span> ${esc(exo)}</div>
        <div><span class="lbl">Type de Situation:</span> ${esc(String(input.docKind))}</div>
      </div>
      <div class="doit">
        <div>Doit:</div>
        <div class="who">${cell(input.clientName) || "&nbsp;"}</div>
        <div>${cell(input.clientAddress) || "&nbsp;"}</div>
        <div class="row"><span>ID Fiscale:</span><span>${cell(input.nif)}</span></div>
        <div class="row"><span>Article:</span><span>${cell(input.article)}</span></div>
        <div class="row"><span>RC N°:</span><span>${cell(input.rc)}</span></div>
        <div class="row"><span>Contact Tel:</span><span>${cell(input.phone)}</span></div>
      </div>
    </div>`
          : `${letterhead(logoUrl)}
    ${statusNote}
    <div class="cont">Facture N°: <strong>${cell(input.number)}</strong> — suite · Doit: <strong>${cell(input.clientName)}</strong></div>`;
      const totals = page.last
        ? `<table class="tot">
        <tr><td class="lbl">Total HT</td><td class="r">${money(input.totalHt)}</td></tr>
        <tr><td class="lbl">Total TVA</td><td class="r">${money(input.totalTva, true)}</td></tr>
        <tr><td class="lbl">Total à payer HT</td><td class="r">${money(payableHt)}</td></tr>
        <tr><td class="lbl">R de Garantie</td><td class="r">${money(input.retentionAmount, true)}</td></tr>
        <tr><td class="lbl">Timbre</td><td class="r">${money(input.stamp, true)}</td></tr>
        <tr class="net"><td class="lbl">Net à Payer</td><td class="r">${money(input.netPayable)}</td></tr>
      </table>
      <div class="words">Arrêtée la présente facture à la somme de: <strong>${esc(words)}</strong></div>
      <div class="sign-space"></div>
      ${footerBlock()}`
        : "";
      return `<section class="sheet">
      ${header}
      <table class="lines">
        <thead><tr>${headerCols}</tr></thead>
        <tbody>${filled}${blanks}${reportRow}</tbody>
      </table>
      ${totals}
      ${pageNo}
    </section>`;
    })
    .join("\n")}
</body>
</html>`;
}
