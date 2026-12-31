import { describe, expect, it } from "vitest";
import { buildPrincipaleLedger, principaleView, type PrincipaleMovement } from "./principale";

const january: PrincipaleMovement[] = [
  { id: "a", op: 2, date: "2026-01-01", kind: "ALIMENTATION", buyer: "Caisse Principale", affectation: "CAISSE CENTRALE", amount: 607823.6 },
  { id: "b", op: 1, date: "2026-01-01", kind: "AVANCE", buyer: "S.TOUZARI", affectation: "AVANCE CAISSE", amount: 345937.05 },
  { id: "c", op: 12, date: "2026-01-01", kind: "AVANCE", buyer: "Y.BERRAG", affectation: "AVANCE CAISSE", amount: 261886.55 },
  { id: "d", op: 20, date: "2026-01-17", kind: "AVANCE", buyer: "A.BAKHOUCHE", affectation: "TRANSFERT ACHETEUR", amount: 50000 },
  { id: "e", op: 30, date: "2026-02-02", kind: "AVANCE", buyer: "S.TOUZARI", affectation: "AVANCE CAISSE", amount: 100000 },
];

describe("journal caisse principale", () => {
  it("classe crédit et débit, ignore les transferts entre acheteurs, et suit le solde", () => {
    const ledger = buildPrincipaleLedger(january);
    expect(ledger.map((line) => line.op)).toEqual([1, 2, 12, 30]);
    expect(ledger[0]).toMatchObject({
      n: 1,
      debit: 345937.05,
      credit: null,
      designation: "ALIMENTATION DE CAISSE DE S.TOUZARI PAR CAISSE PRINCIPALE",
      solde: -345937.05,
    });
    expect(ledger[1]).toMatchObject({
      credit: 607823.6,
      debit: null,
      designation: "ALIMENTATION DE LA CAISSE PRINCIPALE",
      solde: 261886.55,
    });
    expect(ledger[2].solde).toBe(0);
    expect(ledger[3].solde).toBe(-100000);
  });

  it("reprend le solde de fin du mois précédent comme ouverture", () => {
    const ledger = buildPrincipaleLedger(january);
    const januaryView = principaleView(ledger, "JANVIER 2026");
    expect(januaryView.opening).toBe(0);
    expect(januaryView.credit).toBe(607823.6);
    expect(januaryView.debit).toBe(607823.6);
    expect(januaryView.closing).toBe(0);
    expect(januaryView.rows).toHaveLength(3);

    const february = principaleView(ledger, "FÉVRIER 2026");
    expect(february.opening).toBe(0);
    expect(february.debit).toBe(100000);
    expect(february.closing).toBe(-100000);
    expect(february.rows[0].n).toBe(4);
  });
});
