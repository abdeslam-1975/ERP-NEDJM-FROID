import { formatDa, formatDateFr } from "@/lib/banque/ledger";
import { frenchAmountWords } from "@/lib/hr/doc-format";
import { computeOrderLineHt, computeOrderTotals } from "@/lib/ventes/order-compute";
import type { VentesOrder } from "@/lib/ventes/order-types";

export type SalOrderPrintLine = {
  lineNo: number;
  itemCode: string;
  designation: string;
  unit: string;
  qty: number;
  unitPriceHt: number;
  posePriceHt: number;
  lineHt: number;
};

export type SalOrderPrintInput = {
  orderNumber: string;
  orderDate: string;
  status: string;
  clientName: string;
  clientAddress: string;
  nif: string;
  article: string;
  rc: string;
  phone: string;
  contractRef: string;
  paymentTerms: string;
  deliveryDelay: string;
  buyerName: string;
  establishedBy: string;
  hasPose: boolean;
  taxRate: number;
  discountAmount: number;
  retentionRate: number;
  stampAmount: number;
  totalHt: number;
  totalHtNet: number;
  totalTva: number;
  totalTtc: number;
  retentionAmount: number;
  netPayable: number;
  note: string;
  lines: SalOrderPrintLine[];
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

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function orderToPrintInput(order: VentesOrder): SalOrderPrintInput {
  const totals = computeOrderTotals({
    has_pose: order.hasPose,
    tax_rate: order.taxRate,
    discount_amount: order.discountAmount,
    retention_rate: order.retentionRate,
    stamp_amount: order.stampAmount,
    lines: order.lines.map((l) => ({
      qty: l.qty,
      unit_price_ht: l.unitPriceHt,
      pose_price_ht: l.posePriceHt,
    })),
  });
  return {
    orderNumber: order.orderNumber,
    orderDate: order.orderDate,
    status: order.status,
    clientName: order.clientName,
    clientAddress: order.clientAddress,
    nif: order.nif,
    article: order.article,
    rc: order.rc,
    phone: order.phone,
    contractRef: order.contractRef,
    paymentTerms: order.paymentTerms,
    deliveryDelay: order.deliveryDelay,
    buyerName: order.buyerName,
    establishedBy: order.establishedBy,
    hasPose: order.hasPose,
    taxRate: order.taxRate,
    discountAmount: totals.discount_amount,
    retentionRate: order.retentionRate,
    stampAmount: totals.stamp_amount,
    totalHt: totals.total_ht,
    totalHtNet: totals.total_ht_net,
    totalTva: totals.total_tva,
    totalTtc: totals.total_ttc,
    retentionAmount: totals.retention_amount,
    netPayable: totals.net_payable,
    note: order.note,
    lines: order.lines.map((l, i) => ({
      lineNo: l.lineNo || i + 1,
      itemCode: l.itemCode,
      designation: l.designation,
      unit: l.unit,
      qty: l.qty,
      unitPriceHt: l.unitPriceHt,
      posePriceHt: l.posePriceHt,
      lineHt: computeOrderLineHt(
        { qty: l.qty, unit_price_ht: l.unitPriceHt, pose_price_ht: l.posePriceHt },
        order.hasPose,
      ),
    })),
  };
}

/** Formulaire2 tient 25 lignes ; Formulaire1 en tient 31 avant « A reporter : ». */
const FIRST_PAGE_SLOTS = 25;
const FIRST_PAGE_WITH_TOTALS = 18;
const NEXT_PAGE_SLOTS = 30;
const NEXT_PAGE_WITH_TOTALS = 22;

export type SalOrderPrintPage = {
  lines: SalOrderPrintLine[];
  last: boolean;
  reportHt: number;
  slots: number;
};

export function paginateOrderLines(lines: SalOrderPrintLine[]): SalOrderPrintPage[] {
  if (lines.length <= FIRST_PAGE_WITH_TOTALS) {
    return [{ lines, last: true, reportHt: 0, slots: Math.max(FIRST_PAGE_SLOTS, lines.length) }];
  }
  const pages: SalOrderPrintPage[] = [];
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

function taxPct(rate: number): string {
  return `${Math.round((rate || 0) * 100)}%`;
}

function lineRow(line: SalOrderPrintLine, pose: boolean, rate: number): string {
  const poseCell = pose ? `<td class="r">${formatDa(line.posePriceHt)}</td>` : "";
  return `<tr>
        <td class="c">${esc(line.lineNo)}</td>
        <td class="c">${cell(line.itemCode)}</td>
        <td>${cell(line.designation)}</td>
        <td class="c">${cell(line.unit)}</td>
        <td class="r">${esc(line.qty)}</td>
        <td class="r">${formatDa(line.unitPriceHt)}</td>
        ${poseCell}
        <td class="r">${formatDa(line.lineHt)}</td>
        <td class="c">${esc(taxPct(rate))}</td>
      </tr>`;
}

function blankRow(pose: boolean): string {
  const poseCell = pose ? "<td></td>" : "";
  return `<tr class="blank"><td></td><td></td><td></td><td></td><td></td><td></td>${poseCell}<td></td><td></td></tr>`;
}

function metaRow(leftLabel: string, leftValue: string, rightLabel: string, rightValue: string): string {
  return `<tr>
      <td class="lbl">${esc(leftLabel)}</td>
      <td class="val">${leftValue}</td>
      <td class="lbl">${esc(rightLabel)}</td>
      <td class="val">${rightValue}</td>
    </tr>`;
}

export function buildSalOrderPrintHtml(input: SalOrderPrintInput): string {
  const pose = input.hasPose;
  const headerCols = pose
    ? `<th>N°</th><th>Item</th><th>Désignation</th><th>U</th><th>Qte</th><th>P.U HT</th><th>P. Pose</th><th>Montant</th><th>% TVA</th>`
    : `<th>N°</th><th>Item</th><th>Désignation</th><th>U</th><th>Qte</th><th>P.U HT</th><th>Montant</th><th>% TVA</th>`;
  const colCount = pose ? 9 : 8;
  const pages = paginateOrderLines(input.lines);
  const pageCount = pages.length;
  const words = frenchAmountWords(input.netPayable);
  const retentionPct = `${Math.round((input.retentionRate || 0) * 1000) / 10} %`;
  const statusNote =
    input.status === "BROUILLON"
      ? `<div class="draft">BROUILLON — document non émis</div>`
      : input.status === "ANNULE"
        ? `<div class="draft">BON DE COMMANDE ANNULÉ</div>`
        : "";

  const addressBlock = `<div class="client-name">${cell(input.clientName) || "&nbsp;"}</div>
        <div class="client-address">${cell(input.clientAddress) || "&nbsp;"}</div>`;

  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>Bon de commande ${esc(input.orderNumber)}</title>
  <style>
    @page { size: A4; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: Calibri, "Segoe UI", Arial, sans-serif; color: #000; margin: 0; font-size: 12px; }
    .sheet { max-width: 190mm; margin: 0 auto 16px; page-break-after: always; }
    .sheet:last-child { page-break-after: auto; margin-bottom: 0; }
    h1 { margin: 0 0 8px; text-align: center; font-size: 18px; letter-spacing: .08em; font-weight: 700; }
    .draft { margin: 0 0 6px; text-align: center; font-weight: 700; }
    .cont { margin: 0 0 6px; font-size: 12px; }
    table.meta { width: 100%; border-collapse: collapse; margin: 0 0 8px; }
    table.meta td { border: 1px solid #000; padding: 3px 6px; vertical-align: top; height: 22px; }
    table.meta .lbl { width: 22%; font-weight: 700; white-space: nowrap; background: #f3f3f3; }
    table.meta .val { width: 28%; }
    table.meta .addr { height: 46px; }
    .client-name { font-weight: 700; }
    .client-address { margin-top: 2px; white-space: pre-wrap; }
    table.lines { width: 100%; border-collapse: collapse; }
    table.lines th, table.lines td { border: 1px solid #000; padding: 3px 4px; }
    table.lines th { background: #d9d9d9; font-weight: 700; text-align: center; }
    table.lines td { height: 20px; }
    table.lines .c { text-align: center; }
    table.lines .r { text-align: right; }
    table.lines tr.report td { font-weight: 700; }
    table.tot { width: 52%; margin-left: auto; border-collapse: collapse; margin-top: 0; }
    table.tot td { border: 1px solid #000; padding: 3px 6px; }
    table.tot td.lbl { font-weight: 700; width: 62%; }
    table.tot td.r { text-align: right; width: 38%; }
    table.tot tr.net td { font-weight: 700; }
    .words { margin-top: 10px; }
    .page-no { text-align: right; margin-top: 4px; font-size: 11px; }
  </style>
</head>
<body>
  ${pages
    .map((page, pageIndex) => {
      const filled = page.lines.map((line) => lineRow(line, pose, input.taxRate)).join("");
      const blanks = Array.from({ length: Math.max(0, page.slots - page.lines.length) }, () => blankRow(pose)).join("");
      const reportLabel = page.last ? "Reporter :" : "A reporter :";
      const reportRow =
        page.reportHt > 0 || !page.last
          ? `<tr class="report"><td colspan="${colCount - 2}">${reportLabel}</td><td class="r">${formatDa(page.reportHt)}</td><td></td></tr>`
          : "";
      const pageNo = pageCount > 1 ? `<div class="page-no">${pageIndex + 1}/${pageCount}</div>` : "";
      const header =
        pageIndex === 0
          ? `<h1>BON DE COMMANDE</h1>
    ${statusNote}
    <table class="meta">
      <tr>
        <td class="lbl">Bon de CMD N°:</td>
        <td class="val">${cell(input.orderNumber)}</td>
        <td class="lbl">Doit:</td>
        <td class="val addr" rowspan="2">${addressBlock}</td>
      </tr>
      <tr>
        <td class="lbl">Sétif le:</td>
        <td class="val">${esc(formatDateFr(input.orderDate) || "")}</td>
      </tr>
      ${metaRow("Paiement:", cell(input.paymentTerms), "ID Fiscal:", cell(input.nif))}
      ${metaRow("Fournisseur N°:", "", "Article:", cell(input.article))}
      ${metaRow("Délai de Livraison:", cell(input.deliveryDelay), "RC N°:", cell(input.rc))}
      ${metaRow("Ref:", cell(input.contractRef), "Contact Tel:", cell(input.phone))}
      ${metaRow("Etablie par:", cell(input.establishedBy), "", "")}
      ${metaRow("Acheteur:", cell(input.buyerName), "", "")}
    </table>`
          : `<h1>BON DE COMMANDE</h1>
    ${statusNote}
    <div class="cont">Bon de CMD N°: <strong>${cell(input.orderNumber)}</strong> — suite · Doit: <strong>${cell(input.clientName)}</strong></div>`;
      const totals = page.last
        ? `<table class="tot">
        <tr><td class="lbl">Total HT</td><td class="r">${formatDa(input.totalHt)}</td></tr>
        <tr><td class="lbl">Remise</td><td class="r">${formatDa(input.discountAmount)}</td></tr>
        <tr><td class="lbl">Total HT - (Remise)</td><td class="r">${formatDa(input.totalHtNet)}</td></tr>
        <tr><td class="lbl">Total TVA</td><td class="r">${formatDa(input.totalTva)}</td></tr>
        <tr><td class="lbl">Total TTC</td><td class="r">${formatDa(input.totalTtc)}</td></tr>
        <tr><td class="lbl">R de garantie${input.retentionRate > 0 ? ` (${esc(retentionPct)})` : ""}</td><td class="r">${formatDa(input.retentionAmount)}</td></tr>
        <tr><td class="lbl">Timbre</td><td class="r">${formatDa(input.stampAmount)}</td></tr>
        <tr class="net"><td class="lbl">Net à Payer</td><td class="r">${formatDa(input.netPayable)}</td></tr>
      </table>
      <div class="words">Arrêtée Le présent bon de commande à la somme de: ${esc(words)}</div>
      ${input.note.trim() ? `<div class="words">Observation : ${esc(input.note)}</div>` : ""}`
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
