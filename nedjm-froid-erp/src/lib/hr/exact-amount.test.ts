import { describe, expect, it } from "vitest";
import { exactAmount, formatExactAmount, formatExactDailyRate } from "@/lib/hr/exact-amount";

describe("exact payslip amounts", () => {
  it("keeps a contribution that binary floats would nudge off the centime", () => {
    expect(exactAmount(26445 * 0.09)).toBe(2380.05);
    expect(formatExactAmount(26445 * 0.09)).toBe("2 380,05");
    expect(formatExactAmount(26445 * 0.005)).toBe("132,225");
    expect(formatExactAmount(26445 * 0.255)).toBe("6 743,475");
  });

  it("cuts a non-terminating division to two decimals without rounding up", () => {
    expect(formatExactDailyRate(20500, 31)).toBe("661,29");
    expect(formatExactDailyRate(935.05, 31)).toBe("30,16");
    expect(formatExactDailyRate(40000, 30)).toBe("1 333,33");
    expect(formatExactAmount(5000 * 20 / 31)).toBe("3 225,80");
    expect(formatExactAmount(2463.85 * 3 / 31)).toBe("238,43");
    expect(formatExactAmount(8469.01225806454)).toBe("8 469,01");
    expect(formatExactAmount(21000)).toBe("21 000,00");
  });
});
