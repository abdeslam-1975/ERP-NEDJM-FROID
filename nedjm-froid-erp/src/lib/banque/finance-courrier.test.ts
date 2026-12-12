import { describe, expect, it } from "vitest";
import {
  financeCourrierSaveError,
  matchesFinanceCourrier,
  parseFinanceCourrierSource,
} from "@/lib/banque/finance-courrier";

const row = {
  direction: "OUT",
  source: "BANQUE",
  doc_date: "2026-12-12",
  affectation: "CLIENT",
  client_id: "11111111-1111-4111-8111-111111111111",
  ref_no: "001/NF-B-ADM-HMD/2026",
  subject: "Demande de relevé",
  tag: "Banque",
};

describe("finance courrier register", () => {
  it("keeps bank as the default source", () => {
    expect(parseFinanceCourrierSource("VENTES")).toBe("VENTES");
    expect(parseFinanceCourrierSource("other")).toBe("BANQUE");
  });

  it("filters by date, affectation, client, source, number and subject", () => {
    expect(matchesFinanceCourrier(row, { direction: "OUT", source: "BANQUE" })).toBe(true);
    expect(matchesFinanceCourrier(row, { source: "VENTES" })).toBe(false);
    expect(matchesFinanceCourrier(row, { dateFrom: "2026-12-01", dateTo: "2026-12-31" })).toBe(true);
    expect(matchesFinanceCourrier(row, { dateFrom: "2026-12-13" })).toBe(false);
    expect(matchesFinanceCourrier(row, { affectation: "cli" })).toBe(true);
    expect(matchesFinanceCourrier(row, { clientId: row.client_id })).toBe(true);
    expect(matchesFinanceCourrier(row, { clientId: "22222222-2222-4222-8222-222222222222" })).toBe(false);
    expect(matchesFinanceCourrier(row, { refNo: "NF-B-ADM" })).toBe(true);
    expect(matchesFinanceCourrier(row, { subject: "relevé" })).toBe(true);
    expect(matchesFinanceCourrier(row, { tag: "Client" })).toBe(false);
    expect(matchesFinanceCourrier(row, { direction: "IN" })).toBe(false);
  });

  it("requires a signed-letter body for outgoing and a scan for incoming", () => {
    const base = {
      direction: "OUT" as const,
      source: "BANQUE" as const,
      finalize: true,
      accountId: "acc",
      clientId: null,
      subject: "Objet",
      body: "Texte",
      place: "Hassi Messaoud",
      recipientTitle: "Monsieur le directeur de",
      recipientOrg: "La Banque",
      recipientCity: "Sétif",
      accountRef: "123",
      scanUrl: null,
    };
    expect(financeCourrierSaveError(base)).toBeNull();
    expect(financeCourrierSaveError({ ...base, accountId: null })).toBe("Banque obligatoire.");
    expect(
      financeCourrierSaveError({
        ...base,
        source: "VENTES",
        accountId: null,
        accountRef: "",
        clientId: null,
      }),
    ).toBe("Client obligatoire.");
    expect(
      financeCourrierSaveError({
        ...base,
        direction: "IN",
        scanUrl: null,
      }),
    ).toBe("Scan obligatoire pour le courrier entrant.");
    expect(financeCourrierSaveError({ ...base, finalize: false, subject: "" })).toBe("Objet obligatoire.");
  });
});
