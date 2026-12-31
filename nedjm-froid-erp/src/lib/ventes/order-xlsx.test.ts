import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  buildSalOrderFormWorkbookFromOrder,
  buildSalOrderRecapWorkbook,
  recapAndLinesFromDetails,
  recapRowFromListItem,
} from "@/lib/ventes/order-xlsx";
import { emptyOrder, emptyOrderLine } from "@/lib/ventes/order-types";
import type { SalOrderDetail } from "@/lib/actions/ventes-orders";

async function load(buffer: ArrayBuffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  return wb;
}

describe("sales order excel export", () => {
  it("writes Recap and Lignes sheets for the filtered list", async () => {
    const detail: SalOrderDetail = {
      order: {
        id: "o1",
        order_number: "12",
        fiscal_year: 2026,
        order_date: "2026-03-15",
        client_id: "c1",
        contract_id: null,
        client_name: "Client Démo",
        client_address: "Sétif",
        client_nif: "000111",
        client_article: "A-1",
        client_rc: "RC-9",
        client_phone: "036",
        contract_ref: "C-1",
        payment_terms: "30 jours",
        delivery_delay: "15 jours",
        buyer_name: "Acheteur",
        established_by: "Commercial",
        has_pose: true,
        tax_rate: 0.19,
        discount_amount: 100,
        retention_rate: 0.05,
        retention_amount: 136.85,
        stamp_amount: 20,
        total_ht: 2400,
        total_ht_net: 2300,
        total_tva: 437,
        total_ttc: 2737,
        net_payable: 2620.15,
        amount_in_words: null,
        note: null,
        status: "EMIS",
        issued_at: null,
        cancelled_at: null,
        created_at: "2026-03-15",
      },
      client_code: "044",
      lines: [
        {
          id: "l1",
          order_id: "o1",
          line_no: 1,
          item_code: "10",
          designation: "Pompe",
          unit: "U",
          qty: 2,
          unit_price_ht: 1000,
          pose_price_ht: 200,
          line_ht: 2400,
          line_tax_rate: 0.19,
        },
      ],
    };
    const { recap, lines } = recapAndLinesFromDetails([detail]);
    const wb = await load(await buildSalOrderRecapWorkbook(recap, lines));
    expect(wb.getWorksheet("Recap")?.getRow(1).getCell(1).value).toBe("N° BC");
    expect(wb.getWorksheet("Recap")?.getRow(2).getCell(1).value).toBe("12");
    expect(wb.getWorksheet("Recap")?.getRow(2).getCell(3).value).toBe("Client Démo");
    expect(wb.getWorksheet("Lignes")?.getRow(2).getCell(4).value).toBe("Pompe");
  });

  it("writes a Formulaire sheet with Excel header fields", async () => {
    const order = emptyOrder("2026-03-15");
    order.orderNumber = "12";
    order.status = "EMIS";
    order.clientCode = "044";
    order.clientName = "Client Démo";
    order.clientAddress = "Sétif";
    order.nif = "000111";
    order.hasPose = true;
    order.discountAmount = 100;
    order.retentionRate = 0.05;
    order.stampAmount = 20;
    order.note = "Livraison chantier";
    order.lines = [
      {
        ...emptyOrderLine(1),
        itemCode: "10",
        designation: "Pompe",
        qty: 2,
        unitPriceHt: 1000,
        posePriceHt: 200,
      },
    ];
    const wb = await load(await buildSalOrderFormWorkbookFromOrder(order));
    const sheet = wb.getWorksheet("Formulaire");
    expect(sheet?.getCell("A2").value).toBe("Bon de CMD N°:");
    expect(sheet?.getCell("B2").value).toBe("12");
    expect(sheet?.getCell("E2").value).toBe("Doit:");
    expect(String(sheet?.getCell("E3").value)).toContain("Client Démo");
    expect(sheet?.getCell("A5").value).toBe("Fournisseur N°:");
    expect(sheet?.getCell("B5").value).toBe("044");
    expect(sheet?.getCell("C12").value).toBe("Pompe");
    const values = sheet?.getSheetValues().flat().map(String) ?? [];
    expect(values.some((v) => v.includes("Net à Payé"))).toBe(true);
    expect(values.some((v) => v.includes("% TVA"))).toBe(true);
    expect(values.some((v) => v.includes("Arrêté Le présent bon de commande à la somme de:"))).toBe(true);
    expect(values.some((v) => v === "Réf")).toBe(true);
    expect(values.some((v) => v.includes("Livraison chantier"))).toBe(true);
  });

  it("falls back Recap totals from the list row", () => {
    const row = recapRowFromListItem({
      id: "o1",
      order_number: "8",
      order_date: "2026-01-02",
      client_name: "Client",
      status: "BROUILLON",
      total_ht: 100,
      total_tva: 19,
      retention_amount: 0,
      stamp_amount: 0,
      net_payable: 119,
      has_pose: false,
      payment_terms: null,
    });
    expect(row.totalTtc).toBe(119);
    expect(row.status).toBe("BROUILLON");
  });
});
