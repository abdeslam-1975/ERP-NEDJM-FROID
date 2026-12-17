import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseFake } from "@/test/supabase-fake";

const h = vi.hoisted(() => ({
  fake: null as null | ReturnType<typeof import("@/test/supabase-fake").createSupabaseFake>,
}));

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => h.fake!.client }));
vi.mock("@/lib/actions/hr-salary", () => ({ replaceContractSalaryLines: async () => ({ ok: true, data: undefined }) }));
vi.mock("@/lib/hr/payroll-input-signal", () => ({
  signalPayrollInputChange: async () => ({ ok: true, data: { flagged_runs: 0, generation_decision: null } }),
}));

import { deleteHrContract, renewHrContract, upsertHrContract } from "./hr-contracts";

const ID = "33333333-3333-4333-8333-333333333333";
const AGENCY = "11111111-1111-4111-8111-111111111111";
const PREVIOUS = "77777777-7777-4777-8777-777777777777";

const base = {
  employee_id: "44444444-4444-4444-8444-444444444444",
  site_id: "55555555-5555-4555-8555-555555555555",
  activity_code_id: "66666666-6666-4666-8666-666666666666",
  affectation_principale: false,
  salaire_base_monthly: 0,
  salaire_net_ref_monthly: 0,
  start_date: "2026-09-01",
  status: "ACTIVE",
};

type SaveArgs = { p_close: { id: string; end_date: string }[]; p_id: string | null; p_payload: Record<string, unknown> };
const saveArgs = () => h.fake!.rpcs.find((r) => r.fn === "hr_contract_save")?.args as SaveArgs;

const fiche = { data: { fiche_done_at: "2026-01-01T00:00:00Z" }, error: null };

function queryResult(q: { table: string }, otherwise: { data: unknown; error: null }) {
  if (q.table === "hr_employees") return fiche;
  if (q.table === "ref_sites") return { data: { activity_code_id: base.activity_code_id }, error: null };
  return otherwise;
}

beforeEach(() => {
  h.fake = createSupabaseFake({
    onQuery: (q) => queryResult(q, { data: [], error: null }),
    onRpc: () => ({ data: ID, error: null }),
  });
});

describe("upsertHrContract — interim", () => {
  it("requires an agency for INTERIM contracts", async () => {
    const r = await upsertHrContract({ ...base, contract_type_code: "INTERIM", agency_id: "" });
    expect(r).toEqual({ ok: false, error: "Contrat d'intérim : choisissez l'agence." });
    expect(h.fake!.rpcs).toHaveLength(0);
  });

  it("stores the agency and billed daily rate for INTERIM contracts", async () => {
    const r = await upsertHrContract({ ...base, contract_type_code: "INTERIM", agency_id: AGENCY, interim_daily_rate: 3200 });
    expect(r.ok).toBe(true);
    expect(saveArgs()).toMatchObject({ p_id: null, p_close: [] });
    expect(saveArgs().p_payload).toMatchObject({ agency_id: AGENCY, interim_daily_rate: 3200 });
  });

  it("drops interim fields on other contract types", async () => {
    await upsertHrContract({ ...base, contract_type_code: "CDD", agency_id: AGENCY, interim_daily_rate: 3200 });
    expect(saveArgs().p_payload).toMatchObject({ agency_id: null, interim_daily_rate: null });
  });

  it("keeps the agency default when no contract rate is given", async () => {
    await upsertHrContract({ ...base, contract_type_code: "INTERIM", agency_id: AGENCY, interim_daily_rate: null });
    expect(saveArgs().p_payload).toMatchObject({ interim_daily_rate: null });
  });
});

