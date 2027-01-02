import { describe, expect, it } from "vitest";
import type { SalesRegisterRow } from "./db-types";
import { filterRegisterRows, kindCounts, payStatusOf, sumKpis } from "./register";

function row(partial: Partial<SalesRegisterRow>): SalesRegisterRow {
  return {
    source: "SAL",
    id: "1",
    invoice_number: "1",
    issue_date: "2025-01-15",
    doc_kind: "P",
    status: "EMISE",
    client_id: null,
    client_name: "Client A",
    contract_id: null,
    contract_ref: "C-1",
    period_label: null,
    expected_bank_label: "BEA",
    total_ht: 1000,
    total_tva: 0,
    retention_amount: 100,
    stamp_amount: 0,
    net_payable: 900,
    paid_ttc: 0,
    due_ttc: 900,
    last_payment_date: null,
    exo_attestation_no: null,
    fiscal_year: 2025,
    created_at: "2025-01-15T00:00:00Z",
    ...partial,
  };
}

describe("ventes register helpers", () => {
  it("derives payment status", () => {
    expect(payStatusOf(row({ paid_ttc: 0, due_ttc: 900 }))).toBe("IMPAYE");
    expect(payStatusOf(row({ paid_ttc: 400, due_ttc: 500 }))).toBe("PARTIEL");
    expect(payStatusOf(row({ paid_ttc: 900, due_ttc: 0 }))).toBe("PAYE");
  });

  it("filters and aggregates", () => {
    const rows = [
      row({ id: "a", doc_kind: "P", paid_ttc: 0, due_ttc: 900 }),
      row({ id: "b", doc_kind: "F", invoice_number: "2", paid_ttc: 500, due_ttc: 0, net_payable: 500, total_ht: 500, retention_amount: 0 }),
    ];
    expect(filterRegisterRows(rows, { kind: "F", pay: "TOUS", dateFrom: "", dateTo: "", search: "" })).toHaveLength(1);
    expect(kindCounts(rows).P).toBe(1);
    expect(sumKpis(rows).ht).toBe(1500);
    expect(sumKpis(rows).paid).toBe(500);
    expect(sumKpis(rows).htPayees).toBe(500);
    expect(sumKpis(rows).htImpayees).toBe(1000);
    expect(sumKpis(rows).htPartielles).toBe(0);
  });

  it("splits recap HT by payment status and finds the exemption attestation", () => {
    const rows = [
      row({ id: "a", total_ht: 1000, paid_ttc: 900, due_ttc: 0, exo_attestation_no: "EXO-19" }),
      row({ id: "b", total_ht: 400, paid_ttc: 100, due_ttc: 800, net_payable: 900 }),
      row({ id: "c", total_ht: 250, paid_ttc: 0, due_ttc: 250, net_payable: 250 }),
      row({
        id: "d",
        status: "ANNULEE",
        total_ht: 90,
        paid_ttc: 0,
        due_ttc: 0,
        net_payable: 90,
      }),
    ];
    const totals = sumKpis(rows);
    expect(totals.htPayees).toBe(1000);
    expect(totals.htPartielles).toBe(400);
    expect(totals.htImpayees).toBe(250);
    expect(totals.ht).toBe(1650);
    expect(
      filterRegisterRows(rows, {
        kind: "TOUS",
        pay: "TOUS",
        dateFrom: "",
        dateTo: "",
        search: "exo-19",
      }).map((item) => item.id),
    ).toEqual(["a"]);
  });

  it("excludes cancelled invoices from recap totals", () => {
    const rows = [
      row({ id: "a", total_ht: 1000, paid_ttc: 0, due_ttc: 900 }),
      row({
        id: "b",
        status: "ANNULEE",
        total_ht: 400,
        net_payable: 400,
        paid_ttc: 0,
        due_ttc: 0,
      }),
    ];
    expect(sumKpis(rows).ht).toBe(1000);
    expect(sumKpis(rows).due).toBe(900);
  });
});
