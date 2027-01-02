import { afterEach, describe, expect, it } from "vitest";
import {
  IMPERSONATION_COOKIE,
  readImpersonation,
  readSealedImpersonation,
  sealImpersonation,
  splitImpersonationCookie,
  unsealImpersonation,
  type ImpersonationPayload,
} from "@/lib/auth/impersonation-cookie";

const payload: ImpersonationPayload = {
  v: 1,
  adminId: "11111111-1111-4111-8111-111111111111",
  adminName: "Admin",
  adminEmail: "admin@example.com",
  targetId: "22222222-2222-4222-8222-222222222222",
  targetName: "Compte test",
  targetEmail: "compte@example.com",
  accessToken: "access-token",
  refreshToken: "refresh-token",
  activeSiteId: null,
  startedAt: 1,
};

afterEach(() => {
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

describe("impersonation cookie", () => {
  it("round-trips a sealed session and rejects a tampered value", () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
    const sealed = sealImpersonation(payload);
    expect(sealed).toMatch(/^v1\./);
    expect(unsealImpersonation(sealed)).toEqual(payload);
    expect(unsealImpersonation(`${sealed}x`)).toBeNull();
    expect(unsealImpersonation("v1.not-valid")).toBeNull();
  });

  it("reassembles chunked cookies", () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
    const sealed = sealImpersonation({ ...payload, accessToken: "a".repeat(4000) });
    expect(sealed).toBeTruthy();
    const parts = splitImpersonationCookie(sealed!);
    expect(parts.length).toBeGreaterThan(1);
    const store = new Map(parts.map((part) => [part.name, part.value]));
    const reader = { get: (name: string) => (store.has(name) ? { value: store.get(name)! } : undefined) };
    expect(readSealedImpersonation(reader)).toBe(sealed);
    expect(readImpersonation(reader)?.accessToken).toHaveLength(4000);
    expect(store.has(IMPERSONATION_COOKIE)).toBe(false);
  });
});
