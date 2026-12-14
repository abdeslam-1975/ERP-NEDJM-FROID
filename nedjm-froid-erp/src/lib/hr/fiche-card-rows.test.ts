import { describe, expect, it } from "vitest";
import { ficheCardRows, type HrFicheIssueListRow } from "@/lib/hr/fiche-card-rows";
import type { HrEmployeeRow } from "@/lib/actions/hr-employees";

const employee: HrEmployeeRow = {
  id: "emp-1",
  matricule: "096/08",
  last_name: "DERRAHI",
  first_name: "ABDELKADER",
  last_name_ar: null,
  first_name_ar: null,
  nss: null,
  nin: null,
  birth_date: "1968-06-14",
  hired_at: "2025-06-03",
  photo_url: null,
  irg_category: "STANDARD",
  status: "ACTIVE",
  created_at: "2026-11-09T08:41:25.693Z",
  updated_at: "2026-12-14T18:00:00.000Z",
  fiche_done_at: "2026-12-14T18:00:00.000Z",
  fiche_reference: "2025/003",
};

function issue(partial: Partial<HrFicheIssueListRow> & Pick<HrFicheIssueListRow, "id" | "reference" | "is_current">): HrFicheIssueListRow {
  return {
    employee_id: "emp-1",
    hired_at: partial.is_current ? "2025-06-03" : "2008-12-19",
    file_url: partial.is_current ? "https://example.test/new.pdf" : "https://example.test/old.pdf",
    file_name: partial.is_current ? "nouvelle.pdf" : "ancienne.pdf",
    created_at: "2026-12-14T18:00:00.000Z",
    matricule: "096/08",
    last_name: "DERRAHI",
    first_name: "ABDELKADER",
    last_name_ar: null,
    first_name_ar: null,
    nss: null,
    nin: null,
    birth_date: "1968-06-14",
    status: "ACTIVE",
    fiche_done_at: "2026-12-14T18:00:00.000Z",
    photo_url: null,
    irg_category: "STANDARD",
    employee_created_at: employee.created_at,
    updated_at: employee.updated_at,
    ...partial,
  };
}

describe("ficheCardRows", () => {
  it("montre la nouvelle carte et garde la précédente avec le même matricule", () => {
    const rows = ficheCardRows(
      [employee],
      [
        issue({ id: "cur", reference: "2025/003", is_current: true }),
        issue({ id: "old", reference: "2008/001", is_current: false }),
      ],
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]?.fiche_reference).toBe("2025/003");
    expect(rows[0]?.previous_card).toBe(false);
    expect(rows[1]?.fiche_reference).toBe("2008/001");
    expect(rows[1]?.previous_card).toBe(true);
    expect(rows[1]?.matricule).toBe("096/08");
    expect(rows[1]?.hired_at).toBe("2008-12-19");
    expect(rows[1]?.card_employee_id).toBe("emp-1");
    expect(rows[1]?.id).toBe("emp-1:old");
  });

  it("montre une carte enregistrée qui a un numéro", () => {
    const rows = ficheCardRows([{ ...employee, fiche_done_at: null }], []);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.fiche_reference).toBe("2025/003");
  });
});
