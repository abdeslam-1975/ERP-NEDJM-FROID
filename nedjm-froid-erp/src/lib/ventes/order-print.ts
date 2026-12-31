import { frenchNumberWords } from "@/lib/hr/doc-format";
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
  clientCode: string;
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

/** Date imprimée sur le bon : 30-04-2018. */
export function formatOrderDate(isoOrFr: string | null | undefined): string {
  const raw = String(isoOrFr ?? "").trim();
  if (!raw) return "";
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (iso) return `${iso[3]}-${iso[2]}-${iso[1]}`;
  const parts = raw.replace(/[./]/g, "-").split("-");
  if (parts.length !== 3) return raw;
  if (parts[0].length === 4) return `${parts[2].padStart(2, "0")}-${parts[1].padStart(2, "0")}-${parts[0]}`;
  return `${parts[0].padStart(2, "0")}-${parts[1].padStart(2, "0")}-${parts[2]}`;
}

/** Montant imprimé : 21,250.00 DA */
export function formatOrderMoney(value: number, withDa = true): string {
  const n = round2(Number(value) || 0);
  const formatted = n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return withDa ? `${formatted} DA` : formatted;
}

function titleWords(value: string): string {
  return value
    .replace(/-/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** Libellé en lettres du bon imprimé : Deux Cent … Dinars et Soixante Trois Centime */
export function orderAmountWords(value: number): string {
  const abs = Math.abs(round2(value));
  const dinars = Math.floor(abs);
  const cents = Math.round((abs - dinars) * 100);
  const dinarWord = dinars === 1 ? "Dinar" : "Dinars";
  let out = `${titleWords(frenchNumberWords(dinars))} ${dinarWord}`;
  if (cents) out += ` et ${titleWords(frenchNumberWords(cents))} Centime`;
  return out;
}

export function orderWordsLine(value: number): string {
  return `Arrêté Le présent bon de commande à la somme de: ${orderAmountWords(value)}`;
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
    clientCode: order.clientCode,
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

/** Le bon imprimé remplit la page de lignes vides avant les totaux. */
const FIRST_PAGE_SLOTS = 22;
const FIRST_PAGE_WITH_TOTALS = 16;
const NEXT_PAGE_SLOTS = 28;
const NEXT_PAGE_WITH_TOTALS = 20;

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
  const pct = Math.round((rate || 0) * 100);
  return pct > 0 ? `${pct}%` : "";
}

function moneyCell(value: number): string {
  return formatOrderMoney(value);
}

function blankMoney(value: number): string {
  return value ? formatOrderMoney(value) : "";
}

function lineRow(line: SalOrderPrintLine, pose: boolean, rate: number): string {
  const poseCell = pose ? `<td class="r">${moneyCell(line.posePriceHt)}</td>` : "";
  return `<tr class="data">
        <td class="c">${esc(line.lineNo)}</td>
        <td class="c">${cell(line.itemCode)}</td>
        <td>${cell(line.designation)}</td>
        <td class="c">${cell(line.unit)}</td>
        <td class="c">${esc(line.qty)}</td>
        <td class="r">${moneyCell(line.unitPriceHt)}</td>
        ${poseCell}
        <td class="r">${moneyCell(line.lineHt)}</td>
        <td class="c">${esc(taxPct(rate))}</td>
      </tr>`;
}

function blankRow(pose: boolean): string {
  const poseCell = pose ? "<td></td>" : "";
  return `<tr class="blank"><td></td><td></td><td></td><td></td><td></td><td></td>${poseCell}<td></td><td></td></tr>`;
}

function metaLine(label: string, value: string): string {
  return `<div class="meta-line"><span class="meta-lbl">${esc(label)}</span><span class="meta-val">${value}</span></div>`;
}

export function orderTotalRows(input: SalOrderPrintInput): Array<{ label: string; value: string; net?: boolean }> {
  const rows: Array<{ label: string; value: string; net?: boolean }> = [
    { label: "Total HT", value: formatOrderMoney(input.totalHt) },
  ];
  if (input.discountAmount > 0) {
    rows.push({ label: "Remise", value: formatOrderMoney(input.discountAmount) });
    rows.push({ label: "Total HT - (Remise)", value: formatOrderMoney(input.totalHtNet) });
  }
  rows.push(
    { label: "Total TVA", value: formatOrderMoney(input.totalTva) },
    { label: "Total TTC", value: formatOrderMoney(input.totalTtc) },
    { label: "R de garantie", value: blankMoney(input.retentionAmount) },
    { label: "Timbre", value: blankMoney(input.stampAmount) },
    { label: "Net à Payé", value: formatOrderMoney(input.netPayable), net: true },
  );
  return rows;
}

export function buildSalOrderPrintHtml(input: SalOrderPrintInput): string {
  const pose = input.hasPose;
  const headerCols = pose
    ? `<th>N°</th><th>Réf</th><th>Désignation</th><th>U</th><th>Qte</th><th>P.U HT</th><th>P. Pose</th><th>Montant</th><th>% TVA</th>`
    : `<th>N°</th><th>Réf</th><th>Désignation</th><th>U</th><th>Qte</th><th>P.U HT</th><th>Montant</th><th>% TVA</th>`;
  const colCount = pose ? 9 : 8;
  const pages = paginateOrderLines(input.lines);
  const pageCount = pages.length;
  const statusNote =
    input.status === "BROUILLON"
      ? `<div class="draft">BROUILLON — document non émis</div>`
      : input.status === "ANNULE"
        ? `<div class="draft">BON DE COMMANDE ANNULÉ</div>`
        : "";
  const totalsHtml = orderTotalRows(input)
    .map(
      (row) =>
        `<tr class="${row.net ? "net" : ""}"><td class="lbl">${esc(row.label)}</td><td class="r">${esc(row.value)}</td></tr>`,
    )
    .join("");

  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>Bon de commande ${esc(input.orderNumber)}</title>
  <style>
    @page { size: A4; margin: 12mm 10mm 10mm; }
    * { box-sizing: border-box; }
    body { font-family: Calibri, "Segoe UI", Arial, sans-serif; color: #000; margin: 0; font-size: 12px; }
    .sheet { max-width: 190mm; margin: 0 auto 16px; page-break-after: always; }
    .sheet:last-child { page-break-after: auto; margin-bottom: 0; }
    .draft { margin: 0 0 8px; text-align: center; font-weight: 700; }
    .cont { margin: 0 0 8px; font-size: 12px; }
    .head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; margin: 4px 0 10px; }
    .meta { flex: 1; min-width: 0; padding-top: 8px; }
    .meta-line { display: flex; gap: 8px; line-height: 1.35; }
    .meta-lbl { width: 112px; flex: none; }
    .meta-val { font-weight: 700; white-space: nowrap; }
    .client { width: 228px; flex: none; border: 1.5px solid #3d4ea8; border-radius: 12px; padding: 10px 10px 8px; position: relative; margin-top: 2px; }
    .client .doit { position: absolute; top: -8px; left: 12px; background: #fff; padding: 0 4px; font-size: 11px; }
    .client-name { text-align: center; font-weight: 700; font-size: 14px; margin-top: 4px; }
    .client-address { text-align: center; font-weight: 700; margin: 2px 0 8px; white-space: pre-wrap; }
    .client-row { display: flex; gap: 8px; line-height: 1.4; }
    .client-row span:first-child { width: 78px; flex: none; }
    .client-row span:last-child { font-weight: 700; margin-left: auto; text-align: right; }
    table.lines { width: 100%; border-collapse: collapse; border: 1px solid #000; }
    table.lines th, table.lines td { border-left: 1px solid #000; border-right: 1px solid #000; padding: 2px 4px; }
    table.lines th { background: #dbe4f1; font-weight: 700; text-align: center; border-top: 1px solid #000; border-bottom: 1px solid #000; }
    table.lines td { height: 18px; font-weight: 700; }
    table.lines tr.blank td { height: 18px; font-weight: 400; }
    table.lines .c { text-align: center; }
    table.lines .r { text-align: right; }
    table.lines tr.report td { font-weight: 700; border-top: 1px solid #000; }
    table.tot { width: 292px; margin: 0 0 0 auto; border-collapse: collapse; clear: both; }
    table.tot td { border: 1px solid #000; padding: 2px 6px; height: 18px; }
    table.tot td.lbl { width: 48%; background: #ffecdd; }
    table.tot td.r { text-align: right; font-weight: 700; }
    table.tot tr.net td { background: #bfbfbf; font-weight: 700; }
    .words { margin-top: 12px; text-align: center; font-weight: 700; }
    .words strong { font-weight: 700; }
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
          ? `<tr class="report"><td colspan="${colCount - 2}">${reportLabel}</td><td class="r">${formatOrderMoney(page.reportHt)}</td><td></td></tr>`
          : "";
      const pageNo = pageCount > 1 ? `<div class="page-no">${pageIndex + 1}/${pageCount}</div>` : "";
      const header =
        pageIndex === 0
          ? `${statusNote}
    <div class="head">
      <div class="meta">
        ${metaLine("Bon de CMD N°:", cell(input.orderNumber))}
        ${metaLine("Sétif le:", esc(formatOrderDate(input.orderDate)))}
        ${metaLine("Paiement:", cell(input.paymentTerms))}
        ${metaLine("Fournisseur N°:", cell(input.clientCode))}
        ${metaLine("Délai de Livraison:", cell(input.deliveryDelay))}
        ${metaLine("Réf:", cell(input.contractRef))}
        ${metaLine("Etablie par:", cell(input.establishedBy))}
        ${metaLine("Acheteur:", cell(input.buyerName))}
      </div>
      <div class="client">
        <div class="doit">Doit:</div>
        <div class="client-name">${cell(input.clientName) || "&nbsp;"}</div>
        <div class="client-address">${cell(input.clientAddress) || "&nbsp;"}</div>
        <div class="client-row"><span>ID Fiscal:</span><span>${cell(input.nif)}</span></div>
        <div class="client-row"><span>Article:</span><span>${cell(input.article)}</span></div>
        <div class="client-row"><span>RC N°:</span><span>${cell(input.rc)}</span></div>
        <div class="client-row"><span>Contact Tel:</span><span>${cell(input.phone)}</span></div>
      </div>
    </div>`
          : `${statusNote}
    <div class="cont">Bon de CMD N°: <strong>${cell(input.orderNumber)}</strong> — suite · Doit: <strong>${cell(input.clientName)}</strong></div>`;
      const totals = page.last
        ? `<table class="tot">${totalsHtml}</table>
      <div class="words">Arrêté Le présent bon de commande à la somme de: <strong>${esc(orderAmountWords(input.netPayable))}</strong></div>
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
