import ExcelJS from "exceljs";
import { formatDateFr } from "@/lib/banque/ledger";
import {
  formatOrderDate,
  formatOrderMoney,
  orderToPrintInput,
  orderTotalRows,
  orderWordsLine,
  type SalOrderPrintInput,
} from "@/lib/ventes/order-print";
import type { SalOrderDetail, SalOrderListItem } from "@/lib/actions/ventes-orders";
import type { VentesOrder } from "@/lib/ventes/order-types";

const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF1A472A" },
};
const HEADER_FONT: Partial<ExcelJS.Font> = { bold: true, color: { argb: "FFFFFFFF" } };
const MONEY = "#,##0.00";

export type SalOrderExcelRecapRow = {
  orderNumber: string;
  orderDate: string;
  clientName: string;
  clientAddress: string;
  paymentTerms: string;
  contractRef: string;
  totalHt: number;
  discountAmount: number;
  totalHtNet: number;
  totalTva: number;
  totalTtc: number;
  retentionAmount: number;
  stampAmount: number;
  netPayable: number;
  status: string;
};

export type SalOrderExcelLineRow = {
  orderNumber: string;
  lineNo: number;
  itemCode: string;
  designation: string;
  unit: string;
  qty: number;
  unitPriceHt: number;
  posePriceHt: number;
  lineHt: number;
};

function toArrayBuffer(data: ExcelJS.Buffer | ArrayBuffer | Uint8Array): ArrayBuffer {
  if (data instanceof ArrayBuffer) return data;
  const view = data instanceof Uint8Array ? data : new Uint8Array(data as ArrayLike<number>);
  return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer;
}

function styleHeader(row: ExcelJS.Row) {
  row.font = HEADER_FONT;
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  });
}

function applyMoney(sheet: ExcelJS.Worksheet, columns: number[]) {
  for (const col of columns) sheet.getColumn(col).numFmt = MONEY;
}

export function recapRowFromListItem(row: SalOrderListItem): SalOrderExcelRecapRow {
  return {
    orderNumber: row.order_number,
    orderDate: row.order_date,
    clientName: row.client_name,
    clientAddress: "",
    paymentTerms: row.payment_terms || "",
    contractRef: "",
    totalHt: Number(row.total_ht) || 0,
    discountAmount: 0,
    totalHtNet: Number(row.total_ht) || 0,
    totalTva: Number(row.total_tva) || 0,
    totalTtc: (Number(row.total_ht) || 0) + (Number(row.total_tva) || 0),
    retentionAmount: Number(row.retention_amount) || 0,
    stampAmount: Number(row.stamp_amount) || 0,
    netPayable: Number(row.net_payable) || 0,
    status: row.status,
  };
}

export function recapAndLinesFromDetails(details: SalOrderDetail[]): {
  recap: SalOrderExcelRecapRow[];
  lines: SalOrderExcelLineRow[];
} {
  const recap: SalOrderExcelRecapRow[] = [];
  const lines: SalOrderExcelLineRow[] = [];
  for (const detail of details) {
    const o = detail.order;
    recap.push({
      orderNumber: o.order_number,
      orderDate: o.order_date,
      clientName: o.client_name,
      clientAddress: o.client_address || "",
      paymentTerms: o.payment_terms || "",
      contractRef: o.contract_ref || "",
      totalHt: o.total_ht,
      discountAmount: o.discount_amount,
      totalHtNet: o.total_ht_net,
      totalTva: o.total_tva,
      totalTtc: o.total_ttc,
      retentionAmount: o.retention_amount,
      stampAmount: o.stamp_amount,
      netPayable: o.net_payable,
      status: o.status,
    });
    for (const line of detail.lines) {
      lines.push({
        orderNumber: o.order_number,
        lineNo: line.line_no,
        itemCode: line.item_code || "",
        designation: line.designation,
        unit: line.unit || "",
        qty: line.qty,
        unitPriceHt: line.unit_price_ht,
        posePriceHt: line.pose_price_ht,
        lineHt: line.line_ht,
      });
    }
  }
  return { recap, lines };
}

