import { describe, expect, it } from "vitest";
import { planPrincipalClose } from "@/lib/hr/principal-contract";
import { eligibleEmployeeIds, employeeCoverNote, lotCrew, lotHeadcount, lotKindRank, lotOutcomeLine, lotPeriods, lotSpan, pickRenewalSource, renewalPlan, suggestContractDates } from "@/lib/hr/document-lot";

const open = {
  id: "old",
  start_date: "2026-01-01",
  end_date: "2026-08-31" as string | null,
  status: "ACTIVE",
  affectation_principale: true,
};

describe("renewal plan", () => {
  it("keeps the end date of a contract that is about to end and only marks it closed", () => {
    const plan = renewalPlan(open, "2026-09-01");
    expect(plan).toEqual({ ok: true, close: { id: "old", end_date: "2026-08-31", keptEnd: true } });
    if (!plan.ok || !plan.close) return;
    const after = planPrincipalClose(
      [{ id: open.id, start_date: open.start_date, end_date: plan.close.end_date, status: "ENDED" }],
      { start_date: "2026-09-01", end_date: null, status: "ACTIVE" },
    );
    expect(after).toEqual({ ok: true, close: [] });
  });

  it("closes an open-ended contract the day before the new start", () => {
    const plan = renewalPlan({ ...open, end_date: null }, "2026-09-01");
    expect(plan).toEqual({ ok: true, close: { id: "old", end_date: "2026-08-31", keptEnd: false } });
  });

  it("refuses a start that falls on or before the current end", () => {
    const plan = renewalPlan(open, "2026-08-31");
    expect(plan.ok).toBe(false);
  });

  it("leaves an already ended contract untouched", () => {
    expect(renewalPlan({ ...open, status: "ENDED" }, "2026-09-01")).toEqual({ ok: true, close: null });
  });

  it("suggests the day after the current end", () => {
    expect(suggestContractDates(open, "2026-08-01")).toEqual({ start_date: "2026-09-01", end_date: "" });
    expect(suggestContractDates({ ...open, end_date: null }, "2026-10-01").start_date).toBe("2026-10-01");
  });

  it("picks the open principal over an older ended one", () => {
    const chosen = pickRenewalSource([
      { ...open, id: "ended", status: "ENDED", start_date: "2024-01-01" },
      { ...open, id: "current", start_date: "2026-01-01" },
      { ...open, id: "side", affectation_principale: false, start_date: "2026-06-01" },
    ]);
    expect(chosen?.id).toBe("current");
  });

  it("offers a mission only to workers whose open contract covers the period", () => {
    const people = [
      { id: "covered", fiche: true },
      { id: "other-dates", fiche: true },
      { id: "ended", fiche: true },
      { id: "none", fiche: true },
    ];
    const contracts = [
      { ...open, id: "c1", employee_id: "covered", end_date: null },
      { ...open, id: "c2", employee_id: "other-dates", start_date: "2026-01-01", end_date: "2026-03-31" },
      { ...open, id: "c3", employee_id: "ended", status: "ENDED", end_date: "2026-12-31" },
    ];
    expect([...eligibleEmployeeIds("mission", people, contracts)]).toEqual(["covered", "other-dates"]);
    expect([...eligibleEmployeeIds("mission", people, contracts, { start: "2026-09-01", end: "2026-09-05" })]).toEqual(["covered"]);
    expect([...eligibleEmployeeIds("conge", people, contracts, { start: "2026-02-01", end: "2026-02-10" })]).toEqual([
      "covered",
      "other-dates",
    ]);
  });

  it("offers a renewal only when a fiche and a principal contract exist", () => {
    const people = [
      { id: "ready", fiche: true },
      { id: "no-fiche", fiche: false },
      { id: "side", fiche: true },
    ];
    const contracts = [
      { ...open, id: "c1", employee_id: "ready" },
      { ...open, id: "c2", employee_id: "no-fiche" },
      { ...open, id: "c3", employee_id: "side", affectation_principale: false },
    ];
    expect([...eligibleEmployeeIds("contrat", people, contracts)]).toEqual(["ready"]);
  });

  it("gives one copy of a mission or a leave to each chosen worker", () => {
    expect(lotHeadcount("contrat", 4)).toBe(1);
    expect(lotHeadcount("mission", 4)).toBe(4);
    expect(lotHeadcount("conge", 40)).toBe(12);
    expect(lotCrew("mission", "a", undefined, 3)).toEqual(["a"]);
    expect(lotCrew("mission", "a", ["a", "b", "a", "c"], 2)).toEqual(["a", "b"]);
    expect(lotCrew("mission", "a", [], 3)).toEqual([]);
    expect(lotCrew("contrat", "a", ["a", "b"], 4)).toEqual(["a"]);
  });

  it("can repeat the worker across several periods instead of repeating the period across workers", () => {
    expect(lotSpan("mission", 3, "periods")).toBe("periods");
    expect(lotSpan("mission", 1, "periods")).toBe("workers");
    expect(lotCrew("mission", "a", ["a", "b"], 3, "periods")).toEqual(["a"]);
    expect(
      lotPeriods("mission", 3, "periods", { start: "2025-03-08", end: "2025-04-07" }, undefined),
    ).toEqual([
      { start: "2025-03-08", end: "2025-04-07" },
      { start: "", end: "" },
      { start: "", end: "" },
    ]);
    expect(lotPeriods("mission", 3, "workers", { start: "2025-03-08", end: "2025-04-07" }, undefined)).toEqual([
      { start: "2025-03-08", end: "2025-04-07" },
    ]);
  });

  it("establishes contracts before missions and leaves", () => {
    expect(lotKindRank("contrat")).toBeLessThan(lotKindRank("mission"));
    expect(lotKindRank("mission")).toBeLessThan(lotKindRank("conge"));
  });

  it("names the period a contract does not cover", () => {
    const yahia = { id: "yahia", employee_id: "yahia", start_date: "2024-12-13", end_date: "2025-12-12", status: "ACTIVE", affectation_principale: true };
    const boukraba = { id: "boukraba", employee_id: "boukraba", start_date: "2025-01-24", end_date: "2026-01-23", status: "ACTIVE", affectation_principale: true };
    const people = [
      { id: "yahia", fiche: true },
      { id: "boukraba", fiche: true },
    ];
    const contracts = [yahia, boukraba];
    expect(employeeCoverNote("mission", people[0], contracts, [{ start: "2025-10-22", end: "2025-10-22" }])).toBeNull();
    expect(employeeCoverNote("mission", people[0], contracts, [{ start: "2026-01-02", end: "2026-01-02" }])).toContain("02/01/2026");
    expect(employeeCoverNote("mission", people[1], contracts, [
      { start: "2025-10-22", end: "2025-10-22" },
      { start: "2026-01-02", end: "2026-01-02" },
    ])).toBeNull();
  });

  it("keeps a saved document readable and hides a duplicate-archive error", () => {
    expect(lotOutcomeLine("Ordre 000002/26 enregistré.", true)).toEqual({
      title: "Ordre 000002/26 enregistré",
      detail: null,
      tone: "success",
    });
    const duplicate = lotOutcomeLine(
      `Ordre 033317/26 enregistré. Archive non créée : duplicate key value violates unique constraint "hr_employee_files_one_type_idx"`,
      true,
    );
    expect(duplicate.tone).toBe("warning");
    expect(duplicate.title).toBe("Ordre 033317/26 enregistré");
    expect(duplicate.detail).toContain("existe déjà");
    expect(duplicate.detail).not.toContain("hr_employee_files");
  });

  it("keeps a plain refusal and shortens a technical one", () => {
    expect(lotOutcomeLine("Solde insuffisant (2 j disponibles pour 5 j).", false).detail).toContain("Solde insuffisant");
    expect(lotOutcomeLine('duplicate key value violates unique constraint "hr_x"', false).detail).toBe(
      "Ce document n'a pas pu être enregistré.",
    );
  });
});
