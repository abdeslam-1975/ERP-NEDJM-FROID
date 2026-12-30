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

function dash(value: string | null | undefined): string {
  const t = (value ?? "").trim();
  return t ? esc(t) : "—";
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

const FIRST_PAGE_WITH_TOTALS = 8;
const FIRST_PAGE_LINES = 12;
const NEXT_PAGE_WITH_TOTALS = 14;
const NEXT_PAGE_LINES = 20;

export type SalOrderPrintPage = {
  lines: SalOrderPrintLine[];
  last: boolean;
  reportHt: number;
};

/** Découpe les lignes comme le Formulaire Excel : pages, À reporter / Report. */
export function paginateOrderLines(lines: SalOrderPrintLine[]): SalOrderPrintPage[] {
  if (lines.length <= FIRST_PAGE_WITH_TOTALS) {
    return [{ lines, last: true, reportHt: 0 }];
  }
  const pages: SalOrderPrintPage[] = [];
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

function lineRow(line: SalOrderPrintLine, pose: boolean): string {
  const poseCell = pose ? `<td class="r">${formatDa(line.posePriceHt)}</td>` : "";
  return `<tr>
        <td class="c">${esc(line.lineNo)}</td>
        <td class="c">${dash(line.itemCode)}</td>
        <td>${dash(line.designation)}</td>
        <td class="c">${dash(line.unit)}</td>
        <td class="r">${esc(line.qty)}</td>
        <td class="r">${formatDa(line.unitPriceHt)}</td>
        ${poseCell}
        <td class="r">${formatDa(line.lineHt)}</td>
      </tr>`;
}

export function buildSalOrderPrintHtml(input: SalOrderPrintInput): string {
  const pose = input.hasPose;
  const headerCols = pose
    ? `<th style="width:6%">N°</th><th style="width:10%">Item</th><th>Désignation</th><th style="width:7%">U</th><th style="width:8%">Qté</th><th style="width:11%">P.U HT</th><th style="width:11%">P. Pose</th><th style="width:13%">Montant</th>`
    : `<th style="width:6%">N°</th><th style="width:10%">Item</th><th>Désignation</th><th style="width:7%">U</th><th style="width:8%">Qté</th><th style="width:12%">P.U HT</th><th style="width:14%">Montant</th>`;
  const span = pose ? 7 : 6;
  const pages = paginateOrderLines(input.lines);
  const pageCount = pages.length;
  const taxPct = `${Math.round((input.taxRate || 0) * 100)} %`;
  const words = frenchAmountWords(input.netPayable);
  const statusNote =
    input.status === "BROUILLON"
      ? `<div class="draft">BROUILLON — document non émis</div>`
      : input.status === "ANNULE"
        ? `<div class="draft">BON DE COMMANDE ANNULÉ</div>`
        : "";

  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>Bon de commande ${esc(input.orderNumber)}</title>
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
    .draft { margin: 8px 0 0; text-align: center; font-weight: 700; color: #9a3412; }
    table.meta { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 12px; }
    table.meta td { padding: 3px 6px; vertical-align: top; }
    table.meta .lbl { width: 22%; font-weight: 700; white-space: nowrap; }
    table.lines { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 11px; }
    table.lines th { background: #1a472a; color: #fff; padding: 6px 4px; }
    table.lines td { border: 1px solid #c5c5c5; padding: 5px 4px; }
    table.lines .c { text-align: center; }
    table.lines .r { text-align: right; }
    table.tot { width: 48%; margin-left: auto; border-collapse: collapse; margin-top: 12px; font-size: 12px; }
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
      const rows = page.lines.map((line) => lineRow(line, pose)).join("");
      const reportRow = page.last
        ? page.reportHt > 0
          ? `<tr><td colspan="${span}">Report</td><td class="r">${formatDa(page.reportHt)}</td></tr>`
          : ""
        : `<tr><td colspan="${span}">À reporter</td><td class="r">${formatDa(page.reportHt)}</td></tr>`;
      const pageNo = pageCount > 1 ? `<div class="page-no">${pageIndex + 1}/${pageCount}</div>` : "";
      const header =
        pageIndex === 0
          ? `<div class="top">
      <div><div class="issuer">NEDJM FROID</div></div>
      <div class="doc-title"><h1>BON DE COMMANDE</h1></div>
    </div>
    ${statusNote}
    <table class="meta">
      <tr>
        <td class="lbl">Bon de CMD N°</td><td>${dash(input.orderNumber)}</td>
        <td class="lbl">Doit</td><td>${dash(input.clientName)}</td>
      </tr>
      <tr>
        <td class="lbl">Sétif le</td><td>${esc(formatDateFr(input.orderDate) || "—")}</td>
        <td class="lbl">Adresse</td><td>${dash(input.clientAddress)}</td>
      </tr>
      <tr>
        <td class="lbl">Paiement</td><td>${dash(input.paymentTerms)}</td>
        <td class="lbl">ID Fiscal</td><td>${dash(input.nif)}</td>
      </tr>
      <tr>
        <td class="lbl">Délai de livraison</td><td>${dash(input.deliveryDelay)}</td>
        <td class="lbl">Article</td><td>${dash(input.article)}</td>
      </tr>
      <tr>
        <td class="lbl">Réf</td><td>${dash(input.contractRef)}</td>
        <td class="lbl">RC N°</td><td>${dash(input.rc)}</td>
      </tr>
      <tr>
        <td class="lbl">Établie par</td><td>${dash(input.establishedBy)}</td>
        <td class="lbl">Contact Tél</td><td>${dash(input.phone)}</td>
      </tr>
      <tr>
        <td class="lbl">Acheteur</td><td>${dash(input.buyerName)}</td>
        <td class="lbl">TVA</td><td>${esc(taxPct)}</td>
      </tr>
    </table>`
          : `<div class="cont">Bon de commande N° ${dash(input.orderNumber)} — suite</div>`;
      const totals = page.last
        ? `<table class="tot">
        <tr><td>Total HT</td><td class="r">${formatDa(input.totalHt)} DA</td></tr>
        ${
          input.discountAmount > 0
            ? `<tr><td>Remise</td><td class="r">${formatDa(input.discountAmount)} DA</td></tr>
        <tr><td>Total HT - Remise</td><td class="r">${formatDa(input.totalHtNet)} DA</td></tr>`
            : ""
        }
        <tr><td>Total TVA (${esc(taxPct)})</td><td class="r">${formatDa(input.totalTva)} DA</td></tr>
        <tr><td>Total TTC</td><td class="r">${formatDa(input.totalTtc)} DA</td></tr>
        ${
          input.retentionAmount > 0
            ? `<tr><td>R. de garantie</td><td class="r">${formatDa(input.retentionAmount)} DA</td></tr>`
            : ""
        }
        ${
          input.stampAmount > 0
            ? `<tr><td>Timbre</td><td class="r">${formatDa(input.stampAmount)} DA</td></tr>`
            : ""
        }
        <tr class="net"><td>Net à payer</td><td class="r">${formatDa(input.netPayable)} DA</td></tr>
      </table>
      <div class="words">Arrêtée le présent bon de commande à la somme de : ${esc(words)}.</div>
      ${input.note.trim() ? `<div class="words">Observation : ${esc(input.note)}</div>` : ""}
      <div class="sign">
        <div><div class="line">Établie par</div></div>
        <div><div class="line">Cachet et signature</div></div>
      </div>`
        : "";
      return `<section class="sheet">
      ${header}
      <table class="lines">
        <thead><tr>${headerCols}</tr></thead>
        <tbody>${rows}${reportRow}</tbody>
      </table>
      ${totals}
      ${pageNo}
    </section>`;
    })
    .join("\n")}
</body>
</html>`;
}
