import { describe, expect, it } from "vitest";
import {
  filterArchiveClients,
  filterArchiveInvoices,
  latestArchiveClients,
  sanitizeArchiveQuery,
  type SalArchiveInvoice,
} from "./archive";

function invoice(partial: Partial<SalArchiveInvoice>): SalArchiveInvoice {
  return {
    id: "inv-1",
    number: "12",
    issue_date: "2026-03-02",
    doc_kind: "P",
    status: "EMISE",
    client_id: "c1",
    client_name: "Sonatrach HMD",
    contract_ref: "BC-9",
    total_ht: 1000,
    net_payable: 900,
    fiscal_year: 2026,
    ...partial,
  };
}

describe("ventes archive helpers", () => {
  it("strips filter metacharacters from the archive search", () => {
    expect(sanitizeArchiveQuery("  12%,(Sonatrach)  ")).toBe("12 Sonatrach");
  });

  it("filters archived invoices by number, client, year and status", () => {
    const rows = [
      invoice({ id: "a", number: "12", client_name: "Sonatrach HMD" }),
      invoice({
        id: "b",
        number: "13",
        doc_kind: "RG",
        status: "ANNULEE",
        client_name: "Autre",
        fiscal_year: 2025,
      }),
    ];
    expect(
      filterArchiveInvoices(rows, { query: "sonatrach", kind: "P", year: "2026", status: "EMISE" }).map(
        (r) => r.id,
      ),
    ).toEqual(["a"]);
    expect(
      filterArchiveInvoices(rows, { query: "13", kind: "TOUS", year: "", status: "TOUS" }).map((r) => r.id),
    ).toEqual(["b"]);
  });

  it("keeps the latest invoice snapshot for each archived client", () => {
    const clients = latestArchiveClients([
      {
        id: "old",
        client_id: "c1",
        client_name: "Sonatrach",
        client_address: "Ancienne",
        client_nif: "111",
        client_article: "A1",
        client_rc: "RC1",
        client_phone: "01",
        number: "1",
        issue_date: "2026-01-10",
        created_at: "2026-01-10T00:00:00Z",
      },
      {
        id: "new",
        client_id: "c1",
        client_name: "Sonatrach HMD",
        client_address: "Nouvelle",
        client_nif: "222",
        client_article: "A2",
        client_rc: "RC2",
        client_phone: "02",
        number: "8",
        issue_date: "2026-04-01",
        created_at: "2026-04-01T00:00:00Z",
      },
      {
        id: "other",
        client_id: "c2",
        client_name: "Beta",
        client_address: null,
        client_nif: null,
        client_article: null,
        client_rc: null,
        client_phone: null,
        number: "3",
        issue_date: "2026-02-01",
        created_at: "2026-02-01T00:00:00Z",
      },
    ]);
    expect(clients.map((c) => c.client_id)).toEqual(["c2", "c1"]);
    expect(clients.find((c) => c.client_id === "c1")).toMatchObject({
      client_name: "Sonatrach HMD",
      client_address: "Nouvelle",
      client_nif: "222",
      last_invoice_number: "8",
    });
    expect(filterArchiveClients(clients, "222").map((c) => c.client_id)).toEqual(["c1"]);
  });
});
