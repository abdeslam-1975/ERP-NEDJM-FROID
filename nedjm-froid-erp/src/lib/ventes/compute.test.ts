import { describe, expect, it } from "vitest";
import { computeInvoiceTotals, computeLineHt } from "./compute";

describe("ventes compute", () => {
  it("computes P / FP / SIT lines", () => {
    expect(computeLineHt("P", { designation: "a", qty: 2, unit_price_ht: 100, pose_price_ht: 0 })).toBe(200);
    expect(
      computeLineHt("FP", { designation: "a", qty: 2, unit_price_ht: 100, pose_price_ht: 50 }),
    ).toBe(300);
    expect(
      computeLineHt("SIT", { designation: "a", qty: 0, unit_price_ht: 1500, pose_price_ht: 0 }),
    ).toBe(1500);
  });

  it("applies TVA and retention", () => {
    const totals = computeInvoiceTotals({
      doc_kind: "F",
      tax_rate: 0.19,
      retention_rate: 0.1,
      stamp_amount: 0,
      lines: [{ designation: "x", qty: 1, unit_price_ht: 1000, pose_price_ht: 0 }],
    });
    expect(totals.total_ht).toBe(1000);
    expect(totals.total_tva).toBe(190);
    expect(totals.retention_amount).toBe(119);
    expect(totals.net_payable).toBe(1071);
  });

  it("releases RG as source amount times restitution rate", () => {
    expect(
      computeLineHt(
        "RG",
        { designation: "RG", qty: 1, unit_price_ht: 0, pose_price_ht: 0, source_amount: 50_000 },
        0.05,
      ),
    ).toBe(2500);
    const totals = computeInvoiceTotals({
      doc_kind: "RG",
      tax_rate: 0,
      retention_rate: 0.05,
      stamp_amount: 0,
      lines: [
        { designation: "a", qty: 1, unit_price_ht: 0, pose_price_ht: 0, source_amount: 50_000 },
        { designation: "b", qty: 1, unit_price_ht: 0, pose_price_ht: 0, source_amount: 1_125_000 },
      ],
    });
    expect(totals.total_ht).toBe(58_750);
    expect(totals.retention_amount).toBe(0);
    expect(totals.net_payable).toBe(58_750);
  });
});
