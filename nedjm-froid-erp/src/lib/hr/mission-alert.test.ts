import { describe, expect, it } from "vitest";
import { missionAlertText, missionDeviations } from "@/lib/hr/mission-alert";

describe("mission deviations", () => {
  const previous = [
    { employeeId: "e1", workDate: "2026-12-01", correspondenceNumber: "OM-1" },
    { employeeId: "e1", workDate: "2026-12-02", correspondenceNumber: "OM-1" },
    { employeeId: "e1", workDate: "2026-12-03", correspondenceNumber: "OM-1" },
  ];

  it("ignores a day that stays MS", () => {
    const found = missionDeviations(previous, [
      { employeeId: "e1", workDate: "2026-12-01", legendCode: "MS" },
      { employeeId: "e1", workDate: "2026-12-02", legendCode: "ms" },
      { employeeId: "e1", workDate: "2026-12-03", legendCode: "MS" },
    ]);
    expect(found).toEqual([]);
  });

  it("reports an erased day and a replaced day in one group", () => {
    const found = missionDeviations(previous, [
      { employeeId: "e1", workDate: "2026-12-01", legendCode: "MS" },
      { employeeId: "e1", workDate: "2026-12-03", legendCode: "AN" },
    ]);
    expect(found).toEqual([
      {
        employeeId: "e1",
        correspondenceNumber: "OM-1",
        changes: [
          { date: "2026-12-02", next: null },
          { date: "2026-12-03", next: "AN" },
        ],
      },
    ]);
    const mail = missionAlertText({
      name: "TAHRI Chahinaz",
      matricule: "12",
      site: "El Gassi",
      correspondenceNumber: "OM-1",
      changes: found[0].changes,
    });
    expect(mail.subject).toContain("TAHRI Chahinaz");
    expect(mail.text).toContain("2026-12-02 → effacé");
    expect(mail.text).toContain("2026-12-03 → AN");
    expect(mail.text).toContain("OM-1");
  });
});