export async function buildSalOrderRecapWorkbook(
  recap: SalOrderExcelRecapRow[],
  lines: SalOrderExcelLineRow[],
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "NEDJM FROID";
  wb.created = new Date();

  const recapSheet = wb.addWorksheet("Recap", { views: [{ state: "frozen", ySplit: 1 }] });
  const recapHeader = recapSheet.addRow([
    "N° BC",
    "Date",
    "Client",
    "Adresse",
    "Paiement",
    "Réf",
    "HT",
    "Remise",
    "HT net",
    "TVA",
    "TTC",
    "R.G",
    "Timbre",
    "Net",
    "Statut",
  ]);
  styleHeader(recapHeader);
  for (const row of recap) {
    recapSheet.addRow([
      row.orderNumber,
      formatDateFr(row.orderDate),
      row.clientName,
      row.clientAddress,
      row.paymentTerms,
      row.contractRef,
      row.totalHt,
      row.discountAmount,
      row.totalHtNet,
      row.totalTva,
      row.totalTtc,
      row.retentionAmount,
      row.stampAmount,
      row.netPayable,
      row.status,
    ]);
  }
  applyMoney(recapSheet, [7, 8, 9, 10, 11, 12, 13, 14]);
  recapSheet.columns.forEach((col, i) => {
    col.width = [12, 12, 28, 28, 14, 16, 12, 12, 12, 12, 12, 12, 12, 14, 12][i] ?? 14;
  });
  if (recap.length) {
    recapSheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: recap.length + 1, column: 15 } };
  }

  const lineSheet = wb.addWorksheet("Lignes", { views: [{ state: "frozen", ySplit: 1 }] });
  const lineHeader = lineSheet.addRow([
    "N° BC",
    "N°",
    "Item",
    "Désignation",
    "U",
    "Qté",
    "P.U HT",
    "P. Pose",
    "Montant",
  ]);
  styleHeader(lineHeader);
  for (const line of lines) {
    lineSheet.addRow([
      line.orderNumber,
      line.lineNo,
      line.itemCode,
      line.designation,
      line.unit,
      line.qty,
      line.unitPriceHt,
      line.posePriceHt,
      line.lineHt,
    ]);
  }
  applyMoney(lineSheet, [7, 8, 9]);
  lineSheet.columns.forEach((col, i) => {
    col.width = [12, 8, 12, 42, 8, 10, 12, 12, 14][i] ?? 12;
  });
  if (lines.length) {
    lineSheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: lines.length + 1, column: 9 } };
  }

  return toArrayBuffer(await wb.xlsx.writeBuffer());
}

const GRID: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FF000000" } },
  left: { style: "thin", color: { argb: "FF000000" } },
  bottom: { style: "thin", color: { argb: "FF000000" } },
  right: { style: "thin", color: { argb: "FF000000" } },
};
function box(cell: ExcelJS.Cell) {
  cell.border = GRID;
  cell.alignment = { vertical: "middle", wrapText: true };
}

const CLIENT_BORDER: Partial<ExcelJS.Border> = { style: "thin", color: { argb: "FF3D4EA8" } };
const TOTAL_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFECDD" } };
const NET_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFBFBFBF" } };
const HEAD_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBE4F1" } };

function clientEdge(cell: ExcelJS.Cell, edges: Array<"top" | "left" | "bottom" | "right">) {
  cell.border = {
    ...cell.border,
    ...Object.fromEntries(edges.map((edge) => [edge, CLIENT_BORDER])),
  };
}

