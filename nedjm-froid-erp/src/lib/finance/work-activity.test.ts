import { describe, expect, it } from "vitest";
import {
  formatDurationSeconds,
  isFinanceWorkModule,
  parseFinanceWorkDailyReport,
} from "@/lib/finance/work-activity";

describe("finance work activity helpers", () => {
  it("accepts known modules only", () => {
    expect(isFinanceWorkModule("banque")).toBe(true);
    expect(isFinanceWorkModule("caisse")).toBe(true);
    expect(isFinanceWorkModule("rh")).toBe(false);
  });

  it("formats durations", () => {
    expect(formatDurationSeconds(0)).toBe("0 s");
    expect(formatDurationSeconds(75)).toBe("1 min 15 s");
    expect(formatDurationSeconds(3661)).toBe("1 h 01 min");
  });

  it("parses a daily report payload", () => {
    const parsed = parseFinanceWorkDailyReport({
      work_date: "2026-12-02",
      timezone: "Africa/Algiers",
      generated_at: "2026-12-02T22:00:00.000Z",
      users: [
        {
          user_id: "u1",
          name: "A.BAKHOUCHE",
          email: "a@example.com",
          last_login_at: "2026-12-02T08:00:00.000Z",
          first_activity_at: "2026-12-02T08:05:00.000Z",
          last_activity_at: "2026-12-02T12:00:00.000Z",
          total_seconds: 7200,
          modules: [
            {
              module: "banque",
              seconds: 5400,
              first_start: "2026-12-02T08:05:00.000Z",
              last_activity: "2026-12-02T11:00:00.000Z",
            },
            {
              module: "caisse",
              seconds: 1800,
              first_start: "2026-12-02T11:05:00.000Z",
              last_activity: "2026-12-02T12:00:00.000Z",
            },
          ],
        },
      ],
    });
    expect(parsed?.work_date).toBe("2026-12-02");
    expect(parsed?.users).toHaveLength(1);
    expect(parsed?.users[0]?.modules.map((m) => m.module)).toEqual(["banque", "caisse"]);
    expect(parsed?.users[0]?.total_seconds).toBe(7200);
  });
});
