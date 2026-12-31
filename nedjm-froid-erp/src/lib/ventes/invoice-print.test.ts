import { describe, expect, it } from "vitest";
import { formatDa } from "@/lib/banque/ledger";
import {
  buildSalInvoicePrintHtml,
  invoiceToPrintInput,
  paginateInvoiceLines,
} from "@/lib/ventes/invoice-print";
import { emptyInvoice } from "@/lib/ventes/types";

function sampleFp() {
  const inv = emptyInvoice("FP", "2026-03-15", "42");
  inv.clientName = "Client <Demo>";
  inv.clientAddress = "Sétif";
  inv.nif = "000111";
  inv.article = "A-1";
  inv.rc = "RC-9";
  inv.phone = "036 00 00 00";
  inv.contractRef = "BC-12";
  inv.periodLabel = "Mars 2026";
  inv.establishedBy = "Commercial";
  inv.expectedBank = "BNA";
  inv.exoAttestationNo = "EXO-1";
  inv.exoAttestationDate = "2026-01-10";
  inv.taxRate = 0.19;
  inv.retentionRate = 0.1;
  inv.stampAmount = 0;
  inv.lines = [
    {
      id: "l1",
      lineNo: 1,
      itemCode: "10",
      designation: "Pompe",
      unit: "U",
      qty: 2,
      unitPriceHt: 1000,
      posePriceHt: 200,
      sourceInvoiceRef: "",
      sourceInvoiceId: "",
      sourceAmount: 0,
    },
  ];
  return inv;
}

describe("sales invoice print", () => {
  it("renders Formulaire header, item columns and totals", () => {
    const html = buildSalInvoicePrintHtml(invoiceToPrintInput(sampleFp()));
    expect(html).toContain("E.U.R.L NEDJM FROID");
    expect(html).toContain("099930012265249");
    expect(html).toContain("Facture N°:");
    expect(html).toContain("HMD le:");
    expect(html).toContain("42");
    expect(html).toContain("Doit:");
    expect(html).toContain("ID Fiscale:");
    expect(html).toContain("Article:");
    expect(html).toContain("RC N°:");
    expect(html).toContain("Contact Tel:");
    expect(html).toContain("Contrat ou B.C N°:");
    expect(html).toContain("Période:");
    expect(html).toContain("Etablie par:");
    expect(html).toContain("Attes d'Exo de TVA N°:");
    expect(html).toContain("Type de Situation:");
    expect(html).toContain(">Item<");
    expect(html).toContain(">U<");
    expect(html).toContain("Prix Pose");
    expect(html).toContain("Total HT");
    expect(html).toContain("Total à payer HT");
    expect(html).toContain("R de Garantie");
    expect(html).toContain("Timbre");
    expect(html).toContain("Net à Payer");
    expect(html).toContain("HASSI MESSAOUD");
    expect(html).not.toContain("Cachet et signature");
    expect(html).toContain("Pompe");
    expect(html).toContain("Client &lt;Demo&gt;");
    expect(html).not.toContain("Client <Demo>");
  });

  it("uses free-amount columns for SIT", () => {
    const inv = emptyInvoice("SIT", "2026-04-01", "7");
    inv.clientName = "Client SIT";
    inv.lines[0].designation = "Situation avril";
    inv.lines[0].unitPriceHt = 15000;
    const html = buildSalInvoicePrintHtml(invoiceToPrintInput(inv));
    expect(html).toContain("Type de Situation:");
    expect(html).toContain("Type de Situation:</span> SIT");
    expect(html).toContain("Situation avril");
    expect(html).not.toContain(">Item<");
  });

  it("prints RG source invoice columns and restitution total", () => {
    const inv = emptyInvoice("RG", "2026-05-01", "18");
    inv.clientName = "Client RG";
    inv.taxRate = 0;
    inv.retentionRate = 0.05;
    inv.status = "EMISE";
    inv.lines = [
      {
        id: "l1",
        lineNo: 1,
        itemCode: "",
        designation: "Restitution RG — Facture 12",
        unit: "",
        qty: 1,
        unitPriceHt: 0,
        posePriceHt: 0,
        sourceInvoiceRef: "12",
        sourceInvoiceId: "",
        sourceAmount: 50_000,
      },
    ];
    const html = buildSalInvoicePrintHtml(invoiceToPrintInput(inv));
    expect(html).toContain("Type de Situation:");
    expect(html).toContain("Type de Situation:</span> RG");
    expect(html).toContain("M. Facture");
    expect(html).toContain("R. Garantie");
    expect(html).toContain(">12<");
    expect(html).toContain(formatDa(2500));
  });

  it("splits a long invoice across pages with Reporter", () => {
    const inv = sampleFp();
    inv.lines = Array.from({ length: 16 }, (_, i) => ({
      id: `l${i + 1}`,
      lineNo: i + 1,
      itemCode: String(i + 1),
      designation: `Article ${i + 1}`,
      unit: "U",
      qty: 1,
      unitPriceHt: 100,
      posePriceHt: 0,
      sourceInvoiceRef: "",
      sourceInvoiceId: "",
      sourceAmount: 0,
    }));
    const input = invoiceToPrintInput(inv);
    const pages = paginateInvoiceLines(input.lines);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0]?.last).toBe(false);
    expect(pages.at(-1)?.last).toBe(true);
    const html = buildSalInvoicePrintHtml(input);
    expect(html).toContain("A reporter :");
    expect(html).toContain("Reporter :");
    expect(html).toContain(`1/${pages.length}`);
    expect(html).toContain("Article 16");
    expect(html).toContain("Net à Payer");
  });
});
