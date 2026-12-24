import { describe, expect, it } from "vitest";
import { caisseOperationLocked, caisseValidationLabel, caisseValidationState } from "./validation";

describe("caisse double validation", () => {
  it("marks schema missing as off", () => {
    expect(caisseValidationState({ validationReady: false })).toBe("off");
    expect(caisseValidationLabel("off")).toBe("—");
  });

  it("requires gérant then super-admin", () => {
    expect(caisseValidationState({ validationReady: true })).toBe("pending_gerant");
    expect(
      caisseValidationState({
        validationReady: true,
        gerantValidatedAt: "2026-12-24T08:00:00Z",
        gerantValidatedBy: "u-gerant",
      }),
    ).toBe("pending_admin");
    expect(
      caisseValidationState({
        validationReady: true,
        gerantValidatedAt: "2026-12-24T08:00:00Z",
        adminValidatedAt: "2026-12-24T09:00:00Z",
      }),
    ).toBe("pending_gerant");
    expect(
      caisseValidationState({
        validationReady: true,
        gerantValidatedAt: "2026-12-24T08:00:00Z",
        gerantValidatedBy: "u-gerant",
        adminValidatedAt: "2026-12-24T09:00:00Z",
        adminValidatedBy: "u-admin",
      }),
    ).toBe("validated");
  });

  it("locks edit after gérant validation except for super-admin", () => {
    expect(
      caisseOperationLocked({
        validationReady: true,
        gerantValidatedAt: "2026-12-24T08:00:00Z",
        gerantValidatedBy: "u-gerant",
        isSuperAdmin: false,
      }),
    ).toBe(true);
    expect(
      caisseOperationLocked({
        validationReady: true,
        gerantValidatedAt: "2026-12-24T08:00:00Z",
        isSuperAdmin: false,
      }),
    ).toBe(false);
    expect(
      caisseOperationLocked({
        validationReady: true,
        gerantValidatedAt: "2026-12-24T08:00:00Z",
        gerantValidatedBy: "u-gerant",
        isSuperAdmin: true,
      }),
    ).toBe(false);
    expect(caisseOperationLocked({ validationReady: true, isSuperAdmin: false })).toBe(false);
  });
});
