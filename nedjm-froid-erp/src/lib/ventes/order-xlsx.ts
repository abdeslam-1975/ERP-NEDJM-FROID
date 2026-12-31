import ExcelJS from "exceljs";
import { formatDateFr } from "@/lib/banque/ledger";
import { frenchAmountWords } from "@/lib/hr/doc-format";
import { orderToPrintInput, type SalOrderPrintInput } from "@/lib/ventes/order-print";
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
const LABEL_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F3F3" } };
const COL_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9D9D9" } };

function box(cell: ExcelJS.Cell) {
  cell.border = GRID;
  cell.alignment = { vertical: "middle", wrapText: true };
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

  sheet.mergeCells(1, 1, 1, lastCol);
  sheet.getCell(1, 1).value = "BON DE COMMANDE";
  sheet.getCell(1, 1).font = { bold: true, size: 16 };
  sheet.getCell(1, 1).alignment = { horizontal: "center" };

  if (input.status === "BROUILLON" || input.status === "ANNULE") {
    sheet.mergeCells(2, 1, 2, lastCol);
    sheet.getCell(2, 1).value =
      input.status === "ANNULE" ? "BON DE COMMANDE ANNULÉ" : "BROUILLON — document non émis";
    sheet.getCell(2, 1).font = { bold: true };
    sheet.getCell(2, 1).alignment = { horizontal: "center" };
  }

  const left: Array<[number, string, string]> = [
    [4, "Bon de CMD N°:", input.orderNumber],
    [5, "Sétif le:", formatDateFr(input.orderDate)],
    [6, "Paiement:", input.paymentTerms],
    [7, "Fournisseur N°:", ""],
    [8, "Délai de Livraison:", input.deliveryDelay],
    [9, "Ref:", input.contractRef],
    [10, "Etablie par:", input.establishedBy],
    [11, "Acheteur:", input.buyerName],
  ];
  for (const [row, label, value] of left) {
    sheet.mergeCells(row, 1, row, 2);
    sheet.getCell(row, 1).value = label;
    sheet.getCell(row, 1).font = { bold: true };
    sheet.getCell(row, 1).fill = LABEL_FILL;
    sheet.mergeCells(row, 3, row, 4);
    sheet.getCell(row, 3).value = value || "";
    box(sheet.getCell(row, 1));
    box(sheet.getCell(row, 2));
    box(sheet.getCell(row, 3));
    box(sheet.getCell(row, 4));
  }

  sheet.getCell(4, 5).value = "Doit:";
  sheet.getCell(4, 5).font = { bold: true };
  sheet.getCell(4, 5).fill = LABEL_FILL;
  sheet.mergeCells(4, 6, 5, lastCol);
  sheet.getCell(4, 6).value = [input.clientName, input.clientAddress].filter((v) => v.trim()).join("\n");
  sheet.getCell(4, 6).alignment = { vertical: "top", wrapText: true };
  box(sheet.getCell(4, 5));
  box(sheet.getCell(5, 5));
  for (let c = 6; c <= lastCol; c++) {
    box(sheet.getCell(4, c));
    box(sheet.getCell(5, c));
  }

  const right: Array<[number, string, string]> = [
    [6, "ID Fiscal:", input.nif],
    [7, "Article:", input.article],
    [8, "RC N°:", input.rc],
    [9, "Contact Tel:", input.phone],
  ];
  for (const [row, label, value] of right) {
    sheet.getCell(row, 5).value = label;
    sheet.getCell(row, 5).font = { bold: true };
    sheet.getCell(row, 5).fill = LABEL_FILL;
    sheet.mergeCells(row, 6, row, lastCol);
    sheet.getCell(row, 6).value = value || "";
    box(sheet.getCell(row, 5));
    for (let c = 6; c <= lastCol; c++) box(sheet.getCell(row, c));
  }
  for (const row of [10, 11]) {
    sheet.mergeCells(row, 5, row, lastCol);
    for (let c = 5; c <= lastCol; c++) box(sheet.getCell(row, c));
  }

  const headerRow = 13;
  const headers = pose
    ? ["N°", "Item", "Désignation", "U", "Qte", "P.U HT", "P. Pose", "Montant", "% TVA"]
    : ["N°", "Item", "Désignation", "U", "Qte", "P.U HT", "Montant", "% TVA"];
  headers.forEach((label, i) => {
    const cell = sheet.getCell(headerRow, i + 1);
    cell.value = label;
    cell.font = { bold: true };
    cell.fill = COL_FILL;
    cell.alignment = { horizontal: "center", vertical: "middle" };
    box(cell);
  });

  const slots = Math.max(25, input.lines.length);
  const taxLabel = `${Math.round((input.taxRate || 0) * 100)}%`;
  for (let i = 0; i < slots; i++) {
    const r = headerRow + 1 + i;
    const line = input.lines[i];
    if (line) {
      sheet.getCell(r, 1).value = line.lineNo;
      sheet.getCell(r, 2).value = line.itemCode;
      sheet.getCell(r, 3).value = line.designation;
      sheet.getCell(r, 4).value = line.unit;
      sheet.getCell(r, 5).value = line.qty;
      sheet.getCell(r, 6).value = line.unitPriceHt;
      sheet.getCell(r, 6).numFmt = MONEY;
      if (pose) {
        sheet.getCell(r, 7).value = line.posePriceHt;
        sheet.getCell(r, 7).numFmt = MONEY;
      }
      sheet.getCell(r, amountCol).value = line.lineHt;
      sheet.getCell(r, amountCol).numFmt = MONEY;
      sheet.getCell(r, taxCol).value = taxLabel;
    }
    for (let c = 1; c <= lastCol; c++) box(sheet.getCell(r, c));
  }

  let row = headerRow + slots + 1;
  const totals: Array<[string, number]> = [
    ["Total HT", input.totalHt],
    ["Remise", input.discountAmount],
    ["Total HT - (Remise)", input.totalHtNet],
    ["Total TVA", input.totalTva],
    ["Total TTC", input.totalTtc],
    ["R de garantie", input.retentionAmount],
    ["Timbre", input.stampAmount],
    ["Net à Payer", input.netPayable],
  ];
  for (const [label, value] of totals) {
    sheet.mergeCells(row, amountCol - 1, row, amountCol);
    sheet.getCell(row, amountCol - 1).value = label;
    sheet.getCell(row, amountCol - 1).font = { bold: true };
    sheet.getCell(row, taxCol).value = value;
    sheet.getCell(row, taxCol).numFmt = MONEY;
    sheet.getCell(row, taxCol).font = { bold: label === "Net à Payer" };
    box(sheet.getCell(row, amountCol - 1));
    box(sheet.getCell(row, amountCol));
    box(sheet.getCell(row, taxCol));
    row += 1;
  }

  row += 1;
  sheet.mergeCells(row, 1, row, lastCol);
  sheet.getCell(row, 1).value =
    `Arrêtée Le présent bon de commande à la somme de: ${frenchAmountWords(input.netPayable)}`;
  row += 1;
  if (input.note.trim()) {
    sheet.mergeCells(row, 1, row, lastCol);
    sheet.getCell(row, 1).value = `Observation : ${input.note}`;
  }

  const widths = pose ? [6, 12, 36, 6, 8, 12, 12, 14, 10] : [6, 12, 42, 6, 8, 12, 14, 10];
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
