import { describe, expect, it } from "vitest";
import { composeDayMonthYear, dayFirstToIso, isoToDayFirst, maskDayFirst, typedDigits } from "@/lib/hr/day-first-date";

describe("day first dates", () => {
  it("shows a stored date as day, month, then year", () => {
    expect(isoToDayFirst("2024-12-01")).toBe("01/12/2024");
    expect(isoToDayFirst("")).toBe("");
  });

  it("inserts the slashes while the day is typed first", () => {
    expect(maskDayFirst("1")).toBe("1");
    expect(maskDayFirst("0112")).toBe("01/12");
    expect(maskDayFirst("01/12/2024")).toBe("01/12/2024");
    expect(maskDayFirst("01-12-2024")).toBe("01/12/2024");
    expect(maskDayFirst("&é")).toBe("12");
    expect(maskDayFirst("-")).toBe("6");
    expect(maskDayFirst("٠٥/١٢/٢٠٢٦")).toBe("05/12/2026");
  });

  it("reads a day, then a month, then a year from separate boxes", () => {
    expect(typedDigits("à(", 2)).toBe("05");
    expect(typedDigits("05/12/2026", 8)).toBe("05122026");
    expect(composeDayMonthYear("5", "12", "2026")).toBe("2026-12-05");
    expect(composeDayMonthYear("15", "1", "26")).toBe("2026-01-15");
    expect(composeDayMonthYear("32", "12", "2026")).toBeNull();
  });

  it("reads the day before the month", () => {
    expect(dayFirstToIso("01/12/2024")).toBe("2024-12-01");
    expect(dayFirstToIso("12/01/2024")).toBe("2024-01-12");
    expect(dayFirstToIso("31/02/2024")).toBeNull();
  });
});
