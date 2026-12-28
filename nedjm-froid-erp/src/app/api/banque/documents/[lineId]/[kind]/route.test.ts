import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ url: "" }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user" } } }) },
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        is: () => query,
        maybeSingle: async () => ({
          data: table === "fin_bank_lines" ? { id: "line", bc_url: state.url } : null,
          error: null,
        }),
      };
      return query;
    },
    storage: {
      from: () => ({
        createSignedUrl: async () => ({ data: { signedUrl: "https://storage.test/signed" }, error: null }),
      }),
    },
  }),
}));

import { GET } from "./route";

const lineId = "11111111-1111-1111-1111-111111111111";

function open(url: string) {
  state.url = url;
  return GET(new NextRequest(`https://erp.test/api/banque/documents/${lineId}/bc`), {
    params: Promise.resolve({ lineId, kind: "bc" }),
  });
}

describe("banque document route", () => {
  beforeEach(() => {
    state.url = "";
  });

  it("refuses to redirect to an unlisted external host", async () => {
    const res = await open("https://example.com/login");
    expect(res.status).toBe(404);
    expect(res.headers.get("location")).toBeNull();
  });

  it("redirects archived Drive files to the canonical Drive address", async () => {
    const res = await open("https://drive.google.com/file/d/abcXYZ12345/view?usp=drivesdk");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://drive.google.com/file/d/abcXYZ12345/view");
  });

  it("keeps serving stored files through a signed URL", async () => {
    const res = await open("storage://banque-docs/a/uploads/b/bc.pdf");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://storage.test/signed");
  });
});
