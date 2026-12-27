import { describe, expect, it } from "vitest";
import { assignmentsRequireMfa, roleRequiresMfa } from "./mfa";

describe("MFA roles", () => {
  it("requires TOTP for the four privileged roles", () => {
    expect(roleRequiresMfa("SUPER_ADMIN")).toBe(true);
    expect(roleRequiresMfa("ADMIN_RH")).toBe(true);
    expect(roleRequiresMfa("ADMIN_FINANCE")).toBe(true);
    expect(roleRequiresMfa("GERANT")).toBe(true);
    expect(roleRequiresMfa("READ_ONLY")).toBe(false);
    expect(roleRequiresMfa("CHEF_CHANTIER")).toBe(false);
  });

  it("reads the role embedded by PostgREST", () => {
    expect(assignmentsRequireMfa([{ role: { code: "GERANT" } }])).toBe(true);
    expect(assignmentsRequireMfa([{ role: [{ code: "READ_ONLY" }] }])).toBe(false);
  });
});
