import { describe, expect, it } from "vitest";
import {
  buildSalOrderPrintHtml,
  formatOrderDate,
  formatOrderMoney,
  orderAmountWords,
  orderToPrintInput,
  paginateOrderLines,
} from "@/lib/ventes/order-print";
import { emptyOrder, emptyOrderLine } from "@/lib/ventes/order-types";

describe("order print", () => {
  it("prints the issued bon de commande layout", () => {
    const order = emptyOrder("2026-03-15");
    order.orderNumber = "12";
    order.clientCode = "044";
    order.clientName = "Client <Demo>";
    order.clientAddress = "Cité 20 août, Sétif";
    order.nif = "000111";
    order.article = "A-1";
    order.rc = "RC-9";
    order.phone = "036 00 00 00";
    order.paymentTerms = "30 jours";
    order.deliveryDelay = "15 jours";
    order.contractRef = "C-1";
    order.establishedBy = "Commercial";
    order.buyerName = "Acheteur";
    order.hasPose = true;
    order.taxRate = 0.19;
    order.discountAmount = 100;
    order.retentionRate = 0.05;
    order.stampAmount = 20;
    order.lines = [
      {
        ...emptyOrderLine(1),
        itemCode: "10",
        designation: "Pompe",
        unit: "U",
        qty: 2,
        unitPriceHt: 1000,
        posePriceHt: 200,
      },
    ];
    const html = buildSalOrderPrintHtml(orderToPrintInput(order));
    expect(html).toContain("Bon de CMD N°:");
    expect(html).toContain("Sétif le:");
    expect(html).toContain("15-03-2026");
    expect(html).toContain("Fournisseur N°:");
    expect(html).toContain("044");
    expect(html).toContain("Délai de Livraison:");
    expect(html).toContain("Réf:");
    expect(html).toContain(">Réf<");
    expect(html).toContain("Client &lt;Demo&gt;");
    expect(html).toContain("Cité 20 août, Sétif");
    expect(html).toContain("% TVA");
    expect(html).toContain("P. Pose");
    expect(html).toContain("Total HT - (Remise)");
    expect(html).toContain("R de garantie");
    expect(html).toContain("Net à Payé");
    expect(html).toContain("DA");
    expect(html).toContain("Arrêté Le présent bon de commande à la somme de:");
    expect(html).toContain("BROUILLON — document non émis");
    expect(html).not.toContain("<h1>BON DE COMMANDE</h1>");
    expect(html).not.toContain(">Item<");
    expect(html).not.toContain("Cachet et signature");
  });

  it("hides remise rows and zero guarantee amounts on a simple order", () => {
    const order = emptyOrder("2018-04-30");
    order.orderNumber = "015";
    order.status = "EMIS";
    order.clientName = "NAFTA SPA";
    order.taxRate = 0.19;
    order.lines = [
      {
        ...emptyOrderLine(1),
        itemCode: "16690",
        designation: "Carnet",
        qty: 10,
        unitPriceHt: 21250,
      },
    ];
    const html = buildSalOrderPrintHtml(orderToPrintInput(order));
    expect(html).toContain("21,250.00 DA");
    expect(html).toContain("212,500.00 DA");
    expect(html).not.toContain("Remise");
    expect(html).toContain("Net à Payé");
    expect(formatOrderDate("2018-04-30")).toBe("30-04-2018");
    expect(formatOrderMoney(1581.2)).toBe("1,581.20 DA");
    expect(orderAmountWords(214381.63)).toBe(
      "Deux Cent Quatorze Mille Trois Cent Quatre Vingt Un Dinars et Soixante Trois Centime",
    );
  });

  it("marks cancelled orders on the printout", () => {
    const order = emptyOrder("2026-03-15");
    order.orderNumber = "12";
    order.status = "ANNULE";
    order.clientName = "Client";
    order.lines = [
      {
        ...emptyOrderLine(1),
        designation: "Pompe",
        qty: 1,
        unitPriceHt: 100,
      },
    ];
    const html = buildSalOrderPrintHtml(orderToPrintInput(order));
    expect(html).toContain("BON DE COMMANDE ANNULÉ");
  });

  it("paginates long orders with Excel carry labels", () => {
    const lines = Array.from({ length: 28 }, (_, i) => ({
      lineNo: i + 1,
      itemCode: String(i + 1),
      designation: `Article ${i + 1}`,
      unit: "U",
      qty: 1,
      unitPriceHt: 100,
      posePriceHt: 0,
      lineHt: 100,
    }));
    const pages = paginateOrderLines(lines);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0].last).toBe(false);
    expect(pages.at(-1)?.last).toBe(true);

    const order = emptyOrder("2026-03-15");
    order.orderNumber = "13";
    order.clientName = "Client";
    order.status = "EMIS";
    order.lines = lines.map((line) => ({
      ...emptyOrderLine(line.lineNo),
      itemCode: line.itemCode,
      designation: line.designation,
      qty: line.qty,
      unitPriceHt: line.unitPriceHt,
    }));
    const html = buildSalOrderPrintHtml(orderToPrintInput(order));
    expect(html).toContain("A reporter :");
    expect(html).toContain("Reporter :");
  });
});