export async function buildSalOrderFormWorkbook(input: SalOrderPrintInput): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "NEDJM FROID";
  const sheet = wb.addWorksheet("Formulaire", {
    pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
  });
  const pose = input.hasPose;
  const lastCol = pose ? 9 : 8;
  const amountCol = pose ? 8 : 7;
  const taxCol = lastCol;

  if (input.status === "BROUILLON" || input.status === "ANNULE") {
    sheet.mergeCells(1, 1, 1, lastCol);
    sheet.getCell(1, 1).value =
      input.status === "ANNULE" ? "BON DE COMMANDE ANNULÉ" : "BROUILLON — document non émis";
    sheet.getCell(1, 1).font = { bold: true };
    sheet.getCell(1, 1).alignment = { horizontal: "center" };
  }

  const left: Array<[number, string, string]> = [
    [2, "Bon de CMD N°:", input.orderNumber],
    [3, "Sétif le:", formatOrderDate(input.orderDate)],
    [4, "Paiement:", input.paymentTerms],
    [5, "Fournisseur N°:", input.clientCode],
    [6, "Délai de Livraison:", input.deliveryDelay],
    [7, "Réf:", input.contractRef],
    [8, "Etablie par:", input.establishedBy],
    [9, "Acheteur:", input.buyerName],
  ];
  for (const [row, label, value] of left) {
    sheet.getCell(row, 1).value = label;
    sheet.mergeCells(row, 2, row, 4);
    sheet.getCell(row, 2).value = value || "";
    sheet.getCell(row, 2).font = { bold: true };
  }

  sheet.mergeCells(2, 5, 2, lastCol);
  sheet.getCell(2, 5).value = "Doit:";
  sheet.mergeCells(3, 5, 3, lastCol);
  sheet.getCell(3, 5).value = input.clientName;
  sheet.getCell(3, 5).font = { bold: true, size: 12 };
  sheet.getCell(3, 5).alignment = { horizontal: "center" };
  sheet.mergeCells(4, 5, 4, lastCol);
  sheet.getCell(4, 5).value = input.clientAddress;
  sheet.getCell(4, 5).font = { bold: true };
  sheet.getCell(4, 5).alignment = { horizontal: "center", wrapText: true };

  const right: Array<[number, string, string]> = [
    [5, "ID Fiscal:", input.nif],
    [6, "Article:", input.article],
    [7, "RC N°:", input.rc],
    [8, "Contact Tel:", input.phone],
  ];
  for (const [row, label, value] of right) {
    sheet.getCell(row, 5).value = label;
    sheet.mergeCells(row, 6, row, lastCol);
    sheet.getCell(row, 6).value = value || "";
    sheet.getCell(row, 6).font = { bold: true };
  }
  for (let row = 2; row <= 9; row++) {
    for (let col = 5; col <= lastCol; col++) {
      const edges: Array<"top" | "left" | "bottom" | "right"> = [];
      if (row === 2) edges.push("top");
      if (row === 9) edges.push("bottom");
      if (col === 5) edges.push("left");
      if (col === lastCol) edges.push("right");
      if (edges.length) clientEdge(sheet.getCell(row, col), edges);
    }
  }

  const headerRow = 11;
  const headers = pose
    ? ["N°", "Réf", "Désignation", "U", "Qte", "P.U HT", "P. Pose", "Montant", "% TVA"]
    : ["N°", "Réf", "Désignation", "U", "Qte", "P.U HT", "Montant", "% TVA"];
  headers.forEach((label, i) => {
    const cell = sheet.getCell(headerRow, i + 1);
    cell.value = label;
    cell.font = { bold: true };
    cell.fill = HEAD_FILL;
    cell.alignment = { horizontal: "center", vertical: "middle" };
    box(cell);
  });

  const slots = Math.max(22, input.lines.length);
  const taxPct = Math.round((input.taxRate || 0) * 100);
  const taxLabel = taxPct > 0 ? `${taxPct}%` : "";
  for (let i = 0; i < slots; i++) {
    const r = headerRow + 1 + i;
    const line = input.lines[i];
    if (line) {
      sheet.getCell(r, 1).value = line.lineNo;
      sheet.getCell(r, 2).value = line.itemCode;
      sheet.getCell(r, 3).value = line.designation;
      sheet.getCell(r, 4).value = line.unit;
      sheet.getCell(r, 5).value = line.qty;
      sheet.getCell(r, 6).value = formatOrderMoney(line.unitPriceHt);
      if (pose) sheet.getCell(r, 7).value = formatOrderMoney(line.posePriceHt);
      sheet.getCell(r, amountCol).value = formatOrderMoney(line.lineHt);
      sheet.getCell(r, taxCol).value = taxLabel;
      for (let c = 1; c <= lastCol; c++) sheet.getCell(r, c).font = { bold: true };
    }
    for (let c = 1; c <= lastCol; c++) {
      const cell = sheet.getCell(r, c);
      cell.border = {
        left: { style: "thin", color: { argb: "FF000000" } },
        right: { style: "thin", color: { argb: "FF000000" } },
        bottom: i === slots - 1 ? { style: "thin", color: { argb: "FF000000" } } : undefined,
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: c === 3 ? "left" : c >= 6 && c !== taxCol ? "right" : "center",
      };
    }
  }

  let row = headerRow + slots + 1;
  for (const total of orderTotalRows(input)) {
    sheet.mergeCells(row, amountCol - 1, row, amountCol);
    sheet.getCell(row, amountCol - 1).value = total.label;
    sheet.getCell(row, amountCol - 1).fill = total.net ? NET_FILL : TOTAL_FILL;
    sheet.getCell(row, amountCol - 1).font = { bold: !!total.net };
    sheet.getCell(row, taxCol).value = total.value;
    sheet.getCell(row, taxCol).font = { bold: true };
    sheet.getCell(row, taxCol).alignment = { horizontal: "right" };
    if (total.net) sheet.getCell(row, taxCol).fill = NET_FILL;
    box(sheet.getCell(row, amountCol - 1));
    box(sheet.getCell(row, amountCol));
    box(sheet.getCell(row, taxCol));
    row += 1;
  }

  row += 1;
  sheet.mergeCells(row, 1, row, lastCol);
  sheet.getCell(row, 1).value = orderWordsLine(input.netPayable);
  sheet.getCell(row, 1).alignment = { horizontal: "center" };
  row += 1;
  if (input.note.trim()) {
    sheet.mergeCells(row, 1, row, lastCol);
    sheet.getCell(row, 1).value = `Observation : ${input.note}`;
  }

  const widths = pose ? [6, 12, 36, 6, 8, 14, 14, 16, 10] : [6, 12, 42, 6, 8, 14, 16, 10];
  widths.forEach((width, i) => {
    sheet.getColumn(i + 1).width = width;
  });

  return toArrayBuffer(await wb.xlsx.writeBuffer());
}

export async function buildSalOrderFormWorkbookFromOrder(order: VentesOrder): Promise<ArrayBuffer> {
  return buildSalOrderFormWorkbook(orderToPrintInput(order));
}

export function salOrderRecapFilename(): string {
  return "Bons_de_commande_Recap.xlsx";
}

export function salOrderFormFilename(orderNumber: string): string {
  const safe = (orderNumber || "BC").replace(/[^\w.-]+/g, "_");
  return `BC_${safe}.xlsx`;
}
