import { describe, expect, it } from "vitest";
import {
  banqueActionStillOpen,
  banqueDeleteGranted,
  isOpDateAllowedForCreate,
  resolveBanqueLineActions,
} from "./action-policy";

describe("banque action time policy", () => {
  const policy = {
    user_id: "u1",
    can_edit: true,
    can_delete: true,
    window_value: 48,
    window_unit: "hour" as const,
    active: true,
    create_backdate_value: 48,
    create_backdate_unit: "hour" as const,
    all_banks: false,
  };

  it("keeps action open inside the window", () => {
    const created = new Date("2026-11-28T10:00:00.000Z").toISOString();
    const now = new Date("2026-11-28T20:00:00.000Z").getTime();
    expect(banqueActionStillOpen(created, policy, now)).toBe(true);
  });

  it("closes action after the window", () => {
    const created = new Date("2026-11-26T10:00:00.000Z").toISOString();
    const now = new Date("2026-11-28T20:00:00.000Z").getTime();
    expect(banqueActionStillOpen(created, policy, now)).toBe(false);
  });

  it("admin bypasses window", () => {
    const actions = resolveBanqueLineActions({
      isActionAdmin: true,
      canUpdate: true,
      canDelete: true,
      policy,
      createdAt: "2020-01-01T00:00:00.000Z",
      reconciled: false,
    });
    expect(actions).toEqual({ can_edit_action: true, can_delete_action: true });
  });

  it("hides actions when reconciled", () => {
    const actions = resolveBanqueLineActions({
      isActionAdmin: false,
      canUpdate: true,
      canDelete: true,
      policy,
      createdAt: new Date().toISOString(),
      reconciled: true,
    });
    expect(actions).toEqual({ can_edit_action: false, can_delete_action: false });
  });

  it("honors a Banque delete grant without the role delete right", () => {
    expect(banqueDeleteGranted(false, policy)).toBe(true);
    expect(banqueDeleteGranted(false, { ...policy, can_delete: false })).toBe(false);
    expect(banqueDeleteGranted(true, null)).toBe(true);
    const actions = resolveBanqueLineActions({
      isActionAdmin: false,
      canUpdate: true,
      canDelete: banqueDeleteGranted(false, policy),
      policy,
      createdAt: new Date().toISOString(),
      reconciled: false,
    });
    expect(actions).toEqual({ can_edit_action: true, can_delete_action: true });
  });

  it("rejects create op_date older than backdate window", () => {
    const now = new Date("2026-11-29T12:00:00.000Z").getTime();
    expect(
      isOpDateAllowedForCreate("2026-11-29", policy, false, "2026-11-29", now),
    ).toBe(true);
    expect(
      isOpDateAllowedForCreate("2026-11-20", policy, false, "2026-11-29", now),
    ).toBe(false);
    expect(
      isOpDateAllowedForCreate("2026-11-20", policy, true, "2026-11-29", now),
    ).toBe(true);
  });
});