describe("upsertHrContract — dated assignments", () => {
  it("refuses a contract when the information card is not saved", async () => {
    h.fake = createSupabaseFake({
      onQuery: () => ({ data: { fiche_done_at: null }, error: null }),
      onRpc: () => ({ data: ID, error: null }),
    });
    const r = await upsertHrContract({ ...base, contract_type_code: "CDD" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/fiche de renseignements/);
    expect(h.fake!.rpcs).toHaveLength(0);
  });

  it("keeps a start date written on any day of the month", async () => {
    const r = await upsertHrContract({ ...base, contract_type_code: "CDD", start_date: "2026-09-15" });
    expect(r.ok).toBe(true);
    expect(saveArgs().p_payload).toMatchObject({ start_date: "2026-09-15" });
  });

  it("locks the activity to the workshop classification", async () => {
    const posted = "99999999-9999-4999-8999-999999999999";
    const r = await upsertHrContract({ ...base, activity_code_id: posted, contract_type_code: "CDD" });
    expect(r.ok).toBe(true);
    expect(saveArgs().p_payload).toMatchObject({ activity_code_id: base.activity_code_id });
  });

  it("never sends the site on update: it changes only through dated assignments", async () => {
    const r = await upsertHrContract({ ...base, id: ID, contract_type_code: "CDD" });
    expect(r.ok).toBe(true);
    expect(saveArgs().p_id).toBe(ID);
    expect(saveArgs().p_payload).not.toHaveProperty("site_id");
  });
});

describe("upsertHrContract — principal contract", () => {
  it("refuses a new principal contract while the previous one is still open", async () => {
    h.fake = createSupabaseFake({
      onQuery: (q) =>
        queryResult(q, {
          data: [{ id: PREVIOUS, start_date: "2026-01-01", end_date: null, status: "ACTIVE" }],
          error: null,
        }),
      onRpc: () => ({ data: ID, error: null }),
    });
    const r = await upsertHrContract({ ...base, affectation_principale: true, contract_type_code: "CDD" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/encore ouvert/);
    expect(h.fake!.rpcs).toHaveLength(0);
  });

  it("reports a database error that has no message", async () => {
    h.fake = createSupabaseFake({
      onQuery: (q) => queryResult(q, { data: [], error: null }),
      onRpc: () => ({ data: null, error: { code: "23505" } }),
    });
    const r = await upsertHrContract({ ...base, affectation_principale: true, contract_type_code: "CDD" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/refusé/);
  });

  it("maps the principal overlap error", async () => {
    h.fake = createSupabaseFake({
      onQuery: (q) => queryResult(q, { data: [], error: null }),
      onRpc: () => ({
        data: null,
        error: { message: 'conflicting key value violates exclusion constraint "hr_contracts_one_principale_excl"' },
      }),
    });
    const r = await upsertHrContract({ ...base, affectation_principale: true, contract_type_code: "CDD" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Un seul contrat principal/);
  });
});

describe("renewHrContract", () => {
  const source = {
    id: PREVIOUS,
    employee_id: base.employee_id,
    site_id: base.site_id,
    activity_code_id: base.activity_code_id,
    contract_type_code: "CDD",
    work_regime_code: null,
    cnas_regime_code: null,
    poste_ar: null,
    poste_fr: "Frigoriste",
    qualification_code: null,
    poste_id: null,
    grade: null,
    agency_id: null,
    interim_daily_rate: null,
    affectation_principale: true,
    salaire_base_monthly: 30000,
    salaire_net_ref_monthly: 45000,
    salaire_net_recup_monthly: null,
    start_date: "2026-01-01",
    end_date: "2026-08-31",
    status: "ACTIVE",
    client_contract_id: null,
    client_terms: null,
  };

  it("keeps the ending contract and creates the next one with a new number", async () => {
    h.fake = createSupabaseFake({
      onQuery: (q) => {
        if (q.table === "hr_employees") return { data: { fiche_done_at: "2026-01-01" }, error: null };
        if (q.table === "ref_sites") return { data: { activity_code_id: base.activity_code_id }, error: null };
        if (q.table === "hr_contracts") return { data: [source], error: null };
        if (q.table === "hr_salary_assignments" && q.op === "select") {
          return { data: [{ rubrique_id: AGENCY, amount: 1000, unit: "month", period_scope: "WORK" }], error: null };
        }
        return { data: q.single ? null : [], error: null };
      },
      onRpc: (r) => {
        if (r.fn === "hr_contract_assign_number") return { data: "2026/009", error: null };
        if (r.fn === "hr_contract_save") return { data: ID, error: null };
        return { data: null, error: null };
      },
    });
    const r = await renewHrContract({
      employee_id: base.employee_id,
      start_date: "2026-09-01",
      end_date: "2027-08-31",
      salaire_net_ref_monthly: 48000,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.contract_number).toBe("2026/009");
    expect(r.data.closed_end).toBe("2026-08-31");
    expect(r.data.kept_end).toBe(true);
    expect(saveArgs()).toMatchObject({
      p_id: null,
      p_close: [{ id: PREVIOUS, end_date: "2026-08-31" }],
    });
    expect(saveArgs().p_payload).toMatchObject({
      start_date: "2026-09-01",
      end_date: "2027-08-31",
      poste_fr: "Frigoriste",
      salaire_net_ref_monthly: 48000,
      status: "ACTIVE",
    });
    expect(saveArgs().p_payload).not.toHaveProperty("id");
    const copied = h.fake!.queries.find((q) => q.table === "hr_salary_assignments" && q.op === "insert");
    expect(copied?.payload).toEqual([
      expect.objectContaining({ contract_id: ID, rubrique_id: AGENCY, amount: 1000, period_scope: "WORK" }),
    ]);
  });
});

describe("deleteHrContract", () => {
  it("refuses when the role may not delete", async () => {
    h.fake = createSupabaseFake({
      onRpc: () => ({ data: false, error: null }),
    });
    const r = await deleteHrContract(ID);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/non autorisée/);
    expect(h.fake!.queries).toHaveLength(0);
  });

  it("refuses a contract that already has a payslip", async () => {
    h.fake = createSupabaseFake({
      onRpc: () => ({ data: true, error: null }),
      onQuery: () => ({ data: { id: "slip" }, error: null }),
    });
    const r = await deleteHrContract(ID);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/bulletin/);
    expect(h.fake!.queries.some((q) => q.op === "delete")).toBe(false);
  });

  it("deletes the contract row and does not touch the employee", async () => {
    h.fake = createSupabaseFake({
      onRpc: () => ({ data: true, error: null }),
      onQuery: (q) => (q.op === "delete" ? { data: [{ id: ID }], error: null } : { data: null, error: null }),
    });
    const r = await deleteHrContract(ID);
    expect(r).toEqual({ ok: true, data: undefined });
    expect(h.fake!.queries.filter((q) => q.op === "delete").map((q) => q.table)).toEqual(["hr_contracts"]);
  });
});
