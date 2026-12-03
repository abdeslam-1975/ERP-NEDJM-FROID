import { describe, expect, it } from "vitest";
import { contractDigestText, selectEndingContracts } from "@/lib/hr/contract-digest";

describe("contract digest", () => {
  const today = "2026-12-01";
  const rows = [
    { name: "A", site: "Site", status: "ACTIVE", endDate: "2026-12-01" },
    { name: "B", site: "Site", status: "ACTIVE", endDate: "2026-12-08" },
    { name: "C", site: "Site", status: "ACTIVE", endDate: "2026-12-31" },
    { name: "D", site: "Site", status: "ACTIVE", endDate: "2027-01-15" },
    { name: "E", site: "Site", status: "ACTIVE", endDate: null },
    { name: "F", site: "Site", status: "ENDED", endDate: "2026-12-05" },
  ];

  it("keeps active contracts ending within 30 days", () => {
    const selected = selectEndingContracts(rows, today);
    expect(selected.map((row) => row.name)).toEqual(["A", "B", "C"]);
    expect(selected[0].days).toBe(0);
    expect(selected[1].days).toBe(7);
    const mail = contractDigestText(selected, today);
    expect(mail?.subject).toContain("3");
    expect(mail?.text).toContain("aujourd'hui");
    expect(mail?.text).toContain("dans 7 jours");
  });

  it("sends nothing when the list is empty", () => {
    expect(contractDigestText([], today)).toBeNull();
  });
});
