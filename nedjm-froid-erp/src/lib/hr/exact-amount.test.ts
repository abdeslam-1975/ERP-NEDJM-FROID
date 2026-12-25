import { describe, expect, it } from "vitest";
import { exactAmount, formatExactAmount, formatExactDailyRate } from "@/lib/hr/exact-amount";

describe("exact payslip amounts", () => {
  it("keeps a contribution that binary floats would nudge off the centime", () => {
    expect(exactAmount(26445 * 0.09)).toBe(2380.05);
    expect(formatExactAmount(26445 * 0.09)).toBe("2 380,05");
    expect(formatExactAmount(26445 * 0.005)).toBe("132,225");
    expect(formatExactAmount(26445 * 0.255)).toBe("6 743,475");
  });

  it("prints a daily rate and a partial month as fractions when the division does not terminate", () => {
    expect(formatExactDailyRate(20500, 31)).toBe("20 500 / 31");
    expect(formatExactDailyRate(935.05, 31)).toBe("935,05 / 31");
    expect(formatExactAmount(5000 * 20 / 31)).toBe("100 000 / 31");
    expect(formatExactAmount(21000)).toBe("21 000,00");
  });
});
