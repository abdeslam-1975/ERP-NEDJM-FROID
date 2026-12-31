import PDFDocument from "pdfkit";
import { frenchAmountWords } from "@/lib/hr/doc-format";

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

const money = (value: number) =>
  new Intl.NumberFormat("fr-DZ", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

function frDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export async function buildSalesOrderPdf(input: SalesOrderPdfInput): Promise<Buffer> {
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

  const left = 28;
  const right = 567;
  const mid = 300;
  doc.font("Helvetica-Bold").fontSize(16).fillColor("#000000").text("BON DE COMMANDE", left, 28, {
    width: right - left,
    align: "center",
  });
  if (input.status === "BROUILLON" || input.status === "ANNULE") {
    doc
      .font("Helvetica-Bold")
      .fontSize(9)
      .text(input.status === "ANNULE" ? "BON DE COMMANDE ANNULÉ" : "BROUILLON — document non émis", {
        align: "center",
      });
  }

  const box = (x: number, y: number, w: number, h: number) => {
    doc.rect(x, y, w, h).strokeColor("#000000").lineWidth(0.6).stroke();
  };
  const label = (text: string, x: number, y: number, w: number) => {
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#000000").text(text, x + 3, y + 3, { width: w - 6 });
  };
  const value = (text: string, x: number, y: number, w: number) => {
    doc.font("Helvetica").fontSize(8).fillColor("#000000").text(text || "", x + 3, y + 3, { width: w - 6 });
  };

  let y = 52;
  const rowH = 16;
  const leftRows: Array<[string, string]> = [
    ["Bon de CMD N°:", input.order_number],
    ["Sétif le:", frDate(input.order_date)],
    ["Paiement:", input.payment_terms || ""],
    ["Fournisseur N°:", ""],
    ["Délai de Livraison:", input.delivery_delay || ""],
    ["Ref:", input.contract_ref || ""],
    ["Etablie par:", input.established_by || ""],
    ["Acheteur:", input.buyer_name || ""],
  ];
  leftRows.forEach(([lbl, val], i) => {
    const yy = y + i * rowH;
    box(left, yy, 92, rowH);
    box(left + 92, yy, mid - left - 92, rowH);
    label(lbl, left, yy, 92);
    value(val, left + 92, yy, mid - left - 92);
  });

  box(mid, y, 70, rowH * 2);
  box(mid + 70, y, right - mid - 70, rowH * 2);
  label("Doit:", mid, y, 70);
  doc
    .font("Helvetica-Bold")
    .fontSize(8)
    .text(input.client.legal_name || "", mid + 73, y + 3, { width: right - mid - 76 });
  doc
    .font("Helvetica")
    .fontSize(8)
    .text(input.client.address || "", mid + 73, y + 14, { width: right - mid - 76 });

  const rightRows: Array<[string, string]> = [
    ["ID Fiscal:", input.client.nif || ""],
    ["Article:", input.client.article || ""],
    ["RC N°:", input.client.rc || ""],
    ["Contact Tel:", input.client.phone || ""],
  ];
  rightRows.forEach(([lbl, val], i) => {
    const yy = y + (i + 2) * rowH;
    box(mid, yy, 70, rowH);
    box(mid + 70, yy, right - mid - 70, rowH);
    label(lbl, mid, yy, 70);
    value(val, mid + 70, yy, right - mid - 70);
  });
  box(mid, y + 6 * rowH, right - mid, rowH * 2);

  y = y + leftRows.length * rowH + 8;
  const pose = input.has_pose;
  const cols = pose
    ? [
        { t: "N°", x: left, w: 24 },
        { t: "Item", x: left + 24, w: 42 },
        { t: "Désignation", x: left + 66, w: 168 },
        { t: "U", x: left + 234, w: 28 },
        { t: "Qte", x: left + 262, w: 36 },
        { t: "P.U HT", x: left + 298, w: 58 },
        { t: "P. Pose", x: left + 356, w: 52 },
        { t: "Montant", x: left + 408, w: 78 },
        { t: "% TVA", x: left + 486, w: 53 },
      ]
    : [
        { t: "N°", x: left, w: 26 },
        { t: "Item", x: left + 26, w: 48 },
        { t: "Désignation", x: left + 74, w: 196 },
        { t: "U", x: left + 270, w: 30 },
        { t: "Qte", x: left + 300, w: 40 },
        { t: "P.U HT", x: left + 340, w: 62 },
        { t: "Montant", x: left + 402, w: 84 },
        { t: "% TVA", x: left + 486, w: 53 },
      ];

  const drawHead = (yy: number) => {
    cols.forEach((c) => {
      doc.rect(c.x, yy, c.w, 16).fillAndStroke("#d9d9d9", "#000000");
      doc.fillColor("#000000").font("Helvetica-Bold").fontSize(7).text(c.t, c.x + 2, yy + 4, {
        width: c.w - 4,
        align: "center",
      });
    });
  };
  drawHead(y);
  y += 16;
  const tax = `${Math.round((input.tax_rate || 0) * 100)}%`;
  const slots = Math.max(18, input.lines.length);
  for (let i = 0; i < slots; i++) {
    if (y > 760) {
      doc.addPage();
      y = 36;
      drawHead(y);
      y += 16;
    }
    const line = input.lines[i];
    cols.forEach((c) => box(c.x, y, c.w, 14));
    if (line) {
      const vals = pose
        ? [
            String(i + 1),
            line.item_code || "",
            line.designation,
            line.unit || "",
            String(line.quantity),
            money(line.unit_price_ht),
            money(line.pose_price_ht),
            money(line.line_ht),
            tax,
          ]
        : [
            String(i + 1),
            line.item_code || "",
            line.designation,
            line.unit || "",
            String(line.quantity),
            money(line.unit_price_ht),
            money(line.line_ht),
            tax,
          ];
      vals.forEach((text, idx) => {
        const c = cols[idx];
        const align = idx >= 4 && idx !== cols.length - 1 ? "right" : idx === 2 ? "left" : "center";
        doc.font("Helvetica").fontSize(7).fillColor("#000000").text(text, c.x + 2, y + 3, {
          width: c.w - 4,
          align,
        });
      });
    }
    y += 14;
  }

  y += 4;
  const totals: Array<[string, number, boolean]> = [
    ["Total HT", input.total_ht, false],
    ["Remise", input.discount_amount, false],
    ["Total HT - (Remise)", input.total_ht_net, false],
    ["Total TVA", input.total_tva, false],
    ["Total TTC", input.total_ttc, false],
    ["R de garantie", input.retention_amount, false],
    ["Timbre", input.stamp_amount, false],
    ["Net à Payer", input.net_payable, true],
  ];
  const totX = 330;
  totals.forEach(([lbl, amount, bold]) => {
    box(totX, y, 150, 15);
    box(totX + 150, y, right - totX - 150, 15);
    doc.font(bold ? "Helvetica-Bold" : "Helvetica-Bold").fontSize(8).text(lbl, totX + 4, y + 3, { width: 142 });
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8).text(money(amount), totX + 154, y + 3, {
      width: right - totX - 160,
      align: "right",
    });
    y += 15;
  });

  const words = input.amount_in_words?.trim() || frenchAmountWords(input.net_payable);
  y += 8;
  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor("#000000")
    .text(`Arrêtée Le présent bon de commande à la somme de: ${words}`, left, y, { width: right - left });
  if (input.note) {
    doc.moveDown(0.4).fontSize(8).text(`Observation : ${input.note}`, left, doc.y, { width: right - left });
  }

  doc.end();
  return done;
}

export function salesOrderPdfFilename(orderNumber: string): string {
  return `Bon_de_commande_${orderNumber.replace(/\//g, "-").replace(/[^\w.-]+/g, "_")}.pdf`;
}
