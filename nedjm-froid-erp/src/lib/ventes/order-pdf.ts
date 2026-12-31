import PDFDocument from "pdfkit";
import {
  formatOrderDate,
  formatOrderMoney,
  orderAmountWords,
  orderTotalRows,
  type SalOrderPrintInput,
} from "@/lib/ventes/order-print";

export type SalesOrderPdfInput = {
  order_number: string;
  order_date: string;
  payment_terms: string | null;
  delivery_delay: string | null;
  buyer_name: string | null;
  established_by: string | null;
  contract_ref: string | null;
  note: string | null;
  status: string;
  has_pose: boolean;
  client: {
    code?: string | null;
    legal_name: string;
    address: string | null;
    nif: string | null;
    article: string | null;
    rc: string | null;
    phone: string | null;
  };
  issuer: Record<string, string | null>;
  lines: {
    item_code: string;
    designation: string;
    unit: string;
    quantity: number;
    unit_price_ht: number;
    pose_price_ht: number;
    line_ht: number;
  }[];
  tax_rate: number;
  discount_amount: number;
  total_ht: number;
  total_ht_net: number;
  total_tva: number;
  total_ttc: number;
  retention_amount: number;
  stamp_amount: number;
  net_payable: number;
  amount_in_words: string | null;
};

function toPrintInput(input: SalesOrderPdfInput): SalOrderPrintInput {
  return {
    orderNumber: input.order_number,
    orderDate: input.order_date,
    status: input.status,
    clientCode: input.client.code || "",
    clientName: input.client.legal_name,
    clientAddress: input.client.address || "",
    nif: input.client.nif || "",
    article: input.client.article || "",
    rc: input.client.rc || "",
    phone: input.client.phone || "",
    contractRef: input.contract_ref || "",
    paymentTerms: input.payment_terms || "",
    deliveryDelay: input.delivery_delay || "",
    buyerName: input.buyer_name || "",
    establishedBy: input.established_by || "",
    hasPose: input.has_pose,
    taxRate: input.tax_rate,
    discountAmount: input.discount_amount,
    retentionRate: 0,
    stampAmount: input.stamp_amount,
    totalHt: input.total_ht,
    totalHtNet: input.total_ht_net,
    totalTva: input.total_tva,
    totalTtc: input.total_ttc,
    retentionAmount: input.retention_amount,
    netPayable: input.net_payable,
    note: input.note || "",
    lines: input.lines.map((line, i) => ({
      lineNo: i + 1,
      itemCode: line.item_code,
      designation: line.designation,
      unit: line.unit,
      qty: line.quantity,
      unitPriceHt: line.unit_price_ht,
      posePriceHt: line.pose_price_ht,
      lineHt: line.line_ht,
    })),
  };
}

