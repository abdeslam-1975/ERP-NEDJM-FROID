import { describe, expect, it } from "vitest";
import {
  banqueApprovalRequired,
  banqueLinePosted,
  isBanqueApprovalAdmin,
} from "./approval";

describe("banque admin approval", () => {
  it("starts on 1 July 2027", () => {
    expect(banqueApprovalRequired("2027-06-30")).toBe(false);
    expect(banqueApprovalRequired("2027-07-01")).toBe(true);
  });

  it("accepts only the named approval admin", () => {
    expect(isBanqueApprovalAdmin("Abdeslam@nedjm-froid.com")).toBe(true);
    expect(isBanqueApprovalAdmin("sarra@nedjm-froid.com")).toBe(false);
  });

  it("posts only approved lines", () => {
    expect(banqueLinePosted("approved")).toBe(true);
    expect(banqueLinePosted("pending")).toBe(false);
    expect(banqueLinePosted(undefined)).toBe(true);
  });
});
