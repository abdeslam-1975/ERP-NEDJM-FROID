import { describe, expect, it } from "vitest";
import { payslipPdfFilename } from "@/lib/hr/payslip-pdf";

describe("payslipPdfFilename", () => {
  it("names one payslip with matricule, period and name", () => {
    expect(
      payslipPdfFilename({
        matricule: "050/24",
        employeeName: "BENSAYAH LOTFI",
        year: 2026,
        month: 11,
      }),
    ).toBe("Bulletin_050-24_2026-11_BENSAYAH_LOTFI.pdf");
  });

  it("drops accents and groups several slips of the same month", () => {
    expect(
      payslipPdfFilename({ matricule: "001", employeeName: "Saïd Ali", year: 2026, month: 1 }),
    ).toBe("Bulletin_001_2026-01_Said_Ali.pdf");
    expect(
      payslipPdfFilename({ matricule: "", employeeName: "", year: 2026, month: 9, count: 3 }),
    ).toBe("Bulletins_2026-09_3.pdf");
  });
});