export async function buildSalesOrderPdf(input: SalesOrderPdfInput): Promise<Buffer> {
  const print = toPrintInput(input);
  const doc = new PDFDocument({
    size: "A4",
    margin: 28,
    info: { Title: `Bon de commande ${input.order_number}` },
  });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const left = 32;
  const right = 563;
  if (input.status === "BROUILLON" || input.status === "ANNULE") {
    doc
      .font("Helvetica-Bold")
      .fontSize(9)
      .fillColor("#000000")
      .text(input.status === "ANNULE" ? "BON DE COMMANDE ANNULÉ" : "BROUILLON — document non émis", left, 28, {
        width: right - left,
        align: "center",
      });
  }

  const top = input.status === "BROUILLON" || input.status === "ANNULE" ? 46 : 36;
  const boxX = 372;
  const leftRows: Array<[string, string]> = [
    ["Bon de CMD N°:", input.order_number],
    ["Sétif le:", formatOrderDate(input.order_date)],
    ["Paiement:", input.payment_terms || ""],
    ["Fournisseur N°:", input.client.code || ""],
    ["Délai de Livraison:", input.delivery_delay || ""],
    ["Réf:", input.contract_ref || ""],
    ["Etablie par:", input.established_by || ""],
    ["Acheteur:", input.buyer_name || ""],
  ];
  const valueWidth = boxX - left - 118;
  let rowY = top;
  leftRows.forEach(([lbl, val]) => {
    doc.font("Helvetica").fontSize(8).fillColor("#000000").text(lbl, left, rowY, { width: 108 });
    doc.font("Helvetica-Bold").fontSize(8);
    const textH = Math.max(11, doc.heightOfString(val || " ", { width: valueWidth }));
    doc.text(val || "", left + 112, rowY, { width: valueWidth });
    rowY += textH + 2;
  });

  const boxY = top;
  const boxW = right - boxX;
  const boxH = 118;
  doc.roundedRect(boxX, boxY, boxW, boxH, 10).lineWidth(1.2).strokeColor("#3d4ea8").stroke();
  doc.font("Helvetica").fontSize(8).fillColor("#000000").text("Doit:", boxX + 10, boxY - 4, { width: 40 });
  doc.font("Helvetica-Bold").fontSize(11).text(input.client.legal_name || "", boxX + 8, boxY + 12, {
    width: boxW - 16,
    align: "center",
  });
  doc.font("Helvetica-Bold").fontSize(9).text(input.client.address || "", boxX + 8, boxY + 28, {
    width: boxW - 16,
    align: "center",
  });
  const rightRows: Array<[string, string]> = [
    ["ID Fiscal:", input.client.nif || ""],
    ["Article:", input.client.article || ""],
    ["RC N°:", input.client.rc || ""],
    ["Contact Tel:", input.client.phone || ""],
  ];
  rightRows.forEach(([lbl, val], i) => {
    const yy = boxY + 52 + i * 14;
    doc.font("Helvetica").fontSize(8).text(lbl, boxX + 10, yy, { width: 70 });
    doc.font("Helvetica-Bold").fontSize(8).text(val, boxX + 82, yy, { width: boxW - 94, align: "right" });
  });

  let y = Math.max(rowY, boxY + boxH) + 10;
  const pose = input.has_pose;
  const widths = pose ? [24, 44, 150, 24, 30, 64, 52, 86, 57] : [26, 50, 189, 28, 34, 78, 86, 40];
  const labels = pose
    ? ["N°", "Réf", "Désignation", "U", "Qte", "P.U HT", "P. Pose", "Montant", "% TVA"]
    : ["N°", "Réf", "Désignation", "U", "Qte", "P.U HT", "Montant", "% TVA"];
  let cursor = left;
  const cols = labels.map((t, i) => {
    const col = { t, x: cursor, w: widths[i] };
    cursor += widths[i];
    return col;
  });

  const tableTop = y;
  const drawHead = (yy: number) => {
    cols.forEach((c) => {
      doc.rect(c.x, yy, c.w, 16).fillAndStroke("#dbe4f1", "#000000");
      doc.fillColor("#000000").font("Helvetica-Bold").fontSize(8).text(c.t, c.x + 2, yy + 4, {
        width: c.w - 4,
        align: "center",
      });
    });
  };
  drawHead(y);
  y += 16;
  const tax = Math.round((input.tax_rate || 0) * 100);
  const slots = Math.max(18, input.lines.length);
  const bodyTop = y;
  for (let i = 0; i < slots; i++) {
    if (y > 700) {
      doc.addPage();
      y = 36;
      drawHead(y);
      y += 16;
    }
    const line = input.lines[i];
    if (line) {
      const vals = pose
        ? [
            String(i + 1),
            line.item_code || "",
            line.designation,
            line.unit || "",
            String(line.quantity),
            formatOrderMoney(line.unit_price_ht),
            formatOrderMoney(line.pose_price_ht),
            formatOrderMoney(line.line_ht),
            tax > 0 ? `${tax}%` : "",
          ]
        : [
            String(i + 1),
            line.item_code || "",
            line.designation,
            line.unit || "",
            String(line.quantity),
            formatOrderMoney(line.unit_price_ht),
            formatOrderMoney(line.line_ht),
            tax > 0 ? `${tax}%` : "",
          ];
      vals.forEach((text, idx) => {
        const c = cols[idx];
        const align = idx >= 5 && idx !== cols.length - 1 ? "right" : idx === 2 ? "left" : "center";
        doc.font("Helvetica-Bold").fontSize(8).fillColor("#000000").text(text, c.x + 2, y + 3, {
          width: c.w - 4,
          align,
        });
      });
    }
    y += 14;
  }
  const bodyBottom = y;
  doc.strokeColor("#000000").lineWidth(0.7);
  cols.forEach((c) => {
    doc.moveTo(c.x, tableTop).lineTo(c.x, bodyBottom).stroke();
  });
  doc.moveTo(right, tableTop).lineTo(right, bodyBottom).stroke();
  doc.moveTo(left, bodyBottom).lineTo(right, bodyBottom).stroke();
  void bodyTop;

  y += 2;
  const totals = orderTotalRows(print);
  const totW = 250;
  const totX = right - totW;
  totals.forEach((row) => {
    doc.rect(totX, y, 120, 15).fillAndStroke(row.net ? "#bfbfbf" : "#ffecdd", "#000000");
    doc.rect(totX + 120, y, totW - 120, 15).fillAndStroke(row.net ? "#bfbfbf" : "#ffffff", "#000000");
    doc.fillColor("#000000").font(row.net ? "Helvetica-Bold" : "Helvetica").fontSize(8).text(row.label, totX + 4, y + 3, {
      width: 112,
    });
    doc.font("Helvetica-Bold").fontSize(8).text(row.value, totX + 124, y + 3, {
      width: totW - 130,
      align: "right",
    });
    y += 15;
  });

  y += 10;
  doc
    .font("Helvetica-Bold")
    .fontSize(9)
    .fillColor("#000000")
    .text(`Arrêté Le présent bon de commande à la somme de: ${orderAmountWords(input.net_payable)}`, left, y, {
      width: right - left,
      align: "center",
    });
  if (input.note) {
    doc.moveDown(0.4).font("Helvetica").fontSize(8).text(`Observation : ${input.note}`, left, doc.y, {
      width: right - left,
      align: "center",
    });
  }

  doc.end();
  return done;
}

export function salesOrderPdfFilename(orderNumber: string): string {
  return `Bon_de_commande_${orderNumber.replace(/\//g, "-").replace(/[^\w.-]+/g, "_")}.pdf`;
}
