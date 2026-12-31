import { describe, expect, it } from "vitest";
import { invoiceNumberValue, nextSalInvoiceNumber } from "./invoice-number";

describe("nextSalInvoiceNumber", () => {
  it("starts at 1 when the year has no invoices", () => {
    expect(nextSalInvoiceNumber([])).toBe("1");
  });

  it("continues after the highest number, including padded and cancelled numbers", () => {
    expect(nextSalInvoiceNumber(["2", "061", "10"])).toBe("62");
  });

  it("ignores blanks and text without a trailing number", () => {
    expect(invoiceNumberValue("")).toBeNull();
    expect(invoiceNumberValue("BROUILLON")).toBeNull();
    expect(nextSalInvoiceNumber(["", "BC-14", "note"])).toBe("15");
  });
});
