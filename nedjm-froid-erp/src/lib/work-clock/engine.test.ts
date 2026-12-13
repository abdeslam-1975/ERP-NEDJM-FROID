import { describe, expect, it } from "vitest";
import {
  WORK_CLOCK_IDLE_MS,
  createWorkClock,
  formatChronometer,
  isWorkClockActive,
  moduleFromPath,
  noteWorkInteraction,
  parseWorkClockReport,
  setWorkClockModule,
  takePendingSeconds,
  tickWorkClock,
} from "@/lib/work-clock/engine";

const visible = { visible: true, focused: true };

describe("work clock engine", () => {
  it("does not count time before the first interaction", () => {
    let state = createWorkClock("rh");
    state = tickWorkClock(state, 1_000, visible);
    state = tickWorkClock(state, 2_000, visible);
    expect(state.activeMs).toBe(0);
    expect(state.running).toBe(false);
  });

  it("counts active use and pauses after idle time", () => {
    let state = createWorkClock("caisse");
    state = noteWorkInteraction(state, 0);
    state = tickWorkClock(state, 0, visible);
    state = tickWorkClock(state, 1_000, visible);
    state = tickWorkClock(state, 2_000, visible);
    expect(state.activeMs).toBe(2_000);
    expect(state.running).toBe(true);

    const idleAt = 2_000 + WORK_CLOCK_IDLE_MS;
    state = tickWorkClock(state, idleAt, visible);
    expect(state.running).toBe(false);
    const frozen = state.activeMs;
    state = tickWorkClock(state, idleAt + 1_000, visible);
    state = tickWorkClock(state, idleAt + 60_000, visible);
    expect(state.activeMs).toBe(frozen);
  });

  it("stops while the tab is hidden or the window is unfocused", () => {
    let state = createWorkClock("finance");
    state = noteWorkInteraction(state, 0);
    state = tickWorkClock(state, 0, visible);
    state = tickWorkClock(state, 1_000, { visible: false, focused: true });
    expect(state.activeMs).toBe(0);
    state = tickWorkClock(state, 2_000, { visible: true, focused: false });
    expect(state.activeMs).toBe(0);
    expect(isWorkClockActive(state, 2_000, { visible: true, focused: false })).toBe(false);
  });

  it("ignores a long gap such as a sleeping computer", () => {
    let state = createWorkClock("ventes");
    state = noteWorkInteraction(state, 0);
    state = tickWorkClock(state, 0, visible);
    state = tickWorkClock(state, 1_000, visible);
    state = noteWorkInteraction(state, 120_000);
    state = tickWorkClock(state, 120_000, visible);
    expect(state.activeMs).toBe(1_000);
  });

  it("resumes after a new interaction and attributes time to the current module", () => {
    let state = createWorkClock("rh");
    state = noteWorkInteraction(state, 0);
    state = tickWorkClock(state, 0, visible);
    state = tickWorkClock(state, 1_000, visible);
    state = setWorkClockModule(state, "achats");
    state = noteWorkInteraction(state, 1_500);
    state = tickWorkClock(state, 2_000, visible);
    const taken = takePendingSeconds(state);
    expect(taken.slices).toEqual([
      { module: "rh", seconds: 1 },
      { module: "achats", seconds: 1 },
    ]);
  });

  it("maps application paths to modules", () => {
    expect(moduleFromPath("/")).toBe("accueil");
    expect(moduleFromPath("/rh/employes")).toBe("rh");
    expect(moduleFromPath("/finance/activite")).toBe("finance");
    expect(moduleFromPath("/caisse")).toBe("caisse");
    expect(moduleFromPath("/ventes/bons-de-commande")).toBe("ventes");
    expect(moduleFromPath("/achats")).toBe("achats");
    expect(moduleFromPath("/administration/chronometre")).toBe("administration");
  });

  it("formats the chronometer display", () => {
    expect(formatChronometer(0)).toBe("00:00:00");
    expect(formatChronometer(75)).toBe("00:01:15");
    expect(formatChronometer(3661)).toBe("01:01:01");
  });

  it("parses a daily report", () => {
    const parsed = parseWorkClockReport({
      work_date: "2026-12-13",
      scope: "all",
      users: [
        {
          user_id: "u1",
          name: "Employé",
          email: "e@example.com",
          active_seconds: 120,
          working_now: true,
          modules: [{ module: "rh", seconds: 120 }],
        },
      ],
    });
    expect(parsed?.users[0]?.active_seconds).toBe(120);
    expect(parsed?.scope).toBe("all");
  });
});
